# سبق Reader (V3.2) — Architecture

## Why an Extension-Owned PDF Reader?
Chrome's built-in PDF viewer blocks ordinary extension content scripts from reading selected text or rendering overlays. `سبق Reader` solves this legitimately using **Mozilla PDF.js (`pdfjs-dist`)** running inside an extension-owned page (`reader.html`), with the PDF.js worker bundled locally at `pdfjs/pdf.worker.min.mjs` (zero CDN calls).

## Core Modules
- `src/reader/engine/documentReader.ts` — Shared `DocumentReader` interface ready for future formats (EPUB, TXT, Markdown).
- `src/reader/engine/contextExtractor.ts` — Geometric multi-column-aware line/paragraph reconstruction, de-hyphenation, page-number filtering, and lightweight local subject estimation.
- `src/reader/storage/documentStore.ts` — Isolated IndexedDB (`sabaq_reader_db`) for content-hashed document metadata, reading progress, bookmarks, and optional user-authorized offline PDF blobs.
- `src/reader/main.tsx` — Lazy-rendered continuous-scroll PDF reader (`IntersectionObserver` virtualization), aligned selectable text layer, search, outline, bookmarks, rotation, zoom, fullscreen, Light/Sepia/Dark themes, drag-and-drop, password prompt, and shared `SABAQ_LOOKUP` contextual explanation card.
