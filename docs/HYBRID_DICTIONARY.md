# Sabaq V3.1 — Hybrid Dictionary & Offline Expansion Architecture

## Two-Layer Offline Dictionary
- **Layer A — Base Dictionary (read-only):** Bundled Open English WordNet 2026 (`127,679` unique lemmas, `183,567` senses, 27 lazy-loaded JSON shards). Never modified at runtime.
- **Layer B — Expanded Dictionary (writable IndexedDB):** Separate `sabaq_expanded_dictionary_db` storing newly acquired CC BY-SA entries with full source attribution, license metadata, `surfaceForms` multi-entry index, and schema version `1`.

## Lookup Pipeline
1. Bundled OEWN 2026 + Local RAG + trained WSD ranker (zero network).
2. If not found, query Layer B (expanded IndexedDB overlay) and run the exact same local RAG + WSD ranker.
3. Only if **missing** from both layers, **and** `enableOnlineFallback === true`, **and** `strictOfflineMode === false`, **and** the term passes the strict privacy guard (`isSafeOnlineLookupTerm` — single word or ≤ 3-word phrase, never sentences/emails/URLs/numbers/tokens):
   - Deduplicate concurrent requests across tabs via `inFlight` map.
   - Query providers sequentially (`Free Dictionary API` → `English Wiktionary REST API`) with `AbortController` timeouts and `Retry-After` cooldowns.
   - Store **all valid permitted meanings** (never only the current sentence's sense) in IndexedDB.
   - Re-rank locally with Sabaq's contextual RAG + WSD ranker.

## Storage Isolation
- Clearing temporary contextual cache does **not** delete expanded dictionary entries.
- Clearing expanded dictionary does **not** delete the bundled OEWN dictionary or intentionally saved vocabulary.
