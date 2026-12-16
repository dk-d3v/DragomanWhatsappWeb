import type { HostResponse } from '../../shared/protocol.ts';
import type { LinkState, RequestBody } from './host-link.ts';

/** Messages on the port between a WhatsApp tab and the service worker. */
export interface TabRequest {
  ref: number;
  request: RequestBody;
}

export type WorkerMessage =
  | { kind: 'response'; ref: number; response: HostResponse }
  | { kind: 'state'; state: LinkState };
