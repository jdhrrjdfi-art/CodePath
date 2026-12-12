import { afterEach, expect, it } from 'vitest';
import { english } from './en';
import { currentInterfaceLanguage, dateLocale, interfaceLanguage, interfaceText, setInterfaceLanguage, t } from './locale';
import { localizePreparedContent } from './prepared-content';
import { getLesson, getPythonLesson } from '../content/catalog';
import { getLessonFlow } from '../content/lesson-flows';
import { createProfile } from '../storage/database';
import { isRestorableProfile } from '../storage/profile-format';
import { providerSpecification } from '../../server/provider-contract.mjs';
import { codeCompletions } from '../editor/completions';

afterEach(() => setInterfaceLanguage('ru'));
it('translates account, AI, Pro, editor and statistics labels in English', () => {
  setInterfaceLanguage('en');
  expect(t('Ник занят')).toBe('Username is taken');
  expect(t('Модель работает в браузере')).toBe('The model runs in your browser');
  expect(t('Подписка активна')).toBe('Subscription active');
  expect(t('Проверить синтаксис')).toBe('Check syntax');
  expect(t('Динамика ответов')).toBe('Answer trends');
  expect(t('Добавить свой шрифт')).toBe('Add a custom font');
  expect(t('За этот период пока нет проверенных ответов.')).toBe('No reviewed answers for this period yet');
});
it('translates legacy interface fragments consistently while retaining surrounding whitespace',()=>{
 setInterfaceLanguage('en');expect(t(' выполнено')).toBe(' completed');expect(t('Ответ курса: ')).toBe('Course answer: ');
 setInterfaceLanguage('ru');expect(t(' выполнено')).toBe(' выполнено');
});

it('uses short dashes and omits trailing periods without changing decimal numbers', () => {
  expect(interfaceText('Твой код — твои идеи.')).toBe('Твой код - твои идеи');
  expect(interfaceText('Python 3.14. First sentence. Last sentence. ')).toBe('Python 3.14. First sentence. Last sentence ');
  expect(interfaceText('Loading...')).toBe('Loading');
  expect(interfaceText('20–30 минут.')).toBe('20-30 минут');
  expect(t('Курс не найден.')).toBe('Курс не найден');
  setInterfaceLanguage('en');
  expect(t('Курс не найден.')).toBe('Course not found');
  expect(t('My custom text — keep it.')).toBe('My custom text - keep it');
});

it('defaults legacy and invalid language preferences to Russian', () => {
  expect(interfaceLanguage(undefined)).toBe('ru');
  expect(interfaceLanguage('__proto__')).toBe('ru');
  expect(interfaceLanguage('en')).toBe('en');
  const profile = createProfile();
  expect(isRestorableProfile(profile)).toBe(true);
  expect(isRestorableProfile({ ...profile, settings: { ...profile.settings, interfaceLanguage: 'en' } })).toBe(true);
});

it('switches translations and dates without changing unknown or user-written text', () => {
  const userText = 'My custom goal: изучить Pandas';
  expect(t('Настройки')).toBe('Настройки');
  setInterfaceLanguage('en');
  expect(currentInterfaceLanguage()).toBe('en');
  expect(dateLocale()).toBe('en-US');
  expect(t('  Настройки ')).toBe('  Settings ');
  expect(t('На сервере CodePath')).toBe('On the CodePath server');
  expect(t('Файлы на сервере')).toBe('Files on the server');
  expect(t(userText)).toBe(userText);
  expect(t('__proto__')).toBe('__proto__');
  setInterfaceLanguage('ru');
  expect(t('Настройки')).toBe('Настройки');
  expect(dateLocale()).toBe('ru-RU');
});

it('contains nonempty bundled translations without requiring a remote translation service', () => {
  expect(Object.keys(english).length).toBeGreaterThan(1800);
  expect(Object.values(english).every(value => value.trim().length > 0)).toBe(true);
});

it('updates prepared labels in place while preserving grading data and source code', () => {
  const source = { id: 'example', title: 'Первая программа на Python', objectives: ['Первая программа на Python'], starter: 'print("Привет, мир!")', tests: [{ expected: 'Привет, мир!', label: 'Главный заголовок', selector: '#heading' }], example: [{ label: 'Заголовок h1', html: '<h1>Моя страница</h1>' }] };
  const before = JSON.stringify(source);
  const view = localizePreparedContent(source);
  expect(localizePreparedContent(source)).toBe(view);
  setInterfaceLanguage('en');
  expect(view.title).toBe('Your first Python program');
  expect(view.objectives[0]).toBe('Your first Python program');
  expect(view.example[0].label).toBe('h1 heading');
  expect(view.example[0].html).toBe(source.example[0].html);
  expect(view.starter).toBe(source.starter);
  expect(view.tests[0].expected).toBe(source.tests[0].expected);
  expect(view.tests[0].selector).toBe('#heading');
  expect(JSON.stringify(source)).toBe(before);
  setInterfaceLanguage('ru');
  expect(view.title).toBe(source.title);
});

it('keeps real lesson contracts and quiz keys unchanged across both languages', () => {
  const lesson = getPythonLesson('python-first-program')!;
  const flow = getLessonFlow(lesson.id);
  const expected = lesson.tests.map(test => test.expected);
  const starters = lesson.exercises.map(exercise => exercise.starter);
  const correct = flow.question.correctOptionId;
  setInterfaceLanguage('en');
  expect(getLesson(lesson.id)?.title).toBe('Your first Python program');
  expect(getPythonLesson(lesson.id)).toBe(lesson);
  expect(lesson.tests.map(test => test.expected)).toEqual(expected);
  expect(lesson.exercises.map(exercise => exercise.starter)).toEqual(starters);
  expect(flow.question.correctOptionId).toBe(correct);
  expect(flow.steps[0].paragraphs[0]).toMatch(/^A program/);
});

it('uses a validated output language without removing AI safety instructions', () => {
  const english = providerSpecification({ intent: 'help', locale: 'en', eligible: [] });
  const russian = providerSpecification({ intent: 'help', locale: 'ru', eligible: [] });
  expect(english.instructions).toContain('in English');
  expect(english.instructions).not.toContain('Говори по-русски');
  expect(english.instructions).toContain('solutionRequested=false');
  expect(russian.instructions).toContain('Отвечай по-русски');
  expect(english.schema).toEqual(russian.schema);
});

it('translates code suggestion descriptions without changing inserted code', () => {
  const russian = codeCompletions('python', 'pri', 'pri', 3).find(entry => entry.label === 'print')!;
  setInterfaceLanguage('en');
  const english = codeCompletions('python', 'pri', 'pri', 3).find(entry => entry.label === 'print')!;
  expect(english.text).toBe(russian.text);
  expect(english.description).toBe('Display a value in program output');
  expect(russian.description).not.toBe(english.description);
});
