const MENTION = /(\u200b\d+@lid\u200b)/;

/** Acts like WhatsApp's message box as recorded on 2026-12-16: an editor that takes pasted text and a button that changes with the content. */
export class FakeEditor {
  readonly box = document.querySelector<HTMLElement>('[data-testid="conversation-compose-box-input"]')!;
  readonly keys: string[] = [];
  readonly sent: string[] = [];
  distort: ((text: string) => string) | null = (text) => text;
  blocked = false;
  /** The names WhatsApp shows for the codes of mentions. */
  readonly names: Record<string, string> = { '\u200b111@lid\u200b': '@Ann Lee', '\u200b222@lid\u200b': '@Bob' };
  /** The editor learns of a selection only with the event that follows it. */
  #selected = false;

  constructor() {
    this.set('');
    this.box.addEventListener('paste', (event) => {
      event.preventDefault();
      const data = (event as ClipboardEvent).clipboardData!;
      const text = data.getData('application/whatsapp') || data.getData('text/plain');
      const all = this.#selected || this.text === '';
      this.#selected = false;
      if (this.distort) setTimeout(() => this.set(this.distort!(all ? text : this.text + text)), 5);
    });
    document.addEventListener('selectionchange', () => { this.#selected = getSelection()!.toString() !== ''; });
    this.box.addEventListener('keydown', (event) => {
      this.keys.push((event.ctrlKey ? 'Ctrl+' : '') + (event.shiftKey ? 'Shift+' : '') + event.key);
    });
    this.#button().closest('button')!.addEventListener('click', () => {
      if (this.text === '' || this.blocked) return;
      this.sent.push(this.text);
      setTimeout(() => this.set(''), 5);
    });
  }

  get text(): string {
    return [...this.box.children].map((p) => p.textContent).join('\n');
  }

  get mentions(): string[] {
    return [...this.box.querySelectorAll('[data-app-text-template]')].map((span) => span.getAttribute('data-app-text-template')!);
  }

  set(text: string): void {
    this.box.replaceChildren(...text.split('\n').map((line) => {
      const p = document.createElement('p');
      const spans = line.split(MENTION).filter(Boolean).map((part) => {
        const span = document.createElement('span');
        span.textContent = this.names[part] ?? part;
        if (part in this.names) span.setAttribute('data-app-text-template', part);
        return span;
      });
      const br = document.createElement('br');
      br.dataset.lexicalManagedLinebreak = 'true';
      p.append(...(line ? spans : [br]));
      return p;
    }));
    this.#button().textContent = text ? 'ic-send-filled' : 'ic-mic';
  }

  press(key: string, more: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
    this.box.dispatchEvent(event);
    return event;
  }

  #button(): Element {
    return [...document.querySelectorAll('footer button title')].find((t) => /^ic-(mic|send-filled)$/.test(t.textContent!))!;
  }
}

/** jsdom has neither DataTransfer nor ClipboardEvent. */
export function installClipboard(): void {
  class Transfer {
    #data = new Map<string, string>();
    setData(type: string, value: string) { this.#data.set(type, value); }
    getData(type: string) { return this.#data.get(type) ?? ''; }
  }
  class Clipboard extends Event {
    clipboardData: unknown;
    constructor(type: string, init: ClipboardEventInit) { super(type, init); this.clipboardData = init.clipboardData; }
  }
  Object.assign(globalThis, { DataTransfer: Transfer, ClipboardEvent: Clipboard });
}
