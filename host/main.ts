import { ClaudeEngine } from './engine.ts';
import { findClaude } from './environment.ts';
import { runHost } from './host.ts';

const engine = new ClaudeEngine({ command: findClaude(), env: process.env, timeoutMs: 30_000 });
engine.warmUp('haiku');
await runHost(process.stdin, process.stdout, engine).catch(() => { process.exitCode = 1; });
process.exit();
