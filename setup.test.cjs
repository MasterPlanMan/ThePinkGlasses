const {test}=require('node:test'),assert=require('node:assert/strict');
const {defaultModel,resolveModelChoice}=require('./helper.cjs');
test('guided model selection remembers available choices and resolves menu numbers',()=>{
 const models=['gemini-image','gemini-3.5-flash-lite','gemini-3.1-flash-lite'];
 assert.equal(defaultModel(models),models[1]);
 assert.equal(defaultModel(models,models[2]),models[2]);
 assert.equal(defaultModel(models,'retired-model'),models[1]);
 assert.equal(resolveModelChoice('',models,models[1]),models[1]);
 assert.equal(resolveModelChoice('3',models,models[1]),models[2]);
 assert.equal(resolveModelChoice(models[1],models,models[1]),models[1]);
 assert.equal(resolveModelChoice('99',models,models[1]),undefined);
 assert.equal(resolveModelChoice('bogus',models,models[1]),undefined);
});
