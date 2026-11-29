import type {Profile} from '../domain/types';
export type PortableState=Pick<Profile,'settings'|'selectedCourseId'|'learningPreferences'|'onboardingDraft'|'languageLearning'|'dynamicLearning'|'exerciseVariants'|'activeLearningSeconds'>;
export function portableSettings(input:unknown):Profile['settings'];
export function portableState(profile:Partial<Profile>&Pick<Profile,'settings'>):PortableState;
export function checkedJson<T>(value:T):T;
export const profileStateKeys:readonly string[];
export function preservePrivateCode<T>(local:unknown,remote:T):T;
