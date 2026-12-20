import { cleanSelectionText, extractContentWords, segmentSentences } from '../../engine/tokenizer/index';
import { PdfSelectionContext } from './documentReader';

export interface PdfTextItemLike {
  str: string;
  transform: number[]; // [scaleX, skewY, skewX, scaleY, x, y]
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

export interface PositionedLine {
  text: string;
  x0: number;
  x1: number;
  y: number;
  height: number;
  column: number;
}

/**
 * Reconstruct reading-order lines while separating multi-column layouts
 * (e.g. 2-column research papers) using horizontal geometry so left and
 * right columns are NEVER merged into one incorrect sentence.
 */
export function buildColumnAwareBlocks(
  items: PdfTextItemLike[],
  pageWidth = 612
): { blocks: string[]; fullText: string } {
  const valid = items
    .filter((it) => typeof it.str === 'string' && it.str.trim().length > 0 && Array.isArray(it.transform))
    .map((it) => {
      const x = it.transform[4] ?? 0;
      const y = it.transform[5] ?? 0;
      const h = Math.abs(it.height ?? it.transform[3] ?? 10) || 10;
      const w = Math.abs(it.width ?? it.str.length * h * 0.48);
      return { str: it.str, x, x1: x + w, y, h, hasEOL: Boolean(it.hasEOL) };
    });

  if (valid.length === 0) return { blocks: [], fullText: '' };

  // Detect probable two-column layout:
  // If substantial items start both in the left half AND right half past a clear gutter
  const midX = pageWidth * 0.5;
  const leftCount = valid.filter((v) => v.x1 < midX + 18 && v.x < midX - 40).length;
  const rightCount = valid.filter((v) => v.x > midX - 8).length;
  const isTwoColumn = valid.length >= 12 && leftCount >= 5 && rightCount >= 5 &&
    !valid.some((v) => v.x < midX - 60 && v.x1 > midX + 60 && v.str.length > 25);

  // Assign column index
  const withCol = valid.map((v) => ({
    ...v,
    col: isTwoColumn ? (v.x >= midX - 16 ? 1 : 0) : 0,
  }));

  // Group into lines within each column (top-to-bottom descending Y in PDF coordinates)
  const colLines: PositionedLine[][] = isTwoColumn ? [[], []] : [[]];
  for (const colIdx of isTwoColumn ? [0, 1] : [0]) {
    const subset = withCol.filter((v) => v.col === colIdx);
    subset.sort((a, b) => (Math.abs(b.y - a.y) > 3.5 ? b.y - a.y : a.x - b.x));

    const lines: PositionedLine[] = [];
    for (const item of subset) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - item.y) <= Math.max(4, item.h * 0.48)) {
        // Add space if horizontal gap warrants it
        const gap = item.x - last.x1;
        const sep = gap > item.h * 0.14 && !last.text.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '';
        last.text += sep + item.str;
        last.x1 = Math.max(last.x1, item.x1);
      } else {
        lines.push({
          text: item.str.trim(),
          x0: item.x,
          x1: item.x1,
          y: item.y,
          height: item.h,
          column: colIdx,
        });
      }
    }
    colLines[colIdx] = lines;
  }

  // Merge lines into paragraphs, handling line-break hyphenation ("schedul-" + "ing" -> "scheduling")
  const blocks: string[] = [];
  for (const lines of colLines) {
    let cur = '';
    let prevY: number | null = null;
    let prevH = 12;

    for (const line of lines) {
      const cleaned = line.text.replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;
      // Skip bare page numbers at very top/bottom
      if (/^\d{1,4}$/.test(cleaned) && (line.y < 55 || line.y > 750)) continue;

      const paraBreak = prevY !== null && Math.abs(prevY - line.y) > prevH * 1.85;
      if (!cur) {
        cur = cleaned;
      } else if (paraBreak) {
        blocks.push(cur);
        cur = cleaned;
      } else if (cur.endsWith('-') && /^[a-z]/.test(cleaned)) {
        // De-hyphenate wrapped English word
        cur = cur.slice(0, -1) + cleaned;
      } else {
        cur += ' ' + cleaned;
      }
      prevY = line.y;
      prevH = line.height;
    }
    if (cur) blocks.push(cur);
  }

  return { blocks, fullText: blocks.join('\n\n') };
}

/**
 * Extract the best-matching sentence context for a user's selected text
 * on a specific PDF page without mixing neighboring columns.
 */
export function extractPdfContextFromBlocks(
  rawSelected: string,
  blocks: string[],
  pageNumber: number,
  documentSubject?: string,
  occurrenceHint?: string
): PdfSelectionContext {
  const selectedText = cleanSelectionText(rawSelected);
  if (!selectedText) {
    return {
      selectedText: '',
      sentence: '',
      previousSentence: '',
      nextSentence: '',
      pageNumber,
      selectionStart: 0,
      selectionEnd: 0,
      documentSubject,
    };
  }

  const lowerSel = selectedText.toLowerCase();
  const hintWords = occurrenceHint ? new Set(extractContentWords(occurrenceHint)) : null;

  let bestSent = selectedText;
  let bestPrev = '';
  let bestNext = '';
  let bestScore = -1;

  for (const block of blocks) {
    const sents = segmentSentences(block);
    for (let i = 0; i < sents.length; i++) {
      const s = sents[i].text;
      if (!s.toLowerCase().includes(lowerSel)) continue;
      let score = 1;
      if (hintWords && hintWords.size > 0) {
        for (const w of extractContentWords(s)) {
          if (hintWords.has(w)) score += 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestSent = s;
        bestPrev = i > 0 ? sents[i - 1].text : '';
        bestNext = i + 1 < sents.length ? sents[i + 1].text : '';
      }
    }
  }

  const start = Math.max(0, bestSent.toLowerCase().indexOf(lowerSel));
  return {
    selectedText,
    sentence: bestSent,
    previousSentence: bestPrev,
    nextSentence: bestNext,
    pageNumber,
    selectionStart: start,
    selectionEnd: start + selectedText.length,
    documentSubject,
  };
}

/** Lightweight local document subject estimator from extracted page text & title. */
export function estimateDocumentSubject(title: string, sampleText: string): string | undefined {
  const combined = `${title} ${sampleText}`.toLowerCase();
  const freq = new Map<string, number>();
  for (const w of extractContentWords(combined)) {
    if (w.length < 4) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const top = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([w]) => w);
  return top.length > 0 ? top.join(' ') : undefined;
}
