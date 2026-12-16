# Tarayıcı Translate

A Chrome extension that translates WhatsApp Web chats for one Turkish-speaking
user. In a chat with a language assigned, incoming messages get a Turkish
translation under them, and pressing Enter translates the Turkish text in the
message box into the chat's language and sends it.

Translation is done by Claude through the Claude Code command-line program on
the same computer, using the user's Claude subscription. The extension reaches
it through Chrome Native Messaging and a small Node.js program. No API key is
used and no network port is opened. Message text is sent to Anthropic for
translation.

## Status

Phases 1 to 4 of the plan are built: translation in both directions, a language
per chat, settings, history, cache and originals. Phase 5 (hardening) is open.
This README will gain
installation, use and troubleshooting sections in phase 5 of the plan.

## Documents

- [System design](docs/system-design.md): requirements, components, data flow, message protocol, failure handling, assumptions and open questions.
- [Implementation plan](docs/implementation-plan.md): five build phases with what done means for each.
- Decision records:
  - [ADR-0001](docs/adr/0001-translation-engine.md): Claude Code on the subscription as the translation engine
  - [ADR-0002](docs/adr/0002-native-messaging.md): Chrome Native Messaging as the link to the local program
  - [ADR-0003](docs/adr/0003-worker-model.md): two long-lived `claude` workers, replaced after 20 requests
  - [ADR-0004](docs/adr/0004-whatsapp-integration.md): working on the WhatsApp Web page through one page adapter
  - [ADR-0005](docs/adr/0005-outgoing-flow.md): Enter translates and sends, and fails closed
  - [ADR-0006](docs/adr/0006-prompts-and-chat-language.md): one prompt per language, a language per chat
  - [ADR-0007](docs/adr/0007-language-and-tooling.md): TypeScript, esbuild, Vitest
  - [ADR-0008](docs/adr/0008-browser-storage.md): all data in `chrome.storage.local`
  - [ADR-0009](docs/adr/0009-development-browser-tool.md): the Chrome DevTools tool for inspecting and checking during development

## Requirements to run it (once built)

- Windows 11 and Google Chrome
- Node.js
- Claude Code installed and logged in with a Claude subscription
