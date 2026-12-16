import { ChatLanguages } from './chat-languages.ts';
import { ComposeView } from './compose-view.ts';
import { IncomingTranslator } from './incoming-translator.ts';
import { recordPageProblem } from './diagnostics.ts';
import { drawLanguageControl, removeLanguageControl } from './language-control.ts';
import { MessageView, showNotice, type Notice } from './message-view.ts';
import { Originals } from './originals.ts';
import { OutgoingInterceptor } from './outgoing-interceptor.ts';
import { WhatsAppPage } from './page-adapter.ts';
import { PageCheck } from './page-check.ts';
import type { Language } from './settings.ts';
import { TranslationCache } from './translation-cache.ts';
import { WorkerConnection } from './worker-connection.ts';

const SCAN_DELAY_MS = 50;

const page = new WhatsAppPage(document);
const chats = new ChatLanguages(chrome.storage.local, scanSoon);

const toStatus = { text: 'Durumu göster', run: () => connection.openStatus() };
const reload = { text: 'Sayfayı yenile', run: () => location.reload() };
/** At most one notice is shown: the first one here that applies. */
const notices = {
  connection: null as Notice | null,
  storage: null as Notice | null,
  page: null as Notice | null,
  limit: null as Notice | null,
};

function setNotice(kind: keyof typeof notices, notice: Notice | null): void {
  notices[kind] = notice;
  drawNotice();
}

function drawNotice(): void {
  const { connection: link, storage, page: changed, limit } = notices;
  const isTranslated = currentLanguage() !== null;
  // A chat that is not translated needs no word about translating.
  showNotice(page, storage ?? changed ?? (isTranslated ? (link ?? limit) : null));
}

const connection = new WorkerConnection(
  () => chrome.runtime.connect(),
  (state) =>
    setNotice('connection', {
      connected: null,
      unreachable: { text: 'Çeviri programına ulaşılamıyor. Yeniden bağlanılıyor…', action: toStatus },
      outdated: { text: 'Çeviri eklentisi güncellendi.', action: reload },
    }[state]),
  () => chrome.runtime?.id !== undefined,
);

const pageCheck = new PageCheck(
  // Without a chat title the language is unknown; then it matters if any chat is translated at all.
  () => (page.openChat() ? currentLanguage() !== null : chats.hasAny()) ? page.missingParts() : [],
  (missing) => {
    const text = `WhatsApp sayfası değişmiş olabilir: ${missing?.join(', ')} bulunamadı. Enter'a basarsanız mesaj çevrilmeden gider.`;
    setNotice('page', missing && { text, action: toStatus });
    recordPageProblem(chrome.storage.local, missing).catch(() => {});
  },
);

/** The language of the open chat; null when the chat is to be left alone. */
function currentLanguage(): Language | null {
  const chat = page.openChat();
  return chat && !page.isGroup() ? chats.languageOf(chat.id) : null;
}

const wording = ({ name, prompt }: Language) => ({ language: name, prompt, model: chats.settings.model });

const view = new MessageView(page);
const cache = new TranslationCache(chrome.storage.local, scanSoon);
const originals = new Originals(page, view, cache, () => currentLanguage() !== null);

const translator = new IncomingTranslator({
  page,
  view,
  cache,
  language: currentLanguage,
  contextSize: () => chats.settings.contextSize,
  onLimit: (detail) => {
    const text = `Claude kullanım sınırına ulaşıldı${detail ? ` (${detail})` : ''}. Çevirmeden göndermek için Ctrl+Enter'a basın.`;
    setNotice('limit', detail === null ? null : { text });
  },
  send: (items, language, context) =>
    connection.request({ type: 'translate', priority: 'incoming', direction: 'toOwner', ...wording(language), context, items }),
});

new OutgoingInterceptor(
  window,
  page,
  new ComposeView(page),
  () => (pageCheck.problem ? null : currentLanguage()),
  (text, language, signal) => {
    const context = page.contextBefore(null, chats.settings.contextSize);
    const items = [{ key: 'box', text }];
    return connection.request({ type: 'translate', priority: 'outgoing', direction: 'toPartner', ...wording(language), context, items }, signal);
  },
  (chatId, translation, original) => originals.sent(chatId, translation, original),
).attach();

function drawControl(): void {
  const chat = page.openChat();
  if (!chat || page.isGroup()) return removeLanguageControl(page);
  drawLanguageControl(page, chats.settings.languages, chats.languageOf(chat.id)?.id ?? null, (languageId) => {
    chats.assign(chat, languageId).catch(() => {
      setNotice('storage', { text: 'Dil seçimi kaydedilemedi.', action: reload });
      removeLanguageControl(page); // Drawn again with the choice that is in effect.
      drawControl();
    });
  });
}

let scanTimer: ReturnType<typeof setTimeout> | undefined;
function scanSoon(): void {
  scanTimer ??= setTimeout(() => {
    scanTimer = undefined;
    drawControl();
    translator.scan();
    originals.scan();
    connection.check();
    pageCheck.scan();
    drawNotice();
  }, SCAN_DELAY_MS);
}

chats.load().then(
  () => {
    new MutationObserver(scanSoon).observe(document.documentElement, { childList: true, subtree: true });
    connection.open();
    scanSoon();
    cache.trim().catch((error: unknown) => console.warn('Old translations could not be removed:', error));
  },
  () => setNotice('storage', { text: 'Çeviri ayarları okunamadı.', action: reload }),
);
