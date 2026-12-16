import type { Readable, Writable } from 'node:stream';
import { HOST_VERSION, type HostResponse } from '../shared/protocol.ts';
import type { ClaudeEngine } from './engine.ts';
import { encodeFrame, FrameDecoder } from './framing.ts';
import { parseRequest } from './validate.ts';
import { EngineError } from './worker.ts';

/** Serves requests until the input ends, which is how Chrome closes a native host. */
export async function runHost(input: Readable, output: Writable, engine: ClaudeEngine): Promise<void> {
  const decoder = new FrameDecoder();
  output.on('error', () => {}); // Chrome is gone; the input ends as well.
  try {
    for await (const chunk of input) {
      for (const message of decoder.push(chunk as Buffer)) {
        void answer(message, engine).then((response) => response && output.write(encodeFrame(response)));
      }
    }
  } finally {
    await engine.close();
  }
}

async function answer(message: unknown, engine: ClaudeEngine): Promise<HostResponse | null> {
  const rawId = (message as { id?: unknown } | null)?.id;
  const id = typeof rawId === 'string' ? rawId : '';
  let request;
  try {
    request = parseRequest(message);
  } catch (error) {
    return { id, type: 'error', code: 'BAD_REQUEST', message: (error as Error).message };
  }
  if (request.type === 'cancel') {
    engine.cancel(request.targetId);
    return null; // The cancelled request itself is answered.
  }
  if (request.type === 'status') {
    return { id, type: 'status', hostVersion: HOST_VERSION, ...(await engine.status()), workers: engine.workerCount };
  }
  const started = performance.now();
  try {
    const items = await engine.translate(request);
    return { id, type: 'result', ms: Math.round(performance.now() - started), items };
  } catch (error) {
    const code = error instanceof EngineError ? error.code : 'WORKER_CRASHED';
    return { id, type: 'error', code, message: (error as Error).message };
  }
}
