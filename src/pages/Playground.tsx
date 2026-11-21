import { t } from '../i18n/locale';
import { LanguageIcon } from '../components/LanguageIcon';
import { executionLanguages, normalizedLanguage } from '../content/execution-contract.mjs';
import { playgroundStarter } from '../content/web-course';
import { pythonPlaygroundStarter } from '../content/python-course';
import { Workspace } from '../components/Workspace';
import { PythonWorkspace } from '../components/PythonWorkspace';
import { SourceDraftWorkspace } from '../components/SourceDraftWorkspace';
import { Projects } from './Projects';

export function Playground({ selection }: { selection?: string }) {
  let decoded='';try{decoded=decodeURIComponent(selection??'');}catch{}
  const custom=decoded.startsWith('custom:')?decoded.slice(7):null;
  const active=executionLanguages.find(item=>item.id===selection);
  if(selection==='projects')return <Projects/>;
  return <div className="playground-page">
    {selection==='web'?<Workspace key="web" id="playground" starter={playgroundStarter}/>:
      active?.id==='python'?<PythonWorkspace key="python" id="playground" starter={pythonPlaygroundStarter}/>:
      active||custom?<SourceDraftWorkspace key={selection} languageId={active?.id??'custom:'+normalizedLanguage(custom).id} title={active?.title??custom!}/>:
      <div className="course-page"><header className="page-intro"><h1>{t('Песочница')}</h1></header>
        <nav className="playground-choices" aria-label={t('Языки песочницы')}>{executionLanguages.map(language=><a className="playground-choice" data-motion-item key={language.id} href={'#/playground/'+language.id}><LanguageIcon languageId={language.id}/><h2>{language.title}</h2></a>)}</nav>
      </div>}
  </div>;
}
