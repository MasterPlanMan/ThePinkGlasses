'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {Ledger,hash,error}=require('./ledger.cjs');
const {openaiProvider,MODELS}=require('../openai-provider.cjs');
const {validateRows,validateSettings,loadPrompt}=require('../helper.cjs');
function createService({ledger,provider,verifyTransaction,verifyNotification,productID,packCredits=500,productType='Auto-Renewable Subscription',dailyLimit=100,promptSource=loadPrompt}){
 if(!Number.isSafeInteger(packCredits)||packCredits<1||!Number.isSafeInteger(dailyLimit)||dailyLimit<1)throw Error('Invalid service limits');
 const transactions=async(signed,account)=>{
  let t;try{t=await verifyTransaction(signed);}catch{throw error(403,'Apple purchase verification failed.');}
  if(t.productId!==productID||t.type!==productType||t.quantity!==1||typeof t.transactionId!=='string'||!t.appAccountToken||t.appAccountToken.toLowerCase()!==account.toLowerCase())throw error(403,'Purchase does not match this account or product.');
  if(t.revocationDate){if(productType==='Consumable')ledger.revoke(account,t.transactionId,packCredits);else ledger.revokeSubscription(account,t.transactionId);throw error(403,'This purchase has been refunded or revoked.');}
  if(productType==='Consumable')ledger.purchase(account,t.transactionId,packCredits);
  else {if(!Number.isSafeInteger(t.expiresDate)||t.expiresDate<=0)throw error(403,'Missing subscription expiry.');ledger.subscription(account,t.transactionId,t.expiresDate,packCredits);}
 };
 const server=http.createServer(async(req,res)=>{
  const reply=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  try{
   if(req.headers.origin)throw error(403,'Browser requests are not supported.');
   let account;
   if(req.url!=='/v1/apple-notifications')account=ledger.authenticate((req.headers.authorization||'').replace(/^Bearer /,''));
   const snapshot=promptSource();
   if(req.method==='GET'&&req.url==='/v1/account')return reply(200,{ok:true,...ledger.account(account.id),models:MODELS,productID,packCredits,productType,promptRevision:snapshot.revision});
   if(req.method!=='POST'||!['/v1/rewrite','/v1/purchases','/v1/apple-notifications'].includes(req.url))throw error(404,'Not found.');
   if(!req.headers['content-type']?.startsWith('application/json'))throw error(415,'JSON required.');
   let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>160000)throw error(413,'Request too large.');}
   let input;try{input=JSON.parse(raw);}catch{throw error(400,'Invalid JSON.');}
   if(req.url==='/v1/apple-notifications'){
    let n;try{n=await verifyNotification(input.signedPayload);}catch{throw error(403,'Invalid Apple notification.');}
    if(['REFUND','REVOKE'].includes(n.notificationType)){
     let t;try{t=await verifyTransaction(n.data?.signedTransactionInfo);}catch{throw error(403,'Invalid Apple transaction.');}
     if(t.productId===productID&&t.appAccountToken&&t.transactionId){if(productType==='Consumable')ledger.revoke(t.appAccountToken.toLowerCase(),t.transactionId,packCredits);else ledger.revokeSubscription(t.appAccountToken.toLowerCase(),t.transactionId);}
    }
    if(['SUBSCRIBED','DID_RENEW'].includes(n.notificationType)){let t;try{t=await verifyTransaction(n.data?.signedTransactionInfo);}catch{throw error(403,'Invalid Apple transaction.');}if(t.appAccountToken)await transactions(n.data.signedTransactionInfo,t.appAccountToken.toLowerCase());}
    return reply(200,{ok:true});
   }
   if(req.url==='/v1/purchases'){await transactions(input.signedTransaction,account.id);return reply(200,{ok:true,...ledger.account(account.id)});}
   if(!Object.hasOwn(MODELS,input.model))throw error(400,'Choose nano or mini.');
   if(typeof input.requestID!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(input.requestID))throw error(400,'Invalid request ID.');
   const rows=validateRows(input.comments),settings=validateSettings(input.settings),cost=rows.length*MODELS[input.model];
   const fingerprint=hash(JSON.stringify([input.model,rows,settings,snapshot.revision]));
   const cached=ledger.reserve(account.id,input.requestID,fingerprint,cost,input.model==='gpt-5.4-mini',dailyLimit);
   if(cached)return reply(200,{...cached,credits:ledger.account(account.id).credits,usage:ledger.account(account.id).usage});
   try{
    const rewrites=await provider(input.model)(rows,settings,snapshot);
    const result={ok:true,rewrites,credits:ledger.account(account.id).credits,usage:ledger.account(account.id).usage,creditsUsed:cost,model:input.model,promptRevision:snapshot.revision};
    ledger.complete(account.id,input.requestID,result);return reply(200,result);
   }catch(e){ledger.fail(account.id,input.requestID);throw e;}
  }catch(e){reply(e.status||502,{ok:false,error:e.status?e.message:'Service unavailable. Originals retained.'});}
 });
 server.requestTimeout=60000;return server;
}
if(require.main===module){
 try{
  const {SignedDataVerifier,Environment}=require('@apple/app-store-server-library');
  const env=process.env;
  for(const name of ['OPENAI_API_KEY','APPLE_BUNDLE_ID','APPLE_ENVIRONMENT','APPLE_ROOT_CERTS','APPLE_PRODUCT_ID','PINK_DATABASE'])if(!env[name])throw Error(`Missing ${name}`);
  if(!['Sandbox','Production'].includes(env.APPLE_ENVIRONMENT))throw Error('Use Sandbox or Production. Xcode-signed transactions are not accepted.');
  if(env.APPLE_ENVIRONMENT==='Production'&&!/^\d+$/.test(env.APPLE_APP_ID||''))throw Error('Production requires APPLE_APP_ID.');
  const verifier=new SignedDataVerifier(env.APPLE_ROOT_CERTS.split(path.delimiter).map(p=>fs.readFileSync(p)),true,env.APPLE_ENVIRONMENT==='Production'?Environment.PRODUCTION:Environment.SANDBOX,env.APPLE_BUNDLE_ID,env.APPLE_APP_ID?Number(env.APPLE_APP_ID):undefined);
  const ledger=new Ledger(env.PINK_DATABASE);ledger.recover();
  const server=createService({ledger,provider:m=>openaiProvider(env.OPENAI_API_KEY,m),verifyTransaction:s=>verifier.verifyAndDecodeTransaction(s),verifyNotification:s=>verifier.verifyAndDecodeNotification(s),productID:env.APPLE_PRODUCT_ID,packCredits:Number(env.PINK_PACK_CREDITS||500),dailyLimit:Number(env.PINK_DAILY_REQUEST_LIMIT||100)});
  server.listen(Number(env.PORT||43129),'127.0.0.1',()=>console.log('Pink Glasses paid service ready on loopback. Use an HTTPS reverse proxy.'));
 }catch(e){console.error('Service setup failed: '+e.message);process.exitCode=1;}
}
module.exports={createService};
