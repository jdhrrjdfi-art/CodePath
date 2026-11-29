import { AndroidTesterAccess } from '../components/AndroidUpdateControls';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Moon, Route, Settings, ShieldCheck, Sun } from 'lucide-react';
import type { OnboardingDraft } from '../domain/preferences';
import { restoreOnboardingDraft } from '../learning/preferences';
import { useSurfaceMotion } from '../appearance/motion';
import { InterestPicker } from '../components/InterestPicker';
import { goalDraft } from '../components/DailyGoalPicker';
import { Button, Logo } from '../components/ui';
import { useLearning } from '../state/learning-context';
import { chosenInterests } from '../content/supplementary-courses';
import { AiSettings } from '../components/AiSettings';
import { LanguageGroupChoices } from '../components/LanguageGroupChoices';

export function Onboarding() {
  const parameters = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const preview = parameters.get('step') === 'ai' || parameters.get('preview') === 'ai';
  const { profile, finishOnboarding, updateSettings, saveOnboardingDraft, storageError } = useLearning();
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    const restored = preview ? undefined : restoreOnboardingDraft(profile.onboardingDraft);
    return { ...(restored ?? { version: 1, step: 'groups', goal: goalDraft(profile.learningPreferences?.dailyGoal) }),
      ...(preview || restored?.step === 'goal' || restored?.step === 'tips' ? { step: 'ai' as const } : {}),
      ai: undefined,
      interests: chosenInterests(restored?.interests ?? profile.learningPreferences?.interests ?? []) };
  });
  const { interests, step } = draft;
  const steps = ['groups', 'interests', 'ai'];
  const stepIndex = steps.indexOf(step);
  const [error, setError] = useState<string | null>(null);
  const surface = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  useSurfaceMotion(surface, step, 'reveal');
  useSurfaceMotion(heading, step, 'reveal');
  useEffect(() => { heading.current?.focus(); window.scrollTo(0, 0); }, [step]);
  function change(next: OnboardingDraft) { setDraft(next); setError(null); if (!preview) saveOnboardingDraft(next); }
  function finish() {
    if (preview) { window.location.hash = '/'; return; }
    try { finishOnboarding(interests, profile.learningPreferences?.dailyGoal ?? null); window.location.hash = '/'; }
    catch (problem) { setError(problem instanceof Error ? problem.message : t("Не удалось сохранить настройки")); }
  }
  return <div className="setup-screen">
    <a className="setup-skip-link" href="#setup-main" onClick={event => { event.preventDefault(); document.getElementById('setup-main')?.focus(); }}>{t("К выбору направлений")}</a>
    <header className="setup-header"><Logo compact accentPath />
      <div className="setup-header-actions"><button data-palette-control className="icon-button" type="button" aria-label={profile.settings.theme === 'dark' ? t("Включить светлую тему") : t("Включить тёмную тему")} onClick={() => updateSettings({ theme: profile.settings.theme === 'dark' ? 'light' : 'dark' })}>{profile.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><LanguageSwitch /></div>
    </header>
    {storageError && <div className="setup-storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
    <main id="setup-main" tabIndex={-1} className="setup-main" data-step={step}>
      <div className="setup-intro">
        <p className="eyebrow setup-kicker">{t("ИЗ ЛЮБОПЫТСТВА — В ПРАКТИКУ")}</p>
        <h1 ref={heading} tabIndex={-1}><AnimatedTitle text={step === 'groups' ? t("Что хочешь освоить?") : step === 'ai' ? t('Как подключим помощника?') : t('Какие языки изучать?')} /></h1>
        <AndroidTesterAccess />
      </div>
      <div className="setup-surface" ref={surface}>
        <div className="setup-stage-label"><span><Route size={18} aria-hidden="true" />{t("Твой маршрут")}</span><span className="setup-step-count" role="status">{t("Шаг ")}{stepIndex + 1}{t(" из ")}{steps.length}</span></div>
        <div id="onboarding-form">
          {step === 'groups' && <LanguageGroupChoices selectedGroupId={draft.groupId} onChoose={id => change({ ...draft, groupId: draft.groupId === id ? undefined : id })} />}
          {step === 'interests' && <InterestPicker groupId={draft.groupId ?? 'all'} variant="onboarding" selected={interests} onChange={interests => change({ ...draft, interests })} />}
          {step === 'ai' && <AiSettings onboarding />}
          {error && <p role="alert" className="preference-error">{error}</p>}
        </div>
      </div>
    </main>
    <div className="setup-actions"><div className="setup-utilities"><a className="setup-settings-link" href="#/settings?from=onboarding"><Settings size={18} aria-hidden="true" />{t('Настройки')}</a><GoogleAccountPanel /></div><div className="setup-actions-inner" data-step={step}>
      {step !== 'groups' && <Button variant="ghost" type="button" onClick={() => change({ ...draft, step: step === 'ai' ? 'interests' : 'groups', ai: undefined })}><ArrowLeft size={16} />{t('Назад')}</Button>}
      <Button type="button" onClick={() => step === 'ai' ? finish() : change({ ...draft, ai: undefined, step: step === 'groups' ? 'interests' : 'ai' })}>{step === 'ai' ? t('Завершить') : t('Далее')}<ArrowRight size={16} /></Button>
    </div></div>
  </div>;
}
