import { useMemo } from 'react';
import { useAccounts } from '../accounts/account-context';
import { useLearning } from '../state/learning-context';
import type { Profile } from '../domain/types';

export function greetingText(profile: Profile, username: string | undefined, at = new Date()): string {
  const name = username?.replace(/^@+/, '').trim();
  const hour = at.getHours();
  const timeGreeting = hour < 5 ? 'Доброй ночи' : hour < 11 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : hour < 23 ? 'Добрый вечер' : 'Доброй ночи';
  const neutral = [
    'Чем сегодня займёмся?', 'Готов к новым знаниям?', 'Время прокачать навыки.',
    'Что изучим сегодня?', 'Время написать немного кода.', 'Сегодня отличный день для практики.',
    'Ещё один шаг вперёд.', 'Твой следующий уровень ждёт.', 'Готов к следующему испытанию?',
    'Попробуем что-нибудь новое?', 'Пора закрепить знания.', 'Новые возможности начинаются здесь.',
    'Один небольшой шаг уже имеет значение.', 'Сегодня можно попробовать новый подход.',
    'Твоя следующая идея начинается с практики.',
  ];
  const hasActivity = Object.keys(profile.completed).length > 0 || profile.attempts.length > 0;
  const hasSuccess = Object.keys(profile.completed).length > 0 || profile.attempts.some(attempt => attempt.passed);
  const choices = [...neutral];
  if (name) choices.push(`${timeGreeting}, ${name}!`, `С возвращением, ${name}!`);
  if (hasActivity) choices.push('Продолжим с того же места?');
  if (hasSuccess) choices.push('Привет, чемпион!', 'Отличный прогресс, продолжай!');
  const day = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
  const seed = [...(day + (name ?? 'guest'))].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 0);
  return choices[seed % choices.length];
}

export function useHomeGreeting(): string {
  const { profile } = useLearning();
  const { user } = useAccounts();
  const greeting = useMemo(() => greetingText(profile, user?.username ?? undefined), [user?.id]);
  return greeting;
}
