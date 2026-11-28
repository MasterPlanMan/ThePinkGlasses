(() => {
  // Conservative desktop adapter: require a comment permalink or a reply action
  // plus a timestamp. Captions, inbox messages and suggested accounts are excluded.
  function isCommentLink(href){try{return /^https:\/\/(www\.)?instagram\.com\/(?:p|reel)\/[^/]+\/(?:c|comments)\/\d+\/?$/.test(new URL(href,'https://www.instagram.com').href);}catch{return false;}}
  function isReply(text){return /^(Reply|Répondre|Responder)$/i.test(text.trim());}
  function discover(doc){
    const records=new Map();
    for(const row of doc.querySelectorAll('article li, [role="dialog"] li')){
      const own=el=>el.closest('li')===row;
      const links=[...row.querySelectorAll('a[href]')].filter(own);
      const author=links.find(a=>a.closest('h3')&&/^\/[\w.]+\/?$/.test(a.getAttribute('href')||''));
      if(!author)continue;
      const permalink=links.some(a=>isCommentLink(a.getAttribute('href')));
      const reply=[...row.querySelectorAll('button,[role="button"]')].some(b=>own(b)&&isReply(b.textContent));
      if(!permalink&&!(reply&&[...row.querySelectorAll('time')].some(own)))continue;
      const candidates=[...row.querySelectorAll('span[dir="auto"],div[dir="auto"]')].filter(el=>own(el)&&el.textContent.trim()&&!el.closest('h3,a,button,[role="button"],time,[contenteditable="true"],[data-pink-rewrite]')&&!el.querySelector('h3,time,li,[contenteditable="true"]'));
      const blocks=candidates.filter(el=>!candidates.some(other=>other!==el&&other.contains(el)));
      if(blocks.length)records.set(row,{blocks,author:author.textContent.trim()});
    }
    return records;
  }
  const api={discover,isCommentLink,isReply};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else globalThis.pinkInstagramComments=api;
})();
