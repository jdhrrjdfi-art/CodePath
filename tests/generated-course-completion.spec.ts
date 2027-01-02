import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { learningRequest, material, tenLessonCurriculum as curriculum } from './dynamic-fixtures.mjs';

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', serviceWorkers: 'block', video: 'off', trace: 'off' });
const programId = 'completion-fixture';
const end = curriculum.nodes.at(-1)!.id;
const overview = '#/studio/' + programId;
const practicePath = overview + '/' + end + '/practice';

const items = Array.from({ length: 10 }, (_, index) => ({
  id: 'question-' + (index + 1),
  kind: index === 9 ? 'multiple-choice' : 'single-choice',
  title: index === 9 ? 'Последний вопрос курса' : 'Понятие ' + (index + 1),
  prompt: 'Выбери верный вариант для примера ' + (index + 1) + '.',
  options: ['Вариант A', 'Вариант B', 'Вариант C'],
  answers: index === 9 ? [0, 1] : [0],
  explanation: 'Объяснение синтетической самопроверки.',
  starter: null,
}));
const conceptual = { ...material,
  sections: material.sections.map(section => ({ ...section, example: null })),
  practice: { kind: 'unavailable', reason: 'Концептуальная тема без запуска программ.' },
  activitySet: { version: 1, items },
};

function savedCompletion(page: Page) {
  return page.evaluate(async ({ programId, end }) => {
    const { loadProfile } = await import('/src/storage/database.ts');
    const course = (await loadProfile())?.dynamicLearning?.programs[programId];
    return {
      completed: course?.accepted?.curriculum.nodes.filter(node => course.progress[node.id]?.activities?.completedAt).map(node => node.id),
      finishedAt: course?.guide?.finishedAt,
      current: course?.guide?.currentNodeId,
      verdict: course?.guide?.decisions.at(-1)?.decision.kind,
      lastAnswer: course?.progress[end]?.activities?.entries['question-10']?.attempts.at(-1)?.passed,
    };
  }, { programId, end });
}

test('a finished guided course reopens its completion overview without another lesson or model job', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const requests: { intent: string; nodeId: string; guidance: { completedNodeIds: string[] } }[] = [];
  const jobIds = new Set<string>();
  const unexpected: string[] = [];
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    const method = request.method();
    if (url.origin !== origin) { unexpected.push(method + ' ' + url.pathname); return route.abort(); }
    if (url.pathname.startsWith('/api/accounts/') && method === 'GET') return route.fulfill({ json: { configured: false, user: null, csrf: null } });
    if (url.pathname === '/api/feedback/config' && method === 'GET') return route.fulfill({ json: { configured: false, enabled: false } });
    if (url.pathname === '/api/tutor/status' && method === 'GET') return route.fulfill({ json: { configured: true, available: true, state: 'configured', providerKind: 'local', session: 'synthetic-tutor' } });
    if (url.pathname.startsWith('/api/tutor/jobs/')) {
      const id = url.pathname.split('/').at(-1)!;
      if (method === 'POST') {
        const input = request.postDataJSON();
        requests.push(input);
        if (input.intent !== 'curriculum-next' || input.nodeId !== end || requests.length !== 1) return route.fulfill({ status: 400, json: { error: 'Unexpected fixture job' } });
        jobIds.add(id);
        return route.fulfill({ json: { id, state: 'generating' } });
      }
      if (method === 'GET' && jobIds.has(id)) return route.fulfill({ json: {
        id, state: 'generated', result: { source: 'external-model', providerKind: 'local',
          content: { kind: 'finish', nextNodeId: null, reinforcement: null, reason: 'Все уроки этой программы выполнены.' } },
      } });
    }
    if (url.pathname.startsWith('/api/') || method !== 'GET') { unexpected.push(method + ' ' + url.pathname); return route.abort(); }
    return route.continue();
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async ({ programId, end, curriculum, conceptual, learningRequest }) => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    const at = '2026-12-17T16:00:00.000Z';
    let profile = (await loadProfile())!;
    profile.aiSetup = { mode: 'local', modelId: 'qwen3-4b-q4km' };
    const dispatch = (action: Parameters<typeof applyDynamic>[1]) => { profile = applyDynamic(profile, action, at, crypto.randomUUID()); };
    dispatch({ kind: 'propose', program: { id: programId, createdAt: at, providerKind: 'local', request: learningRequest,
      proposal: curriculum, progress: {}, materials: {},
      guide: { version: 1, enabled: true, currentNodeId: curriculum.nodes[0].id, requested: [], decisions: [] } } });
    for (const [index, node] of curriculum.nodes.entries()) {
      const content = { ...conceptual, title: node.title };
      dispatch({ kind: 'material', programId, nodeId: node.id, material: { id: 'fixture-material-' + index, content, providerKind: 'local', createdAt: at } });
      const passing = node.id === end ? conceptual.activitySet.items.slice(0, -1) : conceptual.activitySet.items;
      for (const activity of passing) dispatch({ kind: 'activity-answer', programId, nodeId: node.id, activityId: activity.id, answers: activity.answers });
      if (node.id === end) dispatch({ kind: 'activity-select', programId, nodeId: node.id, activityId: 'question-10' });
      else dispatch({ kind: 'guided-decision', programId, nodeId: node.id, id: crypto.randomUUID(),
        decision: { kind: 'continue', nextNodeId: curriculum.nodes[index + 1].id, reinforcement: null, reason: 'Предыдущая тема завершена.' } });
    }
    await saveProfile(profile);
  }, { programId, end, curriculum, conceptual, learningRequest });

  await page.goto('/' + practicePath);
  await page.reload();
  const panel = page.getByRole('region', { name: 'Задания персональной темы', exact: true });
  await expect(panel.getByRole('heading', { name: 'Последний вопрос курса', exact: true })).toBeVisible();
  await expect(panel.getByText('Выполнено 9 из 10', { exact: true })).toBeVisible();
  expect(requests).toHaveLength(0);
  await panel.getByRole('checkbox', { name: 'Вариант A', exact: true }).check();
  await panel.getByRole('checkbox', { name: 'Вариант B', exact: true }).check();
  await panel.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(panel.getByText('Выполнено 10 из 10', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Все темы этой программы выполнены', exact: true })).toBeVisible();
  const saved = await savedCompletion(page);
  expect(saved).toMatchObject({ current: end, verdict: 'finish', lastAnswer: true, completed: curriculum.nodes.map(node => node.id) });
  expect(saved.finishedAt).toBeTruthy();
  expect(requests).toEqual([expect.objectContaining({ intent: 'curriculum-next', nodeId: end,
    guidance: expect.objectContaining({ completedNodeIds: saved.completed }),
    studyFacts: expect.objectContaining({ topics: expect.arrayContaining([expect.objectContaining({ nodeId: end,
      activityKinds: [{ kind: 'single-choice', attempts: 9, passed: 9, assistedAttempts: 0 },
        { kind: 'multiple-choice', attempts: 1, passed: 1, assistedAttempts: 0 }],
    })]) }),
  })]);

  await page.reload();
  await expect(page).toHaveURL(new RegExp(practicePath + '$'));
  await expect(page.getByRole('heading', { name: 'Все темы этой программы выполнены', exact: true })).toBeVisible();
  await expect(panel.getByText('Выполнено 10 из 10', { exact: true })).toBeVisible();
  await panel.getByRole('link', { name: 'Вернуться к программе', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(overview + '$'));
  const summary = page.getByRole('region', { name: 'Принятая динамическая программа', exact: true });
  await expect(summary.getByText('Программа пройдена', { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(summary.getByRole('link', { name: 'Продолжить обучение', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(summary.getByText('Программа пройдена', { exact: true })).toBeVisible();

  await page.goto('/#/learn');
  const course = page.locator('.path-personal-program').filter({ has: page.getByRole('heading', { name: 'Python', exact: true }) });
  await expect(course).toHaveAttribute('data-complete', 'true');
  await course.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(overview + '$'));
  await expect(summary.getByText('Программа пройдена', { exact: true })).toBeVisible();
  await page.goto('/#/learn');
  await course.getByText('Все уроки', { exact: true }).click();
  await course.getByRole('link', { name: /Закрепление 8/ }).click();
  await expect(page).toHaveURL(new RegExp(overview + '/' + end + '$'));
  await expect(page.getByRole('heading', { name: 'Все темы этой программы выполнены', exact: true })).toBeVisible();
  expect(await savedCompletion(page)).toEqual(saved);
  expect(requests).toHaveLength(1);
  expect(unexpected).toEqual([]);
});
