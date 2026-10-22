const kinds = ['single-choice', 'multiple-choice', 'find-error', 'write-code', 'repair-code', 'remove-line'];
export const codeActivity = activity => ['write-code', 'repair-code', 'remove-line'].includes(activity.kind);
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
export const activitySetSchema = {
  type: 'object', additionalProperties: false, required: ['version', 'items'], properties: {
    version: { type: 'integer', enum: [1] },
    items: { type: 'array', minItems: 5, maxItems: 10, items: { anyOf: kinds.map(kind => ({
      type: 'object', additionalProperties: false,
      required: ['id', 'kind', 'title', 'prompt', 'options', 'answers', 'explanation', 'starter'],
      properties: {
        id: { type: 'string', pattern: '^(?!constructor$|prototype$)[a-z][a-z0-9-]{0,59}$' }, kind: { type: 'string', enum: [kind] },
        title: { type: 'string', minLength: 1, maxLength: 120 },
        prompt: { type: 'string', minLength: 1, maxLength: 600 },
        explanation: { type: 'string', minLength: 1, maxLength: 450 },
        options: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 300 }, uniqueItems: true,
          minItems: codeActivity({ kind }) ? 0 : kind === 'multiple-choice' ? 3 : 2, maxItems: codeActivity({ kind }) ? 0 : 6 },
        answers: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 5 }, uniqueItems: true,
          minItems: codeActivity({ kind }) ? 0 : kind === 'multiple-choice' ? 2 : 1,
          maxItems: codeActivity({ kind }) ? 0 : kind === 'multiple-choice' ? 5 : 1 },
        starter: kind === 'write-code' || !codeActivity({ kind }) ? { type: 'null' } : { type: 'string', minLength: 1, maxLength: 2000 },
      },
    })) } },
  },
};
export function validateActivitySet(value, practice) {
  if (!value || Object.keys(value).sort().join(',') !== 'items,version' || value.version !== 1 ||
    !Array.isArray(value.items) || value.items.length < 5 || value.items.length > 10) throw new Error('Нужны 5–10 заданий поддерживаемой версии.');
  const ids = new Set();
  for (const activity of value.items) {
    if (!activity || Object.keys(activity).sort().join(',') !== 'answers,explanation,id,kind,options,prompt,starter,title' ||
      !/^(?!constructor$|prototype$)[a-z][a-z0-9-]{0,59}$/.test(activity.id) || ids.has(activity.id) || !kinds.includes(activity.kind) ||
      !text(activity.title, 120) || !text(activity.prompt, 600) || !text(activity.explanation, 450) ||
      !Array.isArray(activity.options) || !Array.isArray(activity.answers)) throw new Error('Задание модели не прошло проверку структуры.');
    ids.add(activity.id);
    if (codeActivity(activity)) {
      if (practice.kind !== 'python-formula-v1' || activity.options.length || activity.answers.length ||
        (activity.starter !== null && (!text(activity.starter, 2000) || activity.starter.split('\n').length > 16)) ||
        (activity.kind !== 'write-code' && activity.starter === null)) throw new Error('Для кодового задания нужен настоящий поддерживаемый контракт.');
    } else if (activity.starter !== null || activity.options.length < 2 || activity.options.length > 6 ||
      activity.options.some(option => !text(option, 300)) || new Set(activity.options).size !== activity.options.length ||
      !activity.answers.length || new Set(activity.answers).size !== activity.answers.length ||
      activity.answers.some(answer => !Number.isInteger(answer) || answer < 0 || answer >= activity.options.length) ||
      (activity.kind === 'multiple-choice' ? activity.answers.length < 2 || activity.answers.length === activity.options.length : activity.answers.length !== 1)) throw new Error('Недопустимые варианты ответа.');
  }
  if (!value.items.some(item => item.kind === 'single-choice') || !value.items.some(item => item.kind === 'multiple-choice') ||
    (practice.kind === 'python-formula-v1' && (!value.items.some(item => item.kind === 'write-code') || !value.items.some(item => item.kind === 'repair-code')))) throw new Error('Нужны разные формы заданий: один/несколько ответов, а для Python — свой код и исправление.');
  return structuredClone(value);
}
export function activityAnswer(activity, answers) {
  if (codeActivity(activity) || !Array.isArray(answers) || new Set(answers).size !== answers.length ||
    answers.some(answer => !Number.isInteger(answer) || answer < 0 || answer >= activity.options.length) ||
    (activity.kind !== 'multiple-choice' && answers.length !== 1)) throw new Error('Выбери допустимые варианты ответа.');
  return answers.length === activity.answers.length && answers.every(answer => activity.answers.includes(answer));
}
