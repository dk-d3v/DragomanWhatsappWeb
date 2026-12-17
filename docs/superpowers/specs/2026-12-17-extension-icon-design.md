# Extension icon — design

## Intent

The extension has no icon today: Chrome shows a grey "T" in the toolbar and on
`chrome://extensions`. The owner wants an icon that looks premium and makes it
plain that the extension is for WhatsApp Web.

## Goals, non-goals, anti-goals

- Goal: one icon used for the extension (`icons`), the toolbar button
  (`action.default_icon`) and the options page tab (favicon).
- Goal: readable at 16 px in the toolbar, on light and dark toolbars.
- Non-goal: icons for the elements the extension adds inside the WhatsApp page.
- Anti-goal: copying the WhatsApp logo (a Meta trademark). The icon evokes
  WhatsApp through its green palette and a speech bubble with a tail, never the
  phone-in-a-bubble mark.

## Approaches

- A, two bubbles (chosen by the owner): a green incoming bubble and a white
  outgoing bubble overlapping on a dark emerald rounded square. Reads well at
  16 px; tells the story of a conversation in two languages.
- B, translate arrows inside one bubble: closest to WhatsApp, so closest to its
  trademark; the arrows blur at 16 px.
- C, "T" monogram bubble with a gold dot: the most "luxury" look, weakest link
  to WhatsApp.

## Design

- Palette: background #0B3D2E (dark emerald) with a subtle vertical gradient,
  incoming bubble #25D366, outgoing bubble white with two dark text lines.
  A soft shadow under the white bubble separates the two bubbles.
- Two drawings, kept as SVG sources in `extension/icons/`:
  - `icon.svg`, full detail, rendered at 48 and 128 px;
  - `icon-small.svg`, simplified (thicker shapes, one text line, no shadow),
    rendered at 16 and 32 px, because thin strokes vanish at those sizes.
- Chrome does not accept SVG for extension icons, so `scripts/build.mjs`
  renders the PNGs into `dist/extension/icons/icon-{16,32,48,128}.png` with
  `@resvg/resvg-js` (a dev dependency). Binary PNGs are not committed.
- `manifest.json` lists the four PNGs under `icons` and
  `action.default_icon`; `options.html` links `icons/icon-32.png` as favicon.

## Left to the builder

Exact path coordinates and gradient stops, as long as the result matches the
approved sketch A.
