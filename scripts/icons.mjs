import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';

/** The sizes Chrome uses for an extension icon, in pixels. */
export const ICON_SIZES = [16, 32, 48, 128];

/**
 * Renders the icon sources in sourceDir to icon-<size>.png files in outDir and returns their paths.
 * Sizes up to 32 px use icon-small.svg, drawn with thicker shapes; larger sizes use icon.svg.
 * Throws when a source is missing, so a build never ships a manifest that names absent icons.
 */
export async function renderIcons(sourceDir, outDir) {
  const small = readFileSync(join(sourceDir, 'icon-small.svg'));
  const full = readFileSync(join(sourceDir, 'icon.svg'));
  mkdirSync(outDir, { recursive: true });
  return ICON_SIZES.map((size) => {
    const png = new Resvg(size <= 32 ? small : full, { fitTo: { mode: 'width', value: size } }).render().asPng();
    const file = join(outDir, `icon-${size}.png`);
    writeFileSync(file, png);
    return file;
  });
}
