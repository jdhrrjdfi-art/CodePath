import { t } from "./i18n/locale";
import { X } from 'lucide-react';
import './styles/dynamic-learning.css';
import { useInterfaceLanguage } from './i18n/locale';
import { DynamicLearning } from './pages/DynamicLearning';
import { PreparedCourse } from './pages/PreparedCourse';
import { NativeLesson } from './pages/NativeLesson';
import { isAndroidPreview, isAndroidSharedServer, isLocalAccountDemo } from './platform/environment';
import { PersonalProgram } from './pages/PersonalProgram';
import { ProgramPractice } from './pages/ProgramPractice';
import { SkillPath } from './pages/SkillPath';
import { Knowledge } from './pages/Knowledge';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { watchTutorStatus } from './ai/client';
import { Shell } from './components/Shell';
import { GoogleAccountPanel } from './components/GoogleAccountPanel';
import {FeedbackButton} from './components/FeedbackButton';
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
import { Onboarding, replaceSetupPanel } from './pages/Onboarding';
import { displayName } from '../package.json';
import { ApplicationBackground } from './components/ApplicationBackground';
import { AccountProvider } from './accounts/account-context';
import { StartupExperience } from './components/StartupExperience';

function Application() {
  useInterfaceLanguage();
  const [hash, setHash] = useState(window.location.hash);
  const { ready, selectCourse, profile, storageSessionIssue, storageError } = useLearning();
  const preview = new URLSearchParams(window.location.search).get('preview');
  const startupPreview = preview === 'startup';
  const homePreview = preview === 'home' && isLocalAccountDemo();
  const startupMinimal = profile.settings.appearance?.motionLevel === 'minimal';
  const [startupPhase, setStartupPhase] = useState<'hidden' | 'opening' | 'leaving'>('hidden');
  const startupDone = useRef(false);
  const [introDuration, setIntroDuration] = useState(3200);
  useEffect(() => {
    const changed = (event:HashChangeEvent) => {
      const path = (url:string) => new URL(url || location.href).hash.split('?')[0];
      setHash(window.location.hash);
      // Section links within settings have their own reveal and focus target.
      if(!document.querySelector('html[data-platform=android-preview] .app-shell') && path(event.oldURL)!==path(event.newURL))window.scrollTo({top:0,behavior:'instant'});
    };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const [, route, segment, courseId, stepIndex, programMode] = hash.split('?')[0].replace('#', '').split('/');
  const lessonId = segment === 'courses' ? undefined : segment;
  const page = pageFromRoute(route);
  const lesson = page === 'learn' && lessonId ? getLesson(lessonId) : undefined;
  const course = page === 'learn' && segment === 'courses' && courseId ? getCourse(courseId) : undefined;
  const setupRequired = !homePreview && needsOnboarding(profile);
  const onboarding = ready && page === 'home' && (route === 'onboarding' || setupRequired);
  const onboardingSettings = page === 'settings' && (new URLSearchParams(hash.split('?')[1] ?? '').get('from') === 'onboarding' || setupRequired);
  useEffect(() => {
    if (ready && !storageSessionIssue && page === 'learn') {
      const selected = lesson?.courseId;
      if (selected) selectCourse(selected);
    }
  }, [ready, storageSessionIssue, page, lesson, course, selectCourse]);
  useEffect(() => { document.title = displayName; }, []);
  useLayoutEffect(() => {
    if (!ready || startupDone.current) return;
    startupDone.current = true;
    if (import.meta.env.MODE === 'e2e' && !startupPreview) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || profile.settings.appearance?.motion === false;
    if (reduced) return;
    let seen = false;
    try { seen = localStorage.getItem('codepath.startup-intro.v1') === '1'; } catch { /* Preserve the intro when storage is unavailable. */ }
    if (!startupPreview && seen) return;
    setStartupPhase('opening');
    const duration = getComputedStyle(document.documentElement).getPropertyValue('--enter-duration').trim();
    const beat = Number.parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000) || 220;
    setIntroDuration(startupMinimal ? 420 : Math.max(5600, Math.min(8600, beat * 33)));
  }, [ready, startupPreview, startupMinimal]);
  useEffect(() => {
    if (startupPhase === 'hidden') return;
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const close = () => {
      setStartupPhase('hidden');
      if (!startupPreview) { try { localStorage.setItem('codepath.startup-intro.v1', '1'); } catch { /* Optional. */ } }
    };
    const stop = () => { if (preference.matches || profile.settings.appearance?.motion === false) close(); };
    const leave = () => setStartupPhase('leaving');
    const opening = startupPhase === 'opening';
    const timer = window.setTimeout(opening ? leave : close, introDuration * (opening ? .89 : .11));
    stop();
    preference.addEventListener('change', stop);
    return () => { clearTimeout(timer); preference.removeEventListener('change', stop); };
  }, [startupPhase, introDuration, startupPreview, profile.settings.appearance?.motion]);
  if (storageSessionIssue) return <div className="storage-session-screen"><h1>{t("Хранилище временно недоступно")}</h1><p role="alert">{storageSessionIssue}</p><Button onClick={() => window.location.reload()}>{t("Обновить приложение")}</Button></div>;
  let content;
  if (!ready) content = <Loading />;
  else if (page === 'home') content = onboarding ? <Onboarding key={/[?&](?:preview|step)=ai(?:&|$)/.test(hash) ? 'ai-setup' : hash.includes('welcome=1') ? 'welcome' : 'setup'} /> : <Home previewDraft={homePreview && needsOnboarding(profile)} />;
  else if (page === 'learn') {
    if (route === 'learn' && segment === 'device-lesson' && isAndroidPreview() && !isAndroidSharedServer()) {
      const params = new URLSearchParams(hash.split('?')[1] ?? '');
      const topic = params.get('topic')?.trim().slice(0, 120) ?? '';
      const subject = params.get('subject')?.slice(0, 170) ?? '';
      content = <NativeLesson key={subject || topic} topic={topic} subject={subject} />;
    }
    else if (route === 'prepared') content = <PreparedCourse courseId={segment} nodeId={courseId} mode={stepIndex}/>;
    else if (route === 'screens') content = <ScreenStudio key={segment ?? 'library'} screenId={segment} />;
    else if (route === 'studio') content = <DynamicLearning programId={segment} nodeId={courseId} mode={stepIndex} />;
    else if (route === 'program') content = courseId ? <ProgramPractice key={segment + ':' + courseId + ':' + stepIndex} reference={{languageId:segment ?? '', revisionId:courseId, stepIndex:/^\d+$/.test(stepIndex ?? '') ? Number(stepIndex) : -1}} mode={programMode} /> : <PersonalProgram key={segment} languageId={segment ?? ''} />;
    else if (route === 'skills') content = <SkillPath languageId={segment ?? ''} />;
    else if (!segment) content = <Course />;
    else if (course) content = <CourseDetails course={course} />;
    else if (lesson) content = <LessonScreen key={lesson.id} lesson={lesson} mode={courseId} />;
    else content = <div className="not-found"><h1>{segment === 'courses' ? t("Курс не найден.") : t("Занятие не найдено.")}</h1><p>{t("Выберите доступный курс в каталоге.")}</p><Button onClick={() => window.location.hash = '/learn'}>{t("Открыть мой путь")}</Button></div>;
  } else if (page === 'playground') content = <Playground selection={segment} />;
  else if (page === 'progress') content = route === 'knowledge' ? <Knowledge /> : <Progress />;
  else content = <Settings initialSetup={onboardingSettings} />;
  const activity = page === 'learn' && (lesson || route === 'prepared' || route === 'studio' ||
    route === 'skills' || route === 'program' || route === 'screens');
  if (ready && activity) {
    const enabled = Boolean(profile.aiConsent?.enabled && profile.aiSetup?.mode !== 'none');
    content = <ConnectedLesson key={hash + String(enabled) + (profile.settings.cloudSyncAccountId ?? '')}
      enabled={enabled}>{content}</ConnectedLesson>;
  }
  if (ready && onboardingSettings) return <>
    <div style={{ display: 'contents' }} inert={startupPhase !== 'hidden' || undefined} aria-hidden={startupPhase !== 'hidden' || undefined}>
      <div className="setup-screen setup-settings-screen"><header className="setup-settings-header"><a className="button button-secondary" href="#/onboarding" onClick={replaceSetupPanel} aria-label={t('Закрыть')} title={t('Закрыть')}><X size={22} aria-hidden="true" /></a><GoogleAccountPanel profileAccess /></header>{storageError && <div className="setup-storage-error" role="alert">{storageError}</div>}<main className="setup-settings-layout" id="main">{content}</main></div>
    </div>
    {startupPhase !== 'hidden' && <StartupExperience phase={startupPhase} minimal={startupMinimal} duration={introDuration} />}
  </>;
  return <>
    <div style={{ display: 'contents' }} inert={startupPhase !== 'hidden' || undefined} aria-hidden={startupPhase !== 'hidden' || undefined}>
      <GuidedLearningDriver programId={route === 'studio' ? segment : undefined} />
      {!ready ? <div className="app-loading">{content}</div> : onboarding ? content : <Shell page={page} routeKey={hash.split('?')[0]}>{content}</Shell>}
    </div>
    {startupPhase !== 'hidden' && <StartupExperience phase={startupPhase} minimal={startupMinimal} duration={introDuration} />}
  </>;
}
export default function App() { return <LearningProvider><AccountProvider><ApplicationBackground /><GenerationProvider><AndroidUpdateProvider><Application /><FeedbackButton/></AndroidUpdateProvider></GenerationProvider></AccountProvider></LearningProvider>; }

function ConnectedLesson({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<'checking' | 'ready' | 'offline'>(enabled ? 'checking' : 'offline');
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => { controller.abort(); setState('offline'); }, 15000);
    void watchTutorStatus(status => {
      if (status.state === 'model-loading') return;
      window.clearTimeout(timeout);
      setState(status.available && status.session ? 'ready' : 'offline');
    }, controller.signal).catch(() => {
      window.clearTimeout(timeout);
      if (!controller.signal.aborted) setState('offline');
    });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [enabled, attempt]);
  if (state === 'ready') return children;
  if (state === 'checking') return <Loading />;
  return <section className="course-page"><div className="panel empty-state">
    <h1>{t('Подключи ИИ, чтобы начать занятие')}</h1>
    <div className="action-group">
      {enabled && <Button onClick={() => { setState('checking'); retry(value => value + 1); }}>{t('Проверить снова')}</Button>}
      <a className="button button-secondary" href="#/settings?section=ai">{t('Настройки ИИ')}</a>
    </div>
  </div></section>;
}
