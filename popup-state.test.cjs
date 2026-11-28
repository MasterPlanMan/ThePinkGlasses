const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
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
