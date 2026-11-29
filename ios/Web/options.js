const api=globalThis.browser||globalThis.chrome,status=document.getElementById('status');
async function check(){
  status.textContent='Verificando…';
  try{const r=await api.runtime.sendMessage({type:'health'});status.textContent=r?.ok?(Number.isFinite(r.credits)?`Pronto. Modelo: ${r.model}. Saldo: ${r.credits} créditos. Nano: 1 por comentário; mini: 4. Abra o aplicativo para trocar de modelo ou comprar créditos.`:`Pronto. Modelo: ${r.model}. Solicitações hoje (UTC): ${r.requests}/${r.maxRequests}. A chave será validada pelo Gemini na primeira reescrita.`):r?.error||'Sem resposta nativa.';}
  catch{status.textContent='Abra o aplicativo Pink Glasses e configure a chave. Confira se a extensão está ativada no Safari.';}
}
document.getElementById('test').onclick=check;check();
