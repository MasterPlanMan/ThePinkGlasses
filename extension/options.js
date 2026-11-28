const field=document.getElementById('pairing'),status=document.getElementById('status');
document.getElementById('save').onclick=async()=>{
  if(!/^[a-f0-9]{48}$/.test(field.value.trim())) {status.textContent='Enter the 48-character pairing code printed by the helper, not your API key.';return;}
  await chrome.storage.local.set({pairing:field.value.trim()}); field.value='';
  status.textContent='Checking helper…';
  const result=await chrome.runtime.sendMessage({type:'health'});
  status.textContent=result.ok?`Connected. Model: ${result.model}. Requests this session: ${result.requests}/${result.maxRequests}. Gemini credentials will be checked on the first rewrite.`:result.error;
};
