import { DEFAULT_SETTINGS, LookupResponse, UserSettings, VocabularyItem } from '../types/index';
import { ActiveReplacement, applyInlineOverlay } from './inline-replacement/index';
import { extractSelectionContext, SelectionContext } from './selection/index';

const HOST_ATTR = 'data-sabaq-root';

let settings: UserSettings = { ...DEFAULT_SETTINGS };
let hostEl: HTMLDivElement | null = null;
let shadow: ShadowRoot | null = null;
let floatingBtn: HTMLButtonElement | null = null;
let cardEl: HTMLDivElement | null = null;
let currentContext: SelectionContext | null = null;
let currentResult: LookupResponse | null = null;
let activeReplacement: ActiveReplacement | null = null;
let isExpanded = false;
let isSaved = false;

const ICON_URL = chrome.runtime.getURL('assets/icons/sabaq-48.png');
const URDU_FONT_URL = chrome.runtime.getURL('assets/fonts/NotoNastaliqUrdu-Regular.ttf');
const NASKH_FONT_URL = chrome.runtime.getURL('assets/fonts/NotoNaskhArabic-Regular.ttf');

function isExcludedHost(): boolean {
  const host = window.location.hostname.toLowerCase();
  return settings.excludedHosts.some((h) => host === h.toLowerCase() || host.endsWith('.' + h.toLowerCase()));
}

function getIconDiameter(): number {
  if (settings.iconSize === 'small') return 30;
  if (settings.iconSize === 'large') return 40;
  return 34;
}

function buildShadowStyles(): string {
  return `
    @font-face {
      font-family: "Noto Nastaliq Urdu";
      src: url("${URDU_FONT_URL}") format("truetype");
      font-weight: 400 700;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: "Noto Naskh Arabic";
      src: url("${NASKH_FONT_URL}") format("truetype");
      font-weight: 400 700;
      font-style: normal;
      font-display: swap;
    }
    :host { all: initial; font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    * { box-sizing: border-box; }

    .sabaq-float {
      position: fixed;
      z-index: 2147483646;
      border-radius: 999px;
      border: 1.5px solid #f8f5ec;
      background: #234736;
      padding: 0;
      margin: 0;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 6px 18px rgba(23, 56, 43, 0.28), 0 1px 4px rgba(0, 0, 0, 0.16);
      transition: transform 150ms ease, opacity 150ms ease;
      overflow: hidden;
    }
    .sabaq-float:hover { transform: scale(1.08); }
    .sabaq-float:focus-visible { outline: 2px solid #c6a15b; outline-offset: 2px; }
    .sabaq-float img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }

    .sabaq-card {
      position: fixed;
      z-index: 2147483647;
      width: 344px;
      max-width: calc(100vw - 24px);
      max-height: calc(100vh - 28px);
      overflow-y: auto;
      background: var(--bg, #fffdf7);
      color: var(--fg, #252820);
      border: 1px solid var(--bd, #e2dccf);
      border-radius: 14px;
      box-shadow: 0 16px 38px rgba(23, 56, 43, 0.2), 0 4px 12px rgba(0, 0, 0, 0.08);
      padding: 16px;
      font-size: 14px;
      line-height: 1.5;
      animation: sabaqIn 160ms ease;
    }
    .sabaq-card[data-theme="dark"] {
      --bg: #192a24;
      --fg: #f8f5ec;
      --muted: #c6cec7;
      --bd: #30483d;
      --alt: #21362e;
      --accent: #d1b37b;
      --brand: #f8f5ec;
      --green: #2f5e48;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.55);
    }
    @media (prefers-color-scheme: dark) {
      .sabaq-card[data-theme="system"] {
        --bg: #192a24;
        --fg: #f8f5ec;
        --muted: #c6cec7;
        --bd: #30483d;
        --alt: #21362e;
        --accent: #d1b37b;
        --brand: #f8f5ec;
        --green: #2f5e48;
        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.55);
      }
    }
    @keyframes sabaqIn {
      from { opacity: 0.92; transform: translateY(3px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .sabaq-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .sabaq-brand {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      color: var(--brand, #234736);
    }
    .sabaq-wordmark {
      font-family: "Noto Nastaliq Urdu", "Noto Naskh Arabic", serif;
      direction: rtl;
      unicode-bidi: isolate;
      letter-spacing: 0 !important;
      line-height: 2;
      font-size: 15px;
      font-weight: 600;
      display: inline-block;
      margin-top: -3px;
    }
    .sabaq-brand img {
      width: 16px;
      height: 16px;
      border-radius: 4px;
    }
    .sabaq-close {
      background: transparent;
      border: none;
      color: var(--muted, #5b6055);
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 6px;
    }
    .sabaq-close:hover { background: var(--alt, #f1ecdf); color: var(--fg, #252820); }

    .sabaq-word-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }
    .sabaq-word {
      font-family: "Lora", Georgia, "Cambria", serif;
      font-size: 20px;
      font-weight: 600;
      color: var(--fg, #252820);
      margin: 0;
      line-height: 1.25;
      word-break: break-word;
    }
    .sabaq-pos {
      display: inline-block;
      font-size: 11px;
      font-weight: 500;
      color: var(--muted, #5b6055);
      font-style: italic;
      margin-left: 6px;
    }
    .sabaq-head-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .sabaq-icon-btn {
      background: transparent;
      border: 1px solid var(--bd, #e2dccf);
      color: var(--fg, #252820);
      border-radius: 7px;
      padding: 4px 8px;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease;
    }
    .sabaq-icon-btn:hover { background: var(--alt, #f1ecdf); border-color: var(--accent, #c6a15b); }
    .sabaq-icon-btn.saved { background: var(--green, #234736); color: #f8f5ec; border-color: var(--green, #234736); }

    .sabaq-meaning {
      font-size: 14.5px;
      color: var(--fg, #252820);
      margin: 0 0 10px 0;
      line-height: 1.5;
    }
    .sabaq-simplified {
      background: var(--alt, #f1ecdf);
      border-left: 3px solid var(--accent, #c6a15b);
      padding: 8px 10px;
      border-radius: 0 8px 8px 0;
      margin: 0 0 10px 0;
      font-size: 13px;
      color: var(--fg, #252820);
    }
    .sabaq-simplified strong {
      display: block;
      font-size: 10.5px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted, #5b6055);
      margin-bottom: 2px;
    }
    .sabaq-confidence-note {
      font-size: 11.5px;
      color: var(--muted, #5b6055);
      margin: -4px 0 8px 0;
      font-style: italic;
    }
    .sabaq-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .sabaq-action-btn {
      background: transparent;
      border: 1px solid var(--bd, #e2dccf);
      color: var(--fg, #252820);
      font-size: 12px;
      font-weight: 500;
      padding: 5px 10px;
      border-radius: 7px;
      cursor: pointer;
    }
    .sabaq-action-btn:hover { background: var(--alt, #f1ecdf); border-color: var(--accent, #c6a15b); }
    .sabaq-action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .sabaq-action-btn.primary { background: var(--green, #234736); color: #f8f5ec; border-color: var(--green, #234736); }

    .sabaq-more {
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--bd, #e2dccf);
      font-size: 12.5px;
      color: var(--muted, #5b6055);
    }
    .sabaq-more h4 {
      margin: 8px 0 3px 0;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted, #5b6055);
    }
    .sabaq-more p { margin: 2px 0; color: var(--fg, #252820); }
    .sabaq-tag {
      display: inline-block;
      background: var(--alt, #f1ecdf);
      color: var(--fg, #252820);
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11.5px;
      margin: 2px 4px 2px 0;
    }
    .sabaq-loading {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--muted, #5b6055);
      padding: 6px 0;
    }
  `;
}

function ensureHost(): ShadowRoot {
  if (hostEl && shadow && document.documentElement.contains(hostEl)) {
    return shadow;
  }
  hostEl = document.createElement('div');
  hostEl.setAttribute(HOST_ATTR, 'true');
  shadow = hostEl.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = buildShadowStyles();
  shadow.appendChild(style);
  document.documentElement.appendChild(hostEl);
  return shadow;
}

function hideFloatingIcon(): void {
  if (floatingBtn) {
    floatingBtn.remove();
    floatingBtn = null;
  }
}

function hideCard(): void {
  if (cardEl) {
    cardEl.remove();
    cardEl = null;
  }
  isExpanded = false;
}

function positionElementNearRect(el: HTMLElement, rect: DOMRect, width: number, height: number, preferAbove = false): void {
  const margin = 10;
  let left = rect.right + 6;
  let top = preferAbove ? rect.top - height - 8 : rect.bottom + 8;

  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - width - margin);
  }
  if (left < margin) left = margin;

  if (top + height > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - height - 8);
  }
  if (top < margin) top = margin;

  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

function speakWord(text: string): void {
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const localVoices = voices.filter((v) => v.localService && v.lang.toLowerCase().startsWith('en'));
    const preferred =
      settings.preferredVoiceLang !== 'any'
        ? localVoices.find((v) => v.lang.toLowerCase() === settings.preferredVoiceLang.toLowerCase())
        : undefined;
    if (preferred) utter.voice = preferred;
    else if (localVoices.length > 0) utter.voice = localVoices[0];
    utter.lang = settings.preferredVoiceLang === 'any' ? 'en-US' : settings.preferredVoiceLang;
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  } catch {
    // Graceful no-op if speech synthesis unavailable
  }
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function renderCard(result: LookupResponse | null, loading = false, errorMsg?: string): void {
  const root = ensureHost();
  hideFloatingIcon();
  if (cardEl) cardEl.remove();

  const card = createEl('div', 'sabaq-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Sabaq contextual explanation');
  card.setAttribute('data-theme', settings.theme);

  // Header
  const header = createEl('div', 'sabaq-header');
  const brand = createEl('div', 'sabaq-brand');
  const logo = document.createElement('img');
  logo.src = ICON_URL;
  logo.alt = 'Sabaq';
  brand.appendChild(logo);
  const wm = createEl('span', 'sabaq-wordmark', 'سبق');
  wm.setAttribute('lang', 'ur');
  wm.setAttribute('dir', 'rtl');
  brand.appendChild(wm);
  header.appendChild(brand);

  const closeBtn = createEl('button', 'sabaq-close', '×');
  closeBtn.setAttribute('aria-label', 'Close explanation');
  closeBtn.addEventListener('click', () => hideCard());
  header.appendChild(closeBtn);
  card.appendChild(header);

  if (loading) {
    card.appendChild(createEl('div', 'sabaq-loading', 'Finding the right meaning…'));
  } else if (errorMsg || !result) {
    card.appendChild(createEl('p', 'sabaq-meaning', errorMsg ?? 'Could not analyze this selection right now.'));
  } else {
    // Title + POS + Listen/Save
    const wordRow = createEl('div', 'sabaq-word-row');
    const titleWrap = document.createElement('div');
    const h = createEl('h3', 'sabaq-word', result.resolvedExpression);
    if (!result.isUnknown) {
      h.appendChild(createEl('span', 'sabaq-pos', result.partOfSpeech));
    }
    titleWrap.appendChild(h);
    wordRow.appendChild(titleWrap);

    const headActions = createEl('div', 'sabaq-head-actions');
    const listenBtn = createEl('button', 'sabaq-icon-btn', 'Listen');
    listenBtn.title = 'Pronounce locally';
    listenBtn.addEventListener('click', () => speakWord(result.resolvedExpression));
    headActions.appendChild(listenBtn);

    const saveBtn = createEl('button', `sabaq-icon-btn${isSaved ? ' saved' : ''}`, isSaved ? 'Saved' : 'Save');
    saveBtn.title = 'Save to vocabulary library';
    saveBtn.addEventListener('click', async () => {
      if (isSaved) return;
      const item: VocabularyItem = {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        expression: result.resolvedExpression,
        lemma: result.lemma,
        synsetId: result.synsetId,
        partOfSpeech: result.partOfSpeech,
        contextualMeaning: result.contextualMeaning,
        originalSentence: currentContext?.sentence,
        simplifiedSentence: result.simplifiedSentence ?? undefined,
        savedAt: Date.now(),
        reviewCount: 0,
        easeFactor: 2.5,
        intervalDays: 1,
        nextReviewAt: Date.now() + 86400000,
        familiarity: 'new',
        isFavorite: false,
        isPhrase: result.isPhrase,
        isIdiom: result.isIdiom,
      };
      await chrome.runtime.sendMessage({ type: 'SABAQ_SAVE_WORD', payload: item });
      isSaved = true;
      saveBtn.textContent = 'Saved';
      saveBtn.classList.add('saved');
    });
    headActions.appendChild(saveBtn);
    wordRow.appendChild(headActions);
    card.appendChild(wordRow);

    // Primary explanation
    card.appendChild(createEl('p', 'sabaq-meaning', result.contextualMeaning));

    // Subtle status badges for hybrid dictionary state
    if (result.addedToOfflineDictionary) {
      card.appendChild(createEl('p', 'sabaq-confidence-note', 'Added to your offline dictionary.'));
    } else if (result.isUnknown && settings.enableOnlineFallback && !settings.strictOfflineMode) {
      const retryBtn = createEl('button', 'sabaq-action-btn', 'Try again');
      retryBtn.style.marginBottom = '8px';
      retryBtn.addEventListener('click', () => {
        if (currentContext) runLookup(currentContext, undefined, true);
      });
      card.appendChild(retryBtn);
    } else if (result.isUnknown && !settings.onlineConsentAnswered && !settings.strictOfflineMode) {
      const consent = createEl('div', 'sabaq-simplified');
      consent.appendChild(createEl('strong', undefined, 'Let your dictionary grow'));
      consent.appendChild(document.createTextNode('Look up missing words online and save them for offline reading. Only the word is shared.'));
      const btnRow = createEl('div', 'sabaq-actions');
      btnRow.style.marginTop = '8px';
      const allowBtn = createEl('button', 'sabaq-action-btn primary', 'Enable online fallback');
      allowBtn.addEventListener('click', async () => {
        settings = { ...settings, enableOnlineFallback: true, onlineConsentAnswered: true };
        await chrome.storage.local.set({ sabaq_settings: settings });
        if (currentContext) runLookup(currentContext, undefined, true);
      });
      const stayBtn = createEl('button', 'sabaq-action-btn', 'Stay offline');
      stayBtn.addEventListener('click', async () => {
        settings = { ...settings, enableOnlineFallback: false, onlineConsentAnswered: true };
        await chrome.storage.local.set({ sabaq_settings: settings });
        renderCard(currentResult, false);
      });
      btnRow.appendChild(allowBtn);
      btnRow.appendChild(stayBtn);
      consent.appendChild(btnRow);
      card.appendChild(consent);
    }

    if (result.spellingSuggestions && result.spellingSuggestions.length > 0) {
      card.appendChild(
        createEl('p', 'sabaq-confidence-note', `Did you mean: ${result.spellingSuggestions.join(', ')}?`)
      );
    }

    // Confidence note only when medium/low
    if (result.confidenceLabel === 'low' && !result.isUnknown) {
      card.appendChild(
        createEl('p', 'sabaq-confidence-note', 'This sentence has limited context — consider the other meanings below.')
      );
    } else if (result.confidenceLabel === 'medium' && !result.isUnknown) {
      card.appendChild(
        createEl('p', 'sabaq-confidence-note', 'Likely meaning in this context.')
      );
    }

    // Optional simplified sentence
    if (result.simplifiedSentence && result.contextualReplacement) {
      const simpBox = createEl('div', 'sabaq-simplified');
      simpBox.appendChild(createEl('strong', undefined, 'Simpler way to read it'));
      simpBox.appendChild(document.createTextNode(result.simplifiedSentence));
      card.appendChild(simpBox);
    }

    // Actions row
    const actions = createEl('div', 'sabaq-actions');

    if (activeReplacement) {
      const restoreBtn = createEl('button', 'sabaq-action-btn primary', 'Restore original');
      restoreBtn.addEventListener('click', () => {
        activeReplacement?.restore();
        activeReplacement = null;
        renderCard(currentResult);
      });
      actions.appendChild(restoreBtn);
    } else if (result.canReplaceInline && result.contextualReplacement && currentContext) {
      const readSimplyBtn = createEl('button', 'sabaq-action-btn primary', 'Read simply');
      readSimplyBtn.title = 'Temporarily show a simpler word in place';
      readSimplyBtn.addEventListener('click', () => {
        if (!currentContext || !result.contextualReplacement) return;
        const applied = applyInlineOverlay(currentContext.range, result.contextualReplacement, () => {
          activeReplacement = null;
        });
        if (applied) {
          activeReplacement = applied;
          renderCard(currentResult);
        }
      });
      actions.appendChild(readSimplyBtn);
    }

    const expandBtn = createEl('button', 'sabaq-action-btn', isExpanded ? 'Show less' : 'Explain more');
    expandBtn.addEventListener('click', () => {
      isExpanded = !isExpanded;
      renderCard(currentResult);
    });
    actions.appendChild(expandBtn);

    if (!result.isUnknown) {
      const simplerBtn = createEl('button', 'sabaq-action-btn', 'Make it simpler');
      simplerBtn.addEventListener('click', async () => {
        await chrome.runtime.sendMessage({
          type: 'SABAQ_MARK_SIMPLIFIED',
          payload: { lemma: result.lemma },
        });
        if (currentContext) {
          await runLookup(currentContext, 'simple');
        }
      });
      actions.appendChild(simplerBtn);
    }

    card.appendChild(actions);

    // Progressive disclosure expandable details
    if (isExpanded) {
      const more = createEl('div', 'sabaq-more');

      if (result.whyItFits) {
        more.appendChild(createEl('h4', undefined, 'Why this meaning fits'));
        more.appendChild(createEl('p', undefined, result.whyItFits));
      }

      if (result.synonyms.length > 0) {
        more.appendChild(createEl('h4', undefined, 'Simple synonyms'));
        const wrap = document.createElement('div');
        for (const syn of result.synonyms) {
          wrap.appendChild(createEl('span', 'sabaq-tag', syn));
        }
        more.appendChild(wrap);
      }

      if (result.examples.length > 0) {
        more.appendChild(createEl('h4', undefined, 'Example usage'));
        for (const ex of result.examples) {
          more.appendChild(createEl('p', undefined, `“${ex}”`));
        }
      }

      if (result.alternativeMeanings.length > 0) {
        more.appendChild(createEl('h4', undefined, 'Other possible meanings'));
        for (const alt of result.alternativeMeanings) {
          more.appendChild(createEl('p', undefined, `(${alt.partOfSpeech}) ${alt.meaning}`));
        }
      }

      if (result.relatedConcepts.length > 0) {
        more.appendChild(createEl('h4', undefined, 'Related concepts'));
        const wrap = document.createElement('div');
        for (const rel of result.relatedConcepts) {
          wrap.appendChild(createEl('span', 'sabaq-tag', rel));
        }
        more.appendChild(wrap);
      }

      const understandBtn = createEl('button', 'sabaq-action-btn', 'I understand this word');
      understandBtn.style.marginTop = '10px';
      understandBtn.addEventListener('click', async () => {
        await chrome.runtime.sendMessage({
          type: 'SABAQ_MARK_UNDERSTOOD',
          payload: { lemma: result.lemma, understood: true },
        });
        understandBtn.textContent = 'Marked as understood';
        understandBtn.disabled = true;
      });
      more.appendChild(understandBtn);

      card.appendChild(more);
    }
  }

  root.appendChild(card);
  cardEl = card;

  if (currentContext) {
    const rect = currentContext.rect;
    positionElementNearRect(card, rect, card.offsetWidth || 344, Math.min(card.offsetHeight || 220, window.innerHeight - 40));
  }
}

async function sendLookupMessage(ctx: SelectionContext, overrideLevel?: 'simple', forceOnlineRetry = false) {
  return chrome.runtime.sendMessage({
    type: 'SABAQ_LOOKUP',
    payload: {
      selectedText: ctx.selectedText,
      sentence: ctx.sentence,
      previousSentence: ctx.previousSentence,
      nextSentence: ctx.nextSentence,
      selectionStart: ctx.selectionStart,
      selectionEnd: ctx.selectionEnd,
      readerLevel: overrideLevel,
      forceOnlineRetry,
    },
  });
}

async function runLookup(ctx: SelectionContext, overrideLevel?: 'simple', forceOnlineRetry = false): Promise<void> {
  isSaved = false;
  renderCard(null, true);
  try {
    let resp;
    try {
      resp = await sendLookupMessage(ctx, overrideLevel, forceOnlineRetry);
    } catch {
      // Retry once if the MV3 service worker was waking up
      await new Promise((r) => setTimeout(r, 150));
      resp = await sendLookupMessage(ctx, overrideLevel, forceOnlineRetry);
    }
    if (resp?.ok && resp.result) {
      currentResult = resp.result as LookupResponse;
      renderCard(currentResult, false);
    } else {
      renderCard(null, false, resp?.error ?? 'Unable to look up this selection.');
    }
  } catch {
    renderCard(null, false, 'Sabaq background worker is restarting. Please click again.');
  }
}

function showFloatingIcon(ctx: SelectionContext): void {
  const root = ensureHost();
  hideFloatingIcon();

  const size = getIconDiameter();
  const btn = document.createElement('button');
  btn.className = 'sabaq-float';
  btn.type = 'button';
  btn.title = 'Explain with Sabaq (Alt+S)';
  btn.setAttribute('aria-label', 'Explain selected text with Sabaq');
  btn.style.width = `${size}px`;
  btn.style.height = `${size}px`;

  const img = document.createElement('img');
  img.src = ICON_URL;
  img.alt = 'Sabaq';
  btn.appendChild(img);

  btn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    runLookup(ctx);
  });

  root.appendChild(btn);
  floatingBtn = btn;
  positionElementNearRect(btn, ctx.rect, size, size, false);
}

function handleSelection(): void {
  if (!settings.enabled || isExcludedHost()) {
    hideFloatingIcon();
    return;
  }
  const ctx = extractSelectionContext();
  if (!ctx) {
    hideFloatingIcon();
    return;
  }
  currentContext = ctx;
  showFloatingIcon(ctx);
}

// Listen for selection completions
let selTimer: number | null = null;
document.addEventListener('mouseup', () => {
  if (selTimer) window.clearTimeout(selTimer);
  selTimer = window.setTimeout(handleSelection, 30);
});

document.addEventListener('dblclick', () => {
  if (selTimer) window.clearTimeout(selTimer);
  selTimer = window.setTimeout(handleSelection, 40);
});

document.addEventListener('keyup', (e) => {
  if (e.key === 'Escape') {
    hideCard();
    hideFloatingIcon();
    return;
  }
  if (e.shiftKey && (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End')) {
    if (selTimer) window.clearTimeout(selTimer);
    selTimer = window.setTimeout(handleSelection, 60);
  }
});

// Close on outside click
document.addEventListener('mousedown', (e) => {
  const path = e.composedPath();
  if (hostEl && path.includes(hostEl)) return;
  hideCard();
  if (floatingBtn) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) hideFloatingIcon();
  }
});

// Dismiss floating icon on scroll to avoid stale coordinates
window.addEventListener('scroll', () => {
  hideFloatingIcon();
}, { passive: true });

// Keyboard shortcut trigger from background service worker
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'SABAQ_SHORTCUT_LOOKUP') {
    const ctx = extractSelectionContext();
    if (ctx) {
      currentContext = ctx;
      runLookup(ctx);
    }
  }
});

// Load settings and react to updates
chrome.storage.local.get('sabaq_settings').then((res) => {
  if (res.sabaq_settings) {
    settings = { ...DEFAULT_SETTINGS, ...res.sabaq_settings };
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.sabaq_settings?.newValue) {
    settings = { ...DEFAULT_SETTINGS, ...changes.sabaq_settings.newValue };
    if (!settings.enabled || isExcludedHost()) {
      hideFloatingIcon();
      hideCard();
    }
  }
});
