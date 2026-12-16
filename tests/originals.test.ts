import { beforeEach, expect, test } from 'vitest';
import type { MessageState } from '../extension/src/message-view.ts';
import { Originals } from '../extension/src/originals.ts';
import type { ChatMessage } from '../extension/src/page-adapter.ts';
import { TranslationCache } from '../extension/src/translation-cache.ts';
import { FakeStorage } from './fake-storage.ts';

let rows: Map<string, ChatMessage | null>;
let drawn: Map<string, MessageState>;
let storage: FakeStorage;
let originals: Originals;
let chatId: string;
let on: boolean;
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const owner = (text: string): ChatMessage => ({ author: 'owner', text });

function open() {
  originals = new Originals(
    { openChat: () => ({ id: chatId, title: chatId }), messageIds: () => [...rows.keys()], readMessage: (id) => rows.get(id) ?? null },
    { draw: (id, state) => { drawn.set(id, state); }, remove: (id) => { drawn.delete(id); } },
    new TranslationCache(storage, () => originals.scan()),
    () => on,
  );
}
async function look() { originals.scan(); await tick(); }

beforeEach(async () => {
  rows = new Map([['old', owner('Hello')]]); drawn = new Map(); storage = new FakeStorage(); chatId = 'A'; on = true;
  open(); await look();
});

test('the Turkish original is drawn under the message it became', async () => {
  originals.sent('A', 'Hello', 'Merhaba');
  rows.set('n1', owner('Hello')); await look();
  expect(drawn.get('n1')).toEqual({ status: 'original', text: 'Merhaba' });
  expect(drawn.has('old')).toBe(false);
});

test('it is still there after a reload', async () => {
  originals.sent('A', 'Hello', 'Merhaba');
  rows.set('n1', owner('Hello')); await look();
  drawn.clear(); open(); await look();
  expect(drawn.get('n1')).toEqual({ status: 'original', text: 'Merhaba' });
});

test('a row that was on the page before sending ended is found too', async () => {
  rows.set('n1', owner('Hi')); await look();
  originals.sent('A', 'Hi', 'Selam'); await look();
  expect(drawn.get('n1')).toEqual({ status: 'original', text: 'Selam' });
});

test('two messages in a row keep their own originals', async () => {
  originals.sent('A', 'One', 'Bir'); originals.sent('A', 'Two', 'İki');
  rows.set('n1', owner('One')); rows.set('n2', owner('Two')); await look();
  expect([drawn.get('n1'), drawn.get('n2')]).toEqual([{ status: 'original', text: 'Bir' }, { status: 'original', text: 'İki' }]);
});

test('when WhatsApp shows the text differently, the order of sending decides', async () => {
  originals.sent('A', 'This is *bold*', 'Bu kalın');
  rows.set('n1', owner('This is bold')); await look();
  expect(drawn.get('n1')).toEqual({ status: 'original', text: 'Bu kalın' });
});

test('messages of the partner and other chats are not matched', async () => {
  originals.sent('A', 'Hello', 'Merhaba');
  rows.set('p', { author: 'partner', text: 'Hello' }); await look();
  expect(drawn.size).toBe(0);
  chatId = 'B'; rows = new Map([['b1', owner('Hello')]]); await look();
  expect(drawn.size).toBe(0);
});

test('nothing is drawn while translation is off', async () => {
  originals.sent('A', 'Hello', 'Merhaba');
  rows.set('n1', owner('Hello')); await look();
  on = false; await look();
  expect(drawn.size).toBe(0);
});
