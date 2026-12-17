# Dragoman — WhatsApp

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

All five phases of the plan are built. What was checked, and what is still open,
is recorded in the [implementation plan](docs/implementation-plan.md).

## Requirements

- Windows 11 and Google Chrome 130 or newer
- [Node.js](https://nodejs.org) 22 or newer
- [Claude Code](https://code.claude.com/docs) installed as `claude.exe` and logged in with a Claude subscription

## Installation

1. In the project folder, install the build tools and build:

   ```powershell
   npm ci
   ```

   ```powershell
   npm run build
   ```

2. Register the translation program for Chrome, in your own terminal:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install.ps1
   ```

   It checks Node.js, Claude Code and the login, tries the program, and writes
   one registry entry for your Windows user. It ends with a green line.

3. In Chrome, open `chrome://extensions`, switch on **Developer mode**, choose
   **Load unpacked** and select the folder `dist\extension`.
4. Open or reload <https://web.whatsapp.com>.

Keep the project folder where it is: Chrome runs the extension and the program
from its `dist` folder. After moving it, repeat steps 2 and 3.

## Use

- **Choose a language.** The list in the header of a chat or a group switches translation on for that chat. "Çeviri kapalı" leaves the chat alone, and nothing of it is sent for translation.
- **Incoming messages.** New messages, and the newest 20 when you open the chat, get a Turkish translation under them. Older ones have a "Çevir" button. The round arrow translates a message again.
- **Sending.** Write Turkish and press Enter: the text is translated and sent. Your Turkish text stays visible to you under the message.

  | Key | What it does |
  |---|---|
  | Enter | Translates and sends |
  | Ctrl+Enter | Sends the text as it is |
  | Shift+Enter | New line |
  | Esc | Cancels a running translation |

  WhatsApp's own send button sends the text as it is, without translation. If anything goes wrong, nothing is sent and your text stays in the box.
- **Settings.** Click the extension's icon in the Chrome toolbar: languages and your instructions for each, the model, how many earlier messages are sent along, and the status of every part.

In a group every member's messages are translated into Turkish, and what you
write goes out in the one language chosen for the group. The choice belongs to
the name of the chat: when somebody renames the group, choose the language
again, because until then Enter sends your text without translation. Members
mentioned with @ stay mentioned in the translated message.

Voice messages and text in pictures are not translated.

## Troubleshooting

Start with the **Durum** section at the end of the settings page.

| What you see | What to do |
|---|---|
| "Çeviri programına ulaşılamıyor" | Run `scripts\install.ps1` again. If it succeeds, reload the WhatsApp tab. |
| "Claude Code'da oturum açın" | Run `claude` in a terminal, log in, then press "Tekrar dene". |
| "Claude kullanım sınırına ulaşıldı" | Wait for the reset of your plan's limit. Ctrl+Enter still sends without translation. Haiku and fewer earlier messages use less. |
| "WhatsApp sayfası değişmiş olabilir" | WhatsApp changed its page. Enter sends without translation until `extension/src/page-adapter.ts` is adapted; the notice names the part. |
| "Çeviri eklentisi güncellendi" | Reload the WhatsApp tab. |
| No language list in a chat | Reload the tab. |

For a closer look, create an empty file named `log.on` in `dist\host` and reload
the WhatsApp tab. The program then writes `host.log` there, with times and error
codes and without message text. Delete `log.on` to switch it off.

## Update and removal

After a change of the code: `npm run build`, then the reload arrow of the
extension in `chrome://extensions`, then reload the WhatsApp tab.

To remove it, run

```powershell
powershell -ExecutionPolicy Bypass -File scripts\uninstall.ps1
```

and remove the extension in `chrome://extensions`. That also deletes its settings
and stored translations.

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
