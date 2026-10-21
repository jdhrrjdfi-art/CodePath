import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { firstPythonPractice, seedSyntheticProfile, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
import { pythonBranchFlows } from '../src/content/python-branches';

async function readBranch(page: import('@playwright/test').Page, lessonId: string) {
  const flow=pythonBranchFlows.find(flow=>flow.lessonId===lessonId)!;
  for(let index=0;index<flow.steps.length-1;index++)await page.getByRole('button',{name:'Далее',exact:true}).click();
  await page.getByRole('button',{name:'Проверить понимание',exact:true}).click();
  await page.getByRole('radio',{name:flow.question.options.find(option=>option.id===flow.question.correctOptionId)!.text,exact:true}).check();
  await page.getByRole('button',{name:'Ответить',exact:true}).click();
  await page.getByRole('button',{name:'Перейти к практике',exact:true}).click();
  const skip=page.getByRole('button',{name:'Пропустить',exact:true});
  if(await skip.isVisible())await skip.click();
}
async function check(page: import('@playwright/test').Page, source: string) {
  await writePython(page,source);
  await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-success')).toBeVisible();
}
test('novice completes introduction, chooses either real branch and returns to saved unfinished code',async({page})=>{
  test.setTimeout(180000);
  await page.goto('/');
  await page.getByRole('checkbox',{name:'Python',exact:true}).check();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
  await firstPythonPractice(page);
  for(const [index,code] of ['print("Привет, мир!")','print("Ника")','print("Первое")\nprint("Второе")'].entries()){
    await check(page,code);if(index<2)await page.getByRole('button',{name:'Следующее упражнение',exact:true}).click();
  }
  await page.getByRole('button',{name:'Выбрать следующий навык',exact:true}).click();
  const variable=page.getByRole('article',{name:'Сохранять значения в переменных',exact:true});
  const arithmetic=page.getByRole('article',{name:'Выполнять вычисления',exact:true});
  await expect(variable.getByRole('button',{name:'Выбрать навык',exact:true})).toBeVisible();
  await variable.getByRole('button',{name:'Выбрать навык',exact:true}).click();
  await readBranch(page,'python-variables');
  await writePython(page,'note = "Мой незавершённый код"\nprint(note)');
  await page.getByRole('link',{name:'Сменить ветку · код сохранится',exact:true}).click();
  await arithmetic.getByRole('button',{name:'Выбрать навык',exact:true}).click();
  await readBranch(page,'python-arithmetic');
  await writePython(page,'print("12")');
  await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-feedback')).toContainText('готовым ответом');
  for(const [index,code] of ['print(sum([5, 7]))','left = 15\nright = 6\nprint(left / right)','result = (9 - 2) * 3\nprint(result)'].entries()){
    await check(page,code);if(index<2)await page.getByRole('button',{name:'Следующее упражнение',exact:true}).click();
  }
  await page.getByRole('button',{name:'Выбрать следующий навык',exact:true}).click();
  await variable.getByRole('button',{name:'Выбрать навык',exact:true}).click();
  await expect(page.locator('.monaco-editor')).toContainText('Мой незавершённый код');
  for(const[index,code]of ['приветствие = "До встречи!"\nprint(приветствие)','spot = "007"\nprint(spot)','items = 9\nprint(items)'].entries()){
    if(index === 2) {
      await writePython(page,'items = "9"\nprint(items)');
      await page.getByRole('button',{name:'Проверить',exact:true}).click();
      await expect(page.locator('.test-feedback')).not.toHaveClass(/test-success/);
    }
    await check(page,code);if(index<2)await page.getByRole('button',{name:'Следующее упражнение',exact:true}).click();
  }
  await page.goto('/#/knowledge');
  await expect(page.getByText('Завершено доступных уроков: 3 из 3. Это не процент знания языка.',{exact:true})).toBeVisible();
  const profile=await readStoredProfile(page);
  expect(profile.learningPreferences!.interests).toEqual([{kind:'language',languageId:'python'}]);
  expect(profile.languageLearning!.python.path.skillIds).toEqual(['python.variables','python.arithmetic']);
  await page.reload();await expect(page.getByRole('heading',{name:'Мои знания',exact:true})).toBeVisible();
  await expect(page.locator('main')).not.toContainText('JavaScript');
});
test('separate language goals, unavailable skills, preferences and factual optional goals survive reload in both themes/mobile',async({page})=>{
  test.setTimeout(90000);
  await seedSyntheticProfile(page);
  await page.getByRole('button',{name:'Изменить предпочтения',exact:true}).click();
  await page.getByRole('checkbox',{name:'JavaScript',exact:true}).check();
  await page.getByRole('button',{name:'Сохранить предпочтения',exact:true}).click();
  for(const languageId of ['python','javascript']){
    await page.goto('/#/skills/'+languageId);
    await page.locator('.language-goal summary').click();
    await page.getByRole('textbox',{name:'Подробнее, если хочешь',exact:true}).fill('Цель '+languageId);
    await page.getByRole('button',{name:'Сохранить цель',exact:true}).click();
  }
  const profile=await readStoredProfile(page);
  expect(profile.languageLearning!.python.goal!.description).toBe('Цель python');
  expect(profile.languageLearning!.javascript.goal!.description).toBe('Цель javascript');
  await expect(page.locator('main')).toContainText('Уроки этого языка готовятся');
  for(const theme of ['dark','light']){
    await page.goto('/#/settings');
    await page.getByRole('button',{name:theme==='dark'?'Тёмная':'Светлая',exact:true}).click();
    await page.setViewportSize({width:theme==='dark'?1440:390,height:900});
    await page.goto('/#/skills/python');await expect(page.getByRole('article',{name:'Работать с файлами',exact:true}).getByRole('button')).toHaveCount(0);
    await expect(page.getByText('ИИ-наставник пока не подключён',{exact:true})).toBeVisible();
    expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item=>item.id)).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await page.goto('/#/knowledge');
  await page.locator('.activity-goals').first().locator('summary').click();
  await page.getByLabel('День',{exact:true}).first().check();
  await page.reload();
  expect((await readStoredProfile(page)).languageLearning!.python.activityGoals![0].enabled).toBe(true);
});
test('tutor consent gates data, minimal context is default, failure preserves learning and disabling revokes requests',async({page})=>{
  const requests:Record<string,unknown>[]=[];
  await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,providerKind:'cloud',session:'synthetic-session'}}));
  await page.route('**/api/tutor',async route=>{requests.push(route.request().postDataJSON());await route.fulfill({json:{source:'external-model',providerKind:'cloud',text:'Тестовый ответ контракта, не живая модель.',recommendations:[{skillId:'python.variables',lessonId:'python-variables',reason:'Общий вводный урок завершён.',evidenceIds:[]}]}});});
  await seedSyntheticProfile(page);await page.goto('/#/skills/python');
  await page.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/}).uncheck();
  await page.getByRole('textbox',{name:'Твой вопрос',exact:true}).fill('Как выбрать тему?');
  await expect(page.getByRole('button',{name:'Отправить наставнику',exact:true})).toBeDisabled();
  await page.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/}).check();
  await page.getByRole('button',{name:'Отправить наставнику',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Ответ ИИ · облачная модель · OpenAI',exact:true})).toBeVisible();
  expect(requests[0].facts).toEqual([]);expect(requests[0].completedLessonIds).toEqual([]);expect(requests[0].goal).toBeUndefined();expect(requests[0].exercise).toBeUndefined();
  await page.getByRole('checkbox',{name:/Отправить сводку/}).check();
  await page.getByRole('button',{name:'Отправить наставнику',exact:true}).click();
  await expect.poll(()=>requests.length).toBe(2);expect(requests[1].completedLessonIds).toEqual(['python-first-program']);
  await page.unroute('**/api/tutor');await page.route('**/api/tutor',route=>route.fulfill({status:502,json:{error:'Провайдер временно недоступен'}}));
  await page.getByRole('button',{name:'Отправить наставнику',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Провайдер временно недоступен');
  await page.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/}).uncheck();await expect(page.getByRole('button',{name:'Отправить наставнику',exact:true})).toBeDisabled();
  await expect(page.getByRole('article',{name:'Сохранять значения в переменных',exact:true}).getByRole('button')).toBeEnabled();
  expect((await readStoredProfile(page)).completed['hello-web']).toBeTruthy();
});
test('new skill checks use executed constructs, explain real errors and keep assisted reinforcement separate',async({page})=>{
  test.setTimeout(120000);
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/python-variables/theory');await readBranch(page,'python-variables');
  await writePython(page,'print("До встречи!")');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-feedback')).toContainText('Сохрани значение под именем');
  await page.getByRole('button',{name:'Помощь: Значение под именем',exact:true}).click();
  const help=page.getByRole('dialog',{name:'Помощь: Значение под именем',exact:true});
  await help.getByRole('button',{name:'Показать решение',exact:true}).click();await help.getByRole('button',{name:'Да, показать решение',exact:true}).click();
  await help.getByRole('button',{name:'Закрепить самому',exact:true}).click();
  await check(page,'night = "Спокойной ночи!"\nprint(night)');
  await page.getByRole('button',{name:'Вернуться к основному упражнению',exact:true}).click();
  await expect(page.locator('.monaco-editor')).toContainText('print("До встречи!")');
  expect((await readStoredProfile(page)).completed['python-variables']).toBeUndefined();
  const reinforcement=(await readStoredProfile(page)).lessonPractice!['python-variables'].versions['1'].exercises['variable-change'].reinforcement!;
  expect(reinforcement.help.relatedSolutionViewedAt).toBeTruthy();
  await page.goto('/#/learn/python-arithmetic/theory');await readBranch(page,'python-arithmetic');
  await writePython(page,'unused = lambda: 7 + 5\nprint(12)');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-feedback')).toContainText('Этот способ пока не проверяется');
  await writePython(page,'print(7 + 6)');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-feedback')).toContainText('Сейчас выведено «13»');
  await writePython(page,'print(1 / 0)');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.python-error')).toContainText('Делить на ноль нельзя');
  await check(page,'print(7 + 5)');
  expect((await readStoredProfile(page)).completed['hello-web']).toBeTruthy();
});
