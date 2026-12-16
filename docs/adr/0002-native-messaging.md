# ADR-0002: The extension reaches the local program through Chrome Native Messaging

**Status:** Accepted
**Date:** 2026-12-16
**Deciders:** the owner

## Context

A Chrome extension cannot start a program on the computer by itself. The
translation engine is a command-line program ([ADR-0001](0001-translation-engine.md)),
so something on the computer has to receive requests from the extension and run
it. The messages are private chat text.

## Decision

The extension uses Chrome Native Messaging. The service worker calls
`chrome.runtime.connectNative`, Chrome starts the native host (a Node.js
program) and the two exchange JSON messages over standard input and output. The
native host is registered for the current Windows user under
`HKCU\Software\Google\Chrome\NativeMessagingHosts\com.tarayicitranslate.host`,
and its manifest lists this extension's id as the only allowed origin. The
extension's id is fixed by a `key` entry in its `manifest.json`.

## Options considered

### Option A: Native Messaging (chosen)

| Dimension | Assessment |
|---|---|
| Complexity | Medium: message framing, a registry entry, a fixed extension id |
| Security | No network port; only the listed extension can start the host |
| Life cycle | Chrome starts and stops the host |
| Team familiarity | Official, documented mechanism |

**Pros:** nothing listens on the network; no separate program to start by hand or at login; an open connection keeps the service worker alive.
**Cons:** one-time installation step that writes the registry; on Windows the host must be started through a `.bat` or `.exe`, so the Node script needs a small launcher file.

### Option B: A local HTTP or WebSocket server

| Dimension | Assessment |
|---|---|
| Complexity | Low to medium |
| Security | A port on `localhost` that any local program, and any web page that guesses the port, can try to call; needs a shared secret and origin checks |
| Life cycle | Must be started separately, for example at Windows login |
| Team familiarity | Very common |

**Pros:** easy to test with ordinary tools; works for any browser.
**Cons:** a larger attack surface for private text; the owner has to keep a second program running.

### Option C: No local program; use the Claude in Chrome extension or a web session

Rejected early: it would mean driving another product's web page or private
interfaces, which is fragile and outside what the subscription tools are meant
for.

## Trade-off analysis

The server in option B is simpler to debug, but it puts private messages behind
a port that has to be defended. Native Messaging removes that problem by design
and also removes the question of who starts the program. Its extra cost is paid
once, at installation.

## Consequences

- An installation script creates the host manifest, the launcher file and the registry entry. It has to be run by the owner in their own terminal.
- The extension id must not change, so the `key` in `manifest.json` is part of the source.
- A message from the native host is limited to 1 MB by Chrome. Translations are far below this.
- Supporting another browser later means another registry entry and manifest.

## Action items

1. [x] Generate the extension key pair and put the public key in `manifest.json` (phase 1).
2. [x] Write `install.ps1` (phase 1).
3. [x] Write `uninstall.ps1` and add checks for Node.js, `claude` and a valid login to `install.ps1` (phase 5).
