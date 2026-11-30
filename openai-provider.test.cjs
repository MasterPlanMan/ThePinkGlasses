const {test}=require('node:test'),assert=require('node:assert/strict');
const {openaiProvider,maxOutputTokens,estimateRequestCostNanos}=require('./openai-provider.cjs');
const rows=[{id:'one',text:'[PG_LOCAL_0] c pas vrai....'}];
const envelope=(text,usage={input_tokens:1000,output_tokens:100})=>({status:'completed',usage,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({rewrites:[{id:'one',text}]})}]}]});
test('OpenAI sends strict structured output, no reasoning, no storage, and preserves mentions',async()=>{
 for(const model of ['gpt-6-luna','gpt-6.1-terra']){
  let sent;
  const rewrite=openaiProvider('test-secret',model,async(url,opts)=>{sent=JSON.parse(opts.body);assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(opts.headers.Authorization,'Bearer test-secret');return {ok:true,json:async()=>envelope(rows[0].text)};});
  const generated=await rewrite(rows,{});assert.deepEqual(generated.rewrites,rows);assert.deepEqual(generated.usage,{inputTokens:1000,outputTokens:100,cachedInputTokens:0,cacheWrite30mTokens:0,cacheWrite12hTokens:0,costNanos:model==='gpt-6-luna'?150000:1500000});
  assert.equal(sent.model,model);assert.equal(sent.reasoning.effort,'none');assert.equal(sent.store,false);assert.equal(sent.text.format.strict,true);assert.match(sent.instructions,/Preserve existing grammar mistakes/);assert.equal(sent.max_output_tokens,maxOutputTokens(rows));assert.ok(sent.max_output_tokens<16384);
 }
 const estimate=estimateRequestCostNanos('gpt-6-luna',rows,{});assert.ok(estimate.inputTokens>1000);assert.equal(estimate.outputTokens,maxOutputTokens(rows));assert.ok(estimate.costNanos>0);
 const cached=await openaiProvider('secret','gpt-6-luna',async()=>({ok:true,json:async()=>envelope(rows[0].text,{input_tokens:12000,output_tokens:100,input_tokens_details:{cached_tokens:4000,cache_write_tokens:7000,cache_write_tokens_details:{ttl_30m_tokens:3000,ttl_12h_tokens:4000}}})}))(rows,{});
 assert.deepEqual(cached.usage,{inputTokens:12000,outputTokens:100,cachedInputTokens:4000,cacheWrite30mTokens:3000,cacheWrite12hTokens:4000,costNanos:1565000});
});
test('OpenAI rejects incomplete, refused, malformed, altered mentions and error bodies',async()=>{
 for(const data of [{status:'incomplete'}, {status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'no'}]}]},envelope('lost token'),{status:'completed',output:[]}]){
  await assert.rejects(openaiProvider('secret','gpt-6-luna',async()=>({ok:true,json:async()=>data}))(rows,{}));
 }
 await assert.rejects(openaiProvider('secret','gpt-6.1-terra',async()=>({ok:false,status:401,json:async()=>({error:'secret'})}))(rows,{}),e=>!e.message.includes('secret'));
 await assert.rejects(openaiProvider('secret','gpt-6-luna',async()=>({ok:true,json:async()=>({status:'incomplete',usage:{input_tokens:12,output_tokens:3}})}))(rows,{}),e=>e.usage.costNanos===2700);
 assert.throws(()=>openaiProvider('secret','unapproved-model'));
});
