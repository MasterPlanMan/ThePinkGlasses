const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('comment indicator changes from queued to processing to unchanged and clears on pause',async()=>{
 let listener,tick,finish,now=10000;const nodes=[];
 const article={isConnected:true,getAttribute:()=> 'Comment by Example',querySelector:()=>null,getBoundingClientRect:()=>({top:10,bottom:60,left:0,right:200,width:200,height:50}),querySelectorAll:selector=>selector==='[dir="auto"]'?[block]:[]};
 const block={isConnected:true,textContent:'hello',style:{display:''},closest:selector=>selector==='[role="article"]'?article:null,querySelector:()=>null,contains:()=>false,cloneNode:()=>({textContent:'hello',querySelectorAll:()=>[]}),before:node=>{node.isConnected=true;nodes.push(node);}};
 const sandbox={Date:{now:()=>now},location:{href:'https://www.facebook.com/reel/test'},innerHeight:800,innerWidth:1200,getComputedStyle:()=>({visibility:'visible'}),document:{getElementById:()=>null,querySelectorAll:()=>[article],createElement:()=>({dataset:{},style:{cssText:''},setAttribute(){},remove(){this.isConnected=false;},animate:()=>({cancel(){}})})},setInterval:fn=>(tick=fn,1),pinkCommentUtils:require('./extension/comment-utils.js'),chrome:{runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onMessage:{addListener:fn=>listener=fn},sendMessage:async msg=>msg.type==='health'?{ok:true,promptRevision:'v1'}:new Promise(resolve=>finish=resolve)}}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/extension/content.js','utf8'),sandbox);
 const send=type=>listener({type},{id:'test',url:'chrome-extension://test/popup.html'},()=>{});
 const current=()=>nodes.filter(n=>n.isConnected);
 send('pink-toggle');await new Promise(setImmediate);
 assert.equal(current().length,1);assert.equal(current()[0].dataset.pinkIndicator,'queued');
 now+=4500;const request=tick();assert.equal(current()[0].dataset.pinkIndicator,'processing');
 finish({ok:true,promptRevision:'v1',rewrites:[{id:'0',text:'hello'}],requests:1,maxRequests:100});await request;
 assert.equal(current().length,1);assert.equal(current()[0].dataset.pinkIndicator,'unchanged');assert.equal(current()[0].textContent,'✓');assert.equal(block.style.display,'');
 await tick();assert.equal(current().length,1);
 sandbox.location.href='https://www.facebook.com/reel/next';await tick();
 assert.equal(current().length,1);assert.equal(current()[0].dataset.pinkIndicator,'queued');
 send('pink-toggle');assert.equal(current().length,0);
});
test('toolbar state survives popup reopen and only accepts extension popup messages',()=>{
 let listener;
 const sandbox={location:{href:'https://www.facebook.com/reel/test'},document:{getElementById:()=>null,querySelectorAll:()=>[]},setInterval:()=>1,clearInterval(){},pinkCommentUtils:require('./extension/comment-utils.js'),chrome:{runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onMessage:{addListener:fn=>listener=fn},sendMessage:async()=>({ok:true,promptRevision:'v1'})}}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/extension/content.js','utf8'),sandbox);
 const sender={id:'test',url:'chrome-extension://test/popup.html'};
 const send=(message,who=sender)=>{let result;listener(message,who,value=>result=value);return result;};
 assert.equal(send({type:'pink-state'}).enabled,false);
 const settings={annoyance:3,clown:2,echo:-1,politeness:-1};
 send({type:'pink-settings',settings,loaded:true});
 // A newly opened popup asks for state rather than resetting the content script.
 const reopened=send({type:'pink-state'});assert.equal(reopened.settings.clown,2);assert.equal(reopened.settings.politeness,-1);assert.equal(reopened.loaded,true);
 assert.equal(send({type:'pink-settings',settings:{...settings,echo:99},loaded:true}).error,'Invalid settings');
 assert.equal(send({type:'pink-toggle'},{id:'test',url:'https://www.facebook.com/'}),undefined);
 assert.equal(send({type:'pink-state'}).enabled,false);
 assert.equal(send({type:'pink-toggle'}).enabled,true);
 assert.equal(send({type:'pink-toggle'}).enabled,false);
});
test('coverage distinguishes offscreen comments from unsupported layouts',async()=>{
 let listener,tick;
 const article=(top)=>({getAttribute:()=> 'Comment by Example',querySelector:()=>null,querySelectorAll:()=>[],getBoundingClientRect:()=>({top,bottom:top+50,left:0,right:200,width:200,height:50})});
 const articles=[article(10),article(2000)];
 const sandbox={location:{href:'https://www.facebook.com/reel/test'},innerHeight:800,innerWidth:1200,getComputedStyle:()=>({visibility:'visible'}),document:{getElementById:()=>null,querySelectorAll:()=>articles},setInterval:fn=>(tick=fn,1),pinkCommentUtils:require('./extension/comment-utils.js'),chrome:{runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onMessage:{addListener:fn=>listener=fn},sendMessage:async()=>({ok:true,promptRevision:'v1'})}}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/extension/content.js','utf8'),sandbox);
 const send=message=>{let result;listener(message,{id:'test',url:'chrome-extension://test/popup.html'},r=>result=r);return result;};
 send({type:'pink-toggle'});await new Promise(setImmediate);
 let c=send({type:'pink-state'}).coverage;
 assert.equal(c.detected,2);assert.equal(c.offscreen,1);assert.equal(c.unsupported,1);assert.equal(c.queued,0);
 send({type:'pink-settings',settings:{annoyance:0,clown:0,echo:0,politeness:1},loaded:true});await tick();
 c=send({type:'pink-state'}).coverage;assert.equal(c.offscreen,0);assert.equal(c.unsupported,2);
});
