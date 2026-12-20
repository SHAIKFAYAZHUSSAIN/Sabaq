# Sabaq Benchmark Report

**Environment:** Windows desktop, Node.js `v26.15.0`, Python `3.10.11`, CPU-only (no GPU required).

## 1. Held-Out OEWN 2026 Disjoint-Lemma WSD Benchmark
Source: `ml/evaluation/oewn_eval_metrics.json` (477 held-out test groups across 257 unseen polysemous lemmas; up to 24 candidate senses per lemma).

| Method | Top-1 Accuracy | Top-3 Recall |
| :--- | :---: | :---: |
| Most-Frequent-Sense (MFS) | 17.19% | 55.77% |
| Lexical Overlap (Lesk) | 37.53% | 67.71% |
| IDF-Cosine Similarity | 38.99% | 68.34% |
| **Sabaq Trained Ranker (`sabaq-wsd-ranker-v1.0`)** | **43.19%** | **71.49%** |

## 2. Independent Contextual Evaluation Suite (112 Cases)
Source: `ml/evaluation/contextual_suite_report.json` (`tests/integration/accuracy.test.ts`).

| Category | Before RAG | **With Local Offline RAG** |
| :--- | :---: | :---: |
| Phrase & Idiom Detection (continuous + separable) | 31 / 31 (100.0%) | **31 / 31 (100.0%)** |
| Literal Counterexamples (avoid false idiom swap) | 5 / 5 (100.0%) | **5 / 5 (100.0%)** |
| Linguistic Edge Cases (incl. unknown word fallback) | 7 / 8 (87.5%) | **7 / 8 (87.5%)** |
| Ambiguous Word Sense Disambiguation (30 words) | 27 / 68 (39.7%, POS 64.7%) | **46 / 68 (67.7%, POS 88.2%)** |
| **Overall Suite** | **70 / 112 (62.5%)** | **89 / 112 (79.5%)** |

## 3. Runtime Latency Measurements (With Local Offline RAG)
| Metric | Measured Value | Target | Status |
| :--- | :---: | :---: | :---: |
| Engine Cold Init (metadata + freq + phrases + model) | **10.53 ms** | < 150 ms | Exceeds target |
| Warm Median Lookup (incl. OEWN RAG expansion) | **7.16 ms** | < 500 ms | Exceeds target |
| Warm 95th Percentile Lookup (incl. first shard load) | **52.71 ms** | < 2,000 ms | Exceeds target |

## 4. Resource & Bundle Footprint
- **Unique lemmas:** 127,679
- **Word senses:** 183,567
- **Synsets:** 107,535
- **Dictionary shards:** 27 (`a.json`–`z.json` + `other.json`)
- **Raw dictionary size:** 32.71 MB
- **Gzipped dictionary size:** 9.38 MB
- **JS bundles:** `background.js` 32.0 KB, `content.js` 19.0 KB, `popup.js` 145.8 KB, `dashboard.js` 154.4 KB, `settings.js` 150.1 KB, `onboarding.js` 145.9 KB.

## 5. Human Evaluation Protocol Note
Automated keyword/synset metrics do not fully capture naturalness, tone, or perceived helpfulness of simplified explanations. Before wide public launch, conduct a blind human review (≥ 30 reading passages, 1–5 clarity & faithfulness scale) comparing Sabaq explanations against raw WordNet glosses.
