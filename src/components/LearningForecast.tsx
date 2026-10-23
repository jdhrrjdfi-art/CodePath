import { useState } from 'react';
import { t } from '../i18n/locale';
import { languages } from '../content/catalog';
import { languageGroups } from '../content/language-groups';
import { useLearning } from '../state/learning-context';
import { learningForecast } from '../learning/forecast';
import { DailyGoalPicker, goalDraft, goalFromDraft } from './DailyGoalPicker';
import { Select } from './Select';
import { Button, SectionTitle } from './ui';
import { TutorPanel } from './TutorPanel';

export function LearningForecast() {
  const { profile, updateSettings, savePreferences } = useLearning();
  const [languageId, setLanguageId] = useState(profile.settings.forecastLanguage ?? '');
  const saved = profile.settings.forecastGoals?.[languageId];
  const [draft, setDraft] = useState(() => goalDraft(profile.learningPreferences?.dailyGoal));
  const [error, setError] = useState('');
  const goal = saved?.goal ?? '';
  const days = saved?.daysPerWeek ?? 3;
  const forecast = learningForecast(profile, languageId, days, new Date(), saved?.groupId);
  const setGoal = (patch: Partial<{ goal: string; daysPerWeek: number; groupId: string }>) => updateSettings({ forecastGoals: { ...profile.settings.forecastGoals, [languageId]: { ...saved, goal, daysPerWeek: days, ...patch } } });
  const question = (t('Составь осторожный прогноз обучения: день, неделя, месяц. Для каждого укажи конкретный результат, повторение и условия. Это оценка, не гарантия знаний. Учитывай только данные ниже, не придумывай время занятий и готовые курсы: ') + JSON.stringify({ goal: goal.slice(0, 180), minutes: forecast.minutes, daysPerWeek: days, practiceDays28: forecast.activeDays, checks28: forecast.attempts, failed28: forecast.failures, assisted28: forecast.assisted, next: forecast.periods[2].topics.slice(0, 3), extras: forecast.supplements.slice(0, 2) })).slice(0, 1000);
  return <section className="settings-section learning-forecast">
    <SectionTitle title={t('Твоя цель и прогноз обучения')} />
    <p>{t('Ориентиры на день, неделю и месяц - не обязательство и не оценка владения языком')}</p>
    <label className="appearance-select">{t('Язык')}<Select label={t('Язык')} value={languageId} options={[{ value: '', label: t('Выберите язык') }, ...languages.filter(language => language.kind === 'programming').map(language => ({ value: language.id, label: language.title }))]} onChange={value => { setLanguageId(value); updateSettings({ forecastLanguage: value }); }} /></label>
    {languageId && <>
      <label className="appearance-select">{t('Направление')}<Select label={t('Направление')} value={saved?.groupId ?? ''} options={[{ value: '', label: t('Основы языка') }, ...languageGroups.filter(group => languages.find(language => language.id === languageId)?.industries?.includes(group.id)).map(group => ({ value: group.id, label: group.title }))]} onChange={groupId => setGoal({ groupId })} /></label>
      <label className="appearance-select">{t('Чему хочешь научиться')}<textarea maxLength={300} value={goal} onChange={event => setGoal({ goal: event.target.value })} placeholder={t('Например, научиться создавать свои небольшие проекты')} /></label>
      <label className="appearance-select">{t('Учебных дней в неделю')}<Select label={t('Учебных дней в неделю')} value={String(days)} options={Array.from({ length: 7 }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }))} onChange={value => setGoal({ daysPerWeek: Number(value) })} /></label>
      <DailyGoalPicker draft={draft} onChange={setDraft} />
      <Button variant="secondary" onClick={() => { try { savePreferences(profile.learningPreferences?.interests ?? [], goalFromDraft(draft)); setError(''); } catch (error) { setError(error instanceof Error ? error.message : t('Проверь выбранное время.')); } }}>{t('Сохранить время занятий')}</Button>
      {error && <p role="alert">{error}</p>}
      <p>{t('За последние 28 дней: дней практики / проверок / неудачных проверок / попыток с помощью')}: {forecast.activeDays} / {forecast.attempts} / {forecast.failures} / {forecast.assisted}</p>
      <p>{forecast.initial ? t('Пока мало данных - это начальный ориентир по выбранному расписанию') : t('Темп снижается при частых ошибках, использовании помощи и нерегулярной практике')}</p>
      <div className="forecast-grid">{forecast.periods.map((period, index) => <article key={period.period} className="forecast-card">
        <h3>{[t('Ближайший учебный день'), t('За неделю'), t('За месяц')][index]}</h3>
        {period.budget === null ? <p>{t('Выбери время занятий для расчёта')}</p> : <><p>{t('Плановый бюджет, минут')}: {period.budget}</p><p>{t('Ориентир упражнений')}: {period.exercises}</p>
          {period.exercises === 0 && <p>{t('Начни с короткого объяснения и примера, завершение упражнения пока не прогнозируется')}</p>}
          <ul>{period.topics.map(topic => <li key={topic}>{topic}</li>)}</ul>
          {!period.topics.length && <p>{t('Новых проверяемых тем пока нет - закрепляй пройденное или запроси предложение ИИ')}</p>}
          {(forecast.failures > 0 || forecast.assisted > 0) && <p>{t('Часть времени оставь на повторение и самостоятельную попытку без подсказок')}</p>}
        </>}
      </article>)}</div>
      <p>{t('Дополнительные занятия делят общий бюджет времени с языком, а не добавляют часы сверху')}</p>
      <ul>{forecast.supplements.map(item => <li key={item.title}>{item.title} - {item.available ? t('Доступно') : t('В разработке')}</li>)}</ul>
      <p className="settings-small-print">{t('Это локальный расчёт: время не измерялось, день активности означает день с проверкой, а не просто вход в приложение. Границы периодов - следующие 7 и 30 дней. Тема в прогнозе не считается освоенной')}</p>
      <details><summary>{t('Обсудить цель и прогноз с ИИ')}</summary><p>{t('В вопрос включены цель и показанная сводка этого языка, без кода. Отправка только по кнопке и с разрешением ИИ, используется квота провайдера')}</p><TutorPanel key={languageId} languageId={languageId} suggestion="report" initialQuestion={question} /></details>
    </>}
  </section>;
}
