import { t } from './locale';

const displayFields = new Set(['title', 'label', 'description', 'subtitle', 'intro', 'introduction', 'reviewLabel', 'theory', 'objectives', 'hints', 'feedback', 'paragraphs', 'prompt', 'explanation', 'solutionExplanation', 'success', 'text', 'options']);
const protectedFields = new Set(['source', 'code', 'starter', 'expected', 'expression', 'template', 'reference', 'selector', 'example', 'html', 'css', 'javascript']);
const localized = new WeakMap<object, Map<boolean, object>>();

export function localizePreparedContent<Value>(value: Value, display = false): Value {
  if (!value || typeof value !== 'object') return (display && typeof value === 'string' ? t(value) : value) as Value;
  const cached = localized.get(value)?.get(display);
  if (cached) return cached as Value;
  const result: Record<string, unknown> | unknown[] = Array.isArray(value) ? [] : {};
  const versions = localized.get(value) ?? new Map<boolean, object>();
  versions.set(display, result);
  localized.set(value, versions);
  for (const [key, item] of Object.entries(value)) {
    const translated = Array.isArray(value) ? display : displayFields.has(key);
    if (translated && typeof item === 'string') {
      Object.defineProperty(result, key, { enumerable: true, get: () => t(item) });
    } else {
      Object.defineProperty(result, key, { enumerable: true, value: protectedFields.has(key) && !(key === 'example' && Array.isArray(item)) ? item : localizePreparedContent(item, translated) });
    }
  }
  return result as Value;
}
