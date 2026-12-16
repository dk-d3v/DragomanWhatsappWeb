// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, expect, test, vi } from 'vitest';
import { drawLanguageControl, removeLanguageControl } from '../extension/src/language-control.ts';
import { WhatsAppPage } from '../extension/src/page-adapter.ts';
import { DEFAULT_SETTINGS } from '../extension/src/settings.ts';

const { languages } = DEFAULT_SETTINGS;
let page: WhatsAppPage;
const select = () => document.querySelector<HTMLSelectElement>('header .tt-language')!;

beforeEach(() => {
  document.body.innerHTML = readFileSync('tests/fixtures/private-chat.html', 'utf8');
  page = new WhatsAppPage(document);
});

test('offers every language and "off", and has a name for screen readers', () => {
  drawLanguageControl(page, languages, null, () => {});
  expect([...select().options].map((o) => o.text)).toEqual(['Çeviri kapalı', 'İngilizce', 'Arapça']);
  expect(select().value).toBe('');
  expect(select().getAttribute('aria-label')).toBe('Bu sohbetin çeviri dili');
  expect(select().previousElementSibling!.getAttribute('data-testid')).toBe('conversation-info-header');
});

test('reports the choice, and null for "off"', () => {
  const choose = vi.fn();
  drawLanguageControl(page, languages, 'en', choose);
  expect(select().value).toBe('en');
  select().value = 'ar'; select().dispatchEvent(new Event('change', { bubbles: true }));
  select().value = ''; select().dispatchEvent(new Event('change', { bubbles: true }));
  expect(choose.mock.calls).toEqual([['ar'], [null]]);
});

test('WhatsApp does not see its clicks and keys', () => {
  const whatsapp = vi.fn();
  for (const type of ['click', 'mousedown', 'keydown']) document.querySelector('header')!.addEventListener(type, whatsapp);
  drawLanguageControl(page, languages, null, () => {});
  select().click(); select().dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); select().dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  expect(whatsapp).not.toHaveBeenCalled();
});

test('is left alone while nothing changes, updated when something does, and drawn again when WhatsApp removed it', () => {
  drawLanguageControl(page, languages, null, () => {});
  const first = select();
  drawLanguageControl(page, languages, null, () => {});
  expect(select()).toBe(first);
  drawLanguageControl(page, languages.slice(0, 1), 'en', () => {});
  expect([...select().options].map((o) => o.value)).toEqual(['', 'en']);
  expect(select().value).toBe('en');
  expect(document.querySelectorAll('.tt-language')).toHaveLength(1);
  select().remove();
  drawLanguageControl(page, languages, 'en', () => {});
  expect(select().value).toBe('en');
  removeLanguageControl(page);
  expect(select()).toBeNull();
});
