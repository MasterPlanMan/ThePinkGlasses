(() => {
  function createRedactor(source) {
    let prefix='PG_LOCAL_';
    while(source.includes(prefix)) prefix+='X_';
    const entries=[];
    return {
      hide(value) {
        if(!value)return '';
        const token=`[${prefix}${entries.length}]`;
        entries.push({token,value});return token;
      },
      entries,
      prefix
    };
  }
  function restoreMentions(text,redactor) {
    // Reject missing, duplicated or invented tokens rather than attach the wrong name.
    const expected=new Set(redactor.entries.map(e=>e.token));
    const found=text.match(/\[PG_LOCAL_(?:X_)*\d+\]/g)||[];
    if(found.length!==expected.size||found.some(t=>!expected.has(t))||new Set(found).size!==found.length) throw Error('Os marcadores de menções foram alterados. Os originais foram preservados.');
    const values=new Map(redactor.entries.map(e=>[e.token,e.value]));
    return text.replace(/\[PG_LOCAL_(?:X_)*\d+\]/g,token=>values.get(token));
  }
  function isExpandLabel(text){return /^(See more|Voir plus|Afficher la suite|Ver mais)$/i.test(text.trim());}
  const api={createRedactor,restoreMentions,isExpandLabel};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else globalThis.pinkCommentUtils=api;
})();
