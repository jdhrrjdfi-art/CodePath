import {test, expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

const samples = {
  lua: 'print(io.read("*n") * 2)',
  ruby: 'puts gets.to_i * 2',
  php: '<?php declare(strict_types=1); echo intval(fgets(STDIN)) * 2;',
};

for (const [language, source] of Object.entries(samples)) {
  test(language + ' runs locally and restores input and output', async ({page}) => {
    await seedSyntheticProfile(page);
    await page.route('**/api/tutor/executions', route => route.fulfill({status:404}));
    await page.evaluate(async ({language,source}) => {
      const {saveSourceDraft} = await import('/src/storage/database.ts');
      await saveSourceDraft(language,'playground',source);
      await saveSourceDraft(language,'playground-stdin','21');
    }, {language, source});
    await page.goto('/#/playground/' + language);
    await page.getByRole('button',{name:'Запустить', exact:true}).click();
    const log = page.getByRole('log',{name:'Вывод программы'});
    await expect(log).toContainText('Программа выполнена');
    await expect(log.locator('pre').first()).toHaveText('42');
    await page.reload();
    await expect(page.locator('.last-run pre')).toHaveText('42');
    await expect(page.locator('textarea[aria-label="Ввод программы"]')).toHaveValue('21');
  });
}

test('isolated WASI runs reject invalid programs, stop loops and limit output and memory',async({page})=>{
  await seedSyntheticProfile(page);
  const outcomes=await page.evaluate(async()=>{
    const {runWasiProgram} = await import('/src/runtime/wasi-runner.ts');
    const run=(lang:'lua'|'php'|'ruby',source:string) =>
      runWasiProgram(lang,source,'',new AbortController().signal).then(value=>value.status);
    const controller=new AbortController();
    const active=runWasiProgram('lua','while true do end','',controller.signal).catch(error=>error.name);
    controller.abort();
    return [
      await active,
      await run('lua','print('),await run('php','<?php echo ('),await run('ruby','puts ('),
      await run('lua','print(string.rep("x", 33000))'),
      await run('lua','print(string.rep("x", 40000000))'),
      await run('lua','while true do end'),
    ];
  });
  expect(outcomes).toEqual(['AbortError','error','error','error','output-limit','error','timeout']);
});

test('Ruby runs a restored project with only virtual files',async({page})=>{
  await seedSyntheticProfile(page);
  await page.route('**/api/tutor/executions',route=>route.fulfill({status:404}));
  await page.goto('/#/playground/projects');
  const input=page.locator('.project-library-toolbar input[type=file]');
  await expect(input).toBeEnabled();
  const project={id:crypto.randomUUID(),name:'Ruby',language:'ruby',entry:'main.rb',
    files:{'main.rb':'puts gets.to_i*2; puts File.exist?("/package.json"); puts ENV["HOME"].nil?'},folders:[],stdin:'21'};
  await input.setInputFiles({name:'ruby.json',buffer:Buffer.from(JSON.stringify(project)),mimeType:'application/json'});
  await expect(page.locator('.project-heading h2')).toHaveText(project.name);
  await expect(page.getByText('Все изменения сохранены',{exact:true}).first()).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Запустить проект'}).click();
  await expect(page.locator('.project-output pre')).toHaveText('42\nfalse\ntrue');
});

test('unavailable runtime is reported only after Run and leaves its draft intact',async({page})=>{
  await seedSyntheticProfile(page);
  await page.route('**/api/tutor/executions',route=>route.fulfill({status:404}));
  await page.goto('/#/playground/projects');
  const input=page.locator('.project-library-toolbar input[type=file]');
  await expect(input).toBeEnabled();
  const project={id:crypto.randomUUID(),name:'C file',language:'c',entry:'main.c',
    files:{'main.c':'int main(void) {return 0;}'},folders:[],stdin:''};
  await input.setInputFiles({name:'c.json',buffer:Buffer.from(JSON.stringify(project)),mimeType:'application/json'});
  await expect(page.locator('.project-heading h2')).toHaveText(project.name);
  const notice=page.getByText('Запуск этого языка пока недоступен',{exact:true});
  await expect(notice).toHaveCount(0);
  await page.getByRole('button',{name:'Запустить проект'}).click();
  await expect(notice).toBeVisible();
  await page.reload();
  await expect(page.locator('.project-heading h2')).toHaveText(project.name);
  await expect(notice).toHaveCount(0);
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('main(void)');
});
