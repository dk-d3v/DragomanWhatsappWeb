import type { ErrorCode } from '../../shared/protocol.ts';
import type { MessageState } from './incoming-translator.ts';
import type { WhatsAppPage } from './page-adapter.ts';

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

/** Draws the state of a translation inside the message bubble. */
export class MessageView {
  readonly #page: WhatsAppPage;
  readonly #drawn = new WeakMap<Element, MessageState>();

  constructor(page: WhatsAppPage) {
    this.#page = page;
  }

  remove(id: string): void {
    this.#page.bubbleContent(id)?.querySelector(':scope > .tt-translation')?.remove();
  }

  draw(id: string, state: MessageState, retry: () => void): void {
    const content = this.#page.bubbleContent(id);
    if (!content) return;
    if (state.status === 'same') return this.remove(id);
    const current = content.querySelector(':scope > .tt-translation');
    if (current && isSame(this.#drawn.get(current), state)) return;

    const block = content.ownerDocument.createElement('div');
    block.className = 'tt-translation';
    block.dataset.status = state.status;
    block.lang = 'tr';
    if (state.status === 'pending') block.textContent = 'Çevriliyor…';
    if (state.status === 'done') {
      block.dir = 'auto';
      block.textContent = state.text;
    }
    if (state.status === 'failed') {
      const detail = state.code === 'USAGE_LIMIT' && state.detail ? ` (${state.detail})` : '';
      block.append(`${PROBLEMS[state.code]}${detail} `, retryButton(content.ownerDocument, retry));
    }
    this.#drawn.set(block, state);
    if (current) current.replaceWith(block);
    else content.append(block);
  }
}

function isSame(a: MessageState | undefined, b: MessageState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function retryButton(document: Document, retry: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tt-retry';
  button.textContent = 'Tekrar dene';
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    retry();
  });
  // WhatsApp acts on keys pressed inside a message row.
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  });
  return button;
}

/** Shows one message under the chat header, or removes it when the text is null. */
export function showNotice(page: WhatsAppPage, text: string | null): void {
  const header = page.header();
  const current = header?.parentElement?.querySelector(':scope > .tt-notice');
  if (text === null) {
    current?.remove();
    return;
  }
  if (!header || current?.textContent === text) return;
  const notice = current ?? header.ownerDocument.createElement('div');
  notice.className = 'tt-notice';
  notice.setAttribute('role', 'status');
  notice.setAttribute('lang', 'tr');
  if (!current) header.after(notice);
  notice.textContent = text;
}
