import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('the first line grows into the CP mark and respects reduced motion', async ({ page }, info) => {
  await seedSyntheticProfile(page);
  await page.goto('/?preview=startup#/settings');
  const intro = page.getByRole('dialog', { name: 'Добро пожаловать в CodePath' });
  const canvas = intro.locator('canvas');
  await expect(intro).toBeVisible();
  await expect(intro.getByRole('button')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-stage', 'line');
  const pixels = () => canvas.evaluate((node: HTMLCanvasElement) => {
    const { width, height } = node;
    const data = node.getContext('2d')!.getImageData(0,0,width,height).data;
    let total = 0, outside = 0, cap = 0, stray = 0;
    for (let y=0; y<height; y+=3) for (let x=0; x<width; x+=3) {
      const i = (y*width+x)*4;
      const inCap = y > height*.22 && y < height*.36 && x > width*.31 && x < width*.53;
      if (inCap && data[i] > 170 && data[i+1] < 130) cap++;
      if (data[i+1] < 65) continue;
      total++;
      if (Math.abs(y-height/2)>height*.2) { outside++; if (!inCap) stray++; }
    }
    return {total, outside, cap, stray};
  });
  await expect.poll(async () => (await pixels()).total).toBeGreaterThan(12);
  expect((await pixels()).outside).toBe(0);
  await expect.poll(async () => (await pixels()).outside).toBeGreaterThan(140);
  await expect(canvas).toHaveAttribute('data-stage', 'mask');
  await page.screenshot({path:info.outputPath('code-mask.png')});
  await expect(page.locator('.startup-motto')).toHaveText('Всё начинается с одной строки');
  await page.waitForFunction(() => {
    const motto = document.querySelector('.startup-motto');
    return motto && Number(getComputedStyle(motto).opacity) > .95;
  });
  const mark = await pixels();
  expect(mark.stray).toBe(0);
  expect(mark.cap).toBeGreaterThan(12);
  await expect(page.locator('.entry-snow')).toBeVisible();
  expect(mark.total).toBeGreaterThan(500);
  await expect(intro).toHaveCount(0);
  await expect(page.locator('.entry-snow')).toBeHidden();
  await expect(page.locator('.settings-page')).toBeVisible();
  await expect(page.locator('.settings-page').locator('xpath=ancestor::*[@inert]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.settings-page')).toBeVisible();
  await expect(intro).toHaveCount(0);
});
