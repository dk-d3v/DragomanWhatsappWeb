// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { WhatsAppPage } from '../extension/src/page-adapter.ts';
import { FakeEditor, installClipboard } from './fake-editor.ts';

installClipboard();
let page: WhatsAppPage;
let editor: FakeEditor;

beforeEach(() => {
  document.body.innerHTML = readFileSync('tests/fixtures/private-chat.html', 'utf8');
  page = new WhatsAppPage(document);
  editor = new FakeEditor();
});

describe('reading the box', () => {
  test('an empty box is empty text', () => {
    expect(page.readBox()).toBe('');
  });
  test('paragraphs, empty lines, line breaks and emoji are kept', () => {
    editor.box.innerHTML = '<p><span data-lexical-text="true">Selam </span><span contenteditable="false"><span>🙂</span></span></p>'
      + '<p><br data-lexical-managed-linebreak="true"></p><p><span>iki</span><br><span>üç</span></p>';
    expect(page.readBox()).toBe('Selam 🙂\n\niki\nüç');
  });
  test('is null without a message box', () => {
    document.querySelector('footer')!.remove();
    expect(page.readBox()).toBeNull();
  });
});

describe('replacing the box', () => {
  test('puts the whole new text in the box', async () => {
    editor.set('Merhaba\ndünya');
    expect(await page.replaceBox('Hello\n\nworld 🙂')).toBe(true);
    expect(page.readBox()).toBe('Hello\n\nworld 🙂');
  });
  test('reports when the box does not hold exactly the text', async () => {
    editor.set('Merhaba');
    editor.distort = (text) => `${text}!`;
    expect(await page.replaceBox('Hello')).toBe(false);
  });
  test('does not take the box of another chat for its own', async () => {
    editor.set('Merhaba');
    editor.distort = null;
    const replaced = page.replaceBox('Hello');
    const other = editor.box.cloneNode() as HTMLElement;
    other.innerHTML = '<p><span>Hello</span></p>';
    editor.box.replaceWith(other);
    expect(await replaced).toBe(false);
  });
  test('reports when the editor ignores the paste', async () => {
    editor.set('Merhaba');
    editor.distort = null;
    expect(await page.replaceBox('Hello')).toBe(false);
  });
});

describe('sending', () => {
  test('presses the send button and reports an emptied box', async () => {
    editor.set('Hello');
    expect(await page.send()).toBe(true);
    expect(editor.sent).toEqual(['Hello']);
  });
  test('never presses the voice message button', async () => {
    expect(await page.send()).toBe(false);
    expect(editor.sent).toEqual([]);
  });
  test('reports when WhatsApp does not send', async () => {
    editor.set('Hello');
    editor.blocked = true;
    expect(await page.send()).toBe(false);
  });
});
