import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { exampleScreen } from '../content/ui-screen-examples.mjs';
import { changeLibrary, createLearningScreen } from '../learning/screen-library';
import type { ScreenSpec } from '../domain/ui-screen';
beforeEach(() => { vi.resetModules(); vi.stubGlobal('indexedDB', new IDBFactory()); });
afterEach(() => vi.unstubAllGlobals());

it('retains versions privately and rejects stale concurrent library writes atomically', async () => {
  const storage = await import('./database');
  await storage.saveProfile(storage.createProfile());
  const initial = await storage.loadScreenLibrary();
  const next = changeLibrary(initial, screens => [...screens, createLearningScreen(exampleScreen() as ScreenSpec, 'prepared')]);
  const competing = changeLibrary(initial, screens => [...screens, createLearningScreen({ ...exampleScreen(), title: 'Другая вкладка' } as ScreenSpec, 'manual')]);
  const results = await Promise.allSettled([storage.saveScreenLibrary(next, 0), storage.saveScreenLibrary(competing, 0)]);
  expect(results.map(result => result.status)).toEqual(['fulfilled','rejected']);
  expect(await storage.loadScreenLibrary()).toEqual(next);
  expect((await storage.loadProfile())?.settings).not.toHaveProperty('screens');
});

it('keeps guest and account screens separate, including after an account switch', async () => {
  let storage = await import('./database');
  await storage.saveProfile(storage.createProfile());
  const guest = changeLibrary(await storage.loadScreenLibrary(), () => [createLearningScreen(exampleScreen() as ScreenSpec, 'prepared')]);
  await storage.saveScreenLibrary(guest, 0);
  const account = { ...storage.createProfile(), settings: { ...storage.createProfile().settings, cloudSyncAccountId: 'screen-owner' } };
  await storage.replaceLocalProfile(account);
  await expect(storage.saveScreenLibrary(guest, 0)).rejects.toThrow();
  vi.resetModules(); storage = await import('./database');
  expect((await storage.loadScreenLibrary()).screens).toEqual([]);
  const own = changeLibrary(await storage.loadScreenLibrary(), () => [createLearningScreen({ ...exampleScreen(), title: 'Личный экран' } as ScreenSpec, 'manual')]);
  await storage.saveScreenLibrary(own, 0);
  await storage.replaceLocalProfile(storage.createProfile());
  vi.resetModules(); storage = await import('./database');
  expect(await storage.loadScreenLibrary()).toEqual(guest);
});
