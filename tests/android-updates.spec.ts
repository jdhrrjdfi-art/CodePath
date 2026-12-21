import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ userAgent: 'CodePathAndroidApp/1', viewport: { width: 363, height: 792 }, isMobile: true, hasTouch: true });

test('Android offers a newer patch and waits for an explicit install action', async ({ page }) => {
  await page.addInitScript(() => {
    const bridge = {
      onmessage: null as ((event: { data: string }) => void) | null,
      postMessage(command: string) {
        if (command === 'install') document.documentElement.dataset.installRequested = 'true';
        const status = command === 'install' ? 'downloading' : localStorage.getItem('mock-update') ?? 'current';
        queueMicrotask(() => bridge.onmessage?.({ data: JSON.stringify({ status, version: '0.6.1_Closed_Beta_Fixture', notes: { ru: ['Исправлен сброс данных'], en: ['Reset fixed'] } }) }));
      },
    };
    Object.defineProperty(window, 'CodePathUpdates', { value: bridge });
    Object.assign(window, {
      updateProgress(status: string, progress: number) {
        bridge.onmessage?.({ data: JSON.stringify({ status, progress }) });
      },
    });
  });
  await seedSyntheticProfile(page);
  const storedCanvas = await page.evaluate(() => localStorage.getItem("codepath.startup-canvas"));
  expect(storedCanvas).toMatch(/^#[0-9a-f]{6}$/);
  await page.route("**/src/main.tsx", route => route.abort());
  await page.reload();
  await expect(page.locator("html")).toHaveCSS("color-scheme", /^(light only|only light)$/);
  await expect(page.locator("html")).toHaveCSS("--startup-canvas", storedCanvas!);
  await page.unroute("**/src/main.tsx");
  await page.reload();
  const banner = page.getByRole('complementary', { name: 'Обновление CodePath' });
  const about = page.getByRole('region', { name: 'О приложении' });
  const check = about.getByRole('button', { name: 'Проверить обновления' });
  await expect(check).toBeVisible();
  const installedNotes = about.getByRole('button', { name: 'Подробнее', exact: true });
  const installedText = about.getByText('Буквы заголовков появляются по очереди. Пока идёт анимация, текст остаётся на своём месте.', { exact: true });
  await expect(installedNotes).toHaveText('Подробнее');
  await expect(installedNotes.locator('svg')).toBeVisible();
  await expect(installedNotes).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const measure = () => installedNotes.evaluate(async trigger => {
    const body = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    const height = () => body.getBoundingClientRect().height;
    const before = height();
    (trigger as HTMLButtonElement).click();
    await new Promise(resolve => setTimeout(resolve, 100));
    const during = height();
    await Promise.all(body.getAnimations().map(animation => animation.finished));
    return [before, during, height()];
  });
  const [closed, opening, opened] = await measure();
  expect(closed).toBe(0);
  expect(opening).toBeGreaterThan(closed);
  expect(opened).toBeGreaterThan(opening);
  await expect(installedText).toBeVisible();
  const [expanded, closing, collapsed] = await measure();
  expect(closing).toBeLessThan(expanded);
  expect(closing).toBeGreaterThan(collapsed);
  await expect(installedText).toBeHidden();
  await installedNotes.click();
  await expect(installedText).toBeVisible();
  await expect(page.getByText('Установлена последняя версия')).toBeVisible();
  await expect(banner).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('mock-update', 'available'));
  await check.click();
  await expect(banner.getByText('Доступна новая версия')).toBeVisible();
  await expect(banner.getByText('Исправлен сброс данных')).toBeHidden();
  await banner.getByRole('button', { name: 'Подробнее', exact: true }).click();
  await expect(banner.getByText('Исправлен сброс данных')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-install-requested', 'true');
  await banner.getByRole('button', { name: 'Обновить', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-install-requested', 'true');
  const progressbar = banner.getByRole('progressbar');
  await expect(progressbar).toHaveAttribute('aria-valuenow', '0');
  await page.evaluate(() => (window as any).updateProgress('downloading', 48));
  await expect(progressbar).toHaveAttribute('aria-valuenow', '48');
  await expect(banner.getByText('48%', { exact: true })).toBeVisible();
  expect(await progressbar.evaluate(el => getComputedStyle(el, '::after').animationName)).toBe('update-progress-sweep');
  // A fresh WebView can reconnect to a system download it did not enqueue.
  await page.evaluate(() => localStorage.setItem('mock-update', 'ready'));
  await page.reload();
  await expect(banner.getByText('Обновление скачано')).toBeVisible();
  await expect(banner.getByText(/Android/)).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-install-requested', 'true');
  await banner.getByRole('button', { name: 'Перезапустить' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-install-requested', 'true');
  await page.evaluate(() => (window as any).updateProgress('verifying', 100));
  await expect(banner.getByText('Проверяем файл…')).toBeVisible();
  await page.evaluate(() => (window as any).updateProgress('installer', 100));
  await expect(progressbar).toHaveCount(0);
  await expect(banner.getByText('Подтверди установку')).toBeVisible();
});

for (const mode of ['authorization', 'token-required'] as const) test('private Android channel connects before showing updates (' + mode + ')', async ({ page }) => {
  await page.addInitScript(mode => {
    let authorized = false;
    const bridge = {
      onmessage: null as ((event: { data: string }) => void) | null,
      postMessage(command: string) {
        if (command === 'authorize' || command === 'authorize-key') authorized = true;
        const status = authorized ? 'available' : mode;
        queueMicrotask(() => bridge.onmessage?.({ data: JSON.stringify({ status, version: '0.6.1_Closed_Beta_Fixture' }) }));
      },
    };
    Object.defineProperty(window, 'CodePathUpdates', { value: bridge });
  }, mode);
  await seedSyntheticProfile(page);
  const personal = mode === 'token-required';
  await expect(page.getByText(personal ? 'Подключи доступ к закрытым обновлениям' : 'Для закрытых обновлений войди в GitHub')).toBeVisible();
  await expect(page.locator('.android-update-banner')).toHaveCount(0);
  const providers = page.getByRole('region', { name: 'Войти через', exact: true });
  await expect(providers.getByRole('button', { name: 'Войти через Google' })).toBeVisible();
  await expect(providers.getByRole('button', { name: 'Войти по почте' })).toBeVisible();
  await expect(page.getByText('Ваши направления', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Изменить предпочтения' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Использовать ключ владельца' })).toHaveCount(0);
  if (personal) return;
  await expect(providers.getByRole('button', { name: 'Войти через GitHub' })).toBeDisabled();
  await page.getByRole('button', { name: 'Подключить GitHub для обновлений' }).click();
  await expect(page.locator('.android-update-banner')).toContainText('Доступна новая версия');
});

test('an authorized Android app rechecks on return with a cooldown', async ({ page }) => {
  await page.addInitScript(() => {
    let now = Date.now();
    Date.now = () => now;
    Object.assign(window, { advanceForUpdate: () => { now += 31000; } });
    const bridge = {
      onmessage: null as null | ((message: { data: string }) => void),
      postMessage(command: string) {
        if (command !== 'check') return;
        const total = Number(sessionStorage.getItem('resume-checks') ?? 0) + 1;
        sessionStorage.setItem('resume-checks', String(total));
        queueMicrotask(() => bridge.onmessage?.({ data: JSON.stringify({ status: 'current' }) }));
      },
    };
    Object.defineProperty(window, 'CodePathUpdates', { value: bridge });
  });
  await seedSyntheticProfile(page);
  await expect(page.getByText('Установлена последняя версия')).toBeVisible();
  const count = () => page.evaluate(() => Number(sessionStorage.getItem('resume-checks')));
  const initial = await count();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(await count()).toBe(initial);
  await page.evaluate(() => {
    (window as Window & { advanceForUpdate: () => void }).advanceForUpdate();
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(count).toBe(initial + 1);
});

test('fresh Android installs offer GitHub access before finishing onboarding', async ({ page }) => {
  await page.addInitScript(() => {
    const bridge = {
      onmessage: null as null | ((message: { data: string }) => void),
      postMessage(command: string) {
        sessionStorage.setItem('last-update-command', command);
        const status = command === 'authorize' ? 'github-unavailable' : 'authorization';
        queueMicrotask(() => bridge.onmessage?.({ data: JSON.stringify({ status }) }));
      },
    };
    Object.defineProperty(window, 'CodePathUpdates', { value: bridge });
  });
  await page.goto('/');
  const setup = page.locator('.setup-intro');
  await setup.getByRole('button', { name: 'Войти через GitHub' }).click();
  await expect(setup.getByRole('status')).toHaveText('GitHub не подключён');
  expect(await page.evaluate(() => sessionStorage.getItem('last-update-command'))).toBe('authorize');
});

test('new update animates once per offer and respects reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    const bridge = {
      onmessage: null as null | ((message: { data: string }) => void),
      postMessage() {
        queueMicrotask(() => bridge.onmessage?.({ data: JSON.stringify({ status: 'available', version: '0.6.1_PatchFixture' }) }));
      },
    };
    Object.defineProperty(window, 'CodePathUpdates', { value: bridge });
  });
  await seedSyntheticProfile(page);
  const offer = page.locator('.android-update-banner');
  await expect(offer).toHaveCSS('animation-name', 'update-dock-arrival');
  await expect(offer).toBeVisible();
  expect(await offer.evaluate(el => getComputedStyle(el, '::after').animationName)).toBe('update-dock-shine');
  await offer.evaluate(el => el.setAttribute('data-tested-offer', 'true'));
  await page.getByRole('button', { name: 'Проверить обновления' }).click();
  await expect(offer).toHaveAttribute('data-tested-offer', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(offer).toHaveCSS('animation-name', 'none');
});

test('mobile dock lifts, accelerates and settles when switching tabs', async ({ page }) => {
  await seedSyntheticProfile(page);
  const dock = page.getByRole('navigation', { name: 'Мобильная навигация' });
  const indicator = dock.locator('.mobile-nav-indicator');
  await dock.getByRole('link').first().tap();
  await expect(dock).toHaveAttribute('data-active-index', '0');
  await dock.getByRole('link').last().tap();
  await expect(dock).toHaveAttribute('data-active-index', '3');
  const frames = await indicator.evaluate(el => {
    const motion = el.getAnimations().find(animation => animation.id === 'codepath-dock-travel');
    return motion && { duration: motion.effect?.getTiming().duration, transforms: (motion.effect as KeyframeEffect).getKeyframes().map(frame => frame.transform) };
  });
  expect(frames?.duration).toBe(290);
  expect(frames?.transforms).toHaveLength(4);
  expect(frames?.transforms[1]).toContain('scale(1.06, 0.96)');
  await expect.poll(async () => indicator.evaluate(el => el.getAnimations().some(animation => animation.id === 'codepath-dock-travel'))).toBe(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dock.getByRole('link').first().tap();
  await expect(dock).toHaveAttribute('data-active-index', '0');
  expect(await indicator.evaluate(el => el.getAnimations().some(animation => animation.id === 'codepath-dock-travel'))).toBe(false);
});

test('Android settings lists local models and a lesson starts with a progress circle', async ({ page }) => {
  await page.addInitScript(() => {
    const models = [
      { id: 'qwen3-1.7b-q4km', title: 'Qwen3 · 1.7B · Q4', bytes: 1200000000 },
      { id: 'smollm2-135m-instruct-q3ks', title: 'SmolLM2 · 135M · Q3', bytes: 100000000 },
      { id: 'qwen3-06b-q8', title: 'Qwen3 · 0.6B · Q8', bytes: 700000000 },
    ].map(entry => ({ ...entry, installed: true, eligible: true, selected: entry.id === 'qwen3-06b-q8' }));
    let asks = 0;
    const bridge = {
      onmessage: null as ((event: { data: string }) => void) | null,
      postMessage(raw: string) {
        const { id, action } = JSON.parse(raw);
        if (action === 'catalog') queueMicrotask(() => send({ id, state: 'catalog', payload: { models, selectedModelId: 'qwen3-06b-q8' } }));
        if (action === 'ask') {
          document.documentElement.dataset.lessonRequests = String(++asks);
          queueMicrotask(() => send({ id, state: 'generating', progress: 35 }));
        }
      },
    };
    function send(message: object) { bridge.onmessage?.({ data: JSON.stringify(message) }); }
    Object.defineProperty(window, 'CodePathDeviceAssistant', { value: bridge });
  });
  await seedSyntheticProfile(page);
  const models = page.getByRole('group', { name: 'Локальные модели' });
  await expect(models.getByRole('button')).toHaveText([/SmolLM2.*135M/, /Qwen3.*0.6B/, /Qwen3.*1.7B/]);
  await expect(models.getByRole('button').first().evaluate(el => getComputedStyle(el.parentElement!).gridTemplateColumns.split(' ').length)).resolves.toBe(3);
  await expect(page.getByRole('radiogroup', { name: 'Режим ИИ' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Удалить модель' })).toBeVisible();
  await page.goto('/#/learn/device-lesson?topic=Python');
  const progress = page.getByRole('progressbar', { name: 'Подготовка занятия' });
  // The bridge reports 35% of the theory stage, which fills the first 43% of the ring.
  await expect(progress).toHaveAttribute('aria-valuenow', '15');
  await expect(progress.locator('circle').last()).toHaveAttribute('stroke-dasharray', '100');
  await expect(progress.locator('circle').last()).toHaveCSS('transition-property', 'stroke-dashoffset');
  await expect(page.locator('html')).toHaveAttribute('data-lesson-requests', '1');
});

test('sound master switch disables dependent settings and snow follows the theme choices', async ({ page }) => {
  await seedSyntheticProfile(page);
  const sound = page.getByRole('switch', { name: 'Звуки интерфейса' });
  if (await sound.getAttribute('aria-checked') === 'true') await sound.click();
  await expect(page.getByRole('combobox', { name: 'Звуковой пресет' })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Успехи в обучении' })).toBeDisabled();
  await sound.click();
  await expect(page.getByRole('combobox', { name: 'Звуковой пресет' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Новогодняя' })).toHaveCount(0);
  const snow = page.getByRole('switch', { name: 'Падающий снег' });
  await expect(snow).toBeVisible();
  const afterThemes = await snow.evaluate(el => Boolean(el.closest('.setting-row')?.previousElementSibling?.matches('.theme-options')));
  expect(afterThemes).toBe(true);
  if (await snow.getAttribute("aria-checked") !== "true") await snow.click();
  await expect(page.locator(".winter-snow")).toHaveCount(1);
  await page.getByRole("button", { name: "Тёмная", exact: true }).click();
  await expect(page.locator(".winter-snow")).toHaveCount(1);
  await snow.click();
  await expect(page.locator(".winter-snow")).toHaveCount(0);
});

test('compact preferences keep course text readable and both actions in the footer', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 710 });
  await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Изменить предпочтения' });
  const close = dialog.getByRole('button', { name: 'Закрыть: Изменить предпочтения' });
  await expect(close).toHaveText('');
  await expect(dialog.getByText('Цель и ритм')).toHaveCount(0);
  await expect(dialog.getByText('Программу можно создать', { exact: false })).toHaveCount(0);
  const course = dialog.getByRole('checkbox', { name: 'Основы информатики', exact: true });
  await course.scrollIntoViewIfNeeded();
  const title = course.locator('..').getByText('Основы информатики', { exact: true });
  const courseSize = await title.evaluate(el => ({ width: el.clientWidth, height: el.clientHeight }));
  expect(courseSize.width).toBeGreaterThan(130);
  expect(courseSize.height).toBeLessThan(75);
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true });
  const save = dialog.getByRole('button', { name: 'Сохранить', exact: true });
  const left = (await cancel.boundingBox())!;
  const right = (await save.boundingBox())!;
  expect(Math.abs(left.y - right.y)).toBeLessThan(2);
  expect(left.x).toBeLessThan(right.x);
  await dialog.screenshot({ path: info.outputPath('preferences-320.png') });
  await course.check();
  await save.click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await expect(course).toBeChecked();
});

test('sandbox starts with two columns, and the dock follows a drag and snaps quickly', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/playground');
  await expect(page.locator('.sandbox-toolbar')).toHaveCount(0);
  const tiles = page.getByRole('navigation', { name: 'Языки песочницы' }).getByRole('link');
  const rows = await tiles.evaluateAll(elements => elements.slice(0, 3).map(element => (element as HTMLElement).offsetTop));
  expect(rows[0]).toBe(rows[1]);
  expect(rows[2]).toBeGreaterThan(rows[1]);
  const dock = page.getByRole('navigation', { name: 'Мобильная навигация' });
  const tabBoxes = await Promise.all([1, 2].map(index => dock.getByRole('link').nth(index).boundingBox()));
  const from = tabBoxes[1]!;
  const to = tabBoxes[0]!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 3 });
  await expect(dock).toHaveAttribute('data-dragging', 'true');
  expect(await dock.evaluate(el => Number((el as HTMLElement).style.getPropertyValue('--dock-pull')))).toBeGreaterThan(0);
  await page.mouse.up();
  await expect(dock).toHaveAttribute('data-active-index', '1');
  await expect(dock).not.toHaveAttribute('data-dragging', 'true');
});

test('onboarding goes directly from language selection to AI', async ({ page }) => {
  await page.goto('/');
  const form = page.locator('#onboarding-form');
  await form.getByRole('button', { name: 'Все языки', exact: true }).click();
  await page.locator('.setup-actions-inner').getByRole('button', { name: 'Продолжить', exact: true }).click();
  await form.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.locator('.setup-actions-inner').getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Как подключим помощника?' })).toBeVisible();
  await expect(page.getByText('Твой ежедневный ориентир', { exact: true })).toHaveCount(0);
});

test('switching language regenerates the native lesson and leaving cancels the active job', async ({ page }) => {
  await page.addInitScript(() => {
    const events: { action:string; question?:string; id:string; lesson?:boolean }[] = [];
    const bridge = {
      onmessage: null as ((event:{data:string})=>void)|null,
      postMessage(raw:string) {
        const item = JSON.parse(raw);
        events.push(item);
        if (item.action === 'ask') queueMicrotask(() => bridge.onmessage?.({data:JSON.stringify({id:item.id,state:'generating',progress:82})}));
      },
    };
    Object.defineProperty(window,'CodePathDeviceAssistant',{value:bridge});
    Object.assign(window,{lessonEvents:events,completeLesson(){
      const id=events.filter(item=>item.action==='ask').at(-1)?.id;
      const text='A value is an object your program can read and work with. For example, x = 1 assigns the number to x.' +
        Array.from({length:10},(_,i)=>'\n'+(i+1)+'. Explain the result for input '+(i+1)).join('');
      bridge.onmessage?.({data:JSON.stringify({id,state:'complete',text})});
    }});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/device-lesson?topic=Python&subject=python');
  const ring=page.getByRole('progressbar');
  await expect(ring).toHaveAttribute('aria-valuenow','35');
  await expect(page.locator('.native-lesson-pending.settings-section')).toHaveCount(0);
  await page.getByRole('button',{name:'EN - English'}).click();
  await expect(page.getByRole('progressbar',{name:'Preparing your lesson'})).toBeVisible();
  expect(await page.evaluate(()=> (window as any).lessonEvents.filter((event:{action:string})=>['ask','cancel'].includes(event.action)))).toMatchObject([{action:'ask',lesson:true,question:expect.stringContaining('Russian')},{action:'cancel'},{action:'ask',lesson:true,question:expect.stringContaining('English')}]);
  await page.evaluate(()=> (window as any).completeLesson());
  await expect(page.locator('.native-lesson')).toContainText('A value is an object');
  await page.goto('/#/learn/device-lesson?topic=JavaScript&subject=javascript');
  await expect(ring).toHaveAttribute('aria-valuenow','35');
  await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('link').last().click();
  await expect.poll(()=>page.evaluate(()=> (window as any).lessonEvents.at(-1)?.action)).toBe('cancel');
});

test('progress with only unstarted courses shows the neutral empty state', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile,saveProfile }=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.learningPreferences!.interests=[{kind:'course',courseId:'cs-foundations'}];
    profile.completed={}; profile.attempts=[]; profile.lessonLearning={}; profile.lessonPractice={};
    await saveProfile(profile);
  });
  await page.goto('/#/progress');
  await page.reload();
  await expect(page.locator('.progress-empty-copy')).toHaveText('Обучение ещё не начато');
  await expect(page.locator('.learning-overview-card')).toHaveCount(0);
});

test('Android local lesson localizes headings, checks one exercise at a time and stores results', async ({ page }) => {
  await page.addInitScript(() => {
    const theory = '## Lesson 1: JavaScript\n**Theory:** console.log выводит значения в консоль JavaScript.\n**Worked examble:** console.log(2 + 3) выводит число 5.';
    const rows = [
      'C|Что выведет console.log(2 + 3)?|5|23|6',
      'M|Выбери три верных выражения, которые console.log может вычислить|2 + 3|1 + 4|8 - 3|= 5|+',
      'E|Какая ошибка в вызове console.log?|console.log(2 + 3|Пропущена закрывающая скобка|Числа нельзя складывать|Лишняя точка',
      'F|Исправь console.log, чтобы он вывел число 5|console.log(2 + 2)|5',
      'W|Напиши свой console.log для вывода числа 7|7',
    ];
    const bridge = {onmessage:null as ((event:{data:string})=>void)|null, postMessage(raw:string) {
      const item = JSON.parse(raw);
      if(item.action!=='ask')return;
      const practice = item.question.includes('Rows:');
      const repair = practice && item.question.endsWith('F,W.');
      if (!practice) document.documentElement.dataset.practiceHistory = item.context;
      if (repair) document.documentElement.dataset.repaired = 'true';
      const text = !practice ? theory : repair ? rows.slice(3).join('\n') : rows.slice(0, 3).join('\n') + '\nОтвет: 10';
      queueMicrotask(()=>bridge.onmessage?.({data:JSON.stringify({id:item.id,state:'complete',text})}));
    }};
    Object.defineProperty(window,'CodePathDeviceAssistant',{value:bridge});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/device-lesson?topic=JavaScript&subject=javascript');
  await expect(page.locator('html')).toHaveAttribute('data-repaired','true');
  const lesson = page.locator('.native-lesson');
  await expect(lesson).not.toContainText(/Lesson|Theory|Worked examble/);
  await expect(lesson).toContainText('Пример:');
  const check = page.getByRole('button', { name: 'Проверить ответ', exact: true });
  const next = page.getByRole('button', { name: 'Следующее задание', exact: true });
  await expect(page.getByRole('heading',{name:'Один ответ'})).toBeVisible();
  await expect(next).toHaveCount(0);
  await expect(lesson).not.toContainText('Выбери три верных выражения');
  await page.getByRole('button', {name:'23',exact:true}).click();
  await check.click();
  await expect(lesson).toContainText('Пока неверно');
  await page.getByRole('button', {name:'5',exact:true}).click();
  await check.click();
  await expect(lesson).toContainText('Правильно');
  await next.click();
  for (const text of ['2 + 3', '1 + 4', '8 - 3']) await page.getByRole('button', {name:text,exact:true}).click();
  await check.click();
  await expect(lesson).toContainText('Правильно');
  await next.click();
  await page.getByRole('button', {name:'Пропущена закрывающая скобка',exact:true}).click();
  await check.click();
  await expect(lesson).toContainText('Правильно');
  await next.click();
  await expect(page.getByRole('textbox',{name:'Ответ к заданию 4'})).toHaveValue('console.log(2 + 2)');
  await page.getByRole('textbox',{name:'Ответ к заданию 4'}).fill('console.log(2 + 3)');
  await check.click();
  await expect(lesson).toContainText('Правильно');
  await next.click();
  await page.getByRole('textbox',{name:'Ответ к заданию 5'}).fill('console.log(7)');
  await check.click();
  await expect(lesson).toContainText('Правильно');
  await page.getByRole('switch',{name:'Нужно повторить'}).click();
  await page.getByRole('button',{name:'Завершить занятие'}).click();
  await expect(lesson).toContainText('Занятие завершено ✓');
  await page.reload();
  await expect.poll(async () => JSON.parse((await page.locator('html').getAttribute('data-practice-history')) ?? '{}').history)
    .toEqual([{ topic: 'JavaScript', answered: 5, correct: 5, total: 5, review: true }]);
});

test('Android local Python practice runs submitted code and checks its output', async ({ page }) => {
  await page.addInitScript(() => {
    const theory = 'Функция print в Python выводит результат выражения. Например, print(2 + 3) выводит число 5.';
    const practice = [
      'C|Что выведет print(2 + 3)?|5|23|6',
      'F|Исправь print, чтобы он вывел число 5|print(2 + 2)|5',
      'W|Выведи число 7 с помощью print|7',
    ].join('\n');
    const bridge = { onmessage: null as ((event: {data: string}) => void) | null, postMessage(raw: string) {
      const item = JSON.parse(raw);
      if (item.action !== 'ask') return;
      const text = item.question.includes('Rows:') ? practice : theory;
      queueMicrotask(() => bridge.onmessage?.({data: JSON.stringify({id: item.id, state: 'complete', text})}));
    } };
    Object.defineProperty(window, 'CodePathDeviceAssistant', { value: bridge });
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/device-lesson?topic=Python&subject=python');
  const check = page.getByRole('button', {name: 'Проверить ответ', exact: true});
  await page.getByRole('button', {name: '5', exact: true}).click();
  await check.click();
  await page.getByRole('button', {name: 'Следующее задание', exact: true}).click();
  await check.click();
  await expect(page.getByText('Пока неверно', {exact: true})).toBeVisible({timeout: 30_000});
  await page.getByRole('textbox', {name: 'Ответ к заданию 2'}).fill('print(2 + 3)');
  await check.click();
  await expect(page.getByText('Правильно', {exact: true})).toBeVisible({timeout: 30_000});
});
