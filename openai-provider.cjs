'use strict';
const {settingsPrompt,validateOutput}=require('./helper.cjs');
const MODELS=Object.freeze({'gpt-5.4-nano':1,'gpt-5.4-mini':4});
const failure=message=>Object.assign(new Error(message),{status:502});
function openaiProvider(key,model,fetchImpl=fetch){
 if(!Object.hasOwn(MODELS,model))throw Error('Unsupported OpenAI model');
 return async(rows,settings,snapshot)=>{
  const response=await fetchImpl('https://api.openai.com/v1/responses',{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(45000),
   body:JSON.stringify({model,store:false,reasoning:{effort:'none'},max_output_tokens:16384,
    instructions:settingsPrompt(settings,snapshot)+'\nReturn an object with a rewrites array matching the supplied schema.',input:JSON.stringify(rows),
    text:{format:{type:'json_schema',name:'comment_rewrites',strict:true,schema:{type:'object',properties:{rewrites:{type:'array',items:{type:'object',properties:{id:{type:'string'},text:{type:'string'}},required:['id','text'],additionalProperties:false}}},required:['rewrites'],additionalProperties:false}}}})
  });
  if(!response.ok)throw failure(response.status===429?'OpenAI quota or rate limit reached. Try again later.':`OpenAI request failed (HTTP ${response.status}). Originals retained.`);
  const data=await response.json();
  if(data.status!=='completed')throw failure('OpenAI did not complete the rewrite. Originals retained.');
  const content=(data.output||[]).filter(x=>x.type==='message').flatMap(x=>x.content||[]);
  if(content.some(x=>x.type==='refusal'))throw failure('OpenAI declined this rewrite. Originals retained.');
  try{
   const output=validateOutput(JSON.parse(content.filter(x=>x.type==='output_text').map(x=>x.text).join('')).rewrites,rows);
   for(const row of output){
    const tokens=t=>(t.match(/\[PG_LOCAL_(?:X_)*\d+\]/g)||[]).sort();
    if(JSON.stringify(tokens(row.text))!==JSON.stringify(tokens(rows.find(r=>r.id===row.id).text)))throw Error('Altered mention tokens');
   }
   return output;
  }
  catch{throw failure('Invalid OpenAI response. Originals retained.');}
 };
}
module.exports={openaiProvider,MODELS};
