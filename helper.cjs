'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const readline = require('node:readline');
const {spawn}=require('node:child_process');
const PORT = 43127;
const fs = require('node:fs');
const path = require('node:path');
const fail = (status, message) => Object.assign(new Error(message), {status});
function sanitize(text) {
  return text.replace(/https?:\/\/\S+|www\.\S+/gi,'[link]')
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,'[email]')
    .replace(/(?:\+?\d[\d ().-]{7,}\d)/g,'[number]');
}
function validateRows(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 20) throw fail(400,'Send 1–20 comments.');
  if(rows.reduce((sum,r)=>sum+(typeof r?.text==='string'?r.text.length:0),0)>12000) throw fail(400,'Batch text exceeds 12000 characters.');
  const ids = new Set();
  return rows.map(r => {
    if (!r || typeof r.id !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(r.id) || ids.has(r.id) || typeof r.text !== 'string' || !r.text.trim() || r.text.length > 4000) throw fail(400,'Invalid comment data.');
    ids.add(r.id); return {id:r.id,text:sanitize(r.text)};
  });
}
function validateOutput(output, rows) {
  if (!Array.isArray(output) || output.length !== rows.length) throw fail(502,'Model returned an incomplete batch. Originals retained.');
  const map = new Map();
  for(const r of output) {
    if (!r || !rows.some(x=>x.id === r.id) || map.has(r.id) || typeof r.text !== 'string' || !r.text.trim() || r.text.length > 6000) throw fail(502,'Invalid model response. Originals retained.');
    map.set(r.id,r.text);
  }
  return rows.map(r=>({id:r.id,text:map.get(r.id)}));
}
// Provider adapter: future providers implement this same rows -> rows contract.
async function listModels(key, fetchImpl = fetch) {
  const names = new Set(); let pageToken = '';
  do {
    const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
    url.searchParams.set('pageSize','1000');
    if(pageToken) url.searchParams.set('pageToken',pageToken);
    const response = await fetchImpl(url.toString(), {headers:{'x-goog-api-key':key},signal:AbortSignal.timeout(30000)});
    if(!response.ok) throw Error(`Model lookup failed (HTTP ${response.status}). Check the key and project access.`);
    const data = await response.json();
    for(const m of data.models || []) {
      if(m.supportedGenerationMethods?.includes('generateContent') && /^models\/[a-zA-Z0-9._-]+$/.test(m.name)) names.add(m.name.slice(7));
    }
    pageToken = data.nextPageToken || '';
  } while(pageToken);
  return [...names].sort();
}
function validateSettings(value = {}) {
  if(!value || typeof value!=='object' || Array.isArray(value)) throw fail(400,'Invalid rewrite settings.');
  const result={annoyance:value.annoyance??0,clown:value.clown??0,echo:value.echo??0,politeness:value.politeness??1};
  for(const [name,n] of Object.entries(result)) if(!Number.isInteger(n)||n>(name==='politeness'?1:3)||n<(name==='echo'?-3:name==='politeness'?-1:0)) throw fail(400,'Invalid rewrite settings.');
  return result;
}
function loadPrompt(file=path.join(__dirname,'prompt.json')) {
  try {
    const raw=fs.readFileSync(file,'utf8');
    if(raw.length>50000)throw Error();
    const config=JSON.parse(raw);
    for(const key of ['base','style','original','echo'])if(typeof config[key]!=='string'||!config[key].trim())throw Error();
    return {config,revision:crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex')};
  } catch {throw fail(503,'prompt.json is missing or invalid. Fix the file, then resume; no restart needed.');}
}
function settingsPrompt(settings,snapshot=loadPrompt()) {
  const s=validateSettings(settings);
  const values={...s,direction:s.echo<0?'political left':'political right',strength:Math.abs(s.echo),politenessLabel:({'-1':'Vulgar','0':'As is','1':'Polite'})[s.politeness]};
  const c=snapshot.config;
  return [c.base,c.style,s.echo===0?c.original:c.echo].join('\n').replace(/\{\{(annoyance|clown|direction|strength|politeness|politenessLabel)\}\}/g,(_,name)=>String(values[name]));
}
function geminiProvider(key, model, fetchImpl = fetch) {
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw Error('Invalid model name');
  return async (rows,settings,snapshot) => {
    const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},signal:AbortSignal.timeout(45000),
      body:JSON.stringify({systemInstruction:{parts:[{text:settingsPrompt(settings,snapshot)}]},contents:[{role:'user',parts:[{text:JSON.stringify(rows)}]}],
        generationConfig:{temperature:0.2,maxOutputTokens:16384,responseMimeType:'application/json',responseSchema:{type:'ARRAY',items:{type:'OBJECT',properties:{id:{type:'STRING'},text:{type:'STRING'}},required:['id','text']}}}})
    });
    if (!response.ok) {
      if(response.status === 429) throw fail(429,'Gemini quota reached. Paused; check AI Studio limits before resuming.');
      if([401,403].includes(response.status)) throw fail(403,'Gemini rejected access. Check your API key, project verification, and model access.');
      if(response.status === 404) throw fail(502,'Model unavailable. Restart the helper with a model enabled in your AI Studio project.');
      throw fail(502,`Gemini request failed (${response.status}). Originals retained.`);
    }
    const data = await response.json();
    const candidate = data.candidates?.[0];
    if(candidate?.finishReason !== 'STOP') throw fail(502,'Gemini did not complete the rewrite (possibly a safety block). Originals retained.');
    try {return validateOutput(JSON.parse(candidate.content.parts.filter(p=>!p.thought).map(p=>p.text||'').join('')), rows);}
    catch(e) {if(e.status) throw e; throw fail(502,'Gemini returned unreadable output. Originals retained.');}
  };
}
function createHelper({token,provider,model='test',minInterval=15000,maxRequests=100,promptSource=loadPrompt}) {
  const cache = new Map(); let busy=false,last=0,requests=0;
  const server = http.createServer(async (req,res) => {
    const reply = (status,obj) => {res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj));};
    const origin=req.headers.origin;
    if(req.headers.host !== `127.0.0.1:${server.address().port}` || (origin && !/^chrome-extension:\/\/[a-p]{32}$/.test(origin))) return reply(403,{error:'Origin rejected.'});
    if(req.headers['x-pink-token'] !== token) return reply(401,{error:'Pairing code missing or incorrect. Open extension settings.'});
    if(req.method === 'GET' && req.url === '/health') {
      try {return reply(200,{ok:true,model,requests,maxRequests,promptRevision:promptSource().revision});}
      catch(e){return reply(e.status||503,{error:e.message});}
    }
    if(req.method !== 'POST' || req.url !== '/rewrite') return reply(404,{error:'Not found.'});
    if(!req.headers['content-type']?.startsWith('application/json')) return reply(415,{error:'JSON required.'});
    try {
      let data=''; for await(const chunk of req) {data+=chunk; if(Buffer.byteLength(data)>80000) throw fail(413,'Request too large.');}
      let parsed; try{parsed=JSON.parse(data);}catch{throw fail(400,'Invalid JSON.');}
      const rows=validateRows(parsed.comments);
      const snapshot=promptSource();
      const settings=validateSettings(parsed.settings),prefix=snapshot.revision+JSON.stringify(settings);
      const cacheKey=text=>prefix+'\n'+text;
      const missing=rows.filter(r=>!cache.has(cacheKey(r.text)));
      if(missing.length) {
        if(busy) throw fail(429,'Helper is busy. Wait, then resume.');
        if(Date.now()-last<minInterval) throw fail(429,'Helper pace limit reached. Wait 15 seconds, then resume.');
        if(requests>=maxRequests) throw fail(429,'Helper session cap reached. Restart only if you want to allow more requests.');
        busy=true; last=Date.now(); requests++;
        try {const generated=await provider(missing,settings,snapshot),result=validateOutput(Array.isArray(generated)?generated:generated.rewrites,missing); for(const r of result) cache.set(cacheKey(missing.find(x=>x.id===r.id).text),r.text);}
        finally{busy=false;}
      }
      reply(200,{rewrites:rows.map(r=>({id:r.id,text:cache.get(cacheKey(r.text))})),requests,maxRequests,promptRevision:snapshot.revision});
    } catch(e) {reply(e.status||502,{error:e.status?e.message:'Helper request failed or timed out. Originals retained.'});}
  });
  server.requestTimeout=60000; return server;
}
async function ask(question, secret=false) {
  if(!secret) {const rl=readline.createInterface({input:process.stdin,output:process.stdout});return new Promise(resolve=>rl.question(question,a=>{rl.close();resolve(a.trim());}));}
  if(!process.stdin.isTTY) throw Error('Run in a terminal to enter the key privately.');
  process.stdout.write(question); process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise(resolve=>{let value=''; const onData=buf=>{for(const c of buf.toString()) {
    if(c==='\u0003') process.exit(0);
    if(c==='\r'||c==='\n'){process.stdin.off('data',onData);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');resolve(value.trim());return;}
    if(c==='\u007f'||c==='\b')value=value.slice(0,-1); else if(c>=' ')value+=c;
  }};process.stdin.on('data',onData);});
}
function defaultModel(models,saved) {
  return [saved,'gemini-3.5-flash-lite','gemini-3.1-flash-lite','gemini-flash-lite-latest',...models.filter(m=>/flash/.test(m)&&!/image|tts|audio|live|robotics/.test(m))].find(m=>models.includes(m)) || models[0];
}
function resolveModelChoice(input,models,fallback) {
  if(!input)return fallback;
  if(/^\d+$/.test(input))return models[Number(input)-1];
  return models.includes(input)?input:undefined;
}
function copyPairing(token) {
  if(process.platform!=='win32')return;
  const child=spawn('powershell.exe',['-NoProfile','-Command','[Console]::In.ReadToEnd() | Set-Clipboard'],{windowsHide:true,stdio:['pipe','ignore','ignore']});
  child.on('error',()=>{});child.stdin.on('error',()=>{});child.stdin.end(token);
  child.on('exit',code=>{if(code===0)console.log('Pairing code copied to clipboard. Paste it once in extension Setup.');});
}
if(require.main===module) (async()=>{
  const key=process.env.GEMINI_API_KEY || await ask('Paste Gemini API key (hidden; Enter to finish): ',true);
  if(!key) throw Error('No API key supplied.');
  console.log('Checking models returned for your key...');
  let models;
  try {models=await listModels(key);} catch(e) {console.error(e.message);process.exitCode=1;return;}
  if(!models.length) {console.error('No generateContent models returned for this key.');process.exitCode=1;return;}
  let saved;
  if(process.env.PINK_PREFERENCES_FILE)try{saved=JSON.parse(fs.readFileSync(process.env.PINK_PREFERENCES_FILE,'utf8')).model;}catch{}
  const fallback=defaultModel(models,saved);
  console.log('\nAvailable generation models:\n'+models.map((m,i)=>`${i+1}. ${m}`).join('\n')+'\n\nListing does not guarantee access or free quota. Check your project limits.');
  let model=process.env.GEMINI_MODEL || '';
  while(!models.includes(model)) {
    if(model) console.log('That model was not returned for this key.');
    model=resolveModelChoice(await ask(`Choose a model number/name, or press Enter for ${fallback}: `),models,fallback);
  }
  if(process.env.PINK_PREFERENCES_FILE)try{fs.writeFileSync(process.env.PINK_PREFERENCES_FILE,JSON.stringify({model}));}catch{}
  const remembered=process.env.PINK_PAIRING_TOKEN;
  const token=/^[a-f0-9]{48}$/.test(remembered||'')?remembered:crypto.randomBytes(24).toString('hex');
  const server=createHelper({token,provider:geminiProvider(key,model),model});
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Helper is already running on port 43127. Close the earlier helper first.':'Could not start helper.');process.exitCode=1;});
  server.listen(PORT,'127.0.0.1',()=>{
    console.log(`\nPink Glasses helper ready at 127.0.0.1:${PORT}\nModel: ${model}\nPairing code (NOT your Gemini key):\n${token}\n\nPaste this pairing code into extension settings. Keep this window open.\n${remembered?'Windows launcher keeps this pairing code for future starts.':'Direct launches generate a new pairing code.'}\nKey and rewrite cache stay in memory. Ctrl+C stops the helper.\nMaximum 100 API requests this session, at least 15 seconds apart.\nThis cap does not guarantee free use: keep the Google project on its free tier.\n`);
    if(process.env.PINK_GUIDED_SETUP)copyPairing(token);
  });
})().catch(()=>{console.error('Setup failed. Run again and provide a key and valid model name.');process.exitCode=1;});
module.exports={createHelper,geminiProvider,listModels,validateRows,validateOutput,validateSettings,settingsPrompt,loadPrompt,sanitize,defaultModel,resolveModelChoice};
