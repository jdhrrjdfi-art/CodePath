import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

for (const active of [false, true]) {
  test(`removing a saved key ${active ? 'disables its active personal connection' : 'preserves the active built-in connection and consent'}`, async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const id = 'fixture-ai-key-owner';
    let signedIn = false, removed = false;
    const actions: string[] = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const p = url.pathname;
      if (!p.startsWith('/api/')) return route.continue();
      if (p === '/api/accounts/config') return route.fulfill({ json: { configured: signedIn, emailConfigured: true } });
      if (p === '/api/accounts/me') return route.fulfill({ json: { user: { id, username: 'Fixture', admin: false }, csrf: 'fixture-session' } });
      if (p === '/api/accounts/ai/config') return route.fulfill({ json: { configured: !removed, provider: 'openai', model: 'fixture-model', active: active && !removed } });
      if (p === '/api/accounts/ai/select') {
        actions.push(route.request().postDataJSON().action);
        removed = true;
        return route.fulfill({ json: { ok: true } });
      }
      if (p === '/api/accounts/progress') return route.fulfill({ json: { progress: { version: 1, completed: {}, attempts: [], lessonLearning: {}, lessonPractice: {} }, state: null, stateRevision: 0 } });
      if (p === '/api/tutor/status') return route.fulfill({ json: { available: true, session: 'fixture-session', engine: active && !removed ? 'openai' : 'cloudflare', model: active && !removed ? 'fixture-model' : 'auto', budgetApplies: !active || removed } });
      return route.fulfill({ status: 404, json: {} });
    });
    await seedSyntheticProfile(page);
    await page.evaluate(async ({ id, active }) => {
      const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
      const profile = (await loadProfile())!;
      profile.settings.cloudSyncAccountId = id;
      profile.aiSetup = { mode: 'api', modelId: 'qwen3-4b-q4km', api: { provider: active ? 'openai' : 'cloudflare', model: active ? 'fixture-model' : 'auto', accountId: '', apiBase: '' } };
      await saveProfile(profile);
    }, { id, active });
    signedIn = true;
    await page.goto('/#/settings?section=ai');
    const ai = page.locator('#ai-settings');
    await ai.getByRole('radio', { name: /Через API/ }).click();
    const before = await readStoredProfile(page);
    const remove = ai.getByRole('button', { name: 'Удалить сохранённый ключ' });
    await remove.click();
    // The connect button replaces the busy status only when the mutation has settled.
    await expect(ai.getByRole('button', { name: 'Подключить', exact: true })).toBeVisible();
    await expect(remove).toHaveCount(0);
    expect(actions).toEqual(['remove']);
    const after = await readStoredProfile(page);
    if (active) {
      expect(after.aiSetup?.mode).toBe('none');
      expect(after.aiConsent?.enabled).toBe(false);
    } else {
      expect(after.aiSetup).toEqual(before.aiSetup);
      expect(after.aiConsent).toEqual(before.aiConsent);
      await page.reload();
      await expect(ai.getByRole('radio', { name: /На сервере/ })).toBeChecked();
      await expect(ai.getByText('Подключено', { exact: true })).toBeVisible();
      expect(actions).toEqual(['remove']);
    }
  });
}
