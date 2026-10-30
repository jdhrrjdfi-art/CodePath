import {expect,it} from 'vitest';
import {negativeProbe} from './negative-probe.mjs';
import {executionExamples} from '../src/content/execution-examples.mjs';
it.each(Object.keys(executionExamples))('builds a hidden mismatching probe in %s, without changing model content',language=>{
 const tests=[{stdin:'',stdout:'2\n'}],before=structuredClone(tests),reference=executionExamples[language];
 expect(negativeProbe(language,reference,tests)).toBe(reference.replaceAll('2','3'));
 expect(negativeProbe(language,'different reference',[{stdin:'',stdout:'3\n'}])).toBe(reference);
 expect(tests).toEqual(before);
});
it('rejects unknown runtimes, missing outputs and malformed tests without substituting Python',()=>{
 for(const [language,tests]of [['zig',[{stdin:'',stdout:'2\n'}]],['__proto__',[{stdin:'',stdout:'2\n'}]],['python',[]],['python',[{stdin:'',stdout:''}]],['python',[{stdout:'2\n'}]]])expect(()=>negativeProbe(language,'reference',tests)).toThrow();
});
