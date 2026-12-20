import { PosTag } from '../../types/index';
import { tokenize } from '../tokenizer/index';

const DETERMINERS = new Set([
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his',
  'her', 'its', 'our', 'their', 'some', 'any', 'no', 'every', 'each', 'many',
  'much', 'several', 'few', 'another', 'other', 'such', 'certain', 'one', 'two',
  'three', 'four', 'five', 'first', 'second', 'third', 'last', 'next', 'new',
  'old', 'great', 'severe', 'strong', 'heavy', 'light', 'big', 'small', 'large',
  'main', 'current', 'present', 'good', 'bad', 'free', 'long', 'short',
]);

const MODALS_AUX = new Set([
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
  'to', 'do', 'does', 'did', 'don\'t', 'doesn\'t', 'didn\'t', 'won\'t',
  'wouldn\'t', 'can\'t', 'couldn\'t', 'shouldn\'t',
]);

const SUBJECT_PRONOUNS = new Set(['i', 'you', 'he', 'she', 'it', 'we', 'they', 'who']);

const BE_VERBS = new Set(['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'seem', 'seems', 'seemed', 'become', 'becomes', 'became', 'feel', 'feels', 'felt', 'look', 'looks', 'looked', 'appear', 'appears', 'stay', 'remain']);

const PREPOSITIONS = new Set([
  'in', 'on', 'at', 'of', 'by', 'for', 'with', 'from', 'into', 'onto', 'over',
  'under', 'through', 'across', 'behind', 'beside', 'near', 'about', 'against',
  'between', 'among', 'during', 'without', 'within', 'upon', 'toward', 'towards',
]);

export interface PosEstimate {
  /** Best estimated POS tag or null if ambiguous */
  best: PosTag | null;
  /** Soft likelihood distribution over n/v/a/r (sums to ~1) */
  probs: Record<PosTag, number>;
}

/**
 * Lightweight contextual POS estimator using local surrounding tokens,
 * morphological suffixes, and candidate dictionary POS constraints.
 */
export function estimatePosInContext(
  sentence: string,
  targetStart: number,
  targetEnd: number,
  availablePos: PosTag[] = ['n', 'v', 'a', 'r']
): PosEstimate {
  const tokens = tokenize(sentence);
  let targetIdx = -1;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].start <= targetStart && tokens[i].end >= targetEnd) {
      targetIdx = i;
      break;
    }
    if (tokens[i].start >= targetStart && tokens[i].start < targetEnd) {
      targetIdx = i;
      break;
    }
  }

  const scores: Record<PosTag, number> = { n: 0.25, v: 0.25, a: 0.25, r: 0.25 };
  const targetWord = targetIdx >= 0 ? tokens[targetIdx].lower : sentence.slice(targetStart, targetEnd).toLowerCase();
  const prev1 = targetIdx > 0 ? tokens[targetIdx - 1].lower : '';
  const prev2 = targetIdx > 1 ? tokens[targetIdx - 2].lower : '';
  const next1 = targetIdx >= 0 && targetIdx + 1 < tokens.length ? tokens[targetIdx + 1].lower : '';

  // Restrict to available dictionary POS if provided
  const avail = new Set(availablePos);
  for (const p of ['n', 'v', 'a', 'r'] as PosTag[]) {
    if (!avail.has(p)) scores[p] = 0.01;
  }

  // Strong local syntactic cues
  if (MODALS_AUX.has(prev1)) {
    // "will bank", "to run", "cannot bear", "must charge"
    if (prev1 === 'to' && DETERMINERS.has(next1)) {
      scores.v += 1.6;
    } else if (prev1 === 'to' && !next1) {
      scores.v += 1.0;
    } else {
      scores.v += 1.5;
    }
    scores.n *= 0.4;
  }

  if (SUBJECT_PRONOUNS.has(prev1) && !PREPOSITIONS.has(targetWord)) {
    // "he runs", "she booked", "they charge"
    scores.v += 1.3;
    scores.n *= 0.5;
  }

  // "the [adj] [noun]" vs "the [noun] [verb/prep]"
  if (DETERMINERS.has(prev1)) {
    const nextIsNounLike =
      next1 !== '' &&
      !PREPOSITIONS.has(next1) &&
      !BE_VERBS.has(next1) &&
      !MODALS_AUX.has(next1) &&
      !['and', 'or', 'but', 'that', 'which', 'who', 'is', 'are', 'was', 'were', 'has', 'have', 'had'].includes(next1) &&
      !targetWord.endsWith('tion') &&
      !targetWord.endsWith('ment') &&
      !targetWord.endsWith('ness') &&
      !targetWord.endsWith('ity');

    if (nextIsNounLike && avail.has('a')) {
      // e.g. "a light jacket", "the current president"
      scores.a += 1.2;
      scores.n += 0.6;
    } else {
      // e.g. "the bank of", "the light.", "the current is"
      scores.n += 1.5;
    }
    scores.v *= 0.3;
  }

  // After "a/an/the [adv/adj] [word]"
  if (PREPOSITIONS.has(prev1)) {
    if (next1 && !PREPOSITIONS.has(next1) && avail.has('a')) {
      scores.a += 0.5;
      scores.n += 0.7;
    } else {
      scores.n += 1.1;
    }
    scores.v *= 0.4;
  }

  // After copula "is / was / seems [adj]"
  if (BE_VERBS.has(prev1) && !DETERMINERS.has(next1)) {
    if (avail.has('a')) scores.a += 1.1;
    if (avail.has('v') && (targetWord.endsWith('ing') || targetWord.endsWith('ed'))) scores.v += 0.8;
    if (avail.has('r') && targetWord.endsWith('ly')) scores.r += 1.5;
  }

  // Before "of / in / on / from / with" strongly favors noun (unless verb phrase like "runs through")
  if (['of', 'for', 'with', 'in', 'from'].includes(next1) && !MODALS_AUX.has(prev1) && !targetWord.endsWith('ed')) {
    if (avail.has('n')) scores.n += 0.9;
  }

  // Third-person singular verb (-s) followed by preposition/adverb/determiner/object
  if (
    targetWord.endsWith('s') &&
    !targetWord.endsWith('ss') &&
    !targetWord.endsWith('us') &&
    !targetWord.endsWith('is') &&
    !DETERMINERS.has(prev1) &&
    !PREPOSITIONS.has(prev1) &&
    ['a', 'an', 'the', 'through', 'into', 'across', 'over', 'out', 'off', 'away', 'fast', 'slowly', 'well', 'every', 'successfully'].includes(next1)
  ) {
    if (avail.has('v')) scores.v += 1.5;
  }

  // "very/quite/too/so [adj/adv]"
  if (['very', 'quite', 'too', 'really', 'extremely', 'so', 'fairly', 'rather'].includes(prev1)) {
    if (targetWord.endsWith('ly') && avail.has('r')) scores.r += 1.5;
    else if (avail.has('a')) scores.a += 1.4;
  }

  // Before adverbial "not [verb]"
  if (prev1 === 'not' && (prev2 === 'do' || prev2 === 'did' || prev2 === 'does' || prev2 === 'could' || prev2 === 'can' || prev2 === 'will' || prev2 === 'would')) {
    if (avail.has('v')) scores.v += 1.4;
  }

  // Morphological suffix cues
  if (targetWord.endsWith('ly') && targetWord.length > 4 && avail.has('r')) {
    scores.r += 1.8;
  } else if (/(tion|sion|ment|ness|ity|ship|ance|ence|ism|ist)$/.test(targetWord) && avail.has('n')) {
    scores.n += 1.6;
  } else if (/(ous|ive|ful|less|able|ible|al|ic|ish|ary|ory)$/.test(targetWord) && avail.has('a')) {
    scores.a += 1.3;
  } else if (/(ify|ize|ise|ate)$/.test(targetWord) && avail.has('v')) {
    scores.v += 1.1;
  } else if (targetWord.endsWith('ing') && avail.has('v') && BE_VERBS.has(prev1)) {
    scores.v += 1.2;
  } else if (targetWord.endsWith('ed') && avail.has('v') && !DETERMINERS.has(prev1)) {
    scores.v += 1.1;
  }

  // Normalize probabilities
  const total = scores.n + scores.v + scores.a + scores.r;
  const probs: Record<PosTag, number> = {
    n: total > 0 ? scores.n / total : 0.25,
    v: total > 0 ? scores.v / total : 0.25,
    a: total > 0 ? scores.a / total : 0.25,
    r: total > 0 ? scores.r / total : 0.25,
  };

  let best: PosTag | null = null;
  let bestScore = -1;
  for (const p of ['n', 'v', 'a', 'r'] as PosTag[]) {
    if (avail.has(p) && probs[p] > bestScore) {
      bestScore = probs[p];
      best = p;
    }
  }

  return { best, probs };
}

export function posTagToLabel(tag: PosTag): 'noun' | 'verb' | 'adjective' | 'adverb' {
  switch (tag) {
    case 'n': return 'noun';
    case 'v': return 'verb';
    case 'a': return 'adjective';
    case 'r': return 'adverb';
  }
}
