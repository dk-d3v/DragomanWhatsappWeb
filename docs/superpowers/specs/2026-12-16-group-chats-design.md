# Group chats: short design

**Status:** approved by the owner in conversation, 2026-12-16

## Intent

The owner wants translation to work in WhatsApp groups as it does in private
chats: read the members' messages in Turkish, write Turkish, send the group's
language. For now the groups use one language, English.

## Behaviour

- The language list appears in every chat, groups included, and starts at
  "Çeviri kapalı". A group without a language is left alone (F2).
- Incoming messages of every member are translated into Turkish under the same
  rules as in a private chat (F3, F4). Turkish messages stay unchanged.
- Enter translates into the group's language and sends (F5 to F7).
- Context tells the members apart by number, never by name, so the extension
  adds no sender names to what goes to Anthropic.
- A follow-up message stays readable after the member's first bubble has left
  the page.

## Approaches

1. **One language per group, chosen from the existing list (picked).** Uses the
   existing assignment and needs no reliable group detection.
2. Detect the language to answer in from the latest messages. Rejected: a wrong
   guess is sent to the whole group.
3. Choose a language per message. Not needed while groups use one language.

## Builder's calls

- The list is not cut down to English in groups. The page gives no reliable
  early sign of a group, so a cut list would change while the chat is open.
  The owner picks English.
- Group detection is removed, because nothing depends on it any more.

## Limits

- The chat id is the title. A renamed group loses its language, and Enter then
  sends the Turkish text as it is. Any member allowed to rename can cause this.
- Busy groups use more of the Claude limit.

## Mentions (added on the owner's request, 2026-12-16)

Replacing the box with plain text turned a mention into text, so nobody was
mentioned. Now:

- The translator gets "@member1", "@member2" in place of the names
  (`extension/src/mentions.ts`). It learns neither the name nor the code.
- The translation is pasted in the form WhatsApp itself uses when text is
  copied (type `application/whatsapp`), which makes real mentions.
- Each mention has to be in the answer exactly once and has to be real in the box
  afterwards. Otherwise nothing is sent and the Turkish text stays, with its
  mentions.

Rejected: typing the name and picking it from the list again (slow, and it picks
the wrong one of two members with similar names), and replacing only the text
around the mentions (a translation may change their order).

The same work showed that the editor hears of a selection a few milliseconds
later, and that a paste before that can be added to the old text. The adapter now
waits for the event.

Checked with Haiku: 20 of 20 invented sentences, 10 in English and 10 in Arabic,
kept every mark. Checked in the box of the test group: 8 replacements in a row,
and one with two mentions and several lines, were correct. For this the module
was run in the page itself, not in the extension's separate script world.

## Live check, 2026-12-16

In a test group named by the owner, in the development profile, without sending:

- The page has the same structure as a private chat. The language list appears,
  starts switched off and works from the keyboard.
- The members write Turkish, so their messages were left without a translation,
  as intended. The text of two messages from two members was replaced by English
  on the page only; both translations appeared under them within 1.9 seconds.
- The list of members that "@" opens was not recognised as an open suggestion
  list, so Enter would have translated and sent the unfinished text. Fixed. With
  the list open, the element the fix looks for was found on the page.

Not checked: pressing Enter with the list open, sending in a group, and a real
incoming English message. The emoji list did not open when ":smil" was typed, so
it is unknown whether Enter is safe there.

## Non-goals

Several languages in one group, a language per message, voice messages, text in
pictures.
