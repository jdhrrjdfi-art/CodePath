import { AndroidTesterAccess } from '../components/AndroidUpdateControls';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeft, ArrowRight, BookOpenCheck, Moon, Rocket, Settings, ShieldCheck, Sprout, Sun } from 'lucide-react';
import type { OnboardingDraft } from '../domain/preferences';
import { restoreOnboardingDraft } from '../learning/preferences';
import { useSurfaceMotion } from '../appearance/motion';
import { InterestPicker } from '../components/InterestPicker';
import { goalDraft, goalFromDraft } from '../components/DailyGoalPicker';
import { Button, Logo } from '../components/ui';
import { useLearning } from '../state/learning-context';
import { chosenInterests } from '../content/supplementary-courses';
import { AiSettings } from '../components/AiSettings';
import { LanguageGroupChoices } from '../components/LanguageGroupChoices';

export function Onboarding() {
  const parameters = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const preview = parameters.get('step') === 'ai' || parameters.get('preview') === 'ai';
  const { profile, finishOnboarding, updateSettings, saveOnboardingDraft, storageError } = useLearning();
  const [connected, setConnected] = useState(false);
  const [welcome, setWelcome] = useState(() => !preview && !profile.onboardingDraft && profile.learningPreferences?.onboarding === null);
  const [welcomePhrase,setWelcomePhrase]=useState(()=>new Date().getDay()%3);
  useEffect(()=>{if(!welcome)return;const timer=window.setInterval(()=>setWelcomePhrase(value=>(value+1)%3),5200);return()=>window.clearInterval(timer);},[welcome]);
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    const restored = preview ? undefined : restoreOnboardingDraft(profile.onboardingDraft);
    return { ...(restored ?? { version: 1, step: 'groups', goal: goalDraft(profile.learningPreferences?.dailyGoal), level: profile.learningPreferences?.experience ?? 'beginner' }),
      ...(preview ? { step: 'ai' as const } : restored?.step === 'goal' || restored?.step === 'tips' ? { step: 'ai' as const } : {}),
      ai: undefined,
      interests: chosenInterests(restored?.interests ?? profile.learningPreferences?.interests ?? []) };
  });
  const { interests, step } = draft;
  const steps = ['groups', 'interests', 'ai'];
  const stepIndex = steps.indexOf(step);
  const transitionDocument = document as Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };
  const supportsStepSnapshot = typeof transitionDocument.startViewTransition === 'function';
  const [stepDirection, setStepDirection] = useState<'forward' | 'back'>('forward');
  const [error, setError] = useState<string | null>(null);
  const surface = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  useSurfaceMotion(surface, step, stepDirection === 'forward' ? 'onboarding-forward' : 'onboarding-back', !supportsStepSnapshot);
  useSurfaceMotion(heading, step, 'reveal');
  useEffect(() => { heading.current?.focus(); window.scrollTo(0, 0); }, [step]);
  function change(next: OnboardingDraft, direction?: 'forward' | 'back') {
    const stepChanged = next.step !== draft.step;
    const directionForStep = direction ?? (steps.indexOf(next.step) > stepIndex ? 'forward' : 'back');
    const apply = () => { setDraft(next); setError(null); };
    if (stepChanged && supportsStepSnapshot && document.documentElement.dataset.motion === 'on' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const root = document.documentElement;
      root.dataset.onboardingDirection = directionForStep;
      const transitionId = String((Number(root.dataset.onboardingTransitionId) || 0) + 1);
      root.dataset.onboardingTransitionId = transitionId;
      try {
        const transition = transitionDocument.startViewTransition!(() => flushSync(() => { setStepDirection(directionForStep); apply(); }));
        const clearDirection = () => {
          if (root.dataset.onboardingTransitionId === transitionId) {
            delete root.dataset.onboardingDirection;
            delete root.dataset.onboardingTransitionId;
          }
        };
        void transition.finished.then(clearDirection, clearDirection);
      } catch {
        setStepDirection(directionForStep); apply();
        delete root.dataset.onboardingDirection;
        delete root.dataset.onboardingTransitionId;
      }
    } else {
      if (stepChanged) setStepDirection(directionForStep);
      apply();
    }
    if (!preview) saveOnboardingDraft(next);
  }
  function finish() {
    if (preview) { window.location.hash = '/'; return; }
    try { finishOnboarding(interests, goalFromDraft(draft.goal)); window.location.hash = '/'; }
    catch (problem) { setError(problem instanceof Error ? problem.message : t("Не удалось сохранить настройки")); }
  }
  if (welcome) {
    const messages = [t('Здесь можно начать с нуля и двигаться в своём ритме.'), t('Короткие занятия, настоящая практика и сохранённый прогресс.'), t('Выбери направление — CodePath поможет сделать первый понятный шаг.')];
    const message = messages[welcomePhrase];
    return <div className="setup-screen onboarding-welcome"><header className="setup-header"><div className="setup-header-actions"><LanguageSwitch/></div></header><main className="onboarding-welcome-main"><p className="eyebrow">{t('Добро пожаловать в CodePath')}</p><h1><AnimatedTitle text={t('Научиться программировать — реально. Начнём с того, что интересно тебе.')} /></h1><p key={welcomePhrase} className="onboarding-welcome-phrase">{message}</p><Button type="button" onClick={()=>setWelcome(false)}>{t('Начать настройку')}<ArrowRight size={16}/></Button></main></div>;
  }
  return <div className="setup-screen">
    <a className="setup-skip-link" href="#setup-main" onClick={event => { event.preventDefault(); document.getElementById('setup-main')?.focus(); }}>{t("К выбору направлений")}</a>
    <header className="setup-header"><Logo compact accentPath />
      <div className="setup-header-actions"><button data-palette-control className="icon-button" type="button" aria-label={profile.settings.theme === 'dark' ? t("Включить светлую тему") : t("Включить тёмную тему")} onClick={() => updateSettings({ theme: profile.settings.theme === 'dark' ? 'light' : 'dark' })}>{profile.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><LanguageSwitch /></div>
    </header>
    {storageError && <div className="setup-storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
    <main id="setup-main" tabIndex={-1} className="setup-main" data-step={step}>
      <div className="setup-intro">
        <p className="eyebrow setup-kicker">{t("Добро пожаловать в CodePath")}</p>
        <h1 ref={heading} tabIndex={-1}><AnimatedTitle text={step === 'groups' ? t("Что хочешь освоить?") : step === 'interests' ? t('Какие языки изучать?') : t('Как подключим помощника?')} /></h1>
        <AndroidTesterAccess />
      </div>
      <div className="setup-surface" ref={surface}>
        {step !== 'ai' && <div className="setup-stage-label"><span className="setup-step-count" role="status">{t("Шаг ")}{stepIndex + 1}{t(" из ")}{steps.length}</span><div className="onboarding-progress-track" role="progressbar" aria-label={t('Прогресс настройки')} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={stepIndex + 1} aria-valuetext={`${t("Шаг ")}${stepIndex + 1}${t(" из ")}${steps.length}`}><span style={{ transform: `scaleX(${(stepIndex + 1) / steps.length})` }} /></div></div>}
        <div id="onboarding-form">
          {step === 'groups' && <LanguageGroupChoices selectedGroupId={draft.groupId} onChoose={id => change({ ...draft, groupId: draft.groupId === id ? undefined : id })} />}
          {step === 'interests' && <div className="onboarding-interests-step"><InterestPicker groupId={draft.groupId ?? 'all'} variant="onboarding" selected={interests} onChange={interests => change({ ...draft, interests })} /><fieldset className="experience-picker" data-motion-item><legend>{t('Твой текущий уровень')}</legend><div role="radiogroup" aria-label={t('Твой текущий уровень')}>{[
            {id:'beginner' as const,label:t('Начинаю с нуля'),icon:Sprout},
            {id:'familiar' as const,label:t('Уже знаком с основами'),icon:BookOpenCheck},
            {id:'experienced' as const,label:t('Есть опыт, хочу расти'),icon:Rocket},
          ].map(({id,label,icon:Icon})=><button key={id} type="button" role="radio" aria-checked={(draft.level??'beginner')===id} onClick={()=>change({...draft,level:id})}><Icon size={20} aria-hidden="true"/><span>{label}</span><span className="choice-switch" aria-hidden="true" data-checked={(draft.level??'beginner')===id||undefined}><span/></span></button>)}</div></fieldset></div>}
          {step === 'ai' && <><AiSettings onboarding onConnectionChange={setConnected} />{!connected && <p className="onboarding-ai-required" role="status">{t('Подключи ИИ, чтобы завершить настройку. Выбери способ выше и нажми «Подключить».')}</p>}</>}
          {error && <p role="alert" className="preference-error">{error}</p>}
        </div>
      </div>
    </main>
    <div className="setup-actions"><div className="setup-utilities"><a className="setup-settings-link" href="#/settings?from=onboarding"><Settings size={18} aria-hidden="true" />{t('Настройки')}</a><GoogleAccountPanel /></div><div className="setup-actions-inner" data-step={step}>
      {step !== 'groups' && <Button variant="ghost" type="button" onClick={() => change({ ...draft, step: step === 'ai' ? 'interests' : 'groups', ai: undefined }, 'back')}><ArrowLeft size={16} />{t('Назад')}</Button>}
      <Button type="button" disabled={step === 'interests' && interests.length===0 || step === 'ai' && !connected} onClick={() => step === 'ai' ? finish() : change({ ...draft, ai: undefined, step: step === 'groups' ? 'interests' : 'ai' })}>{step === 'ai' ? t('Завершить настройку') : t('Продолжить')}<ArrowRight size={16} /></Button>
    </div></div>
  </div>;
}
