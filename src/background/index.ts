import { IndexedDbExpandedDictionary } from '../engine/dictionary/expandedDictionary';
import { LookupCoordinator } from '../engine/dictionary/lookupCoordinator';
import { SabaqEngine } from '../engine/index';
import {
  getUnfamiliarLemmaList,
  markSimplifiedRequested,
  markUnderstood,
  updateFamiliarityOnLookup,
} from '../engine/personalization/index';
import {
  addHistoryEntry,
  getAllFamiliarity,
  getFamiliarity,
  getSettings,
  putFamiliarity,
  saveVocabularyItem,
} from '../storage/index';
import { LookupRequest, VocabularyItem } from '../types/index';

const MAX_TEXT_LENGTH = 400;
const MAX_SENTENCE_LENGTH = 1500;

const engine = new SabaqEngine(async (relativePath: string) => {
  const url = chrome.runtime.getURL(relativePath);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to load local resource: ${relativePath} (${resp.status})`);
  }
  return resp.text();
});

const expandedDictionary = new IndexedDbExpandedDictionary();
const coordinator = new LookupCoordinator(engine, expandedDictionary);

// Warm metadata/frequency/phrases lazily when requested or installed
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    const settings = await getSettings();
    if (!settings.onboardingCompleted) {
      await chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
    }
  }
  try {
    await engine.init();
  } catch (err) {
    console.warn('Sabaq initialization deferred:', err);
  }
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'open-in-sabaq-reader',
        title: 'Open in سبق Reader',
        contexts: ['link', 'page'],
        targetUrlPatterns: ['*://*/*.pdf', '*://*/*.pdf?*', '*://*/*.PDF', '*://*/*.PDF?*'],
      });
    });
  } catch {
    // Ignore if contextMenus unavailable
  }
});

chrome.contextMenus?.onClicked?.addListener((info) => {
  if (info.menuItemId !== 'open-in-sabaq-reader') return;
  const targetUrl = info.linkUrl || info.pageUrl;
  if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
    chrome.tabs.create({
      url: `${chrome.runtime.getURL('reader.html')}?url=${encodeURIComponent(targetUrl)}`,
    });
  } else {
    chrome.tabs.create({ url: chrome.runtime.getURL('reader.html') });
  }
});

// Keyboard shortcut support (Alt+S)
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'sabaq-lookup') return;
  const settings = await getSettings();
  if (!settings.enabled || !settings.enableKeyboardShortcut) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'SABAQ_SHORTCUT_LOOKUP' }).catch(() => {});
  }
});

function validateLookupPayload(payload: unknown): LookupRequest | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.selectedText !== 'string' || typeof p.sentence !== 'string') return null;
  const selectedText = p.selectedText.trim().slice(0, MAX_TEXT_LENGTH);
  const sentence = p.sentence.trim().slice(0, MAX_SENTENCE_LENGTH);
  if (!selectedText) return null;
  return {
    selectedText,
    sentence: sentence || selectedText,
    previousSentence: typeof p.previousSentence === 'string' ? p.previousSentence.slice(0, MAX_SENTENCE_LENGTH) : undefined,
    nextSentence: typeof p.nextSentence === 'string' ? p.nextSentence.slice(0, MAX_SENTENCE_LENGTH) : undefined,
    selectionStart: typeof p.selectionStart === 'number' && Number.isFinite(p.selectionStart) ? Math.max(0, Math.floor(p.selectionStart)) : 0,
    selectionEnd: typeof p.selectionEnd === 'number' && Number.isFinite(p.selectionEnd) ? Math.max(0, Math.floor(p.selectionEnd)) : selectedText.length,
    readerLevel: typeof p.readerLevel === 'string' ? (p.readerLevel as LookupRequest['readerLevel']) : undefined,
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Accept messages only from our own extension or content scripts
  if (sender.id !== chrome.runtime.id) {
    return false;
  }

  (async () => {
    try {
      switch (message?.type) {
        case 'SABAQ_STATUS': {
          await engine.init();
          const meta = await engine.dictionary.getMeta();
          const model = await engine.dictionary.getRankerModel();
          sendResponse({
            ok: true,
            ready: engine.isReady(),
            dictionaryVersion: meta.dictionaryVersion,
            uniqueLemmas: meta.uniqueLemmas,
            totalSenses: meta.totalSenses,
            modelVersion: model?.version ?? 'heuristic-baseline-v1',
          });
          break;
        }

        case 'SABAQ_LOOKUP': {
          const req = validateLookupPayload(message.payload);
          if (!req) {
            sendResponse({ ok: false, error: 'Invalid lookup request.' });
            return;
          }
          const settings = await getSettings();
          if (!req.readerLevel) {
            req.readerLevel = settings.readerLevel;
          }

          if (settings.enablePersonalization) {
            const fam = await getAllFamiliarity();
            req.unfamiliarLemmas = getUnfamiliarLemmaList(fam);
          }

          const result = await coordinator.lookup(req, {
            enableOnlineFallback: settings.enableOnlineFallback,
            autoExpandDictionary: settings.autoExpandDictionary,
            strictOfflineMode: settings.strictOfflineMode,
            expandedStorageLimitMB: settings.expandedStorageLimitMB,
            forceOnlineRetry: Boolean(message.payload?.forceOnlineRetry),
          });

          // Update local familiarity & history if user enabled them
          if (settings.enablePersonalization && !result.isUnknown) {
            const existing = await getFamiliarity(result.lemma);
            const updated = updateFamiliarityOnLookup(existing, result.lemma, result.synsetId ?? undefined);
            await putFamiliarity(updated);
          }
          if (settings.enableLookupHistory && !result.isUnknown) {
            await addHistoryEntry({
              id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              expression: result.resolvedExpression,
              lemma: result.lemma,
              contextualMeaning: result.contextualMeaning,
              originalSentence: settings.enableOriginalSentenceStorage ? req.sentence : undefined,
              lookedUpAt: Date.now(),
              partOfSpeech: result.partOfSpeech,
            });
          }

          sendResponse({ ok: true, result });
          break;
        }

        case 'SABAQ_SAVE_WORD': {
          const item = message.payload as VocabularyItem;
          if (!item || typeof item.expression !== 'string' || typeof item.contextualMeaning !== 'string') {
            sendResponse({ ok: false, error: 'Invalid vocabulary item.' });
            return;
          }
          const settings = await getSettings();
          const cleanItem: VocabularyItem = {
            ...item,
            originalSentence: settings.enableOriginalSentenceStorage ? item.originalSentence : undefined,
            savedAt: Date.now(),
          };
          await saveVocabularyItem(cleanItem);
          sendResponse({ ok: true });
          break;
        }

        case 'SABAQ_MARK_SIMPLIFIED': {
          const lemma = typeof message.payload?.lemma === 'string' ? message.payload.lemma.toLowerCase() : '';
          if (!lemma) {
            sendResponse({ ok: false });
            return;
          }
          const settings = await getSettings();
          if (settings.enablePersonalization) {
            const existing = await getFamiliarity(lemma);
            await putFamiliarity(markSimplifiedRequested(existing, lemma));
          }
          engine.clearCache();
          sendResponse({ ok: true });
          break;
        }

        case 'SABAQ_MARK_UNDERSTOOD': {
          const lemma = typeof message.payload?.lemma === 'string' ? message.payload.lemma.toLowerCase() : '';
          const understood = Boolean(message.payload?.understood);
          if (!lemma) {
            sendResponse({ ok: false });
            return;
          }
          const existing = await getFamiliarity(lemma);
          await putFamiliarity(markUnderstood(existing, lemma, understood));
          engine.clearCache();
          sendResponse({ ok: true });
          break;
        }

        case 'SABAQ_CLEAR_CACHE': {
          engine.clearCache();
          sendResponse({ ok: true });
          break;
        }

        case 'SABAQ_EXPANDED_STATS': {
          const stats = await expandedDictionary.getStats();
          sendResponse({ ok: true, stats });
          break;
        }

        case 'SABAQ_EXPANDED_LIST': {
          const entries = await expandedDictionary.getAll();
          sendResponse({ ok: true, entries });
          break;
        }

        case 'SABAQ_EXPANDED_DELETE': {
          const lemma = typeof message.payload?.lemma === 'string' ? message.payload.lemma : '';
          if (lemma) await expandedDictionary.remove(lemma);
          engine.clearCache();
          sendResponse({ ok: true });
          break;
        }

        case 'SABAQ_EXPANDED_CLEAR': {
          await expandedDictionary.clear();
          engine.clearCache();
          sendResponse({ ok: true });
          break;
        }

        case 'SABAQ_EXPANDED_EXPORT': {
          const data = await expandedDictionary.exportJson();
          sendResponse({ ok: true, data });
          break;
        }

        case 'SABAQ_EXPANDED_IMPORT': {
          const raw = typeof message.payload?.raw === 'string' ? message.payload.raw : '';
          const res = await expandedDictionary.importJson(raw);
          engine.clearCache();
          sendResponse({ ok: true, ...res });
          break;
        }

        case 'SABAQ_OPEN_PAGE': {
          const page = typeof message.payload?.page === 'string' ? message.payload.page : 'dashboard.html';
          const allowed = new Set(['dashboard.html', 'settings.html', 'onboarding.html', 'reader.html']);
          const target = allowed.has(page) ? page : 'dashboard.html';
          await chrome.tabs.create({ url: chrome.runtime.getURL(target) });
          sendResponse({ ok: true });
          break;
        }

        default:
          sendResponse({ ok: false, error: 'Unknown message type.' });
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : 'Unexpected local error.',
      });
    }
  })();

  return true; // keep async response channel open
});
