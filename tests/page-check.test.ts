// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { WhatsAppPage } from '../extension/src/page-adapter.ts';
import { PageCheck } from '../extension/src/page-check.ts';

const html = readFileSync('tests/fixtures/private-chat.html', 'utf8');
let page: WhatsAppPage;
const rename = (attribute: string, value: string) => {
  for (const e of document.querySelectorAll(`[${attribute}="${value}"]`)) e.setAttribute(attribute, 'renamed-by-whatsapp');
};
beforeEach(() => { document.body.innerHTML = html; page = new WhatsAppPage(document); });

describe('missing parts', () => {
  test('nothing is missing on the recorded page', () => {
    expect(page.missingParts()).toEqual([]);
  });
  test.each([
    ['conversation-info-header-chat-title', 'sohbet başlığı'],
    ['conversation-info-header', 'sohbet başlığı'],
    ['conversation-compose-box-input', 'mesaj kutusu'],
    ['conversation-panel-messages', 'mesaj listesi'],
    ['msg-container', 'mesajların içeriği'],
    ['selectable-text', 'mesajların metni'],
  ])('a renamed %s is reported as "%s"', (testid, part) => {
    rename('data-testid', testid);
    expect(page.missingParts()).toEqual([part]);
  });
  test('a renamed message id, sender and send button are reported', () => {
    for (const e of document.querySelectorAll('[data-id]')) e.removeAttribute('data-id');
    for (const t of document.querySelectorAll('footer title')) t.textContent = 'x';
    expect(page.missingParts()).toEqual(['gönder düğmesi', 'mesajlar']);
    document.body.innerHTML = html;
    for (const e of document.querySelectorAll('[data-pre-plain-text]')) e.removeAttribute('data-pre-plain-text');
    expect(page.missingParts()).toEqual(['mesajları yazan kişi']);
  });
  test('a selected chat that is not found is reported, no chat at all is not', () => {
    document.body.innerHTML = '<div id="pane-side"><div aria-selected="false"></div></div>';
    expect(page.missingParts()).toEqual([]);
    document.body.innerHTML = '<div id="pane-side"><div aria-selected="true"></div></div>';
    expect(page.missingParts()).toEqual(['açık sohbet']);
  });
  test('an empty chat is in order', () => {
    for (const e of document.querySelectorAll('[role=row]')) e.remove();
    expect(page.missingParts()).toEqual([]);
  });
});

describe('page check', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  let missing: string[];
  let relevant: boolean;
  const changes: (string[] | null)[] = [];
  const make = () => { changes.length = 0; missing = []; relevant = true; return new PageCheck(() => (relevant ? missing : []), (p) => changes.push(p)); };

  test('reports a part only when it stays missing for 3 seconds', () => {
    const check = make();
    missing = ['mesaj kutusu']; check.scan();
    vi.advanceTimersByTime(2000);
    missing = []; check.scan();
    vi.advanceTimersByTime(5000);
    expect(changes).toEqual([]);
    missing = ['mesaj kutusu']; check.scan();
    vi.advanceTimersByTime(3100);
    expect(changes).toEqual([['mesaj kutusu']]);
    expect(check.problem).toEqual(['mesaj kutusu']);
  });
  test('reports once, and again when the page is in order', () => {
    const check = make();
    missing = ['a']; check.scan(); vi.advanceTimersByTime(3100);
    check.scan(); vi.advanceTimersByTime(5000);
    missing = []; check.scan();
    expect(changes).toEqual([['a'], null]);
    expect(check.problem).toBeNull();
  });
});
