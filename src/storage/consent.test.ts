import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withAiConsent, withAutomaticErrorHelp, sameTutorPermission } from '../domain/ai-consent';

beforeEach(() => { vi.resetModules(); globalThis.indexedDB = new IDBFactory(); });
const at = '2026-10-22T01:00:00Z';

describe('atomic consent updates within the existing profile transaction', () => {
  it('a stale study write cannot resurrect a revoked automatic permission', async () => {
    const storage = await import('./database');
    const granted = withAutomaticErrorHelp(storage.createProfile(), true, at);
    granted.completed['hello-web'] = 'historical';
    await storage.saveProfile(granted);
    const revoked = await storage.saveLearningProfile(withAutomaticErrorHelp(granted, false, at + '-new'), 'automatic');
    const result = await storage.saveLearningProfile({ ...granted, settings: { ...granted.settings, fontSize: 20 } });
    expect(result.aiConsent).toEqual(revoked.aiConsent);
    expect((await storage.loadProfile())?.aiConsent?.automaticErrors?.enabled).toBe(false);
    expect(result.settings.fontSize).toBe(20); expect(result.completed).toEqual(granted.completed);
  });
  it('permission-only edits preserve newer history and disabling automatic help cannot re-grant revoked general consent', async () => {
    const storage = await import('./database');
    const stale = withAutomaticErrorHelp(storage.createProfile(), true, at);
    await storage.saveProfile(stale);
    const newer = withAiConsent({ ...stale, completed: { 'hello-web': at } }, false, at + '-revoked');
    await storage.saveProfile(newer);
    const result = await storage.saveLearningProfile(withAutomaticErrorHelp(stale, false, at + '-auto'), 'automatic');
    expect(result.aiConsent?.enabled).toBe(false); expect(result.completed).toEqual(newer.completed);
    const changed = await storage.saveLearningProfile(withAiConsent(stale, true, at + '-explicit'), 'general');
    expect(changed.completed).toEqual(newer.completed); expect(changed.aiConsent?.automaticErrors).toBeUndefined();
  });
  it('ordinary writes cannot implicitly grant absent consent, and confirmed changes notify only after commit', async () => {
    const storage = await import('./database');
    const profile = storage.createProfile();
    await storage.saveProfile(profile);
    const notified = vi.fn(); const unsubscribe = storage.subscribeAiConsent(notified);
    expect((await storage.saveLearningProfile(withAutomaticErrorHelp(profile, true, at))).aiConsent).toBeUndefined();
    expect(notified).not.toHaveBeenCalled();
    await storage.saveLearningProfile(withAutomaticErrorHelp(profile, true, at), 'automatic');
    expect(notified).toHaveBeenCalledTimes(1);
    expect((await storage.loadProfile())?.aiConsent?.automaticErrors?.enabled).toBe(true);
    unsubscribe();
  });
  it('reset blocks the new guarded write path as well as legacy writes', async () => {
    const storage = await import('./database');
    await storage.saveProfile(storage.createProfile());
    await storage.resetLocalData();
    await expect(storage.saveLearningProfile(storage.createProfile())).rejects.toThrow('приостановлена');
  });
  it('an incompatible stored profile aborts a consent edit without overwriting records or announcing success', async () => {
    const storage = await import('./database');
    const profile = storage.createProfile();
    const incompatible = { ...profile, version: 999 };
    await storage.saveProfile(incompatible as unknown as typeof profile);
    const notified = vi.fn(); const unsubscribe = storage.subscribeAiConsent(notified);
    await expect(storage.saveLearningProfile(withAutomaticErrorHelp(profile, true, at), 'automatic')).rejects.toThrow('Формат профиля');
    expect(await storage.loadProfile()).toEqual(incompatible);
    expect(notified).not.toHaveBeenCalled();
    unsubscribe();
  });
  it('request authorization rejects revocation, replacement and stale epochs, not just missing consent', () => {
    const consent = withAutomaticErrorHelp({ version: 1 } as any, true, at).aiConsent;
    expect(sameTutorPermission(consent, consent, true)).toBe(true);
    expect(sameTutorPermission(undefined, consent, true)).toBe(false);
    expect(sameTutorPermission({ ...consent!, enabled: false }, consent, true)).toBe(false);
    expect(sameTutorPermission({ ...consent!, at: 'later' }, consent, true)).toBe(false);
    expect(sameTutorPermission({ ...consent!, automaticErrors: undefined }, consent, true)).toBe(false);
    expect(sameTutorPermission({ ...consent!, automaticErrors: undefined }, consent, false)).toBe(true);
  });
});
it('a stale tab cannot restore AI after an explicit no-AI choice',async()=>{
 const storage=await import('./database');
 const original=storage.createProfile();original.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};
 await storage.saveProfile(withAiConsent(original,true,at));
 const disabled={...original,aiSetup:{...original.aiSetup,mode:'none' as const},aiConsent:{enabled:false,at:at+'-off'}};
 await storage.saveLearningProfile(disabled,'mode');
 const stale=await storage.saveLearningProfile(original);
 expect(stale.aiSetup?.mode).toBe('none');expect(stale.aiConsent?.enabled).toBe(false);
 const on=await storage.saveLearningProfile({...stale,aiSetup:original.aiSetup,aiConsent:{enabled:true,at:at+'-on'}},'mode');
 expect(on.aiSetup?.mode).toBe('local');expect(on.aiConsent?.enabled).toBe(true);
});
