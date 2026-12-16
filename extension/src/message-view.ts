import type { ErrorCode } from '../../shared/protocol.ts';
import type { WhatsAppPage } from './page-adapter.ts';

export type MessageState =
  /** Not translated; the owner can ask for it. */
  | { status: 'offer' }
  | { status: 'pending' }
  | { status: 'done'; text: string }
  /** The translation equals the message. Said only when the owner asked for it. */
  | { status: 'same'; asked?: true }
  | { status: 'failed'; code: ErrorCode; detail: string }
  /** The Turkish text of a message the owner sent. */
  | { status: 'original'; text: string };

export const PROBLEMS: Record<ErrorCode, string> = {
  HOST_UNREACHABLE: 'Çeviri programına ulaşılamadı.',
  CLAUDE_NOT_FOUND: 'Claude Code bu bilgisayarda bulunamadı.',
  NOT_LOGGED_IN: "Claude Code'da oturum açın, sonra tekrar deneyin.",
  USAGE_LIMIT: 'Claude kullanım sınırına ulaşıldı.',
  TIMEOUT: 'Çeviri çok uzun sürdü.',
  BAD_OUTPUT: 'Çeviri yapılamadı.',
  WORKER_CRASHED: 'Çeviri yapılamadı.',
  CANCELLED: 'Çeviri iptal edildi.',
  BAD_REQUEST: 'Eklentide bir hata oluştu.',
};

/** Draws what belongs to a message inside its bubble. */
export class MessageView {
  readonly #page: WhatsAppPage;
  readonly #drawn = new WeakMap<Element, MessageState>();

  constructor(page: WhatsAppPage) {
    this.#page = page;
  }

  remove(id: string): void {
    this.#page.bubbleContent(id)?.querySelector(':scope > .tt-translation')?.remove();
  }

  /** `act` is called by the button of the state: translate, translate again, try again. */
  draw(id: string, state: MessageState, act: () => void): void {
    const content = this.#page.bubbleContent(id);
    if (!content) return;
    if (state.status === 'same' && !state.asked) return this.remove(id);
    const current = content.querySelector(':scope > .tt-translation');
    if (current && isSame(this.#drawn.get(current), state)) return;

    const block = content.ownerDocument.createElement('div');
    block.className = 'tt-translation';
    block.dataset.status = state.status;
    block.lang = 'tr';
    if (state.status === 'same') block.textContent = 'Zaten Türkçe';
    if (state.status === 'pending') block.textContent = 'Çevriliyor…';
    if (state.status === 'offer') block.append(actionButton(content.ownerDocument, 'Çevir', act));
    if (state.status === 'done' || state.status === 'original') {
      const text = content.ownerDocument.createElement('span');
      text.className = 'tt-text';
      text.textContent = state.text;
      block.append(text);
    }
    if (state.status === 'done') {
      const again = actionButton(content.ownerDocument, '', act);
      again.classList.add('tt-again');
      again.title = 'Yeniden çevir';
      again.setAttribute('aria-label', 'Yeniden çevir');
      block.append(again);
    }
    if (state.status === 'failed') {
      const detail = state.code === 'USAGE_LIMIT' && state.detail ? ` (${state.detail})` : '';
      block.append(`${PROBLEMS[state.code]}${detail} `, actionButton(content.ownerDocument, 'Tekrar dene', act));
    }
    this.#drawn.set(block, state);
    if (current) current.replaceWith(block);
    else content.append(block);
  }
}

function isSame(a: MessageState | undefined, b: MessageState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function actionButton(document: Document, text: string, act: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tt-action';
  button.textContent = text;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    act();
  });
  // WhatsApp acts on keys pressed inside a message row.
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  });
  return button;
}

export interface Notice {
  text: string;
  action?: { text: string; run: () => void };
}

/** Shows one notice under the chat header, or at the top of the page when there is no header. Null removes it. */
export function showNotice(page: WhatsAppPage, notice: Notice | null): void {
  const body = page.body();
  const header = page.header();
  const current = body.querySelector<HTMLElement>('.tt-notice');
  if (!notice) {
    current?.remove();
    return;
  }
  const inPlace = header ? current?.previousElementSibling === header : current?.parentElement === body;
  if (current && inPlace && current.dataset.text === notice.text) return;

  const element = body.ownerDocument.createElement('div');
  element.className = 'tt-notice';
  element.dataset.text = notice.text;
  element.setAttribute('role', 'status');
  element.lang = 'tr';
  current?.remove();
  if (header) header.after(element);
  else body.prepend(element);
  element.textContent = notice.text;
  if (notice.action) element.append(' ', actionButton(body.ownerDocument, notice.action.text, notice.action.run));
}
