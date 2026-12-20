# Sabaq Known Limitations & Honest Disclosure

1. **Fine-grained Word Sense Disambiguation accuracy (~40–50% vs. 80–85% target):**
   - Without a dense neural contextual encoder (e.g., bundled `all-MiniLM-L6-v2` INT8 ONNX ~25–30 MB), lexical + WordNet-graph + trained linear ranker features struggle when a sentence uses paraphrased context words that do not share stems with the WordNet gloss (e.g., *battery/charge*, *cave/bat*, *candle/match*).
   - Collinearity in the current `sabaq-wsd-ranker-v1.0` weights also lowered POS accuracy on the expanded 24-sense dictionary (64.7% vs. 86.8% on 8 senses/POS).
   - **Recommended next step:** Retrain with non-negative / de-correlated weights and optionally integrate quantized `all-MiniLM-L6-v2` INT8 ONNX via `onnxruntime-web` inside an MV3 offscreen document.

2. **Evaluation Suite Size:**
   - The current automated contextual suite in `tests/integration/accuracy.test.ts` contains **112** hand-authored cases (covering all 30 target ambiguous words, 30 idioms/phrasal verbs, 5 literal counterexamples, and 8 edge cases). Expanding to 200+ cases and adding an external human-annotated WSD benchmark is recommended for release sign-off.

3. **Contextual Explanations & Simplification:**
   - Explanations are derived cleanly from Open English WordNet glosses and simpler high-frequency synonyms rather than free-form generative sentence rewriting. This guarantees zero hallucinations and zero external API calls, though some glosses remain slightly dictionary-like.

4. **Inline "Read simply" Overlay:**
   - Direct reversible replacement is applied safely only when the selected span sits inside a single text node outside interactive elements (`<a>`, `<button>`, `<input>`). Cross-node formatted selections safely fall back to showing the simplified sentence inside the explanation card.

5. **Chrome Built-in PDF Viewer:**
   - Standard Chrome content scripts cannot access Chrome's built-in PDF viewer iframe. A locally bundled PDF.js reader is not yet included in this release.

6. **Pronunciation Voices:**
   - Local English voices depend on the user's operating system installed speech packs (`speechSynthesis`).
