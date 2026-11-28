chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
chrome.runtime.onInstalled.addListener(details=>{if(details.reason==='install')chrome.runtime.openOptionsPage();});
chrome.action.onClicked.addListener(async tab=>{
  if(!/^https:\/\/(www\.)?(facebook|instagram)\.com\//.test(tab.url||'')) {chrome.runtime.openOptionsPage();return;}
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['comment-utils.js','instagram-comments.js','content.js']});
});
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  const options = sender.url === chrome.runtime.getURL('options.html');
  const facebook = sender.id === chrome.runtime.id && sender.tab && /^https:\/\/(www\.)?(facebook|instagram)\.com\//.test(sender.url||'');
  if(!((options && message.type==='health') || (facebook && ['rewrite','health'].includes(message.type)))) return;
  (async()=>{
    const {pairing}=await chrome.storage.local.get('pairing');
    if(!pairing) throw Error('Open extension settings and enter the helper pairing code.');
    const health=message.type==='health';
    const response=await fetch('http://127.0.0.1:43127/'+(health?'health':'rewrite'),{
      method:health?'GET':'POST',headers:{'Content-Type':'application/json','x-pink-token':pairing},
      ...(health?{}:{body:JSON.stringify({comments:message.comments,settings:message.settings})}),signal:AbortSignal.timeout(55000)
    });
    const data=await response.json(); if(!response.ok) throw Error(data.error||'Helper error.');
    sendResponse({ok:true,...data});
  })().catch(e=>sendResponse({ok:false,error:e.message==='Failed to fetch'?'Helper unreachable. Start it and check the pairing code in extension settings.':e.message}));
  return true;
});
