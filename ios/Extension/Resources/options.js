const api=globalThis.browser||globalThis.chrome,status=document.getElementById('status');
async function check(){
  status.textContent='Verificando…';
  try{await globalThis.pinkLanguageReady;const r=await api.runtime.sendMessage({type:'health'});status.textContent=r?.ok?`${PinkI18n.t('Modelo')}: ${r.model}${Number.isFinite(r.credits)?` · ${PinkI18n.t('Créditos')}: ${r.credits}`:''}`:r?.error||PinkI18n.t('Uso indisponível');}
  catch{status.textContent='Abra o aplicativo Pink Glasses e configure a chave. Confira se a extensão está ativada no Safari.';}
}
document.getElementById('test').onclick=check;document.addEventListener('pink-language-change',check);check();
