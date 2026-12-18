import { useSyncExternalStore } from 'react';
import { english } from './en';

export type InterfaceLanguage = 'ru' | 'en';
let currentLanguage: InterfaceLanguage = 'ru';
const listeners = new Set<() => void>();

export function interfaceLanguage(value: unknown): InterfaceLanguage {
  return value === 'en' ? 'en' : 'ru';
}

export function setInterfaceLanguage(value: unknown) {
  const next = interfaceLanguage(value);
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  if (next === currentLanguage) return;
  currentLanguage = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useInterfaceLanguage() {
  return useSyncExternalStore(subscribe, () => currentLanguage, () => 'ru' as InterfaceLanguage);
}

export function dateLocale() {
  return currentLanguage === 'en' ? 'en-US' : 'ru-RU';
}

export function currentInterfaceLanguage(): InterfaceLanguage {
  return currentLanguage;
}

export function t(text: string): string {
  const key = Object.hasOwn(english,text.trim()) ? text.trim() : text.trim().replace(/[—–]/gu,'-');
  if (!Object.hasOwn(english, key)) return interfaceText(text);
  if (currentLanguage === 'ru') return interfaceText(text);
  const leading = text.slice(0, text.length - text.trimStart().length);
  const trailing = text.slice(text.trimEnd().length);
  return interfaceText(leading + english[key] + trailing);
}

export function interfaceText(text: string): string {
  return text.replace(/[—–]/gu, '-').replace(/\.+(?=\s*$)/u, '');
}
