const field=document.getElementById('pairing'),status=document.getElementById('status');
async function check(){
  status.textContent='Verificando o programa auxiliar…';
  try{const result=await chrome.runtime.sendMessage({type:'health'});
  status.textContent=result?.ok?`Conectado. Modelo: ${result.model}. Solicitações: ${result.requests}/${result.maxRequests}. Abra seu Reel e ative o Pink Glasses. Sua chave do Gemini será verificada na primeira reescrita.`:result?.error||'O programa auxiliar não respondeu.';
  }catch{status.textContent='Não foi possível conectar. Inicie o programa auxiliar e tente novamente.';}
}
document.getElementById('test').onclick=check;
chrome.storage.local.get('pairing').then(({pairing})=>{if(pairing)check();});
document.getElementById('save').onclick=async()=>{
  if(!/^[a-f0-9]{48}$/.test(field.value.trim())) {status.textContent='Digite o código de pareamento de 48 caracteres exibido pelo programa auxiliar, não sua chave de API.';return;}
  await chrome.storage.local.set({pairing:field.value.trim()}); field.value='';
  await check();
};
