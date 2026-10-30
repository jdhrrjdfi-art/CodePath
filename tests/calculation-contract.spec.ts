import { test, expect } from '@playwright/test';
import { seedSyntheticProfile, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
test('actual Python and bounded AST resolve printed operands/operations, aliases and alternatives rather than numeric coincidence',async({page})=>{
  test.setTimeout(150000);
  await page.goto('/#/playground/python');
  const results=await page.evaluate(async()=>{
    const {PythonSession}=await import('/src/runtime/python/session.ts');
    const {pythonGradingSource,decodeGradingExecution}=await import('/src/learning/python-grading.ts');
    const {assessExercise}=await import('/src/learning/exercise-feedback.ts');
    const {getPythonLesson}=await import('/src/content/catalog.ts');
    const {buildVariantExercise,preparedSpecs}=await import('/src/content/exercise-templates.mjs');
    const lesson=getPythonLesson('python-arithmetic')!;
    const cases=[
      [0,'print(7 + 5)',true],[0,'a = 7; b = 5; print(a + b)',true],
      [0,'a, b = 7, 5\nprint(b + a)',true],[0,'show = print\nshow(sum([5, 7]))',true],
      [0,'import operator as op\nprint(op.add(7, 5))',true],[0,'from operator import add as combine\nprint(combine(7, 5))',true],
      [0,'total = 7\ntotal += 5\nprint(total)',true],[0,'a: int = 7\nb = 5\nresult = a + b\na = 100\nprint(result)',true],
      [0,'print(7 + 5, end="")',true],
      [0,'print(1 + 11)',false],[0,'print(12)',false],[0,'unused = 7 + 5\nprint(12)',false],
      [0,'unused = 7 + 5\nprint(1 + 11)',false],[0,'value = 12\nprint(value)',false],
      [0,'def calculate():\n    return 7 + 5\nprint(calculate())',false],
      [1,'print(15 / 6 / 2)',false],[1,'print(15 / (6 / 2))',false],[1,'print(30 / 12)',false],[1,'length = 15\nparts = 6\nprint(length / parts)',true],
      [2,'print(1 + 11)',true],[2,'unused = 1 + 11\nprint(12)',false],
    ] as const;
    const findings=[];
    for(const[index,code,expected]of cases){
      const exercise=lesson.exercises[index],session=new PythonSession();
      const decoded=decodeGradingExecution(await session.run(pythonGradingSource(code),()=>{}));
      const assessment=assessExercise(exercise,{lessonId:lesson.id,exerciseId:exercise.id,practiceVersion:1,code,goal:exercise.prompt,expected:{kind:'calculation',printCalls:1},execution:decoded.execution,features:decoded.features,printCalls:decoded.printCalls,help:{hintLevel:0}});
      findings.push({code,expected,actual:assessment.results.every(item=>item.passed),diagnosis:assessment.diagnosis?.id,contract:assessment.contract});
      session.dispose();
    }
    const spec=preparedSpecs('python.arithmetic').find(item=>item.templateId==='arithmetic.grouped')!;
    const exercise=buildVariantExercise(spec,'grouped');
    for(const[code,expected]of [['print(3 + 4 * 5)',false],['print(5 * (4 + 3))',true]] as const){
      const session=new PythonSession(),decoded=decodeGradingExecution(await session.run(pythonGradingSource(code),()=>{}));
      const assessment=assessExercise(exercise,{lessonId:lesson.id,exerciseId:exercise.id,practiceVersion:1,code,goal:exercise.prompt,expected:{kind:'calculation',printCalls:1},execution:decoded.execution,features:decoded.features,printCalls:decoded.printCalls,help:{hintLevel:0}});
      findings.push({code,expected,actual:assessment.results.every(item=>item.passed),diagnosis:assessment.diagnosis?.id,contract:assessment.contract});session.dispose();
    }
    return findings;
  });
  for(const item of results)expect(item.actual,item.code+' '+JSON.stringify(item.contract)).toBe(item.expected);
  expect(results.find(item=>item.code==='print(15 / 6 / 2)')!.diagnosis).toBe('extra-division');
  expect(results.find(item=>item.code.startsWith('def calculate'))!.diagnosis).toBe('contract-unsupported');
});
test('learner sees useful error explanation without an automatic answer; new checks preserve old completion and separate attempt evidence',async({page})=>{
  test.setTimeout(90000);
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=await loadProfile();await saveProfile({...profile,completed:{...profile.completed,'python-arithmetic':'historical'}});});
  await page.reload();await page.goto('/#/learn/python-arithmetic/practice');
  const guide=page.getByRole('button',{name:'Пропустить',exact:true});if(await guide.isVisible())await guide.click();
  await writePython(page,'print(1 + 11)');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-feedback')).toContainText('Исходные числа выведенного расчёта отличаются от условия');
  await expect(page.locator('.test-feedback')).not.toHaveClass(/test-success/);
  await expect(page.locator('.output-comparison')).toHaveCount(0);
  expect((await readStoredProfile(page)).attempts.at(-1)!.failedCriteria).toContain('inputs');
  await writePython(page,'a = 7\nb = 5\nprint(a + b)');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-success')).toBeVisible();
  await page.getByRole('button',{name:'Следующее упражнение',exact:true}).click();
  await writePython(page,'print(15 / 6 / 2)');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-feedback')).toContainText('Набор действий или их порядок отличается от условия');
  await expect(page.locator('.test-feedback')).not.toContainText('2.5');
  await expect(page.getByLabel('Строка для проверки')).toHaveCount(0);
  await writePython(page,'print(15 / (6 / 2))');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-feedback')).toContainText('Набор действий или их порядок отличается от условия');
  expect((await readStoredProfile(page)).attempts.at(-1)!.failedCriteria).not.toHaveLength(0);
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Задание',exact:true}).click();
  const prompt='Есть 15 метров ленты. Раздели её на 6 равных частей и выведи длину одной части в метрах, без подписи. Используй деление в Python';
  await expect(page.getByText(prompt,{exact:true})).toHaveCount(1);
  expect(await page.locator('.task-panel > p').evaluate(element=>getComputedStyle(element).fontSize)).toBe('16px');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.reload();
  expect((await readStoredProfile(page)).completed['python-arithmetic']).toBe('historical');
  expect((await readStoredProfile(page)).attempts.filter(item=>item.contractVersion===1)).toHaveLength(4);
});
