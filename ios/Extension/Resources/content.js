(() => {
  const chrome=globalThis.browser||globalThis.chrome;
  if(globalThis.pinkGlassesLive)return;
  if(document.getElementById('fb-diplomatic-panel')) {alert('Feche o painel do marcador antigo antes de iniciar a versão ao vivo.');return;}
  let enabled=false,closed=false,busy=false,nextRequest=0,epoch=0,total=0,collectUntil=0;
  const settings={annoyance:0,clown:0,echo:0,politeness:1};
  const {createRedactor,restoreMentions,isExpandLabel}=globalThis.pinkCommentUtils;
  const expansions=new WeakMap();
  const instagram=/(^|\.)instagram\.com$/.test(location.hostname||'');
  let instagramRecords=new Map();
  let promptRevision=null,nextPromptCheck=0;
  function acceptRevision(revision){
    if(!revision)throw Error('Reinicie o programa auxiliar atualizado uma vez para ativar as atualizações de prompt ao vivo.');
    if(promptRevision!==null&&revision!==promptRevision){epoch++;restoreAll();cache.clear();collectUntil=0;}
    promptRevision=revision;
  }
  let pageUrl=location.href;
  const cache=new Map(),active=new Map();
  const indicators=new Map();
  function clearIndicator(article){
    const entry=indicators.get(article);if(!entry)return;
    for(const saved of entry.styled){saved.animation?.cancel();saved.block.style.cssText=saved.cssText;saved.block.title=saved.title;delete saved.block.dataset.pinkIndicator;}
    indicators.delete(article);
  }
  function indicate(item,state){
    if(!enabled||!item.article.isConnected)return;
    const previous=indicators.get(item.article);
    if(previous?.state===state&&previous.node.isConnected)return;
    clearIndicator(item.article);
    const sourceLabel=state==='unchanged'?'Pink Glasses: processado — sem alterações no texto (não é checagem de fatos)':state==='processing'?'Pink Glasses: processando comentário':'Pink Glasses: na fila de processamento';
    const label=globalThis.PinkI18n?.t(sourceLabel)||sourceLabel;
    const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const styled=item.blocks.map(block=>{
      const saved={block,cssText:block.style.cssText,title:block.title};
      block.dataset.pinkIndicator=state;block.title=label;
      block.style.cssText+=';background:'+(state==='unchanged'?'#edf8ef':'#f1f2f4')+';color:#26332b;padding:9px;border-radius:8px;';
      if(state!=='unchanged'&&!reducedMotion)saved.animation=block.animate?.([
        {backgroundColor:'#f1f2f4'},{backgroundColor:'#dce0e5'},{backgroundColor:'#f1f2f4'}
      ],{duration:2000,iterations:Infinity,easing:'ease-in-out'});
      return saved;
    });
    indicators.set(item.article,{...item,node:item.blocks[0],state,styled});
  }
  const status={textContent:'Pronto. Abra os comentários de uma publicação ou Reel e ative a reescrita.'};
  const toggle={textContent:'Ativar reescrita ao vivo',setAttribute(){}};
  const scope={checked:false};
  let coverage=null;
  function settingsChanged(){epoch++;restoreAll();cache.clear();collectUntil=0;status.textContent='Configurações alteradas. '+(enabled?'Preparando novas reescritas…':'Ative para aplicar.');}
  function restore(article,item) {
    for(const [b,display] of item.hidden) b.style.display=display;
    item.overlay.remove();active.delete(article);
  }
  function restoreAll(){for(const [a,item] of active)restore(a,item);for(const a of indicators.keys())clearIndicator(a);}
  function switchMode(){enabled=!enabled;epoch++; if(!enabled)restoreAll();toggle.textContent=enabled?'Ver originais / pausar':'Ativar reescrita ao vivo';toggle.setAttribute('aria-pressed',String(enabled));status.textContent=enabled?'Procurando comentários visíveis…':'Originais restaurados. Nenhuma nova solicitação será enviada; uma solicitação em andamento pode terminar.';if(enabled)tick();}
  globalThis.pinkGlassesLive={toggle:switchMode};
  function uiMessage(message,sender,reply){
    if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('popup.html'))return;
    if(!['pink-state','pink-toggle','pink-settings'].includes(message.type))return;
    if(['en','fr','pt-BR'].includes(message.language)){
      globalThis.PinkI18n?.setLocale(message.language);
      for(const item of active.values())item.updateLabel?.();
      for(const item of indicators.values())for(const saved of item.styled)saved.block.title=globalThis.PinkI18n?.t(saved.block.title)||saved.block.title;
    }
    if(message.type==='pink-toggle')switchMode();
    if(message.type==='pink-settings'){
      const s=message.settings;
      if(!s||!['annoyance','clown','echo','politeness'].every(k=>Number.isInteger(s[k])&&s[k]<=(k==='politeness'?1:3)&&s[k]>=(k==='echo'?-3:k==='politeness'?-1:0))||typeof message.loaded!=='boolean'){reply({error:'Configurações inválidas'});return;}
      if(Object.keys(settings).some(k=>settings[k]!==s[k])){Object.assign(settings,s);settingsChanged();}
      scope.checked=message.loaded;
    }
    reply({enabled,settings:{...settings},loaded:scope.checked,status:status.textContent,coverage});
  }
  chrome.runtime.onMessage.addListener(uiMessage);

  function isVisible(el){const r=el.getBoundingClientRect();return r.height>0 && r.width>0 && r.bottom>0 && r.top<innerHeight && r.right>0 && r.left<innerWidth && getComputedStyle(el).visibility!=='hidden';}
  function own(article,el){return instagram?el.closest('li')===article:el.closest('[role="article"]')===article;}
  function expanders(article){return [...article.querySelectorAll('button,[role="button"]')].filter(b=>own(article,b)&&!b.closest('[data-pink-rewrite],[contenteditable="true"]')&&isExpandLabel(b.textContent));}
  function expand(article){
    const buttons=expanders(article);if(!buttons.length)return false;
    const previous=expansions.get(article)||{attempts:0,time:0,label:article.getAttribute('aria-label')};
    if(previous.label!==article.getAttribute('aria-label'))previous.attempts=0;
    if(previous.attempts<3&&Date.now()-previous.time>=2000){
      const button=buttons.find(b=>!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden');
      if(button){expansions.set(article,{attempts:previous.attempts+1,time:Date.now(),label:article.getAttribute('aria-label')});button.click();return true;}
    }
    return false;
  }
  function read(article,names) {
    if(expanders(article).length)return null;
    const candidates=instagram?(instagramRecords.get(article)?.blocks||[]):[...article.querySelectorAll('[dir="auto"]')].filter(el=>own(article,el)&&!el.closest('a,button,[role="button"],[contenteditable="true"]')&&!el.querySelector('[role="article"],[contenteditable="true"]')&&!el.closest('[data-pink-rewrite]')&&el.textContent.trim());
    const blocks=candidates.filter(el=>!candidates.some(other=>other!==el&&other.contains(el)));
    if(!blocks.length)return {skip:'unsupported'};
    const texts=blocks.map(b=>b.textContent);
    const redactor=createRedactor(texts.join('\n'));
    let text=blocks.map(b=>{const copy=b.cloneNode(true);copy.querySelectorAll('button,[role="button"]').forEach(n=>n.remove());copy.querySelectorAll('a').forEach(a=>a.replaceWith(document.createTextNode(redactor.hide(a.textContent))));return copy.textContent.trim();}).join('\n');
    for(const name of [...names].sort((a,b)=>b.length-a.length)) if(name.length>3&&text.includes(name))text=text.split(name).map((part,i)=>i?redactor.hide(name)+part:part).join('');
    text=text.replace(/https?:\/\/\S+|www\.\S+/gi,'[link]').replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,'[email]').replace(/(?:\+?\d[\d ().-]{7,}\d)/g,'[number]');
    if(!text.trim())return {skip:'unsupported'};
    if(text.length>4000)return {skip:'tooLong'};
    return {article,blocks,texts,text,redactor,label:article.getAttribute('aria-label')};
  }
  function apply(item,rewrite){
    if(!enabled||closed||!item.article.isConnected||active.has(item.article)||item.label!==item.article.getAttribute('aria-label')||item.blocks.some((b,i)=>!b.isConnected||b.textContent!==item.texts[i]))return;
    if(rewrite===item.text){indicate(item,'unchanged');return;}
    clearIndicator(item.article);
    const overlay=document.createElement('div');overlay.dataset.pinkRewrite='true';overlay.style.cssText='background:#fff0f8;color:#452039;padding:9px;border-radius:8px;white-space:pre-wrap';
    const modified=restoreMentions(rewrite,item.redactor),original=item.texts.join('\n');
    let showingOriginal=false;
    overlay.textContent=modified;overlay.setAttribute('role','button');overlay.setAttribute('tabindex','0');
    const label=()=>{const text=showingOriginal?'Show modified text':'Show original text';overlay.title=globalThis.PinkI18n?.t(text)||text;overlay.setAttribute('aria-label',overlay.title+': '+overlay.textContent);overlay.setAttribute('aria-pressed',String(showingOriginal));};label();
    const flip=e=>{
      if(e.type==='click'&&globalThis.getSelection?.()?.toString())return;
      e.preventDefault();e.stopPropagation();showingOriginal=!showingOriginal;
      overlay.textContent=showingOriginal?original:modified;
      overlay.style.backgroundColor=showingOriginal?'#f1f2f4':'#fff0f8';label();
    };
    overlay.addEventListener('click',flip);
    overlay.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){if(!e.repeat)flip(e);}});
    item.blocks[0].before(overlay);
    const hidden=item.blocks.map(b=>[b,b.style.display]);item.blocks.forEach(b=>b.style.display='none');
    active.set(item.article,{...item,overlay,hidden,updateLabel:label});
  }
  async function tick(){
    if(closed)return;
    if(location.href!==pageUrl){
      pageUrl=location.href;epoch++;restoreAll();cache.clear();coverage=null;total=0;collectUntil=0;nextPromptCheck=0;
      status.textContent=enabled?'Página alterada. Procurando comentários…':'Pronto. Abra os comentários e ative a reescrita.';
    }
    for(const [a,item] of active) if(!a.isConnected||a.getAttribute('aria-label')!==item.label||item.blocks.some((b,i)=>!b.isConnected||b.textContent!==item.texts[i]))restore(a,item);
    for(const [a,item] of indicators)if(!a.isConnected||a.getAttribute('aria-label')!==item.label||item.blocks.some((b,i)=>!b.isConnected||b.textContent!==item.texts[i])||(!scope.checked&&!isVisible(a)&&item.state==='queued'))clearIndicator(a);
    if(!enabled||busy)return;
    if(Date.now()>=nextPromptCheck){
      busy=true;
      try {
        const health=await chrome.runtime.sendMessage({type:'health'});
        if(!health?.ok)throw Error(health?.error||'Programa auxiliar indisponível.');
        if(closed)return;
        acceptRevision(health.promptRevision);nextPromptCheck=Date.now()+5000;
      } catch(e){if(!closed){enabled=false;epoch++;restoreAll();toggle.textContent='Retomar reescrita ao vivo';status.textContent=`Pausado: ${e.message}`;}return;}
      finally{busy=false;}
      if(!enabled||closed)return;
    }
    if(instagram)instagramRecords=globalThis.pinkInstagramComments.discover(document);
    const articles=instagram?[...instagramRecords.keys()]:[...document.querySelectorAll('[role="article"]')].filter(a=>/^(Comment by |Reply by |Commentaire de |Réponse de |Comentário de |Resposta de )/i.test(a.getAttribute('aria-label')||''));
    const names=new Set(articles.map(a=>instagram?instagramRecords.get(a)?.author:a.querySelector('a')?.textContent.trim()).filter(Boolean));
    const pending=[];
    coverage={detected:articles.length,rewritten:0,unchanged:0,queued:0,offscreen:0,expanding:0,collapsed:0,tooLong:0,unsupported:0};
    let expanding=0,clicked=0;
    for(const a of articles){
      if(!scope.checked&&!isVisible(a)){coverage.offscreen++;continue;}
      if(active.has(a)){coverage.rewritten++;continue;}
      if(expanders(a).length){
        if(clicked<5&&expand(a))clicked++;
        const attempt=expansions.get(a);
        if(attempt?.attempts>=3&&Date.now()-attempt.time>=2000)coverage.collapsed++;
        else coverage.expanding++;
        expanding++;continue;
      }
      const item=read(a,names);
      if(!item||item.skip){coverage[item?.skip||'unsupported']++;continue;}
      if(cache.has(item.text)){
        const rewrite=cache.get(item.text);
        if(rewrite===item.text){apply(item,rewrite);coverage.unchanged++;}
        else {apply(item,rewrite);if(active.has(a))coverage.rewritten++;else coverage.unsupported++;}
      }else {indicate(item,'queued');pending.push(item);coverage.queued++;}
    }
    if(!pending.length){status.textContent=coverage.detected?`${active.size} reescritas exibidas · ${total} processados nesta sessão. ${coverage.expanding?'Expandindo comentários truncados…':'Análise concluída para os comentários detectados no escopo selecionado.'}`:'Nenhum bloco de comentários compatível foi detectado. Abra os comentários da publicação ou Reel; os layouts compatíveis podem variar.';return;}
    if(Date.now()<nextRequest){status.textContent=`${active.size} exibidos · aguardando ${Math.ceil((nextRequest-Date.now())/1000)}s para o próximo lote`;return;}
    if(!collectUntil)collectUntil=Date.now()+4000;
    if(pending.length<20&&Date.now()<collectUntil){status.textContent=`Montando lote: ${pending.length} comentários prontos…`;return;}
    const batch=[];let chars=0;
    for(const item of pending){if(batch.length>=20)break;if(chars+item.text.length>12000)continue;batch.push(item);chars+=item.text.length;}
    const generation=epoch,requestSettings={...settings};collectUntil=0;
    busy=true;status.textContent=`Reescrevendo lote de ${batch.length} comentários…`;
    for(const item of batch)indicate(item,'processing');
    try {
      const result=await chrome.runtime.sendMessage({type:'rewrite',settings:requestSettings,comments:batch.map((b,i)=>({id:String(i),text:b.text}))});
      if(closed||epoch!==generation)return;
      if(!result?.ok)throw Error(result?.error||'Sem resposta do programa auxiliar.');
      if(closed)return;
      if(result.promptRevision!==promptRevision){acceptRevision(result.promptRevision);status.textContent='Prompt atualizado. Preparando novas reescritas…';return;}
      if(!Array.isArray(result.rewrites)||result.rewrites.length!==batch.length)throw Error('Resposta de reescrita incompleta.');
      const ids=new Set();
      for(const row of result.rewrites){if(!/^\d+$/.test(row.id)||Number(row.id)>=batch.length||ids.has(row.id)||typeof row.text!=='string')throw Error('Resposta de reescrita inválida.');ids.add(row.id);}
      for(const row of result.rewrites)restoreMentions(row.text,batch[Number(row.id)].redactor);
      for(const row of result.rewrites){const item=batch[Number(row.id)];if(epoch===generation){cache.set(item.text,row.text);if(enabled)apply(item,row.text);}}
      total+=batch.length;
      if(enabled&&epoch===generation)status.textContent=Number.isFinite(result.credits)?`${active.size} exibidos · ${result.credits} unidades restantes`:`${active.size} exibidos · ${result.requests}/${result.maxRequests} solicitações ao programa auxiliar`;
    } catch(e){if(!closed&&epoch===generation){enabled=false;epoch++;restoreAll();toggle.textContent='Retomar reescrita ao vivo';status.textContent=`Pausado: ${e.message}`;}}
    finally{busy=false;nextRequest=Date.now()+16000;}
  }
  const clock=setInterval(tick,1000);
})();
