import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createProject } from '../learning/projects';
beforeEach(() => { vi.resetModules(); vi.stubGlobal('indexedDB', new IDBFactory()); });
afterEach(() => vi.unstubAllGlobals());
it('writes projects atomically and rejects a competing tab without losing the winner', async () => {
  const storage = await import('./database');
  await storage.saveProfile(storage.createProfile());
  const first = { version: 1 as const, revision: 1, projects: [createProject('Первый')] };
  const second = { ...first, projects: [createProject('Второй')] };
  const outcomes = await Promise.allSettled([storage.saveProjectLibrary(first, 0, 'guest'), storage.saveProjectLibrary(second, 0, 'guest')]);
  expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect((await storage.loadProjectLibrary('guest')).projects).toEqual(first.projects);
});
it('isolates guest and account source and refuses a queued write after a scope change', async () => {
  const storage = await import('./database');
  const profile = storage.createProfile(); await storage.saveProfile(profile);
  const library = { version: 1 as const, revision: 1, projects: [createProject('Гость')] };
  await storage.saveProjectLibrary(library, 0, 'guest');
  await storage.saveProfile({ ...profile, settings: { ...profile.settings, cloudSyncAccountId: 'synthetic-account' } });
  await expect(storage.saveProjectLibrary({ ...library, revision: 2 }, 1, 'guest')).rejects.toThrow('Профиль изменился');
  await expect(storage.loadProjectLibrary('guest')).rejects.toThrow('Профиль изменился');
  expect((await storage.loadProjectLibrary('account:synthetic-account')).projects).toEqual([]);
  await storage.saveProfile(profile);
  expect((await storage.loadProjectLibrary('guest')).projects[0].name).toBe('Гость');
});
