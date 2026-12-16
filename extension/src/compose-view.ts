import type { WhatsAppPage } from './page-adapter.ts';

/** Shows above the message box what happens to the text in it. */
export class ComposeView {
  readonly #page: WhatsAppPage;

  constructor(page: WhatsAppPage) {
    this.#page = page;
  }

  translating(): void {
    this.#show('Çevriliyor… Vazgeçmek için Esc', 'pending');
    this.#page.composeArea()?.setAttribute('data-tt-locked', '');
  }

  failed(reason: string): void {
    this.clear();
    this.#show(`Gönderilmedi. ${reason}`, 'failed');
  }

  clear(): void {
    for (const area of document.querySelectorAll('[data-tt-locked]')) area.removeAttribute('data-tt-locked');
    for (const line of document.querySelectorAll('.tt-compose')) line.remove();
  }

  #show(text: string, status: 'pending' | 'failed'): void {
    const area = this.#page.composeArea();
    if (!area) return;
    const line = document.createElement('div');
    line.className = 'tt-compose';
    line.dataset.status = status;
    line.lang = 'tr';
    line.setAttribute('role', status === 'failed' ? 'alert' : 'status');
    area.prepend(line);
    line.textContent = text;
  }
}
