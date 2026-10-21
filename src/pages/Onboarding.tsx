import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { OnboardingDraft } from '../domain/preferences';
import { restoreOnboardingDraft } from '../learning/preferences';
import { useSurfaceMotion } from '../appearance/motion';
import { InterestPicker } from '../components/InterestPicker';
import { DailyGoalPicker, goalDraft, goalFromDraft } from '../components/DailyGoalPicker';
import { Button, Logo } from '../components/ui';
import { useLearning } from '../state/learning-context';

export function Onboarding() {
  const { profile, finishOnboarding, deferOnboarding, updateSettings, saveOnboardingDraft, storageError } = useLearning();
  const [draft, setDraft] = useState<OnboardingDraft>(() => restoreOnboardingDraft(profile.onboardingDraft) ?? {
    version: 1, step: 'interests', interests: profile.learningPreferences?.interests ?? [], goal: goalDraft(profile.learningPreferences?.dailyGoal),
  });
  const { interests, goal, step } = draft;
  const [error, setError] = useState<string | null>(null);
  const screen = useRef<HTMLDivElement>(null), actions = useRef<HTMLDivElement>(null), surface = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  useSurfaceMotion(surface, step, 'reveal');
  useEffect(() => { heading.current?.focus(); window.scrollTo(0, 0); }, [step]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const place = () => {
      if (!screen.current || !actions.current) return;
      screen.current.style.setProperty('--setup-actions-height', actions.current.getBoundingClientRect().height + 'px');
      const keyboardInset = viewport ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
      actions.current.style.bottom = keyboardInset + 'px';
    };
    const observer = new ResizeObserver(place);
    if (actions.current) observer.observe(actions.current);
    viewport?.addEventListener('resize', place); viewport?.addEventListener('scroll', place);
    window.addEventListener('resize', place); place();
    return () => { observer.disconnect(); viewport?.removeEventListener('resize', place); viewport?.removeEventListener('scroll', place); window.removeEventListener('resize', place); };
  }, []);
  function change(next: OnboardingDraft) { setDraft(next); setError(null); saveOnboardingDraft(next); }
  function finish() {
    try { finishOnboarding(interests, goalFromDraft(goal)); window.location.hash = '/'; }
    catch (problem) { setError(problem instanceof Error ? problem.message : 'Проверь выбранное время.'); }
  }
  return <div className="setup-screen" ref={screen}>
    <a className="setup-skip-link" href="#setup-main" onClick={event => { event.preventDefault(); document.getElementById('setup-main')?.focus(); }}>К выбору направлений</a>
    <header className="setup-header"><Logo />
      <button className="icon-button" type="button" aria-label={profile.settings.theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'} onClick={() => updateSettings({ theme: profile.settings.theme === 'dark' ? 'light' : 'dark' })}>{profile.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
    </header>
    {storageError && <div className="setup-storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
    <main id="setup-main" tabIndex={-1} className="setup-main">
      <div className="setup-intro">
        <h1 ref={heading} tabIndex={-1}>{step === 'interests' ? 'Что хочешь освоить?' : 'Сколько времени тебе удобно уделять?'}</h1>
        <p>{step === 'interests' ? 'Выбери одно или несколько направлений.' : 'Выбери свой ритм или оставь обучение без расписания.'}</p>
        <ol className="setup-steps" aria-label="Этапы настройки"><li aria-current={step === 'interests' ? 'step' : undefined}><span>{step === 'goal' ? <Check size={14} /> : '1'}</span><div>Интересы</div></li><li aria-current={step === 'goal' ? 'step' : undefined}><span>2</span><div>Ритм</div></li></ol>
        <div className="setup-trust"><ShieldCheck size={16} /><span>Без аккаунта. Прогресс на этом устройстве.</span></div>
      </div>
      <div className="setup-surface" ref={surface}>
        <form id="onboarding-form" onSubmit={event => { event.preventDefault(); if (step === 'interests') { if (interests.length) change({ ...draft, step: 'goal' }); } else finish(); }}>
          {step === 'interests' ? <InterestPicker variant="onboarding" selected={interests} onChange={interests => change({ ...draft, interests })} /> : <DailyGoalPicker draft={goal} onChange={goal => change({ ...draft, goal })} />}
          {error && <p role="alert" className="preference-error">{error}</p>}
        </form>
      </div>
    </main>
    <div className="setup-actions" ref={actions}><div className="setup-actions-inner">
      {step === 'interests' ? <><span className="onboarding-count" role="status">Выбрано: {interests.length}</span><Button variant="ghost" type="button" onClick={() => { deferOnboarding(); window.location.hash = '/'; }}>Выберу позже</Button><Button form="onboarding-form" type="submit" disabled={!interests.length}>Продолжить<ArrowRight size={16} /></Button></>
        : <><Button type="button" variant="ghost" onClick={() => change({ ...draft, step: 'interests' })}><ArrowLeft size={16} />К направлениям</Button><Button form="onboarding-form" type="submit">Завершить настройку<ArrowRight size={16} /></Button></>}
    </div></div>
  </div>;
}
