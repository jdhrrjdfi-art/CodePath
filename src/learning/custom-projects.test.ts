import {it,expect} from 'vitest';
import {createProject,validateProject,type CodeProject} from './projects';
import {checkedProjectLibrary,mergeProjectLibraries} from '../content/project-sync.mjs';
import {validateExecution} from '../content/execution-contract.mjs';
it('keeps custom language identity, arbitrary source files and both conflict copies without making a runtime available',()=>{
 const project=createProject('Zig project','custom:zig','Zig');project.entry='src/main.zig';project.files={'src/main.zig':'const number = 7;'};project.folders=['src'];
 const valid=validateProject(JSON.parse(JSON.stringify(project)));expect(valid.languageTitle).toBe('Zig');expect(valid.language).toBe('custom:zig');
 const base={version:1,revision:0,projects:[valid]},local={...base,revision:1,projects:[{...valid,files:{'src/main.zig':'local'}}]},remote={...base,revision:1,projects:[{...valid,files:{'src/main.zig':'remote'}}]};
 const merged=mergeProjectLibraries(base,local,remote,()=>crypto.randomUUID());expect(merged.conflicts).toBe(1);expect(merged.library.projects).toHaveLength(2);expect(checkedProjectLibrary(merged.library).projects.every((project:CodeProject)=>project.languageTitle==='Zig')).toBe(true);
 expect(()=>validateExecution({language:valid.language,files:valid.files,entry:valid.entry,stdin:''})).toThrow('Runtime is not installed');
 expect(()=>validateProject({...valid,language:'custom:python',languageTitle:'Python'})).toThrow();
});
