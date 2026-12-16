import type { WhatsAppPage } from './page-adapter.ts';
import type { Language } from './settings.ts';

const drawn = new WeakMap<Element, string>();

/** The choice of the chat's language in the chat header. Safe to call after every change of the page. */
export function drawLanguageControl(
  page: WhatsAppPage,
  languages: Language[],
  selected: string | null,
  onChoose: (languageId: string | null) => void,
): void {
  const place = page.headerInfo();
  if (!place) return;
  const current = find(page);
  const state = JSON.stringify([languages.map(({ id, name }) => [id, name]), selected, page.openChat()?.id]);
  if (current && drawn.get(current) === state) return;

  const select = place.ownerDocument.createElement('select');
  select.className = 'tt-language';
  select.lang = 'tr';
  select.setAttribute('aria-label', 'Bu sohbetin çeviri dili');
  select.title = 'Bu sohbetin çeviri dili';
  select.append(new Option('Çeviri kapalı', ''), ...languages.map(({ id, name }) => new Option(name, id)));
  select.value = selected ?? '';
  select.addEventListener('change', () => onChoose(select.value || null));
  // WhatsApp opens the contact details on a click in the header and has shortcuts of its own.
  for (const type of ['click', 'mousedown', 'pointerdown', 'keydown']) {
    select.addEventListener(type, (event) => event.stopPropagation());
  }
  drawn.set(select, state);
  if (!current) {
    place.after(select);
    return;
  }
  const focused = current === place.ownerDocument.activeElement;
  current.replaceWith(select);
  if (focused) select.focus();
}

export function removeLanguageControl(page: WhatsAppPage): void {
  find(page)?.remove();
}

function find(page: WhatsAppPage): Element | null {
  return page.header()?.querySelector('.tt-language') ?? null;
}
