import { t } from "../i18n/locale";
import { InterestIcon } from '../components/InterestPicker';
import { ContinueLearning } from '../components/ContinueLearning';
import { LanguageGroups } from '../components/LanguageGroups';
import { chosenInterests, isSupplementaryCourse } from '../content/supplementary-courses';
import { ArrowUpRight } from 'lucide-react';
import { describeInterest } from '../content/interests';
import { courseHref } from '../content/catalog';
import { useLearning } from '../state/learning-context';
import { dailyGoalLabel } from '../learning/preferences';

export function InterestHome() {
  const { profile } = useLearning();
  const interests = chosenInterests(profile.learningPreferences?.interests ?? []).map(interest => {
    const item = describeInterest(interest);
    const courses = item.courses.filter(course => !isSupplementaryCourse(course.id));
    const onlySupplement = item.courses.length > 0 && courses.length === 0;
    return { ...item, ...(!courses.some(course=>course.status==='available')&&!onlySupplement ? {displayStatus:t('Программа с ИИ'),description:t('ИИ создаст занятия и упражнения под твою цель')} : {}), courses, hasAvailableCourse: courses.some(course => course.status === 'available'),
      ...(onlySupplement ? { displayStatus: t("Выбери сферу"), description: t("Выбери группу ниже: программа и дополнительные материалы зависят от того, что хочешь создавать.") } : {}) };
  });
  const single = interests.length === 1;
  return <div className="interest-home">
    <header className="interest-home-heading">
      <div className="interest-hero-title">
        <div className={'interest-hero-emblem' + (single ? '' : ' interest-hero-emblem-multiple')} aria-hidden="true">
          {single ? <InterestIcon interest={interests[0].interest} /> : interests.slice(0, 3).map(item => <span className="interest-hero-mini" key={item.key}><InterestIcon interest={item.interest} /></span>)}
        </div>
        <div className="interest-hero-copy"><p className="eyebrow">{t("ВЫБРАНО ВАМИ")}</p><h1>{single ? interests[0].title : t("Ваши направления.")}</h1></div>
      </div>
      <p>{single ? t("Продолжай с текущего занятия; следующие шаги будут учитывать твои результаты") : t("Все ваши интересы на одном месте. Ни один не назначен главным — решайте, с чего начать.")}</p>
      <a className="subtle-link" href="#/settings">{t("Изменить выбор")}<ArrowUpRight size={15} /></a>
    </header>
    <section className={'interest-home-grid' + (single ? ' single-interest' : '')} aria-label={t("Выбранные направления")}>
      {interests.map((item) => <article className="interest-home-card" key={item.key} aria-label={t("Направление ") + item.title}>
        <div className="interest-home-card-top"><span className="interest-home-icon" aria-hidden="true"><InterestIcon interest={item.interest} /></span><span className="choice-status">{t(profile.aiSetup?.mode==='none'?(item.hasAvailableCourse?'Готовый курс':'Без ИИ'):"Твой путь")}</span></div>
        <h2>{item.title}</h2>
        <p>{t("Занятия под твою цель и результаты")}</p>
        <ContinueLearning language={item.interest.kind==='language'?item.interest.languageId:'custom-language'} title={item.title} subjectKind={item.interest.kind==='language'?'language':item.interest.kind==='custom'?item.interest.subjectKind:'topic'} subjectKey={item.interest.kind==='custom'?'custom:'+item.interest.id:undefined}/>
        <details className="interest-home-links"><summary>{t("История занятий")}</summary>{item.courses.map((course) => <a className="subtle-link" href={courseHref(course.id)} key={course.id}>{course.status === 'available' ? t("Открыть: ") : t("О плане: ")}{course.title}<ArrowUpRight size={15} /></a>)}</details>
      </article>)}
    </section>
    <LanguageGroups />
    <footer className="interest-home-footer"><span>{dailyGoalLabel(profile.learningPreferences?.dailyGoal)}{t(" · в вашем ритме")}</span><p>{t("Прежние занятия и результаты остаются доступны в ")}<a href="#/learn">{t("каталоге курсов")}</a></p></footer>
  </div>;
}
