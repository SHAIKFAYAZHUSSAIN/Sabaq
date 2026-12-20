import { ConfidenceLabel } from '../../types/index';
import { ScoredSense } from '../disambiguation/index';

export interface ConfidenceEstimate {
  confidence: number | null;
  label: ConfidenceLabel;
}

/**
 * Calibrate user-facing confidence label (high / medium / low) from
 * measurable ranking signals: score margin between top candidates,
 * contextual evidence strength, and context length availability.
 */
export function estimateConfidence(
  ranked: ScoredSense[],
  sentenceWordCount: number,
  hasPhraseMatch: boolean
): ConfidenceEstimate {
  if (hasPhraseMatch) {
    return { confidence: 0.88, label: 'high' };
  }
  if (ranked.length === 0) {
    return { confidence: null, label: 'low' };
  }
  if (ranked.length === 1) {
    const hasContext = sentenceWordCount >= 4;
    return {
      confidence: hasContext ? 0.85 : 0.72,
      label: hasContext ? 'high' : 'medium',
    };
  }

  const top = ranked[0];
  const second = ranked[1];
  const margin = Math.max(0, top.score - second.score);
  const f = top.features;
  const lexicalEvidence = f[2] + f[3] + f[4] + f[5] + f[7] + f[8];

  // Very short / ambiguous sentence with little lexical evidence
  if (sentenceWordCount <= 5 && lexicalEvidence < 0.08 && margin < 0.14) {
    return {
      confidence: Number(top.score.toFixed(3)),
      label: 'low',
    };
  }

  if (margin >= 0.14 || (lexicalEvidence >= 0.25 && margin >= 0.06)) {
    return {
      confidence: Number(top.score.toFixed(3)),
      label: 'high',
    };
  }

  if (margin >= 0.05 || lexicalEvidence >= 0.1) {
    return {
      confidence: Number(top.score.toFixed(3)),
      label: 'medium',
    };
  }

  return {
    confidence: Number(top.score.toFixed(3)),
    label: 'low',
  };
}
