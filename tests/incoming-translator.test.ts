import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { IncomingTranslator, type MessageState } from '../extension/src/incoming-translator.ts';
import type { ChatMessage } from '../extension/src/page-adapter.ts';
import type { Language } from '../extension/src/settings.ts';
import type { HostResponse, TranslationItem } from '../shared/protocol.ts';

let chat: { id: string; title: string } | null;
let rows: Map<string, ChatMessage | null>;
let drawn: Map<string, MessageState>;
let retries: Map<string, () => void>;
let requests: TranslationItem[][];
let usedLanguages: string[];
let language: Language | null;
let removed: string[];
let respond: (items: TranslationItem[]) => Promise<HostResponse>;
let translator: IncomingTranslator;

const partner = (text: string | null, more: Partial<ChatMessage> = {}): ChatMessage => ({ author: 'partner', text, ...more });
const ok = async (items: TranslationItem[]): Promise<HostResponse> =>
  ({ id: 'x', type: 'result', ms: 1, items: items.map((i) => ({ key: i.key, text: `tr:${i.text}` })) });

beforeEach(() => {
  vi.useFakeTimers();
  chat = { id: 'tel:1', title: 'P' };
  rows = new Map([['old1', partner('old one')], ['old2', partner('old two')]]);
  drawn = new Map(); retries = new Map(); requests = []; usedLanguages = []; removed = [];
  language = { id: 'en', name: 'İngilizce', prompt: 'p' };
  respond = ok;
  translator = new IncomingTranslator(
    { openChat: () => chat, messageIds: () => [...rows.keys()], readMessage: (id) => rows.get(id) ?? null },
    { draw: (id, state, retry) => { if (rows.has(id)) { drawn.set(id, state); retries.set(id, retry); } }, remove: (id) => { removed.push(id); drawn.delete(id); } },
    () => language,
    (items, used) => { requests.push(items); usedLanguages.push(used.id); return respond(items); },
  );
});
afterEach(() => { vi.useRealTimers(); });

async function settle() { translator.scan(); await vi.advanceTimersByTimeAsync(1100); }
async function arrive(id: string, message: ChatMessage | null) { rows.set(id, message); translator.scan(); await vi.advanceTimersByTimeAsync(200); }

test('messages already in the chat are not translated', async () => {
  await settle();
  expect(requests).toEqual([]);
});

test('a new message from the partner is translated and drawn', async () => {
  await settle();
  await arrive('n1', partner('Hello'));
  expect(requests).toEqual([[{ key: 'n1', text: 'Hello' }]]);
  expect(drawn.get('n1')).toEqual({ status: 'done', text: 'tr:Hello' });
});

test('the pending state is shown at once', async () => {
  await settle();
  rows.set('n1', partner('Hello')); translator.scan();
  expect(drawn.get('n1')).toEqual({ status: 'pending' });
});

test('messages that arrive together travel in one request, at most 10', async () => {
  await settle();
  for (let i = 0; i < 12; i++) rows.set(`n${i}`, partner(`t${i}`));
  translator.scan(); await vi.advanceTimersByTimeAsync(200);
  expect(requests.map((r) => r.length)).toEqual([10, 2]);
});

test.each([
  ['own messages', partner('Hi', { author: 'owner' })],
  ['messages of an unknown author', partner('Hi', { author: 'unknown' })],
  ['messages without letters', partner('👍 12:30')],
])('%s are left alone', async (_name, message) => {
  await settle();
  await arrive('n1', message);
  expect(requests).toEqual([]);
  expect(drawn.size).toBe(0);
});

test('a message whose content is drawn later is translated then', async () => {
  await settle();
  await arrive('n1', null);
  expect(requests).toEqual([]);
  await arrive('n1', partner('Late'));
  expect(requests).toHaveLength(1);
});

test('older messages loaded by scrolling up are not translated', async () => {
  await settle();
  rows = new Map([['older', partner('Older')], ...rows]);
  translator.scan(); await vi.advanceTimersByTimeAsync(200);
  expect(requests).toEqual([]);
});

test('a list without any known row is taken as history, not as new messages', async () => {
  await settle();
  rows = new Map([['jump1', partner('a')], ['jump2', partner('b')]]);
  translator.scan(); await vi.advanceTimersByTimeAsync(200);
  expect(requests).toEqual([]);
});

test('switching chats starts a new baseline', async () => {
  await settle();
  chat = { id: 'tel:2', title: 'Q' };
  rows = new Map([['b1', partner('b one')]]);
  translator.scan(); await vi.advanceTimersByTimeAsync(500);
  rows.set('b2', partner('b two')); translator.scan(); await vi.advanceTimersByTimeAsync(1100);
  expect(requests).toEqual([]);
  await arrive('b3', partner('new in b'));
  expect(requests).toHaveLength(1);
});

test('a translation is drawn again when its row comes back', async () => {
  await settle();
  await arrive('n1', partner('Hello'));
  drawn.clear();
  translator.scan();
  expect(drawn.get('n1')).toEqual({ status: 'done', text: 'tr:Hello' });
  expect(requests).toHaveLength(1);
});

test('a message already in Turkish gets no second line', async () => {
  respond = async (items) => ({ id: 'x', type: 'result', ms: 1, items });
  await settle();
  await arrive('n1', partner('Merhaba'));
  expect(drawn.get('n1')).toEqual({ status: 'same' });
});

test('a failure is shown and the retry sends the message again', async () => {
  respond = async () => ({ id: 'x', type: 'error', code: 'TIMEOUT', message: 'late' });
  await settle();
  await arrive('n1', partner('Hello'));
  expect(drawn.get('n1')).toEqual({ status: 'failed', code: 'TIMEOUT', detail: 'late' });
  respond = ok;
  retries.get('n1')!(); await vi.advanceTimersByTimeAsync(200);
  expect(drawn.get('n1')).toEqual({ status: 'done', text: 'tr:Hello' });
});

test('a chat without a language is not translated, and later messages are once it has one', async () => {
  language = null;
  await settle();
  await arrive('n1', partner('Hello'));
  expect(requests).toEqual([]);
  expect(drawn.size).toBe(0);
  language = { id: 'ar', name: 'Arapça', prompt: '' };
  translator.scan();
  await arrive('n2', partner('Again'));
  expect(requests).toEqual([[{ key: 'n2', text: 'Again' }]]);
  expect(usedLanguages).toEqual(['ar']);
});

test('switching translation off removes the translations, switching it on shows them again', async () => {
  await settle();
  await arrive('n1', partner('Hello'));
  const before = language;
  language = null; translator.scan();
  expect(removed).toContain('n1');
  expect(drawn.has('n1')).toBe(false);
  language = before; translator.scan();
  expect(drawn.get('n1')).toEqual({ status: 'done', text: 'tr:Hello' });
  expect(requests).toHaveLength(1);
});

test('a message keeps the language of its chat when another chat is opened before it is sent', async () => {
  await settle();
  rows.set('n1', partner('Hello')); translator.scan();
  chat = { id: 'title:Q', title: 'Q' }; rows = new Map(); language = { id: 'ar', name: 'Arapça', prompt: '' };
  translator.scan(); await vi.advanceTimersByTimeAsync(200);
  expect(usedLanguages).toEqual(['en']);
});
