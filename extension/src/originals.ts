import type { MessageView } from './message-view.ts';
import type { WhatsAppPage } from './page-adapter.ts';
import type { TranslationCache } from './translation-cache.ts';

/** How long a sent message may take to appear, and a new row may wait for its message. */
const MATCH_MS = 10_000;

interface Sent {
  chatId: string;
  translation: string;
  original: string;
  at: number;
}

/** Shows the owner's Turkish text under each message that was translated before sending (F10). */
export class Originals {
  readonly #page: Pick<WhatsAppPage, 'openChat' | 'messageIds' | 'readMessage'>;
  readonly #view: Pick<MessageView, 'draw' | 'remove'>;
  readonly #cache: TranslationCache;
  readonly #isOn: () => boolean;
  #chatId: string | null = null;
  readonly #seen = new Set<string>();
  /** Own messages that appeared while the chat was open, with the time, until they are matched. */
  readonly #fresh = new Map<string, number>();
  #sent: Sent[] = [];

  constructor(
    page: Pick<WhatsAppPage, 'openChat' | 'messageIds' | 'readMessage'>,
    view: Pick<MessageView, 'draw' | 'remove'>,
    cache: TranslationCache,
    isOn: () => boolean,
  ) {
    this.#page = page;
    this.#view = view;
    this.#cache = cache;
    this.#isOn = isOn;
  }

  sent(chatId: string, translation: string, original: string): void {
    this.#sent.push({ chatId, translation, original, at: Date.now() });
    this.scan();
  }

  scan(): void {
    const chatId = this.#page.openChat()?.id ?? null;
    const ids = this.#page.messageIds();
    const opened = chatId !== this.#chatId;
    if (opened) {
      this.#chatId = chatId;
      this.#seen.clear();
      this.#fresh.clear();
    }
    const now = Date.now();
    for (const id of ids) {
      if (this.#seen.has(id)) continue;
      const message = this.#page.readMessage(id);
      if (!opened && !message) continue; // Looked at again when WhatsApp has drawn it.
      this.#seen.add(id);
      if (!opened && message?.author === 'owner') this.#fresh.set(id, now);
    }
    for (const [id, at] of this.#fresh) if (now - at > MATCH_MS) this.#fresh.delete(id);
    this.#sent = this.#sent.filter((sent) => now - sent.at <= MATCH_MS);
    this.#match();

    const isOn = this.#isOn();
    if (isOn) this.#cache.need(ids);
    for (const id of ids) {
      const original = this.#cache.original(id);
      if (original === null) continue;
      if (isOn) this.#view.draw(id, { status: 'original', text: original }, () => {});
      else this.#view.remove(id);
    }
  }

  #match(): void {
    this.#sent = this.#sent.filter((sent) => {
      if (sent.chatId !== this.#chatId || this.#fresh.size === 0) return true;
      const rows = [...this.#fresh.keys()];
      const same = rows.find((id) => squeeze(this.#page.readMessage(id)?.text ?? '') === squeeze(sent.translation));
      // WhatsApp may show the text differently, for example with formatting; then the order decides.
      const id = same ?? rows[0]!;
      this.#fresh.delete(id);
      this.#cache.putOriginal(id, sent.original);
      return false;
    });
  }
}

function squeeze(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
