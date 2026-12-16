# ADR-0009: The coding agent inspects and checks the product with the Chrome DevTools tool

**Status:** Accepted
**Date:** 2026-12-16
**Deciders:** the owner

## Context

Two parts of the design depend on the live WhatsApp Web page and could not be
settled on paper: which elements give a stable chat id and message id (system
design, open question Q1) and how the content of the message box is replaced
and sent (Q2). Beyond that, every build phase ends with a check in a real
Chrome where WhatsApp Web is logged in and the extension and the native host
are installed.

The product will be built by a Claude coding agent. The owner's Claude Code has
the Chrome DevTools plugin installed (`chrome-devtools-mcp`, version 1.15.0),
and the owner asked that it be used. Through it the agent can open pages, read
their structure, run a script in a page, read the console and network requests,
click, type and press keys. The plugin's own documentation and this session's
tool list give these facts:

- By default it starts the stable Google Chrome installed on the computer, with its own Chrome profile in `%USERPROFILE%\.cache\chrome-devtools-mcp\chrome-profile`. This development profile is separate from the owner's everyday Chrome profile. It is kept between runs, and only one browser can use it at a time.
- Its extension functions are switched on in the owner's installation: `install_extension` loads an unpacked extension from a folder, `reload_extension` reloads it, `list_extensions` lists what is loaded, and `evaluate_script` can run inside an extension's service worker.

This record is about how the product is developed and checked. It does not
change how the product translates: the finished extension reaches Claude
through Native Messaging and the native host
([ADR-0002](0002-native-messaging.md)).

The tool was not started during design, so nothing was tried on the live page.

## Decision

The coding agent uses the Chrome DevTools tool, in the development profile it
starts by default, for four things:

1. Recording the structure of the WhatsApp Web page for the page adapter (Q1) and trying the methods for replacing the box content (Q2).
2. Loading the built extension with `install_extension` and reloading it with `reload_extension` after each build.
3. Checking each phase's "done when" conditions on the live page: the page structure after the content script ran, the console of the page and of the service worker, and key presses in the message box.
4. Reproducing a problem the owner reports.

The owner links WhatsApp Web once in the development profile, by scanning the
QR code as an additional linked device. WhatsApp then shows all of the owner's
chats in that profile too, so the agent works under these rules:

- It works only in the test chat that the owner names. It does not open other chats, and it reads the chat list only as far as needed to find the test chat.
- It sends a message only in the test chat and only after the owner has agreed to sending in that session. Every other check is done without sending.
- Page fragments saved as test fixtures contain no real names, numbers or message text; the agent replaces them before saving.
- Unit tests do not depend on the tool. They run against the saved fixtures and a fake `claude` program, so they pass with no browser open.

For everyday use the owner loads the same built extension once, by hand, in
their everyday Chrome profile.

## Options considered

### Option A: Chrome DevTools tool with its own development profile (chosen by the owner)

| Dimension | Assessment |
|---|---|
| Access to the real page | Yes, after WhatsApp Web is linked once in the development profile |
| Loading the product's extension | Built in: install, reload, list, run code in the service worker |
| Debugging depth | Page structure, console, network, scripts in the page |
| Privacy | The agent sees whatever is on screen in the tab it works in |
| Setup | Plugin installed and extension functions on; one QR scan by the owner |

**Pros:** made for debugging pages and extensions; the agent can rebuild, reload and check without the owner clicking; the owner's everyday Chrome is left alone while the agent works.
**Cons:** one more linked device on the owner's WhatsApp account; the product is checked in a second profile, so the final check in the everyday profile is a separate step; the owner's chats are visible in the development profile, which is why the rules above exist.

### Option B: Chrome DevTools tool attached to the owner's everyday Chrome

| Dimension | Assessment |
|---|---|
| Access to the real page | Direct, no second WhatsApp link |
| Loading the product's extension | Same functions |
| Setup | Chrome must be started with remote debugging and the tool configured with `--browser-url` |

**Pros:** the product is checked in exactly the profile it will run in.
**Cons:** the owner's whole everyday browser, with every logged-in site, is opened to the tool; needs a changed way of starting Chrome; whether current Chrome allows remote debugging on the everyday profile was not checked.

### Option C: Claude in Chrome (Claude's extension in the owner's everyday Chrome)

| Dimension | Assessment |
|---|---|
| Access to the real page | Direct, in the owner's logged-in Chrome |
| Loading the product's extension | Not offered by its functions as far as checked |
| Setup | No Chrome was connected to it when checked on 2026-12-16 |

**Pros:** no second WhatsApp link.
**Cons:** not connected; weaker for debugging an extension; works in the browser that holds all of the owner's sessions.

### Option D: The browser pane built into the Claude desktop app

**Pros:** needs nothing installed.
**Cons:** separate from Chrome, so no WhatsApp login, and not a place where an unpacked extension with a native host can be expected to run.

### Option E: The owner checks everything by hand and reports back

**Pros:** the agent never sees the page.
**Cons:** slow; the page structure would reach the agent only as descriptions or pasted fragments; failures are hard to describe precisely.

## Trade-off analysis

Option A is the owner's choice and also the tool best suited to the work: it is
the only option with functions for loading and reloading an extension, and it
keeps the agent out of the owner's everyday browser. Its cost is a second
WhatsApp link and a second place where the product must work. Option B removes
that cost by giving the tool the owner's whole browser, which is a worse trade
for a personal machine. Option C would have been the fallback had the DevTools
tool lacked extension functions.

## Consequences

- Before phase 1 the owner links WhatsApp Web in the development profile and names a test chat. For checking incoming messages the test chat needs a partner who can send messages on request: a second number of the owner's, or a person who agreed to help.
- The native host is registered per Windows user for Google Chrome, and the development profile runs the same Google Chrome, so one registration is expected to serve both profiles. The extension id is the same in both because it comes from the `key` in `manifest.json`. Both expectations are confirmed at the start of phase 1 (system design, open question Q7).
- The development profile can be used by one browser at a time; the agent closes its browser when a check is finished.
- Each phase is checked twice: by the agent in the development profile, then by the owner in the everyday profile.
- The agent's system prompt (the next stage of the project kickoff) carries the rules of this record.

## Action items

1. [x] Owner: when the agent first opens WhatsApp Web in the development profile, scan the QR code to link it (start of phase 1).
2. [x] Owner: name the test chat and arrange a partner for it (before phase 1).
3. [x] Agent: confirm that the native host starts from the development profile and that WhatsApp Web stays linked between runs; record the answer to Q7 (start of phase 1).
