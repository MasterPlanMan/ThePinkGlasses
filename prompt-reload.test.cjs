const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {createHelper,loadPrompt,settingsPrompt}=require('./helper.cjs');
test('running helper reloads prompt file, invalidates cache, and preserves pairing and cap',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pink-prompt-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'prompt.json');
 const config={base:'First prompt',style:'Annoyance {{annoyance}}',original:'Original',echo:'{{direction}} {{strength}}'};
 const save=()=>fs.writeFileSync(file,JSON.stringify(config));save();
 let calls=0;
 const server=createHelper({token:'same-token',minInterval:0,maxRequests:2,promptSource:()=>loadPrompt(file),provider:async(rows,s,snapshot)=>{
  calls++;return rows.map(r=>({...r,text:settingsPrompt(s,snapshot)}));
 }});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base=`http://127.0.0.1:${server.address().port}`;
 const headers={'Content-Type':'application/json','x-pink-token':'same-token'};
 const health=async()=>{const r=await fetch(base+'/health',{headers});return {status:r.status,...await r.json()};};
 const rewrite=async()=>{const r=await fetch(base+'/rewrite',{method:'POST',headers,body:JSON.stringify({comments:[{id:'0',text:'unchanged input'}]})});return {status:r.status,...await r.json()};};
 const h1=await health();assert.equal(h1.requests,0);
 assert.match((await rewrite()).rewrites[0].text,/First prompt/);
 await rewrite();assert.equal(calls,1);
 config.base='Second prompt';save();
 const h2=await health();assert.notEqual(h1.promptRevision,h2.promptRevision);assert.equal(h2.requests,1);
 const r2=await rewrite();assert.match(r2.rewrites[0].text,/Second prompt/);assert.equal(r2.requests,2);assert.equal(calls,2);
 fs.writeFileSync(file,'{broken');assert.equal((await health()).status,503);assert.equal((await rewrite()).status,503);
 save();assert.equal((await rewrite()).status,200);assert.equal(calls,2);
 config.base='Third prompt';save();assert.equal((await rewrite()).status,429);assert.equal(calls,2);
});
