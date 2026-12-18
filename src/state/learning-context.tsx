import { alignAiLearning, selectedAiLearning } from '../learning/learning-mode';
import { t } from "../i18n/locale";
import { mergeAccountProgressWithLocal, type AccountProgress } from '../accounts/progress.js';
import {preservePrivateCode,type PortableState,type PortableStateConflict} from '../accounts/portable-state.js';
import type { DynamicAction } from '../domain/dynamic';
import { setInterfaceLanguage } from '../i18n/locale';
import { applyDynamic, mergeDynamicLearning } from '../learning/dynamic';
import { withAiConsent, withAutomaticErrorHelp } from '../domain/ai-consent';
import { isRestorableProfile } from '../storage/profile-format';
import { isRestorableDynamic } from '../storage/dynamic-format';
import type { ModelLocation } from '../ai/contracts';
import type { ProgramProposal, ProgramSnapshot } from '../domain/program';
import { addProgramProposal, decideProgram } from '../learning/programs';
import type { LanguageLearning } from '../domain/skills';
import { saveLanguageLearning } from '../learning/skills';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Profile, TestResult } from '../domain/types';
import { createProfile, LearningHistoryConflict, loadProfile, saveLearningProfile, storageWritable, subscribeStorageEvents, subscribeAiConsent, type ConsentChange } from '../storage/database';
import { getCourse, getLesson, getPythonLesson } from '../content/catalog';
import type { ExerciseAssessment, ExerciseHelpAction } from '../domain/practice';
import { recordExerciseCheck, startReinforcement, updateExerciseHelp, visitExercise } from '../learning/practice-progress';
import { getLessonFlow } from '../content/lesson-flows';
import { applyLearningEvent } from '../learning/lesson-flow';
import type { LessonLearningEvent } from '../domain/lesson-flow';
import type { DailyGoal, LearningInterest, OnboardingDraft } from '../domain/preferences';
import { alignSelectedLanguage, completeOnboarding, updatePreferences, withLegacyPreferences } from '../learning/preferences';

import type { VariantSpec, ExerciseVariant, VariantPublication } from '../domain/variants';
import { createVariant, chooseVariant, variantHelp, checkVariant as recordVariant } from '../learning/variants';
import { selectProgramVariant as selectProgramWork } from '../learning/program-practice';
import type { ProgramReference } from '../domain/program';
import { applyAppearance, appearanceSettings, rememberStartupAppearance } from '../appearance/settings';
import {transitionPalette} from '../appearance/palette-transition';
import { installInteractionFeedback } from '../appearance/interaction-feedback';
import { configureSound, playSound } from '../audio/interface-sounds';

interface LearningState {
  acknowledgeCloudSnapshot: (version:number,snapshot:string,cloudRevision:number) => void | Promise<void>;
  mergeCloudProgress: (progress: AccountProgress,state?:PortableState|null,stateRevision?:number,conflicts?:PortableStateConflict[]) => void | Promise<void>;
  dispatchDynamic: (action: DynamicAction, mode?: 'durable') => void | Promise<void>;
  proposeProgram: (languageId: string, proposal: ProgramProposal, kind: ModelLocation, snapshot: ProgramSnapshot) => void;
  decideProgram: (languageId: string, revisionId: string, accept: boolean) => void;
  addVariant: (lessonId: string, parentId: string, spec: VariantSpec, origin: ExerciseVariant['origin'], purpose: ExerciseVariant['purpose'], publication?: VariantPublication) => void;
  selectVariant: (lessonId: string, id?: string) => void;
  selectProgramVariant: (reference: ProgramReference, id: string) => void;
  requestVariantHelp: (id: string, action: ExerciseHelpAction) => void;
  checkVariant: (id: string, assessment: ExerciseAssessment) => void;
  profile: Profile;
  updateLanguage: (languageId: string, changes: Partial<LanguageLearning>) => void;
  setAiConsent: (enabled: boolean) => void;
  setAutomaticErrorHelp: (enabled: boolean) => void;
  ready: boolean;
  storageError: string | null;
  storageSessionIssue: string | null;
  saveState: 'saving' | 'saved' | 'error';
  notifyStorageError: () => void;
  updateSettings: (settings: Partial<Profile['settings']>) => void;
  recordActiveLearning: (seconds: number) => void;
  selectCourse: (courseId: string | null) => void;
  savePreferences: (interests: LearningInterest[], dailyGoal: DailyGoal | null) => void;
  saveAiSetup: (choice: NonNullable<Profile['aiSetup']>, automaticErrors?: boolean) => void | Promise<void>;
  finishOnboarding: (interests: LearningInterest[], dailyGoal: DailyGoal | null) => void;
  saveOnboardingDraft: (draft: OnboardingDraft) => Promise<void> | undefined;
  recordAttempt: (lessonId: string, results: TestResult[]) => void;
  updateLessonLearning: (lessonId: string, event: LessonLearningEvent) => void;
  checkExercise: (assessment: ExerciseAssessment) => void;
  selectExercise: (lessonId: string, exerciseId: string) => void;
  requestExerciseHelp: (lessonId: string, exerciseId: string, action: ExerciseHelpAction, reinforcement?: boolean) => void;
  reinforceExercise: (lessonId: string, exerciseId: string) => void;
}
const LearningContext = createContext<LearningState | null>(null);

export function LearningProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState(createProfile);
  const current = useRef(profile);
  const committedProfile = useRef<Profile | null>(null);
  const canWriteProfile = useRef(false);
  const memoryOnlyProfile = useRef(false);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [storageSessionIssue, setStorageSessionIssue] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<LearningState['saveState']>('saved');
  const saveRevision = useRef(0);
  const consentRevision = useRef(0);
  const notifyStorageError = useCallback(() => {
    setSaveState('error');
    setStorageError(previous => memoryOnlyProfile.current && previous ? previous : t("Не удалось сохранить данные в браузере. Проверьте доступ к хранилищу. Перед закрытием скачайте копию кода."));
  }, []);

  useEffect(() => subscribeStorageEvents((event) => {
    if (event.kind === 'paused') setStorageSessionIssue(event.reason);
    else {
      // Profile replacement has committed. Warm the next page before reload,
      // without painting the incoming account on the outgoing screen.
      if(event.kind==='reset-complete'){
        try { localStorage.removeItem('codepath.startup-intro.v1'); } catch { /* Storage can be blocked. */ }
        rememberStartupAppearance(createProfile().settings.theme);
        window.location.hash = '/';
      }else if(event.settings){
        rememberStartupAppearance(event.settings.theme,event.settings.appearance);
      }
      const lifecycle = (window as Window & { CodePathLifecycle?: { postMessage: (command: string) => void } }).CodePathLifecycle;
      if (lifecycle) lifecycle.postMessage('reload');
      else window.location.reload();
    }
  }), []);

  useEffect(() => {
    let disposed = false;
    loadProfile().then((stored) => {
      if (disposed) return;
      if (stored === undefined) { canWriteProfile.current = true; return; }
      if (isRestorableProfile(stored)) {
        canWriteProfile.current = true;
        const restored = withLegacyPreferences(stored, new Date().toISOString());
        committedProfile.current = restored;
        current.current = restored;
        setProfile(restored);
      } else {
        setStorageSessionIssue(t("Формат локального профиля не поддерживается этой версией. Данные и код оставлены без изменений; запись поверх них не начата. Нужна проверка формата или совместимая версия приложения."));
      }
    }).catch(() => {
      if (!disposed) {
        memoryOnlyProfile.current = true;
        setSaveState('error');
        setStorageError(t("Не удалось сохранить данные в браузере. Не удалось прочитать локальный профиль. Можно продолжить без сохранения: изменения профиля в этом сеансе остаются только в памяти и не заменят прежние записи. Перед закрытием скачай свой код. Для восстановления сохранения проверь доступ к хранилищу и обнови страницу."));
      }
    }).finally(() => { if (!disposed) setReady(true); });
    return () => { disposed = true; canWriteProfile.current = false; memoryOnlyProfile.current = false; };
  }, [notifyStorageError]);

  useEffect(() => {
    if (!ready) return;
    let disposed = false;
    function syncConsent() {
      const revision = consentRevision.current;
      void loadProfile().then(stored => {
        if (disposed || revision !== consentRevision.current || !storageWritable()) return;
        const consent = stored?.aiConsent;
        if (JSON.stringify(consent) !== JSON.stringify(current.current.aiConsent) || JSON.stringify(stored?.aiSetup) !== JSON.stringify(current.current.aiSetup)) {
          current.current = { ...current.current, aiConsent: consent, aiSetup: stored?.aiSetup };
          setProfile(current.current);
        }
      }).catch(() => { if (!disposed) notifyStorageError(); });
    }
    const unsubscribe = subscribeAiConsent(syncConsent);
    const visible = () => { if (document.visibilityState === 'visible') syncConsent(); };
    window.addEventListener('focus', syncConsent);
    document.addEventListener('visibilitychange', visible);
    syncConsent();
    return () => { disposed = true; unsubscribe(); window.removeEventListener('focus', syncConsent); document.removeEventListener('visibilitychange', visible); };
  }, [ready, notifyStorageError]);

  const update = useCallback((transform: (previous: Profile) => Profile, consentChange?: ConsentChange, trackMutation = true, commitFirst = false) => {
    if ((!canWriteProfile.current && !memoryOnlyProfile.current) || !storageWritable() || (commitFirst && memoryOnlyProfile.current)) {
      notifyStorageError();
      if (commitFirst) return Promise.reject(new Error(t('Хранилище недоступно. Результат не сохранён.')));
      return;
    }
    const before = current.current;
    const transformed = alignAiLearning(transform(before));
    if (consentChange) consentRevision.current++;
    const permissionRevision = consentRevision.current;
    const revision = ++saveRevision.current;
    const next = trackMutation ? { ...transformed, settings: { ...transformed.settings, localMutationVersion: (before.settings.localMutationVersion ?? 0) + 1 } } : transformed;
    if (!commitFirst) {
      current.current = next;
      setProfile(next);
    }
    if (memoryOnlyProfile.current) { setSaveState('error'); return; }
    setSaveState('saving');
    return saveLearningProfile(next, consentChange, { dynamicLearning: before.dynamicLearning, exerciseVariants: before.exerciseVariants, lessonPractice: before.lessonPractice, lessonLearning: before.lessonLearning }).then(saved => {
      committedProfile.current = saved;
      if (!canWriteProfile.current) return;
      if (saveRevision.current === revision) {
        // IndexedDB may preserve history written by another tab. Use exactly
        // the committed snapshot without overwriting newer optimistic edits.
        current.current = saved;
        setProfile(saved);
        setSaveState('saved');
      } else {
        const recent = current.current;
        const consentChanged = consentRevision.current === permissionRevision &&
          (JSON.stringify(recent.aiConsent) !== JSON.stringify(saved.aiConsent) || JSON.stringify(recent.aiSetup) !== JSON.stringify(saved.aiSetup));
        const durableHistoryChanged = commitFirst && recent.dynamicLearning === before.dynamicLearning && saved.dynamicLearning !== before.dynamicLearning;
        if (consentChanged || durableHistoryChanged) {
          current.current = { ...recent, ...(consentChanged ? { aiConsent: saved.aiConsent, aiSetup: saved.aiSetup } : {}), ...(durableHistoryChanged ? { dynamicLearning: saved.dynamicLearning } : {}) };
          setProfile(current.current);
        }
      }
    }).catch(problem => {
      const conflict = problem instanceof LearningHistoryConflict;
      if (conflict || saveRevision.current === revision) {
        current.current = committedProfile.current ?? before;
        setProfile(current.current);
        if (conflict) {
          // Even if a setting save was queued later, do not silently hide a
          // conflicting study edit. Require reload of the committed history.
          canWriteProfile.current = false;
          setSaveState('error');
          setStorageSessionIssue(t(problem.message));
        } else notifyStorageError();
      }
      if (commitFirst) throw problem;
    });
  }, [notifyStorageError]);

  const acknowledgeCloudSnapshot = useCallback((version:number,snapshot:string,cloudRevision:number) => update(previous => ({...previous,settings:{...previous.settings,cloudStateRevision:cloudRevision,lastSyncedMutationVersion:Math.max(previous.settings.lastSyncedMutationVersion??0,version),lastSyncedSnapshot:snapshot}}),undefined,false),[update]);

  useEffect(()=>{
    if(ready&&!storageSessionIssue&&alignSelectedLanguage(profile)!==profile)update(previous=>alignSelectedLanguage(previous),undefined,false);
  },[ready,storageSessionIssue,profile.selectedCourseId,profile.learningPreferences,profile.settings.forecastLanguage,update]);

  const dispatchDynamic = useCallback((action: DynamicAction, mode?: 'durable') => {
    // Generated work and callers that await durable results publish only
    // after the guarded write. Other practice controls stay responsive.
    const publish = mode === 'durable' || action.kind === 'propose' || action.kind === 'material' || action.kind === 'guided-decision' || action.kind === 'guided-reserve';
    return update(previous => applyDynamic(previous, action, new Date().toISOString(), crypto.randomUUID()), undefined, true, publish);
  }, [update]);
  const recordActiveLearning = useCallback((seconds: number) => {
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 30) return;
    const day = new Date().toLocaleDateString('en-CA');
    update(previous => ({...previous,activeLearningSeconds:{...previous.activeLearningSeconds,[day]:(previous.activeLearningSeconds?.[day]??0)+seconds}}));
  }, [update]);
  const updateLanguage = useCallback((languageId: string, changes: Partial<LanguageLearning>) => update(previous => saveLanguageLearning(previous, languageId, changes)), [update]);
  const selectProgramVariant = useCallback((reference: ProgramReference, id: string) => update(previous => selectProgramWork(previous, reference, id)), [update]);
  const proposeProgram = useCallback((languageId: string, proposal: ProgramProposal, kind: ModelLocation, snapshot: ProgramSnapshot) => update(previous => addProgramProposal(previous, languageId, proposal, kind, snapshot, crypto.randomUUID(), new Date().toISOString())), [update]);
  const decideLearningProgram = useCallback((languageId: string, revisionId: string, accept: boolean) => update(previous => decideProgram(previous, languageId, revisionId, accept, new Date().toISOString())), [update]);
  const setAiConsent = useCallback((enabled: boolean) => update(previous => withAiConsent(previous, enabled, new Date().toISOString()), 'general'), [update]);
  const setAutomaticErrorHelp = useCallback((enabled: boolean) => update(previous => withAutomaticErrorHelp(previous, enabled, new Date().toISOString()), 'automatic'), [update]);

  const updateSettings = useCallback((settings: Partial<Profile['settings']>) => {
    const merge=(previous:Profile['settings'])=>{
      const themeChanged=settings.theme!==undefined&&settings.theme!==previous.theme;
      const appearance=settings.appearance?{
        ...previous.appearance,
        ...settings.appearance,
        customAccent:themeChanged?previous.appearance?.customAccent??settings.appearance.customAccent:settings.appearance.customAccent??previous.appearance?.customAccent,
      }:previous.appearance;
      return {...previous,...settings,...(settings.appearance?{appearance}:{})};
    };
    const before=current.current.settings,next=merge(before);
    const commit=()=>update(previous => ({ ...previous, settings: merge(previous.settings) }));
    if(settings.theme!==undefined||before.theme!==next.theme||appearanceSettings(before.appearance).accent!==appearanceSettings(next.appearance).accent||appearanceSettings(before.appearance).customAccent!==appearanceSettings(next.appearance).customAccent){
      transitionPalette(commit,()=>applyAppearance(next.theme,next.appearance,matchMedia('(prefers-reduced-motion: reduce)').matches));
    }else commit();
  }, [update]);
  const mergeCloudProgress = useCallback((progress: AccountProgress,state?:PortableState|null,stateRevision?:number,conflicts:PortableStateConflict[] = []) => update(previous => {
    const merged=mergeAccountProgressWithLocal(previous,progress);
    if(state){
      Object.assign(merged,preservePrivateCode(previous,state));
      merged.dynamicLearning=mergeDynamicLearning(previous.dynamicLearning,merged.dynamicLearning);
      if (merged.dynamicLearning && !isRestorableDynamic(merged.dynamicLearning)) throw new Error(t('Истории обучения не удалось объединить. Сохранённые данные не изменены.'));
      const cloudAppearance=appearanceSettings(state.settings.appearance),customAccent=cloudAppearance.customAccent??previous.settings.appearance?.customAccent;
      merged.settings={...state.settings,appearance:{...cloudAppearance,...(customAccent?{customAccent}:{})},forecastAi:previous.settings.forecastAi,cloudSyncAccountId:previous.settings.cloudSyncAccountId,cloudStateRevision:stateRevision??previous.settings.cloudStateRevision,localMutationVersion:previous.settings.localMutationVersion,lastSyncedMutationVersion:previous.settings.lastSyncedMutationVersion,lastSyncedSnapshot:previous.settings.lastSyncedSnapshot,syncConflicts:conflicts.length?[...(previous.settings.syncConflicts??[]),...conflicts.map(conflict=>({...conflict,detectedAt:new Date().toISOString()}))].slice(-25):previous.settings.syncConflicts};
    }else if(stateRevision!==undefined)merged.settings={...previous.settings,cloudStateRevision:stateRevision};
    return JSON.stringify(previous)===JSON.stringify(merged)?previous:merged;
  },undefined,false,true), [update]);

  const addVariant = useCallback((lessonId: string, parentId: string, spec: VariantSpec, origin: ExerciseVariant['origin'], purpose: ExerciseVariant['purpose'], publication?: VariantPublication) => {
    const lesson = getPythonLesson(lessonId);
    if (lesson) update(previous => createVariant(previous, lesson, parentId, spec, origin, purpose, crypto.randomUUID(), new Date().toISOString(), publication));
  }, [update]);
  const selectVariant = useCallback((lessonId: string, id?: string) => update(previous => chooseVariant(previous, lessonId, id)), [update]);
  const requestVariantHelp = useCallback((id: string, action: ExerciseHelpAction) => update(previous => variantHelp(previous, id, action, new Date().toISOString())), [update]);
  const checkVariant = useCallback((id: string, assessment: ExerciseAssessment) => {
    const lesson = getPythonLesson(assessment.context.lessonId);
    if (lesson) update(previous => {
      const next = recordVariant(previous, id, lesson, assessment, new Date().toISOString());
      if (next !== previous && next.exerciseVariants?.items[id].attempts.at(-1)?.passed && !previous.exerciseVariants?.items[id].attempts.some(attempt => attempt.passed)) playSound('exercise');
      else if (assessment.results.some(result => !result.passed)) playSound('error');
      return next;
    });
  }, [update]);

  const checkExercise = useCallback((assessment: ExerciseAssessment) => {
    const lesson = getPythonLesson(assessment.context.lessonId);
    if (lesson) update(previous => {
      const next = recordExerciseCheck(previous, lesson, assessment, new Date().toISOString());
      if (!previous.completed[lesson.id] && next.completed[lesson.id]) playSound('lesson');
      else if (assessment.results.every(result => result.passed)) playSound('exercise');
      else playSound('error');
      return next;
    });
  }, [update]);

  const selectExercise = useCallback((lessonId: string, exerciseId: string) => {
    const lesson = getPythonLesson(lessonId);
    if (lesson) update((previous) => visitExercise(previous, lesson, exerciseId));
  }, [update]);

  const reinforceExercise = useCallback((lessonId: string, exerciseId: string) => {
    const lesson = getPythonLesson(lessonId);
    if (lesson) update((previous) => startReinforcement(previous, lesson, exerciseId, new Date().toISOString()));
  }, [update]);

  const requestExerciseHelp = useCallback((lessonId: string, exerciseId: string, action: ExerciseHelpAction, reinforcement = false) => {
    const lesson = getPythonLesson(lessonId);
    if (lesson) update((previous) => updateExerciseHelp(previous, lesson, exerciseId, action, new Date().toISOString(), reinforcement));
  }, [update]);

  const recordAttempt = useCallback((lessonId: string, results: TestResult[]) => {
    const lesson = getLesson(lessonId);
    if (!results.length || !lesson || getPythonLesson(lessonId)) return;
    const passed = results.every((result) => result.passed);
    const at = new Date().toISOString();
    update((previous) => ({
      ...previous,
      completed: passed ? { ...previous.completed, [lessonId]: at } : previous.completed,
      attempts: [...previous.attempts, { lessonId, courseId: lesson.courseId, at, passed, failedTests: results.filter((result) => !result.passed).map((result) => result.id) }],
    }));
  }, [update]);

  const selectCourse = useCallback((courseId: string | null) => {
    if ((courseId !== null && !getCourse(courseId)) || current.current.selectedCourseId === courseId) return;
    update((previous) => ({ ...previous, selectedCourseId: courseId }));
  }, [update]);

  const saveAiSetup = useCallback((choice:NonNullable<Profile['aiSetup']>,automaticErrors=true)=>update(previous=>{const at=new Date().toISOString(),enabled=choice.mode!=='none';return {...previous,aiSetup:choice,aiConsent:{enabled,at,...(enabled?{automaticErrors:{enabled:automaticErrors,at}}:{})}};},'mode'),[update]);
  useEffect(()=>{
    if (!ready || storageSessionIssue || saveState !== 'saved') return;
    if (selectedAiLearning(profile) && profile.aiConsent?.enabled === false) return;
    if (alignAiLearning(profile) !== profile) update(previous=>previous,undefined,false);
  },[ready,storageSessionIssue,saveState,profile,saveAiSetup,update]);
  const savePreferences = useCallback((interests: LearningInterest[], dailyGoal: DailyGoal | null) => {
    update((previous) => updatePreferences(previous, interests, dailyGoal, new Date().toISOString()));
  }, [update]);

  const saveOnboardingDraft = useCallback((draft: OnboardingDraft) => {
    return update(previous => ({ ...previous, onboardingDraft: draft }));
  }, [update]);

  const finishOnboarding = useCallback((interests: LearningInterest[], dailyGoal: DailyGoal | null) => {
    update((previous) => completeOnboarding(previous, interests, dailyGoal, new Date().toISOString()));
  }, [update]);

  const updateLessonLearning = useCallback((lessonId: string, event: LessonLearningEvent) => {
    const flow = getLessonFlow(lessonId);
    if (flow) update((previous) => applyLearningEvent(previous, flow, event, new Date().toISOString()));
  }, [update]);

  useEffect(() => installInteractionFeedback(() => appearanceSettings(current.current.settings.appearance)), []);

  useLayoutEffect(() => { setInterfaceLanguage(profile.settings.interfaceLanguage); }, [profile.settings.interfaceLanguage]);

  useLayoutEffect(() => {
    if (!ready) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => applyAppearance(profile.settings.theme, profile.settings.appearance, media.matches);
    apply();
    configureSound(appearanceSettings(profile.settings.appearance).sounds);
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', apply);
    if (profile.settings.theme === 'system') colorScheme.addEventListener('change', apply);
    return () => { media.removeEventListener('change', apply); colorScheme.removeEventListener('change', apply); };
  }, [ready, profile.settings.theme, profile.settings.appearance]);

  return <LearningContext.Provider value={{ acknowledgeCloudSnapshot, mergeCloudProgress, dispatchDynamic, proposeProgram, decideProgram: decideLearningProgram, addVariant, selectVariant, selectProgramVariant, requestVariantHelp, checkVariant, profile, updateLanguage, setAiConsent, setAutomaticErrorHelp, ready, storageError, storageSessionIssue, saveState, notifyStorageError, updateSettings, recordActiveLearning, selectCourse, recordAttempt, updateLessonLearning, savePreferences, finishOnboarding, saveOnboardingDraft, checkExercise, selectExercise, requestExerciseHelp, reinforceExercise, saveAiSetup }}>{children}</LearningContext.Provider>;
}

export function useLearning() {
  const context = useContext(LearningContext);
  if (!context) throw new Error('LearningProvider is required');
  return context;
}
