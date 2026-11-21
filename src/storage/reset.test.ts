import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); globalThis.indexedDB = new IDBFactory(); });

function openDatabase(version?: number) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai', version);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

describe('explicit local reset', () => {
  it('also clears future stores and opens a higher schema without changing it before explicit reset', async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open('codepath-ai', 4);
      request.onupgradeneeded = () => { for (const name of ['profile', 'drafts', 'experiments']) request.result.createObjectStore(name).put('synthetic record', 'fixture'); };
      request.onsuccess = () => { request.result.close(); resolve(); };
    });
    const storage = await import('./database');
    await storage.loadProfile();
    const existing = await openDatabase();
    expect(existing.version).toBe(4);
    existing.close();
    await storage.resetLocalData();
    const fresh = await openDatabase();
    expect(fresh.version).toBe(5);
    expect(await new Promise<number>((resolve) => { const read = fresh.transaction('experiments').objectStore('experiments').count(); read.onsuccess = () => resolve(read.result); })).toBe(0);
    fresh.close();
  });
  it('clears every user record and draft, preserving only a new technical generation', async () => {
    const storage = await import('./database');
    await storage.saveProfile({ ...storage.createProfile(), completed: { 'hello-web': 'old' } });
    await storage.saveSourceDraft('python', 'playground', 'print("test fixture")');
    const before = await openDatabase();
    const version = before.version;
    before.close();
    await storage.resetLocalData();
    const fresh = await import('./database');
    expect(fresh.storageWritable()).toBe(false);
    vi.resetModules();
    const restored = await import('./database');
    expect(await restored.loadProfile()).toBeUndefined();
    expect(await restored.loadSourceDraft('python', 'playground')).toBeUndefined();
    const db = await openDatabase();
    expect(db.version).toBe(version + 1);
    const keys = await new Promise<IDBValidKey[]>((resolve) => { const read = db.transaction('profile').objectStore('profile').getAllKeys(); read.onsuccess = () => resolve(read.result); });
    expect(keys).toEqual(['__codepath_storage_epoch__']);
    db.close();
  });

  it('rejects writes that were awaiting a connection when reset started', async () => {
    const storage = await import('./database');
    await storage.saveProfile(storage.createProfile());
    const pending = storage.saveSourceDraft('python', 'playground', 'stale fixture').catch(() => undefined);
    await storage.resetLocalData();
    await pending;
    await expect(storage.saveProfile(storage.createProfile())).rejects.toThrow('приостановлена');
    vi.resetModules();
    const fresh = await import('./database');
    expect(await fresh.loadProfile()).toBeUndefined();
    expect(await fresh.loadSourceDraft('python', 'playground')).toBeUndefined();
  });

  it('aborts a blocked request instead of deleting later after the blocker closes', async () => {
    const storage = await import('./database');
    const profile = { ...storage.createProfile(), completed: { saved: 'fixture' } };
    await storage.saveProfile(profile);
    const blocker = await openDatabase();
    await expect(storage.resetLocalData()).rejects.toThrow('другая вкладка');
    blocker.close();
    vi.resetModules();
    const fresh = await import('./database');
    expect(await fresh.loadProfile()).toEqual(profile);
    const db = await openDatabase();
    expect(db.version).toBe(1);
    db.close();
  });

  it('lets a cooperative connection finish closing before declaring reset blocked', async () => {
    const storage = await import('./database');
    await storage.saveProfile({ ...storage.createProfile(), completed: { saved: 'fixture' } });
    await storage.saveSourceDraft('python', 'playground', 'old synthetic draft');
    const closing = await openDatabase();
    closing.onversionchange = () => { setTimeout(() => closing.close(), 25); };
    await storage.resetLocalData();
    vi.resetModules();
    const fresh = await import('./database');
    expect(await fresh.loadProfile()).toBeUndefined();
    expect(await fresh.loadSourceDraft('python', 'playground')).toBeUndefined();
    const db = await openDatabase();
    expect(db.version).toBe(2);
    db.close();
  });

  it('invalidates a stale session when the persisted generation changes', async () => {
    const storage = await import('./database');
    await storage.saveProfile(storage.createProfile());
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const transaction = db.transaction('profile', 'readwrite');
      transaction.objectStore('profile').put('new-test-generation', '__codepath_storage_epoch__');
      transaction.oncomplete = () => resolve();
    });
    await expect(storage.saveSourceDraft('python', 'playground', 'old fixture')).rejects.toThrow('Поколение');
    expect(storage.storageWritable()).toBe(false);
    db.close();
  });

  it('does not modify data when access to the reset upgrade is denied', async () => {
    const storage = await import('./database');
    const profile = storage.createProfile();
    await storage.saveProfile(profile);
    const original = indexedDB.open.bind(indexedDB);
    const spy = vi.spyOn(indexedDB, 'open').mockImplementation((name, version) => {
      if (version) throw new DOMException('Synthetic denied access', 'SecurityError');
      return original(name);
    });
    await expect(storage.resetLocalData()).rejects.toThrow('браузер запретил');
    spy.mockRestore();
    vi.resetModules();
    const fresh = await import('./database');
    expect(await fresh.loadProfile()).toEqual(profile);
  });
});
