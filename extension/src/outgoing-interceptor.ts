import type { HostResponse } from '../../shared/protocol.ts';
import type { ComposeView } from './compose-view.ts';
import { hideMentions, shown, type BoxPart } from './mentions.ts';
import { PROBLEMS } from './message-view.ts';
import type { WhatsAppPage } from './page-adapter.ts';
import type { Language } from './settings.ts';

/** A little more than the native host's own limit, for a host that does not answer at all. */
const ANSWER_LIMIT_MS = 25_000;

type Translate = (text: string, language: Language, signal: AbortSignal) => Promise<HostResponse>;

/**
 * Translates the message box on Enter and sends the translation (ADR-0005).
 * Every doubtful state ends with nothing sent and the Turkish text in the box.
 */
export class OutgoingInterceptor {
  readonly #window: Window;
  readonly #page: WhatsAppPage;
  readonly #view: ComposeView;
  readonly #language: () => Language | null;
  readonly #translate: Translate;
  readonly #onSent: (chatId: string, translation: string, original: string) => void;
  readonly #answerLimitMs: number;

  /** Set while the box is locked; aborting it gives the box back. */
  #running: AbortController | null = null;
  /** True while this class itself changes the box or presses send. */
  #acting = false;
  readonly #listeners: [string, (event: Event) => void][] = [
    ['keydown', (event) => this.#onKey(event as KeyboardEvent)],
    ...['beforeinput', 'paste', 'cut', 'drop'].map((type): [string, (event: Event) => void] => [type, (event) => this.#guardBox(event)]),
    ...['pointerdown', 'mousedown', 'click'].map((type): [string, (event: Event) => void] => [type, (event) => this.#guardButtons(event)]),
  ];

  constructor(
    window: Window,
    page: WhatsAppPage,
    view: ComposeView,
    language: () => Language | null,
    translate: Translate,
    onSent: (chatId: string, translation: string, original: string) => void,
    answerLimitMs = ANSWER_LIMIT_MS,
  ) {
    this.#window = window;
    this.#page = page;
    this.#view = view;
    this.#language = language;
    this.#translate = translate;
    this.#onSent = onSent;
    this.#answerLimitMs = answerLimitMs;
  }

  /** Capturing on the window comes before every handler WhatsApp has on the page. */
  attach(): void {
    for (const [type, listener] of this.#listeners) this.#window.addEventListener(type, listener, true);
  }

  detach(): void {
    for (const [type, listener] of this.#listeners) this.#window.removeEventListener(type, listener, true);
  }

  #onKey(event: KeyboardEvent): void {
    if (this.#running) {
      if (event.key === 'Escape') {
        stop(event);
        // Once the translation is being written and sent, it is too late to cancel.
        if (!this.#acting) this.#running.abort();
      } else if (this.#isInBox(event)) {
        event.stopImmediatePropagation();
        // Shortcuts of the browser itself, such as F5, keep working.
        if (!event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key)) event.preventDefault();
      }
      return;
    }
    if (!this.#isInBox(event)) return;
    this.#view.clear();
    if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.isComposing) return;
    const language = this.#language();
    if (this.#page.isSuggesting() || !language) return;
    stop(event);
    if (event.repeat) return;
    if (event.ctrlKey || event.metaKey) void this.#sendUnchanged();
    else void this.#translateAndSend(language);
  }

  async #sendUnchanged(): Promise<void> {
    if (this.#page.readBox() && !(await this.#page.send())) this.#view.failed('WhatsApp mesajı göndermedi.');
  }

  async #translateAndSend(language: Language): Promise<void> {
    const chatId = this.#page.openChat()?.id;
    const original = this.#page.readParts();
    if (!original || !this.#page.readBox() || chatId === undefined) return;

    const running = new AbortController();
    this.#running = running;
    this.#view.translating();
    const problem = await this.#run(original, language, chatId, running.signal).catch(() => PROBLEMS.BAD_REQUEST);
    if (this.#running !== running) return; // Cancelled, and perhaps started again since.
    this.#running = null;
    if (problem === null) this.#view.clear();
    else this.#view.failed(problem);
  }

  /** Returns what went wrong, or null when the message was sent or the owner cancelled. */
  async #run(original: BoxPart[], language: Language, chatId: string, cancelled: AbortSignal): Promise<string | null> {
    const originalText = this.#page.readBox()!;
    const { text, restore } = hideMentions(original);
    const request = new AbortController();
    const response = await new Promise<HostResponse | 'cancelled' | 'timeout'>((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), this.#answerLimitMs);
      cancelled.addEventListener('abort', () => {
        clearTimeout(timer);
        this.#running = null;
        this.#view.clear();
        resolve('cancelled');
      });
      void this.#translate(text, language, request.signal).then((answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      cancelled.addEventListener('abort', () => request.abort());
    });

    if (response === 'cancelled') return null;
    if (response === 'timeout') {
      request.abort();
      return PROBLEMS.TIMEOUT;
    }
    if (response.type === 'error') return PROBLEMS[response.code];
    const answer = response.type === 'result' ? response.items[0]?.text : undefined;
    if (!answer) return PROBLEMS.BAD_OUTPUT;
    const translation = restore(answer);
    if (!translation) return 'Çeviride bir @etiket kayboldu. Yeniden deneyin.';

    if (this.#page.openChat()?.id !== chatId) return 'Çeviri sürerken sohbet değişti. Yazınız önceki sohbette duruyor.';
    if (this.#page.readBox() !== originalText) return 'Çeviri sürerken yazı değişti.';

    this.#acting = true;
    try {
      const replaced = await this.#page.replaceBox(translation);
      const sameChat = () => this.#page.openChat()?.id === chatId;
      if (replaced && sameChat() && (await this.#page.send())) {
        this.#onSent(chatId, shown(translation), originalText);
        return null;
      }
      if (!sameChat()) return 'Gönderirken sohbet değişti. Önceki sohbetin yazı kutusuna bakın.';
      const restored = await this.#page.replaceBox(original);
      const reason = replaced ? 'WhatsApp mesajı göndermedi.' : 'Çeviri yazı kutusuna yerleştirilemedi.';
      return restored ? reason : `${reason} Göndermeden önce kutudaki yazıyı kontrol edin.`;
    } finally {
      this.#acting = false;
    }
  }

  #isInBox(event: Event): boolean {
    return event.target instanceof Node && (this.#page.messageBox()?.contains(event.target) ?? false);
  }

  #guardBox(event: Event): void {
    if (this.#running && !this.#acting && this.#isInBox(event)) stop(event);
  }

  #guardButtons(event: Event): void {
    if (!this.#running || this.#acting) return;
    if (event.target instanceof Node && this.#page.composeArea()?.contains(event.target)) stop(event);
  }
}

function stop(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}
