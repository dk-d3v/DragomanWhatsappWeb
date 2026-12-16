import { IncomingTranslator } from './incoming-translator.ts';
import { MessageView, showNotice } from './message-view.ts';
import { WhatsAppPage } from './page-adapter.ts';
import { WorkerConnection } from './worker-connection.ts';

// Phase 1 has one fixed language; phase 3 replaces this with the language of the chat.
const LANGUAGE = { language: 'English', prompt: '', model: 'haiku' };
const SCAN_DELAY_MS = 50;

const NOTICES = {
  connected: null,
  unreachable: 'Çeviri programına ulaşılamıyor. Yeniden bağlanılıyor…',
  outdated: 'Çeviri eklentisi güncellendi. Devam etmek için sayfayı yenileyin.',
};

const page = new WhatsAppPage(document);
let notice: string | null = null;

const connection = new WorkerConnection(
  () => chrome.runtime.connect(),
  (state) => {
    notice = NOTICES[state];
    showNotice(page, notice);
  },
);

const translator = new IncomingTranslator(page, new MessageView(page), (items) =>
  connection.request({ type: 'translate', priority: 'incoming', direction: 'toOwner', ...LANGUAGE, context: [], items }),
);

let scanTimer: ReturnType<typeof setTimeout> | undefined;
function scanSoon(): void {
  scanTimer ??= setTimeout(() => {
    scanTimer = undefined;
    translator.scan();
    showNotice(page, notice);
  }, SCAN_DELAY_MS);
}

new MutationObserver(scanSoon).observe(document.documentElement, { childList: true, subtree: true });
connection.open();
scanSoon();
