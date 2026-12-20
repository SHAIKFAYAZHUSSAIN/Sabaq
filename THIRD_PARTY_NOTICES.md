# Third-Party Notices & Attributions

Sabaq bundles and uses the following open-source and open-license resources. All original trademarks, icons, and logos of Sabaq belong to the Sabaq project.

## 1. Open English WordNet (OEWN) 2026 Edition
- **Source:** https://github.com/globalwordnet/english-wordnet
- **License:** Creative Commons Attribution 4.0 International (CC BY 4.0) + Princeton WordNet License
- **Attribution:** Uses lexical data from the Open English WordNet team and the foundational Princeton University WordNet database.
- **Princeton WordNet Notice:**
  > WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved.
  > THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR IMPLIED.

## 2. English Word Frequency Counts
- **Source:** Peter Norvig `count_1w.txt` reference (derived from Google Web Trillion Word Corpus 1-gram frequencies) compiled into Zipf-scale (`1.0–8.0`) integers/floats for offline lexical difficulty estimation.
- **Usage:** Readability / simplicity ranking only (no raw text redistributed).

## 3. Runtime & Development Libraries
- **React / React DOM** — MIT License (bundled locally for popup, vocabulary library, settings, and onboarding UI).
- **TypeScript / esbuild / Vite / Vitest / Playwright** — MIT / Apache 2.0 (development & build tooling only; not shipped to end users except compiled output).
- **scikit-learn / NumPy** — BSD-3-Clause (used during development to train `resources/models/wsd_ranker.json`; Python is not required by extension users).

## 4. Official Brand Assets
- Original Sabaq Arabic letter س (Seen) icons in `icons/` and `assets/icons/` are preserved verbatim from the project directory.
