'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(x).digest('hex');
const error=(status,message)=>Object.assign(new Error(message),{status});
class Ledger{
 constructor(file){
  this.db=new DatabaseSync(file);this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, credits INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS account_tokens(token TEXT PRIMARY KEY, account TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS deleted_accounts(id TEXT PRIMARY KEY, deleted INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS purchases(id TEXT PRIMARY KEY, account TEXT NOT NULL, credits INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS jobs(account TEXT NOT NULL, id TEXT NOT NULL, fingerprint TEXT NOT NULL, cost INTEGER NOT NULL, state TEXT NOT NULL, result TEXT, created INTEGER NOT NULL, PRIMARY KEY(account,id));`);
  const columns=this.db.prepare('PRAGMA table_info(accounts)').all().map(c=>c.name);
  for(const [name,type] of Object.entries({monthly:'INTEGER NOT NULL DEFAULT 0',monthly_limit:'INTEGER NOT NULL DEFAULT 500',period_end:'INTEGER NOT NULL DEFAULT 0',cycle:"TEXT NOT NULL DEFAULT ''",capacity:'INTEGER NOT NULL DEFAULT 500'}))if(!columns.includes(name))this.db.exec(`ALTER TABLE accounts ADD COLUMN ${name} ${type}`);
  const jobColumns=this.db.prepare('PRAGMA table_info(jobs)').all().map(c=>c.name);
  for(const [name,type] of Object.entries({bucket:"TEXT NOT NULL DEFAULT 'credits'",model:"TEXT NOT NULL DEFAULT ''",input_tokens:'INTEGER NOT NULL DEFAULT 0',output_tokens:'INTEGER NOT NULL DEFAULT 0',cached_input_tokens:'INTEGER NOT NULL DEFAULT 0',cache_write_30m_tokens:'INTEGER NOT NULL DEFAULT 0',cache_write_12h_tokens:'INTEGER NOT NULL DEFAULT 0',cost_nanos:'INTEGER NOT NULL DEFAULT 0',estimated_cost_nanos:'INTEGER NOT NULL DEFAULT 0'}))if(!jobColumns.includes(name))this.db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${type}`);
  this.db.exec(`CREATE TABLE IF NOT EXISTS cycles(id TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS usage_daily(day INTEGER NOT NULL, model TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, cached_input_tokens INTEGER NOT NULL DEFAULT 0, cache_write_30m_tokens INTEGER NOT NULL DEFAULT 0, cache_write_12h_tokens INTEGER NOT NULL DEFAULT 0, cost_nanos INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,model));`);
  const usageColumns=this.db.prepare('PRAGMA table_info(usage_daily)').all().map(c=>c.name);
  for(const name of ['cached_input_tokens','cache_write_30m_tokens','cache_write_12h_tokens'])if(!usageColumns.includes(name))this.db.exec(`ALTER TABLE usage_daily ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`);
  this.db.prepare("DELETE FROM jobs WHERE state!='pending' AND created<?").run(Date.now()-48*60*60*1000);
 }
 transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 issue(id=randomUUID(),credits=0){
  if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)||!Number.isSafeInteger(credits)||credits<0)throw Error('Invalid account');
  if(this.isDeleted(id.toLowerCase()))throw error(410,'This account was deleted.');
  const token=randomBytes(32).toString('hex');
  this.db.prepare('INSERT INTO accounts(id,token,credits,capacity) VALUES(?,?,?,?)').run(id.toLowerCase(),hash(token),credits,credits);
  return {id:id.toLowerCase(),token};
 }
 create(credits=0){return this.issue(randomUUID(),credits);}
 exists(id){return !!this.db.prepare('SELECT 1 FROM accounts WHERE id=?').get(id);}
 isDeleted(id){return !!this.db.prepare('SELECT 1 FROM deleted_accounts WHERE id=?').get(id);}
 rotate(id){
  if(!this.exists(id))throw error(401,'Account not found.');
  const token=randomBytes(32).toString('hex');
  this.db.prepare('INSERT INTO account_tokens(token,account,created) VALUES(?,?,?)').run(hash(token),id,Date.now());
  return token;
 }
 authenticate(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw error(401,'Invalid account code.');
  const digest=hash(token);
  const a=this.db.prepare('SELECT * FROM accounts WHERE token=?').get(digest)||this.db.prepare('SELECT accounts.* FROM account_tokens JOIN accounts ON accounts.id=account_tokens.account WHERE account_tokens.token=?').get(digest);
  if(!a)throw error(401,'Invalid account code.');return a;
 }
 deleteAccount(id){this.transaction(()=>{
  if(!this.exists(id))throw error(401,'Account not found.');
  this.db.prepare('DELETE FROM jobs WHERE account=?').run(id);
  this.db.prepare('DELETE FROM purchases WHERE account=?').run(id);
  this.db.prepare('DELETE FROM cycles WHERE account=?').run(id);
  this.db.prepare('DELETE FROM account_tokens WHERE account=?').run(id);
  this.db.prepare('INSERT OR IGNORE INTO deleted_accounts(id,deleted) VALUES(?,?)').run(id,Date.now());
  this.db.prepare('DELETE FROM accounts WHERE id=?').run(id);
 });}
 account(id){const a=this.db.prepare('SELECT * FROM accounts WHERE id=?').get(id);if(!a)throw error(401,'Account not found.');const subscribed=a.period_end>Date.now();const remaining=subscribed?a.monthly:a.credits,total=subscribed?a.monthly_limit:a.capacity;return {id:a.id,credits:remaining,paid:subscribed?1:a.paid,subscriptionActive:subscribed,usage:{plan:subscribed||a.paid?'paid':'free',remaining,total,percent:Math.max(0,Math.min(100,Math.floor(remaining/Math.max(1,total)*100))),expires:subscribed?a.period_end:null}};}
 subscription(account,id,expires,limit){return this.transaction(()=>{
  this.account(account);const old=this.db.prepare('SELECT * FROM cycles WHERE id=?').get(id);
  if(old){if(old.account!==account)throw error(403,'Subscription belongs to another account.');return false;}
  this.db.prepare('INSERT INTO cycles(id,account,expires) VALUES(?,?,?)').run(id,account,expires);
  this.db.prepare('UPDATE accounts SET monthly=?,monthly_limit=?,period_end=?,cycle=? WHERE id=? AND period_end<?').run(limit,limit,expires,id,account,expires);return true;
 });}
 revokeSubscription(account,id){this.transaction(()=>{const old=this.db.prepare('SELECT * FROM cycles WHERE id=?').get(id);if(old&&old.account!==account)throw error(403,'Subscription account mismatch.');if(!old)this.db.prepare('INSERT INTO cycles VALUES(?,?,0,1)').run(id,account);else this.db.prepare('UPDATE cycles SET revoked=1 WHERE id=?').run(id);this.db.prepare("UPDATE accounts SET period_end=0 WHERE id=? AND cycle=?").run(account,id);});}
 restoreSubscription(account,id,expires,limit){this.transaction(()=>{
  const old=this.db.prepare('SELECT * FROM cycles WHERE id=?').get(id);if(!old||old.account!==account)throw error(403,'Subscription reversal mismatch.');
  this.db.prepare('UPDATE cycles SET revoked=0,expires=? WHERE id=?').run(expires,id);
  this.db.prepare('UPDATE accounts SET period_end=? WHERE id=? AND cycle=?').run(expires,account,id);
  this.db.prepare('UPDATE accounts SET monthly=?,monthly_limit=?,period_end=?,cycle=? WHERE id=? AND period_end<?').run(limit,limit,expires,id,account,expires);
 });}
 reserve(a,id,fingerprint,cost,{premium=false,model='',estimatedCostNanos=0,dailyCostLimitNanos}={}){return this.transaction(()=>{
  if(!Number.isSafeInteger(estimatedCostNanos)||estimatedCostNanos<0||!Number.isSafeInteger(dailyCostLimitNanos)||dailyCostLimitNanos<1||typeof model!=='string'||!model)throw Error('Invalid cost budget');
  this.db.prepare("DELETE FROM jobs WHERE state!='pending' AND created<?").run(Date.now()-48*60*60*1000);
  const old=this.db.prepare('SELECT * FROM jobs WHERE account=? AND id=?').get(a,id);
  if(old){if(old.fingerprint!==fingerprint)throw error(409,'Request ID already used for different content.');if(old.state==='done')return JSON.parse(old.result);throw error(409,'Request is still pending or failed. Check balance before retrying.');}
  const cached=this.db.prepare("SELECT result FROM jobs WHERE account=? AND fingerprint=? AND state='done' AND created>? ORDER BY created DESC LIMIT 1").get(a,fingerprint,Date.now()-86400000);
  if(cached)return {...JSON.parse(cached.result),creditsUsed:0};
  const account=this.account(a);if(premium&&!account.paid)throw error(402,'Terra is available with an active subscription.');
  if(account.credits<cost)throw error(402,'Not enough monthly usage. Open Pink Glasses to manage the subscription or choose Luna.');
  const now=Date.now(),day=now-now%86400000;
  const spent=this.db.prepare('SELECT COALESCE(SUM(cost_nanos),0) AS n FROM usage_daily WHERE day=?').get(day).n;
  const pending=this.db.prepare("SELECT COALESCE(SUM(estimated_cost_nanos),0) AS n FROM jobs WHERE state='pending' AND created>=?").get(day).n;
  if(spent+pending+estimatedCostNanos>dailyCostLimitNanos)throw error(429,'Service daily cost safety limit reached. Try again later.');
  if(this.db.prepare("SELECT 1 FROM jobs WHERE account=? AND (state='pending' OR created>?)").get(a,now-15000))throw error(429,'Wait before the next batch.');
  const bucket=account.subscriptionActive?'monthly':'credits';
  this.db.prepare(`UPDATE accounts SET ${bucket}=${bucket}-? WHERE id=?`).run(cost,a);
  this.db.prepare("INSERT INTO jobs(account,id,fingerprint,cost,state,result,created,bucket,model,estimated_cost_nanos) VALUES(?,?,?,?, 'pending',NULL,?,?,?,?)").run(a,id,fingerprint,cost,now,bucket==='monthly'?'monthly:'+this.db.prepare('SELECT cycle FROM accounts WHERE id=?').get(a).cycle:bucket,model,estimatedCostNanos);return null;
 });}
 usage(value={}){const safe=name=>Number.isSafeInteger(value?.[name])&&value[name]>=0?value[name]:0;return {inputTokens:safe('inputTokens'),outputTokens:safe('outputTokens'),cachedInputTokens:safe('cachedInputTokens'),cacheWrite30mTokens:safe('cacheWrite30mTokens'),cacheWrite12hTokens:safe('cacheWrite12hTokens'),costNanos:safe('costNanos')};}
 recordUsage(job,usage){
  if(!usage.inputTokens&&!usage.outputTokens&&!usage.costNanos)return;
  const day=job.created-job.created%86400000;
  this.db.prepare(`INSERT INTO usage_daily(day,model,requests,input_tokens,output_tokens,cached_input_tokens,cache_write_30m_tokens,cache_write_12h_tokens,cost_nanos) VALUES(?,?,1,?,?,?,?,?,?)
   ON CONFLICT(day,model) DO UPDATE SET requests=requests+1,input_tokens=input_tokens+excluded.input_tokens,output_tokens=output_tokens+excluded.output_tokens,cached_input_tokens=cached_input_tokens+excluded.cached_input_tokens,cache_write_30m_tokens=cache_write_30m_tokens+excluded.cache_write_30m_tokens,cache_write_12h_tokens=cache_write_12h_tokens+excluded.cache_write_12h_tokens,cost_nanos=cost_nanos+excluded.cost_nanos`).run(day,job.model,usage.inputTokens,usage.outputTokens,usage.cachedInputTokens,usage.cacheWrite30mTokens,usage.cacheWrite12hTokens,usage.costNanos);
 }
 complete(a,id,result,value={}){this.transaction(()=>{const job=this.db.prepare("SELECT * FROM jobs WHERE account=? AND id=? AND state='pending'").get(a,id);if(!job)return;const usage=this.usage(value);this.db.prepare("UPDATE jobs SET state='done',result=?,input_tokens=?,output_tokens=?,cached_input_tokens=?,cache_write_30m_tokens=?,cache_write_12h_tokens=?,cost_nanos=? WHERE account=? AND id=? AND state='pending'").run(JSON.stringify(result),usage.inputTokens,usage.outputTokens,usage.cachedInputTokens,usage.cacheWrite30mTokens,usage.cacheWrite12hTokens,usage.costNanos,a,id);this.recordUsage(job,usage);});}
 fail(a,id,value={}){this.transaction(()=>{const job=this.db.prepare("SELECT * FROM jobs WHERE account=? AND id=? AND state='pending'").get(a,id);if(job){const usage=this.usage(value);if(job.bucket.startsWith('monthly:'))this.db.prepare('UPDATE accounts SET monthly=MIN(monthly_limit,monthly+?) WHERE id=? AND cycle=?').run(job.cost,a,job.bucket.slice(8));else this.db.prepare('UPDATE accounts SET credits=credits+? WHERE id=?').run(job.cost,a);this.db.prepare("UPDATE jobs SET state='failed',input_tokens=?,output_tokens=?,cached_input_tokens=?,cache_write_30m_tokens=?,cache_write_12h_tokens=?,cost_nanos=? WHERE account=? AND id=?").run(usage.inputTokens,usage.outputTokens,usage.cachedInputTokens,usage.cacheWrite30mTokens,usage.cacheWrite12hTokens,usage.costNanos,a,id);this.recordUsage(job,usage);}});}
  recover(){const jobs=this.db.prepare("SELECT account,id FROM jobs WHERE state='pending'").all();for(const j of jobs)this.fail(j.account,j.id);}
 usageReport(days=30){if(!Number.isSafeInteger(days)||days<1||days>366)throw Error('Invalid report range');const now=Date.now(),today=now-now%86400000,since=today-(days-1)*86400000;return this.db.prepare('SELECT day,model,requests,input_tokens AS inputTokens,output_tokens AS outputTokens,cached_input_tokens AS cachedInputTokens,cache_write_30m_tokens AS cacheWrite30mTokens,cache_write_12h_tokens AS cacheWrite12hTokens,cost_nanos AS costNanos FROM usage_daily WHERE day>=? ORDER BY day DESC,model').all(since);}
 purchase(account,id,credits){return this.transaction(()=>{const old=this.db.prepare('SELECT * FROM purchases WHERE id=?').get(id);if(old){if(old.account!==account)throw error(403,'Purchase belongs to another account.');return false;}this.account(account);this.db.prepare('INSERT INTO purchases(id,account,credits) VALUES(?,?,?)').run(id,account,credits);this.db.prepare('UPDATE accounts SET credits=credits+?,paid=1 WHERE id=?').run(credits,account);return true;});}
 revoke(account,id,credits){this.transaction(()=>{const old=this.db.prepare('SELECT * FROM purchases WHERE id=?').get(id);if(!old){this.db.prepare('INSERT INTO purchases VALUES(?,?,?,1)').run(id,account,credits);return;}if(old.account!==account)throw error(403,'Purchase account mismatch.');if(!old.revoked){this.db.prepare('UPDATE accounts SET credits=credits-? WHERE id=?').run(old.credits,account);this.db.prepare('UPDATE purchases SET revoked=1 WHERE id=?').run(id);}});}
 restore(account,id){this.transaction(()=>{const old=this.db.prepare('SELECT * FROM purchases WHERE id=?').get(id);if(!old||old.account!==account)throw error(403,'Purchase reversal mismatch.');if(old.revoked){this.db.prepare('UPDATE accounts SET credits=credits+? WHERE id=?').run(old.credits,account);this.db.prepare('UPDATE purchases SET revoked=0 WHERE id=?').run(id);}});}
 close(){this.db.close();}
}
module.exports={Ledger,hash,error};
