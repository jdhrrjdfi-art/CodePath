import { expect, type Page } from '@playwright/test';

// Recover a real persisted v1 job to exercise compatibility without routing a
// historical formula fixture through new v2 lesson creation.
export async function resumeLegacyMaterial(page:Page,programId:string){
 await expect.poll(async()=>page.evaluate(async()=>Boolean((await(await fetch('/api/tutor/status')).json()).busy))).toBe(false);
 await page.evaluate(async programId=>{
  const {loadProfile}=await import('/src/storage/database.ts');
  const {readGenerationRegistry,writeGenerationRegistry,generationRequest}=await import('/src/ai/generation-jobs.ts');
  const program=(await loadProfile())!.dynamicLearning!.programs[programId];
  const value=await readGenerationRegistry(),{session}=await(await fetch('/api/tutor/status')).json(),id=crypto.randomUUID();
  const job={id,serverId:id,session,input:{intent:'curriculum-material' as const,request:program.request,curriculum:program.accepted!.curriculum,nodeId:'rectangle-area',revisionNote:'',lessonFormat:'activities-v1' as const},target:{kind:'material' as const,programId,nodeId:'rectangle-area'},phase:'generating' as const,createdAt:Date.now()};
  await generationRequest('POST',job,value.owner);
  await writeGenerationRegistry({...value,jobs:[...value.jobs,job]});
 },programId);
 await page.goto('/#/studio/'+programId+'/rectangle-area');await page.reload();
}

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
