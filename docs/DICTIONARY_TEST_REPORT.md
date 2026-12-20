# Sabaq V3.1 Hybrid Dictionary Test Report

## Automated Test Results (`npm run test`)
- **Unit & Integration Suites:** **3 / 3 files passed, 22 / 22 tests passed**
  - `tests/unit/engine.test.ts` (13/13)
  - `tests/unit/hybrid_dictionary.test.ts` (8/8 — covers existing offline word, missing word online acquisition, **persist ALL senses**, **offline reuse in a new context**, **concurrent tab request deduplication**, **strict offline mode**, **privacy term guard**, **HTML stripping & sense deduplication**, **provider errors**, and **export/import validation**)
  - `tests/integration/accuracy.test.ts` (1/1 — 112 contextual cases, **79.5% overall**, **67.7% WSD**, **88.2% POS**, **31/31 phrases**, **5/5 literal counterexamples**, **warm median 0.61 ms**, **cold init 23.13 ms**)

## Live Provider Endpoint Verification (Real Network, Non-Mocked)
- **Free Dictionary API** (`https://api.dictionaryapi.dev/api/v2/entries/en/serendipity`) → **HTTP 200**, `CC BY-SA 3.0`, 1 meaning block.
- **English Wiktionary REST API** (`https://en.wiktionary.org/api/rest_v1/page/definition/serendipity`) → **HTTP 200**, `CC BY-SA 4.0`, Noun.
- **Sequential fallback proof (`doomscroll`):** Free Dictionary API → HTTP 404 → fell through to **English Wiktionary REST API → HTTP 200 (Verb)**.

## Real Browser E2E Test (`npm run test:browser`)
- Loaded unpacked V3.1 extension in Microsoft Edge Chromium with **0 external network requests** during offline reading.
