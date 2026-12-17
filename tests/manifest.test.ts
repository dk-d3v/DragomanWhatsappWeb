import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('the extension is shown in Chrome as Dragoman — WhatsApp', () => {
  const manifest = JSON.parse(readFileSync('extension/static/manifest.json', 'utf8'));
  expect(manifest.name).toBe('Dragoman — WhatsApp');
});

test('the uninstall script names the extension as Chrome shows it', () => {
  expect(readFileSync('scripts/uninstall.ps1', 'utf8')).toContain("Dragoman — WhatsApp'ı kaldırın");
});
