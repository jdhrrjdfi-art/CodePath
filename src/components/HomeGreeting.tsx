import { useMemo } from 'react';
import { useAccounts } from '../accounts/account-context';
import { useLearning } from '../state/learning-context';
import type { Profile } from '../domain/types';
import { currentInterfaceLanguage, interfaceText } from '../i18n/locale';

export function greetingText(profile: Profile, username: string | undefined, at = new Date(), locale: 'ru' | 'en' = 'ru'): string {
  const name = username?.replace(/^@+/, '').trim();
  const hour = at.getHours();
  const english = locale === 'en';
  const timeGreeting = english ? hour < 5 ? 'Good night' : hour < 11 ? 'Good morning' : hour < 18 ? 'Good afternoon' : hour < 23 ? 'Good evening' : 'Good night'
    : hour < 5 ? 'Доброй ночи' : hour < 11 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : hour < 23 ? 'Добрый вечер' : 'Доброй ночи';
  const completed = Object.keys(profile.completed).length;
  const passed = profile.attempts.filter(attempt => attempt.passed).length;
  const completedTasks = Math.max(completed, passed);
  const preferences = profile.learningPreferences;
  const weekday = at.getDay();
  const choices = english ? [
    timeGreeting, 'What will you learn today?', 'Ready to practise?', 'Time to code',
    'Try a new exercise', 'What shall we build?', hour>=18?'Evening practice':'A little practice?',
    weekday===0||weekday===6?'Learn at your pace':'Ready to continue?',
  ] : [
    timeGreeting, 'Что изучим сегодня?', 'Попрактикуемся?', 'Время писать код',
    'Попробуй новую задачу', 'Что создадим?', hour>=18?'Вечерняя практика':'Немного практики?',
    weekday===0||weekday===6?'Учись в своём ритме':'Продолжим?',
  ];
  if (name) choices.push(`${timeGreeting}, ${name}!`, english ? `Welcome back, ${name}!` : `С возвращением, ${name}!`);
  if (completedTasks > 0) choices.push(english ? `${completedTasks} ${completedTasks === 1 ? 'task' : 'tasks'} completed. Keep going!` : `Выполнено заданий · ${completedTasks}`);
  if (passed >= 3) choices.push(english ? `${passed} successful solutions. Ready for the next step?` : `Верных решений · ${passed}`);
  if (preferences?.experience === 'beginner') choices.push(english ? 'Start with one clear, manageable step.' : 'Начнём с основ?');
  if (preferences?.experience === 'familiar') choices.push(english ? 'Build on what you already know with a little practice.' : 'Закрепи знакомые основы небольшой практикой.');
  if (preferences?.experience === 'experienced') choices.push(english ? 'Put your experience to work on a more challenging exercise.' : 'Примени свой опыт в задаче посложнее.');
  if (preferences?.dailyGoal) {
    const minutes = preferences.dailyGoal.kind === 'custom' ? preferences.dailyGoal.minutes
      : preferences.dailyGoal.id === 'five' ? 5 : preferences.dailyGoal.id === 'ten-fifteen' ? 10 : 20;
    choices.push(english ? `Your daily goal starts with ${minutes} focused minutes.` : `Цель на сегодня · ${minutes} мин`);
  }
  if (preferences?.interests.length) choices.push(english ? 'Continue with one of the topics you chose.' : 'Продолжим занятие?');
  const day = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
  const seed = [...(day + (name ?? 'guest'))].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 0);
  return interfaceText(choices[seed % choices.length]);
}

export function useHomeGreeting(): string {
  const { profile } = useLearning();
  const { user } = useAccounts();
  const locale = currentInterfaceLanguage();
  const greeting = useMemo(() => greetingText(profile, user?.username ?? undefined, new Date(), locale), [profile.completed, profile.attempts, profile.learningPreferences, user?.id, user?.username, locale]);
  return greeting;
}
