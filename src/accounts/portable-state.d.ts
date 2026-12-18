import type {Profile} from '../domain/types';
export type PortableState=Pick<Profile,'settings'|'selectedCourseId'|'learningPreferences'|'onboardingDraft'|'languageLearning'|'dynamicLearning'|'exerciseVariants'|'activeLearningSeconds'>;
export function portableSettings(input:unknown):Profile['settings'];
export function portableState(profile:Partial<Profile>&Pick<Profile,'settings'>):PortableState;
export interface PortableStateConflict {path:string;base:unknown;local:unknown;cloud:unknown;basePresent:boolean;localPresent:boolean;cloudPresent:boolean}
export function mergePortableStates(base:PortableState|undefined,local:PortableState,cloud:PortableState):{state:PortableState;conflicts:PortableStateConflict[]};
export function reconcileLegacyPortableState(local:PortableState,cloud:PortableState,localRevision:number,cloudRevision:number):{state:PortableState;conflicts:PortableStateConflict[];pending:boolean};
export function checkedJson<T>(value:T):T;
export const profileStateKeys:readonly string[];
export function preservePrivateCode<T>(local:unknown,remote:T):T;
