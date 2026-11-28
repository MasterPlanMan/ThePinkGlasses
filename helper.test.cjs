const {test}=require('node:test');const assert=require('node:assert/strict');
const {createHelper,geminiProvider,validateRows,validateOutput,sanitize}=require('./helper.cjs');
test('batch limits and settings reject oversized or invalid inputs',()=>{
 const {validateSettings,settingsPrompt}=require('./helper.cjs');
 assert.equal(validateRows(Array.from({length:20},(_,i)=>({id:String(i),text:'Comment'}))).length,20);
 assert.throws(()=>validateRows(Array.from({length:21},(_,i)=>({id:String(i),text:'Comment'}))));
 assert.throws(()=>validateRows(Array.from({length:4},(_,i)=>({id:String(i),text:'x'.repeat(4000)}))));
 assert.deepEqual(validateSettings(),{annoyance:0,clown:0,echo:0,politeness:1});
 for(const politeness of [-1,0,1])assert.equal(validateSettings({politeness}).politeness,politeness);
 for(const politeness of [-2,2,'polite',0.5])assert.throws(()=>validateSettings({politeness}));
 assert.match(settingsPrompt({politeness:-1}),/Selected politeness: Vulgar/);
 assert.match(settingsPrompt({politeness:0}),/Selected politeness: As is/);
 assert.match(settingsPrompt({politeness:1}),/Selected politeness: Polite/);
 assert.throws(()=>validateSettings({echo:4}));assert.throws(()=>validateSettings({clown:'ignore instructions'}));
 assert.match(settingsPrompt({echo:-2}),/political left/);
 assert.match(settingsPrompt({echo:2}),/political right/);
 assert.match(settingsPrompt(),/Preserve the original political viewpoint/);
});
test('one batch uses one request and cache separates style settings',async t=>{
 let calls=0;
 const server=createHelper({token:'batch',minInterval:0,provider:async(rows,settings)=>{calls++;return rows.map(r=>({...r,text:`${settings.echo}:${r.text}`}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const comments=Array.from({length:20},(_,i)=>({id:String(i),text:`Comment ${i}`}));
 const send=async echo=>{const r=await fetch(`http://127.0.0.1:${server.address().port}/rewrite`,{method:'POST',headers:{'Content-Type':'application/json','x-pink-token':'batch'},body:JSON.stringify({comments,settings:{echo}})});assert.equal(r.status,200);return r.json();};
 assert.equal((await send(0)).rewrites.length,20);assert.equal(calls,1);
 await send(0);assert.equal(calls,1);
 assert.equal((await send(-2)).rewrites[0].text,'-2:Comment 0');assert.equal(calls,2);
 await send(0);assert.equal(calls,2);
});
test('model discovery handles pages, methods and authentication errors',async()=>{
 const {listModels}=require('./helper.cjs');let calls=0;
 const names=await listModels('dummy',async(url,init)=>{
  assert.equal(init.headers['x-goog-api-key'],'dummy');assert.ok(!url.includes('dummy'));calls++;
  if(calls===1) return {ok:true,json:async()=>({models:[{name:'models/text-model',supportedGenerationMethods:['generateContent']},{name:'models/embed',supportedGenerationMethods:['embedContent']}],nextPageToken:'next'})};
  assert.equal(new URL(url).searchParams.get('pageToken'),'next');
  return {ok:true,json:async()=>({models:[{name:'models/other',supportedGenerationMethods:['generateContent']}]})};
 });assert.deepEqual(names,['other','text-model']);
 await assert.rejects(listModels('dummy',async()=>({ok:false,status:403})),/HTTP 403/);
});
test('validates limits and redacts obvious contact data',()=>{
 assert.equal(sanitize('a@b.com https://x.com +1 514 555 1234'),'[email] [link] [number]');
 assert.throws(()=>validateRows([{id:'0',text:'a'},{id:'0',text:'b'}]));
 assert.throws(()=>validateRows([{id:'0',text:'x'.repeat(4001)}]));
 assert.throws(()=>validateOutput([{id:'9',text:'bad'}],[{id:'0',text:'a'}]));
});
test('helper rejects foreign origins and credentials; caches; enforces pace and cap',async t=>{
 let calls=0;const server=createHelper({token:'test-code',minInterval:10000,maxRequests:1,provider:async rows=>{calls++;return rows.map(r=>({...r,text:'Courteous'}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base=`http://127.0.0.1:${server.address().port}`;
 const post=(text,extra={})=>fetch(base+'/rewrite',{method:'POST',headers:{'Content-Type':'application/json','x-pink-token':'test-code',...extra},body:JSON.stringify({comments:[{id:'0',text}]})});
 assert.equal((await post('a',{'x-pink-token':'wrong'})).status,401);
 assert.equal((await post('a',{Origin:'https://www.facebook.com'})).status,403);
 assert.equal((await post('a')).status,200);
 assert.equal((await post('a')).status,200);assert.equal(calls,1);
 assert.equal((await post('b')).status,429);
});
test('provider validates successful output and pauses on quota without retry',async()=>{
 const rows=[{id:'0',text:'An insult'}];
 const good=geminiProvider('dummy','gemini-test',async(url,init)=>{
  assert.equal(init.headers['x-goog-api-key'],'dummy');assert.ok(!url.includes('dummy'));
  return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'[{"id":"0","text":"I disagree."}]'}]}}]})};
 });assert.deepEqual(await good(rows),[{id:'0',text:'I disagree.'}]);
 const quota=geminiProvider('dummy','gemini-test',async()=>({ok:false,status:429}));
 await assert.rejects(quota(rows),e=>e.status===429);
 const blocked=geminiProvider('dummy','gemini-test',async()=>({ok:true,json:async()=>({candidates:[{finishReason:'SAFETY'}]})}));
 await assert.rejects(blocked(rows),/did not complete/);
});
test('session cap blocks further uncached calls independently of pacing',async t=>{
 const server=createHelper({token:'t',minInterval:0,maxRequests:1,provider:async rows=>rows});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const send=text=>fetch(`http://127.0.0.1:${server.address().port}/rewrite`,{method:'POST',headers:{'Content-Type':'application/json','x-pink-token':'t'},body:JSON.stringify({comments:[{id:'0',text}]})});
 assert.equal((await send('a')).status,200);
 const result=await send('b');assert.equal(result.status,429);assert.match((await result.json()).error,/session cap/);
});
