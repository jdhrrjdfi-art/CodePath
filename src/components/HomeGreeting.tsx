import { useMemo } from 'react';
import { useAccounts } from '../accounts/account-context';
import { useLearning } from '../state/learning-context';
import type { Profile } from '../domain/types';
import { currentInterfaceLanguage } from '../i18n/locale';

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
    `${timeGreeting}! Ready to sharpen your skills?`, 'A new day brings new possibilities.',
    'How about one more step toward mastery?', 'Today is a great day to learn something new.',
    'A little practice today builds confidence for tomorrow.', 'Your next idea starts with practice.',
    hour >= 18 ? 'Evening is a good time for a short lesson.' : 'One small step already matters.',
    weekday === 0 || weekday === 6 ? 'Learn at your own pace — even a short lesson counts.' : 'Continue where you left off?',
  ] : [
    `${timeGreeting}! Готов немного прокачать свои навыки?`, 'Новый день — новые возможности.',
    'Как насчёт ещё одного шага к мастерству?', 'Сегодня отличный день, чтобы освоить что-то новое.',
    'Небольшая практика сегодня помогает двигаться увереннее завтра.', 'Твоя следующая идея начинается с практики.',
    hour >= 18 ? 'Вечер — хорошее время для небольшого занятия.' : 'Один небольшой шаг уже имеет значение.',
    weekday === 0 || weekday === 6 ? 'Можно учиться в своём ритме — даже короткое занятие считается.' : 'Продолжим с того же места?',
  ];
  if (name) choices.push(`${timeGreeting}, ${name}!`, english ? `Welcome back, ${name}!` : `С возвращением, ${name}!`);
  if (completedTasks > 0) choices.push(english ? `${completedTasks} ${completedTasks === 1 ? 'task' : 'tasks'} completed. Keep going!` : `Уже ${completedTasks} ${completedTasks === 1 ? 'задание' : completedTasks < 5 ? 'задания' : 'заданий'} позади. Продолжай!`);
  if (passed >= 3) choices.push(english ? `${passed} successful solutions. Ready for the next step?` : `Успешных решений: ${passed}. Как насчёт следующего шага?`);
  if (preferences?.experience === 'beginner') choices.push(english ? 'Start with one clear, manageable step.' : 'Начни с одного понятного шага — можно двигаться спокойно.');
  if (preferences?.experience === 'familiar') choices.push(english ? 'Build on what you already know with a little practice.' : 'Закрепи знакомые основы небольшой практикой.');
  if (preferences?.experience === 'experienced') choices.push(english ? 'Put your experience to work on a more challenging exercise.' : 'Примени свой опыт в задаче посложнее.');
  if (preferences?.dailyGoal) {
    const minutes = preferences.dailyGoal.kind === 'custom' ? preferences.dailyGoal.minutes
      : preferences.dailyGoal.id === 'five' ? 5 : preferences.dailyGoal.id === 'ten-fifteen' ? 10 : 20;
    choices.push(english ? `Your daily goal starts with ${minutes} focused minutes.` : `Твоя ежедневная цель начинается с ${minutes} минут практики.`);
  }
  if (preferences?.interests.length) choices.push(english ? 'Continue with one of the topics you chose.' : 'Продолжим с одной из выбранных тобой тем.');
  const day = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
  const seed = [...(day + (name ?? 'guest'))].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 0);
  return choices[seed % choices.length];
}

export function useHomeGreeting(): string {
  const { profile } = useLearning();
  const { user } = useAccounts();
  const locale = currentInterfaceLanguage();
  const greeting = useMemo(() => greetingText(profile, user?.username ?? undefined, new Date(), locale), [profile.completed, profile.attempts, profile.learningPreferences, user?.id, user?.username, locale]);
  return greeting;
}
