import {test} from 'vitest';
import assert from 'node:assert/strict';
import {sourceEditCandidates,applySourceEdit,sourceEditRequest,outputLiteralCandidates,applyContrastEdit} from './source-edit.mjs';
test('model edit changes exactly one identifier, preserving literals, comments and all other source',()=>{
 const source='a = int(input())\nprint("a", a) # a stays in comment';
 const tokens=sourceEditCandidates(source);assert.deepEqual(tokens.filter(token=>token.name==='a').map(token=>token.start),[0,28]);
 const selected=tokens.find(token=>token.name==='a'&&token.start>0),result=applySourceEdit(source,{tokenId:selected.id,identifier:'missing_total'});
 assert.equal(result.code,'a = int(input())\nprint("a", missing_total) # a stays in comment');
 assert.match(applySourceEdit(source,{tokenId:selected.id,identifier:'missing_0'}).code,/missing_0/);
 assert.equal(sourceEditRequest({learningRequest:{subject:{title:'Python'}}},{workingSource:source}).schema.properties.tokenId.enum.length,tokens.length);
});
test('Unicode offsets remain exact and edits cannot inject code, reuse a name or select another range',()=>{
 const source='имя = 3\nprint("🙂 имя", имя)',token=sourceEditCandidates(source).find(item=>item.name==='имя'&&item.start>0);
 assert.equal(applySourceEdit(source,{tokenId:token.id,identifier:'missing_name'}).code,'имя = 3\nprint("🙂 имя", missing_name)');
 for(const edit of [{tokenId:token.id,identifier:'x; print(1)'},{tokenId:'arbitrary',identifier:'missing_name'},{tokenId:token.id,identifier:'missing_name',source:'replacement'}])assert.throws(()=>applySourceEdit(source,edit));
 assert.throws(()=>applySourceEdit('missing_name=3\nprint(missing_name)',{tokenId:'token0',identifier:'missing_name'}));
});
test('a Node contrast edit changes only one observed string literal',()=>{
 const source='// "click" is an example\nconst event={type:"click",other:"unused"};\nconsole.log(event.type);';
 const candidates=outputLiteralCandidates(source,'click\n');
 assert.equal(candidates.length,1);
 assert.equal(candidates[0].text,'click');
 assert.equal(applyContrastEdit(source,'click\n',{literalId:'literal0',text:'"submit"'}),'// "click" is an example\nconst event={type:"\\"submit\\"",other:"unused"};\nconsole.log(event.type);');
 assert.throws(()=>applyContrastEdit(source,'click\n',{literalId:'literal0',text:'click'}));
 assert.throws(()=>applyContrastEdit(source,'click\n',{literalId:'literal1',text:'submit'}));
});
