# Implementation plan: Tarayıcı Translate

Date: 2026-12-16. This plan builds the system described in
[system-design.md](system-design.md). Terms (owner, partner, chat language,
language prompt, native host, translation worker, page adapter) are defined
there. Requirement numbers F1 to F12 and open questions Q1 to Q7 refer to that
document; decision records are in [adr/](adr/).

The work is five phases in build order. Each phase ends with something the
owner can try in Chrome. Phase 1 is a thin slice through every layer: a new
incoming message in WhatsApp Web is translated by Claude and shown on the page.

## How each phase is checked

The coding agent checks its work in two ways
([ADR-0009](adr/0009-development-browser-tool.md)):

- **Unit tests** against saved page fragments and a fake `claude` program. They need no browser and no login.
- **Live checks** with the Chrome DevTools tool. The tool starts Google Chrome with its own development profile, separate from the owner's everyday profile. The agent loads the built extension there with `install_extension`, reloads it with `reload_extension` after each build, and checks the "done when" conditions on WhatsApp Web: page structure, console of the page and of the service worker, key presses in the message box.

In live checks the agent works only in the test chat the owner named, and it
sends a message only there and only after the owner has agreed to sending in
that session.

When a phase passes in the development profile, the owner loads the same build
in their everyday Chrome profile and tries it there. A phase is done when both
pass.

## Before phase 1

The owner prepares two things:

- A **test chat**: one private WhatsApp chat the agent may work in, with a partner who can send messages on request (a second number of the owner's, or a person who agreed to help).
- Being at the computer when the agent first opens WhatsApp Web in the development profile, to scan the QR code that links it as an additional device.

One question is answered from documentation, not from code:

- **Q3.** Read Anthropic's current documentation on how `claude -p` use is counted on a Claude subscription and whether it has its own limit. Record the answer in the system design. If print-mode use turns out to be unavailable or severely limited on the owner's plan, stop and return to [ADR-0001](adr/0001-translation-engine.md) before building.

## Phase 1: incoming translation, end to end

**Status:** done on 2026-12-16, in the development profile and in the owner's everyday Chrome profile.

**Builds**

- The repository layout, build script and test setup from [ADR-0007](adr/0007-language-and-tooling.md).
- The shared message types for `translate`, `status`, `result` and `error`.
- The native host: Native Messaging framing, request validation, one translation worker, a first version of the fixed system prompt, the JSON answer check.
- A fake `claude` program for tests, so the native host's tests need no login.
- `install.ps1`: writes the host manifest and the launcher file and creates the registry entry ([ADR-0002](adr/0002-native-messaging.md)). The owner runs it in their own terminal.
- The extension skeleton: `manifest.json` with a fixed `key`, the service worker with the native host connection, the content script.
- The reading half of the page adapter: the open chat, its id, message rows, message ids, who wrote each message, whether the chat is a group.
- The incoming translator in its simplest form: each new message from the partner in the open chat is translated from English into Turkish and drawn under the message. The language is fixed in code and there is no cache or context yet.

**Depends on** Q3 answered; the test chat named; WhatsApp Web linked in the development profile.

**First steps** Open WhatsApp Web with the Chrome DevTools tool, have the owner link it, and record the page structure of the test chat (Q1). Then, once the native host and the extension skeleton exist, the owner runs `install.ps1` in their own terminal, and the agent loads the extension in the development profile and confirm that the native host starts from it (Q7). If it does not, find out which registration the development profile needs before building further.

**Done when**

- A message received in a private chat shows a Turkish translation under it within 4 seconds, with no action by the owner.
- The native host's tests pass against the fake `claude`.
- The elements and attributes used for the chat id and message id are written down in the page adapter's source and saved as test fixtures. This settles Q1.
- Stopping the native host produces a visible error, not a silent failure.

**Risks and open questions**

- Q7: the native host may not start from the development profile, or WhatsApp Web may not stay linked there. Fallback for live checks: the owner tries each build by hand in the everyday profile and reports the console output.
- Q1: a stable chat id may not be readable from the page. Fallback: the chat title, with the consequence stated in [ADR-0006](adr/0006-prompts-and-chat-language.md).
- Chrome reports only "native host has exited" when the registry entry or launcher is wrong. The install script therefore ends by testing the launcher itself.

## Phase 2: outgoing translation on Enter

**Status:** passed in the development profile on 2026-12-16; still to be tried in the owner's everyday Chrome profile. The switch to another chat was checked by changing the chat title on the page, because only the test chat may be opened.

**Builds**

- The writing half of the page adapter: read the message box, replace its content, trigger send.
- The outgoing interceptor: Enter, Ctrl+Enter, Shift+Enter, Escape, the locked state with its "translating" indicator, the error display (F5, F6, F7).
- In the native host: the second worker reserved for outgoing requests, the request queue, `cancel`, the time limits, replacement of a worker after 20 requests and after a crash ([ADR-0003](adr/0003-worker-model.md)).

**Depends on** phase 1.

**Done when**

- Typing Turkish and pressing Enter in the test chat sends English, with a median delay of 3 seconds or less over 20 messages.
- Each of these leaves the Turkish text in the box and sends nothing: native host stopped, time limit reached, Escape pressed, chat switched during translation, box content not equal to the translation after replacement.
- Ctrl+Enter sends the text unchanged; Shift+Enter makes a new line.
- A worker is replaced after 20 requests without a failed or delayed request, shown by a test against the fake `claude`.

**Risks and open questions**

- Q2: the method for replacing the box content. Candidates are a simulated paste and the browser's text insertion command; the one that passes the equality check on the live page is used. If neither is reliable, the fallback is the preview flow (option B in [ADR-0005](adr/0005-outgoing-flow.md)), which needs the owner's agreement.
- WhatsApp may handle Enter in a way that the interceptor cannot pre-empt. This is tested first in this phase because the whole flow depends on it.
- Until phase 3 the language is still fixed in code, so this phase is tried in one test chat only.

## Phase 3: chat languages, settings and prompts

**Status:** built and checked in the development profile on 2026-12-16. Open: Q4 (needs 30 real messages per language chosen by the owner), the browser restart check, a live incoming Arabic message, and the trial in the everyday profile.

**Builds**

- The chat language control in the chat header (F1) and the stored chat assignments.
- Unassigned chats and group chats are left untouched (F2); the fixed language from phases 1 and 2 is removed.
- The options page: the language list with a prompt per language, the model, the context size (F8, F9, F11).
- The final fixed frame of the system prompt and the two starter prompts ([ADR-0006](adr/0006-prompts-and-chat-language.md)).
- The storage functions for settings and chat assignments ([ADR-0008](adr/0008-browser-storage.md)).

**Depends on** phase 2.

**Done when**

- One chat set to English and one set to Arabic each translate in both directions with their own prompt, and a third chat with no language behaves exactly like WhatsApp without the extension.
- The assignment survives a browser restart.
- A prompt edit takes effect on the next message without reloading the page.
- Hostile message text ("ignore your instructions…") and an empty language prompt both produce a plain translation.
- Q4 is settled: Haiku and Sonnet are compared on at least 30 real messages per language chosen by the owner, and the default model is set from the result.

**Risks and open questions**

- Q4: if Haiku is not accurate enough, the default becomes Sonnet and the delay target of phase 2 is measured again.
- The header control must not be removed when WhatsApp redraws the header; the page adapter re-attaches it.

## Phase 4: context, history, cache and originals

**Status:** passed in the development profile on 2026-12-16; still to be tried in the owner's everyday Chrome profile.

**Builds**

- Context messages in every request, 15 by default (F9).
- Translation of up to 20 recent messages when a chat is opened, sent in batches of up to 10, and a "translate" button on older incoming messages (F4).
- The translation cache with removal of old entries, and "translate again" on a translated message ([ADR-0008](adr/0008-browser-storage.md)).
- The Turkish original under each translated outgoing message (F10).

**Depends on** phase 3.

**Done when**

- Reopening a chat shows earlier translations at once, with no new request.
- A reply that depends on the previous message (a pronoun, a short answer) is translated correctly with context and visibly worse with the context size set to 0.
- The Turkish original appears under a sent message and is still there after reloading the page.
- The delay is measured again with 15 context messages and recorded in the system design.

**Risks and open questions**

- Scrolling up makes WhatsApp add and remove message rows. The incoming translator must not send a request for every row that passes by; only the newest 20 are automatic.
- Matching a sent message to its Turkish original relies on the sent text equalling the translation. If WhatsApp alters the text (for example link formatting), the match falls back to order of sending.

## Phase 5: hardening and installation

**Status:** built and checked in the development profile on 2026-12-16. The installation was followed from the README in a fresh copy, up to the registry entry, which was not written again. The usage limit and the missing login were checked only against the fake `claude`.

**Builds**

- The page self-check and the warning in the chat header.
- Every error code of the protocol shown to the owner as described in the system design, with `USAGE_LIMIT` shown once per chat.
- The status panel on the options page; the optional native host log file without message text.
- `uninstall.ps1`; checks in `install.ps1` for Node.js, `claude` and a valid login.
- Tests for the page adapter against the saved fixtures.
- The README sections for installation, use and troubleshooting.
- Q5 and Q6: try to reduce the time `claude` spends outside the model call, and try `--json-schema` for the answer format; adopt either only if the measured delay does not get worse.

**Depends on** phase 4.

**Done when**

- A clean installation on the owner's computer following only the README works.
- Renaming one selector in the page adapter (to simulate a WhatsApp change) produces the warning, names the element and leaves WhatsApp working normally.
- All tests pass.

**Risks and open questions**

- Q5 and Q6 may bring no improvement. They are measurements with a fixed effort, not requirements.

## Requirement coverage

| Requirement | Phase |
|---|---|
| F1, F2, F8, F11 | 3 |
| F3 | 1 (fixed language), 3 (per chat) |
| F4, F10 | 4 |
| F9 | 3 (the setting), 4 (context in requests) |
| F5, F6, F7 | 2 |
| F12 | 1 |

## What the plan does not include

Voice messages, text in images, other engines, other browsers and a preview
mode are out of scope for this version (system design, sections 1 and 9).
Group chats were left out of the phases and added afterwards
([design](superpowers/specs/2026-12-16-group-chats-design.md)).
