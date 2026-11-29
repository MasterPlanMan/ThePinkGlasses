const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const i18n=require('./extension/i18n.js');
test('phone locale and manual override resolve to supported languages and localize usage',()=>{
 assert.equal(i18n.resolve('auto','fr-CA'),'fr');assert.equal(i18n.resolve('auto','pt-PT'),'pt-BR');assert.equal(i18n.resolve('auto','de-DE'),'en');assert.equal(i18n.resolve('en','fr-CA'),'en');
 i18n.setLocale('en');assert.equal(i18n.usage({plan:'free',percent:15}),'Free - 15% left');
 i18n.setLocale('fr');assert.equal(i18n.usage({plan:'paid',percent:15}),'Payant - 15% restant');
 assert.equal(i18n.t('Ativar reescrita ao vivo'),'Activer la réécriture');
 i18n.setLocale('pt-BR');assert.equal(i18n.t('Show original text'),'Mostrar texto original');
});
test('manual language selection persists and can return to the device default',async()=>{
 const node={nodeValue:'Configurações',parentElement:{closest:()=>false}},select={value:'auto'},saved={language:'auto'};let observer;
 const sandbox={navigator:{language:'en'},NodeFilter:{SHOW_TEXT:4},Event:class{},MutationObserver:class{constructor(fn){observer=fn;}observe(){}},document:{documentElement:{},body:{},dispatchEvent(){},getElementById:()=>select,createTreeWalker:()=>{let done=false;return {currentNode:node,nextNode(){if(done)return false;done=true;return true;}};}},browser:{i18n:{getUILanguage:()=> 'fr-CA'},storage:{local:{get:async()=>saved,set:async value=>Object.assign(saved,value)}}}};
 vm.runInNewContext(fs.readFileSync('extension/i18n.js','utf8'),sandbox);
 vm.runInNewContext(fs.readFileSync('extension/locale-ui.js','utf8'),sandbox);
 await sandbox.pinkLanguageReady;assert.equal(node.nodeValue,'Réglages');
 select.value='en';await select.onchange();assert.equal(saved.language,'en');assert.equal(node.nodeValue,'Settings');observer();assert.equal(node.nodeValue,'Settings');
 select.value='auto';await select.onchange();assert.equal(node.nodeValue,'Réglages');assert.equal(sandbox.document.documentElement.lang,'fr');
});
test('click and keyboard toggle only the comment overlay, with no new model calls; pause restores original DOM',async()=>{
 let listener,tick,now=10000,calls=0,overlay;const events={};
 const article={isConnected:true,getAttribute:()=> 'Comment by Example',querySelector:()=>null,getBoundingClientRect:()=>({top:10,bottom:60,left:0,right:200,width:200,height:50}),querySelectorAll:s=>s==='[dir="auto"]'?[block]:[]};
 const block={isConnected:true,textContent:'original....',dataset:{},title:'',style:{display:'',cssText:''},closest:s=>s==='[role="article"]'?article:null,querySelector:()=>null,contains:()=>false,cloneNode:()=>({textContent:'original....',querySelectorAll:()=>[]}),before:n=>{overlay=n;n.isConnected=true;}};
 const sandbox={Date:{now:()=>now},location:{href:'https://www.facebook.com/reel/test'},innerHeight:800,innerWidth:1200,getComputedStyle:()=>({visibility:'visible'}),getSelection:()=>({toString:()=>''}),document:{getElementById:()=>null,querySelectorAll:()=>[article],createElement:()=>({dataset:{},style:{},setAttribute(k,v){this[k]=v;},addEventListener(k,v){events[k]=v;},remove(){this.isConnected=false;}})},setInterval:fn=>(tick=fn,1),pinkCommentUtils:require('./extension/comment-utils.js'),chrome:{runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onMessage:{addListener:fn=>listener=fn},sendMessage:async msg=>msg.type==='health'?{ok:true,promptRevision:'v1'}:(calls++,{ok:true,promptRevision:'v1',rewrites:[{id:'0',text:'gentler....'}]})}}};
 vm.runInNewContext(fs.readFileSync('extension/content.js','utf8'),sandbox);
 const send=()=>listener({type:'pink-toggle'},{id:'test',url:'chrome-extension://test/popup.html'},()=>{});
 send();await new Promise(setImmediate);now+=4500;await tick();
 assert.equal(overlay.textContent,'gentler....');assert.equal(block.style.display,'none');
 const event={type:'click',preventDefault(){},stopPropagation(){}};
 events.click(event);assert.equal(overlay.textContent,'original....');assert.equal(overlay['aria-pressed'],'true');
 await tick();assert.equal(overlay.textContent,'original....');assert.equal(calls,1);
 events.keydown({...event,type:'keydown',key:'Enter'});assert.equal(overlay.textContent,'gentler....');assert.equal(calls,1);
 send();assert.equal(block.style.display,'');assert.equal(overlay.isConnected,false);
});
