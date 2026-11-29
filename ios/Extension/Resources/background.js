const api=globalThis.browser||globalThis.chrome;
const supported=url=>/^https:\/\/(?:(?:www|m)\.)?(?:facebook|instagram)\.com\//.test(url||'');
api.runtime.onMessage.addListener((message,sender,reply)=>{
  const internal=sender.id===api.runtime.id;
  const options=internal&&['options.html','popup.html'].some(p=>sender.url===api.runtime.getURL(p));
  const content=internal&&sender.tab&&supported(sender.url);
  if(!((options&&message.type==='health')||(content&&['health','rewrite'].includes(message.type))))return;
  // Only the native handler talks to Gemini. Keys never enter web storage or page JS.
  api.runtime.sendNativeMessage('PinkGlasses',{
    type:message.type,...(message.type==='rewrite'?{comments:message.comments,settings:message.settings}:{})
  }).then(async result=>{
    if(globalThis.PinkI18n&&api.storage){const {language='auto'}=await api.storage.local.get('language');PinkI18n.setLocale(PinkI18n.resolve(language,api.i18n?.getUILanguage?.()||navigator.language));const u=result?.usage||(result?.ok?{plan:'personal',percent:100*(result.maxRequests-result.requests)/result.maxRequests}:null);try{await api.action?.setTitle({title:PinkI18n.usage(u)});}catch{}}
    reply(result||{ok:false,error:'Sem resposta do aplicativo nativo.'});
  })
    .catch(()=>reply({ok:false,error:'Não foi possível acessar a extensão nativa. Abra o app Pink Glasses, confira a chave e ative a extensão no Safari.'}));
  return true;
});
