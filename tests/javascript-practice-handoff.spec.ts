import { expect, test, type Page } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { createTutorServer } from '../server/app.mjs';
import { listenForHttpTests } from '../server/test-http.mjs';
import { executionLanguages } from '../src/content/execution-contract.mjs';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', serviceWorkers: 'block', video: 'off', trace: 'off' });

const programId = 'javascript-fixture';
const first = 'number-expressions';
const second = 'number-compare';
const lessonTitle = 'Числа и выражения';
const plan = { title: 'JavaScript с числами', summary: 'Учебный маршрут JavaScript для синтетической проверки.',
  modules: [{ id: 'start', title: 'Числа', parentId: null }],
  nodes: [
    { id: first, moduleId: 'start', title: lessonTitle, outcome: 'Вычислить выражение с числом и вывести результат.', prerequisites: [] },
    { id: second, moduleId: 'start', title: 'Сравнение чисел', outcome: 'Сравнить два значения и вывести результат сравнения.', prerequisites: [first] },
  ]
};
const learningRequest = { subject: { kind: 'language', key: 'javascript', title: 'JavaScript' }, goal: 'Уметь считать на JavaScript.', level: 'beginner', style: 'examples', locale: 'ru' };
const at = '2026-12-17T17:00:00.000Z';
const readNumber = 'const value = Number(require("node:fs").readFileSync(0, "utf8"));\n';
const wrongRepair = readNumber + 'console.log(value + 2);';
const correctRepair = readNumber + 'console.log(value * 2);';
const negativeRepair = readNumber + 'console.log(value * 3);';
const correctWrite = readNumber + 'console.log(value - 5);';
const negativeWrite = readNumber + 'console.log(value - 4);';
const exampleA = 'console.log(2 + 3 * 4);';
const exampleB = 'const total = 8;\nconsole.log(total);';
const brokenChoice = 'const value = ;';
const goodChoice1 = 'const value = 2;\nconsole.log(value);';
const goodChoice2 = 'console.log(6);';
const allowed = new Set([exampleA, exampleB, brokenChoice, goodChoice1, goodChoice2, wrongRepair, correctRepair, negativeRepair, correctWrite, negativeWrite]);
const activity = (id: string, kind: string, title: string, prompt: string, options: string[], answers: number[], explanation: string, starter: string | null = null) =>
  ({ id, kind, title, prompt, options, answers, explanation, starter });

const material = { lesson: { title: lessonTitle,
  sections: [
    { id: 'order', title: 'Порядок операций', body: 'Умножение выполняется раньше сложения. Скобки позволяют вычислить выражение в другом порядке.',
      example: exampleA, explanation: 'Здесь сначала получается двенадцать, затем к нему прибавляется два.' },
    { id: 'binding', title: 'Именованное значение', body: 'Ключевое слово const связывает имя с заданным значением. Имя можно использовать повторно.',
      example: exampleB, explanation: 'Операция вывода получает значение, связанное с именем total.' },
  ],
  sources: [],
  practice: { kind: 'model-review-v1', language: 'JavaScript', activitySet: { version: 1, items: [
    activity('order-check', 'single-choice', 'Число в консоли', 'Какое число покажет выражение 2 + 3 * 4?', ['14', '20', '24'], [0], 'Сначала умножаем три на четыре.'),
    activity('expression-check', 'multiple-choice', 'Два верных вычисления', 'Какие записи можно использовать для вычисления восьми?', ['2 * 4', '11 - 3', '5 + 4', '3 * 3'], [0, 1], 'Проверь результат каждой операции отдельно.'),
    activity('syntax-check', 'find-error', 'Откуда берётся синтаксическая ошибка', 'Какой из этих трёх фрагментов не запустится?', [goodChoice1, brokenChoice, goodChoice2], [1], 'После присваивания нет значения.'),
    activity('repair-result', 'repair-code', 'Исправь операцию', 'Прочитай целое число. Исправь программу так, чтобы она вывела удвоенное значение.', [], [], 'Сложение с двумя не всегда даёт удвоение, нужна другая операция.', wrongRepair),
    activity('write-result', 'write-code', 'Вычти пять', 'Прочитай целое число из ввода и выведи результат вычитания пяти.', [], [], 'Перед выводом уменьши считанное число на пять.'),
  ] }, verification: { language: 'javascript', checks: [
    { activityId: 'repair-result', reference: correctRepair, incorrect: negativeRepair, tests: [{ stdin: '4\n', stdout: '8\n' }, { stdin: '7\n', stdout: '14\n' }] },
    { activityId: 'write-result', reference: correctWrite, incorrect: negativeWrite, tests: [{ stdin: '10\n', stdout: '5\n' }, { stdin: '2\n', stdout: '-3\n' }] },
  ] } },
} };

type TestInput = { language: string; entry: string; files: Record<string, string>; stdin: string };
type Result = { status: 'success' | 'error'; stdout: string; stderr: string; exitCode: number };
function runFixture(input: TestInput): Result {
  const code = input.files[input.entry].replace(/\r\n/g, '\n').trimEnd();
  // This is not a sandbox for learner input. Accept exact test-owned strings
  // only; do not execute any arbitrary source received from the browser.
  if (!allowed.has(code) || input.language !== 'javascript' || input.entry !== 'main.js' || Object.keys(input.files).length !== 1) throw new Error('Non-fixture input');
  const stdout: string[] = [];
  try {
    runInNewContext(code, {
      console: { log: (...parts: unknown[]) => stdout.push(parts.join(' ')) },
      require(name: string) {
        if (name !== 'node:fs') throw new Error('Only synthetic stdin is supported');
        return { readFileSync: (fd: number) => { if (fd !== 0) throw new Error('No fixture filesystem access'); return input.stdin; } };
      },
    }, { timeout: 100 });
    return { status: 'success', stdout: stdout.length ? stdout.join('\n') + '\n' : '', stderr: '', exitCode: 0 };
  } catch (error) {
    return { status: 'error', stdout: '', stderr: (error as Error).name + ': ' + (error as Error).message, exitCode: 1 };
  }
}

const readProgress = (page: Page) => page.evaluate(async ({ programId, first }) => {
  const { loadProfile } = await import('/src/storage/database.ts');
  const state = (await loadProfile())?.dynamicLearning;
  const program = state?.programs[programId];
  const id = program?.materials[first];
  return { material: id ? state?.materials[id] : undefined, activity: program?.progress[first]?.activities };
}, { programId, first });

test('generated JavaScript uses independently checked fixtures, saves verdicts, and resumes the next lesson', async ({ page, context, baseURL }) => {
  test.setTimeout(70_000);
  const origin = new URL(baseURL!).origin;
  const jobs = new Map<string, { owner: string; receipt: string; result: Result }>();
  const executed: { owner: string; input: TestInput; result: Result }[] = [];
  let modelAdmissions = 0;
  const execution = {
    async catalog() { return executionLanguages.map(language => ({ ...language, available: language.id === 'javascript' })); },
    async create(owner: string, input: TestInput) {
      const id = randomUUID(), receipt = randomBytes(36).toString('hex'), result = runFixture(input);
      jobs.set(id, { owner, receipt, result });
      executed.push({ owner, input, result });
      return { id, receipt };
    },
    async read(owner: string, id: string, receipt: string) {
      const job = jobs.get(id);
      if (!job || job.owner !== owner || job.receipt !== receipt) throw new Error('Fixture receipt mismatch');
      return { state: 'completed', result: job.result };
    },
    async cancel() { return { state: 'canceled' }; },
  };
  const server = createTutorServer({ origin, execution, provider: { kind: 'local', respond: async (request: any) => {
    if (request.errorExplanation) return { title: 'После присваивания нужно значение', explanation: 'В объявлении отсутствует выражение после знака равенства.' };
    if (request.intent !== 'curriculum-material' || request.node?.id !== first) throw new Error('Unexpected fixture request');
    return material;
  } } });
  const activeRequests = new Set<Promise<void>>();
  let closing = false;
  await listenForHttpTests(server);
  try {
    const address = server.address();
    if (!address || typeof address === 'string' || address.address !== '127.0.0.1') throw new Error('Expected a loopback HTTP fixture');
    const backend = 'http://127.0.0.1:' + address.port;
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (closing || url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/accounts/')) return route.fulfill({ json: url.pathname.endsWith('/config') ? { configured: false } : { user: null, csrf: null } });
      if (!/^\/api\/tutor(?:\/|$)/.test(url.pathname)) return route.continue();
      if (url.pathname.startsWith('/api/tutor/jobs/') && request.method() === 'POST') modelAdmissions++;
      const headers = request.headers();
      if (request.method() !== 'GET') headers.origin = origin;
      const active = route.fetch({ url: backend + url.pathname + url.search, headers, maxRedirects: 0 })
        .then(response => route.fulfill({ response }));
      activeRequests.add(active);
      try { await active; } finally { activeRequests.delete(active); }
    });
    await seedSyntheticProfile(page);
    await page.evaluate(async ({ programId, plan, learningRequest, at }) => {
      const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
      const { applyDynamic } = await import('/src/learning/dynamic.ts');
      let profile = (await loadProfile())!;
      profile = applyDynamic(profile, { kind: 'propose', program: { id: programId, createdAt: at, providerKind: 'local', request: learningRequest, proposal: plan, materials: {}, progress: {} } }, at, 'propose');
      profile = applyDynamic(profile, { kind: 'accept', programId, curriculum: plan }, at, 'accept');
      await saveProfile(profile);
    }, { programId, plan, learningRequest, at });
    const route = '/#/studio/' + programId + '/' + first;
    await page.goto(route); await page.reload();
    const next = page.getByRole('link', { name: 'Перейти к заданиям', exact: true });
    await page.getByRole('button', { name: 'Подготовить занятие', exact: true }).click();
    await expect.poll(async () => (await readProgress(page)).material?.validation, { timeout: 20_000 }).toMatchObject({ referencePassed: true, negativeRejected: true });
    expect(executed.some(run => run.owner.startsWith('generation:') && run.input.files['main.js'] === correctRepair && run.result.stdout === '8\n')).toBe(true);
    expect(executed.some(run => run.owner.startsWith('generation:') && run.input.files['main.js'] === negativeRepair && run.result.stdout === '12\n')).toBe(true);
    const theory = page.getByRole('article', { name: 'Теория персональной темы' });
    await theory.getByRole('button', { name: 'Продолжить', exact: true }).click();
    await next.click();
    const practice = page.getByRole('region', { name: 'Задания персональной темы' });
    const savedMaterial = (await readProgress(page)).material!.content;
    const compare = { 'single-choice': 0, 'multiple-choice': 1, 'find-error': 2, 'repair-code': 3, 'write-code': 4, 'remove-line': 3 };
    const items = [...savedMaterial.activitySet!.items].sort((x, y) => compare[x.kind] - compare[y.kind]);
    for (const item of items.slice(0, 3)) {
      const options = practice.getByRole(item.kind === 'multiple-choice' ? 'checkbox' : 'radio');
      for (const answer of item.answers) await options.nth(answer).check();
      await practice.getByRole('button', { name: 'Проверить', exact: true }).click();
      await practice.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    }
    const check = practice.getByRole('button', { name: /^Проверить(?: запуском)?$/ });
    await check.click(); // The authored broken starter is not in the draft yet.
    await expect.poll(async () => (await readProgress(page)).activity?.entries['repair-result']?.attempts.at(-1)?.passed).toBe(false);
    const editor = practice.getByRole('textbox', { name: /Редактор javascript/i });
    const submit = async (code: string, activityId: string) => {
      await editor.focus(); await editor.press('ControlOrMeta+A');
      await editor.evaluate((element, value) => {
        const data = new DataTransfer(); data.setData('text/plain', value);
        element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      }, code);
      await expect.poll(async () => (await page.evaluate(async ({programId, first, activityId}) => {
        const db = await import('/src/storage/database.ts');
        const p = (await db.loadProfile())!;
        const materialId = p.dynamicLearning!.programs[programId].materials[first];
        return (await db.loadSourceDraft('dynamic', 'review:' + programId + ':' + first + ':' + materialId + ':' + activityId))?.source;
      }, { programId, first, activityId }))?.replace(/\r\n/g, '\n')).toBe(code);
      await check.click();
      await expect.poll(async () => (await readProgress(page)).activity?.entries[activityId]?.attempts.at(-1)).toMatchObject({
        code, passed: true, check: { assessment: 'execution', activityId, passed: true },
      });
    };
    await submit(correctRepair, 'repair-result');
    await practice.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await submit(correctWrite, 'write-result');
    await expect.poll(async () => (await readProgress(page)).activity?.completedAt).toBeTruthy();
    await page.reload();
    await expect(practice.getByText('Выполнено 5 из 5', { exact: true })).toBeVisible();
    const progress = (await readProgress(page)).activity!;
    expect(progress.currentId).toBe('write-result');
    expect(progress.entries['repair-result'].attempts.map(attempt => attempt.passed)).toEqual([false, true]);
    expect(progress.entries['write-result'].attempts.at(-1)?.check?.assessment).toBe('execution');
    expect(executed.filter(run => run.owner === 'guest' && run.input.files['main.js'] === correctWrite)).toHaveLength(2);
    await practice.getByRole('link', { name: 'Вернуться к программе', exact: true }).click();
    await page.getByRole('link', { name: 'Продолжить обучение', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('/' + second + '$'));
    await expect(page.getByRole('heading', { name: 'Сравнение чисел', exact: true })).toBeVisible();
    expect(modelAdmissions).toBe(1);
  } finally {
    // Opening the next lesson can enqueue a status request after its heading renders.
    // Stop admitting fixture traffic, and finish already intercepted requests before closing.
    closing = true;
    await Promise.allSettled(activeRequests);
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});