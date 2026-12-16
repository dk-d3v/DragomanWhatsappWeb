/**
 * The only module that knows the structure of the WhatsApp Web page (ADR-0004).
 *
 * Recorded from the live page on 2026-12-16 (system design, Q1):
 * - #main is the open chat. It is absent when no chat is open.
 * - [data-id] is a message row; the value is the bare message id. It holds no
 *   account id and does not tell who wrote the message.
 * - A row outside the visible area may be an empty shell without
 *   [data-testid="msg-container"]; its content appears when it is scrolled to.
 * - tail-in / tail-out mark the first bubble of a run of messages from one
 *   person. Follow-up bubbles have no tail.
 * - data-pre-plain-text is "[time, date] sender: " on every text message.
 * - The page shows no account id. The label of the message box contains the phone
 *   number when the chat is not titled with a saved contact name.
 */
const CHAT = '#main';
const CHAT_TITLE = '[data-testid="conversation-info-header-chat-title"]';
const MESSAGE_BOX = '[data-testid="conversation-compose-box-input"]';
const ROW = '[data-id]';
const BUBBLE = '[data-testid="msg-container"]';
const TAIL_IN = '[data-testid="tail-in"]';
const TAIL_OUT = '[data-testid="tail-out"]';
const QUOTE = '[data-testid="quoted-message"]';
const TEXT = '[data-testid="selectable-text"]';
const SENDER = 'data-pre-plain-text';

export interface OpenChat {
  id: string;
  title: string;
}

export interface ChatMessage {
  author: 'partner' | 'owner' | 'unknown';
  /** The partner's name differs from the chat title, which happens in groups. */
  fromGroup: boolean;
  /** Null when the message has no text, for example a voice message. */
  text: string | null;
}

export class WhatsAppPage {
  readonly #document: Document;

  constructor(document: Document) {
    this.#document = document;
  }

  openChat(): OpenChat | null {
    const chat = this.#chat();
    const title = normalize(chat?.querySelector(CHAT_TITLE)?.textContent ?? '');
    if (!chat || !title) return null;
    const label = chat.querySelector(MESSAGE_BOX)?.getAttribute('aria-label') ?? '';
    const phone = /\+\d[\d\s()-]{6,}\d/.exec(normalize(label))?.[0].replace(/\D/g, '');
    return { id: phone ? `tel:+${phone}` : `title:${title}`, title };
  }

  messageIds(): string[] {
    return this.#rows().map((row) => row.getAttribute('data-id')!);
  }

  /** Null when the row is not on the page or WhatsApp has not drawn its content. */
  readMessage(id: string): ChatMessage | null {
    const bubble = this.#row(id)?.querySelector(BUBBLE);
    if (!bubble) return null;
    const author = this.#author(bubble);
    const sender = senderOf(bubble);
    const title = this.openChat()?.title;
    const body = [...bubble.querySelectorAll(TEXT)].find((element) => !element.closest(QUOTE));
    return {
      author,
      fromGroup: author === 'partner' && sender !== null && sender !== title,
      text: (body && textOf(body)) || null,
    };
  }

  /** The element inside the bubble that a translation can be appended to. */
  bubbleContent(id: string): Element | null {
    const bubble = this.#row(id)?.querySelector(BUBBLE);
    return bubble?.querySelector(`[${SENDER}]`)?.parentElement ?? null;
  }

  header(): Element | null {
    return this.#chat()?.querySelector('header') ?? null;
  }

  #chat(): Element | null {
    return this.#document.querySelector(CHAT);
  }

  #rows(): Element[] {
    return [...(this.#chat()?.querySelectorAll(ROW) ?? [])];
  }

  #row(id: string): Element | undefined {
    return this.#rows().find((row) => row.getAttribute('data-id') === id);
  }

  #author(bubble: Element): ChatMessage['author'] {
    if (bubble.querySelector(TAIL_OUT)) return 'owner';
    if (bubble.querySelector(TAIL_IN)) return 'partner';
    const sender = senderOf(bubble);
    if (sender === null) return 'unknown';
    const isOwner = this.#tailedSenders(TAIL_OUT).has(sender);
    const isPartner = this.#tailedSenders(TAIL_IN).has(sender) || sender === this.openChat()?.title;
    if (isOwner === isPartner) return 'unknown';
    return isOwner ? 'owner' : 'partner';
  }

  #tailedSenders(tail: string): Set<string | null> {
    return new Set(this.#rows().filter((row) => row.querySelector(tail)).map(senderOf));
  }
}

function senderOf(element: Element): string | null {
  const value = element.querySelector(`[${SENDER}]`)?.getAttribute(SENDER);
  const match = value && /^\[[^\]]*\]\s*(.*?):\s*$/s.exec(value);
  return match ? normalize(match[1]!) : null;
}

/** Removes invisible direction marks and evens out spaces, so names can be compared. */
function normalize(text: string): string {
  return text.replace(/[‎‏‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
}

/** Text as the reader sees it: emoji are images with the character in `alt`. */
function textOf(element: Element): string {
  const read = (node: Node): string => {
    if (node.nodeType === 3) return node.nodeValue ?? '';
    const name = node.nodeName;
    if (name === 'IMG') return (node as Element).getAttribute('alt') ?? '';
    if (name === 'BR') return '\n';
    return [...node.childNodes].map(read).join('');
  };
  return read(element).trim();
}
