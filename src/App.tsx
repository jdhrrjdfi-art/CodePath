import './dynamic.css';
import { DynamicLearning } from './pages/DynamicLearning';
import { PersonalProgram } from './pages/PersonalProgram';
import { ProgramPractice } from './pages/ProgramPractice';
import { SkillPath } from './pages/SkillPath';
import { Knowledge } from './pages/Knowledge';
import { useEffect, useState } from 'react';
import { Shell } from './components/Shell';
import { Loading, Button } from './components/ui';
import { Playground } from './pages/Playground';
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

function Application() {
  const [hash, setHash] = useState(window.location.hash);
  const { ready, selectCourse, profile, storageSessionIssue } = useLearning();
  useEffect(() => {
    const changed = () => { setHash(window.location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const [, route, segment, courseId, stepIndex, programMode] = hash.split('?')[0].replace('#', '').split('/');
  const lessonId = segment === 'courses' ? undefined : segment;
  const page = pageFromRoute(route);
  const lesson = page === 'learn' && lessonId ? getLesson(lessonId) : undefined;
  const course = page === 'learn' && segment === 'courses' && courseId ? getCourse(courseId) : undefined;
  const onboarding = ready && page === 'home' && (route === 'onboarding' || needsOnboarding(profile));
  useEffect(() => {
    if (ready && !storageSessionIssue && page === 'learn') {
      const selected = lesson?.courseId ?? course?.id;
      if (selected) selectCourse(selected);
    }
  }, [ready, storageSessionIssue, page, lesson, course, selectCourse]);
  useEffect(() => { document.title = `${lesson?.title ?? course?.title ?? ({ home: 'Главная', learn: 'Мой путь', playground: 'Песочница', progress: 'Прогресс', settings: 'Настройки' }[page])} — ${displayName}`; }, [page, lesson, course]);
  if (storageSessionIssue) return <div className="storage-session-screen"><h1>Нужно обновить приложение</h1><p role="alert">{storageSessionIssue}</p><Button onClick={() => window.location.reload()}>Обновить приложение</Button></div>;
  let content;
  if (!ready) content = <Loading />;
  else if (page === 'home') content = onboarding ? <Onboarding /> : <Home />;
  else if (page === 'learn') {
    if (route === 'studio') content = <DynamicLearning programId={segment} nodeId={courseId} />;
    else if (route === 'program') content = courseId ? <ProgramPractice key={segment + ':' + courseId + ':' + stepIndex} reference={{languageId:segment ?? '', revisionId:courseId, stepIndex:/^\d+$/.test(stepIndex ?? '') ? Number(stepIndex) : -1}} mode={programMode} /> : <PersonalProgram key={segment} languageId={segment ?? ''} />;
    else if (route === 'skills') content = <SkillPath languageId={segment ?? ''} />;
    else if (!segment) content = <Course />;
    else if (course) content = <CourseDetails course={course} />;
    else if (lesson) content = <LessonScreen key={lesson.id} lesson={lesson} mode={courseId} />;
    else content = <div className="not-found"><h1>{segment === 'courses' ? 'Курс не найден.' : 'Занятие не найдено.'}</h1><p>Выберите доступный курс в каталоге.</p><Button onClick={() => window.location.hash = '/learn'}>Открыть мой путь</Button></div>;
  } else if (page === 'playground') content = <Playground selection={segment} />;
  else if (page === 'progress') content = route === 'knowledge' ? <Knowledge /> : <Progress />;
  else content = <Settings />;
  return !ready ? <div className="app-loading">{content}</div> : onboarding ? content : <Shell page={page} routeKey={hash}>{content}</Shell>;
}
export default function App() { return <LearningProvider><ApplicationBackground /><GenerationProvider><GuidedLearningDriver /><Application /></GenerationProvider></LearningProvider>; }
