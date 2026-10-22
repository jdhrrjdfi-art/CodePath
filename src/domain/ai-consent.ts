import type { Profile } from './types';

export function automaticHelpEnabled(consent: Profile['aiConsent']) {
  return consent?.enabled === true && consent.automaticErrors?.enabled === true;
}

export function withAiConsent(profile: Profile, enabled: boolean, at: string): Profile {
  return { ...profile, aiConsent: { enabled, at } };
}

export function withAutomaticErrorHelp(profile: Profile, enabled: boolean, at: string): Profile {
  return { ...profile, aiConsent: { enabled: enabled || profile.aiConsent?.enabled === true, at, automaticErrors: { enabled, at } } };
}

export function sameTutorPermission(stored: Profile['aiConsent'], expected: Profile['aiConsent'], automatic: boolean) {
  return stored?.enabled === true && expected?.enabled === true && stored.at === expected.at &&
    (!automatic || (automaticHelpEnabled(stored) && automaticHelpEnabled(expected) && stored.automaticErrors?.at === expected.automaticErrors?.at));
}
