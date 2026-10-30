import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('accent selection keeps every option in place', async ({ page }) => {
  await seedSyntheticProfile(page);
  const options = page.locator('.accent-option');

  for (const width of [972, 1014, 390]) {
    await page.setViewportSize({ width, height: 700 });
    for (const theme of ['Тёмная', 'Светлая']) {
      await page.getByRole('button', { name: theme, exact: true }).click();
      const initial = await options.evaluateAll(buttons => buttons.map(button => {
        const option = button as HTMLElement;
        return { x: option.offsetLeft, y: option.offsetTop, width: option.offsetWidth, height: option.offsetHeight };
      }));

      for (let index = 0; index < await options.count(); index++) {
        await options.nth(index).click();
        await expect(options.nth(index)).toHaveAttribute('aria-pressed', 'true');
        const current = await options.evaluateAll(buttons => buttons.map(button => {
          const option = button as HTMLElement;
          return { x: option.offsetLeft, y: option.offsetTop, width: option.offsetWidth, height: option.offsetHeight };
        }));
        expect(current).toEqual(initial);
      }
    }
  }
});
