import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { IncomingTranslator } from '../extension/src/incoming-translator.ts';
import type { MessageState } from '../extension/src/message-view.ts';
import type { ChatMessage } from '../extension/src/page-adapter.ts';
import type { Language } from '../extension/src/settings.ts';
import { TranslationCache } from '../extension/src/translation-cache.ts';
import type { ContextMessage, HostResponse, TranslationItem } from '../shared/protocol.ts';
import { FakeStorage } from './fake-storage.ts';

let chat: { id: string; title: string } | null;
let rows: Map<string, ChatMessage | null>;
let drawn: Map<string, MessageState>;
let actions: Map<string, () => void>;
let removed: string[];
let language: Language | null;
let requests: { items: TranslationItem[]; language: string; context: ContextMessage[] }[];
let respond: (items: TranslationItem[]) => Promise<HostResponse>;
let storage: FakeStorage;
let limits: (string | null)[];
let translator: IncomingTranslator;

const english = { id: 'en', name: 'İngilizce', prompt: 'p' };
const arabic = { id: 'ar', name: 'Arapça', prompt: '' };
const partner = (text: string | null): ChatMessage => ({ author: 'partner', text });
const owner = (text: string): ChatMessage => ({ author: 'owner', text });
const ok = async (items: TranslationItem[]): Promise<HostResponse> =>
  ({ id: 'x', type: 'result', ms: 1, items: items.map((i) => ({ key: i.key, text: `tr:${i.text}` })) });
const keys = () => requests.map((r) => r.items.map((i) => i.key));

function open() {
  const cache = new TranslationCache(storage, () => translator.scan());
  translator = new IncomingTranslator({
    page: {
      openChat: () => chat, messageIds: () => [...rows.keys()], readMessage: (id) => rows.get(id) ?? null,
      contextBefore: (id, size) => [{ from: 'partner', text: `before ${id}, ${size}` }],
    },
    view: {
      draw: (id, state, act) => { if (rows.has(id)) { drawn.set(id, state); actions.set(id, act); } },
      remove: (id) => { removed.push(id); drawn.delete(id); },
    },
    cache,
    language: () => language,
    contextSize: () => 15,
    onLimit: (detail) => limits.push(detail),
    send: (items, used, context) => { requests.push({ items, language: used.id, context }); return respond(items); },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  chat = { id: 'title:P', title: 'P' };
  rows = new Map();
  drawn = new Map(); actions = new Map(); requests = []; removed = []; limits = [];
  language = english; respond = ok; storage = new FakeStorage();
  open();
});
afterEach(() => { vi.useRealTimers(); });

async function settle() { translator.scan(); await vi.advanceTimersByTimeAsync(1400); }
async function arrive(id: string, message: ChatMessage | null) { rows.set(id, message); translator.scan(); await vi.advanceTimersByTimeAsync(250); }

test('opening a chat translates its newest 20 messages from the partner, the newest 10 first', async () => {
  for (let i = 1; i <= 30; i++) { rows.set(`p${i}`, partner(`t${i}`)); rows.set(`o${i}`, owner('mine')); }
  await settle();
  expect(keys()).toEqual([
    Array.from({ length: 10 }, (_, i) => `p${21 + i}`),
    Array.from({ length: 10 }, (_, i) => `p${11 + i}`),
  ]);
  expect(drawn.get('p30')).toEqual({ status: 'done', text: 'tr:t30' });
  expect(drawn.get('p10')).toEqual({ status: 'offer' });
  expect(drawn.has('o30')).toBe(false);
});

test('an older message is translated when its button is pressed', async () => {
  for (let i = 1; i <= 21; i++) rows.set(`p${i}`, partner(`t${i}`));
  await settle();
  requests = [];
  actions.get('p1')!(); await vi.advanceTimersByTimeAsync(200);
  expect(keys()).toEqual([['p1']]);
  expect(drawn.get('p1')).toEqual({ status: 'done', text: 'tr:t1' });
});

test('messages loaded by scrolling up get a button and send nothing', async () => {
  rows.set('a', partner('A'));
  await settle();
  requests = [];
  rows = new Map([...Array.from({ length: 40 }, (_, i): [string, ChatMessage] => [`old${i}`, partner(`o${i}`)]), ...rows]);
  translator.scan(); await vi.advanceTimersByTimeAsync(1400);
  expect(requests).toEqual([]);
  expect(drawn.get('old0')).toEqual({ status: 'offer' });
});

test('a list without any known row is history, not new messages', async () => {
  rows.set('a', partner('A'));
  await settle();
  requests = [];
  rows = new Map([['j1', partner('x')], ['j2', partner('y')]]);
  translator.scan(); await vi.advanceTimersByTimeAsync(300);
  expect(requests).toEqual([]);
  expect(drawn.get('j2')).toEqual({ status: 'offer' });
});

test('one of the newest 20 that WhatsApp draws later is translated then', async () => {
  rows.set('shell', null); rows.set('a', partner('A'));
  await settle();
  expect(keys()).toEqual([['a']]);
  await arrive('shell', partner('Late'));
  expect(keys()).toEqual([['a'], ['shell']]);
});

test('a new message is shown as pending at once, then translated', async () => {
  await settle();
  rows.set('n1', partner('Hello')); translator.scan(); await vi.advanceTimersByTimeAsync(10);
  expect(drawn.get('n1')).toEqual({ status: 'pending' });
  await vi.advanceTimersByTimeAsync(200);
  expect(drawn.get('n1')).toEqual({ status: 'done', text: 'tr:Hello' });
});

test('a request carries the messages before its first item as context', async () => {
  await settle();
  rows.set('n1', partner('One')); rows.set('n2', partner('Two')); translator.scan(); await vi.advanceTimersByTimeAsync(250);
  expect(requests[0]!.context).toEqual([{ from: 'partner', text: 'before n1, 15' }]);
});

test.each([
  ['own messages', owner('Hi')],
  ['messages of an unknown author', { author: 'unknown', text: 'Hi' } as ChatMessage],
  ['messages without letters', partner('👍 12:30')],
  ['messages without text', partner(null)],
])('%s are left alone', async (_name, message) => {
  await settle();
  await arrive('n1', message);
  expect(requests).toEqual([]);
  expect(drawn.size).toBe(0);
});

test('reopening a chat after a restart shows its translations without a request', async () => {
  rows.set('a', partner('A'));
  await settle();
  requests = []; drawn.clear();
  open();
  translator.scan(); await vi.advanceTimersByTimeAsync(20);
  expect(drawn.get('a')).toEqual({ status: 'done', text: 'tr:A' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(requests).toEqual([]);
});

test('"translate again" asks again and replaces the stored translation', async () => {
  rows.set('a', partner('A'));
  await settle();
  respond = async (items) => ({ id: 'x', type: 'result', ms: 1, items: items.map((i) => ({ key: i.key, text: 'better' })) });
  actions.get('a')!(); await vi.advanceTimersByTimeAsync(200);
  expect(drawn.get('a')).toEqual({ status: 'done', text: 'better' });
  expect(storage.data.get('tr:a')).toMatchObject({ text: 'better' });
});

test('an edited message is translated again', async () => {
  rows.set('a', partner('A'));
  await settle();
  await arrive('a', partner('A edited'));
  expect(drawn.get('a')).toEqual({ status: 'done', text: 'tr:A edited' });
});

test('a message already in Turkish gets no second line, also after a restart', async () => {
  respond = async (items) => ({ id: 'x', type: 'result', ms: 1, items });
  rows.set('a', partner('Merhaba'));
  await settle();
  expect(drawn.get('a')).toEqual({ status: 'same' });
  requests = []; open(); await settle();
  expect(requests).toEqual([]);
  expect(drawn.get('a')).toEqual({ status: 'same' });
});

test('a failure is shown, not stored, and the button tries again', async () => {
  respond = async () => ({ id: 'x', type: 'error', code: 'TIMEOUT', message: 'late' });
  await settle();
  await arrive('n1', partner('Hello'));
  expect(drawn.get('n1')).toEqual({ status: 'failed', code: 'TIMEOUT', detail: 'late' });
  expect(storage.data.size).toBe(0);
  respond = ok;
  actions.get('n1')!(); await vi.advanceTimersByTimeAsync(200);
  expect(drawn.get('n1')).toEqual({ status: 'done', text: 'tr:Hello' });
});

test('a chat without a language is left alone; choosing one translates the newest messages', async () => {
  language = null;
  rows.set('a', partner('A'));
  await settle();
  await arrive('n1', partner('Hello'));
  expect(requests).toEqual([]);
  expect(drawn.size).toBe(0);
  language = arabic;
  await settle();
  expect(keys()).toEqual([['a', 'n1']]);
  expect(requests[0]!.language).toBe('ar');
});

test('switching translation off removes everything drawn, switching it on shows it again', async () => {
  rows.set('a', partner('A'));
  await settle();
  language = null; translator.scan();
  expect(removed).toContain('a');
  language = english; translator.scan(); await vi.advanceTimersByTimeAsync(10);
  expect(drawn.get('a')).toEqual({ status: 'done', text: 'tr:A' });
  expect(requests).toHaveLength(1);
});

test('a message keeps the language and context of its chat when another chat is opened before it is sent', async () => {
  await settle();
  rows.set('n1', partner('Hello')); translator.scan(); await vi.advanceTimersByTimeAsync(10);
  chat = { id: 'title:Q', title: 'Q' }; rows = new Map(); language = arabic;
  translator.scan(); await vi.advanceTimersByTimeAsync(200);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ language: 'en', context: [{ text: 'before n1, 15' }] });
  expect(storage.data.get('tr:n1')).toMatchObject({ text: 'tr:Hello' });
});

test('asking for a message that is already in Turkish says so', async () => {
  for (let i = 1; i <= 21; i++) rows.set(`p${i}`, partner(`t${i}`));
  await settle();
  respond = async (items) => ({ id: 'x', type: 'result', ms: 1, items });
  actions.get('p1')!(); await vi.advanceTimersByTimeAsync(200);
  expect(drawn.get('p1')).toEqual({ status: 'same', asked: true });
});

test('the usage limit is reported once, the messages only offer a translation, and it is cleared by the next success', async () => {
  respond = async () => ({ id: 'x', type: 'error', code: 'USAGE_LIMIT', message: 'resets 6pm' });
  for (let i = 1; i <= 15; i++) rows.set(`p${i}`, partner(`t${i}`));
  await settle();
  expect(limits).toEqual(['resets 6pm']);
  expect(drawn.get('p15')).toEqual({ status: 'offer' });
  respond = ok;
  actions.get('p15')!(); await vi.advanceTimersByTimeAsync(200);
  expect(limits).toEqual(['resets 6pm', null]);
  expect(drawn.get('p15')).toEqual({ status: 'done', text: 'tr:t15' });
});
