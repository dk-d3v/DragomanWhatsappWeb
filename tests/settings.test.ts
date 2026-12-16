import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ChatLanguages } from '../extension/src/chat-languages.ts';
import { DEFAULT_SETTINGS, loadSettings, parseSettings, problemsIn, saveSettings } from '../extension/src/settings.ts';
import { FakeStorage } from './fake-storage.ts';

let storage: FakeStorage;
beforeEach(() => { storage = new FakeStorage(); });

describe('settings', () => {
  test('a first installation has English and Arabic with a starter prompt, Haiku and 15 context messages', async () => {
    const settings = await loadSettings(storage);
    expect(settings.languages.map((l) => l.name)).toEqual(['İngilizce', 'Arapça']);
    expect(settings.languages.every((l) => l.prompt.length > 0)).toBe(true);
    expect(settings).toMatchObject({ model: 'haiku', contextSize: 15 });
  });
  test('saved settings are read back', async () => {
    const settings = { ...DEFAULT_SETTINGS, model: 'sonnet' as const, contextSize: 0, languages: [{ id: 'x', name: 'Rusça', prompt: '' }] };
    await saveSettings(storage, settings);
    expect(await loadSettings(storage)).toEqual(settings);
  });
  test('an empty language list is kept, damaged parts fall back to the defaults', () => {
    expect(parseSettings({ ...DEFAULT_SETTINGS, languages: [] }).languages).toEqual([]);
    expect(parseSettings({ model: 'gpt', contextSize: -3, languages: 'no' })).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });
  test('problems name the language and the field', () => {
    const languages = [{ id: 'a', name: 'Rusça', prompt: '' }, { id: 'b', name: ' rusça ', prompt: '' }, { id: 'c', name: ' ', prompt: '' }];
    expect(problemsIn({ ...DEFAULT_SETTINGS, languages })).toEqual([
      { field: 'name:b', text: 'Bu adda bir dil zaten var.' },
      { field: 'name:c', text: 'Dilin adını yazın.' },
    ]);
    expect(problemsIn({ ...DEFAULT_SETTINGS, contextSize: 51 })).toEqual([{ field: 'context', text: '0 ile 50 arasında bir tam sayı yazın.' }]);
    expect(problemsIn(DEFAULT_SETTINGS)).toEqual([]);
  });
});

describe('chat languages', () => {
  const open = async () => { const c = new ChatLanguages(storage, () => {}); await c.load(); return c; };

  test('a chat has no language until one is assigned', async () => {
    const chats = await open();
    expect(chats.languageOf('title:A')).toBeNull();
    await chats.assign({ id: 'title:A', title: 'A' }, 'ar');
    expect(chats.languageOf('title:A')).toMatchObject({ id: 'ar', name: 'Arapça' });
    expect(chats.languageOf('title:B')).toBeNull();
  });
  test('the assignment is still there after a restart', async () => {
    await (await open()).assign({ id: 'title:A', title: 'A' }, 'en');
    expect((await open()).languageOf('title:A')).toMatchObject({ id: 'en' });
    expect(storage.data.get('chat:title:A')).toEqual({ languageId: 'en', title: 'A' });
  });
  test('switching it off removes the stored assignment', async () => {
    const chats = await open();
    await chats.assign({ id: 'title:A', title: 'A' }, 'en');
    await chats.assign({ id: 'title:A', title: 'A' }, null);
    expect(chats.languageOf('title:A')).toBeNull();
    expect(storage.data.has('chat:title:A')).toBe(false);
  });
  test('a prompt edited in the settings applies at once and is announced', async () => {
    const changed = vi.fn();
    const chats = new ChatLanguages(storage, changed); await chats.load();
    await chats.assign({ id: 'title:A', title: 'A' }, 'en');
    changed.mockClear();
    await saveSettings(storage, { ...DEFAULT_SETTINGS, languages: [{ id: 'en', name: 'İngilizce', prompt: 'Very formal.' }] });
    expect(chats.languageOf('title:A')!.prompt).toBe('Very formal.');
    expect(changed).toHaveBeenCalled();
  });
  test('a chat whose language was deleted counts as unassigned', async () => {
    const chats = await open();
    await chats.assign({ id: 'title:A', title: 'A' }, 'ar');
    await saveSettings(storage, { ...DEFAULT_SETTINGS, languages: DEFAULT_SETTINGS.languages.slice(0, 1) });
    expect(chats.languageOf('title:A')).toBeNull();
  });
  test('an assignment that cannot be stored is not used', async () => {
    const chats = await open();
    storage.broken = true;
    await expect(chats.assign({ id: 'title:A', title: 'A' }, 'en')).rejects.toThrow();
    expect(chats.languageOf('title:A')).toBeNull();
  });
});
