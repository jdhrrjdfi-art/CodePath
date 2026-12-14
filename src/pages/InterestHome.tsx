import { isAndroidPreview } from '../platform/environment';
import { pageHref } from '../learning/navigation';
import { Compass, Route, Terminal, ChartColumnIncreasing, SlidersHorizontal, ArrowUpRight } from 'lucide-react';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { HomeAdvice } from '../components/HomeAdvice';
import type {LearningInterest} from '../domain/preferences';
import { t } from "../i18n/locale";
import { InterestIcon } from '../components/InterestIcon';
import { ContinueLearning } from '../components/ContinueLearning';
import { chosenInterests } from '../content/supplementary-courses';
import { describeInterest } from '../content/interests';
import { useLearning } from '../state/learning-context';
import { GuidedProgramList } from '../components/GuidedLearning';
import { activeLearningProgram } from '../learning/ai-forecast';
import {LearningPreferencesSettings} from '../components/LearningPreferencesSettings';
import { useHomeGreeting } from '../components/HomeGreeting';

export function InterestHome({interestsOverride}:{interestsOverride?:LearningInterest[]}={}) {
  const { profile } = useLearning();
  const greeting = useHomeGreeting();
  const interests = chosenInterests(interestsOverride ?? profile.learningPreferences?.interests ?? []).map(describeInterest);
  const single = interests.length === 1;
  return <div className="interest-home">
    <header className="interest-home-heading">
      <div className="interest-hero-title">
        <div className={'interest-hero-emblem' + (single ? '' : ' interest-hero-emblem-overview')} aria-hidden="true">
          {single ? <InterestIcon interest={interests[0].interest} /> : <Compass size={27} strokeWidth={1.75} />}
        </div>
        <div className="interest-hero-copy"><h1><AnimatedTitle text={greeting} /></h1>{single&&<p>{interests[0].title}</p>}</div>
      </div>
      <LearningPreferencesSettings/>
    </header>
    {isAndroidPreview() && <nav className="app-tools" aria-label={t("Основная навигация")}>
      {([['learn',Route,t('Мой путь')],['playground',Terminal,t('Песочница')],
         ['progress',ChartColumnIncreasing,t('Прогресс')],['settings',SlidersHorizontal,t('Настройки')]] as const)
        .map(([id,Mark,label])=><a key={id} href={pageHref(id)} data-motion-item>
          <span className="tool-art" aria-hidden="true"><Mark size={40} strokeWidth={2.4}/></span>
          <strong>{label}</strong><ArrowUpRight size={17} aria-hidden="true"/>
        </a>)}
    </nav>}
    <HomeAdvice/>
    <section className={'interest-home-grid' + (single ? ' single-interest' : '')} aria-label={t("Выбранные направления")}>
      {interests.map((item) => <article className="interest-home-card" key={item.key} aria-label={t("Направление ") + item.title}>
        <div className="interest-home-card-top"><span className="interest-home-icon" aria-hidden="true"><InterestIcon interest={item.interest} /></span></div>
        <h2>{item.title}</h2>
        <ContinueLearning cardAction courseId={item.interest.kind==='course'?item.interest.courseId:item.interest.kind==='direction'&&item.interest.directionId==='computer-science'?'cs-foundations':undefined} language={item.interest.kind==='language'?item.interest.languageId:'custom-language'} title={item.title} subjectKind={item.interest.kind==='language'?'language':item.interest.kind==='custom'?item.interest.subjectKind:'topic'} subjectKey={item.key}/>
      </article>)}
    </section>
    <GuidedProgramList excludeProgramIds={interests.flatMap(item=>{const language=item.interest.kind==='language'?item.interest.languageId:item.interest.kind==='custom'?'custom:'+item.interest.id:item.key;const program=activeLearningProgram(profile,language,item.title,item.interest.kind==='language'?'language':item.interest.kind==='custom'?item.interest.subjectKind:'topic');return program?[program.id]:[];})}/>
  </div>;
}
