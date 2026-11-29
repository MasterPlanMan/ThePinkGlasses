(() => {
 const api=globalThis.browser||globalThis.chrome,store=api.storage.local,strings=globalThis.PinkI18n;
 const saved=new WeakMap();
 function translate(){
  document.documentElement.lang=strings.locale;
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(walk.nextNode()){
   const n=walk.currentNode;if(n.parentElement?.closest('script,style'))continue;
   const old=saved.get(n),source=old&&n.nodeValue===old.rendered?old.source:n.nodeValue;
   const rendered=source.replace(/\S[\s\S]*\S|\S/,s=>strings.t(s));saved.set(n,{source,rendered});if(n.nodeValue!==rendered)n.nodeValue=rendered;
  }
 }
 globalThis.pinkLanguageReady=(async()=>{
  const {language='auto'}=await store.get('language');
  strings.setLocale(strings.resolve(language,api.i18n?.getUILanguage?.()||navigator.language));
  const select=document.getElementById('language');if(select){select.value=language;select.onchange=async()=>{await store.set({language:select.value});strings.setLocale(strings.resolve(select.value,api.i18n?.getUILanguage?.()||navigator.language));translate();document.dispatchEvent(new Event('pink-language-change'));};}
  translate();new MutationObserver(translate).observe(document.body,{subtree:true,childList:true,characterData:true});
 })();
})();
