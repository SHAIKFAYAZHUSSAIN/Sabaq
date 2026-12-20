import { DictionarySense, RankerModel } from '../../types/index';
import { scoreSenseRagMatch } from '../rag/index';
import { extractSenseFeatures, FeatureContext, FeatureVector } from './features';

export interface ScoredSense {
  sense: DictionarySense;
  score: number;
  features: FeatureVector;
  ragBm25: number;
  ragCosine: number;
  evidenceSummary: string;
}

/**
 * Fallback deterministic scoring weights used only if wsd_ranker.json
 * has not yet been trained or fails to load.
 */
const DEFAULT_FALLBACK_WEIGHTS = [
  1.10, // pos_exact_match
  0.85, // pos_prob
  2.40, // gloss_overlap
  2.60, // example_overlap
  1.80, // synonym_overlap
  1.50, // hypernym_overlap
  0.90, // neighbor_overlap
  1.75, // local_window_overlap
  2.20, // idf_cosine
  0.55, // sense_prior
  0.20, // is_rank_0
  0.05, // gloss_len_norm
];

function sigmoid(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

export function scoreFeatures(
  features: FeatureVector,
  model: RankerModel | null
): number {
  if (model && model.weights.length === features.length && model.means.length === features.length && model.stds.length === features.length) {
    let z = model.bias;
    for (let i = 0; i < features.length; i++) {
      const std = model.stds[i] > 1e-8 ? model.stds[i] : 1.0;
      const x = (features[i] - model.means[i]) / std;
      z += model.weights[i] * x;
    }
    return sigmoid(z);
  }
  // Fallback linear combination
  let z = -1.5;
  for (let i = 0; i < features.length; i++) {
    z += DEFAULT_FALLBACK_WEIGHTS[i] * features[i];
  }
  return sigmoid(z);
}

function buildEvidenceSummary(features: FeatureVector, ragTerms: string[]): string {
  const parts: string[] = [];
  if (features[0] > 0.5) parts.push('matches grammatical role');
  if (ragTerms.length > 0) parts.push(`grounded via context (${ragTerms.slice(0, 3).join(', ')})`);
  else if (features[2] > 0.1 || features[8] > 0.08) parts.push('fits surrounding words');
  if (features[3] > 0.1) parts.push('similar to known usage examples');
  if (parts.length === 0 && features[10] > 0.5) return 'most common standard meaning';
  if (parts.length === 0) return 'closest available dictionary sense';
  return parts.join(', ');
}

export function rankSenses(
  senses: DictionarySense[],
  ctx: FeatureContext,
  model: RankerModel | null,
  ragWeights?: Map<string, number>
): ScoredSense[] {
  const scored: ScoredSense[] = senses.map((sense) => {
    const features = extractSenseFeatures(sense, ctx);
    const baseScore = scoreFeatures(features, model);
    const rag = ragWeights
      ? scoreSenseRagMatch(sense, ctx.targetLemma, ragWeights)
      : { bm25: 0, cosine: 0, matchedTerms: [] };

    // Hybrid RAG-augmented score:
    // Blend strong POS compatibility + trained lexical ranker + local OEWN RAG BM25/cosine
    const posBoost = ctx.posBest && sense.p === ctx.posBest ? 0.18 : 0.0;
    const score = Math.min(
      0.999,
      baseScore * 0.45 + posBoost + rag.bm25 * 0.38 + rag.cosine * 0.34
    );

    return {
      sense,
      score,
      features,
      ragBm25: rag.bm25,
      ragCosine: rag.cosine,
      evidenceSummary: buildEvidenceSummary(features, rag.matchedTerms),
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored;
}
