# ADR-0004: The extension works on the WhatsApp Web page through one page adapter

**Status:** Accepted
**Date:** 2026-12-16
**Deciders:** architect's judgment, open to the owner's objection

## Context

The product has to read incoming messages, draw text under them, read the
message box, replace its content and send. WhatsApp Web offers no supported
interface for extensions. Its page structure and its internal code change
without notice, and tools that automate WhatsApp can lead to action against the
account.

## Decision

A content script works on the visible page only: it reads message rows and the
message box from the page's elements, and it sends by putting text in the box
and using WhatsApp's own send control. Every selector and every assumption
about the page lives in one module, the page adapter, behind a small interface
(open chat and its id, message rows, box text, replace box text, send). The
adapter runs a self-check and, when an element is missing, the extension stops
intercepting Enter in that tab and names the missing element.

## Options considered

### Option A: Page elements through a single adapter (chosen)

| Dimension | Assessment |
|---|---|
| Complexity | Medium |
| Stability | Breaks when WhatsApp changes element structure; repair is confined to one file |
| Account risk | Low: nothing happens that a person could not do by hand |

**Pros:** uses only what is on screen; the easiest kind of break to diagnose and repair.
**Cons:** selectors need maintenance; chat and message ids have to be derived from attributes that WhatsApp does not promise to keep.

### Option B: Hook WhatsApp Web's internal JavaScript modules

| Dimension | Assessment |
|---|---|
| Complexity | High |
| Stability | Breaks on WhatsApp code updates, often silently |
| Account risk | Higher: this is how automation libraries work |

**Pros:** exact chat and message ids; sending without touching the box.
**Cons:** code injected into the page's own script context; harder to repair; closer to what WhatsApp acts against.

### Option C: A separate WhatsApp client built on an automation library

Rejected: it replaces WhatsApp Web instead of extending it, needs its own
login, and carries the highest account risk.

### Option D: The WhatsApp Business API

Rejected: it is for business accounts messaging customers through Meta's
platform, not for a person's own chats in WhatsApp Web.

## Trade-off analysis

Option B would give cleaner data but trades a visible, repairable kind of
failure for a hidden one and raises the account risk. For a personal tool the
adapter approach is the cautious choice: when it breaks, the owner sees a
warning and normal WhatsApp behaviour returns.

## Consequences

- The page structure has to be recorded from the live page before the adapter is written. It was not inspected during design (system design, open questions Q1 and Q2).
- Saved copies of the relevant page parts become test fixtures, so a change in WhatsApp can be reproduced and fixed without a live chat.
- The extension will need small repairs from time to time.
- Group chats were recognised by the adapter and left alone at first. Since 2026-12-16 they are translated like private chats ([design](../superpowers/specs/2026-12-16-group-chats-design.md)).

## Action items

1. [x] With the Chrome DevTools tool, in the test chat of the development profile ([ADR-0009](0009-development-browser-tool.md)), record the elements for the chat header, message rows, message ids, message box and send button (phase 1).
2. [x] Save anonymised page fragments as test fixtures (phase 1).
