'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(x).digest('hex');
const error=(status,message)=>Object.assign(new Error(message),{status});
class Ledger{
 constructor(file){
  this.db=new DatabaseSync(file);this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, credits INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS purchases(id TEXT PRIMARY KEY, account TEXT NOT NULL, credits INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS jobs(account TEXT NOT NULL, id TEXT NOT NULL, fingerprint TEXT NOT NULL, cost INTEGER NOT NULL, state TEXT NOT NULL, result TEXT, created INTEGER NOT NULL, PRIMARY KEY(account,id));`);
  this.db.prepare("DELETE FROM jobs WHERE state!='pending' AND created<?").run(Date.now()-48*60*60*1000);
 }
 transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 create(credits=500){if(!Number.isSafeInteger(credits)||credits<0)throw Error('Invalid credits');const id=randomUUID(),token=randomBytes(32).toString('hex');this.db.prepare('INSERT INTO accounts(id,token,credits) VALUES(?,?,?)').run(id,hash(token),credits);return {id,token};}
 authenticate(token){if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw error(401,'Invalid account code.');const a=this.db.prepare('SELECT * FROM accounts WHERE token=?').get(hash(token));if(!a)throw error(401,'Invalid account code.');return a;}
 account(id){const a=this.db.prepare('SELECT id,credits,paid FROM accounts WHERE id=?').get(id);if(!a)throw error(401,'Account not found.');return a;}
 reserve(a,id,fingerprint,cost,mini,globalLimit){return this.transaction(()=>{
  this.db.prepare("DELETE FROM jobs WHERE state!='pending' AND created<?").run(Date.now()-48*60*60*1000);
  const old=this.db.prepare('SELECT * FROM jobs WHERE account=? AND id=?').get(a,id);
  if(old){if(old.fingerprint!==fingerprint)throw error(409,'Request ID already used for different content.');if(old.state==='done')return JSON.parse(old.result);throw error(409,'Request is still pending or failed. Check balance before retrying.');}
  const cached=this.db.prepare("SELECT result FROM jobs WHERE account=? AND fingerprint=? AND state='done' AND created>? ORDER BY created DESC LIMIT 1").get(a,fingerprint,Date.now()-86400000);
  if(cached)return {...JSON.parse(cached.result),creditsUsed:0};
  const account=this.account(a);if(mini&&!account.paid)throw error(402,'Mini is available after purchasing a credit pack.');
  if(account.credits<cost)throw error(402,'Not enough credits. Open Pink Glasses to add credits or choose nano.');
  const now=Date.now(),day=now-now%86400000;
  const used=this.db.prepare('SELECT COUNT(*) AS n FROM jobs WHERE created>=?').get(day).n;
  if(used>=globalLimit)throw error(429,'Service daily request limit reached.');
  if(this.db.prepare("SELECT 1 FROM jobs WHERE account=? AND (state='pending' OR created>?)").get(a,now-15000))throw error(429,'Wait before the next batch.');
  this.db.prepare('UPDATE accounts SET credits=credits-? WHERE id=?').run(cost,a);
  this.db.prepare("INSERT INTO jobs VALUES(?,?,?,?, 'pending',NULL,?)").run(a,id,fingerprint,cost,now);return null;
 });}
 complete(a,id,result){this.db.prepare("UPDATE jobs SET state='done',result=? WHERE account=? AND id=? AND state='pending'").run(JSON.stringify(result),a,id);}
 fail(a,id){this.transaction(()=>{const job=this.db.prepare("SELECT cost FROM jobs WHERE account=? AND id=? AND state='pending'").get(a,id);if(job){this.db.prepare('UPDATE accounts SET credits=credits+? WHERE id=?').run(job.cost,a);this.db.prepare("UPDATE jobs SET state='failed' WHERE account=? AND id=?").run(a,id);}});}
 recover(){const jobs=this.db.prepare("SELECT account,id FROM jobs WHERE state='pending'").all();for(const j of jobs)this.fail(j.account,j.id);}
 purchase(account,id,credits){return this.transaction(()=>{const old=this.db.prepare('SELECT * FROM purchases WHERE id=?').get(id);if(old){if(old.account!==account)throw error(403,'Purchase belongs to another account.');return false;}this.account(account);this.db.prepare('INSERT INTO purchases(id,account,credits) VALUES(?,?,?)').run(id,account,credits);this.db.prepare('UPDATE accounts SET credits=credits+?,paid=1 WHERE id=?').run(credits,account);return true;});}
 revoke(account,id,credits){this.transaction(()=>{const old=this.db.prepare('SELECT * FROM purchases WHERE id=?').get(id);if(!old){this.db.prepare('INSERT INTO purchases VALUES(?,?,?,1)').run(id,account,credits);return;}if(old.account!==account)throw error(403,'Purchase account mismatch.');if(!old.revoked){this.db.prepare('UPDATE accounts SET credits=credits-? WHERE id=?').run(old.credits,account);this.db.prepare('UPDATE purchases SET revoked=1 WHERE id=?').run(id);}});}
 close(){this.db.close();}
}
module.exports={Ledger,hash,error};
