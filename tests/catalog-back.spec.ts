import { expect, test } from '@playwright/test';

test('mobile keyboard navigation returns from course details to the originating catalogue', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/learn?catalog=1');
  const catalog = page.getByRole('heading', { name: 'Каталог курсов', exact: true });
  await expect(catalog).toBeVisible();
  const workshop = page.locator('.path-course-card').filter({
    has: page.getByRole('heading', { name: 'Веб-практикум', exact: true }),
  });

  const allLessons = workshop.getByRole('link', { name: 'Все уроки', exact: true });
  await allLessons.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.course-details h1')).toHaveText('Веб-практикум');

  const back = page.locator('.course-details .course-back');
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(catalog).toBeVisible();
  await expect(page).toHaveURL(/#\/learn\?catalog=1$/);

  // Back history still revisits the same deep link, and a direct deep link has its default return.
  await page.goBack();
  await expect(page.locator('.course-details h1')).toHaveText('Веб-практикум');
  await page.goto('/#/learn/courses/web-workshop');
  await expect(back).toHaveAttribute('href', '#/learn');
});
