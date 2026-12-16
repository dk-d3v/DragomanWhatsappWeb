import { cpSync, existsSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';

// dist/host is not emptied: install.ps1 keeps the launcher and the host manifest there.
const common = { bundle: true, logLevel: 'info', charset: 'utf8' };
const testChat = existsSync('.test-chat') ? readFileSync('.test-chat', 'utf8').trim() : '';
console.log(testChat ? 'Enter is translated in the test chat only.' : 'No .test-chat file: Enter is not translated anywhere.');

await Promise.all([
  build({ ...common, entryPoints: ['extension/src/background.ts', 'extension/src/content.ts'], outdir: 'dist/extension', format: 'iife', target: 'chrome120', define: { __TEST_CHAT__: JSON.stringify(testChat) } }),
  build({ ...common, entryPoints: { host: 'host/main.ts' }, outdir: 'dist/host', outExtension: { '.js': '.mjs' }, platform: 'node', format: 'esm', target: 'node22' }),
]);
cpSync('extension/static', 'dist/extension', { recursive: true });
