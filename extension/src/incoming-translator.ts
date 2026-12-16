import { MAX_ITEMS, type ContextMessage, type HostResponse, type TranslationItem } from '../../shared/protocol.ts';
import type { MessageState, MessageView } from './message-view.ts';
import type { ChatMessage, WhatsAppPage } from './page-adapter.ts';
import type { Language } from './settings.ts';
import type { TranslationCache } from './translation-cache.ts';

const BATCH_MS = 150;
/** The chat counts as loaded when no row was added for this long. */
const SETTLE_MS = 1000;
/** How many messages are translated without being asked when a chat is opened. */
const NEWEST = 20;

interface Parts {
  page: Pick<WhatsAppPage, 'openChat' | 'messageIds' | 'readMessage' | 'contextBefore'>;
  view: Pick<MessageView, 'draw' | 'remove'>;
  cache: TranslationCache;
  /** The language of the open chat, or null when it is not to be translated. */
  language: () => Language | null;
  contextSize: () => number;
  /** Told once when the usage limit is reached, and with null when translating works again. */
  onLimit: (detail: string | null) => void;
  send: (items: TranslationItem[], language: Language, context: ContextMessage[]) => Promise<HostResponse>;
}

interface Job {
  item: TranslationItem;
  language: Language;
  context: ContextMessage[];
  /** The owner pressed a button for it. */
  asked: boolean;
}

/**
 * Shows the translation of the partner's messages in an open chat that has a
 * language: new messages and the newest ones by itself, older ones on request.
 */
export class IncomingTranslator {
  readonly #parts: Parts;
  #chatId: string | null = null;
  #isOn = false;
  #settled = false;
  #settleTimer: ReturnType<typeof setTimeout> | undefined;
  /** Rows of the open chat that were on the page before. */
  readonly #seen = new Set<string>();
  /** Messages to be translated without being asked. */
  readonly #automatic = new Set<string>();
  readonly #states = new Map<string, MessageState>();
  /** The wording each state belongs to. */
  readonly #texts = new Map<string, string>();
  #isLimited = false;
  #batch: Job[] = [];
  #batchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  /** To be called after every change of the page or of the chat's language. */
  scan(): void {
    const { page, view, cache } = this.#parts;
    const chatId = page.openChat()?.id ?? null;
    const language = this.#parts.language();
    if (chatId !== this.#chatId || (language !== null) !== this.#isOn) {
      this.#chatId = chatId;
      this.#isOn = language !== null;
      this.#settled = false;
      this.#seen.clear();
      this.#automatic.clear();
      clearTimeout(this.#settleTimer);
      if (chatId !== null && language) this.#waitForRest();
    }
    if (chatId === null) return;

    const ids = page.messageIds();
    if (!language) {
      for (const id of ids) if (this.#states.has(id)) view.remove(id);
      return;
    }
    this.#sortRows(ids);
    cache.need(ids);
    for (const id of ids) this.#decide(id, language);
    for (const id of ids) this.#draw(id);
  }

  #waitForRest(): void {
    clearTimeout(this.#settleTimer);
    this.#settleTimer = setTimeout(() => {
      this.#settled = true;
      this.#pickNewest();
      this.scan();
    }, SETTLE_MS);
  }

  /** New messages are the unseen rows below the last seen one; other unseen rows are history. */
  #sortRows(ids: string[]): void {
    const lastSeen = ids.findLastIndex((id) => this.#seen.has(id));
    const replaced = lastSeen === -1 && this.#seen.size > 0;
    ids.forEach((id, index) => {
      if (this.#seen.has(id)) return;
      this.#seen.add(id);
      if (!this.#settled) this.#waitForRest();
      else if (index > lastSeen && !replaced) this.#automatic.add(id);
    });
  }

  #pickNewest(): void {
    const { page } = this.#parts;
    let count = 0;
    for (const id of page.messageIds().reverse()) {
      if (count === NEWEST) return;
      const message = page.readMessage(id);
      // A row that is not drawn yet counts too: it is one of the newest, whoever wrote it.
      if (message && !isTranslatable(message)) continue;
      this.#automatic.add(id);
      count++;
    }
  }

  /** Gives a message its first state, or a new one when it was edited. */
  #decide(id: string, language: Language): void {
    const { page, cache } = this.#parts;
    const state = this.#states.get(id);
    if (state?.status === 'pending' || !cache.isKnown(id)) return;
    const message = page.readMessage(id);
    if (!message || !isTranslatable(message)) return;

    const known = this.#texts.get(id);
    if (state && known === message.text) return;
    const edited = state?.status === 'done' || state?.status === 'same';
    this.#texts.set(id, message.text);
    const stored = cache.translation(id, message.text);
    if (stored !== null) this.#states.set(id, finished(message.text, stored));
    else if (edited || this.#automatic.has(id)) this.#enqueue(id, language);
    else if (this.#settled) this.#states.set(id, { status: 'offer' });
  }

  #enqueue(id: string, language: Language, asked = false): void {
    this.#states.set(id, { status: 'pending' });
    // The context is read now, because another chat may be open when the batch goes out.
    const context = this.#parts.page.contextBefore(id, this.#parts.contextSize());
    this.#batch.push({ item: { key: id, text: this.#texts.get(id)! }, language, context, asked });
    this.#batchTimer ??= setTimeout(() => this.#flush(), BATCH_MS);
  }

  #flush(): void {
    this.#batchTimer = undefined;
    const batch = this.#batch;
    this.#batch = [];
    for (const jobs of Map.groupBy(batch, (job) => job.language).values()) {
      // The newest messages go first; they are the ones on screen.
      for (let end = jobs.length; end > 0; end -= MAX_ITEMS) void this.#translate(jobs.slice(Math.max(0, end - MAX_ITEMS), end));
    }
  }

  async #translate(jobs: Job[]): Promise<void> {
    const { language, context } = jobs[0]!;
    const response = await this.#parts.send(jobs.map(({ item }) => item), language, context);
    const isLimited = response.type === 'error' && response.code === 'USAGE_LIMIT';
    if (isLimited !== this.#isLimited && (isLimited || response.type === 'result')) {
      this.#isLimited = isLimited;
      this.#parts.onLimit(isLimited ? response.message : null);
    }
    for (const { item, asked } of jobs) {
      if (response.type === 'result') {
        const text = response.items.find(({ key }) => key === item.key)!.text;
        this.#parts.cache.putTranslation(item.key, item.text, text, language.id);
        const state = finished(item.text, text);
        this.#states.set(item.key, state.status === 'same' && asked ? { ...state, asked } : state);
      } else if (isLimited) {
        this.#states.set(item.key, { status: 'offer' }); // The notice in the header says why.
      } else if (response.type === 'error') {
        this.#states.set(item.key, { status: 'failed', code: response.code, detail: response.message });
      }
      this.#draw(item.key);
    }
  }

  #draw(id: string): void {
    const state = this.#states.get(id);
    if (!state || !this.#parts.language()) return;
    this.#parts.view.draw(id, state, () => {
      const language = this.#parts.language();
      if (!language || this.#states.get(id)?.status === 'pending') return;
      this.#enqueue(id, language, true);
      this.#draw(id);
    });
  }
}

function isTranslatable(message: ChatMessage): message is ChatMessage & { text: string } {
  return message.author === 'partner' && message.text !== null && /\p{L}/u.test(message.text);
}

function finished(message: string, translation: string): MessageState {
  return translation.trim() === message ? { status: 'same' } : { status: 'done', text: translation };
}
