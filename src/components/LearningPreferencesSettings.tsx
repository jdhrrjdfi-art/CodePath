import { t } from "../i18n/locale";
import { useEffect, useState } from 'react';
import { useLearning } from '../state/learning-context';
import { chosenInterests, isSupplementaryCourse } from '../content/supplementary-courses';
import { courses, getSelectedCourse } from '../content/catalog';
import { describeInterest } from '../content/interests';
import { dailyGoalLabel } from '../learning/preferences';
import { InterestPicker } from './InterestPicker';
import { DailyGoalPicker, goalDraft, goalFromDraft } from './DailyGoalPicker';
import { Button, SectionTitle } from './ui';
import { Sheet } from './Sheet';

export function LearningPreferencesSettings() {
  const { profile, savePreferences, selectCourse, saveState } = useLearning();
  const saved = profile.learningPreferences ? { ...profile.learningPreferences, interests: chosenInterests(profile.learningPreferences.interests) } : undefined;
  const [open, setOpen] = useState(false);
  const [interests, setInterests] = useState(saved?.interests ?? []);
  const [goal, setGoal] = useState(() => goalDraft(saved?.dailyGoal));
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const course = getSelectedCourse(profile.selectedCourseId);
  const knownCourse = !profile.selectedCourseId || Boolean(course);
  useEffect(() => {
    if (submitted && saveState === 'saved') { setOpen(false); setSubmitted(false); setSavedNotice(true); }
  }, [submitted, saveState]);

  function edit() {
    setInterests(saved?.interests ?? []);
    setGoal(goalDraft(saved?.dailyGoal));
    setError(null);
    setSubmitted(false);
    setSavedNotice(false);
    setOpen(true);
  }
  function save() {
    try {
      savePreferences(interests, goalFromDraft(goal));
      setError(null);
      setSubmitted(true);
    } catch (error) { setError(error instanceof Error ? error.message : t("Проверь выбранное время.")); }
  }

  return <section className="settings-section preferences-settings"><SectionTitle title={t("Ваши направления")} />
    <div className="preferences-summary"><p>{saved?.interests.length ? saved.interests.map((interest) => describeInterest(interest).title).join(' · ') : t("Направления пока не выбраны")}</p><p className="muted">{dailyGoalLabel(saved?.dailyGoal)}</p><Button variant="secondary" onClick={edit}>{t("Изменить предпочтения")}</Button></div>
    <p className="preferences-note">{t("Языки и интенсивность можно менять без потери кода и истории обучения.")}</p>
    {savedNotice && <p role="status">{t("Предпочтения сохранены на этом устройстве.")}</p>}
    <Sheet open={open} title={t("Изменить предпочтения")} onClose={() => { if (saveState !== 'saving') setOpen(false); }} className="preferences-sheet">
      <p>{t("Добавь или убери интересы и выбери удобный ритм. Это не сброс данных и не смена активного курса.")}</p>
      <form onSubmit={(event) => { event.preventDefault(); save(); }}>
        <InterestPicker variant="compact" selected={interests} onChange={setInterests} />
        <DailyGoalPicker draft={goal} onChange={setGoal} />
        {error && <p role="alert" className="preference-error">{error}</p>}
        {submitted && <p role={saveState === 'error' ? 'alert' : 'status'}>{saveState === 'error' ? t("Не удалось сохранить. Выбор пока доступен только в памяти этой вкладки.") : t("Сохраняем предпочтения…")}</p>}
        <div className="sheet-actions"><Button variant="secondary" type="button" disabled={saveState === 'saving'} onClick={() => setOpen(false)}>{t("Отмена")}</Button><Button type="submit" disabled={saveState === 'saving'}>{t("Сохранить предпочтения")}</Button></div>
      </form>
    </Sheet>
    <div className="active-course-setting"><label htmlFor="active-course">{t("Активный курс")}</label><p>{t("Контекст статистики и открытых занятий. Выбранные направления на главной всегда важнее; они не заменяются этим курсом.")}</p><select id="active-course" value={profile.selectedCourseId ?? ''} onChange={(event) => selectCourse(event.target.value || null)}>
      <option value="">{t("Курс не выбран")}</option>
      {!knownCourse && <option value={profile.selectedCourseId!}>{t("Сохранённый курс недоступен (")}{profile.selectedCourseId})</option>}
      {course && isSupplementaryCourse(course.id) && <option value={course.id} disabled>{t("История: ")}{course.title}</option>}
      {courses.filter(item => !isSupplementaryCourse(item.id)).map((item) => <option key={item.id} value={item.id}>{item.title}{item.status === 'planned' ? t(" — запланирован") : t(" — доступен")}</option>)}
    </select><p className="preferences-note">{course?.status === 'planned' ? t("Этот курс пока не готов. Он останется выбранным, без подмены веб-практикумом.") : t("Открытие курса или урока также переключает активный курс, но не добавляет интересы.")}</p></div>
  </section>;
}
