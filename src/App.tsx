import { t } from "./i18n/locale";
import { ArrowLeft } from 'lucide-react';
import './dynamic.css';
import { useInterfaceLanguage } from './i18n/locale';
import { DynamicLearning } from './pages/DynamicLearning';
import { PreparedCourse } from './pages/PreparedCourse';
import { NativeLesson } from './pages/NativeLesson';
import { isAndroidPreview, isAndroidSharedServer } from './platform/environment';
import { PersonalProgram } from './pages/PersonalProgram';
import { ProgramPractice } from './pages/ProgramPractice';
import { SkillPath } from './pages/SkillPath';
import { Knowledge } from './pages/Knowledge';
import { useEffect, useState } from 'react';
import { Shell } from './components/Shell';
import { AndroidUpdateProvider } from './components/AndroidUpdateControls';
import { Loading, Button } from './components/ui';
import { Playground } from './pages/Playground';
import { ScreenStudio } from './pages/ScreenStudio';
import { Home } from './pages/Home';
import { Course } from './pages/Course';
import { CourseDetails } from './pages/CourseDetails';
import { LessonScreen } from './components/LessonScreen';
import { Progress } from './pages/Progress';
import { Settings } from './pages/Settings';
import { getCourse, getLesson } from './content/catalog';
import { LearningProvider, useLearning } from './state/learning-context';
import { GenerationProvider } from './state/generation-context';
import { GuidedLearningDriver } from './components/GuidedLearning';
import { pageFromRoute } from './learning/navigation';
import { needsOnboarding } from './learning/preferences';
import { Onboarding } from './pages/Onboarding';
import { displayName } from '../package.json';
import { ApplicationBackground } from './components/ApplicationBackground';
import { AccountProvider } from './accounts/account-context';

function Application() {
  const language = useInterfaceLanguage();
  const [hash, setHash] = useState(window.location.hash);
  const { ready, selectCourse, profile, storageSessionIssue, storageError } = useLearning();
  useEffect(() => {
    const changed = () => { setHash(window.location.hash); window.scrollTo({top:0,behavior:"instant"}); };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const [, route, segment, courseId, stepIndex, programMode] = hash.split('?')[0].replace('#', '').split('/');
  const lessonId = segment === 'courses' ? undefined : segment;
  const page = pageFromRoute(route);
  const lesson = page === 'learn' && lessonId ? getLesson(lessonId) : undefined;
  const course = page === 'learn' && segment === 'courses' && courseId ? getCourse(courseId) : undefined;
  const onboarding = ready && page === 'home' && (route === 'onboarding' || needsOnboarding(profile));
  const onboardingSettings = page === 'settings' && (new URLSearchParams(hash.split('?')[1] ?? '').get('from') === 'onboarding' || needsOnboarding(profile));
  useEffect(() => {
    if (ready && !storageSessionIssue && page === 'learn') {
      const selected = lesson?.courseId ?? course?.id;
      if (selected) selectCourse(selected);
    }
  }, [ready, storageSessionIssue, page, lesson, course, selectCourse]);
  useEffect(() => { document.title = `${lesson?.title ?? course?.title ?? ({ home: t("Главная"), learn: t("Мой путь"), playground: t("Песочница"), progress: t("Прогресс"), settings: t("Настройки") }[page])} | ${displayName}`; }, [page, lesson, course, language]);
  if (storageSessionIssue) return <div className="storage-session-screen"><h1>{t("Нужно обновить приложение")}</h1><p role="alert">{storageSessionIssue}</p><Button onClick={() => window.location.reload()}>{t("Обновить приложение")}</Button></div>;
  let content;
  if (!ready) content = <Loading />;
  else if (page === 'home') content = onboarding ? <Onboarding key={/[?&](?:preview|step)=ai(?:&|$)/.test(hash) ? 'ai-setup' : 'setup'} /> : <Home />;
  else if (page === 'learn') {
    if (route === 'learn' && segment === 'device-lesson' && isAndroidPreview() && !isAndroidSharedServer()) {
      const params = new URLSearchParams(hash.split('?')[1] ?? '');
      const topic = params.get('topic')?.trim().slice(0, 120) ?? '';
      const subject = params.get('subject')?.slice(0, 170) ?? '';
      content = <NativeLesson key={subject || topic} topic={topic} subject={subject} />;
    }
    else if (route === 'prepared') content = <PreparedCourse courseId={segment} nodeId={courseId}/>;
    else if (route === 'screens') content = <ScreenStudio key={segment ?? 'library'} screenId={segment} />;
    else if (route === 'studio') content = <DynamicLearning programId={segment} nodeId={courseId} />;
    else if (route === 'program') content = courseId ? <ProgramPractice key={segment + ':' + courseId + ':' + stepIndex} reference={{languageId:segment ?? '', revisionId:courseId, stepIndex:/^\d+$/.test(stepIndex ?? '') ? Number(stepIndex) : -1}} mode={programMode} /> : <PersonalProgram key={segment} languageId={segment ?? ''} />;
    else if (route === 'skills') content = <SkillPath languageId={segment ?? ''} />;
    else if (!segment) content = <Course />;
    else if (course) content = <CourseDetails course={course} />;
    else if (lesson) content = <LessonScreen key={lesson.id} lesson={lesson} mode={courseId} />;
    else content = <div className="not-found"><h1>{segment === 'courses' ? t("Курс не найден.") : t("Занятие не найдено.")}</h1><p>{t("Выберите доступный курс в каталоге.")}</p><Button onClick={() => window.location.hash = '/learn'}>{t("Открыть мой путь")}</Button></div>;
  } else if (page === 'playground') content = <Playground selection={segment} />;
  else if (page === 'progress') content = route === 'knowledge' ? <Knowledge /> : <Progress />;
  else content = <Settings initialSetup={onboardingSettings} />;
  if (ready && onboardingSettings) return <div className="setup-screen setup-settings-screen"><header className="setup-settings-header"><a className="button button-secondary" href="#/onboarding" aria-label={t('Назад')} title={t('Назад')}><ArrowLeft size={22} aria-hidden="true" /></a></header>{storageError && <div className="setup-storage-error" role="alert">{storageError}</div>}<main className="setup-settings-layout" id="main">{content}</main></div>;
  return <>
    <GuidedLearningDriver programId={route === 'studio' ? segment : undefined} />
    {!ready ? <div className="app-loading">{content}</div> : onboarding ? content : <Shell page={page} routeKey={hash}>{content}</Shell>}
  </>;
}
export default function App() { return <LearningProvider><AccountProvider><ApplicationBackground /><GenerationProvider><AndroidUpdateProvider><Application /></AndroidUpdateProvider></GenerationProvider></AccountProvider></LearningProvider>; }
