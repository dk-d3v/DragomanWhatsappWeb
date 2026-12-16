import { beforeEach, expect, test, vi } from 'vitest';
import { TranslationCache } from '../extension/src/translation-cache.ts';
import { FakeStorage } from './fake-storage.ts';

let storage: FakeStorage;
let loaded: ReturnType<typeof vi.fn<() => void>>;
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const open = (limit?: number) => new TranslationCache(storage, loaded, limit);

beforeEach(() => { storage = new FakeStorage(); loaded = vi.fn(); });

test('an entry is unknown until it was looked up', async () => {
  const cache = open();
  cache.need(['a']);
  expect(cache.isKnown('a')).toBe(false);
  await tick();
  expect(loaded).toHaveBeenCalledOnce();
  expect(cache.isKnown('a')).toBe(true);
  expect(cache.translation('a', 'Hello')).toBeNull();
});

test('translations and originals are there again after a restart', async () => {
  const first = open();
  first.putTranslation('a', 'Hello', 'Merhaba', 'en');
  first.putOriginal('b', 'Selam');
  await tick();
  const cache = open();
  cache.need(['a', 'b']); await tick();
  expect(cache.translation('a', 'Hello')).toBe('Merhaba');
  expect(cache.original('b')).toBe('Selam');
  expect(cache.original('a')).toBeNull();
  expect(storage.data.get('tr:a')).toMatchObject({ text: 'Merhaba', languageId: 'en' });
});

test('a translation of an earlier wording of the message is not used', async () => {
  const cache = open();
  cache.putTranslation('a', 'Hello', 'Merhaba', 'en');
  expect(cache.translation('a', 'Hello, edited')).toBeNull();
});

test('known entries are not looked up again', async () => {
  const cache = open();
  cache.need(['a']); await tick();
  const get = vi.spyOn(storage, 'get');
  cache.need(['a']); await tick();
  expect(get).not.toHaveBeenCalled();
  cache.need(['a', 'b']); await tick();
  expect(get).toHaveBeenCalledWith(['tr:b', 'orig:b']);
});

test('a storage failure counts as "nothing stored" and loses no translation on screen', async () => {
  storage.broken = true;
  const cache = open();
  cache.need(['a']); await tick();
  expect(cache.isKnown('a')).toBe(true);
  cache.putTranslation('a', 'Hello', 'Merhaba', 'en'); await tick();
  expect(cache.translation('a', 'Hello')).toBe('Merhaba');
});

test('past the limit the oldest entries go, and nothing else', async () => {
  storage.data.set('settings', { model: 'haiku' });
  storage.data.set('chat:title:A', { languageId: 'en', title: 'A' });
  for (let i = 0; i < 12; i++) storage.data.set(i % 2 ? `tr:${i}` : `orig:${i}`, { text: 'x', at: i });
  await open(10).trim();
  const left = [...storage.data.keys()];
  expect(left).toContain('settings');
  expect(left).toContain('chat:title:A');
  expect(left.filter((k) => /^(tr|orig):/.test(k)).map((k) => Number(k.split(':')[1])).sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test('nothing is removed up to the limit', async () => {
  for (let i = 0; i < 10; i++) storage.data.set(`tr:${i}`, { text: 'x', at: i });
  await open(10).trim();
  expect(storage.data.size).toBe(10);
});
