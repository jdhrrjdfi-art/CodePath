import { expect, it } from 'vitest';
import { createProfile } from '../storage/database';
import { learningForecast } from './forecast';

const now = new Date('2026-10-23T12:00:00Z');

it('does not invent study minutes when no daily target is selected', () => {
  const profile = createProfile();
  const forecast = learningForecast(profile, 'python', 3, now);
  expect(forecast.minutes).toBe(null);
  expect(forecast.periods.every(period => period.budget === null)).toBe(true);
  expect(forecast.initial).toBe(true);
  expect(profile.attempts).toEqual([]);
});

it('uses the selected time and does not promise an exercise in five minutes', () => {
  const profile = createProfile();
  profile.learningPreferences!.dailyGoal = { kind: 'preset', id: 'five' };
  const forecast = learningForecast(profile, 'python', 3, now);
  expect(forecast.periods[0].budget).toBe(5);
  expect(forecast.periods[0].exercises).toBe(0);
  expect(forecast.periods[0].topics.length).toBe(1);
  expect(forecast.periods[2].budget).toBeGreaterThan(forecast.periods[1].budget!);
});

it('isolates language history, rejects future dates and slows down after failed checks and assistance', () => {
  const profile = createProfile();
  profile.learningPreferences!.dailyGoal = { kind: 'custom', minutes: 60 };
  const baseline = learningForecast(profile, 'python', 7, now);
  for (let index = 0; index < 8; index++) profile.attempts.push({ lessonId: 'python-first-program', at: '2026-10-22T10:00:00Z', passed: false, failedTests: ['output'], assistance: { hintLevel: 2 } });
  profile.attempts.push({ lessonId: 'python-first-program', at: '2099-01-01T10:00:00Z', passed: true, failedTests: [] });
  const forecast = learningForecast(profile, 'python', 7, now);
  expect(forecast.attempts).toBe(8);
  expect(forecast.activeDays).toBe(1);
  expect(forecast.assisted).toBe(8);
  expect(forecast.periods[1].exercises).toBeLessThan(baseline.periods[1].exercises!);
  expect(learningForecast(profile, 'javascript', 7, now).attempts).toBe(0);
});

it('shares a time budget only with available extras in the selected field', () => {
  const profile = createProfile();
  profile.learningPreferences!.dailyGoal = { kind: 'custom', minutes: 60 };
  const web = learningForecast(profile, 'python', 3, now, 'web');
  const ai = learningForecast(profile, 'python', 3, now, 'ai');
  expect(web.availableSupplements).toBe(1);
  expect(ai.availableSupplements).toBe(0);
  expect(web.periods[0].budget).toBeLessThan(ai.periods[0].budget!);
  expect(ai.periods[2].topics.every(title => !title.includes('условия'))).toBe(true);
});
