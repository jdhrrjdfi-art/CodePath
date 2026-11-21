import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { seedSyntheticProfile, writePython, readRecords } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
import { preparedSpecs, buildVariantExercise } from '../src/content/exercise-templates.mjs';

async function prepared(page: import('@playwright/test').Page) {
  await page.getByRole('button', {name:'Другое задание',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Другое задание',exact:true});
  await expect(dialog.getByRole('status').filter({hasText:'Помощник не подключён'})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Запросить вариант у ИИ',exact:true})).toBeDisabled();
  await dialog.getByRole('button',{name:'Открыть подготовленный вариант',exact:true}).click();
}
async function check(page: import('@playwright/test').Page, code:string) {
  await writePython(page,code);await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-success')).toBeVisible();
}
test('all fourteen prepared variants run real Python, keep independent drafts/history and accept alternatives',async({page})=>{
  test.setTimeout(180000);
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=await loadProfile();await saveProfile({...profile,completed:{...profile.completed,'python-variables':'synthetic','python-arithmetic':'synthetic'}});});
  await page.reload();
  let posts=0;page.on('request',request=>{if(request.url().endsWith('/api/tutor')&&request.method()==='POST')posts++;});
  for(const [skill,lesson] of [['python.print','python-first-program'],['python.variables','python-variables'],['python.arithmetic','python-arithmetic']]){
    await page.goto('/#/learn/'+lesson+'/practice');
    const skip=page.getByRole('button',{name:'Пропустить',exact:true});if(await skip.isVisible())await skip.click();
    const options=preparedSpecs(skill);
    for(const spec of options){
      await prepared(page);
      const exercise=buildVariantExercise(spec,'fixture');
      await expect(page.locator('.monaco-editor')).toBeVisible();
      await expect(page.locator('.monaco-editor')).not.toContainText('synthetic fixture code');
      if(spec.templateId==='variable.update'){
        await writePython(page,'value = '+spec.parameters.b+'\nprint(value)');
        await page.getByRole('button',{name:'Проверить',exact:true}).click();
        await expect(page.locator('.test-feedback')).toContainText('История изменённой переменной не связана с выводом');
        await check(page,'count = '+spec.parameters.a+'\ncount += '+(spec.parameters.b-spec.parameters.a)+'\nprint(count)');
        if (spec.parameters.a === 3) await check(page,'count, extra = 3, 0\ncount = 8\nprint(count)');
      } else if(spec.templateId==='arithmetic.binary'&&spec.parameters.operation==='+'){
        await check(page,'print(sum(['+spec.parameters.a+', '+spec.parameters.b+']))');
      } else await check(page,exercise.example!);
    }
    const current=(await readStoredProfile(page)).exerciseVariants!.activeByLesson[lesson]!;
    const before=(await readRecords(page)).drafts;
    await page.reload();
    await expect(page.locator('.reinforcement-banner')).toContainText('попыток: '+(options.at(-1)!.templateId==='variable.update'?2:1));
    expect((await readStoredProfile(page)).exerciseVariants!.activeByLesson[lesson]).toBe(current);
    await page.getByRole('combobox',{name:'Мои варианты',exact:true}).selectOption('');
    if(lesson==='python-first-program')await expect(page.locator('.monaco-editor')).toContainText('synthetic fixture code');
    await page.getByRole('combobox',{name:'Мои варианты',exact:true}).selectOption(current);
    await expect(page.locator('.monaco-editor')).toContainText((await readStoredProfile(page)).exerciseVariants!.items[current].attempts.at(-1)!.code.split('\n')[0]);
    expect((await readRecords(page)).drafts).toEqual(before);
  }
  await page.setViewportSize({width:390,height:844});
  for(let theme=0;theme<2;theme++){
    await page.getByRole('button',{name:/Включить (светлую|тёмную) тему/,exact:true}).click();
    await page.getByRole('button',{name:'Мой код',exact:true}).click();
    await page.getByRole('button',{name:'Запустить',exact:true}).click();
    await expect(page.getByRole('log',{name:'Вывод программы Python',exact:true})).toContainText('54');
    await expect(page.getByRole('button',{name:'Вернуться к коду',exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.screenshot({path:'test-results/v032-variant-mobile.png',fullPage:true});
  const profile=await readStoredProfile(page);
  expect(Object.keys(profile.exerciseVariants!.items)).toHaveLength(14);
  expect(profile.lessonPractice!['python-first-program'].versions['2'].exercises['change-greeting'].passedAt).toBeUndefined();
  expect(profile.attempts.filter(attempt=>attempt.variantId)).toHaveLength(17);
  expect(posts).toBe(0);
});

test('AI variant consent and validation: controlled provider only, no silent fallback or replacement',async({page})=>{
  test.setTimeout(90000); // Includes cold WASM startup and real preflight checks.
  await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,providerKind:'cloud',session:'test-only'}}));
  let invalid=true;const requests:Record<string,unknown>[]=[];
  await page.route('**/api/tutor',async route=>{requests.push(route.request().postDataJSON());await route.fulfill({json:{source:'external-model',providerKind:'cloud',spec:invalid?{passed:true}:preparedSpecs('python.print')[0]}});});
  await seedSyntheticProfile(page);await page.goto('/#/learn/python-first-program/practice');
  await page.getByRole('button',{name:'Другое задание',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Другое задание',exact:true});
  await dialog.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/}).uncheck();
  await expect(dialog.getByRole('button',{name:'Запросить вариант у ИИ',exact:true})).toBeDisabled();expect(requests).toHaveLength(0);
  await dialog.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/}).check();
  await dialog.getByRole('button',{name:'Запросить вариант у ИИ',exact:true}).click();
  await expect(dialog.getByRole('alert')).toContainText('Недопустимый');
  expect((await readStoredProfile(page)).exerciseVariants).toBeUndefined();
  invalid=false;await dialog.getByRole('button',{name:'Запросить вариант у ИИ',exact:true}).click();
  await expect(dialog).not.toBeVisible({timeout:45000});
  await expect(page.locator('.reinforcement-banner')).toContainText('параметры от ИИ');
  expect(requests[1].facts).toEqual([]);expect(requests[1].goal).toBeUndefined();expect(requests[1].exercise).toBeUndefined();
  expect(requests[1].skillId).toBe('python.print');
  const id=(await readStoredProfile(page)).exerciseVariants!.activeByLesson['python-first-program']!;
  await page.reload();expect((await readStoredProfile(page)).exerciseVariants!.items[id].origin).toBe('ai');
  await expect(page.locator('.monaco-editor')).not.toContainText('synthetic fixture code');
});

test('explain error lazily opens real tutor contract, requires explicit context permission and records assistance',async({page})=>{
  let statuses=0;let sent:Record<string,any>|undefined;
  await page.route('**/api/tutor/status',route=>{statuses++;return route.fulfill({json:{available:true,providerKind:'cloud',session:'test-only'}});});
  await page.route('**/api/tutor',route=>{sent=route.request().postDataJSON();return route.fulfill({json:{source:'external-model',providerKind:'cloud',text:'Контролируемый тестовый ответ по фактической ошибке. Не живая модель.',recommendations:[]}});});
  await seedSyntheticProfile(page);await page.goto('/#/learn/python-first-program/practice');
  await expect(page.locator('.monaco-editor')).toBeVisible();await expect.poll(()=>statuses).toBeGreaterThan(0);
  await writePython(page,'print(1 + )');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.getByRole('alert',{name:'Ошибка выполнения Python',exact:true})).toBeVisible();
  expect(sent).toBeUndefined();
  await expect(page.getByRole('heading',{name:'Давай я помогу?',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Да, подскажи',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Ответ ИИ · облачная модель',exact:true})).toBeVisible();
  expect(sent!.solutionRequested).toBe(false);
  expect(sent!.exercise.code).toBe('print(1 + )');expect(sent!.exercise.error).toContain('SyntaxError');
  expect(sent!.exercise.checks.every((item:{passed:boolean})=>item.passed===false)).toBe(true);
  expect((await readStoredProfile(page)).attempts.at(-1)!.passed).toBe(false);
});

test('settings gear, central colors, muted audio, motion and persistence work on desktop/mobile and both themes',async({page})=>{
  test.setTimeout(90000); // Sixteen accessibility audits plus the final screenshot.
  await page.addInitScript(()=>{
    const Native=window.AudioContext;
    (window as any).soundContexts=0;
    window.AudioContext=class extends Native { constructor(options?:AudioContextOptions){super(options);(window as any).soundContexts++;} };
  });
  await seedSyntheticProfile(page);
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});await page.goto('/#/');
    const gear=page.getByRole('link',{name:'Настройки',exact:true});await expect(gear).toBeVisible();await gear.click();
    await expect(page.getByRole('navigation',{name:'Основная навигация',exact:true}).getByRole('link',{name:'Настройки',exact:true})).toHaveCount(0);
    for(const theme of ['dark','light']){
      await page.getByRole('button',{name:theme==='dark'?'Тёмная':'Светлая',exact:true}).click();
      for(const [id,name]of [['sage','Шалфей'],['sky','Небо'],['violet','Ирис'],['amber','Янтарь']]){
        await page.getByRole('button',{name,exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-accent',id);
        expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item=>({id:item.id,nodes:item.nodes.map(node=>({target:node.target,reason:node.failureSummary}))}))).toEqual([]);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
  }
  expect(await page.evaluate(()=>(window as any).soundContexts)).toBe(0);
  await expect(page.getByRole('switch',{name:'Звуки интерфейса',exact:true})).not.toBeChecked();
  await page.getByRole('switch',{name:'Звуки интерфейса',exact:true}).click();
  await page.getByRole('button',{name:'Прослушать',exact:true}).click();
  expect(await page.evaluate(()=>(window as any).soundContexts)).toBe(1);
  await page.getByLabel(/Громкость звуков/).fill('20');
  await page.getByRole('switch',{name:'Звуки интерфейса',exact:true}).click();
  await expect(page.getByRole('button',{name:'Прослушать',exact:true})).toBeDisabled();
  await page.getByRole('switch',{name:'Анимации интерфейса',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  await page.reload();await expect(page.locator('html')).toHaveAttribute('data-accent','amber');
  await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  expect((await readStoredProfile(page)).settings.appearance!.sounds).toEqual({enabled:false,volume:0.2,preset:'soft',learning:true,interactions:false});
  await page.getByRole('switch',{name:'Анимации интерфейса',exact:true}).click();
  await page.emulateMedia({reducedMotion:'reduce'});await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  await page.emulateMedia({reducedMotion:'no-preference'});await expect(page.locator('html')).toHaveAttribute('data-motion','on');
  await page.screenshot({path:'test-results/v032-settings-mobile.png',fullPage:true});
});

test('accepted model hints preserve assisted evidence and separate variant drafts on mobile',async({page})=>{
  test.setTimeout(90000);await page.setViewportSize({width:390,height:844});
  await seedSyntheticProfile(page);await page.goto('/#/learn/python-first-program/practice');await prepared(page);
  let hints=0;
  await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,providerKind:'local',session:'synthetic-mobile-variant-hint'}}));
  await page.route('**/api/tutor',route=>{hints++;return route.fulfill({json:{source:'external-model',providerKind:'local',text:'Контролируемая подсказка: сравни сообщение с условием.',recommendations:[]}});});
  await page.reload();
  const originalId=(await readStoredProfile(page)).exerciseVariants!.activeByLesson['python-first-program']!;
  const text=(await readStoredProfile(page)).exerciseVariants!.items[originalId].spec.parameters.text;
  expect(typeof text).toBe('string');
  await writePython(page,'print("Мой отдельный черновик")');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  expect(hints).toBe(0);await page.getByRole('button',{name:'Спросить ИИ',exact:true}).click();await page.getByRole('button',{name:'Да, подскажи',exact:true}).click();
  await expect(page.locator('.tutor-answer')).toContainText('Контролируемая подсказка');
  await page.getByRole('button',{name:'Мой код',exact:true}).click();
  await check(page,'print('+JSON.stringify(text)+')');
  await page.getByRole('button',{name:'Теория урока',exact:true}).click();
  await expect(page.getByRole('dialog').locator('pre').first()).toBeVisible();
  await page.getByRole('button',{name:'Вернуться к практике',exact:true}).click();
  const profile=await readStoredProfile(page),passed=profile.exerciseVariants!.items[originalId].attempts.find(attempt=>attempt.passed)!;
  expect(passed.help.hintLevel).toBe(1);expect(passed.help.solutionViewedAt).toBeUndefined();
  await page.getByRole('button',{name:'Другое задание',exact:true}).click();
  await page.getByRole('dialog',{name:'Другое задание',exact:true}).getByRole('button',{name:'Открыть подготовленный вариант',exact:true}).click();
  expect((await readStoredProfile(page)).exerciseVariants!.activeByLesson['python-first-program']).not.toBe(originalId);
  await page.getByRole('combobox',{name:'Мои варианты',exact:true}).selectOption(originalId);
  await expect(page.locator('.monaco-editor')).toContainText(String(text));
  expect(profile.lessonPractice!['python-first-program'].versions['2'].exercises['change-greeting'].passedAt).toBeUndefined();
  expect(hints).toBe(1);
});
