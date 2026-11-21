import {expect,it} from 'vitest';
import {providerSpecification,providerContext} from './provider-contract.mjs';
import {learningRequest,curriculum} from '../tests/dynamic-fixtures.mjs';
import {generationTokens} from '../src/content/dynamic-contract.mjs';
it('provides exact example input to a source repair without exposing unrelated learner history',()=>{
 const context={intent:'curriculum-material',lessonFormat:'activities-v2',runtimeLanguage:'python',learningRequest,node:{outcome:'Read a value'},sectionRepair:{section:{id:'read',example:'print(input(',stdin:'5\n'},diagnostic:'SyntaxError'},studyFacts:{privateHistory:'omit'}};
 expect(providerContext(context)).toEqual({language:'Python',outcome:'Read a value',codeLines:['print(input('],diagnostic:'SyntaxError',stdin:'5\n'});
});
it('replaces rejected choices without resending their misleading answer list while retaining source for code repair',()=>{
 const previous={prompt:'Which single output?',options:['same','same'],answers:[0,1]};
 const context={intent:'curriculum-material',learningRequest,node:{outcome:'Print'},activityDraft:{id:'choice',kind:'multiple-choice',previous,reason:'duplicate options'},variationSeed:'controlled'};
 const wire=providerContext(context);
 expect(wire.activityDraft).toEqual({id:'choice',kind:'multiple-choice',reason:'duplicate options'});
 expect(context.activityDraft.previous).toBe(previous);
 const source={...context,activityDraft:{...context.activityDraft,kind:'repair-code',previous:{starter:'print('}}};
 expect(providerContext(source).activityDraft.previous).toEqual({starter:'print('});
});
it('keeps generated-section repairs minimal, bounded and unavailable to legacy requests',()=>{
 const context={intent:'curriculum-material',lessonFormat:'activities-v2',runtimeLanguage:'python',learningRequest,node:{outcome:'Print'},sectionRepair:{section:{id:'example',example:'print(1'},diagnostic:'SyntaxError'},studyFacts:{history:'omit'}};
 expect(providerContext(context)).toEqual({language:learningRequest.subject.title,outcome:'Print',codeLines:['print(1'],diagnostic:'SyntaxError'});expect(generationTokens(context)).toBe(1000);expect(providerSpecification(context).schema.required).toEqual(['codeLines','title','body','explanation']);
 expect(()=>providerContext({...context,lessonFormat:'activities-v1'})).toThrow('Unexpected');expect(()=>providerSpecification({...context,runtimeLanguage:undefined})).toThrow('Unexpected');
});
it('grounds generated error explanations only in bounded source diagnostics, without profile/history or a guessed earlier answer',()=>{
 const context={intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'compact-v1',runtimeLanguage:'python',learningRequest,errorExplanation:{code:'print(1',diagnostic:"SyntaxError: '(' was never closed"},studyFacts:{privateHistory:'omit-this'},oldExplanation:'guessed quote error'};
 expect(providerContext(context)).toEqual({language:learningRequest.subject.title,...context.errorExplanation});
 expect(providerSpecification(context).schema.required).toEqual(['title','explanation']);expect(generationTokens(context)).toBe(500);
 expect(providerContext({...context,lessonTransport:undefined})).toEqual(providerContext(context));
 expect(()=>providerSpecification({...context,lessonFormat:'activities-v1'})).toThrow('Unexpected');
 expect(()=>providerContext({...context,runtimeLanguage:undefined})).toThrow('Unexpected');
});
it('keeps the system prefix stable and puts variation in request data',()=>{
 const context={intent:'curriculum-material',lessonFormat:'activities-v2',runtimeLanguage:'python',learningRequest,curriculum,node:curriculum.nodes[0]};
 expect(providerSpecification(context).instructions).toBe(providerSpecification(context).instructions);
 const first=providerContext(context),second=providerContext(context);
 expect(first.variationSeed).not.toBe(second.variationSeed);
 expect(first.learningRequest).toEqual(learningRequest);
 expect(context).not.toHaveProperty('variationSeed');
 expect(providerContext({...context,variationSeed:'stable-job'}).variationSeed).toBe('stable-job');
});
