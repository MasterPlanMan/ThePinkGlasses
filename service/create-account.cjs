'use strict';
const {Ledger}=require('./ledger.cjs');
if(!process.env.PINK_DATABASE)throw Error('Set PINK_DATABASE to the same database used by the service.');
const ledger=new Ledger(process.env.PINK_DATABASE);
try{const account=ledger.create(500);console.log('Private pilot account code (keep secret; also used for recovery):\n'+account.token);}finally{ledger.close();}
