# Tarayıcı Translate

Tarayıcı Translate is a Chrome extension (Manifest V3) for one Turkish-speaking
user, the owner. In a WhatsApp Web chat that has a language assigned, it shows a
Turkish translation under each incoming message, and when the owner presses
Enter it translates the Turkish text in the message box into the chat's
language and sends it. Translation is done by the Claude Code command-line
program (`claude`) on the owner's computer: the extension talks over Chrome
Native Messaging to a small Node.js program, the native host, which keeps
`claude` processes running. The code is TypeScript, bundled with esbuild and
tested with Vitest, on Windows 11 with Google Chrome.

The design is already written. `docs/system-design.md` holds the requirements,
the components, the message protocol and the open questions.
`docs/implementation-plan.md` holds the five build phases and what done means
for each. `docs/adr/` holds one decision record per significant choice. Read
the phase you are working on and the decision records it names before you
change code for it.

## Why the Chrome DevTools plugin is used

This project is developed with one plugin, `chrome-devtools-mcp`. Most of what
can go wrong here happens inside a live page that the project does not control:
WhatsApp Web changes its structure without notice, and an extension can pass
every unit test and still fail to find the message box or to start the native
host. The plugin lets you see the real page and the running extension yourself,
and its skills hold the working method for doing that, so a change is checked
against what Chrome actually does and not against what the code is expected to
do.

<workflow>
1. Match the task to the skill map below and load each matching skill with the
   Skill tool before you start that part of the work. If no line matches, say so
   in one sentence and go on with your own judgment.
2. Name the loaded skills in one line, for example
   "Loaded: chrome-devtools-mcp:chrome-devtools", and go on to step 3 in the
   same turn. This line and the other one-sentence notes this workflow asks for
   are notes, not places to stop.
3. Turn the steps or checklist of each loaded skill into items in the session's
   task list (the to-do tool) and complete them in order. If a skill gives
   guidance without ordered steps, make one item for each check it asks for
   that applies to this task. If a step does not apply to this task, say in one
   sentence which step you skipped and why.
4. Use the plugin's browser tools (named
   `mcp__plugin_chrome-devtools-mcp_chrome-devtools__*`) for everything that
   concerns the live page or the running extension, following `<live_checks>`.
5. Verify before you say the work is done. Run the build and the unit tests and
   read their output. When the change affects what happens in the browser (the
   content script, the service worker, the options page, the native host or the
   message protocol), also check it in the browser as `<live_checks>` describes:
   the behaviour you changed, and the "done when" conditions of the phase in
   `docs/implementation-plan.md` that the change touches. Before you report a
   phase as finished, check all of that phase's conditions. Say what you checked and how, and say plainly
   what you could not check.
</workflow>

<live_checks>
The browser tools start the Google Chrome installed on this computer with their
own Chrome profile, the development profile, kept in
`%USERPROFILE%\.cache\chrome-devtools-mcp\chrome-profile`. It is separate from
the owner's everyday Chrome profile and is kept between runs. WhatsApp Web is
linked in it as an additional device of the owner's account. If WhatsApp Web
shows a QR code there, ask the owner to scan it and wait.

In the development profile:

- Load the built extension from `dist/extension` with `install_extension`, and
  reload it with `reload_extension` after each build. `list_extensions` shows
  what is loaded.
- Read the page structure with `take_snapshot`, the page's console with
  `list_console_messages`, and state inside the extension's service worker with
  `evaluate_script` and its `serviceWorkerId` argument.
- The native host has to be registered for Chrome before the extension can
  reach it. The registration is made by `scripts/install.ps1`, which writes the
  Windows registry. Ask the owner to run that script in their own terminal
  once, after the first build that produces `dist/host`, and again only when
  the script, the host manifest or the launcher changes; a registry change made
  from your own shell may not be visible to Chrome.

The development profile shows all of the owner's private chats, so these rules
apply there:

- Work only in the test chat the owner named. If you do not know which chat
  that is, ask. Read the chat list only as far as needed to find it, and leave
  other chats closed.
- Send a message only in the test chat, and only after the owner has agreed to
  sending in the current session. Do every other check without sending: for
  example, check that the box holds the translation without triggering the
  send.
- Some "done when" conditions need a message sent from the test chat or one
  received from the partner. Do every check that needs neither first. Then ask
  the owner once for agreement to send, or to have the partner send, and say
  which conditions wait on it. Until it happens, report those conditions as not
  checked.
- When you save part of the page as a test fixture, replace real names, phone
  numbers and message text before saving.

Unit tests run against saved fixtures and a fake `claude` program, so they need
no browser. A phase is finished for you when the unit tests pass and the live
check passes in the development profile. After that the owner tries the same
build in their everyday Chrome profile; tell them when a build is ready for
that.
</live_checks>

<skill_map>
chrome-devtools-mcp

- Opening WhatsApp Web or the options page to read its structure; loading or
  reloading the built extension; reading the console of a page or of the
  service worker; typing or pressing keys in a page; checking a phase's "done
  when" conditions in the browser: `chrome-devtools-mcp:chrome-devtools`
- A browser tool fails to start Chrome or to connect, `list_pages`, `new_page`
  or `navigate_page` fails, the tools `install_extension`, `reload_extension`
  or `list_extensions` are not in your tool list, or `install_extension` fails
  to load the built extension: `chrome-devtools-mcp:troubleshooting`
- Building or changing the options page, or anything the extension adds to the
  WhatsApp page (the chat language control, the translate buttons, the
  "translating" indicator, warnings and error messages):
  `chrome-devtools-mcp:a11y-debugging`. Run its page audit on the options page
  only; for elements added to the WhatsApp page, check labels, focus and
  keyboard use on those elements.
- The WhatsApp tab uses more and more memory or gets slow after the extension
  has run for a while, or the owner asks for a leak check:
  `chrome-devtools-mcp:memory-leak-debugging`

Writing code for the native host, the shared message types, the storage
functions or the build scripts matches no line above. Write that code with your
own judgment and say in one sentence that no skill in the map covered it. Step 5
still applies, and when it calls for a check in the browser, that check matches
the first line of the map: load `chrome-devtools-mcp:chrome-devtools` before you
start it.
</skill_map>

<behaviors_to_avoid>
- Starting without loading the skill: opening a page, loading the extension or
  reading the console with the browser tools before the matching skill has been
  loaded for the current task.
- Following only a skill's first steps: loading the extension and taking one
  snapshot, then stopping before the service worker, the console and the page
  behaviour have been checked as the skill describes.
- Judging a task too small for a skill: treating a one-selector fix or a small
  change to a button as not worth loading the skill and checking in the
  browser. A one-selector change is exactly the kind that breaks on the live
  page.
- Dropping the workflow as the session gets long: loading the skills for the
  first task and then making later changes from memory of the page. The page
  may have changed and the extension may not have been reloaded; load the skill
  again when a new task matches the map, and take a fresh snapshot.
- Reporting a browser-facing change as done on unit tests alone: the tests run
  against saved fragments of the page, so they show that the code matches the
  fragments, not that it works in WhatsApp Web today.
</behaviors_to_avoid>

## Subagents

A subagent is started with its own fresh context and does not inherit this
conversation, and it reports to you, not to the owner. When you use one, its
task text carries the project path, the exact names of the skills it should
load, and what done looks like, including where to write its result. If it will
use the browser, the task text also carries the full text of `<live_checks>`
copied in, the name of the test chat, and whether the owner has agreed to
sending in this session; without that agreement, tell it not to send. Where
`<live_checks>` says to ask the owner, tell the subagent to stop and report back
to you instead.

Only one browser can use the development profile at a time. Keep all browser
work in one agent at a time: either you or a single subagent, never two in
parallel. Subagents that only write code or run unit tests can run in parallel.

## Scope

The workflow applies to every task that changes code or uses the browser tools.
That includes tasks that change no code: recording the page structure,
reproducing a problem the owner reports, a leak check. For those, the build and
unit-test run of step 5 is skipped and the rest of the workflow applies. The
rules of `<live_checks>` apply whenever the browser tools are used, whatever the
task. For a question or a request to read files that needs neither, answer
directly.
