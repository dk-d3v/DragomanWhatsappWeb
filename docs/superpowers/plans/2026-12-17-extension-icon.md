# Extension Icon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the extension a premium icon (design A, two bubbles) in the toolbar, on `chrome://extensions` and on the options page tab.

**Architecture:** Two hand-drawn SVG sources live in `extension/icons/`. A small build module renders them to PNG with `@resvg/resvg-js`; `scripts/build.mjs` calls it after copying the static files. The manifest and the options page point at the rendered PNGs.

**Tech Stack:** SVG, Node 22 ESM, `@resvg/resvg-js`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-extension-icon-design.md`

## Global Constraints

- Sizes: 16 and 32 px from `icon-small.svg`; 48 and 128 px from `icon.svg`.
- Output names: `dist/extension/icons/icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png`.
- Colours: background #0B3D2E (with subtle gradient), incoming bubble #25D366, outgoing bubble white, text lines #0B3D2E.
- Never draw the WhatsApp phone-in-bubble mark.
- PNGs are build output, not committed.

## Review Focus

- A missing or malformed SVG source must fail the build loudly, not ship a manifest pointing at absent files — test: `renderIcons` rejects when a source is missing.
- Every path the manifest names must exist after a build — test: manifest icon paths resolve to files of the stated pixel size.
- Transparent corners: the rounded square must not get a background fill — test: the 128 px PNG's corner pixel has alpha 0.
- 16 px legibility on a dark toolbar — checked by eye in the browser (no automated test).
- The options page favicon path is relative to `options.html` — checked in the browser.

---

### Task 1: SVG sources and PNG rendering

**Files:**
- Create: `extension/icons/icon.svg`, `extension/icons/icon-small.svg`
- Create: `scripts/icons.mjs`
- Modify: `scripts/build.mjs`, `package.json` (dev dependency `@resvg/resvg-js`)
- Test: `tests/icons.test.ts`

**Interfaces:**
- Produces: `export const ICON_SIZES = [16, 32, 48, 128]` and `export async function renderIcons(sourceDir: string, outDir: string): Promise<string[]>` in `scripts/icons.mjs`, returning the written file paths.

- [ ] **Step 1: Write the failing tests** in `tests/icons.test.ts`: `renderIcons('extension/icons', tmp)` writes four files named `icon-{size}.png`, each a PNG whose IHDR width and height equal its size; the 128 px file's pixel (0,0) has alpha 0; `renderIcons(emptyDir, tmp)` rejects.
- [ ] **Step 2: Run** `npx vitest run tests/icons.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Draw the two SVGs** (viewBox 0 0 128 128) after sketch A, and implement `renderIcons` with `new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()`.
- [ ] **Step 4: Run** the test — expect PASS.
- [ ] **Step 5: Call** `renderIcons('extension/icons', 'dist/extension/icons')` at the end of `scripts/build.mjs`; run `npm run build` — expect the four PNGs in `dist/extension/icons`.
- [ ] **Step 6: Commit.**

### Task 2: Wire the icon into the manifest and the options page

**Files:**
- Modify: `extension/static/manifest.json`, `extension/static/options.html`
- Test: `tests/icons.test.ts`

**Interfaces:**
- Consumes: the four file names from Task 1.

- [ ] **Step 1: Write the failing test:** `manifest.icons` and `manifest.action.default_icon` each equal `{ "16": "icons/icon-16.png", "32": "icons/icon-32.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" }` (action without 128 is also acceptable; use the full set for both); `options.html` contains `<link rel="icon" href="icons/icon-32.png">`.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Add** the fields and the link.
- [ ] **Step 4: Run** `npm run build` and `npm test` — expect all PASS.
- [ ] **Step 5: Browser check** (load `chrome-devtools-mcp:chrome-devtools` first): reload the extension in the development profile, confirm `chrome://extensions` and the options tab show the icon, take screenshots of the toolbar at 16 px.
- [ ] **Step 6: Commit.**
