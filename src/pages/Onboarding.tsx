import { LanguageSwitch } from '../components/LanguageSwitch';
import { GoogleAccountPanel } from '../components/GoogleAccountPanel';
import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Moon, Route, Settings, ShieldCheck, Sun } from 'lucide-react';
import type { OnboardingDraft } from '../domain/preferences';
import { restoreOnboardingDraft } from '../learning/preferences';
import { useSurfaceMotion } from '../appearance/motion';
import { InterestPicker } from '../components/InterestPicker';
import { DailyGoalPicker, goalDraft, goalFromDraft } from '../components/DailyGoalPicker';
import { Button, Logo } from '../components/ui';
import { useLearning } from '../state/learning-context';
import { chosenInterests } from '../content/supplementary-courses';
import { languageGroups } from '../content/language-groups';
import { LanguageGroupChoices } from '../components/LanguageGroupChoices';
import { SupplementaryCourses } from '../components/SupplementaryCourses';
import { AiSetup } from '../components/AiSetup';

export function Onboarding() {
  const parameters = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const preview = parameters.get('step') === 'ai' || parameters.get('preview') === 'ai';
  const [aiReady, setAiReady] = useState(false);
  const { profile, finishOnboarding, deferOnboarding, updateSettings, saveOnboardingDraft, storageError } = useLearning();
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    const restored = preview ? undefined : restoreOnboardingDraft(profile.onboardingDraft);
    return { ...(restored ?? { version: 1, step: 'groups', goal: goalDraft(profile.learningPreferences?.dailyGoal) }),
      ...(restored?.step === 'interests' && !restored.groupId ? { step: 'groups' as const } : {}),
      ...(preview ? { step: 'ai' as const } : {}),
      ai: restored?.ai ?? profile.aiSetup ?? profile.aiSetupDemo,
      interests: chosenInterests(restored?.interests ?? profile.learningPreferences?.interests ?? []) };
  });
  const { interests, goal, step } = draft;
  const steps = [{ id: 'groups', title: t("Направление"), description: t("Что тебе интересно") }, { id: 'interests', title: t("Языки"), description: t("Инструменты для твоих идей") }, { id: 'goal', title: t("Ритм"), description: t("Обучение в своём темпе") }, { id: 'ai', title: t('Помощник'), description: t('Выбери, как заниматься') }];
  const stepIndex = steps.findIndex(item => item.id === step);
  const groupChosen = ['all', 'custom'].includes(draft.groupId ?? '') || languageGroups.some(group => group.id === draft.groupId);
  const [error, setError] = useState<string | null>(null);
  const screen = useRef<HTMLDivElement>(null), actions = useRef<HTMLDivElement>(null), surface = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  useSurfaceMotion(surface, step, 'reveal');
  useSurfaceMotion(heading, step, 'reveal');
  useEffect(() => { heading.current?.focus(); window.scrollTo(0, 0); }, [step]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const place = () => {
      if (!screen.current || !actions.current) return;
      screen.current.style.setProperty('--setup-actions-height', actions.current.getBoundingClientRect().height + 'px');
      const keyboardInset = viewport ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
      actions.current.style.bottom = `calc(${keyboardInset}px + max(12px, env(safe-area-inset-bottom)))`;
    };
    const observer = new ResizeObserver(place);
    if (actions.current) observer.observe(actions.current);
    viewport?.addEventListener('resize', place); viewport?.addEventListener('scroll', place);
    window.addEventListener('resize', place); place();
    return () => { observer.disconnect(); viewport?.removeEventListener('resize', place); viewport?.removeEventListener('scroll', place); window.removeEventListener('resize', place); };
  }, []);
  function change(next: OnboardingDraft) { setDraft(next); setError(null); if (!preview) saveOnboardingDraft(next); }
  function finish() {
    if (preview) { window.location.hash = '/'; return; }
    try { finishOnboarding(interests, goalFromDraft(goal)); window.location.hash = '/'; }
    catch (problem) { setError(problem instanceof Error ? problem.message : t("Проверь выбранное время.")); }
  }
  return <div className="setup-screen" ref={screen}>
    <a className="setup-skip-link" href="#setup-main" onClick={event => { event.preventDefault(); document.getElementById('setup-main')?.focus(); }}>{t("К выбору направлений")}</a>
    <header className="setup-header"><Logo />
      <div className="setup-header-actions"><button className="icon-button" type="button" aria-label={profile.settings.theme === 'dark' ? t("Включить светлую тему") : t("Включить тёмную тему")} onClick={() => updateSettings({ theme: profile.settings.theme === 'dark' ? 'light' : 'dark' })}>{profile.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><LanguageSwitch /></div>
    </header>
    {storageError && <div className="setup-storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
    <main id="setup-main" tabIndex={-1} className="setup-main">
      <div className="setup-intro">
        <p className="eyebrow setup-kicker">{t("ИЗ ЛЮБОПЫТСТВА — В ПРАКТИКУ")}</p>
        <h1 ref={heading} tabIndex={-1}>{step === 'groups' ? t("Что хочешь освоить?") : step === 'interests' ? t("Какие языки изучать?") : step === 'ai' ? t('Как подключим помощника?') : t("Сколько времени тебе удобно уделять?")}</h1>
        <p>{step === 'groups' ? t("Сначала выбери сферу. Языки — на следующем шаге.") : step === 'interests' ? t("Выбери один или несколько языков. Можно вернуться и добавить из другой группы.") : step === 'ai' ? t('Локальная модель, облачный API или обучение без ИИ - решать тебе') : t("Выбери свой ритм или оставь обучение без расписания.")}</p>
        <ol className="setup-steps" aria-label={t("Этапы настройки")}>{steps.map((item, index) => <li key={item.id} className={index < stepIndex ? 'is-complete' : ''} aria-label={item.title + (index < stepIndex ? t(". Завершено") : '')} aria-current={step === item.id ? 'step' : undefined}><span aria-hidden="true">{index < stepIndex ? <Check size={16} /> : index + 1}</span><div><strong>{item.title}</strong><small>{item.description}</small></div></li>)}</ol>
        <div className="setup-trust"><ShieldCheck size={16} /><span>{t("Без аккаунта. Прогресс на этом устройстве.")}</span></div>
      </div>
      <div className="setup-surface" ref={surface}>
        <div className="setup-stage-label"><span><Route size={18} aria-hidden="true" />{t("Твой маршрут")}</span><span className="setup-step-count" role="status">{t("Шаг ")}{stepIndex + 1}{t(" из ")}{steps.length}</span></div>
        <form id="onboarding-form" onFocus={event => { if (event.target instanceof HTMLInputElement && !['checkbox', 'radio'].includes(event.target.type)) event.target.scrollIntoView({ block: 'nearest' }); }} onSubmit={event => { event.preventDefault(); if (step === 'groups') { if (groupChosen) change({ ...draft, step: 'interests' }); } else if (step === 'interests') { if (interests.length) change({ ...draft, step: 'goal' }); } else if (step === 'goal') { try { goalFromDraft(goal); change({ ...draft, step: 'ai' }); } catch (problem) { setError(problem instanceof Error ? problem.message : t('Проверь выбранное время.')); } } else if (aiReady) finish(); }}>
          {step === 'groups' ? <>
            <LanguageGroupChoices selectedGroupId={draft.groupId ?? ''} selectedLanguageIds={interests.filter(interest => interest.kind === 'language').map(interest => interest.languageId)} onChoose={groupId => change({ ...draft, groupId })} />
            <div className="setup-alternatives"><Button type="button" variant="secondary" aria-pressed={draft.groupId === 'all'} onClick={() => change({ ...draft, groupId: 'all' })}>{t("Все языки")}</Button><Button type="button" variant="secondary" aria-pressed={draft.groupId === 'custom'} onClick={() => change({ ...draft, groupId: 'custom' })}>{t("Свой язык или тема")}</Button></div>
            <SupplementaryCourses groupId={draft.groupId} onboarding />
          </> : step === 'interests' ? <InterestPicker key={draft.groupId ?? 'all'} groupId={groupChosen ? draft.groupId : 'all'} variant="onboarding" selected={interests} onChange={interests => change({ ...draft, interests })} /> : step === 'ai' ? <AiSetup value={draft.ai} onChange={ai => { setAiReady(false); change({ ...draft, ai }); }} onReady={setAiReady} /> : <DailyGoalPicker draft={goal} onChange={goal => change({ ...draft, goal })} />}
          {error && <p role="alert" className="preference-error">{error}</p>}
        </form>
      </div>
    </main>
    <div className="setup-actions" ref={actions}><div className="setup-utilities"><a className="setup-settings-link" href="#/settings?from=onboarding"><Settings size={18} aria-hidden="true" />{t('Настройки')}</a><GoogleAccountPanel /></div><div className="setup-actions-inner" data-step={step}>
      {step === 'groups' || step === 'interests' ? <>{step === 'interests' && <Button variant="ghost" type="button" onClick={() => change({ ...draft, step: 'groups' })}><ArrowLeft size={16} />{t("К группам")}</Button>}<Button variant="ghost" type="button" onClick={() => { if (!preview) deferOnboarding(); window.location.hash = '/'; }}>{t("Выберу позже")}</Button><Button form="onboarding-form" type="submit" disabled={step === 'groups' ? !groupChosen : !interests.length}>{t("Продолжить")}<ArrowRight size={16} /></Button></>
        : step === 'goal' ? <><Button type="button" variant="ghost" onClick={() => change({ ...draft, step: 'interests' })}><ArrowLeft size={16} />{t("К языкам")}</Button><Button form="onboarding-form" type="submit">{t('Продолжить')}<ArrowRight size={16} /></Button></>
        : <><Button type="button" variant="ghost" onClick={() => change({ ...draft, step: 'goal' })}><ArrowLeft size={16} />{t('К ритму')}</Button><Button form="onboarding-form" type="submit" disabled={!aiReady}>{t('Завершить настройку')}<ArrowRight size={16} /></Button></>}
    </div></div>
  </div>;
}
