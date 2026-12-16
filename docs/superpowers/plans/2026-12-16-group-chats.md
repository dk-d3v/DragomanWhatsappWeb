# Group Chats Implementation Plan

**Goal:** Translate in WhatsApp groups as in private chats, one language per group.

**Architecture:** The group exclusion is removed from the content script. The
page adapter keeps the sender names it has seen and numbers the members in the
context. The number travels through the protocol to the model.

**Tech Stack:** TypeScript, esbuild, Vitest.

**Spec:** [short design](../specs/2026-12-16-group-chats-design.md)

## Global Constraints

- No sender names are added to a request; members are numbers.
- Private chats send the same context as before.
- WhatsApp selectors stay in `extension/src/page-adapter.ts`.
- Nothing is sent in WhatsApp without the owner's agreement.

## Review Focus

- A run of messages whose first bubble is not drawn: still translated (task 1).
- A member with the owner's display name: author stays unknown (task 1).
- A group where the owner never wrote: tailed messages are translated (task 1).
- A host of the previous version: ignores the number, still translates (task 2).
- An invalid number in a request: refused (task 2).

### Task 1: Authors and context in a group

**Files:** `extension/src/page-adapter.ts`, `extension/src/content.ts`, `tests/page-adapter.test.ts`

**Produces:** `contextBefore` entries with `speaker?: number`, from 1 in order
of appearance, only when the context holds messages of two or more partners.
`isGroup()` is gone.

- [x] Tests: several members are partners; follow-ups keep their author after the tailed row is removed; a tailless sender is a partner once the owner's name is known, and unknown before; speakers are numbered without names; a private chat has no `speaker`.
- [x] Run `npx vitest run tests/page-adapter.test.ts`; the new tests fail.
- [x] Implement, and remove both `isGroup()` conditions in `content.ts`.
- [x] Run again; all pass.

### Task 2: The number reaches the model

**Files:** `shared/protocol.ts`, `host/validate.ts`, `host/prompt.ts`, `tests/host-units.test.ts`

**Consumes:** `ContextMessage { from; text; speaker?: number }`.

- [x] Tests: `parseRequest` keeps `speaker: 2` and refuses `0`, `1.5` and `'Ali'`.
- [x] Run; they fail. Implement, and explain groups and `speaker` in `SYSTEM_PROMPT`. Run; they pass.
- [x] `npm run build` and `npm test` succeed.

### Task 3: Documents

- [x] README, system design, ADR-0004 and the implementation plan no longer say groups are left alone, and name the limits.

### Task 4: Live check

- [ ] (done except sending, see the spec) In the test group named by the owner: list, incoming translation, follow-ups, box content and mentions. Sending only after agreement.
