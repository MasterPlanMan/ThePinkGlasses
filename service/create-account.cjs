'use strict';
const {Ledger}=require('./ledger.cjs');
if(!process.env.PINK_DATABASE)throw Error('Set PINK_DATABASE to the same database used by the service.');
const ledger=new Ledger(process.env.PINK_DATABASE);
try{
 const credits=Number(process.env.PINK_INITIAL_ALLOWANCE||0);
 const account=ledger.create(credits);
 console.log('Private account recovery code (shown once):\n'+account.token);
}finally{ledger.close();}
