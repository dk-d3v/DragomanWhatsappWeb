// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { WhatsAppPage } from '../extension/src/page-adapter.ts';

const html = readFileSync('tests/fixtures/private-chat.html', 'utf8');
const page = new WhatsAppPage(document);
const row = (id: string) => document.querySelector(`[data-id="${id}"]`)!;
const setSender = (id: string, name: string) =>
  row(id).querySelector('[data-pre-plain-text]')!.setAttribute('data-pre-plain-text', `[18:01, 16.12.2026] ${name}: `);

beforeEach(() => { document.body.innerHTML = html; });

describe('open chat', () => {
  test('keeps its id when the label of the message box changes between number and name', () => {
    const before = page.openChat();
    document.querySelector('[data-testid="conversation-compose-box-input"]')!.setAttribute('aria-label', '@partner sohbetine bir mesaj yazın');
    expect(page.openChat()).toEqual(before);
    expect(before).toEqual({ id: 'title:@partner', title: '@partner' });
  });
  test('is identified by the title, without invisible direction marks', () => {
    document.querySelector('[data-testid="conversation-info-header-chat-title"]')!.textContent = '‎Ayşe K ';
    expect(page.openChat()).toEqual({ id: 'title:Ayşe K', title: 'Ayşe K' });
  });
  test('is null when no chat is open', () => {
    document.body.innerHTML = '<div id="side"></div>';
    expect(page.openChat()).toBeNull();
    expect(page.messageIds()).toEqual([]);
  });
});

describe('messages', () => {
  test('ids are listed in page order', () => {
    const ids = page.messageIds();
    expect(ids).toHaveLength(18);
    expect(ids[0]).toBe('3A000000000000000001');
    expect(ids.at(-1)).toBe('3A000000000000000018');
  });
  test('a row whose content WhatsApp has not drawn cannot be read yet', () => {
    expect(page.readMessage('3A000000000000000001')).toBeNull();
  });
  test('the tail of the bubble tells who wrote it', () => {
    expect(page.readMessage('3A000000000000000005')).toMatchObject({ author: 'partner' });
    expect(page.readMessage('AC000000000000000000000000000006')).toMatchObject({ author: 'owner' });
  });
  test('a follow-up bubble without a tail is told by its sender', () => {
    expect(row('3A000000000000000018').querySelector('[data-testid^="tail-"]')).toBeNull();
    expect(page.readMessage('3A000000000000000018')).toMatchObject({ author: 'partner' });
    expect(row('AC000000000000000000000000000010').querySelector('[data-testid^="tail-"]')).toBeNull();
    expect(page.readMessage('AC000000000000000000000000000010')).toMatchObject({ author: 'owner' });
  });
  test('an author that cannot be determined is unknown', () => {
    const page = new WhatsAppPage(document);
    for (const tail of document.querySelectorAll('[data-testid="tail-out"]')) tail.remove();
    setSender('3A000000000000000018', 'Somebody');
    expect(page.readMessage('3A000000000000000018')).toMatchObject({ author: 'unknown' });
  });
  test('a chat whose title differs from the sender name keeps its authors', () => {
    document.querySelector('[data-testid="conversation-info-header-chat-title"]')!.textContent = 'My friend';
    expect(page.readMessage('3A000000000000000005')).toMatchObject({ author: 'partner' });
    expect(page.readMessage('3A000000000000000018')).toMatchObject({ author: 'partner' });
  });
  test('the text leaves out the quoted message and the time', () => {
    expect(page.readMessage('3A000000000000000007')!.text).toBe('Sample text 7');
  });
  test('the text keeps emoji and line breaks', () => {
    row('3A000000000000000018').querySelector('[data-testid="selectable-text"]')!.innerHTML = 'Hi <img alt="🙂"><br>there';
    expect(page.readMessage('3A000000000000000018')!.text).toBe('Hi 🙂\nthere');
  });
  test('a message without text has null text', () => {
    row('3A000000000000000018').querySelector('[data-testid="selectable-text"]')!.remove();
    expect(page.readMessage('3A000000000000000018')!.text).toBeNull();
  });
});

describe('group', () => {
  let page: WhatsAppPage;
  beforeEach(() => {
    page = new WhatsAppPage(document);
    document.querySelector('[data-testid="conversation-info-header-chat-title"]')!.textContent = 'Our group';
    setSender('3A000000000000000014', 'Ann');
    setSender('3A000000000000000015', 'Ann');
    setSender('3A000000000000000017', 'Bob');
    setSender('3A000000000000000018', 'Bob');
  });

  test('every member is a partner, and the owner stays the owner', () => {
    for (const id of ['3A000000000000000014', '3A000000000000000015', '3A000000000000000017', '3A000000000000000018']) {
      expect(page.readMessage(id)).toMatchObject({ author: 'partner' });
    }
    expect(page.readMessage('AC000000000000000000000000000010')).toMatchObject({ author: 'owner' });
  });
  test('a follow-up bubble keeps its author after the first bubbles left the page', () => {
    page.readMessage('3A000000000000000018');
    page.readMessage('AC000000000000000000000000000010');
    for (const tail of document.querySelectorAll('[data-testid^="tail-"]')) tail.closest('[data-id]')!.remove();
    expect(page.readMessage('3A000000000000000018')).toMatchObject({ author: 'partner' });
    expect(page.readMessage('AC000000000000000000000000000010')).toMatchObject({ author: 'owner' });
  });
  test('a member whose first bubble was never drawn is a partner, because the owner is known', () => {
    row('3A000000000000000017').remove();
    expect(page.readMessage('3A000000000000000018')).toMatchObject({ author: 'partner' });
  });
  test('a follow-up bubble of a member with the name of the owner stays unknown', () => {
    setSender('3A000000000000000017', 'Owner');
    setSender('3A000000000000000018', 'Owner');
    expect(page.readMessage('3A000000000000000018')).toMatchObject({ author: 'unknown' });
  });
  test('the context tells the members apart by number and holds no names', () => {
    const context = page.contextBefore(null, 5);
    expect(context.map(({ from, speaker }) => [from, speaker])).toEqual([
      ['partner', 1], ['partner', 1], ['owner', undefined], ['partner', 2], ['partner', 2],
    ]);
    expect(JSON.stringify(context)).not.toMatch(/Ann|Bob/);
  });
  test('the open list of members counts as a suggestion, though the box does not point to it', () => {
    page.messageBox()!.setAttribute('aria-activedescendant', '');
    expect(page.isSuggesting()).toBe(false);
    document.body.insertAdjacentHTML('beforeend', '<div><button><div data-testid="contact-mention-list-item"></div></button></div>');
    expect(page.isSuggesting()).toBe(true);
  });
  test('a context with one partner has no numbers', () => {
    expect(page.contextBefore(null, 2).some((message) => 'speaker' in message)).toBe(false);
  });
});

describe('context', () => {
  test('is the last messages with text, oldest first, with their author', () => {
    const context = page.contextBefore(null, 3);
    expect(context).toHaveLength(3);
    expect(context.at(-1)).toEqual({ from: 'partner', text: page.readMessage('3A000000000000000018')!.text });
    expect(context.map((c) => c.from)).toContain('owner');
  });
  test('ends before the given message and leaves out rows that are not drawn', () => {
    const context = page.contextBefore('AC000000000000000000000000000006', 50);
    expect(context.map((c) => c.from)).toEqual(['owner', 'owner', 'partner']);
  });
  test('can be switched off, and cuts very long messages', () => {
    expect(page.contextBefore(null, 0)).toEqual([]);
    row('3A000000000000000018').querySelector('[data-testid="selectable-text"]')!.textContent = 'a'.repeat(5000);
    expect(page.contextBefore(null, 1)[0]!.text).toHaveLength(601);
  });
});
