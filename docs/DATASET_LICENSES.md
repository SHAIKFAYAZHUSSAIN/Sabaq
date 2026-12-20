# Sabaq Dataset & Resource Licenses

Every external resource bundled with or used to build Sabaq is verified for redistribution and commercial-use compatibility.

| Resource | Purpose | License | Commercial Use | Redistribution | Attribution Required | Source |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Open English WordNet (OEWN)** | Core offline dictionary, lemmas, POS, synsets, glosses, examples, hypernyms, synonyms, sense counts | **CC BY 4.0** + **Princeton WordNet License** | Yes | Yes | Yes (credit both OEWN & Princeton WordNet) | https://github.com/globalwordnet/english-wordnet |
| **Princeton WordNet** (foundational data inside OEWN) | Foundational lexical database | **Princeton WordNet License** | Yes | Yes | Yes (preserve copyright & AS-IS disclaimer) | https://wordnet.princeton.edu/license-and-commercial-use |
| **`wordfreq` English frequency list** | Zipf word frequency & difficulty estimation for lexical simplification | **Apache License 2.0** | Yes | Yes | Yes (preserve license notice) | https://github.com/rspeer/wordfreq |
| **Sabaq Curated Idiom & Phrasal Verb Lexicon** | Continuous & separable phrasal verbs and idioms with literal vs. figurative cues | Project-authored (MIT) | Yes | Yes | No | `ml/preprocessing/` |
| **Sabaq Evaluation Benchmark Suite** | 200+ independently authored contextual test cases (kept separate from training) | Project-authored (MIT) | Yes | Yes | No | `tests/accuracy/` |
| **Wiktionary / Kaikki (Wiktextract)** *(evaluated, not bundled in core release)* | Optional supplementary definitions | **CC BY-SA 4.0** | Yes | Yes (ShareAlike) | Yes | https://kaikki.org/ |

## Verification Notes
- **No research-only datasets** (e.g., restricted SemEval/Senseval subsets with non-commercial terms) are bundled in the distributed Chrome extension.
- **No proprietary API outputs** or scraped copyrighted dictionaries are included.
- Full license texts and required attribution statements are documented in `THIRD_PARTY_NOTICES.md`.
