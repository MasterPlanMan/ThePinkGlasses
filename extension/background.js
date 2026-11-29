importScripts('i18n.js');
chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
const helperErrors={
  'Send 1–20 comments.':'Envie de 1 a 20 comentários.',
  'Batch text exceeds 12000 characters.':'O lote ultrapassa 12.000 caracteres.',
  'Invalid comment data.':'Dados do comentário inválidos.',
  'Model returned an incomplete batch. Originals retained.':'O modelo devolveu um lote incompleto. Os originais foram preservados.',
  'Invalid model response. Originals retained.':'Resposta do modelo inválida. Os originais foram preservados.',
  'Invalid rewrite settings.':'Configurações de reescrita inválidas.',
  'prompt.json is missing or invalid. Fix the file, then resume; no restart needed.':'O arquivo prompt.json está ausente ou inválido. Corrija-o e retome; não é preciso reiniciar.',
  'Gemini quota reached. Paused; check AI Studio limits before resuming.':'A cota do Gemini foi atingida. Verifique os limites no AI Studio antes de retomar.',
  'Gemini rejected access. Check your API key, project verification, and model access.':'O Gemini recusou o acesso. Confira a chave de API, a verificação do projeto e o acesso ao modelo.',
  'Model unavailable. Restart the helper with a model enabled in your AI Studio project.':'Modelo indisponível. Reinicie o programa auxiliar com um modelo habilitado no seu projeto do AI Studio.',
  'Gemini did not complete the rewrite (possibly a safety block). Originals retained.':'O Gemini não concluiu a reescrita (possivelmente por um bloqueio de segurança). Os originais foram preservados.',
  'Gemini returned unreadable output. Originals retained.':'O Gemini devolveu uma resposta ilegível. Os originais foram preservados.',
  'Origin rejected.':'Origem recusada.',
  'Pairing code missing or incorrect. Open extension settings.':'Código de pareamento ausente ou incorreto. Abra as configurações da extensão.',
  'Not found.':'Não encontrado.', 'JSON required.':'É necessário enviar JSON.',
  'Request too large.':'Solicitação muito grande.', 'Invalid JSON.':'JSON inválido.',
  'Helper is busy. Wait, then resume.':'O programa auxiliar está ocupado. Aguarde e retome.',
  'Helper pace limit reached. Wait 15 seconds, then resume.':'O limite de frequência foi atingido. Aguarde 15 segundos e retome.',
  'Helper session cap reached. Restart only if you want to allow more requests.':'O limite da sessão foi atingido. Reinicie apenas se quiser permitir mais solicitações.',
  'Helper request failed or timed out. Originals retained.':'A solicitação falhou ou excedeu o tempo limite. Os originais foram preservados.'
};
function localizeError(message){
  const match=/^Gemini request failed \((\d+)\)\. Originals retained\.$/.exec(message||'');
  return helperErrors[message]||(match?`Falha na solicitação ao Gemini (${match[1]}). Os originais foram preservados.`:message);
}
chrome.runtime.onInstalled.addListener(details=>{if(details.reason==='install')chrome.runtime.openOptionsPage();});
chrome.action.onClicked.addListener(async tab=>{
  if(!/^https:\/\/(www\.)?(facebook|instagram)\.com\//.test(tab.url||'')) {chrome.runtime.openOptionsPage();return;}
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['i18n.js','comment-utils.js','instagram-comments.js','content.js']});
});
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  const options = sender.id===chrome.runtime.id&&['options.html','popup.html'].some(p=>sender.url===chrome.runtime.getURL(p));
  const facebook = sender.id === chrome.runtime.id && sender.tab && /^https:\/\/(www\.)?(facebook|instagram)\.com\//.test(sender.url||'');
  if(!((options && message.type==='health') || (facebook && ['rewrite','health'].includes(message.type)))) return;
  (async()=>{
    const {pairing}=await chrome.storage.local.get('pairing');
    if(!pairing) throw Error('Abra as configurações da extensão e digite o código de pareamento do programa auxiliar.');
    const health=message.type==='health';
    const response=await fetch('http://127.0.0.1:43127/'+(health?'health':'rewrite'),{
      method:health?'GET':'POST',headers:{'Content-Type':'application/json','x-pink-token':pairing},
      ...(health?{}:{body:JSON.stringify({comments:message.comments,settings:message.settings})}),signal:AbortSignal.timeout(55000)
    });
    const data=await response.json(); if(!response.ok) throw Error(localizeError(data.error)||'Erro no programa auxiliar.');
    const {language='auto'}=await chrome.storage.local.get('language');PinkI18n.setLocale(PinkI18n.resolve(language,chrome.i18n.getUILanguage()));
    const usage=data.usage||{plan:'personal',percent:100*(data.maxRequests-data.requests)/data.maxRequests};
    try{await chrome.action.setTitle({title:PinkI18n.usage(usage)});}catch{}
    sendResponse({ok:true,...data});
  })().catch(e=>sendResponse({ok:false,error:e.message==='Failed to fetch'?'Não foi possível acessar o programa auxiliar. Inicie-o e confira o código de pareamento nas configurações.':e.message}));
  return true;
});
