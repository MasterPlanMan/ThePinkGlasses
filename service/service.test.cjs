const {test}=require('node:test'),assert=require('node:assert/strict');
const {Ledger}=require('./ledger.cjs'),{createService}=require('./server.cjs');
const {DatabaseSync}=require('node:sqlite'),{mkdtempSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const budget=(model='gpt-6-luna',estimatedCostNanos=100,dailyCostLimitNanos=1000000000)=>({premium:model==='gpt-6.1-terra',model,estimatedCostNanos,dailyCostLimitNanos});
test('existing ledgers migrate token and cached-cost telemetry columns in place',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pink-ledger-migration-')),file=join(dir,'old.sqlite'),db=new DatabaseSync(file);
 db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,token TEXT UNIQUE NOT NULL,credits INTEGER NOT NULL,paid INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE account_tokens(token TEXT PRIMARY KEY,account TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE deleted_accounts(id TEXT PRIMARY KEY,deleted INTEGER NOT NULL);
 CREATE TABLE purchases(id TEXT PRIMARY KEY,account TEXT NOT NULL,credits INTEGER NOT NULL,revoked INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE jobs(account TEXT NOT NULL,id TEXT NOT NULL,fingerprint TEXT NOT NULL,cost INTEGER NOT NULL,state TEXT NOT NULL,result TEXT,created INTEGER NOT NULL,PRIMARY KEY(account,id));
 CREATE TABLE usage_daily(day INTEGER NOT NULL,model TEXT NOT NULL,requests INTEGER NOT NULL DEFAULT 0,input_tokens INTEGER NOT NULL DEFAULT 0,output_tokens INTEGER NOT NULL DEFAULT 0,cost_nanos INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day,model));`);db.close();
 const ledger=new Ledger(file);try{const jobColumns=ledger.db.prepare('PRAGMA table_info(jobs)').all().map(x=>x.name),usageColumns=ledger.db.prepare('PRAGMA table_info(usage_daily)').all().map(x=>x.name);for(const name of ['estimated_cost_nanos','cached_input_tokens','cache_write_30m_tokens','cache_write_12h_tokens'])assert.ok(jobColumns.includes(name));for(const name of ['cached_input_tokens','cache_write_30m_tokens','cache_write_12h_tokens'])assert.ok(usageColumns.includes(name));}finally{ledger.close();rmSync(dir,{recursive:true});}
});
test('usage ledger enforces paid premium model, exact costs, no overspend, refunds and idempotent purchases',()=>{
 const l=new Ledger(':memory:');const a=l.create(5),b=l.create(0);
 assert.equal(l.authenticate(a.token).id,a.id);assert.throws(()=>l.authenticate('wrong'));
 assert.throws(()=>l.reserve(a.id,'r','f',4,budget('gpt-6.1-terra')),/active subscription/);
 assert.equal(l.purchase(a.id,'apple1',10),true);assert.equal(l.purchase(a.id,'apple1',10),false);
 assert.throws(()=>l.purchase(b.id,'apple1',10),/another account/);
 l.reserve(a.id,'r','f',12,budget('gpt-6.1-terra'));assert.equal(l.account(a.id).credits,3);
 assert.throws(()=>l.reserve(a.id,'r2','f2',4,budget('gpt-6.1-terra')),/Not enough/);
 l.fail(a.id,'r');l.fail(a.id,'r');assert.equal(l.account(a.id).credits,15);
 l.revoke(a.id,'apple1',10);l.revoke(a.id,'apple1',10);assert.equal(l.account(a.id).credits,5);
 l.close();
});
test('pending crash recovery refunds once, completion replay is free and IDs cannot be repurposed',()=>{
 const l=new Ledger(':memory:'),a=l.create(500);
 l.reserve(a.id,'r','f',20,budget());l.recover();l.recover();assert.equal(l.account(a.id).credits,500);
 l.db.exec('DELETE FROM jobs');l.reserve(a.id,'r','f',20,budget());l.complete(a.id,'r',{rewrites:[],creditsUsed:20});
 assert.deepEqual(l.reserve(a.id,'r','f',20,budget()),{rewrites:[],creditsUsed:20});
 assert.equal(l.reserve(a.id,'new','f',20,budget()).creditsUsed,0);assert.equal(l.account(a.id).credits,480);
 assert.throws(()=>l.reserve(a.id,'r','different',1,budget()),/different content/);l.close();
});
test('daily dollar budget spans accounts, records actual usage, and refund-before-delivery cannot grant credits',()=>{
 const l=new Ledger(':memory:'),a=l.create(500),b=l.create(500);
 l.reserve(a.id,'first','f',1,budget('gpt-6-luna',600,1000));
 assert.throws(()=>l.reserve(b.id,'second','g',1,budget('gpt-6-luna',500,1000)),/daily cost safety limit/);
 assert.equal(l.account(b.id).credits,500);
 l.complete(a.id,'first',{}, {inputTokens:10,outputTokens:2,costNanos:200});
 const report=l.usageReport(1);assert.deepEqual(report.map(({model,requests,inputTokens,outputTokens,costNanos})=>({model,requests,inputTokens,outputTokens,costNanos})),[{model:'gpt-6-luna',requests:1,inputTokens:10,outputTokens:2,costNanos:200}]);
 l.reserve(b.id,'second','g',1,budget('gpt-6-luna',700,1000));
 l.revoke(a.id,'refunded',500);assert.equal(l.purchase(a.id,'refunded',500),false);
 assert.equal(l.account(a.id).credits,499);l.close();
});
test('monthly quota resets without rollover, repeats do not reset, expiry returns to free and late refunds cannot inflate a new month',()=>{
 const l=new Ledger(':memory:'),a=l.create(500),end=Date.now()+86400000;
 assert.equal(l.account(a.id).usage.percent,100);assert.equal(l.account(a.id).usage.plan,'free');
 l.subscription(a.id,'month1',end,500);l.reserve(a.id,'r1','f1',425,budget('gpt-6.1-terra'));
 assert.equal(l.account(a.id).usage.percent,15);assert.equal(l.account(a.id).usage.plan,'paid');
 l.subscription(a.id,'month1',end,500);assert.equal(l.account(a.id).credits,75);
 l.subscription(a.id,'month2',end+86400000,500);assert.equal(l.account(a.id).credits,500);
 l.fail(a.id,'r1');assert.equal(l.account(a.id).credits,500);
 l.revokeSubscription(a.id,'month1');assert.equal(l.account(a.id).credits,500);
 l.db.prepare('UPDATE accounts SET period_end=? WHERE id=?').run(Date.now()-1,a.id);
 assert.equal(l.account(a.id).usage.plan,'free');assert.equal(l.account(a.id).paid,0);
 l.revokeSubscription(a.id,'month2');l.subscription(a.id,'month2',end+86400000,500);assert.equal(l.account(a.id).subscriptionActive,false);
 l.close();
});
test('official Apple verifier rejects forged unsigned purchase data',async()=>{
 const {SignedDataVerifier,Environment}=require('@apple/app-store-server-library');
 const verifier=new SignedDataVerifier([],false,Environment.SANDBOX,'com.example.PinkGlasses');
 const payload=Buffer.from(JSON.stringify({transactionId:'fake',productId:'credits',bundleId:'com.example.PinkGlasses'})).toString('base64url');
 await assert.rejects(verifier.verifyAndDecodeTransaction('eyJhbGciOiJub25lIn0.'+payload+'.'));
});
test('monthly Apple renewal notifications refresh quota once and refunds end the matching period',async()=>{
 const l=new Ledger(':memory:'),a=l.create(500),end=Date.now()+86400000;
 const payload=id=>({transactionId:id,productId:'monthly',type:'Auto-Renewable Subscription',quantity:1,appAccountToken:a.id,expiresDate:id==='initial'?end:end+86400000});
 const s=createService({ledger:l,provider:()=>async r=>r,verifyTransaction:async id=>payload(id),verifyNotification:async type=>({notificationType:type,data:{signedTransactionInfo:'renewal'}}),productID:'monthly'});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 const post=async(path,body)=>{const r=await fetch('http://127.0.0.1:'+s.address().port+'/v1/'+path,{method:'POST',headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 try{
  assert.equal((await post('purchases',{signedTransaction:'initial'})).usage.plan,'paid');
  l.reserve(a.id,'first','first',400,budget('gpt-6.1-terra'));l.complete(a.id,'first',{});assert.equal(l.account(a.id).usage.percent,20);
  assert.equal((await post('apple-notifications',{signedPayload:'DID_RENEW'})).status,200);assert.equal(l.account(a.id).credits,500);
  l.db.prepare('UPDATE jobs SET created=?').run(Date.now()-16000);l.reserve(a.id,'second','second',100,budget('gpt-6.1-terra'));l.complete(a.id,'second',{});
  await post('apple-notifications',{signedPayload:'DID_RENEW'});assert.equal(l.account(a.id).credits,400);
  await post('apple-notifications',{signedPayload:'REFUND'});assert.equal(l.account(a.id).usage.plan,'free');
  await post('apple-notifications',{signedPayload:'REFUND_REVERSED'});assert.equal(l.account(a.id).usage.plan,'paid');assert.equal(l.account(a.id).credits,400);
  await post('apple-notifications',{signedPayload:'REFUND'});assert.equal(l.account(a.id).usage.plan,'free');
  await post('purchases',{signedTransaction:'renewal'});assert.equal(l.account(a.id).subscriptionActive,false);
 }finally{await new Promise(resolve=>s.close(resolve));l.close();}
});
test('public registration requires an active signed Apple subscription and supports multi-device recovery',async()=>{
 const {randomUUID}=require('node:crypto');
 const l=new Ledger(':memory:'),accountID=randomUUID(),end=Date.now()+86400000;
 const verifyTransaction=async signed=>{
  if(signed==='bad')throw Error();
  return {productId:'monthly',type:'Auto-Renewable Subscription',quantity:1,transactionId:'tx1',appAccountToken:accountID,expiresDate:signed==='expired'?Date.now()-1:end};
 };
 const s=createService({ledger:l,provider:()=>async r=>r,verifyTransaction,verifyNotification:async()=>{throw Error();},productID:'monthly'});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+s.address().port;
 const request=async(path,options={})=>{const r=await fetch(url+path,options);return {status:r.status,...await r.json()};};
 const register=signedTransaction=>request('/v1/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({signedTransaction})});
 try{
  assert.equal((await request('/healthz')).status,200);
  const catalog=await request('/v1/catalog');assert.equal(catalog.productID,'monthly');assert.equal(catalog.models['gpt-6-luna'],1);
  assert.equal((await register('bad')).status,403);
  assert.equal((await register('expired')).status,403);assert.equal(l.exists(accountID),false);
  const first=await register('active');assert.equal(first.status,200);assert.equal(first.subscriptionActive,true);assert.equal(first.credits,500);
  const second=await register('active');assert.equal(second.status,200);assert.notEqual(second.token,first.token);assert.equal(second.credits,500);
  for(const token of [first.token,second.token])assert.equal((await request('/v1/account',{headers:{Authorization:'Bearer '+token}})).status,200);
  assert.equal((await request('/v1/account',{method:'DELETE',headers:{Authorization:'Bearer '+first.token}})).status,200);
  assert.equal(l.isDeleted(accountID),true);assert.equal(l.exists(accountID),false);
  for(const token of [first.token,second.token])assert.equal((await request('/v1/account',{headers:{Authorization:'Bearer '+token}})).status,401);
  assert.equal((await register('active')).status,410);assert.equal(l.exists(accountID),false);
 }finally{await new Promise(resolve=>s.close(resolve));l.close();}
});
test('HTTP service verifies purchase account/product, charges Luna 1 and Terra 10, and refunds failures',async()=>{
 const l=new Ledger(':memory:'),a=l.create(500);let calls=0,fail=false;
 const s=createService({ledger:l,provider:model=>async rows=>{calls++;if(fail)throw Object.assign(Error('private failure'),{usage:{inputTokens:5,outputTokens:1,costNanos:1000}});return {rewrites:rows,usage:{inputTokens:100,outputTokens:10,costNanos:model==='gpt-6-luna'?15000:150000}};},verifyTransaction:async signed=>{
  if(signed==='bad')throw Error();return {productId:'credits',type:'Consumable',quantity:1,transactionId:signed,appAccountToken:signed==='other'?'other':a.id};
 },verifyNotification:async()=>{throw Error();},productID:'credits',productType:'Consumable'});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+s.address().port;
 const send=async(path,body,token=a.token)=>{const r=await fetch(url+'/v1/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,...await r.json()};};
 const batch={model:'gpt-6-luna',requestID:'r1',comments:[{id:'one',text:'bonjour'}],settings:{}};
 try{
  assert.equal((await send('account',null,'bad')).status,401);
  assert.equal((await send('rewrite',{...batch,model:'gpt-6.1-terra'})).status,402);assert.equal(calls,0);
  for(const signedTransaction of ['bad','other'])assert.equal((await send('purchases',{signedTransaction})).status,403);
  assert.equal((await send('rewrite',batch)).credits,499);assert.equal(calls,1);
  assert.equal((await send('rewrite',batch)).credits,499);assert.equal(calls,1);
  assert.equal((await send('purchases',{signedTransaction:'valid'})).credits,999);
  assert.equal((await send('purchases',{signedTransaction:'valid'})).credits,999);
  l.db.prepare('UPDATE jobs SET created=?').run(Date.now()-16000);
  assert.equal((await send('rewrite',{...batch,model:'gpt-6.1-terra',requestID:'r2'})).credits,989);
  l.db.prepare('UPDATE jobs SET created=?').run(Date.now()-16000);fail=true;
  assert.equal((await send('rewrite',{...batch,requestID:'r3',comments:[{id:'two',text:'different'}]})).status,502);
  assert.equal(l.account(a.id).credits,989);
  const usage=l.usageReport(1);assert.equal(usage.reduce((n,row)=>n+row.costNanos,0),166000);assert.equal(usage.reduce((n,row)=>n+row.requests,0),3);
 }finally{await new Promise(resolve=>s.close(resolve));l.close();}
});
test('non-GET requests are throttled by trusted proxy client IP',async()=>{
 const l=new Ledger(':memory:');
 const s=createService({ledger:l,provider:()=>async rows=>rows,verifyTransaction:async()=>{throw Error();},verifyNotification:async()=>{throw Error();},productID:'monthly',ipRequestsPerMinute:1});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+s.address().port;
 const post=()=>fetch(url+'/v1/register',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':'203.0.113.10'},body:'{}'});
 try{assert.equal((await post()).status,403);assert.equal((await post()).status,429);assert.equal((await fetch(url+'/healthz')).status,200);}
 finally{await new Promise(resolve=>s.close(resolve));l.close();}
});
