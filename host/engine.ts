import { execFile } from 'node:child_process';
import type { TranslateRequest, TranslationItem } from '../shared/protocol.ts';
import { parseAnswer } from './answer.ts';
import { workerEnvironment } from './environment.ts';
import { requestMessage } from './prompt.ts';
import { EngineError, Worker } from './worker.ts';

export interface ClaudeOptions {
  /** Path of the claude program, or null when it was not found. */
  command: string | null;
  leadingArgs?: string[];
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
}

/** Translates with `claude`. The only module that has to change for another engine. */
export class ClaudeEngine {
  #options: ClaudeOptions;
  #env: NodeJS.ProcessEnv;
  #worker: Worker | null = null;
  #queue: Promise<unknown> = Promise.resolve();
  #closed = false;

  constructor(options: ClaudeOptions) {
    this.#options = options;
    this.#env = workerEnvironment(options.env);
  }

  get workerCount(): number {
    return this.#worker?.alive ? 1 : 0;
  }

  /** Starts the worker ahead of the first request, which would otherwise wait for it. */
  warmUp(model: string): void {
    if (this.#options.command !== null) this.#workerFor(model);
  }

  translate(request: TranslateRequest): Promise<TranslationItem[]> {
    const run = this.#queue.then(() => this.#translate(request));
    this.#queue = run.catch(() => {});
    return run;
  }

  async status(): Promise<{ claudeVersion: string | null; loggedIn: boolean }> {
    const [version, auth] = await Promise.all([this.#run(['--version']), this.#run(['auth', 'status'])]);
    let loggedIn = false;
    try {
      loggedIn = JSON.parse(auth).loggedIn === true;
    } catch { /* Not logged in, or claude is missing. */ }
    return { claudeVersion: /\d+\.\d+\.\d+/.exec(version)?.[0] ?? null, loggedIn };
  }

  async close(): Promise<void> {
    this.#closed = true;
    const worker = this.#worker;
    worker?.stop();
    await worker?.exited;
  }

  async #translate(request: TranslateRequest): Promise<TranslationItem[]> {
    try {
      return await this.#attempt(request);
    } catch (error) {
      const code = error instanceof EngineError ? error.code : null;
      const retry = !this.#closed && (code === 'BAD_OUTPUT' || (code === 'WORKER_CRASHED' && request.priority === 'incoming'));
      if (!retry) throw error;
      this.#worker?.stop();
      return this.#attempt(request);
    }
  }

  async #attempt(request: TranslateRequest): Promise<TranslationItem[]> {
    if (this.#closed) throw new EngineError('WORKER_CRASHED', 'The native host is closing.');
    const answer = await this.#workerFor(request.model).ask(requestMessage(request), this.#options.timeoutMs);
    const items = parseAnswer(answer, request.items);
    if (!items) throw new EngineError('BAD_OUTPUT', 'The answer did not match the request.');
    return items;
  }

  #workerFor(model: string): Worker {
    const { command, leadingArgs = [] } = this.#options;
    if (command === null) throw new EngineError('CLAUDE_NOT_FOUND', 'claude.exe was not found on this computer.');
    if (this.#worker?.alive && this.#worker.model === model) return this.#worker;
    this.#worker?.stop();
    this.#worker = new Worker(command, leadingArgs, model, this.#env);
    return this.#worker;
  }

  #run(args: string[]): Promise<string> {
    const { command, leadingArgs = [] } = this.#options;
    if (command === null) return Promise.resolve('');
    return new Promise((resolve) => {
      execFile(command, [...leadingArgs, ...args], { env: this.#env, windowsHide: true, timeout: 15_000 },
        (_error, stdout) => resolve(stdout));
    });
  }
}
