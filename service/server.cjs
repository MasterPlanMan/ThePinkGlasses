'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {Ledger,hash,error}=require('./ledger.cjs');
const {openaiProvider,MODELS,estimateRequestCostNanos}=require('../openai-provider.cjs');
const {validateRows,validateSettings,loadPrompt}=require('../helper.cjs');
function createService({ledger,provider,verifyTransaction,verifyNotification,productID,packCredits=500,productType='Auto-Renewable Subscription',dailyCostLimitCents=1000,ipRequestsPerMinute=120,promptSource=loadPrompt}){
 if(!Number.isSafeInteger(packCredits)||packCredits<1||!Number.isSafeInteger(dailyCostLimitCents)||dailyCostLimitCents<1||dailyCostLimitCents>1000000||!Number.isSafeInteger(ipRequestsPerMinute)||ipRequestsPerMinute<1)throw Error('Invalid service limits');
 const dailyCostLimitNanos=dailyCostLimitCents*10000000,clients=new Map();
 const throttle=req=>{
  if(req.method==='GET')return;
  const forwarded=req.headers['x-forwarded-for'],ip=(typeof forwarded==='string'?forwarded.split(',')[0].trim():req.socket.remoteAddress)||'unknown',now=Date.now(),minute=now-now%60000;
  const old=clients.get(ip),count=old?.minute===minute?old.count+1:1;clients.set(ip,{minute,count});
  if(clients.size>10000)for(const [key,value] of clients)if(value.minute<minute)clients.delete(key);
  if(count>ipRequestsPerMinute)throw error(429,'Too many requests. Try again shortly.');
 };
 const decodeTransaction=async(signed,account)=>{
  let t;try{t=await verifyTransaction(signed);}catch{throw error(403,'Apple purchase verification failed.');}
  if(t.productId!==productID||t.type!==productType||t.quantity!==1||typeof t.transactionId!=='string'||typeof t.appAccountToken!=='string'||(account&&t.appAccountToken.toLowerCase()!==account.toLowerCase()))throw error(403,'Purchase does not match this account or product.');
  if(productType!=='Consumable'&&(!Number.isSafeInteger(t.expiresDate)||t.expiresDate<=0))throw error(403,'Missing subscription expiry.');
  return {...t,appAccountToken:t.appAccountToken.toLowerCase()};
 };
 const fulfill=(t,account)=>{
  if(t.revocationDate){if(productType==='Consumable')ledger.revoke(account,t.transactionId,packCredits);else ledger.revokeSubscription(account,t.transactionId);throw error(403,'This purchase has been refunded or revoked.');}
  if(productType==='Consumable')ledger.purchase(account,t.transactionId,packCredits);
  else ledger.subscription(account,t.transactionId,t.expiresDate,packCredits);
 };
 const transactions=async(signed,account,requireActive=true)=>{
  const t=await decodeTransaction(signed,account);
  if(requireActive&&productType!=='Consumable'&&t.expiresDate<=Date.now())throw error(403,'This subscription period has expired.');
  fulfill(t,account);return t;
 };
  const server=http.createServer(async(req,res)=>{
  const reply=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  try{
   if(req.headers.origin)throw error(403,'Browser requests are not supported.');
   throttle(req);
   if(req.method==='GET'&&req.url==='/healthz')return reply(200,{ok:true});
   if(req.method==='GET'&&req.url==='/v1/catalog')return reply(200,{ok:true,models:MODELS,productID,packCredits,productType});
   let account;
   if(!['/v1/register','/v1/apple-notifications'].includes(req.url))account=ledger.authenticate((req.headers.authorization||'').replace(/^Bearer /,''));
   if(req.method==='DELETE'&&req.url==='/v1/account'){ledger.deleteAccount(account.id);return reply(200,{ok:true});}
   const snapshot=promptSource();
   if(req.method==='GET'&&req.url==='/v1/account')return reply(200,{ok:true,...ledger.account(account.id),models:MODELS,productID,packCredits,productType,promptRevision:snapshot.revision});
   if(req.method!=='POST'||!['/v1/rewrite','/v1/register','/v1/purchases','/v1/apple-notifications'].includes(req.url))throw error(404,'Not found.');
   if(!req.headers['content-type']?.startsWith('application/json'))throw error(415,'JSON required.');
   let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>160000)throw error(413,'Request too large.');}
   let input;try{input=JSON.parse(raw);}catch{throw error(400,'Invalid JSON.');}
   if(req.url==='/v1/apple-notifications'){
    let n;try{n=await verifyNotification(input.signedPayload);}catch{throw error(403,'Invalid Apple notification.');}
    if(['REFUND','REVOKE'].includes(n.notificationType)){
     const t=await decodeTransaction(n.data?.signedTransactionInfo);
     if(!ledger.isDeleted(t.appAccountToken)){if(productType==='Consumable')ledger.revoke(t.appAccountToken,t.transactionId,packCredits);else ledger.revokeSubscription(t.appAccountToken,t.transactionId);}
    }
    if(n.notificationType==='REFUND_REVERSED'){
     const t=await decodeTransaction(n.data?.signedTransactionInfo);
     if(!ledger.isDeleted(t.appAccountToken)){
      if(!ledger.exists(t.appAccountToken))ledger.issue(t.appAccountToken,0);
      if(productType==='Consumable')ledger.restore(t.appAccountToken,t.transactionId);else ledger.restoreSubscription(t.appAccountToken,t.transactionId,t.expiresDate,packCredits);
     }
    }
    if(['SUBSCRIBED','DID_RENEW'].includes(n.notificationType)){
     const t=await decodeTransaction(n.data?.signedTransactionInfo);
     if(!ledger.isDeleted(t.appAccountToken)){
      if(!ledger.exists(t.appAccountToken))ledger.issue(t.appAccountToken,0);
      fulfill(t,t.appAccountToken);
     }
    }
    return reply(200,{ok:true});
   }
   if(req.url==='/v1/register'){
    const t=await decodeTransaction(input.signedTransaction);
    if(ledger.isDeleted(t.appAccountToken))throw error(410,'This Pink Glasses account was deleted. Manage the Apple subscription before purchasing again.');
    if(productType!=='Consumable'&&t.expiresDate<=Date.now())throw error(403,'This subscription period has expired.');
    if(t.revocationDate)throw error(403,'This purchase has been refunded or revoked.');
    let token;
    if(ledger.exists(t.appAccountToken)){
     fulfill(t,t.appAccountToken);
     token=ledger.rotate(t.appAccountToken);
    }else{
     token=ledger.issue(t.appAccountToken,0).token;
     fulfill(t,t.appAccountToken);
    }
    return reply(200,{ok:true,token,...ledger.account(t.appAccountToken)});
   }
   if(req.url==='/v1/purchases'){await transactions(input.signedTransaction,account.id);return reply(200,{ok:true,...ledger.account(account.id)});}
   if(!Object.hasOwn(MODELS,input.model))throw error(400,'Choose Luna or Terra.');
   if(typeof input.requestID!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(input.requestID))throw error(400,'Invalid request ID.');
   const rows=validateRows(input.comments),settings=validateSettings(input.settings),cost=rows.length*MODELS[input.model];
   const fingerprint=hash(JSON.stringify([input.model,rows,settings,snapshot.revision]));
   const estimate=estimateRequestCostNanos(input.model,rows,settings,snapshot);
   const cached=ledger.reserve(account.id,input.requestID,fingerprint,cost,{premium:input.model==='gpt-6.1-terra',model:input.model,estimatedCostNanos:estimate.costNanos,dailyCostLimitNanos});
   if(cached)return reply(200,{...cached,credits:ledger.account(account.id).credits,usage:ledger.account(account.id).usage});
   try{
    const generated=await provider(input.model)(rows,settings,snapshot),rewrites=Array.isArray(generated)?generated:generated.rewrites,usage=Array.isArray(generated)?{}:generated.usage;
    const result={ok:true,rewrites,credits:ledger.account(account.id).credits,usage:ledger.account(account.id).usage,creditsUsed:cost,model:input.model,promptRevision:snapshot.revision};
    ledger.complete(account.id,input.requestID,result,usage);return reply(200,result);
   }catch(e){ledger.fail(account.id,input.requestID,e.usage);throw e;}
  }catch(e){reply(e.status||502,{ok:false,error:e.status?e.message:'Service unavailable. Originals retained.'});}
 });
 server.requestTimeout=60000;server.headersTimeout=65000;return server;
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
  const server=createService({ledger,provider:m=>openaiProvider(env.OPENAI_API_KEY,m),verifyTransaction:s=>verifier.verifyAndDecodeTransaction(s),verifyNotification:s=>verifier.verifyAndDecodeNotification(s),productID:env.APPLE_PRODUCT_ID,packCredits:Number(env.PINK_PACK_CREDITS||500),dailyCostLimitCents:Number(env.PINK_DAILY_COST_LIMIT_CENTS||1000),ipRequestsPerMinute:Number(env.PINK_IP_REQUESTS_PER_MINUTE||120)});
  const host=env.HOST||'127.0.0.1';
  server.listen(Number(env.PORT||43129),host,()=>console.log(`Pink Glasses paid service ready on ${host}. Use an HTTPS reverse proxy.`));
 }catch(e){console.error('Service setup failed: '+e.message);process.exitCode=1;}
}
module.exports={createService};
