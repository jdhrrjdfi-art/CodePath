import { AndroidTesterAccess } from '../components/AndroidUpdateControls';
import { CodeMonogram, WelcomeScene } from '../components/WelcomeScene';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { t } from "../i18n/locale";
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, Moon, Settings, ShieldCheck, Sun } from 'lucide-react';
import type { AiSetupChoice, OnboardingDraft } from '../domain/preferences';
import { restoreOnboardingDraft } from '../learning/preferences';
import { InterestPicker } from '../components/InterestPicker';
import { goalDraft, goalFromDraft } from '../components/DailyGoalPicker';
import { Button } from '../components/ui';
import { useLearning } from '../state/learning-context';
import { prepareLanguageIcons } from '../components/LanguageIcon';
import { chosenInterests } from '../content/supplementary-courses';
import { AiSettings } from '../components/AiSettings';
import { SetupFilm, type SetupScene } from '../components/SetupFilm';
import { LanguageGroupChoices } from '../components/LanguageGroupChoices';
import { useAccounts } from '../accounts/account-context';

const steps = ['groups', 'interests', 'ai'] as const;
type SetupStep = typeof steps[number] | 'welcome';

// The settings panel temporarily occupies the current step, without adding a detour.
export function replaceSetupPanel(event: React.MouseEvent<HTMLAnchorElement>) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !history.state?.setupStep) return;
  event.preventDefault();
  const oldURL = location.href;
  history.replaceState(history.state, '', event.currentTarget.href);
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: location.href }));
}

export function Onboarding() {
  const parameters = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const welcomeAfterLogout = parameters.get('welcome') === '1';
  const preview = parameters.get('step') === 'ai' || parameters.get('preview') === 'ai';
  const { profile, saveAiSetup, finishOnboarding, updateSettings, saveOnboardingDraft, storageError, saveState } = useLearning();
  const { user } = useAccounts();
  const [connection, setConnection] = useState<AiSetupChoice>();
  const entry = !preview && !welcomeAfterLogout && location.hash === '#/onboarding' ? history.state?.setupStep : undefined;
  const [welcome, setWelcome] = useState(() => !user && (welcomeAfterLogout || entry === 'welcome' ||
    (!entry && !preview && !profile.onboardingDraft && profile.learningPreferences?.onboarding === null)));
  useEffect(() => { if (user) setWelcome(false); }, [user]);
  useEffect(() => {
    if (welcomeAfterLogout) history.replaceState(history.state, '', '#/onboarding');
  }, [welcomeAfterLogout]);
  useEffect(()=>{
    const root=document.documentElement;
    root.dataset.welcomeScene='true';
    return()=>{delete root.dataset.welcomeScene;};
  },[]);
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    const restored = preview || welcomeAfterLogout ? undefined : restoreOnboardingDraft(profile.onboardingDraft);
    const savedStep = entry === 'welcome' ? 'groups' as const : steps.find(value => value === entry);
    return { ...(restored ?? { version: 1, step: 'groups', goal: goalDraft(profile.learningPreferences?.dailyGoal), level: profile.learningPreferences?.experience ?? 'beginner' }),
      ...(preview ? { step: 'ai' as const } : savedStep ? { step: savedStep } :
        restored?.step === 'goal' || restored?.step === 'tips' ? { step: 'ai' as const } : {}),
      ai: undefined,
      interests: chosenInterests(restored?.interests ?? profile.learningPreferences?.interests ?? []) };
  });
  const { interests, step } = draft;
  const stepIndex = steps.findIndex(value => value === step);
  useEffect(() => {
    if (welcome || step !== 'groups') return;
    return prepareLanguageIcons();
  }, [welcome,step]);
  const transitionDocument = document as Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };
  const supportsStepSnapshot = typeof transitionDocument.startViewTransition === 'function';
  const [scene, setScene] = useState<SetupScene>();
  const [error, setError] = useState<string | null>(null);
  const surface = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const navigationRevision = useRef(0);
  useEffect(() => () => { delete document.documentElement.dataset.onboardingDirection; }, []);
  useLayoutEffect(() => {
    if (welcome) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step, welcome]);
  useLayoutEffect(() => {
    if (!welcome && !scene) heading.current?.focus({ preventScroll: true });
  }, [step, welcome, scene]);
  useLayoutEffect(() => {
    if (preview) return;
    if (!history.state?.setupStep) {
      // A pre-existing draft can open halfway through setup in a fresh tab.
      history.replaceState({ ...history.state, setupStep: welcome ? 'welcome' : 'groups' }, '', '#/onboarding');
      if (!welcome) {
        for (const previous of steps.slice(1, stepIndex + 1)) pushStep(previous);
      }
    }
    function traverse(event: PopStateEvent) {
      const target: SetupStep = event.state?.setupStep;
      if (!target || location.hash !== '#/onboarding') return;
      // A second browser click can arrive before the film reveals the next step.
      navigationRevision.current++;
      advancing.current = false;
      finishing.current = false;
      setStepSaving(false);
      setScene(undefined);
      delete document.documentElement.dataset.onboardingDirection;
      setError(null);
      if (target === 'welcome') {
        setWelcome(!user);
        setDraft({ ...draft, step: 'groups' });
        return;
      }
      if (!steps.includes(target)) return;
      setWelcome(false);
      const next = { ...draft, step: target };
      setDraft(next);
      saveOnboardingDraft(next);
    }
    window.addEventListener('popstate', traverse);
    return () => window.removeEventListener('popstate', traverse);
  }, [draft, preview, saveOnboardingDraft, stepIndex, user, welcome]);

  function pushStep(target: SetupStep) {
    if (!preview) history.pushState({ ...history.state, setupStep: target }, '', '#/onboarding');
  }

  const advancing = useRef(false);
  const [stepSaving, setStepSaving] = useState(false);
  const draftPending = !preview && (stepSaving || saveState === 'saving');
  const draftStatus = preview ? '' : draftPending ? t('Сохраняем…') :
    profile.onboardingDraft && saveState === 'saved' ? t('Все изменения сохранены') : '';

  function change(next: OnboardingDraft, direction?: 'forward' | 'back') {
    if (scene || advancing.current) return;
    const stepChanged = next.step !== draft.step;
    const present = () => {
      advancing.current = false;
      setStepSaving(false);
      const target = steps.find(value => value === next.step);
      if (stepChanged && target) pushStep(target);
      const directionForStep = direction ?? (target && steps.indexOf(target) > stepIndex ? 'forward' : 'back');
      const apply = () => { setDraft(next); setError(null); };
      if (stepChanged && typeof Element.prototype.animate === 'function' && document.documentElement.dataset.motionLevel !== 'minimal' && document.documentElement.dataset.motion === 'on' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const root = document.documentElement;
        const origin = surface.current?.querySelector<HTMLElement>(
          '.language-group-card[aria-pressed=true],.interest-option[aria-pressed=true]'
        ) ?? surface.current?.querySelector<HTMLElement>('.chosen-custom-languages button,.preferences-course[aria-pressed=true]');
        const title = origin?.querySelector('strong')?.textContent ?? origin?.getAttribute('aria-label') ?? 'CodePath';
        const film = step === 'groups'
          ? {kind: draft.groupId ?? 'web', title}
          : {kind:'language', title, language:title.toLowerCase()};
        root.dataset.onboardingDirection = directionForStep;
        setScene({
          ...film, origin: origin?.getBoundingClientRect(), reveal: apply,
          finish: () => { delete root.dataset.onboardingDirection; setScene(undefined); }
        });
      } else {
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
    const revision = navigationRevision.current;
    advancing.current = true;
    setStepSaving(true);
    void Promise.resolve().then(() => saveOnboardingDraft(next)).then(() => {
      if (revision === navigationRevision.current && surface.current?.isConnected) present();
    }).catch((problem) => {
      if (revision !== navigationRevision.current || !surface.current?.isConnected) return;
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
    // Saving a connection can outlive this step (Back, settings, or unmount).
    // The old click must not discard an editable draft or route the new screen home.
    const revision = navigationRevision.current;
    const stillHere = () => revision === navigationRevision.current && !!surface.current?.isConnected;
    try {
      if (!connection) { finishing.current = false; return; }
      if (connection !== profile.aiSetup) await saveAiSetup(connection, false);
    } catch (problem) {
      if (!stillHere()) return;
      finishing.current = false;
      setError(problem instanceof Error ? problem.message : t('Не удалось сохранить настройки'));
      return;
    }
    if (!stillHere()) return;
    const enterHome = () => {
      if (!stillHere()) return;
      window.scrollTo({ top: 0, behavior: 'instant' });
      try { finishOnboarding(interests, goalFromDraft(draft.goal)); window.location.hash = '/'; }
      catch (problem) { finishing.current = false; setError(problem instanceof Error ? problem.message : t("Не удалось сохранить настройки")); }
    };
    const root = document.documentElement;
    if (!supportsStepSnapshot || root.dataset.motion !== 'on' || root.dataset.motionLevel === 'minimal'
      || matchMedia('(prefers-reduced-motion: reduce)').matches) return enterHome();
    if (root.dataset.enteringHome) { finishing.current = false; return; }
    root.dataset.enteringHome = 'true';
    const clear = () => { delete root.dataset.enteringHome; };
    try {
      const transition = transitionDocument.startViewTransition!(() => flushSync(enterHome));
      void transition.finished.then(clear, clear);
    } catch { clear(); enterHome(); }
  }
  function beginSetup() {
    pushStep('groups');
    if (!preview) saveOnboardingDraft(draft);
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
  const dark = profile.settings.theme === 'dark' ||
    (profile.settings.theme === 'system' && document.documentElement.dataset.theme === 'dark');
  const controls = <div className="setup-header-actions">
    <button data-palette-control className="icon-button" type="button"
      aria-label={dark ? t("Включить светлую тему") : t("Включить тёмную тему")}
      onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
    <LanguageSwitch />
  </div>;
  const question = (step === 'groups' ? t("Что хочешь освоить?")
    : step === 'interests' ? t('Какие языки изучать?') : t('Как подключим помощника?')).split(' ');
  const split = Math.ceil(question.length / 2);
  const hint = step === 'groups' ? t('Выбери направление, и мы покажем подходящие языки первыми.')
    : step === 'interests' ? t('Выбери один или несколько языков. Свой можно добавить кнопкой «+».')
    : t('Используй помощника CodePath или подключи свою модель по API.');
  return <WelcomeScene controls={controls} onBegin={beginSetup}>
    {!welcome && <>
      <a className="setup-skip-link" href="#setup-main" onClick={event => { event.preventDefault(); document.getElementById('setup-main')?.focus(); }}>{t("К выбору направлений")}</a>
      {storageError && <div className="setup-storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
      {scene && <SetupFilm scene={scene} />}
      <main id="setup-main" inert={!!scene} tabIndex={-1} className="setup-main" data-step={step}>
        <div className="setup-intro">
          <CodeMonogram />
          <h1 ref={heading} tabIndex={-1}>{question.slice(0, split).join(' ')} <span>{question.slice(split).join(' ')}</span></h1>
          <p className="setup-hint">{hint}</p>
          <span className="visually-hidden" role="status">{draftStatus}</span>
          <AndroidTesterAccess />
        </div>
        <div className="setup-surface" ref={surface}>
          <div id="onboarding-form">
            {step === 'groups' && <LanguageGroupChoices selectedGroupId={draft.groupId} onChoose={id => change({ ...draft, groupId: draft.groupId === id ? undefined : id })} />}
            {step === 'interests' && <div className="onboarding-interests-step"><InterestPicker groupId={draft.groupId ?? 'all'} variant="onboarding" selected={interests} onChange={interests => change({ ...draft, interests })} /></div>}
            {step === 'ai' && <AiSettings onboarding onConnectionChange={setConnection} />}
            {error && <p role="alert" className="preference-error">{error}</p>}
          </div>
        </div>
        <div className="setup-actions">
          <div className="setup-utilities">
            <a onClick={replaceSetupPanel} className="setup-settings-link" href="#/settings?from=onboarding" aria-label={t('Настройки')} title={t('Настройки')}>
              <Settings size={18} aria-hidden="true" />
            </a>
            <GoogleAccountPanel />
          </div>
          <div className="setup-actions-inner" data-step={step}>
            <Button type="button"
              disabled={draftPending || step === 'interests' && interests.length === 0 || step === 'ai' && !connection}
              onClick={() => step === 'ai' ? void finish() : change({ ...draft, ai: undefined, step: step === 'groups' ? 'interests' : 'ai' })}>
              {step === 'ai' ? t('Завершить настройку') : t('Продолжить')}<ArrowRight size={16} />
            </Button>
          </div>
        </div>
      </main>
    </>}
  </WelcomeScene>;
}
