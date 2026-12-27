import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';

test('importing another history keeps both private practice variants and checked code after reload',async({page,baseURL})=>{
  const origin=new URL(baseURL!).origin;
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{configured:false,user:null}});
    return route.continue();
  });
  await seedSyntheticProfile(page);
  const file=await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const {exportedProfile}=await import('/src/storage/profile-transfer.ts');
    const {getPythonLesson}=await import('/src/content/catalog.ts');
    const {preparedSpecs}=await import('/src/content/exercise-templates.mjs');
    const {createVariant,checkVariant}=await import('/src/learning/variants.ts');
    const {assessExercise}=await import('/src/learning/exercise-feedback.ts');
    const base=(await loadProfile())!,lesson=getPythonLesson('python-first-program')!;
    const solved=(id:string,index:number)=>{
      const spec=preparedSpecs('python.print')[index];
      const p=createVariant(base,lesson,lesson.exercises[0].id,spec,'prepared','alternate',id,'2026-10-19T01:00:00.000Z');
      const item=p.exerciseVariants!.items[id];
      const assessment=assessExercise(item.exercise,{lessonId:lesson.id,exerciseId:item.exercise.id,practiceVersion:lesson.practiceVersion,
        code:item.exercise.example+' # '+id,goal:item.exercise.prompt,expected:{kind:item.exercise.rule.kind,printCalls:1},
        execution:{status:'success',stdout:spec.parameters.text+'\n',stderr:'',durationMs:1},printCalls:1,help:item.help});
      return checkVariant(p,id,lesson,assessment,'2026-10-19T01:01:00.000Z');
    };
    await saveProfile(solved('device-variant',0));
    return JSON.stringify(exportedProfile(solved('backup-variant',1)));
  });
  await page.reload();
  // Exercise the normal settings file picker; never read a real device backup.
  const ready=()=>page.locator('input[type=file][accept=".json,application/json"]');
  const upload=async()=>{await Promise.all([page.waitForEvent('load'),ready().setInputFiles({name:'guest.json',mimeType:'application/json',buffer:Buffer.from(file)})]);};
  await upload();
  await expect(page.getByRole('heading',{name:'Ваше пространство',exact:true})).toBeVisible();
  const read=async()=>{
    const collection=(await readStoredProfile(page)).exerciseVariants!;
    return Object.fromEntries(Object.entries(collection.items).map(([id,item])=>[id,item.attempts.map(a=>a.code)]));
  };
  const expected={'backup-variant':[expect.stringContaining('# backup-variant')],'device-variant':[expect.stringContaining('# device-variant')]};
  expect(await read()).toEqual(expected);
  await upload();
  await expect(page.getByRole('heading',{name:'Ваше пространство',exact:true})).toBeVisible();
  expect(await read()).toEqual(expected);
});
