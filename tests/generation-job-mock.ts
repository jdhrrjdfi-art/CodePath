import type { Page } from '@playwright/test';

export async function mockGeneration(page: Page, answer: (input: Record<string, any>) => Promise<unknown> | unknown) {
  const jobs = new Map<string, { id: string; state: string; result?: unknown }>();
  await page.route(/\/api\/tutor\/jobs\/[a-f0-9-]+$/, async route => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!;
    if (route.request().method() === 'POST') {
      if (!jobs.has(id)) {
        const job = { id, state: 'generating' } as { id: string; state: string; result?: unknown }; jobs.set(id, job);
        void Promise.resolve(answer(route.request().postDataJSON())).then(result => { if (job.state !== 'cancelled') { job.result = result; job.state = 'generated'; } });
      }
    } else if (route.request().method() === 'DELETE') { jobs.set(id, { id, state: 'cancelled' }); }
    const job = jobs.get(id);
    await route.fulfill({ status: job ? 200 : 404, json: job ?? { error: 'Synthetic job missing' } });
  });
}
