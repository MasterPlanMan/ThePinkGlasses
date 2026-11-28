const api=globalThis.browser||globalThis.chrome;
const supported=url=>/^https:\/\/(?:(?:www|m)\.)?(?:facebook|instagram)\.com\//.test(url||'');
api.runtime.onMessage.addListener((message,sender,reply)=>{
  const internal=sender.id===api.runtime.id;
  const options=internal&&sender.url===api.runtime.getURL('options.html');
  const content=internal&&sender.tab&&supported(sender.url);
  if(!((options&&message.type==='health')||(content&&['health','rewrite'].includes(message.type))))return;
  // Only the native handler talks to Gemini. Keys never enter web storage or page JS.
  api.runtime.sendNativeMessage('PinkGlasses',{
    type:message.type,...(message.type==='rewrite'?{comments:message.comments,settings:message.settings}:{})
  }).then(result=>reply(result||{ok:false,error:'Sem resposta do aplicativo nativo.'}))
    .catch(()=>reply({ok:false,error:'Não foi possível acessar a extensão nativa. Abra o app Pink Glasses, confira a chave e ative a extensão no Safari.'}));
  return true;
});
