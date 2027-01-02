import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
import type { VariantSpec } from '../src/domain/variants';

const variantId = 'backup-utf8-variant';
const digest = (codes: unknown[]) => createHash('sha256').update(JSON.stringify(codes)).digest('hex');

test('a guest can restore the actual downloaded profile with a long Cyrillic exercise history', async ({page, browser, baseURL}) => {
  test.setTimeout(60000);
  const origin = new URL(baseURL!).origin;
  const guest = async (target: typeof page) => {
    await target.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/accounts/')) return route.fulfill({json:{configured:false}});
      return route.continue();
    });
  };
  await guest(page);
  await seedSyntheticProfile(page);
  const codes = await page.evaluate(async variantId => {
    const {loadProfile,saveProfile} = await import('/src/storage/database.ts');
    const {getPythonLesson} = await import('/src/content/catalog.ts');
    const {preparedSpecs} = await import('/src/content/exercise-templates.mjs');
    const {createVariant,checkVariant} = await import('/src/learning/variants.ts');
    const {assessExercise} = await import('/src/learning/exercise-feedback.ts');
    let profile = (await loadProfile())!;
    const lesson = getPythonLesson('python-first-program')!;
    const spec = preparedSpecs('python.print')[0] as VariantSpec;
    profile = createVariant(profile, lesson, lesson.exercises[0].id, spec, 'prepared', 'alternate', variantId, '2026-10-19T00:00:00Z');
    const item = profile.exerciseVariants!.items[variantId];
    for (let i=0; i<100; i++) {
      const code = '# ' + 'я'.repeat(11000) + ' ' + i + '\n' + item.exercise.example;
      const context = {lessonId:lesson.id, exerciseId:item.exercise.id, practiceVersion:lesson.practiceVersion, code,
        goal:item.exercise.prompt, expected:{kind:item.exercise.rule.kind,printCalls:1},
        execution:{status:'success' as const,stdout:spec.parameters.text+'\n',stderr:'',durationMs:1},printCalls:1,help:item.help};
      profile = checkVariant(profile, item.id, lesson, assessExercise(item.exercise,context), new Date(Date.UTC(2026,9,19,0,1,i)).toISOString());
    }
    await saveProfile(profile);
    return profile.exerciseVariants!.items[variantId].attempts.map((a:{code:string}) => a.code);
  },variantId);
  expect(codes).toHaveLength(100);
  const fingerprint = digest(codes);
  await page.reload();
  const downloadWaiter = page.waitForEvent('download');
  await page.getByRole('button',{name:'Скачать историю и настройки',exact:true}).click();
  const downloaded = await downloadWaiter;
  const bytes = await readFile((await downloaded.path())!);
  expect(bytes.byteLength).toBeGreaterThan(2_000_000);
  expect(bytes.toString('utf8').length).toBeLessThan(2_000_000);

  // A pre-change download used the same envelope, printed with two-space indentation.
  const legacy = Buffer.from(JSON.stringify(JSON.parse(bytes.toString('utf8')), null, 2), 'utf8');
  for (const [format, buffer] of [['downloaded', bytes], ['legacy-pretty', legacy]] as const) {
    await test.step(format + ' backup (' + buffer.byteLength + ' bytes)', async () => {
      expect(buffer.byteLength).toBeGreaterThan(2_000_000);
      const otherDevice = await browser.newContext({baseURL});
      try {
        const target = await otherDevice.newPage();
        await guest(target);
        await seedSyntheticProfile(target);
        expect((await readStoredProfile(target)).exerciseVariants?.items[variantId]).toBeUndefined();
        const chooserEvent = target.waitForEvent('filechooser');
        await target.getByRole('button',{name:'Импортировать',exact:true}).click();
        const chooser = await chooserEvent;
        // A successful import atomically replaces the profile, then reloads the shell.
        // Arm the load listener before submitting the file instead of reading IndexedDB
        // in the outgoing document, whose execution context is being destroyed.
        await Promise.all([
          target.waitForEvent('load', { timeout: 15000 }),
          chooser.setFiles({name:downloaded.suggestedFilename(),mimeType:'application/json',buffer}),
        ]);
        await expect(target.getByRole('button', {name:'Импортировать',exact:true})).toBeVisible();
        const imported = (await readStoredProfile(target)).exerciseVariants!.items[variantId].attempts;
        expect(digest(imported.map(a => a.code))).toBe(fingerprint);
        await target.reload();
        const restored = (await readStoredProfile(target)).exerciseVariants!.items[variantId].attempts;
        expect(restored).toHaveLength(100);
        expect(digest(restored.map(a => a.code))).toBe(fingerprint);
      } finally { await otherDevice.close(); }
    });
  }
});
