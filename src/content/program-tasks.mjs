import { preparedSpecs, validateVariantSpec, variantFingerprint } from './exercise-templates.mjs';
import { creatorPreparedSpecs } from './creator-templates.mjs';

const forms = {
  'python.print': { intro: ['print.repair','print.text'], basic: ['print.two-lines','print.postcard','print.repair','print.text'], transfer: ['print.postcard','print.two-lines'] },
  'python.variables': { intro: ['variable.repair','variable.text','variable.number'], basic: ['variable.update','variable.timeline','variable.repair','variable.text','variable.number'], transfer: ['variable.timeline','variable.update'] },
  'python.arithmetic': { intro: ['arithmetic.binary'], basic: ['arithmetic.repair-order','arithmetic.grouped','arithmetic.change','arithmetic.binary'], transfer: ['arithmetic.change','arithmetic.grouped'] },
};
export function programTemplateIds(skillId, step) {
  if (!step || !['learn','practice','review'].includes(step.action) || !['intro','basic','transfer'].includes(step.difficulty)) throw new Error('Недопустимый формат шага программы');
  return [...(forms[skillId]?.[step.difficulty] ?? [])];
}
export function programPreparedPool(skillId, step) {
  const allowed = programTemplateIds(skillId, step);
  const catalog = [...preparedSpecs(skillId), ...creatorPreparedSpecs(skillId)];
  return allowed.flatMap(templateId => catalog.filter(spec => spec.templateId === templateId));
}
export function preparedProgramSpec(skillId, step, usedFingerprints, templateId) {
  const pool = programPreparedPool(skillId, step).filter(spec => !templateId || spec.templateId === templateId);
  for (let cycle = 0; cycle < 12; cycle++) for (const base of pool) {
    const parameters = { ...base.parameters };
    if (cycle) {
      if (parameters.text !== null) parameters.text = parameters.text.slice(0, 60) + ' · вариант ' + (cycle + 1);
      for (const key of ['a','b','c']) if (parameters[key] !== null) parameters[key] += cycle;
    }
    try {
      const spec = validateVariantSpec({ ...base, parameters }, skillId);
      if (!usedFingerprints.includes(variantFingerprint(spec))) return spec;
    } catch {}
  }
  throw new Error('Подготовленные разные задания этой формы закончились. Выбери другую форму; прежние работы сохранены.');
}
