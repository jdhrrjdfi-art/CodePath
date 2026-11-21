import type { Profile } from '../domain/types';
import { nextPersonalNodeId } from './navigation';

export const selectedAiLearning = (profile: Profile) => Boolean(profile.aiSetup && profile.aiSetup.mode !== 'none');

// The chosen mode governs future learning; saved lessons and attempts stay intact.
export function alignAiLearning(profile: Profile): Profile {
  if (!selectedAiLearning(profile) || !profile.dynamicLearning) return profile;
  let changed = false;
  const programs = Object.fromEntries(Object.entries(profile.dynamicLearning.programs).map(([id, program]) => {
    if (program.providerKind === 'prepared' || !program.accepted) return [id, program];
    const currentNodeId = program.guide?.currentNodeId ?? nextPersonalNodeId(program);
    if (!currentNodeId || (program.guide?.enabled && program.personalization?.enabled)) return [id, program];
    changed = true;
    return [id, { ...program, personalization: { ...program.personalization, enabled: true, at: program.personalization?.at ?? program.createdAt },
      guide: program.guide ? { ...program.guide, enabled: true } : { version: 1 as const, enabled: true, currentNodeId, requested: [], decisions: [] } }];
  }));
  return changed ? { ...profile, dynamicLearning: { ...profile.dynamicLearning, programs } } : profile;
}
