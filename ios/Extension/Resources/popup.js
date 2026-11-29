const chrome=globalThis.browser||globalThis.chrome;
const status=document.getElementById('status'),controls=document.getElementById('controls'),toggle=document.getElementById('toggle');
const keys=['politeness','annoyance','clown','echo'];let tabId,poll,updating=false;
function showValue(k,value){const text=k==='politeness'?({'-1':'Com palavrões','0':'Como está','1':'Educado'})[value]:String(value);document.querySelector(`output[for="${k}"]`).textContent=text;document.getElementById(k).setAttribute('aria-valuetext',text);}
function render(state,values=false){
  if(state?.error)throw Error(state.error);
  if(!state)throw Error('Atualize esta página para carregar a extensão atualizada.');
  status.textContent=state.status;toggle.textContent=state.enabled?'Ver originais / pausar':'Ativar reescrita ao vivo';
  const c=state.coverage;
  document.getElementById('coverage').textContent=c?[
    `${c.detected} detectados`,`${c.rewritten} reescritos`,`${c.unchanged} devolvidos sem alterações pelo modelo`,`${c.queued} na fila`,
    c.offscreen?`${c.offscreen} fora da tela — role até eles ou ative “Processar todos os comentários já carregados”`:null,
    c.expanding?`${c.expanding} expandindo “Ver mais”`:null,
    c.collapsed?`${c.collapsed} ainda truncados — expanda “Ver mais” manualmente`:null,
    c.tooLong?`${c.tooLong} ignorados: mais de 4.000 caracteres`:null,
    c.unsupported?`${c.unsupported} ignorados: layout de comentário incompatível ou alterado`:null
  ].filter(Boolean).join(' · '):'Ative a reescrita para analisar os comentários.';
  if(values){for(const k of keys){document.getElementById(k).value=state.settings[k];showValue(k,state.settings[k]);}document.getElementById('loaded').checked=state.loaded;}
  document.getElementById('mode').hidden=state.settings.echo===0;
}
function error(e){status.textContent=e.message;}
async function send(type,extra={}){return chrome.tabs.sendMessage(tabId,{type,language:globalThis.PinkI18n?.locale,...extra});}
async function update(){updating=true;try{render(await send('pink-settings',{settings:Object.fromEntries(keys.map(k=>[k,Number(document.getElementById(k).value)])),loaded:document.getElementById('loaded').checked}));}catch(e){error(e);}finally{updating=false;}}
for(const k of keys){const input=document.getElementById(k);input.oninput=()=>showValue(k,input.value);input.onchange=update;}
document.getElementById('loaded').onchange=update;
toggle.onclick=async()=>{try{render(await send('pink-toggle'));}catch(e){error(e);}};
(async()=>{
  await globalThis.pinkLanguageReady;
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!/^https:\/\/((?:www|m)\.)?(facebook|instagram)\.com\//.test(tab?.url||''))throw Error('Abra os comentários de uma publicação ou Reel do Facebook ou Instagram e clique no Pink Glasses.');
  tabId=tab.id;let state;
  try{state=await send('pink-state');}catch{}
  if(!state){await chrome.scripting.executeScript({target:{tabId},files:['i18n.js','comment-utils.js','instagram-comments.js','content.js']});state=await send('pink-state');}
  render(state,true);controls.disabled=false;
  poll=setInterval(async()=>{if(updating)return;try{render(await send('pink-state'));}catch(e){clearInterval(poll);controls.disabled=true;error(e);}},1000);
})().catch(error);
