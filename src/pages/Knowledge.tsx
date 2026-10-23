import { t } from "../i18n/locale";
import { DynamicKnowledge } from '../components/DynamicKnowledge';
import { courses, getCourseModules, languages } from '../content/catalog';
import { chosenLanguageIds, languageSkills, skillReport, goalCount } from '../learning/skills';
import { useLearning } from '../state/learning-context';
import { TutorPanel } from '../components/TutorPanel';
import { Button } from '../components/ui';
import { activeProgram } from '../learning/programs';
import { programStepProgress } from '../learning/program-practice';
export function Knowledge() {
  const { profile, updateLanguage } = useLearning();
  return <div className="course-page knowledge-page"><div className="page-intro"><h1>{t("Мои знания")}</h1><p>{t("Факты из проверок, а не оценка владения всем языком. Историческое завершение не означает подтверждённую самостоятельность.")}</p></div>
    <DynamicKnowledge />
    {!chosenLanguageIds(profile).length && <p>{t("Выбери язык в настройках. Старая история доступна в ")}<a href="#/progress">{t("прогрессе курсов")}</a>.</p>}
    {chosenLanguageIds(profile).map(languageId => {
      const reports = languageSkills(languageId).map(skill => skillReport(profile,skill));
      const language = profile.languageLearning?.[languageId];
      const program = activeProgram(profile,languageId);
      const modules = courses.filter(course => course.directionId === 'programming-languages' && course.languageIds.includes(languageId)).flatMap(course => getCourseModules(course.id));
      return <section key={languageId} className="knowledge-language"><h2>{languages.find(item => item.id === languageId)?.title ?? languageId}</h2>
        <p>{t("Завершено доступных уроков: ")}{reports.filter(report => report.completed).length}{t(" из ")}{reports.filter(report => report.skill.availability === 'verified').length}{t(". Это не процент знания языка.")}</p>
        <p>{t("Завершено доступных модулей: ")}{modules.filter(module => module.lessonIds.length > 0 && module.lessonIds.every(id => profile.completed[id])).length}{t(" из ")}{modules.length}.</p>
        <p>{t("Маршрут: ")}{language?.path.skillIds.map(id => reports.find(report => report.skill.id === id)?.skill.title).join(' → ') || t("ещё не выбран")}</p>
        {program && <details className="settings-section"><summary>{t("Практика программы · версия ")}{program.version}</summary><p>{t("Прогресс серии, не процент знания языка или завершение авторских уроков.")}</p>{program.proposal.steps.map((step,stepIndex)=>{const progress=programStepProgress(profile,{languageId,revisionId:program.id,stepIndex});return <p key={stepIndex}>{reports.find(report=>report.skill.id===step.skillId)?.skill.title}: {progress.completed}{t(" из ")}{progress.total}{t("; без подсказок разных задач: ")}{progress.independent}.</p>;})}</details>}
        {reports.map(report => <article className="skill-node" key={report.skill.id}><h3>{report.skill.title}</h3><p>{report.skill.availability === 'preparing' ? t("Материал готовится.") : t("Решено упражнений текущей версии: ") + report.passed + t(". Решения без подсказок: ") + report.independent + t(", с помощью: ") + report.assisted + t(", в других заданиях: ") + report.transfer + '.'}</p>
          <p>{report.theory ? t("Проверка понимания теории пройдена.") : t("Нет отметки проверки понимания.")} {report.review ? t("Последняя попытка не прошла: стоит повторить.") : ''}</p>
          <details><summary>{t("На каких данных это основано")}</summary><ul>{report.evidence.map((item,index) => <li key={index}>{item.source} · {item.at} · {item.kind}{item.exerciseId ? ' · ' + item.exerciseId : ''}</li>)}</ul>{!report.evidence.length && <p>{t("Пока нет фактов.")}</p>}</details>
        </article>)}
        <details className="activity-goals"><summary>{t("Добровольные цели: день, неделя, месяц")}</summary><p>{t("Считаются впервые пройденные проверяемые упражнения этого языка, включая отдельную практику. Повтор одного и того же задания не добавляет счётчик; минуты не выдумываются. Неделя начинается в понедельник, месяц календарный, по времени устройства. Никаких штрафов за пропуски.")}</p>
          {(['day','week','month'] as const).map(period => { const goal = language?.activityGoals?.find(item => item.period === period); const label = {day:t("День"),week:t("Неделя"),month:t("Месяц")}[period];
            return <div className="activity-goal-row" key={period}><label><input type="checkbox" checked={goal?.enabled ?? false} onChange={event => updateLanguage(languageId,{activityGoals:[...(language?.activityGoals ?? []).filter(item => item.period !== period), {period,target:goal?.target ?? 3, enabled:event.target.checked}]})} />{label}</label><label>{t("Упражнений")}<input type="number" min={1} max={100} value={goal?.target ?? 3} onChange={event => { const target=Number(event.target.value); if(Number.isInteger(target)&&target>=1&&target<=100)updateLanguage(languageId,{activityGoals:[...(language?.activityGoals ?? []).filter(item => item.period !== period),{period,target,enabled:goal?.enabled ?? false}]}); }} /></label><span>{goal?.enabled ? goalCount(profile,languageId,period) + ' / ' + goal.target : t("Выключена")}</span></div>;
          })}
        </details>
        <a className="button button-secondary" href={'#/skills/' + languageId}>{t("Выбрать следующий навык")}</a><TutorPanel languageId={languageId} suggestion="report" />
      </section>;
    })}
    <Button variant="ghost" onClick={() => { window.location.hash='/progress'; }}>{t("История курсов и веб-практикума")}</Button>
  </div>;
}
