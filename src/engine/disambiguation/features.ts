import { DictionarySense, PosTag } from '../../types/index';
import { getCandidateLemmas } from '../lemmatizer/index';
import { extractContentWords, tokenize } from '../tokenizer/index';

export const FEATURE_NAMES = [
  'pos_exact_match',
  'pos_prob',
  'gloss_overlap',
  'example_overlap',
  'synonym_overlap',
  'hypernym_overlap',
  'neighbor_overlap',
  'local_window_overlap',
  'idf_cosine',
  'sense_prior',
  'is_rank_0',
  'gloss_len_norm',
] as const;

export type FeatureVector = number[];

export interface FeatureContext {
  targetLemma: string;
  sentence: string;
  previousSentence?: string;
  nextSentence?: string;
  selectionStart: number;
  selectionEnd: number;
  posBest: PosTag | null;
  posProbs: Record<PosTag, number>;
  getZipf: (word: string) => number;
}

function expandLemmas(words: string[], excludeLemma: string): Set<string> {
  const out = new Set<string>();
  for (const w of words) {
    const low = w.toLowerCase();
    if (low === excludeLemma || low.length < 2) continue;
    out.add(low);
    const cands = getCandidateLemmas(low);
    for (const c of cands) {
      if (c !== excludeLemma && c.length >= 2) out.add(c);
    }
  }
  return out;
}

function idfWeight(word: string, getZipf: (w: string) => number): number {
  const z = getZipf(word);
  // Rare words have lower Zipf (2.0-3.5) -> higher IDF weight; common words (5.5-7.0) -> lower weight
  return Math.max(0.25, Math.min(3.0, (7.5 - z) * 0.55));
}

function weightedOverlap(
  contextSet: Set<string>,
  targetSet: Set<string>,
  getZipf: (w: string) => number
): number {
  if (contextSet.size === 0 || targetSet.size === 0) return 0;
  let score = 0;
  for (const w of targetSet) {
    if (contextSet.has(w)) {
      score += idfWeight(w, getZipf);
    }
  }
  return Math.min(1.0, score / 4.0);
}

function idfCosine(
  a: Set<string>,
  b: Set<string>,
  getZipf: (w: string) => number
): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const w of a) {
    const iw = idfWeight(w, getZipf);
    normA += iw * iw;
    if (b.has(w)) dot += iw * iw;
  }
  for (const w of b) {
    const iw = idfWeight(w, getZipf);
    normB += iw * iw;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Extract normalized lexical, grammatical, structural, and IDF-weighted
 * similarity features for a candidate WordNet sense in context.
 * This exact feature definition is mirrored in ml/training/train_ranker.py.
 */
export function extractSenseFeatures(
  sense: DictionarySense,
  ctx: FeatureContext
): FeatureVector {
  const lemma = ctx.targetLemma.toLowerCase();

  // Context content words (sentence excluding the selected word itself)
  const sentWords = extractContentWords(ctx.sentence);
  const ctxSet = expandLemmas(sentWords, lemma);

  // Local ±3 token window around selection
  const tokens = tokenize(ctx.sentence);
  let targetIdx = -1;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].end > ctx.selectionStart && tokens[i].start < ctx.selectionEnd) {
      targetIdx = i;
      break;
    }
  }
  const localRaw: string[] = [];
  if (targetIdx >= 0) {
    const lo = Math.max(0, targetIdx - 3);
    const hi = Math.min(tokens.length - 1, targetIdx + 3);
    for (let i = lo; i <= hi; i++) {
      if (i === targetIdx) continue;
      localRaw.push(tokens[i].lower);
    }
  }
  const localSet = expandLemmas(localRaw, lemma);

  // Neighboring sentence context
  const neighborText = `${ctx.previousSentence ?? ''} ${ctx.nextSentence ?? ''}`.trim();
  const neighborSet = neighborText
    ? expandLemmas(extractContentWords(neighborText), lemma)
    : new Set<string>();

  // Sense text representations
  const glossWords = extractContentWords(sense.d);
  const glossSet = expandLemmas(glossWords, lemma);

  const exampleText = (sense.e ?? []).join(' ');
  const exampleSet = exampleText
    ? expandLemmas(extractContentWords(exampleText), lemma)
    : new Set<string>();

  const synWords = (sense.s ?? []).flatMap((s) => s.replace(/_/g, ' ').split(/\s+/));
  const synSet = expandLemmas(synWords, lemma);

  const hyperWords = (sense.h ?? []).flatMap((h) => h.replace(/_/g, ' ').split(/\s+/));
  const hyperSet = expandLemmas(hyperWords, lemma);

  const allSenseSet = new Set<string>([
    ...glossSet,
    ...exampleSet,
    ...synSet,
    ...hyperSet,
  ]);

  // 12 features matching FEATURE_NAMES order
  const posExactMatch = ctx.posBest && sense.p === ctx.posBest ? 1.0 : 0.0;
  const posProb = ctx.posProbs[sense.p] ?? 0.25;
  const glossOverlap = weightedOverlap(ctxSet, glossSet, ctx.getZipf);
  const exampleOverlap = weightedOverlap(ctxSet, exampleSet, ctx.getZipf);
  const synOverlap = weightedOverlap(ctxSet, synSet, ctx.getZipf);
  const hyperOverlap = weightedOverlap(ctxSet, hyperSet, ctx.getZipf);
  const neighborOverlap = weightedOverlap(neighborSet, allSenseSet, ctx.getZipf);
  const localOverlap = weightedOverlap(localSet, allSenseSet, ctx.getZipf);
  const cosine = idfCosine(ctxSet, allSenseSet, ctx.getZipf);
  const sensePrior = 1.0 / (1.0 + sense.r * 0.65);
  const isRank0 = sense.r === 0 ? 1.0 : 0.0;
  const glossLenNorm = Math.min(1.0, glossWords.length / 20.0);

  return [
    posExactMatch,
    posProb,
    glossOverlap,
    exampleOverlap,
    synOverlap,
    hyperOverlap,
    neighborOverlap,
    localOverlap,
    cosine,
    sensePrior,
    isRank0,
    glossLenNorm,
  ];
}
