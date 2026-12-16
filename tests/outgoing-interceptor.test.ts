// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ComposeView } from '../extension/src/compose-view.ts';
import { OutgoingInterceptor } from '../extension/src/outgoing-interceptor.ts';
import { WhatsAppPage } from '../extension/src/page-adapter.ts';
import type { HostResponse } from '../shared/protocol.ts';
import { FakeEditor, installClipboard } from './fake-editor.ts';

installClipboard();
let editor: FakeEditor;
let interceptor: OutgoingInterceptor;
let requests: { text: string; signal: AbortSignal }[];
let answer: (response: HostResponse) => void;
let enabled: boolean;
let sent: [string, string, string][];
const english = { id: 'en', name: 'İngilizce', prompt: 'p' };

const ok = (text: string): HostResponse => ({ id: 'x', type: 'result', ms: 1, items: [{ key: 'box', text }] });
const status = () => document.querySelector('.tt-compose')?.textContent ?? '';
const locked = () => document.querySelector('footer')!.hasAttribute('data-tt-locked');
const pause = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));
const title = () => document.querySelector('[data-testid="conversation-info-header-chat-title"]')!;

beforeEach(() => {
  document.body.innerHTML = readFileSync('tests/fixtures/private-chat.html', 'utf8');
  const page = new WhatsAppPage(document);
  editor = new FakeEditor();
  requests = []; enabled = true; sent = [];
  interceptor = new OutgoingInterceptor(window, page, new ComposeView(page), () => (enabled ? english : null), (text, language, signal) => {
    expect(language).toBe(english);
    requests.push({ text, signal });
    return new Promise((resolve) => { answer = resolve; });
  }, (...args) => sent.push(args), 300);
  interceptor.attach();
});
afterEach(() => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); // Ends a run that is still waiting.
  interceptor.detach();
});

test('Enter translates the text and sends the translation', async () => {
  editor.set('Merhaba');
  const event = editor.press('Enter');
  expect(event.defaultPrevented).toBe(true);
  expect(editor.keys).toEqual([]);
  expect(requests.map((r) => r.text)).toEqual(['Merhaba']);
  expect(locked()).toBe(true);
  expect(status()).toContain('Çevriliyor');
  answer(ok('Hello')); await pause();
  expect(editor.sent).toEqual(['Hello']);
  expect(locked()).toBe(false);
  expect(status()).toBe('');
  expect(sent).toEqual([['title:@partner', 'Hello', 'Merhaba']]);
});

test('mentioned members stay mentioned and their names are not given to the translator', async () => {
  editor.set('\u200b111@lid\u200b pastayı getir');
  editor.press('Enter');
  expect(requests[0]!.text).toBe('@member1 pastayı getir');
  let mentions: string[] = [];
  editor.box.addEventListener('paste', () => setTimeout(() => { mentions = editor.mentions; }, 10));
  answer(ok('Bring the cake, @member1')); await pause(400);
  expect(editor.sent).toEqual(['Bring the cake, @Ann Lee']);
  expect(mentions).toEqual(['\u200b111@lid\u200b']);
  expect(sent).toEqual([['title:@partner', 'Bring the cake, @Ann Lee', '@Ann Lee pastayı getir']]);
});

test('a translation that lost a mention is not sent', async () => {
  editor.set('\u200b111@lid\u200b pastayı getir');
  editor.press('Enter');
  answer(ok('Bring the cake')); await pause();
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('@Ann Lee pastayı getir');
  expect(editor.mentions).toHaveLength(1);
  expect(status()).toContain('etiket');
});

test('when WhatsApp does not send, the mentions are put back with the Turkish text', async () => {
  editor.set('\u200b111@lid\u200b pastayı getir');
  editor.press('Enter');
  editor.blocked = true;
  answer(ok('Bring the cake, @member1')); await pause(2700);
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('@Ann Lee pastayı getir');
  expect(editor.mentions).toEqual(['\u200b111@lid\u200b']);
});

test('Enter in an empty box does nothing', () => {
  editor.press('Enter');
  expect(requests).toEqual([]);
  expect(editor.keys).toEqual([]);
});

test('Shift+Enter, other keys and text composition stay with WhatsApp', () => {
  editor.set('Merhaba');
  editor.press('Enter', { shiftKey: true }); editor.press('a'); editor.press('Enter', { isComposing: true });
  expect(editor.keys).toEqual(['Shift+Enter', 'a', 'Enter']);
  expect(requests).toEqual([]);
});

test('Enter that picks from a suggestion list stays with WhatsApp', () => {
  editor.set('@a');
  editor.box.setAttribute('aria-activedescendant', 'option-1');
  editor.press('Enter');
  expect(editor.keys).toEqual(['Enter']);
});

test('Ctrl+Enter sends the text unchanged', async () => {
  editor.set('Merhaba');
  editor.press('Enter', { ctrlKey: true }); await pause();
  expect(editor.sent).toEqual(['Merhaba']);
  expect(requests).toEqual([]);
});

test('a chat without translation keeps the keys of WhatsApp', () => {
  enabled = false;
  editor.set('Merhaba');
  editor.press('Enter'); editor.press('Enter', { ctrlKey: true });
  expect(editor.keys).toEqual(['Enter', 'Ctrl+Enter']);
});

test('while locked, typing, pasting, a second Enter and the send button have no effect', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  expect(editor.press('x').defaultPrevented).toBe(true);
  editor.press('Enter'); editor.press('Enter', { ctrlKey: true });
  const transfer = new DataTransfer(); transfer.setData('text/plain', 'zzz');
  editor.box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
  const input = new InputEvent('beforeinput', { bubbles: true, cancelable: true });
  editor.box.dispatchEvent(input);
  const send = [...document.querySelectorAll('footer button')].find((b) => b.querySelector('title')?.textContent === 'ic-send-filled') as HTMLElement;
  send.click();
  await pause();
  expect(input.defaultPrevented).toBe(true);
  expect(editor.text).toBe('Merhaba');
  expect(editor.sent).toEqual([]);
  expect(requests).toHaveLength(1);
});

test('Escape cancels: nothing is sent and the Turkish text stays', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(requests[0]!.signal.aborted).toBe(true);
  expect(locked()).toBe(false);
  answer(ok('Hello')); await pause();
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('Merhaba');
  expect(status()).toBe('');
});

test('after a cancel the next Enter works and the late answer is ignored', async () => {
  editor.set('Merhaba');
  editor.press('Enter'); const late = answer;
  editor.press('Escape');
  editor.press('Enter');
  late(ok('LATE')); await pause();
  expect(editor.sent).toEqual([]);
  answer(ok('Hello')); await pause();
  expect(editor.sent).toEqual(['Hello']);
});

test('Escape comes too late once the translation is being written: the box stays locked and one message goes out', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  answer(ok('Hello'));
  while (editor.text !== 'Hello') await pause(1);
  editor.press('Escape');
  expect(locked()).toBe(true);
  editor.press('Enter');
  await pause();
  expect(editor.sent).toEqual(['Hello']);
  expect(requests).toHaveLength(1);
});

test('a message that was not sent has no original to remember', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  editor.blocked = true;
  answer(ok('Hello')); await pause(2500);
  expect(sent).toEqual([]);
});

test('a failed translation sends nothing and says why', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  answer({ id: 'x', type: 'error', code: 'HOST_UNREACHABLE', message: '' }); await pause();
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('Merhaba');
  expect(locked()).toBe(false);
  expect(status()).toBe('Gönderilmedi. Çeviri programına ulaşılamadı.');
  editor.press('a');
  expect(status()).toBe('');
});

test('no answer within the time limit counts as a failure', async () => {
  editor.set('Merhaba');
  editor.press('Enter'); await pause(400);
  expect(requests[0]!.signal.aborted).toBe(true);
  expect(editor.text).toBe('Merhaba');
  expect(status()).toContain('çok uzun sürdü');
  answer(ok('Hello')); await pause();
  expect(editor.sent).toEqual([]);
});

test('when the chat was switched, nothing is written or sent', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  title().textContent = 'Other'; editor.box.setAttribute('aria-label', 'Other'); editor.set('başka taslak');
  answer(ok('Hello')); await pause();
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('başka taslak');
  expect(status()).toContain('sohbet değişti');
  expect(locked()).toBe(false);
});

test('when the box does not take the translation, the Turkish text is put back', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  editor.distort = (text) => (text === 'Hello' ? 'Hello!' : text);
  answer(ok('Hello')); await pause(1500);
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('Merhaba');
  expect(status()).toContain('Gönderilmedi.');
});

test('when WhatsApp does not send, the Turkish text is put back', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  editor.blocked = true;
  answer(ok('Hello')); await pause(2500);
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('Merhaba');
  expect(status()).toContain('Gönderilmedi.');
});

test('a box that changed during the translation is not overwritten', async () => {
  editor.set('Merhaba');
  editor.press('Enter');
  editor.set('Merhaba canım');
  answer(ok('Hello')); await pause();
  expect(editor.sent).toEqual([]);
  expect(editor.text).toBe('Merhaba canım');
});
