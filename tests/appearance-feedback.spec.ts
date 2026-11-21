import { selectDesignOption } from './select-helpers';
import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { accentPalettes, appearanceTokens } from '../src/appearance/settings';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

const rgb = (hex: string) => 'rgb(' + hex.slice(1).match(/../g)!.map(value => parseInt(value, 16)).join(', ') + ')';

test('white palette applies neutral surfaces, persists and reaches the actual editor in both themes', async ({ page }) => {
  const before = await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Жемчуг', exact: true }).click();
  for (const theme of ['dark', 'light'] as const) {
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    const tokens = appearanceTokens(theme, 'white');
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'white');
    await expect(page.locator('html')).toHaveCSS('background-color', rgb(tokens['--bg']));
    await expect(page.locator('.sidebar')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.user-avatar')).toHaveCSS('background-color', rgb(tokens['--accent']));
    await page.screenshot({ path: 'test-results/white-palette-' + theme + '.png', animations: 'disabled' });
    await page.goto('/#/playground/python');
    await expect(page.locator('.monaco-editor .monaco-editor-background').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.goto('/#/settings');
  }
  await page.reload();
  await expect(page.getByRole('button', { name: 'Жемчуг', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const stored = await readStoredProfile(page);
  expect(stored.completed).toEqual(before.completed); expect(stored.attempts).toEqual(before.attempts);
});

test('all surfaces follow every accent in both themes, including real Monaco and mobile', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  const measurements: unknown[] = [];
  for (const theme of ['light', 'dark'] as const) {
    await page.getByRole('button', { name: theme === 'light' ? 'Светлая' : 'Тёмная', exact: true }).click();
    for (const [accent, palette] of Object.entries(accentPalettes)) {
      await page.getByRole('button', { name: palette.title, exact: true }).click();
      const tokens = appearanceTokens(theme, accent as keyof typeof accentPalettes);
      await expect(page.locator('html')).toHaveCSS('background-color', rgb(tokens['--bg']));
      expect(await page.evaluate(() => document.getAnimations().filter(animation => animation instanceof CSSTransition && /color|^(fill|stroke)$/.test(animation.transitionProperty)).map(animation => (animation as CSSTransition).transitionProperty))).toEqual([]);
      await expect(page.locator('.sidebar')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(page.locator('.user-avatar')).toHaveCSS('background-color', rgb(tokens['--accent']));
      measurements.push({ theme, accent, actual: await page.evaluate(() => ({ background: getComputedStyle(document.documentElement).backgroundColor, sidebar: getComputedStyle(document.querySelector('.sidebar')!).backgroundColor })) });
    }
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(audit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) }))).toEqual([]);
  }
  await page.getByRole('button', { name: 'Светлая', exact: true }).click();
  await page.getByRole('button', { name: 'Ирис', exact: true }).click();
  await page.screenshot({ path: 'test-results/appearance-violet-light.png', fullPage: true, animations: 'disabled' });
  await page.goto('/#/playground/python');
  await expect(page.locator('.monaco-editor .monaco-editor-background').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Шрифт: Comfortaa', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/appearance-mobile-light.png', fullPage: true, animations: 'disabled' });
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-accent', 'violet');
  await writeFile('test-results/appearance-colors.json', JSON.stringify({ at: new Date().toISOString(), passed: true, measurements }, null, 2));
});

test('bundled Cyrillic interface fonts, independent headings and actual editor preview work and preserve drafts', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  const before = await readRecords(page), beforeProfile = await readStoredProfile(page);
  const widths: number[] = [];
  for (const [name, family] of [['Manrope', 'CodePath Manrope'], ['Golos Text', 'CodePath Golos Text'], ['Comfortaa', 'CodePath Comfortaa']]) {
    await page.getByRole('button', { name: 'Шрифт: ' + name, exact: true }).click();
    await expect(page.locator('body')).toHaveCSS('font-family', new RegExp(family));
    widths.push(await page.evaluate(async face => {
      await document.fonts.load('24px "' + face + '"', 'Привет, программирование!');
      const canvas = document.createElement('canvas'), context = canvas.getContext('2d')!;
      context.font = '24px "' + face + '"'; return context.measureText('Привет, программирование!').width;
    }, family));
  }
  expect(new Set(widths.map(width => width.toFixed(2))).size).toBe(3);
  await selectDesignOption(page, 'Насыщенность текста', '450');
  await expect(page.locator('body')).toHaveCSS('font-weight', '450');
  await selectDesignOption(page, 'Шрифт заголовков', 'manrope');
  await selectDesignOption(page, 'Насыщенность заголовков', '700');
  await expect(page.locator('.typography-sample h3')).toHaveCSS('font-family', /CodePath Manrope/);
  await expect(page.locator('.typography-sample h3')).toHaveCSS('font-weight', '700');
  await page.goto('/#/playground/python'); await page.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
  const lines = page.locator('.editor-preview-canvas .view-lines').first();
  await expect(lines).toHaveCSS('font-size', '18px');
  await selectDesignOption(page, 'Размер шрифта редактора', '28');
  await selectDesignOption(page, 'Шрифт редактора', 'jetbrains');
  await expect(lines).toHaveCSS('font-size', '28px'); await expect(lines).toHaveCSS('font-family', /CodePath JetBrains Mono/);
  await expect(page.locator('body')).toHaveCSS('font-family', /CodePath Comfortaa/);
  await page.reload(); await expect(page.locator('body')).toHaveCSS('font-family', /CodePath Comfortaa/);
  await expect(page.locator('body')).toHaveCSS('font-weight', '450');
  for (const route of ['/#/playground/python', '/#/playground/javascript']) {
    await page.goto(route); await expect(page.locator('.monaco-editor .view-lines').first()).toHaveCSS('font-size', '28px');
    await expect(page.locator('.monaco-editor .view-lines').first()).toHaveCSS('font-family', /CodePath JetBrains Mono/);
  }
  await writeFile('test-results/appearance-fonts.json', JSON.stringify({ at: new Date().toISOString(), passed: true, measuredCyrillicWidths: widths, actualBodyFont: await page.locator('body').evaluate(element => getComputedStyle(element).fontFamily), editorSize: 28, editorFamily: 'CodePath JetBrains Mono', independentSettings: true }, null, 2));
  await page.setViewportSize({ width: 320, height: 844 });
  for (const route of ['/#/', '/#/learn', '/#/progress']) {
    await page.goto(route); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route + ' with Comfortaa').toBe(true);
  }
  const after = await readRecords(page);
  expect(after.drafts).toMatchObject(before.drafts);
  expect(after.profile['other-user-record']).toEqual(before.profile['other-user-record']);
  expect(Object.keys(after.drafts).filter(key => key.includes('appearance-preview'))).toEqual([]);
  expect((await readStoredProfile(page)).lessonPractice).toEqual(beforeProfile.lessonPractice);
  await page.goto('/#/settings'); await page.getByRole('button', { name: 'Стандартное оформление', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-interface-font', 'system');
  expect((await readStoredProfile(page)).settings.fontSize).toBe(28);
});

test('interaction feedback animates actual frames, keeps hit testing intact and obeys off/reduced motion', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  await selectDesignOption(page, 'Выразительность анимаций', 'rich');
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  const frames = await page.locator('.motion-sample-track > span').evaluate(async element => {
    const animation = element.getAnimations()[0]; if (!animation) return [];
    animation.pause(); animation.currentTime = 40; const first = getComputedStyle(element).transform;
    animation.currentTime = 300; const second = getComputedStyle(element).transform; animation.play(); return [first, second];
  });
  expect(frames).toHaveLength(2); expect(frames[0]).not.toBe(frames[1]);
  await writeFile('test-results/appearance-motion.json', JSON.stringify({ at: new Date().toISOString(), measuredTransforms: frames, synthetic: true, note: 'Actual browser WAAPI sampled at 40 and 300 ms, not a dataset-only assertion' }, null, 2));
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  await expect(page.locator('.interaction-feedback-ring')).toHaveCount(0);
  expect(await page.locator('.interaction-feedback-layer').evaluate(element => getComputedStyle(element).pointerEvents)).toBe('none');
  for (let index = 0; index < 15; index++) await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  expect(await page.locator('.interaction-feedback-ring').count()).toBe(0);
  await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  await expect(page.locator('.interaction-feedback-ring')).toHaveCount(0);
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  expect(await page.locator('.motion-sample').evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
  await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click(); await expect(page.locator('.interaction-feedback-ring')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('navigation', { name: 'Мобильная навигация', exact: true }).getByRole('link', { name: 'Прогресс', exact: true }).click();
  await expect(page.locator('.interaction-feedback-ring')).toHaveCount(0);
  await expect(page.locator('main')).toHaveAttribute('data-page', 'progress');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('real Web Audio produces a measured signal with opt-in, presets and interaction sounds, never typing or muted audio', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    const probe = { contexts: 0, starts: 0, peak: 0, textures: [] as string[], durations: [] as number[] };
    (window as any).audioProbe = probe;
    window.AudioContext = class extends Native {
      constructor(options?: AudioContextOptions) { super(options); probe.contexts++; }
      createGain() {
        const node = super.createGain();
        if (!this._probe) {
          this._probe = true; (window as any).audioMaster = node;
          const analyser = super.createAnalyser(), sink = super.createGain(); sink.gain.value = 0;
          node.connect(analyser); analyser.connect(sink); sink.connect(this.destination);
          const buffer = new Float32Array(analyser.fftSize);
          setInterval(() => { analyser.getFloatTimeDomainData(buffer); for (const sample of buffer) probe.peak = Math.max(probe.peak, Math.abs(sample)); }, 10);
        }
        return node;
      }
      _probe = false;
      createBufferSource() {
        const node = super.createBufferSource(), original = node.start.bind(node);
        node.start = (...args) => {
          probe.starts++;
          const samples = node.buffer!.getChannelData(0);
          probe.textures.push(Array.from(samples.slice(0, 900)).filter((_, i) => i % 17 === 0).map(x => x.toFixed(6)).join(','));
          probe.durations.push(node.buffer!.duration);
          original(...args);
        };
        return node;
      }
    };
  });
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  expect(await page.evaluate(() => (window as any).audioProbe.contexts)).toBe(0);
  await page.getByRole('checkbox', { name: 'Нажатия и переключения', exact: true }).check();
  const soundSwitch = page.getByRole('switch', { name: 'Звуки интерфейса', exact: true });
  if (await soundSwitch.getAttribute('aria-checked') !== 'true') await soundSwitch.click();
  await selectDesignOption(page, 'Звуковой пресет', 'glass');
  await page.getByRole('button', { name: 'Прослушать', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.peak)).toBeGreaterThan(.001);
  await expect(page.getByRole('status').filter({ hasText: 'Сигнал воспроизведён браузером' })).toHaveCount(0);
  const textures: string[] = [];
  for (const preset of ['soft', 'glass', 'arcade', 'velvet', 'pearl', 'dew', 'bamboo', 'piano', 'aurora', 'cosmos', 'marimba', 'lofi']) {
    await selectDesignOption(page, 'Звуковой пресет', preset);
    const before = await page.evaluate(() => (window as any).audioProbe.starts);
    await page.getByRole('button', { name: 'Прослушать', exact: true }).click();
    expect(await page.evaluate(() => (window as any).audioProbe.starts)).toBe(before + 1);
    textures.push(await page.evaluate(() => (window as any).audioProbe.textures.at(-1)));
    await page.waitForTimeout(160);
  }
  expect(new Set(textures).size).toBe(12);
  // The buffer includes the stereo reflection tail as well as the short cue.
  expect(await page.evaluate(() => Math.max(...(window as any).audioProbe.durations))).toBeLessThan(1);
  await selectDesignOption(page, 'Звуковой пресет', 'glass');
  await page.getByLabel(/Громкость звуков/).fill('20');
  await expect.poll(async () => (await readStoredProfile(page)).settings.appearance!.sounds.volume).toBe(.2);
  await page.getByRole('button', { name: 'Прослушать', exact: true }).click(); await page.waitForTimeout(80);
  expect(await page.evaluate(() => (window as any).audioMaster.gain.value)).toBeCloseTo(.2, 2);
  const signal = await page.evaluate(() => ({ ...(window as any).audioProbe, masterVolume: (window as any).audioMaster.gain.value }));
  await page.waitForTimeout(350);
  const starts = await page.evaluate(() => (window as any).audioProbe.starts);
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.starts)).toBeGreaterThan(starts);
  await page.getByLabel(/Громкость звуков/).fill('0'); await page.waitForTimeout(200);
  await expect(page.getByRole('button', { name: 'Прослушать', exact: true })).toBeDisabled();
  const zeroVolume = await page.evaluate(() => (window as any).audioProbe.starts);
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  expect(await page.evaluate(() => (window as any).audioProbe.starts)).toBe(zeroVolume);
  await page.getByLabel(/Громкость звуков/).fill('20');
  await page.getByRole('switch', { name: 'Звуки интерфейса', exact: true }).click(); await page.waitForTimeout(250);
  const muted = await page.evaluate(() => (window as any).audioProbe.starts);
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  expect(await page.evaluate(() => (window as any).audioProbe.starts)).toBe(muted);
  await page.reload(); await expect(page.getByRole('switch', { name: 'Звуки интерфейса', exact: true })).not.toBeChecked();
  expect((await readStoredProfile(page)).settings.appearance!.sounds).toMatchObject({ enabled: false, preset: 'glass', interactions: true });
  await writeFile('test-results/appearance-audio.json', JSON.stringify({ at: new Date().toISOString(), passed: true, measuredRealWave: true, signal, muteVerified: true, note: 'Actual AudioContext/buffers/analyser with nonzero samples and 12 distinct material textures; physical speaker listening not performed' }, null, 2));
  await page.getByRole('switch', { name: 'Звуки интерфейса', exact: true }).click();
  await page.goto('/#/playground/python'); const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus(); await page.keyboard.insertText('# no typing audio');
  expect(await page.evaluate(() => (window as any).audioProbe.starts)).toBe(0);
});
