# Sabaq V3.1 Changelog

## v3.1.0 — Hybrid Dictionary & Self-Expanding Offline Vocabulary
- Added **Free Dictionary API** (`CC BY-SA 3.0`) and **English Wiktionary REST API** (`CC BY-SA 4.0`) sequential provider adapters with zero API keys required.
- Added isolated persistent **Expanded Offline Dictionary** (`sabaq_expanded_dictionary_db` in IndexedDB) storing **all valid meanings**, `surfaceForms`, attribution, license, and timestamps.
- Added **LookupCoordinator** with offline-first priority, strict privacy term validator (blocks sentences, emails, URLs, numbers, tokens), concurrent request deduplication, short-lived negative caching, and `Retry-After` provider health cooldowns.
- Added narrowly scoped **`optional_host_permissions`** in `manifest.json` (`api.dictionaryapi.dev`, `en.wiktionary.org`).
- Added **Dictionary** management section inside Settings (enable/disable online fallback, auto-expand, strict offline mode override, storage limit, live measured stats, browse/search/remove/export/import/clear).
- Added subtle card status messages (*"Finding the right meaning…"*, *"Added to your offline dictionary."*, **Try again**, spelling suggestions, and one-time consent prompt *"Let your dictionary grow."*).
- Preserved official **سبق** Urdu branding, untouched **س** icon, local RAG engine, and all existing user vocabulary/settings.
