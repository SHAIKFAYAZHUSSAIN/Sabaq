# Sabaq — Development Task Tracker

> **Tagline:** Every word, in your words.
> **Original assets preserved in:** `icons/` (`sabaq-16.png`, `sabaq-32.png`, `sabaq-48.png`, `sabaq-128.png`, `sabaq-512.png`, `sabaq-1024.png`)

## Phase 1 — Inspection, Research & Architecture
- [x] Inspect workspace and preserve official Sabaq icon assets
- [x] Research WordNet/OEWN, Wiktionary/Kaikki, `wordfreq`, ONNX Runtime Web MV3 constraints, and competing products
- [x] Write `docs/RESEARCH_REPORT.md`, `docs/ARCHITECTURE.md`, `docs/MODEL_SELECTION.md`, `docs/DATASET_LICENSES.md`

## Phase 2 — Chrome Extension Foundation & Offline Dictionary
- [x] Initialize `package.json`, `tsconfig.json`, `vitest.config.ts`, `manifest.json` (Manifest V3)
- [x] Copy official `icons/` into `assets/icons/` (leaving original `icons/` untouched)
- [x] Download and verify licensed Open English WordNet (OEWN 2026) + English word frequency list
- [x] Build reproducible Python preprocessing pipeline (`ml/preprocessing/fetch_resources.py`, `ml/preprocessing/build_dictionary.py`)
- [x] Generate 27 sharded dictionary files, phrase/idiom database, and Zipf frequency index in `resources/`

## Phase 3 — Deterministic Linguistic & Contextual Engine
- [x] Unicode/case normalization, tokenizer, contractions, sentence segmenter (`src/engine/tokenizer`)
- [x] Morphological lemmatizer & irregulars (`src/engine/lemmatizer`)
- [x] Contextual POS tagger (`src/engine/pos-tagger`)
- [x] Sharded offline dictionary loader with LRU cache (`src/engine/dictionary`)
- [x] Continuous & separable phrasal verb + idiom detector with literal/figurative scoring (`src/engine/phrase-detector`)
- [x] Extended Lesk / IDF-cosine / 2-hop graph WSD features (`src/engine/disambiguation`)

## Phase 4 — Pretrained ML Model & Custom Trained Ranker
- [x] Train custom supervised WSD ranking model (`ml/training/train_ranker.py`) on non-leaking disjoint-lemma OEWN 2026 split
- [x] Export trained ranker weights (`resources/models/wsd_ranker.json`)
- [x] Implement calibrated confidence estimator (`src/engine/confidence`)
- [x] Write `docs/MODEL_CARD.md`
- [ ] *Optional future upgrade:* Bundle quantized `all-MiniLM-L6-v2` INT8 ONNX via `onnxruntime-web` to push WSD accuracy toward 80–85%

## Phase 5 — Contextual Explanation, Simplification, Personalization & Caching
- [x] Contextual explanation & layered simplification engine (`src/engine/simplification`)
- [x] Local adaptive vocabulary familiarity profile (`src/engine/personalization`)
- [x] Context-aware bounded LRU cache (`src/engine/caching`)
- [x] IndexedDB + `chrome.storage.local` storage layer with formula-safe CSV export & validated JSON import (`src/storage`)

## Phase 6 — Chrome Extension UI & Experience
- [x] Content script with exact Range offset selection extraction & Shadow DOM isolation (`src/content`)
- [x] Circular floating Sabaq icon (official Arabic س PNG) & progressive Explanation Card with local Web Speech API pronunciation
- [x] Reversible non-destructive inline "Read simply" overlay (`src/content/inline-replacement`)
- [x] Toolbar Popup (`src/popup`), Vocabulary Library & optional flashcard review (`src/dashboard`), Settings & Privacy (`src/settings`), Interactive Onboarding (`src/onboarding`)

## Phase 7 — Automated Testing, Benchmarking & Real Browser QA
- [x] Unit tests (13/13 passed) & contextual accuracy suite (112 cases, 31/31 phrases, 5/5 literal counterexamples)
- [x] Real Chromium browser E2E test via Playwright + Edge (`0` external network requests observed)
- [x] Visual inspection of screenshots in `demo/screenshots/`
- [x] Write `docs/BENCHMARK_REPORT.md`, `docs/TEST_REPORT.md`, `docs/KNOWN_LIMITATIONS.md`

## Phase 8 — Documentation, Security Audit & Release Packaging
- [x] Write `README.md`, `PRIVACY.md`, `THIRD_PARTY_NOTICES.md`, `docs/CHROME_WEB_STORE.md`, `BUILD_SABAQ.cmd`
- [x] Build production `dist/` and package `release/Sabaq-V3.zip` (10.64 MB) + `release/Sabaq-V3-Source.zip` (11.42 MB)
