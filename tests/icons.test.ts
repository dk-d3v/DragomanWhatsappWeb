import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { ICON_SIZES, renderIcons } from '../scripts/icons.mjs';

const temp = () => mkdtempSync(join(tmpdir(), 'icons-'));

/** Width, height, colour type and the RGBA of the top-left pixel of a PNG. */
function readPng(file: string) {
  const data = readFileSync(file);
  expect(data.subarray(1, 4).toString('latin1')).toBe('PNG');
  const idat: Buffer[] = [];
  let width = 0, height = 0, colourType = 0;
  for (let at = 8; at < data.length;) {
    const length = data.readUInt32BE(at);
    const type = data.subarray(at + 4, at + 8).toString('latin1');
    const body = data.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); colourType = body[9]!; }
    if (type === 'IDAT') idat.push(body);
    at += 12 + length;
  }
  // Every PNG filter leaves the first pixel of the first row as stored, so it can be read without unfiltering.
  const raw = inflateSync(Buffer.concat(idat));
  return { width, height, colourType, topLeft: [...raw.subarray(1, 5)] };
}

test('renders one PNG per icon size at that size', async () => {
  const out = temp();
  const files = await renderIcons('extension/icons', out);
  expect(files.map((f) => f.split(/[\\/]/).pop())).toEqual(ICON_SIZES.map((s) => `icon-${s}.png`));
  for (const size of ICON_SIZES) {
    const png = readPng(join(out, `icon-${size}.png`));
    expect([png.width, png.height]).toEqual([size, size]);
  }
});

test('keeps the corners of the rounded square transparent', async () => {
  const out = temp();
  await renderIcons('extension/icons', out);
  const png = readPng(join(out, 'icon-128.png'));
  expect(png.colourType).toBe(6);
  expect(png.topLeft[3]).toBe(0);
});

test('fails when an icon source is missing', async () => {
  await expect(renderIcons(temp(), temp())).rejects.toThrow();
});

test('the manifest and the options page point at the rendered icons', () => {
  const manifest = JSON.parse(readFileSync('extension/static/manifest.json', 'utf8'));
  const icons = Object.fromEntries(ICON_SIZES.map((s) => [String(s), `icons/icon-${s}.png`]));
  expect(manifest.icons).toEqual(icons);
  expect(manifest.action.default_icon).toEqual(icons);
  expect(readFileSync('extension/static/options.html', 'utf8')).toContain('<link rel="icon" href="icons/icon-32.png">');
});
