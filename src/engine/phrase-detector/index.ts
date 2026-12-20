import { CuratedPhrase } from '../../types/index';
import { getCandidateLemmas } from '../lemmatizer/index';
import { tokenize } from '../tokenizer/index';

export interface PhraseMatch {
  phrase: CuratedPhrase;
  matchedText: string;
  start: number;
  end: number;
  isLiteral: boolean;
  confidence: number;
}

/**
 * Detect whether the user's selected word/phrase belongs to a supported
 * continuous or separable phrasal verb or idiom in the sentence.
 * Evaluates figurative vs. literal cues to avoid blind idiom substitution.
 */
export function detectCuratedPhrase(
  sentence: string,
  selectionStart: number,
  selectionEnd: number,
  curated: CuratedPhrase[]
): PhraseMatch | null {
  const tokens = tokenize(sentence);
  if (tokens.length === 0 || curated.length === 0) return null;

  // Map each token to candidate lemmas for inflected matching (gave -> give, spilled -> spill)
  const tokenLemmas = tokens.map((t) => getCandidateLemmas(t.lower));
  const sentenceContent = new Set(
    tokenLemmas.flat()
  );

  // Find which token indices overlap with the user selection
  const selIndices: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].end > selectionStart && tokens[i].start < selectionEnd) {
      selIndices.push(i);
    }
  }
  if (selIndices.length === 0) return null;

  let bestMatch: PhraseMatch | null = null;
  let bestScore = -1;

  for (const phrase of curated) {
    const pWords = phrase.expression.toLowerCase().split(/\s+/);
    if (pWords.length < 2) continue;

    // 1. Try contiguous match (allowing inflection on verb head or any word)
    let matchedRange: [number, number] | null = null;
    for (let i = 0; i <= tokens.length - pWords.length; i++) {
      let ok = true;
      for (let j = 0; j < pWords.length; j++) {
        if (!tokenLemmas[i + j].includes(pWords[j])) {
          ok = false;
          break;
        }
      }
      if (ok) {
        const endIdx = i + pWords.length - 1;
        // Must overlap the user selection
        if (selIndices.some((idx) => idx >= i && idx <= endIdx)) {
          matchedRange = [i, endIdx];
          break;
        }
      }
    }

    // 2. Try separable phrasal verb match (e.g., "turned the offer down", "took her kindness for granted")
    if (!matchedRange && phrase.separable && pWords.length >= 2) {
      const head = pWords[0];
      const tail = pWords.slice(1);
      for (let i = 0; i < tokens.length; i++) {
        if (!tokenLemmas[i].includes(head)) continue;
        // Search tail within 1 to 5 tokens after head
        for (let k = i + 1; k <= Math.min(tokens.length - tail.length, i + 5); k++) {
          let ok = true;
          for (let j = 0; j < tail.length; j++) {
            if (!tokenLemmas[k + j].includes(tail[j])) {
              ok = false;
              break;
            }
          }
          if (ok) {
            const endIdx = k + tail.length - 1;
            const overlapsHead = selIndices.includes(i);
            const overlapsTail = selIndices.some((idx) => idx >= k && idx <= endIdx);
            if (overlapsHead || overlapsTail) {
              matchedRange = [i, endIdx];
              break;
            }
          }
        }
        if (matchedRange) break;
      }
    }

    if (!matchedRange) continue;

    // Score figurative vs. literal evidence
    let figHits = 0;
    let litHits = 0;
    for (const cue of phrase.figurativeCues) {
      if (sentenceContent.has(cue.toLowerCase())) figHits++;
    }
    for (const cue of phrase.literalCues) {
      if (sentenceContent.has(cue.toLowerCase())) litHits++;
    }

    // For idioms with strong literal cues (e.g. "kicked the bucket across the yard"),
    // prefer literal interpretation instead of blindly applying the idiom!
    const isLiteral = litHits > 0 && litHits >= figHits;
    const matchStart = tokens[matchedRange[0]].start;
    const matchEnd = tokens[matchedRange[1]].end;
    const matchedText = sentence.slice(matchStart, matchEnd);

    // Specificity bonus for longer expressions ("come to terms with" > "take")
    const score = pWords.length * 2 + (isLiteral ? 0.5 : 1.0) + figHits * 0.8 + litHits * 0.6;
    if (score > bestScore) {
      bestScore = score;
      bestMatch = {
        phrase,
        matchedText,
        start: matchStart,
        end: matchEnd,
        isLiteral,
        confidence: isLiteral ? 0.72 : Math.min(0.95, 0.75 + figHits * 0.06),
      };
    }
  }

  return bestMatch;
}
