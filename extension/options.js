const field=document.getElementById('pairing'),status=document.getElementById('status');
async function check(){
  status.textContent='Checking helper…';
  try{const result=await chrome.runtime.sendMessage({type:'health'});
  status.textContent=result?.ok?`Connected. Model: ${result.model}. Requests: ${result.requests}/${result.maxRequests}. Open your Reel and enable Pink Glasses. Your Gemini key is checked on the first rewrite.`:result?.error||'Helper did not respond.';
  }catch{status.textContent='Could not connect. Start the helper and try again.';}
}
document.getElementById('test').onclick=check;
chrome.storage.local.get('pairing').then(({pairing})=>{if(pairing)check();});
document.getElementById('save').onclick=async()=>{
  if(!/^[a-f0-9]{48}$/.test(field.value.trim())) {status.textContent='Enter the 48-character pairing code printed by the helper, not your API key.';return;}
  await chrome.storage.local.set({pairing:field.value.trim()}); field.value='';
  await check();
};
