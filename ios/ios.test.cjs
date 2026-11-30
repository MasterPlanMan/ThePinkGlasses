const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=__dirname;
test('Safari package uses native messaging with no local helper or provider key in JavaScript',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'Extension/Resources/manifest.json')));
 assert.ok(manifest.permissions.includes('nativeMessaging'));assert.ok(manifest.permissions.includes('storage')); // Language preference only; no provider credentials.
 assert.ok(manifest.host_permissions.includes('https://m.facebook.com/*'));
 for(const f of ['background.js','options.js','popup.js']){
  const code=fs.readFileSync(path.join(root,'Extension/Resources',f),'utf8');
  assert.doesNotMatch(code,/127\.0\.0\.1|generativelanguage\.googleapis|x-goog-api-key/);
  new vm.Script(code);
 }
});
test('Safari bridge accepts supported tab requests, rejects foreign senders and limits options to health',async()=>{
 let listener;const calls=[];
 const api={runtime:{id:'test',getURL:p=>'safari-web-extension://test/'+p,onMessage:{addListener:fn=>listener=fn},sendNativeMessage:async(app,msg)=>{calls.push(msg);return {ok:true,model:'test'};}}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'Web/background.js'),'utf8'),{browser:api});
 const send=(msg,sender)=>new Promise(resolve=>{if(listener(msg,sender,resolve)!==true)resolve(undefined);});
 const tab={id:'test',tab:{id:1},url:'https://m.facebook.com/reel/123'};
 assert.equal((await send({type:'health'},tab)).ok,true);
 const reply=await send({type:'rewrite',comments:[{id:'0',text:'hello'}],settings:{},key:'must-not-forward'},tab);
 assert.equal(reply.ok,true);assert.equal(calls[1].key,undefined);
 for(const sender of [{...tab,id:'foreign'},{...tab,url:'https://facebook.com.evil.example/'},{...tab,url:'https://example.com/'}])assert.equal(await send({type:'rewrite'},sender),undefined);
 const options={id:'test',url:api.runtime.getURL('options.html')};
 assert.equal((await send({type:'health'},options)).ok,true);assert.equal(await send({type:'rewrite'},options),undefined);
 assert.equal(await send({type:'getKey'},tab),undefined);assert.equal(calls.length,3);
});
test('Xcode project wires both targets, flattened extension resources, handler, and shared Keychain entitlement',()=>{
 const project=fs.readFileSync(path.join(root,'PinkGlasses.xcodeproj/project.pbxproj'),'utf8');
 for(const file of ['App/PaidView.swift','Shared/HostedClient.swift','App/PinkGlassesApp.swift','Shared/Configuration.swift','Extension/GeminiService.swift','Extension/RequestBudget.swift','Extension/SafariWebExtensionHandler.swift','Extension/Resources/manifest.json','Extension/Resources/background.js','Extension/Resources/icon128.png','Extension/prompt.json','App/Info.plist','Extension/Info.plist','Shared/PinkGlasses.entitlements']){
  assert.ok(fs.existsSync(path.join(root,file)));assert.ok(project.includes(file));
 }
 assert.doesNotMatch(project,/"lastKnownFileType" = "folder"/);
 assert.match(project,/"CodeSignOnCopy"/);
 assert.match(project,/PBXCopyFilesBuildPhase/);assert.match(project,/com.apple.product-type.app-extension/);
 for(const file of ['App/Info.plist','Extension/Info.plist','Shared/PinkGlasses.entitlements'])assert.ok(fs.readFileSync(path.join(root,file),'utf8').includes('$(AppIdentifierPrefix)$(PINK_APP_ID).shared'));
 assert.match(fs.readFileSync(path.join(root,'Shared/Configuration.swift'),'utf8'),/kSecAttrAccessibleWhenUnlockedThisDeviceOnly/);
 assert.match(fs.readFileSync(path.join(root,'Extension/RequestBudget.swift'),'utf8'),/flock\(fd, LOCK_EX\)/);
});
