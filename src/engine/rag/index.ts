import { DictionarySense } from '../../types/index';
import { getCandidateLemmas } from '../lemmatizer/index';
import { extractContentWords } from '../tokenizer/index';

export interface RagRetrievedPassage {
  lemma: string;
  terms: Set<string>;
  weights: Map<string, number>;
}

export interface RagContextExpansion {
  /** Original context words + RAG-retrieved bridge terms with IDF/BM25 weights */
  expandedWeights: Map<string, number>;
  /** Human-readable bridge evidence keywords (for "Why this meaning fits") */
  bridgeTerms: string[];
  /** Number of surrounding words grounded in the local OEWN knowledge base */
  groundedCount: number;
}

const MAX_RAG_CACHE = 800;
const MAX_QUERY_WORDS = 4;

/**
 * Local Offline Retrieval-Augmented Grounding (RAG) module.
 *
 * Uses the bundled Open English WordNet dictionary as a zero-network
 * knowledge base to retrieve definitions, synonyms, and hypernyms for
 * the surrounding context words in the sentence, bridging vocabulary
 * gaps such as:
 *   "river"   -> stream, water, flow, shore
 *   "battery" -> electricity, power, energy, electric
 *   "candle"  -> flame, light, fire, wax, burn
 *   "deposit" -> money, financial, fund, account
 */
export class LocalRagRetriever {
  private passageCache = new Map<string, RagRetrievedPassage>();
  private lookupFn: (lemma: string) => Promise<DictionarySense[] | null>;
  private getZipf: (word: string) => number;
  private isCachedFn?: (lemma: string) => boolean;

  constructor(
    lookupFn: (lemma: string) => Promise<DictionarySense[] | null>,
    getZipf: (word: string) => number,
    isCachedFn?: (lemma: string) => boolean
  ) {
    this.lookupFn = lookupFn;
    this.getZipf = getZipf;
    this.isCachedFn = isCachedFn;
  }

  private idf(word: string): number {
    const z = this.getZipf(word);
    return Math.max(0.25, Math.min(3.2, (7.6 - z) * 0.58));
  }

  private async retrieveWordPassage(word: string): Promise<RagRetrievedPassage | null> {
    const key = word.toLowerCase();
    const cached = this.passageCache.get(key);
    if (cached) {
      this.passageCache.delete(key);
      this.passageCache.set(key, cached);
      return cached;
    }

    const candidates = getCandidateLemmas(key);
    let senses: DictionarySense[] | null = null;
    let resolved = key;
    for (const c of candidates) {
      const found = await this.lookupFn(c);
      if (found && found.length > 0) {
        senses = found;
        resolved = c;
        break;
      }
    }
    if (!senses) return null;

    // Ground using top 2 senses of each context word to keep signal sharp & fast
    const terms = new Set<string>();
    const weights = new Map<string, number>();

    const addTerm = (t: string, baseW: number) => {
      const low = t.toLowerCase();
      if (low.length < 2 || low === resolved) return;
      terms.add(low);
      const w = baseW * this.idf(low);
      const prev = weights.get(low) ?? 0;
      if (w > prev) weights.set(low, w);
    };

    for (let i = 0; i < Math.min(2, senses.length); i++) {
      const s = senses[i];
      const rankDecay = i === 0 ? 1.0 : 0.65;
      for (const gw of extractContentWords(s.d)) {
        addTerm(gw, 0.55 * rankDecay);
      }
      for (const syn of s.s ?? []) {
        for (const sw of syn.replace(/_/g, ' ').split(/\s+/)) {
          addTerm(sw, 0.70 * rankDecay);
        }
      }
      for (const hyp of s.h ?? []) {
        for (const hw of hyp.replace(/_/g, ' ').split(/\s+/)) {
          addTerm(hw, 0.45 * rankDecay);
        }
      }
    }

    const passage: RagRetrievedPassage = { lemma: resolved, terms, weights };
    if (this.passageCache.size >= MAX_RAG_CACHE) {
      const oldest = this.passageCache.keys().next().value;
      if (oldest) this.passageCache.delete(oldest);
    }
    this.passageCache.set(key, passage);
    return passage;
  }

  /**
   * Expand the sentence context by retrieving grounded OEWN passages
   * for the highest-information surrounding content words.
   */
  async expandContext(
    sentence: string,
    targetLemma: string,
    previousSentence?: string,
    nextSentence?: string
  ): Promise<RagContextExpansion> {
    const exclude = targetLemma.toLowerCase();
    const rawWords = extractContentWords(`${sentence} ${previousSentence ?? ''} ${nextSentence ?? ''}`);

    // Deduplicate and pick highest-IDF surrounding words first
    const uniqueWords: string[] = [];
    const seen = new Set<string>();
    for (const w of rawWords) {
      const low = w.toLowerCase();
      if (low === exclude || seen.has(low) || low.length < 3) continue;
      seen.add(low);
      uniqueWords.push(low);
    }
    // Prioritize already-cached shards first (zero disk I/O), then highest-IDF words
    uniqueWords.sort((a, b) => {
      const aCached = this.isCachedFn?.(a) ? 1 : 0;
      const bCached = this.isCachedFn?.(b) ? 1 : 0;
      if (aCached !== bCached) return bCached - aCached;
      return this.idf(b) - this.idf(a);
    });
    const queryWords = uniqueWords.slice(0, MAX_QUERY_WORDS);

    const expandedWeights = new Map<string, number>();
    // Direct sentence words get strongest weight (1.0 * IDF)
    for (const w of uniqueWords) {
      const baseW = 1.0 * this.idf(w);
      expandedWeights.set(w, baseW);
      for (const lem of getCandidateLemmas(w)) {
        if (lem !== exclude && !expandedWeights.has(lem)) {
          expandedWeights.set(lem, baseW * 0.9);
        }
      }
    }

    // Retrieve grounded knowledge passages in parallel
    const passages = await Promise.all(queryWords.map((w) => this.retrieveWordPassage(w)));
    let groundedCount = 0;
    const bridgeScore = new Map<string, number>();

    for (const p of passages) {
      if (!p) continue;
      groundedCount++;
      for (const [term, weight] of p.weights.entries()) {
        if (term === exclude) continue;
        // Retrieved bridge terms weighted lower than direct words so direct matches always win ties
        const existing = expandedWeights.get(term) ?? 0;
        const boosted = Math.min(2.6, existing + weight * 0.36);
        expandedWeights.set(term, boosted);
        bridgeScore.set(term, (bridgeScore.get(term) ?? 0) + weight);
      }
    }

    const bridgeTerms = Array.from(bridgeScore.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([t]) => t);

    return {
      expandedWeights,
      bridgeTerms,
      groundedCount,
    };
  }

  clear(): void {
    this.passageCache.clear();
  }
}

/**
 * Compute BM25-style retrieval score between a RAG-expanded context vector
 * and a candidate WordNet sense passage (gloss + examples + synonyms + hypernyms).
 */
export function scoreSenseRagMatch(
  sense: DictionarySense,
  targetLemma: string,
  ragWeights: Map<string, number>
): { bm25: number; cosine: number; matchedTerms: string[] } {
  if (ragWeights.size === 0) return { bm25: 0, cosine: 0, matchedTerms: [] };

  const exclude = targetLemma.toLowerCase();
  const docTokens: string[] = [
    ...extractContentWords(sense.d),
    ...extractContentWords((sense.e ?? []).join(' ')),
    ...(sense.s ?? []).flatMap((s) => s.replace(/_/g, ' ').toLowerCase().split(/\s+/)),
    ...(sense.h ?? []).flatMap((h) => h.replace(/_/g, ' ').toLowerCase().split(/\s+/)),
  ].filter((t) => t.length >= 2 && t !== exclude);

  if (docTokens.length === 0) return { bm25: 0, cosine: 0, matchedTerms: [] };

  // Build term frequencies for this candidate sense passage
  const tf = new Map<string, number>();
  for (const t of docTokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }

  const k1 = 1.2;
  const b = 0.65;
  const avgDl = 24;
  const dl = docTokens.length;

  let bm25Raw = 0;
  let dot = 0;
  let normDoc = 0;
  let normQuery = 0;
  const matchedTerms: string[] = [];

  for (const [term, qW] of ragWeights.entries()) {
    normQuery += qW * qW;
    const freq = tf.get(term);
    if (freq && freq > 0) {
      const tfNorm = (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (dl / avgDl)));
      bm25Raw += qW * tfNorm;
      dot += qW * Math.min(2.0, tfNorm);
      matchedTerms.push(term);
    }
  }

  for (const freq of tf.values()) {
    const tfNorm = (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (dl / avgDl)));
    normDoc += tfNorm * tfNorm;
  }

  const bm25 = Math.min(1.0, bm25Raw / 6.5);
  const cosine = normQuery > 0 && normDoc > 0 ? dot / (Math.sqrt(normQuery) * Math.sqrt(normDoc)) : 0;

  return { bm25, cosine, matchedTerms: matchedTerms.slice(0, 4) };
}
