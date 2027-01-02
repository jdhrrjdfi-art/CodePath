import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('custom accent only changes for a primary press that began on the picker', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedSyntheticProfile(page);
  await page.locator('.custom-theme-option').click();
  const wheel = page.getByRole('slider', { name: 'Выбор цвета' });
  const displayed = page.locator('.accent-wheel-current code');
  await wheel.scrollIntoViewIfNeeded();
  const box = (await wheel.boundingBox())!;
  const point = { x: box.width * .75, y: box.height * .5 };
  const initialColor = await displayed.innerText();
  const savedColor = () => readStoredProfile(page).then(p => p.settings.appearance?.customAccent);
  const initialSaved = await savedColor();
  await wheel.click({ button: 'right', position: point });
  await expect(displayed).toHaveText(initialColor, { timeout: 1500 });
  expect(await savedColor()).toBe(initialSaved);
  // A button released on the wheel is not a pick if the gesture began outside.
  await page.mouse.move(box.x - 6, box.y + point.y);
  await page.mouse.down();
  await page.mouse.move(box.x + point.x, box.y + point.y);
  await page.mouse.up();
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await expect(displayed).toHaveText(initialColor, { timeout: 1500 });
  await wheel.click({ position: point });
  await expect(displayed).not.toHaveText(initialColor);
  const chosen = (await displayed.innerText()).toLowerCase();
  await expect.poll(savedColor).toBe(chosen);
  await page.reload();
  await page.locator('.custom-theme-option').click();
  await expect(displayed).toHaveText(chosen.toUpperCase());
});
