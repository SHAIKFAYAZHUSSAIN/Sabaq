# سبق Reader (V3.2) — Test Report

## Automated Suite (`npm run test`)
- **4 / 4 test files, 25 / 25 tests passed**
  - `tests/unit/pdf_context.test.ts` (3/3): 2-column separation without mixing left/right sentences, hyphenation repair (`schedul-` + `ing` → `scheduling`), local document subject estimation.
  - `tests/unit/engine.test.ts` (13/13)
  - `tests/unit/hybrid_dictionary.test.ts` (8/8)
  - `tests/integration/accuracy.test.ts` (1/1): **89/112 (79.5%) overall**, **67.7% WSD**, **88.2% POS**, **31/31 phrases**, **5/5 literal counterexamples**, cold init **10.88 ms**, warm median **0.55 ms**.

## Generated Test Fixtures (`test-documents/`)
8 original PDFs generated via `scripts/generate_test_pdfs.py`:
`basic-english.pdf`, `vocabulary-context.pdf`, `operating-systems.pdf`, `computer-networks.pdf`, `programming.pdf`, `research-paper-two-columns.pdf`, `long-document.pdf` (15 pages), and `password-protected.pdf`.

## Real Browser QA
See `tests/browser/verify_reader.mjs` and `demo/screenshots/reader-*.png` for real Chromium screenshots of the empty state, opened PDF, dark/sepia themes, and contextual vocabulary lookup.
