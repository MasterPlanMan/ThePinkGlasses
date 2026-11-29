(() => {
 const api=globalThis.browser||globalThis.chrome;let latest;
 async function refresh(){
  await globalThis.pinkLanguageReady;
  const link=document.getElementById('usage');
  try{const result=await api.runtime.sendMessage({type:'health'});if(!result?.ok)throw Error();
   latest=result.usage||(Number.isFinite(result.maxRequests)&&result.maxRequests>0?{plan:'personal',percent:100*(result.maxRequests-result.requests)/result.maxRequests}:null);
   link.textContent=PinkI18n.usage(latest);link.title=PinkI18n.t('Assinar ou gerenciar assinatura');
  }catch{link.textContent=PinkI18n.t('Uso indisponível');}
  try{await api.action?.setTitle?.({title:link.textContent});}catch{}
 }
 document.addEventListener('pink-language-change',refresh);refresh();setInterval(refresh,5000);
})();
