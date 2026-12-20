import { cleanSelectionText, segmentSentences } from '../../engine/tokenizer/index';

export interface SelectionContext {
  selectedText: string;
  sentence: string;
  previousSentence: string;
  nextSentence: string;
  selectionStart: number;
  selectionEnd: number;
  rect: DOMRect;
  range: Range;
}

const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);

export function isSensitiveOrEditable(node: Node | null): boolean {
  let el: Element | null = node instanceof Element ? node : node?.parentElement ?? null;
  while (el) {
    if (IGNORED_TAGS.has(el.tagName)) return true;
    if (el instanceof HTMLElement) {
      if (el.isContentEditable) return true;
      if (el.tagName === 'INPUT') {
        const type = (el as HTMLInputElement).type.toLowerCase();
        if (['password', 'email', 'tel', 'number', 'hidden', 'search'].includes(type)) return true;
      }
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return true;
    }
    el = el.parentElement;
  }
  return false;
}

function getBlockContainer(node: Node): HTMLElement {
  const blockTags = new Set([
    'P', 'DIV', 'LI', 'BLOCKQUOTE', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'ARTICLE', 'SECTION', 'MAIN', 'FIGCAPTION', 'DD', 'DT',
  ]);
  let el: HTMLElement | null = node instanceof HTMLElement ? node : node.parentElement;
  while (el && el !== document.body) {
    if (blockTags.has(el.tagName)) {
      const textLen = (el.textContent ?? '').trim().length;
      if (textLen >= 10) return el;
    }
    el = el.parentElement;
  }
  return document.body;
}

/** Compute exact character offset of a Range inside a container element's textContent. */
function computeOffsetInContainer(container: Node, targetNode: Node, targetOffset: number): number {
  try {
    const pre = document.createRange();
    pre.selectNodeContents(container);
    pre.setEnd(targetNode, targetOffset);
    return pre.toString().length;
  } catch {
    return -1;
  }
}

export function extractSelectionContext(): SelectionContext | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  if (isSensitiveOrEditable(range.startContainer) || isSensitiveOrEditable(range.endContainer)) {
    return null;
  }

  const rawSelected = sel.toString();
  const selectedText = cleanSelectionText(rawSelected);
  if (!selectedText || selectedText.length > 350) return null;

  // Ignore selections inside our own Shadow DOM host
  const startEl = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  if (startEl?.closest('[data-sabaq-root="true"]')) return null;

  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

  const container = getBlockContainer(range.commonAncestorContainer);
  const fullText = container.textContent ?? '';
  if (!fullText.trim()) return null;

  const startInContainer = computeOffsetInContainer(container, range.startContainer, range.startOffset);
  const endInContainer = computeOffsetInContainer(container, range.endContainer, range.endOffset);

  const sentences = segmentSentences(fullText);
  if (sentences.length === 0) {
    return {
      selectedText,
      sentence: selectedText,
      previousSentence: '',
      nextSentence: '',
      selectionStart: 0,
      selectionEnd: selectedText.length,
      rect,
      range: range.cloneRange(),
    };
  }

  // Locate the sentence containing the exact selected occurrence
  let sentIdx = 0;
  if (startInContainer >= 0) {
    for (let i = 0; i < sentences.length; i++) {
      if (startInContainer >= sentences[i].start && startInContainer <= sentences[i].end) {
        sentIdx = i;
        break;
      }
    }
  }

  const current = sentences[sentIdx];
  const prev = sentIdx > 0 ? sentences[sentIdx - 1].text : '';
  const next = sentIdx + 1 < sentences.length ? sentences[sentIdx + 1].text : '';

  let relStart = startInContainer >= 0 ? Math.max(0, startInContainer - current.start) : -1;
  let relEnd = endInContainer >= 0 ? Math.min(current.text.length, endInContainer - current.start) : -1;

  if (relStart < 0 || relEnd <= relStart) {
    const idx = current.text.toLowerCase().indexOf(selectedText.toLowerCase());
    if (idx >= 0) {
      relStart = idx;
      relEnd = idx + selectedText.length;
    } else {
      relStart = 0;
      relEnd = current.text.length;
    }
  } else {
    // Trim leading/trailing punctuation offsets to match cleaned selection
    const slice = current.text.slice(relStart, relEnd);
    const trimIdx = slice.toLowerCase().indexOf(selectedText.toLowerCase());
    if (trimIdx >= 0) {
      relStart += trimIdx;
      relEnd = relStart + selectedText.length;
    }
  }

  return {
    selectedText,
    sentence: current.text,
    previousSentence: prev,
    nextSentence: next,
    selectionStart: relStart,
    selectionEnd: relEnd,
    rect,
    range: range.cloneRange(),
  };
}
