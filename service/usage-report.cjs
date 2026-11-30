'use strict';
const {Ledger}=require('./ledger.cjs');
if(!process.env.PINK_DATABASE)throw Error('Set PINK_DATABASE to the same database used by the service.');
const days=Number(process.argv[2]||30),ledger=new Ledger(process.env.PINK_DATABASE);
try{
 const rows=ledger.usageReport(days),totals={requests:0,inputTokens:0,outputTokens:0,cachedInputTokens:0,cacheWrite30mTokens:0,cacheWrite12hTokens:0,costNanos:0};
 for(const row of rows){
  for(const name of Object.keys(totals))totals[name]+=row[name]||0;
  console.log([new Date(row.day).toISOString().slice(0,10),row.model,`${row.requests} requests`,`${row.inputTokens} input`,`${row.cachedInputTokens} cached`,`${row.cacheWrite30mTokens} cache-write-30m`,`${row.cacheWrite12hTokens} cache-write-12h`,`${row.outputTokens} output`,`$${(row.costNanos/1e9).toFixed(6)}`].join('  '));
 }
 console.log(`Total (${days} days): ${totals.requests} requests, ${totals.inputTokens} input tokens (${totals.cachedInputTokens} cached, ${totals.cacheWrite30mTokens} 30m writes, ${totals.cacheWrite12hTokens} 12h writes), ${totals.outputTokens} output tokens, $${(totals.costNanos/1e9).toFixed(6)}`);
}finally{ledger.close();}
