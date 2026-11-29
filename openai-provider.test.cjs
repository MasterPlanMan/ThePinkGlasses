const {test}=require('node:test'),assert=require('node:assert/strict');
const {openaiProvider}=require('./openai-provider.cjs');
const rows=[{id:'one',text:'[PG_LOCAL_0] c pas vrai....'}];
const envelope=text=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({rewrites:[{id:'one',text}]})}]}]});
test('OpenAI sends strict structured output, no reasoning, no storage, and preserves mentions',async()=>{
 for(const model of ['gpt-5.4-nano','gpt-5.4-mini']){
  let sent;
  const rewrite=openaiProvider('test-secret',model,async(url,opts)=>{sent=JSON.parse(opts.body);assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(opts.headers.Authorization,'Bearer test-secret');return {ok:true,json:async()=>envelope(rows[0].text)};});
  assert.deepEqual(await rewrite(rows,{}),rows);assert.equal(sent.model,model);assert.equal(sent.reasoning.effort,'none');assert.equal(sent.store,false);assert.equal(sent.text.format.strict,true);assert.match(sent.instructions,/Preserve existing grammar mistakes/);
 }
});
test('OpenAI rejects incomplete, refused, malformed, altered mentions and error bodies',async()=>{
 for(const data of [{status:'incomplete'}, {status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'no'}]}]},envelope('lost token'),{status:'completed',output:[]}]){
  await assert.rejects(openaiProvider('secret','gpt-5.4-nano',async()=>({ok:true,json:async()=>data}))(rows,{}));
 }
 await assert.rejects(openaiProvider('secret','gpt-5.4-mini',async()=>({ok:false,status:401,json:async()=>({error:'secret'})}))(rows,{}),e=>!e.message.includes('secret'));
 assert.throws(()=>openaiProvider('secret','unapproved-model'));
});
