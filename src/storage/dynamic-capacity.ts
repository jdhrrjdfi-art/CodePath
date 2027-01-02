import { portableState } from '../accounts/portable-state.js';
import type { DynamicLearning } from '../domain/dynamic';

export const DYNAMIC_PROGRAM_LIMIT = 30;
export const DYNAMIC_MATERIAL_LIMIT = 100;
export const DYNAMIC_ATTEMPT_LIMIT = 200;
const PORTABLE_CHAR_LIMIT = 600_000;
const LOCAL_CHAR_LIMIT = 1_200_000;
// Keep a reserve below the existing 2 MB profile import gate. We still honor
// every profile that fit the previous character limit, including non-ASCII.
const LOCAL_BYTE_LIMIT = 1_750_000;
const capacityMessage = 'Достигнут лимит истории обучения. Сохранённые уроки, попытки и код не изменены.';

export function withinDynamicCapacity(value: DynamicLearning): boolean {
  if (Object.keys(value.programs).length > DYNAMIC_PROGRAM_LIMIT || Object.keys(value.materials).length > DYNAMIC_MATERIAL_LIMIT) return false;
  const text = JSON.stringify(value);
  if (text.length <= PORTABLE_CHAR_LIMIT) return true;
  if (text.length > LOCAL_CHAR_LIMIT || new TextEncoder().encode(text).byteLength > LOCAL_BYTE_LIMIT) return false;
  // Use exactly the existing private-field redaction; never drop an attempt
  // or widen the former portable-content budget just to make a save fit.
  try {
    const safe = portableState({ settings: { theme: 'dark', fontSize: 14, wordWrap: true }, dynamicLearning: value });
    return JSON.stringify(safe.dynamicLearning).length <= PORTABLE_CHAR_LIMIT;
  } catch { return false; }
}

export function assertDynamicCapacity(value: DynamicLearning): void {
  if (!withinDynamicCapacity(value)) throw new Error(capacityMessage);
}

export function assertDynamicAttemptCapacity(count: number): void {
  if (count > DYNAMIC_ATTEMPT_LIMIT) throw new Error(capacityMessage);
}
