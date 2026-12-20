# سبق Reader (V3.2) — Known Limitations

1. **Local OCR (Scanned PDFs):** Pages with very little selectable text are automatically detected and labeled (*"This page may be scanned (limited selectable text)."*). Full bundled `tesseract.js` WASM + trained English language data (~15–20 MB extra) is **not yet bundled** in V3.2 to keep the core extension compact.
2. **Complex Irregular Layouts:** Geometric two-column detection works cleanly for standard academic 2-column papers; heavily nested magazines, rotated tables, or multi-panel figures may require manual phrase selection.
3. **Cross-Origin Remote PDFs:** Some websites block `fetch()` from extension origins via CORS or login cookies; the reader handles this gracefully by prompting the user to download and open the local file.
4. **Embedded PDF JavaScript & Forms:** Intentionally disabled for security (`isEvalSupported` never enabled, no PDF script execution).
