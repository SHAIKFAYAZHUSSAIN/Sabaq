# Sabaq Test Report

## Automated Test Suite Results (`npm run test`)
- **Test Runner:** Vitest `v2.1.9`
- **Unit Tests (`tests/unit/engine.test.ts`):** **13 / 13 PASSED**
  - Unicode cleaning, tokenization offsets, sentence segmentation with abbreviation safety
  - Irregular verbs/plurals/comparatives lemmatization and inflection alignment
  - Contextual POS tagging (verb vs. noun vs. adjective)
  - Continuous & separable phrasal verb detection
  - Figurative idiom vs. literal counterexample discrimination
  - Context-aware cache key collision prevention (*river bank* vs. *deposit bank*)
  - Adaptive personalization familiarity updates
  - CSV formula-injection neutralization and JSON import validation
  - End-to-end offline lookup, cache hit verification, and unknown-word fallback
- **Integration Accuracy & Latency (`tests/integration/accuracy.test.ts`):** **1 / 1 PASSED** (112 contextual cases evaluated, cold init 13.9 ms, warm median 0.34 ms, phrases 31/31, literal counterexamples 5/5).

## TypeScript Strict Check (`npm run typecheck`)
- **Result:** **0 errors** under `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`.

## Production Build (`npm run build`)
- **Result:** Clean build to `dist/` with `esbuild`, copying `manifest.json`, official `assets/icons/`, and all 27 offline dictionary shards + frequency + phrase + model resources.

## Real Browser E2E Verification (`tests/browser/verify_extension.mjs`)
- See task log & `demo/screenshots/` output after Playwright Chrome run completes.
