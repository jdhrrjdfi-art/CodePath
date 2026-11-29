import { Compass } from 'lucide-react';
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
        <div className="interest-hero-copy"><h1><AnimatedTitle text={greeting} /></h1><p>{single ? interests[0].title : t('Твои курсы')}</p></div>
      </div>
      <LearningPreferencesSettings/>
    </header>
    <HomeAdvice/>
    <section className={'interest-home-grid' + (single ? ' single-interest' : '')} aria-label={t("Выбранные направления")}>
      {interests.map((item) => <article className="interest-home-card" key={item.key} aria-label={t("Направление ") + item.title}>
        <div className="interest-home-card-top"><span className="interest-home-icon" aria-hidden="true"><InterestIcon interest={item.interest} /></span></div>
        <h2>{item.title}</h2>
        <ContinueLearning cardAction courseId={item.interest.kind==='course'?item.interest.courseId:item.interest.kind==='direction'&&item.interest.directionId==='computer-science'?'cs-foundations':undefined} language={item.interest.kind==='language'?item.interest.languageId:'custom-language'} title={item.title} subjectKind={item.interest.kind==='language'?'language':item.interest.kind==='custom'?item.interest.subjectKind:'topic'} subjectKey={item.interest.kind==='custom'?'custom:'+item.interest.id:undefined}/>
      </article>)}
    </section>
    <GuidedProgramList excludeProgramIds={interests.flatMap(item=>{const language=item.interest.kind==='language'?item.interest.languageId:item.interest.kind==='custom'?'custom:'+item.interest.id:item.key;const program=activeLearningProgram(profile,language,item.title,item.interest.kind==='language'?'language':item.interest.kind==='custom'?item.interest.subjectKind:'topic');return program?[program.id]:[];})}/>
  </div>;
}
