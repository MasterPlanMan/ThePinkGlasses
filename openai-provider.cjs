'use strict';
const {settingsPrompt,validateOutput}=require('./helper.cjs');
// One Luna rewrite uses one allowance unit; Terra is priced roughly ten times higher.
const MODELS=Object.freeze({'gpt-6-luna':1,'gpt-6.1-terra':10});
// Prices are nanodollars per token, derived from the public per-million-token rates.
// Integers keep the ledger exact even for Luna's $0.10/M input price.
const PRICING_NANODOLLARS=Object.freeze({
 'gpt-6-luna':Object.freeze({input:100,cachedInput:10,cacheWrite30m:125,cacheWrite12h:250,output:500}),
 'gpt-6.1-terra':Object.freeze({input:1000,cachedInput:50,cacheWrite30m:1250,cacheWrite12h:2500,output:5000})
});
const failure=(message,usage)=>Object.assign(new Error(message),{status:502,...(usage?{usage}:{})});
const maxOutputTokens=rows=>Math.max(256,Math.min(8192,Math.ceil((rows.reduce((n,r)=>n+r.text.length,0)+rows.length*80)/2)));
const usageFor=(model,data={})=>{
 const inputTokens=Number.isSafeInteger(data.input_tokens)&&data.input_tokens>=0?data.input_tokens:0;
 const outputTokens=Number.isSafeInteger(data.output_tokens)&&data.output_tokens>=0?data.output_tokens:0;
 const details=data.input_tokens_details||{},reportedCached=Number.isSafeInteger(details.cached_tokens)&&details.cached_tokens>=0?details.cached_tokens:0;
 const writes=details.cache_write_tokens_details||{},writeTotal=Number.isSafeInteger(details.cache_write_tokens)&&details.cache_write_tokens>=0?details.cache_write_tokens:0;
 const detailed30m=Number.isSafeInteger(writes.ttl_30m_tokens)&&writes.ttl_30m_tokens>=0?writes.ttl_30m_tokens:0,detailed12h=Number.isSafeInteger(writes.ttl_12h_tokens)&&writes.ttl_12h_tokens>=0?writes.ttl_12h_tokens:0;
 const reported30m=detailed30m+detailed12h<=writeTotal?detailed30m+writeTotal-detailed30m-detailed12h:detailed30m,reported12h=detailed12h,valid=reportedCached+reported30m+reported12h<=inputTokens;
 const cachedInputTokens=valid?reportedCached:0,cacheWrite30mTokens=valid?reported30m:0,cacheWrite12hTokens=valid?reported12h:0;
 const ordinaryInputTokens=inputTokens-cachedInputTokens-cacheWrite30mTokens-cacheWrite12hTokens,price=PRICING_NANODOLLARS[model];
 const costNanos=ordinaryInputTokens*price.input+cachedInputTokens*price.cachedInput+cacheWrite30mTokens*price.cacheWrite30m+cacheWrite12hTokens*price.cacheWrite12h+outputTokens*price.output;
 return {inputTokens,outputTokens,cachedInputTokens,cacheWrite30mTokens,cacheWrite12hTokens,costNanos};
};
function estimateRequestCostNanos(model,rows,settings,snapshot){
 if(!Object.hasOwn(PRICING_NANODOLLARS,model))throw Error('Unsupported OpenAI model');
 const instructions=settingsPrompt(settings,snapshot)+'\nReturn an object with a rewrites array matching the supplied schema.';
 // Two characters/token plus schema overhead is intentionally conservative for
 // the English/French/Portuguese prompt and social comments this app supports.
 const inputTokens=Math.ceil((instructions.length+JSON.stringify(rows).length)/2)+1000;
 const outputTokens=maxOutputTokens(rows),price=PRICING_NANODOLLARS[model];
 return {inputTokens,outputTokens,costNanos:inputTokens*price.cacheWrite30m+outputTokens*price.output};
}
function openaiProvider(key,model,fetchImpl=fetch){
 if(!Object.hasOwn(MODELS,model))throw Error('Unsupported OpenAI model');
 return async(rows,settings,snapshot)=>{
  const outputLimit=maxOutputTokens(rows);
  const response=await fetchImpl('https://api.openai.com/v1/responses',{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(45000),
   body:JSON.stringify({model,store:false,reasoning:{effort:'none'},max_output_tokens:outputLimit,
    instructions:settingsPrompt(settings,snapshot)+'\nReturn an object with a rewrites array matching the supplied schema.',input:JSON.stringify(rows),
    text:{format:{type:'json_schema',name:'comment_rewrites',strict:true,schema:{type:'object',properties:{rewrites:{type:'array',items:{type:'object',properties:{id:{type:'string'},text:{type:'string'}},required:['id','text'],additionalProperties:false}}},required:['rewrites'],additionalProperties:false}}}})
  });
  if(!response.ok)throw failure(response.status===429?'OpenAI quota or rate limit reached. Try again later.':`OpenAI request failed (HTTP ${response.status}). Originals retained.`);
  const data=await response.json();
  const usage=usageFor(model,data.usage);
  if(data.status!=='completed')throw failure('OpenAI did not complete the rewrite. Originals retained.',usage);
  const content=(data.output||[]).filter(x=>x.type==='message').flatMap(x=>x.content||[]);
  if(content.some(x=>x.type==='refusal'))throw failure('OpenAI declined this rewrite. Originals retained.',usage);
  try{
   const output=validateOutput(JSON.parse(content.filter(x=>x.type==='output_text').map(x=>x.text).join('')).rewrites,rows);
   for(const row of output){
    const tokens=t=>(t.match(/\[PG_LOCAL_(?:X_)*\d+\]/g)||[]).sort();
    if(JSON.stringify(tokens(row.text))!==JSON.stringify(tokens(rows.find(r=>r.id===row.id).text)))throw Error('Altered mention tokens');
   }
   return {rewrites:output,usage};
  }
  catch{throw failure('Invalid OpenAI response. Originals retained.',usage);}
 };
}
module.exports={openaiProvider,MODELS,PRICING_NANODOLLARS,maxOutputTokens,estimateRequestCostNanos};
