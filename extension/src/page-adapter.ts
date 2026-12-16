import type { ContextMessage } from '../../shared/protocol.ts';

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
 * - The page shows no account id, so the title is the only name a chat has. The
 *   label of the message box showed the phone number at one time and the title at
 *   another for the same chat, so it cannot serve as an id.
 * - The message box is a Lexical editor with one <p> per line. Setting its content
 *   or using the insertText command breaks on several lines; a paste event over a
 *   selection from the first to the last text works (Q2).
 * - The last footer button is the microphone while the box is empty and becomes
 *   the send button. Only the title of its icon tells them apart in any language.
 */
const CHAT = '#main';
const CHAT_TITLE = '[data-testid="conversation-info-header-chat-title"]';
const MESSAGE_LIST = '[data-testid="conversation-panel-messages"]';
const SELECTED_CHAT = '#pane-side [aria-selected="true"]';
const MESSAGE_BOX = '[data-testid="conversation-compose-box-input"]';
const SEND_ICON = 'ic-send-filled';
const VOICE_ICON = 'ic-mic';
const ROW = '[data-id]';
const BUBBLE = '[data-testid="msg-container"]';
const HEADER_INFO = '[data-testid="conversation-info-header"]';
const TAIL_IN = '[data-testid="tail-in"]';
const TAIL_OUT = '[data-testid="tail-out"]';
const QUOTE = '[data-testid="quoted-message"]';
const TEXT = '[data-testid="selectable-text"]';
const SENDER = 'data-pre-plain-text';

const REPLACE_LIMIT_MS = 800;
const SEND_LIMIT_MS = 2000;
/** A very long message adds cost to every request and little to the understanding. */
const CONTEXT_TEXT_LIMIT = 600;

export interface OpenChat {
  id: string;
  title: string;
}

export interface ChatMessage {
  author: 'partner' | 'owner' | 'unknown';
  /** Null when the message has no text, for example a voice message. */
  text: string | null;
}

export class WhatsAppPage {
  readonly #document: Document;
  /** Chats in which messages of two people on the other side were seen. */
  readonly #groups = new Set<string>();

  constructor(document: Document) {
    this.#document = document;
  }

  openChat(): OpenChat | null {
    const chat = this.#chat();
    const title = normalize(chat?.querySelector(CHAT_TITLE)?.textContent ?? '');
    if (!chat || !title) return null;
    return { id: `title:${title}`, title };
  }

  /** A group shows itself once messages of two different partners have been on the page. */
  isGroup(): boolean {
    const id = this.openChat()?.id;
    if (id === undefined) return false;
    const partners = this.#tailedSenders(TAIL_IN);
    partners.delete(null);
    if (partners.size > 1) this.#groups.add(id);
    return this.#groups.has(id);
  }

  messageIds(): string[] {
    return this.#rows().map((row) => row.getAttribute('data-id')!);
  }

  /** Null when the row is not on the page or WhatsApp has not drawn its content. */
  readMessage(id: string): ChatMessage | null {
    const bubble = this.#row(id)?.querySelector(BUBBLE);
    if (!bubble) return null;
    const author = this.#author(bubble);
    const body = [...bubble.querySelectorAll(TEXT)].find((element) => !element.closest(QUOTE));
    return {
      author,
      text: (body && textOf(body)) || null,
    };
  }

  /** The last messages before the given one, or before the end of the chat, oldest first. */
  contextBefore(id: string | null, size: number): ContextMessage[] {
    const ids = this.messageIds();
    const context: ContextMessage[] = [];
    for (let i = (id === null ? ids.length : ids.indexOf(id)) - 1; i >= 0 && context.length < size; i--) {
      const message = this.readMessage(ids[i]!);
      if (!message || message.text === null || message.author === 'unknown') continue;
      const text = message.text.length > CONTEXT_TEXT_LIMIT ? `${message.text.slice(0, CONTEXT_TEXT_LIMIT)}…` : message.text;
      context.unshift({ from: message.author, text });
    }
    return context;
  }

  /** The element inside the bubble that a translation can be appended to. */
  bubbleContent(id: string): Element | null {
    const bubble = this.#row(id)?.querySelector(BUBBLE);
    return bubble?.querySelector(`[${SENDER}]`)?.parentElement ?? null;
  }

  messageBox(): HTMLElement | null {
    return this.#chat()?.querySelector<HTMLElement>(MESSAGE_BOX) ?? null;
  }

  /** The area with the message box and its buttons. */
  composeArea(): HTMLElement | null {
    return this.messageBox()?.closest('footer') ?? null;
  }

  /** True while a list of emoji or names is open and Enter picks from it. */
  isSuggesting(): boolean {
    return Boolean(this.messageBox()?.getAttribute('aria-activedescendant'));
  }

  readBox(): string | null {
    const box = this.messageBox();
    if (!box) return null;
    return [...box.children].map(lineOf).join('\n').replace(/\u00a0/g, ' ').trim();
  }

  /** Replaces the whole content. False when the box does not hold exactly the text afterwards. */
  async replaceBox(text: string): Promise<boolean> {
    const box = this.messageBox();
    if (!box) return false;
    box.focus();
    selectAll(box);
    const data = new DataTransfer();
    data.setData('text/plain', text);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    const wanted = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim();
    return until(() => this.messageBox() === box && this.readBox() === wanted, REPLACE_LIMIT_MS);
  }

  /** Presses WhatsApp's send button. False when the message did not leave the box. */
  async send(): Promise<boolean> {
    const buttons = [...(this.composeArea()?.querySelectorAll('button') ?? [])];
    const button = buttons.findLast((element) => element.querySelector('svg title')?.textContent === SEND_ICON);
    if (!button) return false;
    const box = this.messageBox();
    button.click();
    return until(() => this.messageBox() === box && this.readBox() === '', SEND_LIMIT_MS);
  }

  header(): Element | null {
    return this.#chat()?.querySelector('header') ?? null;
  }

  /** The part of the chat header with the picture and the name. */
  headerInfo(): Element | null {
    return this.header()?.querySelector(HEADER_INFO) ?? null;
  }

  /** The parts of the open chat that cannot be found, in the owner's words. */
  missingParts(): string[] {
    const chat = this.#chat();
    if (!chat) return this.#document.querySelector(SELECTED_CHAT) ? ['açık sohbet'] : [];
    const missing: string[] = [];
    if (!this.openChat() || !this.headerInfo()) missing.push('sohbet başlığı');

    const area = this.composeArea();
    if (!area) missing.push('mesaj kutusu');
    else if (![...area.querySelectorAll('button svg title')].some((icon) => icon.textContent === SEND_ICON || icon.textContent === VOICE_ICON)) {
      missing.push('gönder düğmesi');
    }

    const list = chat.querySelector(MESSAGE_LIST);
    if (!list) return [...missing, 'mesaj listesi'];
    // A chat may hold only a few rows or notes of WhatsApp, so a verdict on messages needs enough of them.
    const rows = this.#rows();
    const bubbles = rows.flatMap((row) => row.querySelector(BUBBLE) ?? []);
    if (rows.length === 0 && list.querySelectorAll('[role="row"]').length >= 5) missing.push('mesajlar');
    if (rows.length >= 10 && bubbles.length === 0) missing.push('mesajların içeriği');
    if (bubbles.length >= 5) {
      if (!bubbles.some((bubble) => bubble.querySelector(TEXT))) missing.push('mesajların metni');
      if (!bubbles.some((bubble) => senderOf(bubble) !== null)) missing.push('mesajları yazan kişi');
    }
    return missing;
  }

  /** Where a notice can stand when the chat header is not found. */
  body(): HTMLElement {
    return this.#document.body;
  }

  #chat(): Element | null {
    return this.#document.querySelector(CHAT);
  }

  #rows(): Element[] {
    return [...(this.#chat()?.querySelectorAll(ROW) ?? [])];
  }

  #row(id: string): Element | undefined {
    return this.#chat()?.querySelector(`[data-id=${JSON.stringify(id)}]`) ?? undefined;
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

async function until(condition: () => boolean, limitMs: number): Promise<boolean> {
  const end = Date.now() + limitMs;
  while (!condition()) {
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return true;
}

/** The editor only follows a selection whose ends lie in text. */
function selectAll(box: Element): void {
  const walker = box.ownerDocument.createTreeWalker(box, 4 /* text nodes */);
  const first = walker.nextNode();
  if (!first) return;
  let last = first;
  while (walker.nextNode()) last = walker.currentNode;
  box.ownerDocument.getSelection()?.setBaseAndExtent(first, 0, last, last.nodeValue!.length);
}

/** One paragraph of the message box. The editor fills an empty one with a managed <br>. */
function lineOf(element: Element): string {
  const read = (node: Node): string => {
    if (node.nodeType === 3) return node.nodeValue ?? '';
    if (node.nodeName === 'BR') return (node as Element).hasAttribute('data-lexical-managed-linebreak') ? '' : '\n';
    return [...node.childNodes].map(read).join('');
  };
  return read(element);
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
