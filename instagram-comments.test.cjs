const {test}=require('node:test'),assert=require('node:assert/strict');
const {discover,isCommentLink,isReply}=require('./extension/instagram-comments.js');
test('Instagram link and reply detection excludes unrelated actions and hosts',()=>{
 assert.ok(isCommentLink('/p/ABC/c/123/'));assert.ok(isCommentLink('/reel/ABC/comments/123/'));
 for(const href of ['/p/ABC/','/direct/inbox/','https://instagram.com.evil.example/p/ABC/c/123/','https://example.com/p/ABC/c/123/'])assert.equal(isCommentLink(href),false);
 assert.ok(isReply('Répondre'));assert.ok(isReply('Responder'));assert.equal(isReply('Ver 5 respostas'),false);assert.equal(isReply('View 5 replies'),false);assert.equal(isReply('Like'),false);
});
test('Instagram adapter extracts comment bodies, excluding captions and nested reply content',()=>{
 function row({reply=false,permalink=false,nested=false}={}){
  const r={};const own=s=>s==='li'?r:null;
  const author={textContent:'example',getAttribute:()=>'/example/',closest:s=>s==='h3'?{}:own(s)};
  const body={textContent:'a comment',closest:own,querySelector:()=>null,contains:()=>false};
  const child={...body,textContent:'nested reply',closest:s=>s==='li'?{}:null};
  r.querySelectorAll=s=>s==='a[href]'?[author,...(permalink?[{closest:own,getAttribute:()=>'/p/ABC/c/123/'}]:[])]:s==='button,[role="button"]'?(reply?[{closest:own,textContent:'Reply'}]:[]):s==='time'?[{closest:own}]:[body,...(nested?[child]:[])];
  return {r,body};
 }
 const caption=row(),comment=row({reply:true,nested:true}),linked=row({permalink:true});
 const result=discover({querySelectorAll:()=>[caption.r,comment.r,linked.r]});
 assert.equal(result.size,2);assert.equal(result.has(caption.r),false);
 assert.deepEqual(result.get(comment.r).blocks,[comment.body]);assert.equal(result.get(linked.r).author,'example');
});
