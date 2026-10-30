import { t } from "../i18n/locale";
import { ArrowRight, PanelsTopLeft } from 'lucide-react';
import { LanguageIcon } from '../components/LanguageIcon';
import { useLearning } from '../state/learning-context';
import { playgroundOption, selectedPlaygrounds } from '../learning/playground';
import { playgroundStarter } from '../content/web-course';
import { pythonPlaygroundStarter } from '../content/python-course';
import { Workspace } from '../components/Workspace';
import { PythonWorkspace } from '../components/PythonWorkspace';
import { SourceDraftWorkspace } from '../components/SourceDraftWorkspace';
import { sourceFormats } from '../editor/languages';
import { Projects } from './Projects';

export function Playground({ selection }: { selection?: string }) {
  const { profile } = useLearning();
  const options = selectedPlaygrounds(profile.learningPreferences?.interests ?? []);
  const active = selection ? options.find(option => option.id === selection) ?? playgroundOption(selection) : undefined;
  const navigation = options.some((option) => option.id === 'web') ? options : [...options, playgroundOption('web')];
  if (selection === 'projects') return <Projects />;
  return <div className="playground-page">
    <div className="screen-studio-entry"><a className="button button-secondary" href="#/screens">{t('Мастерская учебных экранов')}</a><span>{t('Свой интерфейс, визуализации и мини-приложения')}</span><a className="button button-secondary" href="#/playground/projects">{t('Мои проекты')} · 20 {t('языков')}</a></div>
    <nav className="playground-languages" aria-label={t("Языки песочницы")}>
      <a href="#/playground" aria-current={!selection ? 'page' : undefined}>{t("Выбор среды")}</a>
      {navigation.map((option) => <a key={option.id} href={'#/playground/' + option.id} aria-current={selection === option.id ? 'page' : undefined}>{option.title}{!option.executorId && <span>{t("В разработке")}</span>}</a>)}
    </nav>
    {!active ? <div className="course-page">
      <header className="page-intro"><p className="eyebrow">{t("СВОБОДНАЯ ПРАКТИКА")}</p><h1>{t("Ваша песочница.")}</h1><p>{options.length ? t("Выберите язык. У каждой среды свой код и настоящий результат выполнения.") : t("Вы ещё не выбрали языки для практики. Добавьте интересы в настройках или явно откройте прежнюю веб-среду.")}</p><a className="subtle-link" href="#/settings">{t("Изменить языки")}<ArrowRight size={15} /></a></header>
      <div className="playground-choices">{navigation.map((option) => <a className="playground-choice" data-motion-item key={option.id} href={'#/playground/' + option.id}>
        {option.id === 'web' ? <PanelsTopLeft size={24} /> : <LanguageIcon languageId={option.id} />}<span className="choice-status">{option.executorId ? t("Доступно") : t("В разработке")}</span><h2>{option.title}</h2><p>{option.description}</p><span className="subtle-link">{option.executorId ? t("Открыть среду") : t("Посмотреть статус")}<ArrowRight size={15} /></span>
      </a>)}</div>
    </div> : active.executorId === 'pyodide' ? <PythonWorkspace key="python-playground" id="playground" starter={pythonPlaygroundStarter} />
      : active.executorId === 'browser-web' ? <Workspace key={active.id} id={active.id === 'web' ? 'playground' : 'playground:' + active.id} starter={playgroundStarter} mode={active.id === 'javascript' ? 'javascript' : undefined} />
      : sourceFormats[active.id] ? <SourceDraftWorkspace key={active.id} languageId={active.id} title={active.title} />
      : <section className="course-page"><div className="page-intro"><p className="eyebrow">{t("В РАЗРАБОТКЕ")}</p><h1>{active.title}</h1><p>{t("Исполнитель этого языка пока не готов. Другой язык не запускается вместо него.")}</p><a href="#/settings" className="subtle-link">{t("Изменить предпочтения")}<ArrowRight size={15} /></a></div></section>}
  </div>;
}
