import { MAX_ITEMS, type ErrorCode, type HostResponse, type TranslationItem } from '../../shared/protocol.ts';
import type { WhatsAppPage } from './page-adapter.ts';
import type { Language } from './settings.ts';

const BATCH_MS = 150;
/** The chat counts as loaded when no row was added for this long. */
const SETTLE_MS = 1000;

export type MessageState =
  | { status: 'pending' }
  | { status: 'done'; text: string }
  /** The translation equals the message, so there is nothing to add. */
  | { status: 'same' }
  | { status: 'failed'; code: ErrorCode; detail: string };

type Page = Pick<WhatsAppPage, 'openChat' | 'messageIds' | 'readMessage'>;
interface View {
  draw(id: string, state: MessageState, retry: () => void): void;
  remove(id: string): void;
}
type Send = (items: TranslationItem[], language: Language) => Promise<HostResponse>;

/** Translates each new message from the partner in an open chat that has a language. */
export class IncomingTranslator {
  readonly #page: Page;
  readonly #view: View;
  readonly #language: () => Language | null;
  readonly #send: Send;

  #chatId: string | null = null;
  #settled = false;
  #settleTimer: ReturnType<typeof setTimeout> | undefined;
  /** Rows of the open chat that were on the page before. */
  #seen = new Set<string>();
  /** New rows whose content WhatsApp has not drawn yet. */
  #unread = new Set<string>();
  #states = new Map<string, MessageState>();
  #texts = new Map<string, string>();
  #batch: { id: string; language: Language }[] = [];
  #batchTimer: ReturnType<typeof setTimeout> | undefined;

  /** `language` gives the language of the open chat, or null when it is not to be translated. */
  constructor(page: Page, view: View, language: () => Language | null, send: Send) {
    this.#page = page;
    this.#view = view;
    this.#language = language;
    this.#send = send;
  }

  /** To be called after every change of the page. */
  scan(): void {
    const chatId = this.#page.openChat()?.id ?? null;
    if (chatId !== this.#chatId) {
      this.#chatId = chatId;
      this.#settled = false;
      this.#seen.clear();
      this.#unread.clear();
      clearTimeout(this.#settleTimer);
      if (chatId !== null) this.#waitForRest();
    }
    if (chatId === null) return;

    const ids = this.#page.messageIds();
    this.#sortRows(ids);
    const language = this.#language();
    if (!language) {
      this.#unread.clear();
      for (const id of ids) if (this.#states.has(id)) this.#view.remove(id);
      return;
    }
    for (const id of this.#unread) this.#read(id, language);
    for (const id of ids) this.#draw(id);
  }

  #waitForRest(): void {
    clearTimeout(this.#settleTimer);
    this.#settleTimer = setTimeout(() => { this.#settled = true; }, SETTLE_MS);
  }

  /** New messages are the unseen rows below the last seen one; other unseen rows are history. */
  #sortRows(ids: string[]): void {
    const lastSeen = ids.findLastIndex((id) => this.#seen.has(id));
    const replaced = lastSeen === -1 && this.#seen.size > 0;
    ids.forEach((id, index) => {
      if (this.#seen.has(id)) return;
      this.#seen.add(id);
      if (!this.#settled) this.#waitForRest();
      else if (index > lastSeen && !replaced) this.#unread.add(id);
    });
  }

  #read(id: string, language: Language): void {
    const message = this.#page.readMessage(id);
    if (!message) return;
    this.#unread.delete(id);
    if (message.author !== 'partner') return;
    if (message.text === null || !/\p{L}/u.test(message.text)) return;
    this.#texts.set(id, message.text);
    this.#enqueue(id, language);
  }

  #enqueue(id: string, language: Language): void {
    this.#set(id, { status: 'pending' });
    this.#batch.push({ id, language });
    this.#batchTimer ??= setTimeout(() => this.#flush(), BATCH_MS);
  }

  #flush(): void {
    this.#batchTimer = undefined;
    const batch = this.#batch;
    this.#batch = [];
    for (const [language, entries] of Map.groupBy(batch, (entry) => entry.language)) {
      const ids = entries.map(({ id }) => id);
      for (let i = 0; i < ids.length; i += MAX_ITEMS) void this.#translate(ids.slice(i, i + MAX_ITEMS), language);
    }
  }

  async #translate(ids: string[], language: Language): Promise<void> {
    const response = await this.#send(ids.map((key) => ({ key, text: this.#texts.get(key)! })), language);
    if (response.type === 'result') {
      for (const { key, text } of response.items) {
        this.#set(key, text.trim() === this.#texts.get(key) ? { status: 'same' } : { status: 'done', text });
      }
    } else if (response.type === 'error') {
      for (const id of ids) this.#set(id, { status: 'failed', code: response.code, detail: response.message });
    }
  }

  #set(id: string, state: MessageState): void {
    this.#states.set(id, state);
    this.#draw(id);
  }

  #draw(id: string): void {
    const state = this.#states.get(id);
    if (!state || !this.#language()) return;
    this.#view.draw(id, state, () => {
      const language = this.#language();
      if (language) this.#enqueue(id, language);
    });
  }
}
