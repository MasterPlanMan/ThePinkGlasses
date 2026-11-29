const {test}=require('node:test'),assert=require('node:assert/strict');
const {Ledger}=require('./ledger.cjs'),{createService}=require('./server.cjs');
test('credit ledger enforces paid mini, exact costs, no overspend, refunds and idempotent purchases',()=>{
 const l=new Ledger(':memory:');const a=l.create(5),b=l.create(0);
 assert.equal(l.authenticate(a.token).id,a.id);assert.throws(()=>l.authenticate('wrong'));
 assert.throws(()=>l.reserve(a.id,'r','f',4,true,100),/after purchasing/);
 assert.equal(l.purchase(a.id,'apple1',10),true);assert.equal(l.purchase(a.id,'apple1',10),false);
 assert.throws(()=>l.purchase(b.id,'apple1',10),/another account/);
 l.reserve(a.id,'r','f',12,true,100);assert.equal(l.account(a.id).credits,3);
 assert.throws(()=>l.reserve(a.id,'r2','f2',4,true,100),/Not enough/);
 l.fail(a.id,'r');l.fail(a.id,'r');assert.equal(l.account(a.id).credits,15);
 l.revoke(a.id,'apple1',10);l.revoke(a.id,'apple1',10);assert.equal(l.account(a.id).credits,5);
 l.close();
});
test('pending crash recovery refunds once, completion replay is free and IDs cannot be repurposed',()=>{
 const l=new Ledger(':memory:'),a=l.create(500);
 l.reserve(a.id,'r','f',20,false,100);l.recover();l.recover();assert.equal(l.account(a.id).credits,500);
 l.db.exec('DELETE FROM jobs');l.reserve(a.id,'r','f',20,false,100);l.complete(a.id,'r',{rewrites:[],creditsUsed:20});
 assert.deepEqual(l.reserve(a.id,'r','f',20,false,100),{rewrites:[],creditsUsed:20});
 assert.equal(l.reserve(a.id,'new','f',20,false,100).creditsUsed,0);assert.equal(l.account(a.id).credits,480);
 assert.throws(()=>l.reserve(a.id,'r','different',1,false,100),/different content/);l.close();
});
test('global budget spans accounts and refund-before-delivery cannot grant credits',()=>{
 const l=new Ledger(':memory:'),a=l.create(500),b=l.create(500);
 l.reserve(a.id,'first','f',1,false,1);
 assert.throws(()=>l.reserve(b.id,'second','g',1,false,1),/daily request limit/);
 assert.equal(l.account(b.id).credits,500);
 l.revoke(a.id,'refunded',500);assert.equal(l.purchase(a.id,'refunded',500),false);
 assert.equal(l.account(a.id).credits,499);l.close();
});
test('monthly quota resets without rollover, repeats do not reset, expiry returns to free and late refunds cannot inflate a new month',()=>{
 const l=new Ledger(':memory:'),a=l.create(500),end=Date.now()+86400000;
 assert.equal(l.account(a.id).usage.percent,100);assert.equal(l.account(a.id).usage.plan,'free');
 l.subscription(a.id,'month1',end,500);l.reserve(a.id,'r1','f1',425,true,100);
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
  l.reserve(a.id,'first','first',400,true,100);l.complete(a.id,'first',{});assert.equal(l.account(a.id).usage.percent,20);
  assert.equal((await post('apple-notifications',{signedPayload:'DID_RENEW'})).status,200);assert.equal(l.account(a.id).credits,500);
  l.db.prepare('UPDATE jobs SET created=?').run(Date.now()-16000);l.reserve(a.id,'second','second',100,true,100);l.complete(a.id,'second',{});
  await post('apple-notifications',{signedPayload:'DID_RENEW'});assert.equal(l.account(a.id).credits,400);
  await post('apple-notifications',{signedPayload:'REFUND'});assert.equal(l.account(a.id).usage.plan,'free');
  await post('purchases',{signedTransaction:'renewal'});assert.equal(l.account(a.id).subscriptionActive,false);
 }finally{await new Promise(resolve=>s.close(resolve));l.close();}
});
test('HTTP service verifies purchase account/product, charges nano 1 and mini 4, and refunds failures',async()=>{
 const l=new Ledger(':memory:'),a=l.create(500);let calls=0,fail=false;
 const s=createService({ledger:l,provider:model=>async rows=>{calls++;if(fail)throw Error('private failure');return rows;},verifyTransaction:async signed=>{
  if(signed==='bad')throw Error();return {productId:'credits',type:'Consumable',quantity:1,transactionId:signed,appAccountToken:signed==='other'?'other':a.id};
 },verifyNotification:async()=>{throw Error();},productID:'credits',productType:'Consumable'});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+s.address().port;
 const send=async(path,body,token=a.token)=>{const r=await fetch(url+'/v1/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,...await r.json()};};
 const batch={model:'gpt-5.4-nano',requestID:'r1',comments:[{id:'one',text:'bonjour'}],settings:{}};
 try{
  assert.equal((await send('account',null,'bad')).status,401);
  assert.equal((await send('rewrite',{...batch,model:'gpt-5.4-mini'})).status,402);assert.equal(calls,0);
  for(const signedTransaction of ['bad','other'])assert.equal((await send('purchases',{signedTransaction})).status,403);
  assert.equal((await send('rewrite',batch)).credits,499);assert.equal(calls,1);
  assert.equal((await send('rewrite',batch)).credits,499);assert.equal(calls,1);
  assert.equal((await send('purchases',{signedTransaction:'valid'})).credits,999);
  assert.equal((await send('purchases',{signedTransaction:'valid'})).credits,999);
  l.db.prepare('UPDATE jobs SET created=?').run(Date.now()-16000);
  assert.equal((await send('rewrite',{...batch,model:'gpt-5.4-mini',requestID:'r2'})).credits,995);
  l.db.prepare('UPDATE jobs SET created=?').run(Date.now()-16000);fail=true;
  assert.equal((await send('rewrite',{...batch,requestID:'r3',comments:[{id:'two',text:'different'}]})).status,502);
  assert.equal(l.account(a.id).credits,995);
 }finally{await new Promise(resolve=>s.close(resolve));l.close();}
});
