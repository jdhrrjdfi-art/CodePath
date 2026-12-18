import { expect, test } from '@playwright/test';
import type { Profile } from '../src/domain/types';
import { readRecords, seedSyntheticProfile } from './controls-helpers';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test('focus after switching accounts starts the new profile even with the old profile read pending', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const progress = { version: 1, completed: {}, attempts: [], lessonLearning: {}, lessonPractice: {} };
  let active: string | null = null;
  const reads: string[] = [], uploads: string[] = [];
  let releaseFirst!: () => void;
  const firstReply = new Promise<void>(resolve => { releaseFirst = resolve; });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/accounts/config') return route.fulfill({ json: { configured: true, emailConfigured: true } });
    if (url.pathname === '/api/accounts/me') {
      const user = active ? { id: active, username: active, admin: false, provider: 'email' } : null;
      return route.fulfill({ json: { user, csrf: user ? 'synthetic' : null } });
    }
    if (url.pathname === '/api/accounts/progress') {
      const account = req.headers()['x-codepath-account-id'], body = req.postDataJSON();
      if (body.action === 'read') {
        reads.push(account);
        if (account === 'First') await firstReply;
      } else if (body.action === 'merge') uploads.push(account);
      return route.fulfill({ json: { progress, stateRevision: 0, state: null } }).catch(() => {});
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
    return route.continue();
  });
  try {
    await seedSyntheticProfile(page);
    active = 'First';
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => reads).toContain('First');
    // The server session changed in another tab while the first profile was still loading.
    active = 'Second';
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => reads, { timeout: 5000 }).toContain('Second');
    releaseFirst();
    await expect.poll(async () => ((await readRecords(page)).profile.local as Profile)?.settings.cloudSyncAccountId).toBe('Second');
    await expect.poll(() => uploads).toContain('Second');
    expect(uploads).not.toContain('First');
  } finally { releaseFirst(); }
});
