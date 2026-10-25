import {useState,type CSSProperties} from 'react';
import {t} from '../i18n/locale';
import {languages,getSelectedCourse} from '../content/catalog';
import {useLearning} from '../state/learning-context';
import {languageProgress} from '../learning/ai-forecast';
import {AiForecastGoals} from '../components/AiForecastGoals';
import {Select} from '../components/Select';
import {LanguageIcon} from '../components/LanguageIcon';

export function Progress(){
  const {profile,updateSettings}=useLearning();
  const interests=profile.learningPreferences?.interests.filter(interest=>interest.kind==='language').map(interest=>interest.languageId)??[];
  const chosen=[...new Set(interests.length?interests:getSelectedCourse(profile.selectedCourseId)?.languageIds??[])].filter(id=>languages.some(language=>language.id===id&&language.kind==='programming'));
  const [requested,setLanguage]=useState(profile.settings.forecastLanguage??'');
  const languageId=chosen.includes(requested)?requested:chosen[0]??'';
  const goal=profile.settings.forecastGoals?.[languageId]?.goal.trim();
  const progress=languageProgress(profile,languageId);
  return <div className="progress-page animate-in">
    <header className="page-intro"><p className="eyebrow">{t('ТВОИ РЕАЛЬНЫЕ РЕЗУЛЬТАТЫ')}</p><h1>{t('Твой прогресс.')}</h1></header>
    {chosen.length>1&&<Select label={t('Язык')} value={languageId} options={chosen.map(id=>({value:id,label:languages.find(language=>language.id===id)!.title}))} onChange={value=>{setLanguage(value);updateSettings({forecastLanguage:value});}}/>}
    {!languageId?<section className="settings-section learning-forecast progress-unselected"><h2>{t('Ты ещё не выбрал цель обучения')}</h2><p>{t('Выбери свою цель обучения в настройках')}</p><a className="button button-primary" href={chosen.length?'#/settings?section=forecast&return=progress':'#/settings?section=learning&return=progress'}>{t('Выбрать цель обучения')}</a></section>:<div className="goal-progress-layout">
      <section className="language-progress-panel"><LanguageIcon languageId={languageId}/><h2>{languages.find(language=>language.id===languageId)?.title}</h2><div className="progress-ring" role="progressbar" aria-label={t('Прогресс программы')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} style={{'--progress-angle':`${progress.percent*3.6}deg`} as CSSProperties}><span><strong>{progress.percent}<small>%</small></strong></span></div><p>{progress.completed} / {progress.total} {t('занятий завершено')}</p><p className="settings-small-print">{t('Процент пройденной программы, а не владения всем языком')}</p><a className="text-link" href="#/knowledge">{t('Мои знания по языкам')}</a></section>
      <div className="goal-progress-details">{goal?<><p className="goal-progress-target">{goal}</p><AiForecastGoals key={languageId} languageId={languageId}/></>:<section className="progress-unselected"><h2>{t('Цели на день, неделю и месяц')}</h2><p>{t('Выбери свою цель обучения в настройках')}</p><a className="button button-secondary" href="#/settings?section=forecast&return=progress">{t('Выбрать цель обучения')}</a></section>}</div>
    </div>}
  </div>;
}
