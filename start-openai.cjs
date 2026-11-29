'use strict';
// Private developer testing only. A published app uses the hosted service instead.
const {createHelper}=require('./helper.cjs');
const {openaiProvider,MODELS}=require('./openai-provider.cjs');
const crypto=require('node:crypto');
const key=process.env.OPENAI_API_KEY,model=process.env.OPENAI_MODEL||'gpt-5.4-nano';
if(!key||!Object.hasOwn(MODELS,model)){console.error('Set OPENAI_API_KEY and OPENAI_MODEL (gpt-5.4-nano or gpt-5.4-mini) in your local environment.');process.exitCode=1;}
else{
 const token=crypto.randomBytes(24).toString('hex');
 const server=createHelper({token,model,provider:openaiProvider(key,model)});
 server.on('error',()=>{console.error('Could not start helper. Close the existing helper first.');process.exitCode=1;});
 server.listen(43127,'127.0.0.1',()=>console.log(`OpenAI test helper: ${model}\nPairing code: ${token}\n100 requests maximum; at least 15 seconds apart. API usage is billed to your OpenAI account.`));
}
