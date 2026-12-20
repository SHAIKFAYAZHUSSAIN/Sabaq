#!/usr/bin/env python3
"""
Build Sabaq's compact, sharded offline dictionary from Open English WordNet 2026
and the English frequency corpus.

Outputs:
  resources/dictionary/<shard>.json   (a-z + other, 27 compact shards)
  resources/dictionary/meta.json      (exact verified coverage & license metadata)
  resources/phrases/idioms.json       (curated + OEWN MWE index)
  resources/frequency/en_zipf.json    (top 40,000 English words mapped to Zipf scores)
"""
import gzip
import json
import math
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OEWN_DIR = ROOT / "ml" / "data" / "oewn_extracted" / "src" / "yaml"
FREQ_RAW = ROOT / "ml" / "data" / "en_freq_raw.txt"
CURATED_IDIOMS = ROOT / "ml" / "preprocessing" / "idioms_curated.json"

DICT_OUT = ROOT / "resources" / "dictionary"
PHRASE_OUT = ROOT / "resources" / "phrases"
FREQ_OUT = ROOT / "resources" / "frequency"

for d in (DICT_OUT, PHRASE_OUT, FREQ_OUT):
    d.mkdir(parents=True, exist_ok=True)


def shard_for(lemma: str) -> str:
    if not lemma:
        return "other"
    ch = lemma[0].lower()
    if "a" <= ch <= "z":
        return ch
    return "other"


def clean_text(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def load_zipf_frequencies(max_words: int = 40000):
    """Build Zipf-scale (1.0 - 7.7) English frequency map from count_1w.txt."""
    if not FREQ_RAW.exists():
        return {}
    counts = []
    total = 0
    with open(FREQ_RAW, "r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            parts = line.strip().split()
            if len(parts) < 2:
                continue
            word = parts[0].lower()
            if not re.match(r"^[a-z][a-z'\-]*$", word):
                continue
            try:
                cnt = int(parts[1])
            except ValueError:
                continue
            counts.append((word, cnt))
            total += cnt
    if total == 0:
        return {}
    zipf = {}
    for word, cnt in counts[:max_words]:
        # Zipf scale = log10(occurrences per billion words) = log10(cnt / total * 1e9)
        per_billion = (cnt / total) * 1e9
        score = max(1.0, min(8.0, round(math.log10(max(per_billion, 1.0)), 1)))
        zipf[word] = score
    return zipf


def load_synsets():
    """Load all synset JSON files (adj.*, adv.*, noun.*, verb.*)."""
    synsets = {}
    synset_files = sorted(
        p for p in OEWN_DIR.glob("*.json")
        if p.name.startswith(("noun.", "verb.", "adj.", "adv."))
    )
    print(f"Loading {len(synset_files)} synset files...")
    for path in synset_files:
        data = json.loads(path.read_text(encoding="utf-8"))
        for sid, sdata in data.items():
            defs = sdata.get("definition", [])
            if not defs:
                continue
            pos = sdata.get("partOfSpeech", "")
            if pos == "s":
                pos = "a"  # Normalize satellite adjective to adjective
            members = [m for m in sdata.get("members", []) if isinstance(m, str)]
            examples = [clean_text(ex) for ex in sdata.get("example", []) if isinstance(ex, str)]
            hypernyms = sdata.get("hypernym", [])
            if isinstance(hypernyms, str):
                hypernyms = [hypernyms]
            hyponyms = sdata.get("hyponym", [])
            if isinstance(hyponyms, str):
                hyponyms = [hyponyms]
            domains = sdata.get("domain_topic", [])
            if isinstance(domains, str):
                domains = [domains]
            synsets[sid] = {
                "p": pos,
                "d": clean_text(defs[0]),
                "e": examples[:3],
                "m": members[:8],
                "h_ids": hypernyms[:4],
                "hypo_ids": hyponyms[:6],
                "dom_ids": domains[:3],
            }
    # Resolve 2-hop hypernyms, hyponyms, and domain topics into compact clue words
    for sid, s in synsets.items():
        h_words = []
        seen = set()
        def add_from(target_sid, max_members=2):
            ts = synsets.get(target_sid)
            if not ts:
                return
            for m in ts["m"][:max_members]:
                mw = m.replace("_", " ").lower()
                if mw not in seen and len(mw) <= 24:
                    seen.add(mw)
                    h_words.append(mw)
        for did in s["dom_ids"]:
            add_from(did, 2)
        for hid in s["h_ids"]:
            add_from(hid, 2)
            # 2nd hop hypernym for broader semantic bridge (e.g. river -> stream -> water)
            hs = synsets.get(hid)
            if hs:
                for hid2 in hs["h_ids"][:2]:
                    add_from(hid2, 1)
        for hyid in s["hypo_ids"][:5]:
            add_from(hyid, 1)
        s["h"] = h_words[:10]
    for s in synsets.values():
        s.pop("h_ids", None)
        s.pop("hypo_ids", None)
        s.pop("dom_ids", None)
    print(f"Loaded {len(synsets)} synsets.")
    return synsets


def build_shards(synsets, zipf):
    entry_files = sorted(OEWN_DIR.glob("entries-*.json"))
    print(f"Processing {len(entry_files)} entry files...")

    shards = defaultdict(dict)
    total_lemmas = 0
    total_senses = 0
    oewn_phrases = []

    for path in entry_files:
        data = json.loads(path.read_text(encoding="utf-8"))
        for lemma, pos_map in data.items():
            if not isinstance(pos_map, dict):
                continue
            norm_lemma = lemma.strip().lower()
            if not norm_lemma or len(norm_lemma) > 64:
                continue
            # Keep single words and short common multiword expressions (up to 4 tokens)
            space_count = norm_lemma.count(" ")
            if space_count > 3:
                continue
            # Skip obscure numeric/symbol codes
            if not re.search(r"[a-z]", norm_lemma):
                continue

            senses = []
            for pos_key, pdata in pos_map.items():
                if not isinstance(pdata, dict):
                    continue
                pos = "a" if pos_key == "s" else pos_key
                sense_list = pdata.get("sense", [])
                if not isinstance(sense_list, list):
                    continue
                # Keep top 12 senses per POS so common senses are not dropped
                for rank, s_obj in enumerate(sense_list[:12]):
                    sid = s_obj.get("synset")
                    if not sid or sid not in synsets:
                        continue
                    syn = synsets[sid]
                    syns = [
                        m for m in syn["m"]
                        if m.lower() != norm_lemma and len(m) <= 40
                    ][:6]
                    entry = {
                        "id": sid,
                        "p": pos,
                        "r": rank,
                        "d": syn["d"],
                    }
                    if syn["e"]:
                        entry["e"] = syn["e"]
                    if syns:
                        entry["s"] = syns
                    if syn["h"]:
                        entry["h"] = syn["h"]
                    senses.append(entry)

            if not senses:
                continue

            # Keep only MWEs that are useful (2-4 words) in the phrase index,
            # while still storing them in dictionary shards if short
            if space_count >= 1:
                oewn_phrases.append(norm_lemma)

            # Deduplicate identical synset IDs keeping best rank
            seen_sids = set()
            deduped = []
            for s in senses:
                if s["id"] in seen_sids:
                    continue
                seen_sids.add(s["id"])
                deduped.append(s)

            # Keep up to 24 total senses per lemma across all POS
            deduped = deduped[:24]
            shards[shard_for(norm_lemma)][norm_lemma] = deduped
            total_lemmas += 1
            total_senses += len(deduped)

    uncompressed_bytes = 0
    gzip_bytes = 0
    for shard_name in sorted(shards.keys()):
        payload = json.dumps(shards[shard_name], ensure_ascii=False, separators=(",", ":"))
        out_path = DICT_OUT / f"{shard_name}.json"
        out_path.write_text(payload, encoding="utf-8")
        raw = payload.encode("utf-8")
        uncompressed_bytes += len(raw)
        gzip_bytes += len(gzip.compress(raw, compresslevel=6))

    print(
        f"Wrote {len(shards)} shards: {total_lemmas} lemmas, {total_senses} senses, "
        f"{uncompressed_bytes/(1024*1024):.2f} MB raw ({gzip_bytes/(1024*1024):.2f} MB gzipped)."
    )
    return total_lemmas, total_senses, len(shards), uncompressed_bytes, gzip_bytes, oewn_phrases


def build_phrases(oewn_phrases):
    curated = json.loads(CURATED_IDIOMS.read_text(encoding="utf-8"))
    # Keep a clean list of OEWN multiword expressions (2-3 words) for fast detection
    clean_oewn = sorted({p for p in oewn_phrases if 1 <= p.count(" ") <= 2 and re.match(r"^[a-z][a-z\s'\-]+$", p)})
    out = {
        "curated": curated,
        "oewnCount": len(clean_oewn),
        "license": "Curated idioms: MIT (Sabaq); OEWN phrases: CC BY 4.0 + Princeton WordNet License",
    }
    (PHRASE_OUT / "idioms.json").write_text(
        json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(f"Wrote {len(curated)} curated phrasal verbs/idioms + {len(clean_oewn)} OEWN MWEs indexed in shards.")
    return len(curated), len(clean_oewn)


def main():
    zipf = load_zipf_frequencies(40000)
    (FREQ_OUT / "en_zipf.json").write_text(
        json.dumps(zipf, separators=(",", ":")), encoding="utf-8"
    )
    print(f"Wrote {len(zipf)} English Zipf frequency entries.")

    synsets = load_synsets()
    total_lemmas, total_senses, num_shards, raw_bytes, gz_bytes, oewn_phrases = build_shards(
        synsets, zipf
    )
    curated_count, oewn_mwe_count = build_phrases(oewn_phrases)

    meta = {
        "dictionaryVersion": "oewn-2026.1",
        "source": "Open English WordNet 2026 Edition",
        "sourceUrl": "https://github.com/globalwordnet/english-wordnet",
        "license": "CC BY 4.0 + Princeton WordNet License",
        "uniqueLemmas": total_lemmas,
        "totalSenses": total_senses,
        "totalSynsets": len(synsets),
        "shards": num_shards,
        "curatedPhrasesAndIdioms": curated_count,
        "oewnMultiwordExpressions": oewn_mwe_count,
        "frequencyWords": len(zipf),
        "uncompressedSizeBytes": raw_bytes,
        "gzippedSizeBytes": gz_bytes,
        "uncompressedSizeMB": round(raw_bytes / (1024 * 1024), 2),
        "gzippedSizeMB": round(gz_bytes / (1024 * 1024), 2),
    }
    (DICT_OUT / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print("Metadata written to resources/dictionary/meta.json")
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
