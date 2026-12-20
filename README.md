# <span lang="ur" dir="rtl">سبق</span> (Sabaq) — Every word, in your words.

<p align="center">
  <img src="assets/icons/sabaq-128.png" alt="Sabaq logo" width="88" height="88" />
</p>

> **Official brand name:** <span lang="ur" dir="rtl">سبق</span> &nbsp;|&nbsp; **Tagline:** Every word, in your words.
> **Founding principle:** Understanding what you read should be free.

Sabaq is a **privacy-first, offline-capable Chrome Manifest V3 reading companion** that helps you understand unfamiliar English words, phrases, idioms, and difficult sentences right inside their original context—without leaving the page, creating an account, or sending your reading text to any external server.

## Why Sabaq?
Traditional dictionaries interrupt reading with three problems:
1. A single word can have many meanings.
2. Definitions often use other unfamiliar words.
3. Readers have to mentally reconnect the definition back into the sentence.

Select text → click the small circular forest-green Sabaq icon → understand the meaning in context → continue reading.

## Key Features
- **100% Offline & Local:** Bundles **Open English WordNet 2026** (127,679 unique lemmas, 183,567 senses, 27 lazy-loaded shards) and a 40,000-word English Zipf frequency index directly inside the extension.
- **No API Keys / No Accounts / No Tracking:** Zero external AI calls, zero subscriptions, zero daily limits, zero telemetry.
- **Hybrid Contextual Intelligence:** Combines morphological lemmatization, contextual POS tagging, continuous & separable phrasal verb/idiom detection (with literal counterexample handling), 2-hop WordNet semantic graph clues, and Sabaq's custom-trained supervised WSD ranker (`wsd_ranker.json`).
- **Progressive Explanation Card:** Shadow DOM–isolated literary card with short contextual meaning, optional simplified sentence, local Web Speech API pronunciation, Save, Explain more, and Make it simpler.
- **Reversible Inline "Read simply":** Temporarily swaps a word in place with a dashed forest-green underline and one-click restore.
- **Personal Vocabulary Library:** Search, filter, sort, notes, favorite/understood tags, formula-injection-safe CSV export, validated JSON backup/import, and optional spaced-repetition flashcard review.
- **Adaptive Personalization:** Tracks your local familiarity profile so Sabaq avoids explaining unfamiliar words with other unfamiliar words.
- **Light, Dark & System Themes:** Inspired by printed books and reading rooms (forest green `#234736` and warm cream `#F8F5EC`).

## Quick Installation (Non-Technical Users)
1. Download **`Sabaq-V3.zip`** from `release/`.
2. Extract the ZIP to a folder on your computer.
3. Open Google Chrome and navigate to `chrome://extensions`.
4. Turn on **Developer mode** (top right).
5. Click **Load unpacked**.
6. Select the extracted folder (containing `manifest.json`).
7. Start reading. No Python, Node.js, servers, or API keys required.

## Development Setup
Prerequisites: Node.js 18+, npm, and Python 3.10+ (only needed for rebuilding datasets or retraining the model).

```powershell
# Install dependencies
npm install

# Typecheck & build dist/
npm run typecheck
npm run build

# Run unit + contextual accuracy tests
npm run test

# Run real Chrome extension E2E test (Playwright)
npm run test:browser

# Package release/Sabaq-V3.zip and release/Sabaq-V3-Source.zip
npm run package
```

One-click Windows build: run `BUILD_SABAQ.cmd`.

### Rebuild Offline Data & Retrain Model
```powershell
python ml/preprocessing/fetch_resources.py
python ml/preprocessing/build_dictionary.py
python ml/training/train_ranker.py
```

## Architecture & Docs
- [docs/RESEARCH_REPORT.md](docs/RESEARCH_REPORT.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/MODEL_SELECTION.md](docs/MODEL_SELECTION.md)
- [docs/MODEL_CARD.md](docs/MODEL_CARD.md)
- [docs/DATASET_LICENSES.md](docs/DATASET_LICENSES.md)
- [docs/BENCHMARK_REPORT.md](docs/BENCHMARK_REPORT.md)
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md)
- [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md)
- [PRIVACY.md](PRIVACY.md)
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- [docs/CHROME_WEB_STORE.md](docs/CHROME_WEB_STORE.md)

## License & Attribution
Original software in this repository is governed by [LICENSE](LICENSE). Bundled third-party linguistic data, libraries, and fonts remain subject to their respective licences (including **Open English WordNet 2026** under CC BY 4.0 + Princeton WordNet License, **Free Dictionary API** under CC BY-SA 3.0, **Wiktionary** under CC BY-SA 4.0, and **Noto Nastaliq Urdu / Noto Naskh Arabic** under SIL OFL 1.1). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full details.

## Copyright

© 2026 Shaik Fayaz Hussain. All rights reserved.
