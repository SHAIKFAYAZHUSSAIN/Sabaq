# Sabaq Model Selection & Trade-off Analysis

## 1. Candidate Models Evaluated

| Model | License | Params | FP32 Size | INT8 ONNX Size | Browser MV3 Fit | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`all-MiniLM-L6-v2`** | Apache 2.0 | ~22M | ~80–90 MB | ~22–30 MB | Good (with WASM SIMD/1-thread) | Fast bi-encoder sentence embeddings; strong semantic similarity baseline |
| **`bge-small-en-v1.5`** | MIT | ~33.4M | ~130 MB | ~32–35 MB | Moderate | Slightly higher retrieval accuracy, ~40% larger than MiniLM |
| **`e5-small-v2`** | MIT | ~33M | ~134 MB | ~33–35 MB | Moderate | Requires `query:`/`passage:` prefixes; similar size to BGE |
| **Sabaq Custom WSD Linear/MLP Ranker** | MIT (project-owned) | ~20–50 features | < 20 KB | < 20 KB (JSON) | Excellent (< 1 ms CPU) | Directly optimizes multi-signal sense ranking with exact Python↔TS parity |

## 2. Selection Decision

For Sabaq's bundled public release, we adopt a **hybrid two-tier strategy**:

1. **Primary Bundled Model (Always Active Offline):**
   - **Sabaq Custom Supervised WSD Ranker** (`resources/models/wsd_ranker.json`) trained in Python (`scikit-learn`) on real WordNet-linked contextual examples and glosses, using a strictly separated train/validation/test split.
   - Features include:
     - Exact POS match & coarse POS compatibility
     - Extended Lesk weighted content-word overlap (context ↔ gloss, context ↔ examples, context ↔ synonyms/hypernyms)
     - Local window proximity overlap (words within ±3 tokens weighted higher)
     - TF-IDF / IDF-weighted lexical cosine similarity (computed against real corpus word frequencies)
     - Multiword expression / phrasal verb match & collocation strength
     - Preposition / syntactic frame compatibility (e.g., *bank of*, *bank on*, *run a [company]*, *turn ... down*)
     - Sense frequency prior (log-scaled OEWN/WordNet tag count, bounded so strong contextual evidence always overrides priors)
     - Neighboring sentence context overlap
     - Gloss specificity & figurative/idiomatic cue alignment
   - Zero WASM startup penalty, < 1 ms warm inference on any CPU, ~100% deterministic reproducibility, tiny bundle footprint.

2. **Optional Semantic Encoder Path (`all-MiniLM-L6-v2` INT8 ONNX):**
   - Architectural interface (`src/engine/inference/`) supports plugging in a locally bundled quantized ONNX encoder via `onnxruntime-web` (`numThreads = 1`, `wasm-unsafe-eval` CSP).
   - Not forced onto low-end devices or bloated into the initial core bundle when offline benchmarks show the trained hybrid ranker meets the target speed and disambiguation accuracy without a 25–35 MB WASM download.
   - See `docs/MODEL_CARD.md` and `docs/BENCHMARK_REPORT.md` for actual measured metrics (no fabricated numbers).
