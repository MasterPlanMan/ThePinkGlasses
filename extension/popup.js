const status=document.getElementById('status'),controls=document.getElementById('controls'),toggle=document.getElementById('toggle');
const keys=['politeness','annoyance','clown','echo'];let tabId,poll,updating=false;
function showValue(k,value){const text=k==='politeness'?({'-1':'Vulgar','0':'As is','1':'Polite'})[value]:String(value);document.querySelector(`output[for="${k}"]`).textContent=text;document.getElementById(k).setAttribute('aria-valuetext',text);}
function render(state,values=false){
  if(state?.error)throw Error(state.error);
  if(!state)throw Error('Refresh this page to load the updated extension.');
  status.textContent=state.status;toggle.textContent=state.enabled?'Show originals / pause':'Enable live rewrites';
  const c=state.coverage;
  document.getElementById('coverage').textContent=c?[
    `${c.detected} detected`,`${c.rewritten} rewritten`,`${c.unchanged} returned unchanged by the model`,`${c.queued} queued`,
    c.offscreen?`${c.offscreen} offscreen — scroll to them or enable “Batch all already-loaded comments”`:null,
    c.expanding?`${c.expanding} expanding “See more”`:null,
    c.collapsed?`${c.collapsed} still collapsed — expand “See more” manually`:null,
    c.tooLong?`${c.tooLong} skipped: over 4,000 characters`:null,
    c.unsupported?`${c.unsupported} skipped: unsupported or changed comment layout`:null
  ].filter(Boolean).join(' · '):'Enable rewrites to scan comments.';
  if(values){for(const k of keys){document.getElementById(k).value=state.settings[k];showValue(k,state.settings[k]);}document.getElementById('loaded').checked=state.loaded;}
  document.getElementById('mode').hidden=state.settings.echo===0;
}
function error(e){status.textContent=e.message;}
async function send(type,extra={}){return chrome.tabs.sendMessage(tabId,{type,...extra});}
async function update(){updating=true;try{render(await send('pink-settings',{settings:Object.fromEntries(keys.map(k=>[k,Number(document.getElementById(k).value)])),loaded:document.getElementById('loaded').checked}));}catch(e){error(e);}finally{updating=false;}}
for(const k of keys){const input=document.getElementById(k);input.oninput=()=>showValue(k,input.value);input.onchange=update;}
document.getElementById('loaded').onchange=update;
toggle.onclick=async()=>{try{render(await send('pink-toggle'));}catch(e){error(e);}};
(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!/^https:\/\/(www\.)?(facebook|instagram)\.com\//.test(tab?.url||''))throw Error('Open comments on a Facebook or Instagram post or Reel, then click Pink Glasses.');
  tabId=tab.id;let state;
  try{state=await send('pink-state');}catch{}
  if(!state){await chrome.scripting.executeScript({target:{tabId},files:['comment-utils.js','instagram-comments.js','content.js']});state=await send('pink-state');}
  render(state,true);controls.disabled=false;
  poll=setInterval(async()=>{if(updating)return;try{render(await send('pink-state'));}catch(e){clearInterval(poll);controls.disabled=true;error(e);}},1000);
})().catch(error);
