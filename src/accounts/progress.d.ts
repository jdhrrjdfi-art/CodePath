import type { Profile } from '../domain/types';
export type AccountProgress = Pick<Profile, 'completed' | 'attempts'> & Required<Pick<Profile, 'lessonLearning' | 'lessonPractice'>> & { version: 1 };
export function accountProgress(input: unknown): AccountProgress;
export function mergeAccountProgress(left: unknown, right: unknown): AccountProgress;
export function mergeAccountProgressWithLocal(profile: Profile, remote: AccountProgress): Profile;
