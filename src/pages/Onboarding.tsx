import { AndroidTesterAccess } from '../components/AndroidUpdateControls';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, Moon, Settings, ShieldCheck, Sun } from 'lucide-react';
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
import { useAccounts } from '../accounts/account-context';

export function Onboarding() {
  const parameters = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const welcomeAfterLogout = parameters.get('welcome') === '1';
  const preview = parameters.get('step') === 'ai' || parameters.get('preview') === 'ai';
  const { profile, saveAiSetup, finishOnboarding, updateSettings, saveOnboardingDraft, storageError, saveState } = useLearning();
  const { user } = useAccounts();
  const [connected, setConnected] = useState(false);
  const [welcome, setWelcome] = useState(() => !user && (welcomeAfterLogout || (!preview && !profile.onboardingDraft && profile.learningPreferences?.onboarding === null)));
  useEffect(() => { if (user) setWelcome(false); }, [user]);
  useEffect(() => {
    if (welcomeAfterLogout) history.replaceState(history.state, '', '#/onboarding');
  }, [welcomeAfterLogout]);
  useEffect(()=>{
    const root=document.documentElement;
    if(welcome)root.dataset.welcomeScene='true';else delete root.dataset.welcomeScene;
    return()=>{delete root.dataset.welcomeScene;};
  },[welcome]);
  const welcomePhrase=new Date().getDay()%3;
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    const restored = preview || welcomeAfterLogout ? undefined : restoreOnboardingDraft(profile.onboardingDraft);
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
  const advancing = useRef(false);
  const [stepSaving, setStepSaving] = useState(false);
  const draftPending = !preview && (stepSaving || saveState === 'saving');
  const draftStatus = preview ? '' : draftPending ? t('Сохраняем…') :
    profile.onboardingDraft && saveState === 'saved' ? t('Все изменения сохранены') : '';

  function change(next: OnboardingDraft, direction?: 'forward' | 'back') {
    if (advancing.current) return;
    const stepChanged = next.step !== draft.step;
    const directionForStep = direction ?? (steps.indexOf(next.step) > stepIndex ? 'forward' : 'back');
    const apply = () => {
      if (stepChanged) {
        advancing.current = false;
        setStepSaving(false);
      }
      setDraft(next);
      setError(null);
    };
    const present = () => {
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
    };
    if (preview || !stepChanged) {
      if (!preview) void saveOnboardingDraft(next);
      present();
      return;
    }
    // Keep individual choices responsive, but don't present a resumed step
    // before its IndexedDB transaction settles. Storage failures keep the
    // existing in-memory flow, with no misleading saved indicator.
    advancing.current = true;
    setStepSaving(true);
    void Promise.resolve().then(() => saveOnboardingDraft(next)).then(() => {
      if (surface.current?.isConnected) present();
    }).catch((problem) => {
      if (!surface.current?.isConnected) return;
      advancing.current = false;
      setStepSaving(false);
      setError(problem instanceof Error ? problem.message : t('Не удалось сохранить настройки'));
    });
  }
  const finishing = useRef(false);
  async function finish() {
    if (finishing.current) return;
    if (preview) { window.location.hash = '/'; return; }
    finishing.current = true;
    try {
      if (!profile.aiSetup && connected) await saveAiSetup({mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:'auto',apiBase:'',accountId:''}},false);
    } catch (problem) {
      finishing.current = false;
      setError(problem instanceof Error ? problem.message : t('Не удалось сохранить настройки'));
      return;
    }
    const enterHome = () => {
      try { finishOnboarding(interests, goalFromDraft(draft.goal)); window.location.hash = '/'; }
      catch (problem) { finishing.current = false; setError(problem instanceof Error ? problem.message : t("Не удалось сохранить настройки")); }
    };
    const root = document.documentElement;
    if (!supportsStepSnapshot || root.dataset.motion !== 'on' || root.dataset.motionLevel === 'minimal'
      || matchMedia('(prefers-reduced-motion: reduce)').matches) return enterHome();
    if (root.dataset.enteringHome) return;
    root.dataset.enteringHome = 'true';
    const clear = () => { delete root.dataset.enteringHome; };
    try {
      const transition = transitionDocument.startViewTransition!(() => flushSync(enterHome));
      void transition.finished.then(clear, clear);
    } catch { clear(); enterHome(); }
  }
  function beginSetup() {
    const root=document.documentElement;
    if(!supportsStepSnapshot||root.dataset.motion!=='on'||root.dataset.motionLevel==='minimal'||matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setWelcome(false); return;
    }
    root.dataset.welcomeTransition='true';
    const clear=()=>{delete root.dataset.welcomeTransition;};
    try {
      const transition=transitionDocument.startViewTransition!(()=>flushSync(()=>setWelcome(false)));
      void transition.finished.then(clear,clear);
    } catch {clear();setWelcome(false);}
  }
  if (welcome) {
    const messages = [t('Учись в своём ритме'), t('Попробуй написать первую программу'), t('Выбери интересное направление')];
    const message = messages[welcomePhrase];
    return <div className="setup-screen onboarding-welcome"><div className="welcome-space" aria-hidden="true"><span/><span/><span/></div><header className="setup-header"><div className="setup-header-actions"><LanguageSwitch/></div></header><main className="onboarding-welcome-main"><div className="welcome-emblem" aria-hidden="true"><Logo compact/></div><p className="eyebrow">{t('Добро пожаловать в CodePath')}</p><h1><AnimatedTitle text={t('С чего начнём?')} /></h1><p key={welcomePhrase} className="onboarding-welcome-phrase">{message}</p><Button type="button" onClick={beginSetup}>{t('Начать настройку')}<ArrowRight size={16}/></Button></main></div>;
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
        <p className="onboarding-ai-required" role="status" hidden={!draftStatus}>{draftStatus}</p>
        <AndroidTesterAccess />
      </div>
      <div className="setup-surface" ref={surface}>
        <div id="onboarding-form">
          {step === 'groups' && <LanguageGroupChoices selectedGroupId={draft.groupId} onChoose={id => change({ ...draft, groupId: draft.groupId === id ? undefined : id })} />}
          {step === 'interests' && <div className="onboarding-interests-step"><InterestPicker groupId={draft.groupId ?? 'all'} variant="onboarding" selected={interests} onChange={interests => change({ ...draft, interests })} /></div>}
          {step === 'ai' && <><AiSettings onboarding onConnectionChange={setConnected} /></>}
          {error && <p role="alert" className="preference-error">{error}</p>}
        </div>
      </div>
    <div className="setup-actions"><div className="setup-utilities"><a className="setup-settings-link" href="#/settings?from=onboarding" aria-label={t('Настройки')} title={t('Настройки')}><Settings size={18} aria-hidden="true" /></a><GoogleAccountPanel /></div><div className="setup-actions-inner" data-step={step}>
      <Button type="button" disabled={draftPending || step === 'interests' && interests.length===0 || step === 'ai' && !connected} onClick={() => step === 'ai' ? void finish() : change({ ...draft, ai: undefined, step: step === 'groups' ? 'interests' : 'ai' })}>{step === 'ai' ? t('Завершить настройку') : t('Продолжить')}<ArrowRight size={16} /></Button>
    </div></div>
    </main>
  </div>;
}
