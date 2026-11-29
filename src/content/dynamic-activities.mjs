import { isCodePractice } from './output-practice.mjs';
const kinds = ['single-choice', 'multiple-choice', 'find-error', 'write-code', 'repair-code', 'remove-line'];
export const codeActivity = activity => ['write-code', 'repair-code', 'remove-line'].includes(activity.kind);
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
const activityItemSchema = {
      type: 'object', additionalProperties: false,
      required: ['id', 'kind', 'title', 'prompt', 'options', 'answers', 'explanation', 'starter'],
      properties: {
        id: { type: 'string', pattern: '^(?!constructor$|prototype$)[a-z][a-z0-9-]{0,59}$' }, kind: { type: 'string', enum: kinds },
        title: { type: 'string', minLength: 1, maxLength: 120 },
        prompt: { type: 'string', minLength: 1, maxLength: 600 },
        explanation: { type: 'string', minLength: 1, maxLength: 450 },
        options: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 300 }, uniqueItems: true, maxItems: 6 },
        answers: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 5 }, uniqueItems: true, maxItems: 5 },
        starter: { anyOf: [{ type: 'null' }, { type: 'string', pattern: '^(def solve\\(|print\\()', minLength: 1, maxLength: 2000 }] },
      },
};
const activityBranch = (kinds, properties) => ({ ...activityItemSchema, properties: { ...activityItemSchema.properties, kind: { type: 'string', enum: kinds }, ...properties } });
// Constrain wire output as well as validating it afterwards: a small local model
// otherwise emits choice options/answer indices for repair-code activities.
export const activitySetSchema = {
  type: 'object', additionalProperties: false, required: ['version', 'items'], properties: {
    version: { type: 'integer', enum: [1] },
    items: { type: 'array', minItems: 10, maxItems: 15, items: { anyOf: [
      activityBranch(['single-choice','find-error'], { starter: { type: 'null' }, options: { ...activityItemSchema.properties.options, minItems: 2 }, answers: { ...activityItemSchema.properties.answers, minItems: 1, maxItems: 1 } }),
      activityBranch(['multiple-choice'], { starter: { type: 'null' }, options: { ...activityItemSchema.properties.options, minItems: 3 }, answers: { ...activityItemSchema.properties.answers, minItems: 2 } }),
      activityBranch(['write-code'], { starter: { type: 'null' }, options: { type: 'array', maxItems: 0, items: { type: 'string' } }, answers: { type: 'array', maxItems: 0, items: { type: 'integer' } } }),
      activityBranch(['repair-code','remove-line'], { starter: { type: 'string', pattern: '^(def solve\\(|print\\()', minLength: 1, maxLength: 2000 }, options: { type: 'array', maxItems: 0, items: { type: 'string' } }, answers: { type: 'array', maxItems: 0, items: { type: 'integer' } } }),
    ] } },
  },
};
export const conceptualActivitySetSchema = { ...activitySetSchema, properties: { ...activitySetSchema.properties, items: { ...activitySetSchema.properties.items, items: { anyOf: activitySetSchema.properties.items.items.anyOf.slice(0, 2) } } } };
export const reviewedActivitySetSchema = structuredClone(activitySetSchema);
for (const branch of reviewedActivitySetSchema.properties.items.items.anyOf) {
  const {id,kind,title,prompt,options,answers,starter,explanation}=branch.properties;
  branch.properties={id,kind,title,prompt,options,answers,starter,explanation};
  if (branch.properties.kind.enum.some(kind => ['single-choice','find-error'].includes(kind))) {
    branch.properties.options = {...branch.properties.options,minItems:3,maxItems:3};
    branch.properties.answers.items = {type:'integer',enum:[0,1,2]};
  }
  if (branch.properties.kind.enum.includes('multiple-choice')) {
    branch.properties.options = {...branch.properties.options,minItems:4,maxItems:4};
    branch.properties.answers = {...branch.properties.answers,maxItems:3,items:{type:'integer',enum:[0,1,2,3]},enum:[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3],[0,1,2],[0,1,3],[0,2,3],[1,2,3]]};
  }
  if (branch.properties.kind.enum.some(kind => ['repair-code','remove-line'].includes(kind))) branch.properties.starter = {type:'string',minLength:1,maxLength:2000};
}
export function validateGeneratedActivity(activity,practice,ids=new Set()){

  if (!activity || Object.keys(activity).sort().join(',') !== 'answers,explanation,id,kind,options,prompt,starter,title' ||
    !/^(?!constructor$|prototype$)[a-z][a-z0-9-]{0,59}$/.test(activity.id) || ids.has(activity.id) || !kinds.includes(activity.kind) ||
    !text(activity.title, 120) || !text(activity.prompt, practice?.kind==='model-review-v1'?2000:600) || !text(activity.explanation, 450) ||
    !Array.isArray(activity.options) || !Array.isArray(activity.answers)) throw new Error('Задание модели не прошло проверку структуры.');
  ids.add(activity.id);
  if (codeActivity(activity)) {
    if ((!isCodePractice(practice) && practice?.kind !== 'model-review-v1') || activity.options.length || activity.answers.length ||
      (activity.starter !== null && (!text(activity.starter, 2000) || activity.starter.split('\n').length > 16)) ||
      (activity.kind !== 'write-code' && activity.starter === null)) throw new Error('Для кодового задания нужен настоящий поддерживаемый контракт.');
  } else if (activity.starter !== null || activity.options.length < 2 || activity.options.length > 6 ||
    activity.options.some(option => !text(option, 300)) || new Set(activity.options).size !== activity.options.length ||
    !activity.answers.length || new Set(activity.answers).size !== activity.answers.length ||
    activity.answers.some(answer => !Number.isInteger(answer) || answer < 0 || answer >= activity.options.length) ||
    (activity.kind === 'multiple-choice' ? activity.answers.length < 2 || activity.answers.length === activity.options.length : activity.answers.length !== 1)) {
      const reason=new Set(activity.options).size!==activity.options.length?'duplicate options':new Set(activity.answers).size!==activity.answers.length?'duplicate answers':activity.answers.some(answer=>!Number.isInteger(answer)||answer<0||answer>=activity.options.length)?'answer index':activity.options.some(option=>!text(option,300))?'option text':activity.starter!==null?'choice starter':'answer count';
      throw new Error('Недопустимые варианты ответа: '+reason);
    }
  return structuredClone(activity);
}
export function validateActivitySet(value, practice) {
  if (!value || Object.keys(value).sort().join(',') !== 'items,version' || value.version !== 1 ||
    !Array.isArray(value.items) || value.items.length < 5 || value.items.length > 15) throw new Error('Нужны 5–15 заданий поддерживаемой версии.');
  const ids = new Set();
  for (const activity of value.items) validateGeneratedActivity(activity,practice,ids);
  if (!value.items.some(item => item.kind === 'single-choice') || !value.items.some(item => item.kind === 'multiple-choice') ||
    (isCodePractice(practice) && (!value.items.some(item => item.kind === 'write-code') || !value.items.some(item => item.kind === 'repair-code')))) throw new Error('Нужны разные формы заданий: один/несколько ответов, а для Python — свой код и исправление.');
  if (practice?.kind === 'model-review-v1' && !['single-choice','multiple-choice','find-error','repair-code','write-code'].every(kind => value.items.some(item => item.kind === kind))) throw new Error('Нужны все пять видов упражнений');
  return structuredClone(value);
}
export function activityAnswer(activity, answers) {
  if (codeActivity(activity) || !Array.isArray(answers) || new Set(answers).size !== answers.length ||
    answers.some(answer => !Number.isInteger(answer) || answer < 0 || answer >= activity.options.length) ||
    (activity.kind !== 'multiple-choice' && answers.length !== 1)) throw new Error('Выбери допустимые варианты ответа.');
  return answers.length === activity.answers.length && answers.every(answer => activity.answers.includes(answer));
}
