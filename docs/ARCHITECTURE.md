# Sabaq System Architecture

## 1. High-Level Architecture

Sabaq is a **standalone, offline-first Chrome Manifest V3 extension** composed of five cleanly separated layers:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Host Webpage (Content Script — Shadow DOM Isolated)                     │
│  ┌──────────────┐  ┌──────────────────┐  ┌───────────────────────────┐  │
│  │ Selection &  │  │ Floating Sabaq   │  │ Explanation Card &        │  │
│  │ Context      │─▶│ Circular Icon    │─▶│ Inline "Read simply"      │  │
│  │ Extractor    │  │ (official س png) │  │ Reversible Overlay        │  │
│  └──────────────┘  └──────────────────┘  └───────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │ chrome.runtime.sendMessage
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Background Service Worker (Manifest V3)                                 │
│  • Request validation & sender check                                    │
│  • Context-aware bounded LRU cache                                      │
│  • Local engine host (stateless-safe reload on SW wake)                 │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Sabaq Contextual Intelligence Engine (Pure TypeScript, Portable)        │
│  1. Normalizer & Tokenizer (Unicode, contractions, offsets)             │
│  2. Lemmatizer & Morphology (irregulars, plurals, participles, degree)  │
│  3. Contextual POS Tagger (suffix + lexicon + transition heuristics)    │
│  4. MWE / Phrasal Verb / Idiom Detector (continuous + separable)        │
│  5. Sharded Offline Dictionary Loader (OEWN + phrases + frequency)      │
│  6. Feature Extractor & Trained WSD Ranker (wsd_ranker.json)            │
│  7. Confidence Calibrator (high / medium / low)                         │
│  8. Contextual Explanation & Layered Simplification Engine              │
│  9. Personalization Adapter (avoids user's unfamiliar words)            │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Local Storage Layer (Zero Network Transmission)                         │
│  • IndexedDB: Vocabulary library, lookup history, familiarity profile   │
│  • chrome.storage.local: Theme, settings, site exclusions, onboarding   │
│  • Bundled resources/: Sharded dictionary, phrase db, freq, model JSON  │
└─────────────────────────────────────────────────────────────────────────┘
```

## 2. Design Principles
- **Privacy by construction:** No external HTTP calls during runtime. Host pages never see Sabaq's dictionary or user vocabulary. No reader text leaves the device.
- **Least privilege:** Only requests `storage`, `activeTab`, and content-script matching on `http://*/*` / `https://*/*` (and optional local file access when user enables it in Chrome). No `tabs`, `history`, `cookies`, or `webRequest`.
- **Portable engine:** `src/engine/` has **zero Chrome API dependencies**, enabling unit testing in Node/Vitest, offline benchmarking, and future mobile reuse.
- **Lazy, sharded resource loading:** The offline dictionary is split into 27 compact JSON shards (`a.json`–`z.json` + `other.json`) under `resources/dictionary/`, loaded on demand and cached in memory. No single massive uncompressed JSON is parsed on every page load.
- **Graceful MV3 lifecycle:** Because service workers suspend when idle, the engine re-hydrates lazily from local bundled shards and `chrome.storage.local` in milliseconds without relying on persistent background hacks.
- **UI Isolation:** The floating icon and explanation card mount inside an isolated Shadow DOM container with scoped CSS custom properties supporting light, dark, and system themes.

## 3. Data Flow on User Lookup
1. User selects text on a webpage.
2. Content script validates that the selection is not inside a password field, editable input, or hidden node, and captures exact `Range` offsets plus the containing sentence (via `Intl.Segmenter` with tested fallback) and immediate neighbor sentences.
3. Floating circular Sabaq icon appears near the selection (< 100 ms target) — **no NLP or ML work runs until the user clicks the icon**.
4. User clicks the icon (or presses the keyboard shortcut).
5. Content script sends a validated lookup request to the engine (directly in the extension service worker).
6. Engine checks the context-aware cache (keyed by normalized selection + occurrence + normalized context + dictionary/model version + relevant personalization state).
7. On cache miss, the engine runs normalization → lemmatization → POS tagging → MWE detection → candidate sense retrieval → feature extraction → trained ranker scoring → confidence estimation → explanation & simplification → personalization adaptation.
8. Result is returned and rendered in the Shadow DOM Explanation Card with optional pronunciation (local Web Speech API), Save, Explain more, Make it simpler, and reversible "Read simply" inline replacement.
