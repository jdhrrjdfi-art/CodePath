import { currentInterfaceLanguage,t } from '../i18n/locale';
import { isAndroidPreview } from '../platform/environment';
import { LanguageIcon } from '../components/LanguageIcon';
import { executionLanguages, normalizedLanguage } from '../content/execution-contract.mjs';
import { playgroundStarter } from '../content/web-course';
import { pythonPlaygroundStarter } from '../content/python-course';
import { Workspace } from '../components/Workspace';
import { PythonWorkspace } from '../components/PythonWorkspace';
import { SourceDraftWorkspace } from '../components/SourceDraftWorkspace';
import { Projects } from './Projects';
import { useState } from 'react';
import { useLearning } from '../state/learning-context';
import type { LearningInterest } from '../domain/preferences';

export function Playground({ selection }: { selection?: string }) {
  const [query, setQuery] = useState('');
  const [adding,setAdding]=useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customError, setCustomError] = useState('');
  const { profile, savePreferences } = useLearning();
  const interests = profile.learningPreferences?.interests ?? [];
  const customLanguages = interests.filter((item): item is Extract<LearningInterest, {kind:'custom'}> => item.kind === 'custom' && item.subjectKind === 'language');
  const goal = profile.learningPreferences?.dailyGoal ?? null;
  let decoded='';try{decoded=decodeURIComponent(selection??'');}catch{}
  const custom=decoded.startsWith('custom:')?decoded.slice(7):null;
  const active=executionLanguages.find(item=>item.id===selection);
  if(selection==='projects')return <Projects/>;
  return <div className="playground-page">
    {selection==='web'?<Workspace key="web" id="playground" starter={playgroundStarter}/>:
      active?.id==='python'?<PythonWorkspace key="python" id="playground" starter={currentInterfaceLanguage()==='en'?'print("Hello, Python!")\n':pythonPlaygroundStarter}/>:
      active||custom?<SourceDraftWorkspace key={selection} languageId={active?.id??'custom:'+normalizedLanguage(custom).id} title={active?.title??custom!}/>:
      <div className="course-page"><header className="page-intro"><h1>{isAndroidPreview() ? t('Код') : t('Песочница')}</h1></header>
        <div className="playground-language-search"><label htmlFor="playground-language">{t('Язык программирования')}</label><input id="playground-language" type="search" value={query} maxLength={100} placeholder={t('Найди язык или введи свой')} onChange={event=>setQuery(event.target.value)}/></div>
        <button className="button button-secondary add-language" aria-expanded={adding} aria-label={t('Любой язык')} onClick={()=>setAdding(value=>!value)}>+</button>
        {adding&&<section className="custom-interest"  aria-labelledby="playground-custom-language-heading"><h2 id="playground-custom-language-heading">{t('Свой язык программирования')}</h2><div className="custom-interest-fields"><label>{t('Название')}<input value={customTitle} maxLength={150} onChange={event=>{setCustomTitle(event.target.value);setCustomError('');}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();addCustomLanguage();}}} placeholder={t('Например, Zig')}/></label><button className="button button-secondary" type="button" disabled={!customTitle.trim()} onClick={addCustomLanguage}>{t('Добавить')}</button></div>{customError&&<p role="alert">{customError}</p>}</section>}
        <nav className="playground-choices"  aria-label={t('Языки песочницы')}>{executionLanguages.filter(language=>language.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())||language.id.includes(query.trim().toLocaleLowerCase())).map(language=><a className="playground-choice" data-motion-item key={language.id} href={'#/playground/'+language.id}><LanguageIcon languageId={language.id}/><h2>{language.title}</h2></a>)}{customLanguages.filter(language=>language.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(language=><a className="playground-choice" data-motion-item key={language.id} href={'#/playground/custom:'+encodeURIComponent(language.title)}><LanguageIcon languageId={normalizedLanguage(language.title).id}/><h2>{language.title}</h2><span>{t('Свой язык')}</span></a>)}</nav>

      </div>}
  </div>;
  function addCustomLanguage() {
    const title=customTitle.trim();
    if(!title||title.length>150){setCustomError(t('Укажи название до 150 символов.'));return;}
    if(executionLanguages.some(language=>language.title.toLocaleLowerCase()===title.toLocaleLowerCase())){setCustomError(t('Этот язык уже есть в списке.'));return;}
    if(customLanguages.some(language=>language.title.toLocaleLowerCase()===title.toLocaleLowerCase())){setCustomError(t('Этот язык уже добавлен.'));return;}
    savePreferences([...interests,{kind:'custom',id:crypto.randomUUID(),subjectKind:'language',title}],goal);
    setQuery(title);setAdding(false);setCustomTitle('');setCustomError('');
  }
}
