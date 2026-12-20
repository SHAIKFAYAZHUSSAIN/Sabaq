# Sabaq Research Report

**Date:** December 20, 2026
**Goal:** Inform the architecture of Sabaq — a privacy-first, offline-capable Chrome Manifest V3 contextual reading companion.

## 1. Research Areas & Key Findings

### 1.1 Word Sense Disambiguation (WSD)
Traditional dictionary lookups fail when a word is polysemous (e.g., *bank*, *run*, *light*, *charge*, *current*). Modern WSD systems fall into three families:
- **Knowledge-based WSD (Extended Lesk, Personalized PageRank, Gloss Overlap):** Uses dictionary definitions (glosses), examples, synonyms, hypernyms, and meronyms from WordNet. Requires no GPU, executes in < 5 ms on CPU, and works fully offline.
- **Bi-encoder / Cross-encoder Semantic WSD:** Encodes the context sentence and each candidate sense gloss/example into dense vectors (`all-MiniLM-L6-v2`, `bge-small-en-v1.5`, `e5-small-v2`) and ranks candidates by cosine similarity. Quantized INT8 ONNX versions range from ~22 MB to ~35 MB.
- **Supervised Feature-Based Ranking:** Combines independent signals (POS compatibility, lexical/gloss overlap, WordNet relation overlap, example similarity, collocation/phrase evidence, surrounding context words, sense frequency priors, and optional semantic embedding cosine similarity) in a lightweight trained classifier/ranker (e.g., Logistic Regression / L2-regularized linear ranker). Runs in < 1 ms in JavaScript with exact Python-to-TypeScript parity.

**Decision for Sabaq:** Build a **hybrid multi-signal WSD engine** combining:
1. Full offline lexical graph from Open English WordNet (glosses, examples, synonyms, hypernyms, hyponyms, domain/topic cues, sense frequency priors).
2. Deterministic linguistic pipeline (Unicode normalization, morphological lemmatizer, irregulars table, contextual POS tagger).
3. Continuous & separable multiword expression (MWE) / phrasal verb / idiom detector with literal vs. figurative context scoring.
4. Custom **trained supervised ranking model** (`wsd_ranker.json`, trained via scikit-learn on non-leaking WordNet/example splits and exported as compact weights for zero-dependency browser inference).
5. Optional quantized semantic similarity backend (`onnxruntime-web` with `all-MiniLM-L6-v2` INT8) when bundled/enabled, with graceful fallback to the deterministic + trained hybrid ranker.

### 1.2 Lexical & Sentence Simplification
- **Layer 1 (Simple sense definition):** Rewrite or trim encyclopedic glosses into concise, plain-English explanations avoiding circular definitions.
- **Layer 2 (Simpler contextual synonym):** Rank candidate synonyms in the selected synset by Zipf frequency (`wordfreq` scale) and penalize words that the user has previously marked difficult or recently looked up.
- **Layer 3 (Grammatically aligned replacement):** Preserve original capitalization, pluralization, verb tense/person, and article agreement (*a* ↔ *an*).
- **Layer 4 (Rule-validated sentence simplification):** Substitute the simplified synonym or concise plain-English phrase inside the original sentence while preserving negation, numbers, and proper nouns. When safe substitution cannot be verified, disable inline replacement and display the explanation inside the card.

### 1.3 Browser-Based ML & Chrome Manifest V3 Constraints
- **Content Security Policy (CSP):** MV3 blocks `eval`, `new Function`, and remote scripts. WebAssembly execution requires explicitly adding `'wasm-unsafe-eval'` to `content_security_policy.extension_pages`.
  - Source: [Chrome MV3 CSP docs](https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy)
- **ONNX Runtime Web in MV3:** Requires bundling `.wasm` files locally, declaring them in `web_accessible_resources` (or serving them from extension pages), mapping paths with `chrome.runtime.getURL()`, and setting `ort.env.wasm.numThreads = 1` to avoid `SharedArrayBuffer` / cross-origin isolation crashes inside extension contexts.
  - Source: [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/)
- **Service Worker Lifecycle:** MV3 service workers suspend when idle (~30 seconds). We must NOT rely on global in-memory state surviving indefinitely. Dictionary shards and user data live in packaged local JSON + `IndexedDB` + `chrome.storage.local`, and reload quickly on demand.
- **DOM Isolation:** Content scripts render UI inside a **closed or open Shadow DOM** so host webpage stylesheets never leak into Sabaq and Sabaq styles never disrupt the host webpage.

### 1.4 Competing Products Analysis

| Product | Strengths | Limitations | Privacy Implications |
| :--- | :--- | :--- | :--- |
| **Google Dictionary** | Fast, clean inline popup, minimal `storage` permission | Single static lookup, weak contextual disambiguation, no adaptive simplification | Minimal remote calls for definitions; no account required |
| **Readlang** | Integrated web reader, flashcards, context saving | Requires account; script injection conflicts with strict privacy blockers | Transmits imported texts, reading habits & vocab to cloud servers |
| **Language Reactor** | Strong video subtitle workflows (Netflix/YouTube) | Closed-source; focused on video rather than general article reading | Sends anonymous ID, usage stats, and optional email to servers |
| **Context Dictionaries (general)** | Provide sentence-aware meanings | Often rely on paid LLM APIs, subscriptions, or daily lookup caps | Frequently transmit surrounding page paragraphs to external APIs |

**Sabaq's Differentiation:** Zero API keys, zero accounts, zero external text transmission, bundled offline Open English WordNet + phrase/idiom database, trained local ranking model, adaptive vocabulary tracking (won't explain an unfamiliar word with another unfamiliar word), reversible inline simplification, and literary editorial design.

## 2. Primary Source URLs
- Open English WordNet: https://github.com/globalwordnet/english-wordnet
- Princeton WordNet License: https://wordnet.princeton.edu/license-and-commercial-use
- Wiktionary / Kaikki (Wiktextract): https://kaikki.org/
- `wordfreq` (Apache 2.0): https://github.com/rspeer/wordfreq
- `all-MiniLM-L6-v2` (Apache 2.0): https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2
- `bge-small-en-v1.5` (MIT): https://huggingface.co/BAAI/bge-small-en-v1.5
- `e5-small-v2` (MIT): https://huggingface.co/intfloat/e5-small-v2
- Chrome MV3 CSP: https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy
