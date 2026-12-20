# PDF Text Selection Alignment — Test Report (V3.2.1)

- **Installed PDF.js version:** `pdfjs-dist@6.5.438` (official `TextLayer` API + matching official CSS).
- **TypeScript check (`npm run typecheck`):** **0 errors** (strict mode, version `3.2.1`).
- **Automated suite (`npm run test`):** **4 / 4 files, 25 / 25 tests passed** (includes `tests/unit/pdf_context.test.ts` multi-column & de-hyphenation checks, engine, hybrid dictionary, and 112-case contextual benchmark at 79.5% overall).
- **Real Chromium verification (`tests/browser/verify_reader.mjs`):**
  - `Selected word in PDF text layer: true`
  - `Clicked floating س icon inside PDF reader: true`
  - Visual screenshot inspection verified crisp alignment of `apprehension` inside `demo/screenshots/reader-03-vocab-popup.png`, `reader-04-sepia.png`, and `reader-05-dark.png`.
- **Diagnostic mode:** Available in development via `reader.html?debugSelection=1` (disabled by default in production).
