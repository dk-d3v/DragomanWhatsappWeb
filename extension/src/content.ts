import { ChatLanguages } from './chat-languages.ts';
import { ComposeView } from './compose-view.ts';
import { IncomingTranslator } from './incoming-translator.ts';
import { drawLanguageControl, removeLanguageControl } from './language-control.ts';
import { MessageView, showNotice } from './message-view.ts';
import { OutgoingInterceptor } from './outgoing-interceptor.ts';
import { WhatsAppPage } from './page-adapter.ts';
import type { Language } from './settings.ts';
import { WorkerConnection } from './worker-connection.ts';

const SCAN_DELAY_MS = 50;

const NOTICES = {
  connected: null,
  unreachable: 'Çeviri programına ulaşılamıyor. Yeniden bağlanılıyor…',
  outdated: 'Çeviri eklentisi güncellendi. Devam etmek için sayfayı yenileyin.',
  unsaved: 'Dil seçimi kaydedilemedi. Sayfayı yenileyip tekrar deneyin.',
  unread: 'Çeviri ayarları okunamadı. Sayfayı yenileyin.',
};

const page = new WhatsAppPage(document);
const chats = new ChatLanguages(chrome.storage.local, scanSoon);
let notice: string | null = null;

function setNotice(kind: keyof typeof NOTICES): void {
  notice = NOTICES[kind];
  showNotice(page, notice);
}

const connection = new WorkerConnection(() => chrome.runtime.connect(), setNotice);

/** The language of the open chat; null when the chat is to be left alone. */
function currentLanguage(): Language | null {
  const chat = page.openChat();
  return chat && !page.isGroup() ? chats.languageOf(chat.id) : null;
}

const wording = ({ name, prompt }: Language) => ({ language: name, prompt, model: chats.settings.model, context: [] });

const translator = new IncomingTranslator(page, new MessageView(page), currentLanguage, (items, language) =>
  connection.request({ type: 'translate', priority: 'incoming', direction: 'toOwner', ...wording(language), items }),
);

new OutgoingInterceptor(window, page, new ComposeView(page), currentLanguage, (text, language, signal) =>
  connection.request(
    { type: 'translate', priority: 'outgoing', direction: 'toPartner', ...wording(language), items: [{ key: 'box', text }] },
    signal,
  ),
).attach();

function drawControl(): void {
  const chat = page.openChat();
  if (!chat || page.isGroup()) return removeLanguageControl(page);
  drawLanguageControl(page, chats.settings.languages, chats.languageOf(chat.id)?.id ?? null, (languageId) => {
    chats.assign(chat, languageId).catch(() => {
      setNotice('unsaved');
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
    showNotice(page, notice);
  }, SCAN_DELAY_MS);
}

chats.load().then(
  () => {
    new MutationObserver(scanSoon).observe(document.documentElement, { childList: true, subtree: true });
    connection.open();
    scanSoon();
  },
  () => setNotice('unread'),
);
