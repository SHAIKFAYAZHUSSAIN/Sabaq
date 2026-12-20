# Sabaq Model Card — `sabaq-wsd-ranker-v1.0`

## Model Overview
- **Architecture:** L2-regularized Logistic Regression candidate sense ranker (`scikit-learn` → compact JSON weights exported for zero-dependency TypeScript inference).
- **Export format:** `resources/models/wsd_ranker.json` (< 2 KB, deterministic CPU execution < 0.5 ms per lookup).
- **Base / training resource:** Open English WordNet (OEWN) 2026 Edition polysemous lemmas and real usage examples (`CC BY 4.0 + Princeton WordNet License`).
- **Base neural model:** None bundled in v3.0 core (purely local feature-based ranker with optional `onnxruntime-web` interface documented in `docs/MODEL_SELECTION.md`).

## Training & Anti-Leakage Methodology
- **Groups collected:** 3,200 polysemous `(lemma, true_sense_id, example_sentence, candidate_senses)` groups.
- **Disjoint split by lemma:** 70% train (2,264 groups / 1,194 lemmas), 15% validation (459 groups / 256 lemmas), 15% held-out test (477 groups / 257 lemmas).
- **Hold-out guarantee:** The exact evaluated example sentence is always excluded from its candidate sense's `example` list during feature extraction so the model can never match an example against itself.
- **Regularization tuning:** `C=0.05` selected on validation split.
- **Random seed:** `42` (fully reproducible via `python ml/training/train_ranker.py`).

## Input Features (12)
`pos_exact_match`, `pos_prob`, `gloss_overlap`, `example_overlap`, `synonym_overlap`, `hypernym_overlap`, `neighbor_overlap`, `local_window_overlap`, `idf_cosine`, `sense_prior`, `is_rank_0`, `gloss_len_norm`.

## Honest Evaluation Results (Held-Out OEWN Test Split, 477 groups)
| Model | Top-1 Accuracy | Top-3 Recall |
| :--- | :---: | :---: |
| Most-Frequent-Sense (MFS) baseline | 17.19% | 55.77% |
| Lexical Overlap (Extended Lesk) baseline | 37.53% | 67.71% |
| IDF-Cosine Similarity baseline | 38.99% | 68.34% |
| **Sabaq Trained Ranker (`v1.0`)** | **43.19%** | **71.49%** |

*(Earlier 8-sense-per-POS run achieved 44.56% top-1 and 78.03% top-3 vs. MFS 21.13%.)*

## Limitations
- Trained on short OEWN example fragments without dense pretrained neural embeddings (`all-MiniLM-L6-v2` INT8 ONNX was evaluated architecturally as an optional upgrade path).
- Collinearity among `pos_exact_match`/`pos_prob` and `sense_prior` can suppress fine-grained distinctions on highly polysemous words like *run*, *charge*, and *light*.
- See `docs/KNOWN_LIMITATIONS.md` for details.
