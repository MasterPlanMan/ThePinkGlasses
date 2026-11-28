const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createRedactor,restoreMentions,isExpandLabel}=require('./extension/comment-utils.js');
test('names stay local and restore in model output order as plain text',()=>{
  const r=createRedactor('Alice Bob');const a=r.hide('Alice'),b=r.hide('Bob');
  assert.ok(!`${a} ${b}`.includes('Alice'));
  assert.equal(restoreMentions(`${b} disagrees with ${a}`,r),'Bob disagrees with Alice');
  const other=createRedactor('Carol Dave');other.hide('Carol');other.hide('Dave');
  assert.equal(restoreMentions(`${b} disagrees with ${a}`,other),'Dave disagrees with Carol');
});
test('missing, duplicated and invented name tokens fail closed',()=>{
  const r=createRedactor('Alice'),token=r.hide('Alice');
  for(const text of ['No name',`${token} ${token}`,'[PG_LOCAL_9]'])assert.throws(()=>restoreMentions(text,r),/originais foram preservados/);
});
test('replacement does not interpret HTML or recursively expand local values',()=>{
  const r=createRedactor('[PG_LOCAL_0]');const token=r.hide('<b>[PG_LOCAL_0]</b>');
  assert.equal(restoreMentions(token,r),'<b>[PG_LOCAL_0]</b>');
});
test('expansion accepts only exact supported labels, not reply or reaction controls',()=>{
  for(const text of ['See more',' Voir plus ','Afficher la suite','Ver mais'])assert.equal(isExpandLabel(text),true);
  for(const text of ['View 2 replies','See more comments','Like','Reply','See less','Ver mais comentários','Responder','Curtir'])assert.equal(isExpandLabel(text),false);
});
