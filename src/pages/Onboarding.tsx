import { AndroidTesterAccess } from '../components/AndroidUpdateControls';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpenCheck, Moon, Rocket, Settings, ShieldCheck, Sprout, Sun } from 'lucide-react';
import type { OnboardingDraft } from '../domain/preferences';
import { restoreOnboardingDraft } from '../learning/preferences';
import { useSurfaceMotion } from '../appearance/motion';
import { InterestPicker } from '../components/InterestPicker';
import { goalDraft } from '../components/DailyGoalPicker';
import { DailyGoalPicker, goalFromDraft } from '../components/DailyGoalPicker';
import { Button, Logo } from '../components/ui';
import { useLearning } from '../state/learning-context';
import { chosenInterests } from '../content/supplementary-courses';
import { AiSettings } from '../components/AiSettings';
import { LanguageGroupChoices } from '../components/LanguageGroupChoices';

export function Onboarding() {
  const [connected, setConnected] = useState(false);
  const parameters = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const preview = parameters.get('step') === 'ai' || parameters.get('preview') === 'ai';
  const { profile, finishOnboarding, updateSettings, saveOnboardingDraft, storageError } = useLearning();
  const [welcome, setWelcome] = useState(() => !preview && !profile.onboardingDraft && profile.learningPreferences?.onboarding === null);
  const [welcomePhrase,setWelcomePhrase]=useState(()=>new Date().getDay()%3);
  useEffect(()=>{if(!welcome)return;const timer=window.setInterval(()=>setWelcomePhrase(value=>(value+1)%3),5200);return()=>window.clearInterval(timer);},[welcome]);
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    const restored = preview ? undefined : restoreOnboardingDraft(profile.onboardingDraft);
    return { ...(restored ?? { version: 1, step: 'groups', goal: goalDraft(profile.learningPreferences?.dailyGoal), level: profile.learningPreferences?.experience ?? 'beginner' }),
      ...(preview ? { step: 'ai' as const } : restored?.step === 'tips' ? { step: 'goal' as const } : {}),
      ai: undefined,
      interests: chosenInterests(restored?.interests ?? profile.learningPreferences?.interests ?? []) };
  });
  const { interests, step } = draft;
  const steps = ['groups', 'interests', 'goal', 'ai'];
  const stepIndex = steps.indexOf(step);
  const [error, setError] = useState<string | null>(null);
  const surface = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  useSurfaceMotion(surface, step, 'reveal');
  useSurfaceMotion(heading, step, 'reveal');
  useEffect(() => { heading.current?.focus(); window.scrollTo(0, 0); }, [step]);
  function change(next: OnboardingDraft) { setDraft(next); setError(null); if (!preview) saveOnboardingDraft(next); }
  function finish() {
    if (preview) { window.location.hash = '/'; return; }
    try { finishOnboarding(interests, goalFromDraft(draft.goal)); window.location.hash = '/'; }
    catch (problem) { setError(problem instanceof Error ? problem.message : t("Не удалось сохранить настройки")); }
  }
  if (welcome) {
    const messages = [t('Здесь можно начать с нуля и двигаться в своём ритме.'), t('Короткие занятия, настоящая практика и сохранённый прогресс.'), t('Выбери направление — CodePath поможет сделать первый понятный шаг.')];
    const message = messages[welcomePhrase];
    return <div className="setup-screen onboarding-welcome"><header className="setup-header"><Logo compact accentPath/><div className="setup-header-actions"><LanguageSwitch/></div></header><main className="onboarding-welcome-main"><span className="onboarding-welcome-mark" aria-hidden="true">CP</span><p className="eyebrow">{t('Добро пожаловать в CodePath')}</p><h1><AnimatedTitle text={t('Научиться программировать — реально. Начнём с того, что интересно тебе.')} /></h1><p key={welcomePhrase} className="onboarding-welcome-phrase">{message}</p><Button type="button" onClick={()=>setWelcome(false)}>{t('Начать настройку')}<ArrowRight size={16}/></Button></main></div>;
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
        <h1 ref={heading} tabIndex={-1}><AnimatedTitle text={step === 'groups' ? t("Что хочешь освоить?") : step === 'interests' ? t('Какие языки изучать?') : step === 'goal' ? t('Сколько времени тебе удобно уделять?') : t('Как подключим помощника?')} /></h1>
        <AndroidTesterAccess />
      </div>
      <div className="setup-surface" ref={surface}>
        <div className="setup-stage-label"><span className="setup-step-count" role="status">{t("Шаг ")}{stepIndex + 1}{t(" из ")}{steps.length}</span></div>
        <div id="onboarding-form">
          {step === 'groups' && <LanguageGroupChoices selectedGroupId={draft.groupId} onChoose={id => change({ ...draft, groupId: draft.groupId === id ? undefined : id })} />}
          {step === 'interests' && <InterestPicker groupId={draft.groupId ?? 'all'} variant="onboarding" selected={interests} onChange={interests => change({ ...draft, interests })} />}
          {step === 'goal' && <div className="onboarding-goal-step"><fieldset className="experience-picker"><legend>{t('Твой текущий уровень')}</legend><div role="radiogroup" aria-label={t('Твой текущий уровень')}>{[
            {id:'beginner' as const,label:t('Начинаю с нуля'),icon:Sprout},
            {id:'familiar' as const,label:t('Уже знаком с основами'),icon:BookOpenCheck},
            {id:'experienced' as const,label:t('Есть опыт, хочу расти'),icon:Rocket},
          ].map(({id,label,icon:Icon})=><button key={id} type="button" role="radio" aria-checked={(draft.level??'beginner')===id} onClick={()=>change({...draft,level:id})}><Icon size={20}/><span>{label}</span><span className="choice-switch" aria-hidden="true" data-checked={(draft.level??'beginner')===id||undefined}><span/></span></button>)}</div></fieldset><DailyGoalPicker draft={draft.goal} onChange={goal => change({ ...draft, goal })} /></div>}
          {step === 'ai' && <AiSettings onboarding onConnectionChange={setConnected} />}
          {error && <p role="alert" className="preference-error">{error}</p>}
        </div>
      </div>
    </main>
    <div className="setup-actions"><div className="setup-utilities"><a className="setup-settings-link" href="#/settings?from=onboarding"><Settings size={18} aria-hidden="true" />{t('Настройки')}</a><GoogleAccountPanel /></div><div className="setup-actions-inner" data-step={step}>
      {step !== 'groups' && <Button variant="ghost" type="button" onClick={() => change({ ...draft, step: step === 'ai' ? 'goal' : step === 'goal' ? 'interests' : 'groups', ai: undefined })}><ArrowLeft size={16} />{t('Назад')}</Button>}
      <Button type="button" disabled={step === 'interests' && interests.length===0 || step === 'ai' && !connected} onClick={() => step === 'ai' ? finish() : change({ ...draft, ai: undefined, step: step === 'groups' ? 'interests' : step === 'interests' ? 'goal' : 'ai' })}>{step === 'ai' ? t('Завершить настройку') : t('Продолжить')}<ArrowRight size={16} /></Button>
    </div></div>
  </div>;
}
