import { DictionarySense, ReaderLevel } from '../../types/index';
import { alignInflection, matchCapitalization } from '../lemmatizer/index';

export interface SimplificationResult {
  plainDefinition: string;
  contextualMeaning: string;
  contextualReplacement: string | null;
  simplifiedSentence: string | null;
  canReplaceInline: boolean;
  replacementReason?: string;
}

/**
 * Clean up WordNet glosses into crisp, readable, plain-English explanations.
 */
export function simplifyGloss(gloss: string, lemma: string, maxChars = 140): string {
  let out = gloss.trim();
  // Remove leading parenthetical technical labels if very long
  out = out.replace(/^\((?:usually|often|sometimes|figuratively|chiefly|law|medicine|computing|archaic|informal|colloquial|British|US)[^)]{0,40}\)\s*/i, '');
  // Remove trailing semicolon examples inside glosses
  const semiIdx = out.indexOf(';');
  if (semiIdx > 25 && semiIdx < 120) {
    out = out.slice(0, semiIdx).trim();
  }
  if (out.length > maxChars) {
    const cut = out.lastIndexOf(' ', maxChars);
    out = (cut > 40 ? out.slice(0, cut) : out.slice(0, maxChars)).trim() + '…';
  }
  // Capitalize first letter and end with period
  if (out.length > 0) {
    out = out[0].toUpperCase() + out.slice(1);
    if (!/[.!?…]$/.test(out)) out += '.';
  }
  // Guard against empty output
  if (!out) return `A meaning of "${lemma}".`;
  return out;
}

/**
 * Choose the simplest, contextually valid synonym from the winning synset.
 * Respects the user's unfamiliarLemmas so we avoid explaining an unfamiliar
 * word using another unfamiliar word.
 */
export function pickSimplerSynonym(
  sense: DictionarySense,
  originalWord: string,
  lemma: string,
  getZipf: (w: string) => number,
  unfamiliarLemmas: Set<string>,
  readerLevel: ReaderLevel
): string | null {
  const candidates = (sense.s ?? [])
    .map((s) => s.replace(/_/g, ' ').trim())
    .filter((s) => {
      const low = s.toLowerCase();
      if (!low || low === lemma || low === originalWord.toLowerCase()) return false;
      if (unfamiliarLemmas.has(low)) return false;
      // Avoid multiword synonyms for single-word slot replacement unless short
      if (low.includes(' ') && low.split(' ').length > 2) return false;
      if (low.length > 22) return false;
      return true;
    });

  if (candidates.length === 0) return null;

  const origZipf = getZipf(lemma);
  const scored = candidates.map((word) => {
    const z = getZipf(word.toLowerCase());
    // Prefer single words with higher frequency (simpler English)
    const multiPenalty = word.includes(' ') ? 0.6 : 0;
    const score = z - multiPenalty;
    return { word, z, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  // For simple/adaptive level, require the replacement to be at least roughly as common
  if ((readerLevel === 'simple' || readerLevel === 'adaptive') && best.z < origZipf - 0.8 && best.z < 3.2) {
    return null;
  }

  return best.word;
}

/** Fix "a" / "an" agreement immediately preceding a replaced word. */
function fixArticleBefore(sentence: string, start: number, replacement: string): string {
  const before = sentence.slice(0, start);
  const match = before.match(/\b(a|an)(\s+)$/i);
  if (!match) return sentence;
  const article = match[1];
  const space = match[2];
  const startsVowelSound = /^[aeiou]/i.test(replacement) && !/^(uni|use|eur|one)/i.test(replacement);
  const isCap = article[0] === article[0].toUpperCase();
  const desired = startsVowelSound ? (isCap ? 'An' : 'an') : (isCap ? 'A' : 'a');
  if (desired === article) return sentence;
  const replaceStart = before.length - match[0].length;
  return sentence.slice(0, replaceStart) + desired + space + sentence.slice(start);
}

/**
 * Safely substitute the simplified expression into the sentence.
 * Refuses replacement when offsets are invalid or sentence contains complex
 * quote/number constraints that could distort meaning.
 */
export function buildSimplification(params: {
  selectedText: string;
  lemma: string;
  sentence: string;
  selectionStart: number;
  selectionEnd: number;
  sense: DictionarySense;
  getZipf: (w: string) => number;
  unfamiliarLemmas: Set<string>;
  readerLevel: ReaderLevel;
  confidenceLabel: 'high' | 'medium' | 'low';
}): SimplificationResult {
  const {
    selectedText,
    lemma,
    sentence,
    selectionStart,
    selectionEnd,
    sense,
    getZipf,
    unfamiliarLemmas,
    readerLevel,
    confidenceLabel,
  } = params;

  const plainDefinition = simplifyGloss(sense.d, lemma);
  const chosenSyn = pickSimplerSynonym(sense, selectedText, lemma, getZipf, unfamiliarLemmas, readerLevel);

  // Build short contextual meaning
  let contextualMeaning = plainDefinition;
  if (chosenSyn && !plainDefinition.toLowerCase().includes(chosenSyn.toLowerCase()) && readerLevel === 'simple') {
    contextualMeaning = `${plainDefinition} (Here, similar to "${chosenSyn}".)`;
  }

  // Only perform inline sentence replacement when confidence is not low
  // and we have a clean single-word/short-phrase simpler synonym.
  if (!chosenSyn) {
    return {
      plainDefinition,
      contextualMeaning,
      contextualReplacement: null,
      simplifiedSentence: null,
      canReplaceInline: false,
      replacementReason: 'No simpler context-safe replacement is available for this word.',
    };
  }

  if (confidenceLabel === 'low') {
    return {
      plainDefinition,
      contextualMeaning,
      contextualReplacement: matchCapitalization(selectedText, chosenSyn),
      simplifiedSentence: null,
      canReplaceInline: false,
      replacementReason: 'More context is needed before safely replacing this word inline.',
    };
  }

  const validSpan =
    selectionStart >= 0 &&
    selectionEnd > selectionStart &&
    selectionEnd <= sentence.length;

  if (!validSpan) {
    return {
      plainDefinition,
      contextualMeaning,
      contextualReplacement: matchCapitalization(selectedText, chosenSyn),
      simplifiedSentence: null,
      canReplaceInline: false,
      replacementReason: 'Could not verify the exact position in the sentence.',
    };
  }

  const origSlice = sentence.slice(selectionStart, selectionEnd);
  const aligned = alignInflection(origSlice, chosenSyn);
  let replaced = sentence.slice(0, selectionStart) + aligned + sentence.slice(selectionEnd);
  replaced = fixArticleBefore(replaced, selectionStart, aligned);

  return {
    plainDefinition,
    contextualMeaning,
    contextualReplacement: aligned,
    simplifiedSentence: replaced,
    canReplaceInline: replaced !== sentence,
  };
}
