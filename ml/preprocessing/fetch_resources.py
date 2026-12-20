#!/usr/bin/env python3
"""
Download licensed open-source linguistic resources for Sabaq:
1. Open English WordNet (OEWN) 2026-edition (CC BY 4.0 + Princeton WordNet License)
   from https://github.com/globalwordnet/english-wordnet
2. English word frequency list (Apache 2.0) — tries rspeer/wordfreq data or
   falls back to installing/using wordfreq if available.

Files are saved under ml/data/ (excluded from the packaged Chrome extension ZIP).
"""
import json
import os
import sys
import zipfile
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "ml" / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def list_and_download_oewn():
    target_xml = DATA_DIR / "english-wordnet-2026.xml"
    target_json = DATA_DIR / "english-wordnet-2026.json"
    if target_xml.exists() or target_json.exists():
        print("OEWN already present in ml/data/. Skipping download.")
        return

    print("Fetching OEWN latest release metadata...")
    r = requests.get(
        "https://api.github.com/repos/globalwordnet/english-wordnet/releases/latest",
        timeout=30,
    )
    r.raise_for_status()
    rel = r.json()
    tag = rel.get("tag_name", "unknown")
    assets = rel.get("assets", [])
    print(f"Latest OEWN release: {tag}")
    for a in assets:
        print(f"  - {a['name']} ({a['size'] / (1024*1024):.1f} MB)")

    # Prefer the JSON zip (9.0 MB, contains full synsets, glosses, examples, relations)
    chosen = None
    for a in assets:
        name = a["name"].lower()
        if name == "english-wordnet-2026-json.zip" or (name.endswith("-json.zip") and "plus" not in name):
            chosen = a
            break
    if not chosen:
        for a in assets:
            name = a["name"].lower()
            if name.endswith(".xml.gz") and "plus" not in name:
                chosen = a
                break
    if not chosen:
        for a in assets:
            if a["name"].lower().endswith(".zip"):
                chosen = a
                break

    if not chosen:
        raise RuntimeError("No suitable OEWN archive asset found in latest release.")

    out_path = DATA_DIR / chosen["name"]
    print(f"Downloading {chosen['name']} ...")
    with requests.get(chosen["browser_download_url"], stream=True, timeout=120) as resp:
        resp.raise_for_status()
        with open(out_path, "wb") as f:
            for chunk in resp.iter_content(chunk_size=1024 * 1024):
                if chunk:
                    f.write(chunk)
    print(f"Saved {out_path} ({out_path.stat().st_size / (1024*1024):.1f} MB)")

    # Extract if zip
    if out_path.suffix == ".zip":
        extract_dir = DATA_DIR / "oewn_extracted"
        extract_dir.mkdir(exist_ok=True)
        print(f"Extracting {out_path.name} to {extract_dir} ...")
        with zipfile.ZipFile(out_path, "r") as zf:
            zf.extractall(extract_dir)
        print("Extracted files:", [p.name for p in extract_dir.iterdir()][:20])

    # Save metadata
    meta = {
        "source": "Open English WordNet",
        "tag": tag,
        "asset": chosen["name"],
        "url": chosen["browser_download_url"],
        "license": "CC BY 4.0 + Princeton WordNet License",
    }
    (DATA_DIR / "oewn_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


def download_frequency_list():
    out_file = DATA_DIR / "en_freq_raw.txt"
    if out_file.exists():
        print("Frequency list already present in ml/data/. Skipping download.")
        return

    # Google 10k/20k + Hermit Dave FrequencyWords (MIT) or Peter Norvig count_1w.txt
    urls = [
        (
            "https://norvig.com/ngrams/count_1w.txt",
            "Peter Norvig Google Web Trillion Word Corpus (1-gram counts)",
            "Research/open reference (top 50k)",
        ),
        (
            "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt",
            "OpenSubtitles 2018 English 50k (via FrequencyWords, MIT/CC-BY-SA-4.0)",
            "MIT / CC-BY-SA-4.0",
        ),
    ]
    for url, desc, lic in urls:
        try:
            print(f"Downloading frequency list: {desc} ...")
            r = requests.get(url, timeout=60)
            if r.status_code == 200 and len(r.text) > 10000:
                out_file.write_text(r.text, encoding="utf-8")
                meta = {"source": desc, "url": url, "license": lic}
                (DATA_DIR / "freq_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
                print(f"Saved {out_file} ({out_file.stat().st_size / 1024:.1f} KB)")
                return
        except Exception as e:
            print(f"  Failed {url}: {e}")
    print("WARNING: Could not download external frequency list; will derive frequencies from OEWN.")


if __name__ == "__main__":
    list_and_download_oewn()
    download_frequency_list()
    print("Done fetching resources.")
