import type { HostResponse } from '../../shared/protocol.ts';
import { unreachable, type LinkState, type RequestBody } from './host-link.ts';
import type { TabRequest, WorkerMessage } from './tab-messages.ts';

export interface WorkerPort {
  postMessage(message: TabRequest): void;
  onMessage: { addListener(listener: (message: WorkerMessage) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

/** The content script's end of the port to the service worker. */
export class WorkerConnection {
  readonly #connect: () => WorkerPort;
  readonly #onState: (state: LinkState | 'outdated') => void;
  #port: WorkerPort | null = null;
  #lastRef = 0;
  #waiting = new Map<number, (response: HostResponse) => void>();

  constructor(connect: () => WorkerPort, onState: (state: LinkState | 'outdated') => void) {
    this.#connect = connect;
    this.#onState = onState;
  }

  /** Chrome may stop the service worker; connecting starts it again. */
  open(): void {
    if (this.#port) return;
    let port: WorkerPort;
    try {
      port = this.#connect();
    } catch {
      // The extension was reloaded or removed; this copy of the script cannot reach the new one.
      this.#onState('outdated');
      return;
    }
    this.#port = port;
    port.onMessage.addListener((message) => {
      if (message.kind === 'state') return this.#onState(message.state);
      this.#waiting.get(message.ref)?.(message.response);
      this.#waiting.delete(message.ref);
    });
    port.onDisconnect.addListener(() => {
      this.#port = null;
      for (const resolve of this.#waiting.values()) resolve(unreachable(''));
      this.#waiting.clear();
      this.open();
    });
  }

  /** Opens the options page at its status panel; a page cannot do that itself. */
  openStatus(): void {
    this.open();
    this.#port?.postMessage({ openStatus: true });
  }

  request(request: RequestBody, signal?: AbortSignal): Promise<HostResponse> {
    this.open();
    const port = this.#port;
    if (!port) return Promise.resolve(unreachable(''));
    const ref = ++this.#lastRef;
    return new Promise((resolve) => {
      this.#waiting.set(ref, resolve);
      port.postMessage({ ref, request });
      signal?.addEventListener('abort', () => {
        if (this.#waiting.has(ref)) port.postMessage({ ref, cancel: true });
      });
    });
  }
}
