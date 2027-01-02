import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { curriculum, learningRequest } from './dynamic-fixtures.mjs';

test.use({ trace:'off', serviceWorkers:'block', reducedMotion:'reduce' });

test('retrying a lesson from a large generation history posts only once and resumes the new handle on reload', async ({ page, context, baseURL }) => {
  const posts: string[] = [], polls: string[] = [];
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/tutor/status') return route.fulfill({ json: { configured:true, available:true, providerKind:'local', session:'isolated-session' } });
    if (url.pathname.startsWith('/api/tutor/jobs/')) {
      const id = url.pathname.split('/').at(-1)!;
      if (request.method() === 'POST') posts.push(id);
      else if (request.method() === 'GET') polls.push(id);
      else return route.abort();
      return route.fulfill({ json: { id, state:'generating' } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { configured:false, user:null, csrf:null } });
    return route.continue();
  });
  await seedSyntheticProfile(page);
  const { href, oldest, failed } = await page.evaluate(async ({ curriculum, learningRequest }) => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const { writeGenerationRegistry } = await import('/src/ai/generation-jobs.ts');
    const profile = (await loadProfile())!, programId = crypto.randomUUID(), at = new Date().toISOString();
    const nodeId = curriculum.nodes[0].id;
    profile.aiSetup = { mode:'local', modelId:'qwen3-4b-q4km' };
    profile.dynamicLearning = { version:1, materials:{}, programs:{ [programId]: {
      id:programId, createdAt:at, providerKind:'local', request:learningRequest, proposal:curriculum,
      accepted:{at,curriculum}, materials:{}, progress:{}, guide:{version:1,enabled:true,currentNodeId:nodeId,requested:['material:'+nodeId],decisions:[]} } } };
    await saveProfile(profile);
    const recentMaterials = Array.from({length:2}, (_, i) => ({
      title:'Earlier topic '+i, examples:Array(3).fill('x'.repeat(495)), explanations:Array(2).fill('y'.repeat(495)),
      prompts:Array.from({length:15}, (_, n) => String(n).padEnd(595,'z')),
    }));
    const jobs = Array.from({length:7}, (_, i) => {
      const id=crypto.randomUUID();
      return { id, serverId:id, session:'isolated-session', createdAt:i+1, phase:i===6?'failed' as const:'done' as const,
        ...(i===6?{error:'Synthetic failed previous try'}:{}),
        target:{kind:'material' as const, programId, nodeId},
        input:{intent:'curriculum-material' as const, request:learningRequest, curriculum, nodeId, revisionNote:'', recentMaterials} };
    });
    await writeGenerationRegistry({version:1, owner:crypto.randomUUID(), jobs});
    return {href:'/#/studio/'+programId+'/'+nodeId, oldest:jobs[0].id, failed:jobs[6].id};
  }, { curriculum, learningRequest });
  await page.goto(href);
  await page.getByRole('region',{name:'Состояние генерации',exact:true}).getByRole('button',{name:'Повторить',exact:true}).click();
  await expect.poll(() => posts.length, {timeout:8000}).toBe(1);
  const id = posts[0];
  expect(id).not.toBe(failed);
  const previousPolls = polls.length;
  await page.reload();
  await expect.poll(() => polls.slice(previousPolls).includes(id)).toBe(true);
  const restored = await page.evaluate(async () => (await (await import('/src/ai/generation-jobs.ts')).readGenerationRegistry()).jobs);
  expect(restored.map(job => job.id)).not.toContain(oldest);
  expect(restored.map(job => job.id)).toContain(failed);
  expect(restored.at(-1)).toMatchObject({id,serverId:id,phase:'generating'});
  expect(posts).toEqual([id]);
});
