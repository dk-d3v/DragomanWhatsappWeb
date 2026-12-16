// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, expect, test, vi } from 'vitest';
import { MessageView, showNotice } from '../extension/src/message-view.ts';
import { WhatsAppPage } from '../extension/src/page-adapter.ts';

const id = '3A000000000000000018';
let page: WhatsAppPage;
let view: MessageView;
const blocks = () => document.querySelectorAll(`[data-id="${id}"] .tt-translation`);

beforeEach(() => {
  document.body.innerHTML = readFileSync('tests/fixtures/private-chat.html', 'utf8');
  page = new WhatsAppPage(document);
  view = new MessageView(page);
});

test('the translation replaces the pending line in the same bubble', () => {
  view.draw(id, { status: 'pending' }, () => {});
  expect(blocks()[0]!.textContent).toBe('Çevriliyor…');
  view.draw(id, { status: 'done', text: 'Merhaba\nDünya' }, () => {});
  expect(blocks()).toHaveLength(1);
  expect(blocks()[0]!.querySelector('.tt-text')!.textContent).toBe('Merhaba\nDünya');
  expect(blocks()[0]!.getAttribute('lang')).toBe('tr');
});

test('message text is never inserted as HTML', () => {
  view.draw(id, { status: 'done', text: '<img src=x onerror=alert(1)>' }, () => {});
  expect(blocks()[0]!.querySelector('img')).toBeNull();
});

test('drawing does not change the text read from the message', () => {
  const before = page.readMessage(id)!.text;
  view.draw(id, { status: 'done', text: 'Merhaba' }, () => {});
  expect(page.readMessage(id)!.text).toBe(before);
});

test('an unchanged state is not drawn again, so the page observer comes to rest', async () => {
  view.draw(id, { status: 'done', text: 'a' }, () => {});
  const seen = vi.fn();
  new MutationObserver(seen).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  view.draw(id, { status: 'done', text: 'a' }, () => {});
  await Promise.resolve();
  expect(seen).not.toHaveBeenCalled();
});

test('a failure names the problem and offers a retry that WhatsApp does not see', () => {
  const retry = vi.fn();
  const whatsapp = vi.fn();
  document.querySelector('#main')!.addEventListener('keydown', whatsapp);
  document.querySelector('#main')!.addEventListener('click', whatsapp);
  view.draw(id, { status: 'failed', code: 'CLAUDE_NOT_FOUND', detail: '' }, retry);
  expect(blocks()[0]!.textContent).toContain('Claude Code bu bilgisayarda bulunamadı.');
  const button = blocks()[0]!.querySelector('button')!;
  expect(button.textContent).toBe('Tekrar dene');
  button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  button.click();
  expect(retry).toHaveBeenCalledOnce();
  expect(whatsapp).not.toHaveBeenCalled();
});

test('nothing is drawn for a hidden state or a missing row', () => {
  view.draw(id, { status: 'pending' }, () => {});
  view.draw(id, { status: 'same' }, () => {});
  expect(blocks()).toHaveLength(0);
  expect(() => view.draw('gone', { status: 'pending' }, () => {})).not.toThrow();
});

test('the notice appears once under the chat header and can be removed', () => {
  const open = vi.fn();
  showNotice(page, { text: 'Sorun var', action: { text: 'Durumu göster', run: open } });
  showNotice(page, { text: 'Sorun var', action: { text: 'Durumu göster', run: open } });
  const notices = document.querySelectorAll('[role="status"].tt-notice');
  expect(notices).toHaveLength(1);
  expect(notices[0]!.previousElementSibling!.tagName).toBe('HEADER');
  notices[0]!.querySelector('button')!.click();
  expect(open).toHaveBeenCalledOnce();
  showNotice(page, { text: 'Başka' });
  expect(document.querySelector('.tt-notice')!.textContent).toBe('Başka');
  showNotice(page, null);
  expect(document.querySelector('.tt-notice')).toBeNull();
});

test('a translation can be removed', () => {
  view.draw(id, { status: 'done', text: 'a' }, () => {});
  view.remove(id);
  expect(blocks()).toHaveLength(0);
});

test('a translation can be asked for and asked for again, by buttons with a name', () => {
  const act = vi.fn();
  view.draw(id, { status: 'offer' }, act);
  expect(blocks()[0]!.querySelector('button')!.textContent).toBe('Çevir');
  blocks()[0]!.querySelector('button')!.click();
  view.draw(id, { status: 'done', text: 'a' }, act);
  const again = blocks()[0]!.querySelector('button')!;
  expect(again.getAttribute('aria-label')).toBe('Yeniden çevir');
  again.click();
  expect(act).toHaveBeenCalledTimes(2);
});

test('the Turkish original has no button', () => {
  view.draw(id, { status: 'original', text: 'Merhaba' }, () => {});
  expect(blocks()[0]!.textContent).toBe('Merhaba');
  expect(blocks()[0]!.querySelector('button')).toBeNull();
});

test('a message that needs no translation gets a word only when the owner asked', () => {
  view.draw(id, { status: 'same', asked: true }, () => {});
  expect(blocks()[0]!.textContent).toBe('Zaten Türkçe');
  view.draw(id, { status: 'same' }, () => {});
  expect(blocks()).toHaveLength(0);
});

test('without a chat header the notice still appears on the page, and moves back later', () => {
  const header = document.querySelector('header')!;
  const parent = header.parentElement!;
  header.remove();
  showNotice(page, { text: 'Sorun var' });
  expect(document.body.querySelector(':scope > .tt-notice')!.textContent).toBe('Sorun var');
  parent.prepend(header);
  showNotice(page, { text: 'Sorun var' });
  expect(document.querySelectorAll('.tt-notice')).toHaveLength(1);
  expect(header.nextElementSibling!.className).toBe('tt-notice');
});
