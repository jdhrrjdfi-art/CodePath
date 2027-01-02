import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('press sample follows real drag, keyboard release and an independent off switch', async ({ page }) => {
  await seedSyntheticProfile(page);
  const sample = page.locator('.press-sample');
  const toggle = page.getByRole('switch', { name: 'Упругое нажатие' });
  await expect(toggle).toHaveAccessibleDescription(/пружинят обратно/);
  await sample.hover();
  const box = (await sample.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.down();
  await page.mouse.move(x + 65, y);
  const displacement = () => sample.evaluate(el => parseFloat(getComputedStyle(el).translate) || 0);
  await expect.poll(displacement).toBeGreaterThan(3);
  await page.mouse.move(x - 65, y);
  await expect.poll(displacement).toBeLessThan(-3);
  await page.mouse.up();
  await expect.poll(displacement).toBe(0);
  await sample.focus();
  await page.keyboard.down('Space');
  await expect.poll(() => sample.evaluate(e => parseFloat(getComputedStyle(e).scale))).toBeGreaterThan(1);
  await page.keyboard.up('Space');
  await expect(sample).toHaveCSS('scale', 'none');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await sample.hover();
  await page.mouse.down();
  await page.mouse.move(x + 65, y);
  await expect(sample).not.toHaveAttribute('data-glass-held');
  await expect(sample).toHaveCSS('scale', 'none');
  await page.mouse.up();
  const speed = page.locator('.glass-speed');
  await speed.getByRole('button', { name: 'Медленно' }).click();
  const travel = await speed.locator('.segment-indicator').evaluate(el => {
    const slide = el.getAnimations().find(a => (a as CSSTransition).transitionProperty === 'transform')!;
    slide.pause();
    const x = (progress: number) => {
      slide.currentTime = Number(slide.effect!.getTiming().duration) * progress;
      return el.getBoundingClientRect().left;
    };
    const positions = [x(0), x(.3), x(1)];
    slide.finish();
    return positions;
  });
  expect(travel[0]).toBeGreaterThan(travel[1]);
  expect(travel[1]).toBeGreaterThan(travel[2]);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('html')).toHaveAttribute('data-motion-speed', 'slow');
});

test('reopening a menu reverses its current pose and reduced motion settles the next exit', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/python');
  await page.locator('.editor-settings-access').first().click();
  const field = page.getByRole('combobox', { name: 'Размер шрифта редактора' });
  const menu = page.locator('.select-menu');
  await field.click();
  const sample = (fraction: number) => menu.evaluate((el, ratio) => {
    const anim = el.getAnimations().find(a => ['sheet-arrive', 'codepath-surface-exit'].includes((a as CSSAnimation).animationName))!;
    anim.pause();
    anim.currentTime = Number(anim.effect!.getTiming().duration) * ratio;
    return Number(getComputedStyle(el).opacity);
  }, fraction);
  const entry = await sample(.24);
  expect(entry).toBeGreaterThan(0);
  expect(entry).toBeLessThan(1);
  await field.press('Escape');
  expect(await sample(0)).toBeCloseTo(entry, 2);
  const leaving = await sample(.5);
  expect(leaving).toBeLessThan(entry);
  await field.press('Enter');
  expect(await sample(0)).toBeCloseTo(leaving, 2);
  await sample(.6);
  await field.press('Escape');
  await expect(menu).toHaveAttribute('inert', '');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(menu).toHaveCount(0);
  await expect(field).toBeFocused();
});

test('replacement recommendations keep the old row inert only while it fades', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const cards = page.locator('.home-advice-card');
  await expect(cards).toHaveCount(3);
  const row = cards.filter({ has: page.locator('.home-advice-link') }).first();
  const old = await row.locator('h3').innerText();
  await row.locator('.advice-dismiss').click();
  const departing = cards.filter({ hasText: old });
  const fade = await departing.evaluate(el => {
    const animation = el.getAnimations().find(a => a.id === 'codepath-list-exit')!;
    animation.pause();
    animation.currentTime = Number(animation.effect!.getTiming().duration) * .5;
    return { inert: el.hasAttribute('inert'), opacity: Number(getComputedStyle(el).opacity) };
  });
  expect(fade.inert).toBe(true);
  expect(fade.opacity).toBeGreaterThan(0);
  expect(fade.opacity).toBeLessThan(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(departing).toHaveCount(0);
  await expect(cards).toHaveCount(3);
});

test('chart changes preserve columns, interpolate actual values and settle on the latest period', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    const at = (days: number) => new Date(Date.now() - days * 86400000);
    const day = (days: number) => {
      const d = at(days);
      return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
    };
    profile.completed = {};
    profile.attempts = [18, 4, 2, 2, 2, 2].map(days => ({
      lessonId: 'python-first-program', at: at(days).toISOString(), passed: days === 4, failedTests: [],
    }));
    profile.activeLearningSeconds = { [day(4)]: 240, [day(2)]: 60 };
    await saveProfile(profile);
  });
  await page.goto('/#/progress');
  await page.reload();
  const bar = page.locator('.statistics-bar').first();
  await expect(bar).toHaveCSS('scale', '1 0.25');
  const node = await bar.elementHandle();
  await page.getByRole('button', { name: 'Минуты', exact: true }).click();
  const intermediate = await bar.evaluate(el => {
    const anim = el.getAnimations().find(a => (a as CSSTransition).transitionProperty === 'scale')!;
    anim.pause();
    anim.currentTime = Number(anim.effect!.getTiming().duration) * .25;
    const scale = getComputedStyle(el).scale;
    anim.play();
    return Number(scale.split(' ')[1]);
  });
  expect(intermediate).toBeGreaterThan(.25);
  expect(intermediate).toBeLessThan(1);
  await expect(bar).toHaveCSS('scale', '1');
  expect(await node!.evaluate(el => el.isConnected)).toBe(true);
  const line = page.locator('.statistics-line polyline');
  const start = await line.getAttribute('points');
  await page.getByRole('button', { name: 'Месяц', exact: true }).click();
  await expect.poll(() => line.getAttribute('points')).not.toBe(start);
  await page.getByRole('button', { name: 'Неделя', exact: true }).click();
  await expect(line).toHaveAttribute('points', start!);
  await expect(page.locator('.statistics-line path[transform]')).toHaveCount(0);
});
