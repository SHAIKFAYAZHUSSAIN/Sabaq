#!/usr/bin/env python3
"""
Train Sabaq's custom supervised Word Sense Disambiguation (WSD) ranking model
on Open English WordNet 2026 polysemous lemmas and their real usage examples.

Anti-leakage guarantees:
1. Exact evaluated example sentence is held out from candidate sense examples
   during feature extraction (never matches itself).
2. Train / validation / test splits are disjoint by LEMMA (70 / 15 / 15).
3. Feature extraction mirrors src/engine/disambiguation/features.ts exactly.

Exports:
  resources/models/wsd_ranker.json
  ml/evaluation/oewn_eval_metrics.json
"""
import json
import math
import random
import re
from pathlib import Path
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[2]
DICT_DIR = ROOT / "resources" / "dictionary"
FREQ_FILE = ROOT / "resources" / "frequency" / "en_zipf.json"
MODEL_OUT = ROOT / "resources" / "models" / "wsd_ranker.json"
METRICS_OUT = ROOT / "ml" / "evaluation" / "oewn_eval_metrics.json"
MODEL_OUT.parent.mkdir(parents=True, exist_ok=True)
METRICS_OUT.parent.mkdir(parents=True, exist_ok=True)

SEED = 42
random.seed(SEED)
np.random.seed(SEED)

FEATURE_NAMES = [
    "pos_exact_match",
    "pos_prob",
    "gloss_overlap",
    "example_overlap",
    "synonym_overlap",
    "hypernym_overlap",
    "neighbor_overlap",
    "local_window_overlap",
    "idf_cosine",
    "sense_prior",
    "is_rank_0",
    "gloss_len_norm",
]

STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "then", "else", "when", "at", "by",
    "for", "with", "about", "against", "between", "into", "through", "during",
    "before", "after", "above", "below", "to", "from", "up", "down", "in", "out",
    "on", "off", "over", "under", "again", "further", "once", "here", "there",
    "where", "why", "how", "all", "any", "both", "each", "few", "more", "most",
    "other", "some", "such", "no", "nor", "not", "only", "own", "same", "so",
    "than", "too", "very", "s", "t", "can", "will", "just", "don", "should", "now",
    "is", "am", "are", "was", "were", "be", "been", "being", "have", "has", "had",
    "do", "does", "did", "of", "as", "that", "this", "these", "those", "it", "its",
    "he", "him", "his", "she", "her", "hers", "they", "them", "their", "we", "us",
    "our", "you", "your", "i", "me", "my", "who", "whom", "which", "what", "whose",
    "would", "could", "might", "must", "shall", "also", "may", "even", "much",
    "many", "one", "two", "three", "like", "get", "got", "go", "went", "gone",
    "make", "made", "take", "took", "come", "came", "say", "said", "know", "knew",
    "use", "used", "using", "something", "someone", "anything", "anyone", "person",
    "thing", "things", "way", "still", "well", "back", "because", "while", "until",
    "often", "always", "never", "really", "quite", "rather", "almost", "already",
    "either", "neither", "every", "ever", "whether", "though", "although", "since",
}

TOKEN_RE = re.compile(r"[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*")


def content_words(text: str, exclude_lemma: str) -> set:
    out = set()
    for m in TOKEN_RE.finditer(text.lower()):
        w = m.group(0)
        if w.endswith("'s") and len(w) > 2:
            w = w[:-2]
        if len(w) < 2 or w in STOPWORDS or w == exclude_lemma or not re.search(r"[a-z]", w):
            continue
        out.add(w)
    return out


def idf_weight(word: str, zipf: dict) -> float:
    z = zipf.get(word, 2.0)
    return max(0.25, min(3.0, (7.5 - z) * 0.55))


def weighted_overlap(ctx_set: set, target_set: set, zipf: dict) -> float:
    if not ctx_set or not target_set:
        return 0.0
    score = sum(idf_weight(w, zipf) for w in target_set if w in ctx_set)
    return min(1.0, score / 4.0)


def idf_cosine(a: set, b: set, zipf: dict) -> float:
    if not a or not b:
        return 0.0
    dot = 0.0
    na = 0.0
    nb = 0.0
    for w in a:
        iw = idf_weight(w, zipf)
        na += iw * iw
        if w in b:
            dot += iw * iw
    for w in b:
        iw = idf_weight(w, zipf)
        nb += iw * iw
    if na == 0 or nb == 0:
        return 0.0
    return dot / math.sqrt(na * nb)


def estimate_pos_simple(sentence: str, lemma: str, avail_pos: set):
    """Lightweight POS heuristic mirroring TypeScript pos-tagger."""
    toks = [m.group(0).lower() for m in TOKEN_RE.finditer(sentence)]
    idx = -1
    for i, t in enumerate(toks):
        if t.startswith(lemma[: min(4, len(lemma))]):
            idx = i
            break
    prev1 = toks[idx - 1] if idx > 0 else ""
    next1 = toks[idx + 1] if idx >= 0 and idx + 1 < len(toks) else ""
    tw = toks[idx] if idx >= 0 else lemma

    scores = {"n": 0.25, "v": 0.25, "a": 0.25, "r": 0.25}
    for p in list(scores.keys()):
        if p not in avail_pos:
            scores[p] = 0.01

    if prev1 in {"will", "would", "can", "could", "to", "do", "does", "did", "must", "should"}:
        scores["v"] += 1.5
        scores["n"] *= 0.4
    if prev1 in {"he", "she", "it", "they", "we", "i", "you"}:
        scores["v"] += 1.2
        scores["n"] *= 0.5
    if prev1 in {"a", "an", "the", "this", "that", "his", "her", "their", "our", "my", "your"}:
        if next1 and next1 not in {"of", "in", "on", "at", "by", "for", "with", "is", "are", "was", "were"} and "a" in avail_pos:
            scores["a"] += 1.1
            scores["n"] += 0.6
        else:
            scores["n"] += 1.4
        scores["v"] *= 0.3
    if tw.endswith("ly") and "r" in avail_pos:
        scores["r"] += 1.6
    elif next1 in {"of", "for", "with", "in", "from"} and "n" in avail_pos:
        scores["n"] += 0.9

    tot = sum(scores.values())
    probs = {k: v / tot for k, v in scores.items()}
    best = max(avail_pos, key=lambda p: probs.get(p, 0.0))
    return best, probs


def extract_features(sense: dict, held_out_example: str, sentence: str, lemma: str,
                     pos_best: str, pos_probs: dict, zipf: dict) -> list:
    ctx_set = content_words(sentence, lemma)
    toks = [m.group(0).lower() for m in TOKEN_RE.finditer(sentence)]
    idx = -1
    for i, t in enumerate(toks):
        if t.startswith(lemma[: min(4, len(lemma))]):
            idx = i
            break
    local_raw = toks[max(0, idx - 3): min(len(toks), idx + 4)] if idx >= 0 else toks[:6]
    local_set = {w for w in local_raw if w not in STOPWORDS and w != lemma and len(w) >= 2}

    gloss_set = content_words(sense.get("d", ""), lemma)
    # Anti-leakage: exclude the exact sentence being evaluated
    other_examples = [ex for ex in sense.get("e", []) if ex.strip() != held_out_example.strip()]
    example_set = content_words(" ".join(other_examples), lemma) if other_examples else set()
    syn_set = content_words(" ".join(s.replace("_", " ") for s in sense.get("s", [])), lemma)
    hyper_set = content_words(" ".join(h.replace("_", " ") for h in sense.get("h", [])), lemma)
    all_sense_set = gloss_set | example_set | syn_set | hyper_set

    pos_exact = 1.0 if sense["p"] == pos_best else 0.0
    pos_prob = pos_probs.get(sense["p"], 0.25)
    g_ov = weighted_overlap(ctx_set, gloss_set, zipf)
    e_ov = weighted_overlap(ctx_set, example_set, zipf)
    s_ov = weighted_overlap(ctx_set, syn_set, zipf)
    h_ov = weighted_overlap(ctx_set, hyper_set, zipf)
    n_ov = 0.0  # OEWN examples are single sentences
    l_ov = weighted_overlap(local_set, all_sense_set, zipf)
    cos = idf_cosine(ctx_set, all_sense_set, zipf)
    prior = 1.0 / (1.0 + sense.get("r", 0) * 0.65)
    is_r0 = 1.0 if sense.get("r", 0) == 0 else 0.0
    gloss_len = min(1.0, len(gloss_set) / 20.0)

    return [pos_exact, pos_prob, g_ov, e_ov, s_ov, h_ov, n_ov, l_ov, cos, prior, is_r0, gloss_len]


def collect_groups(zipf: dict, max_groups: int = 3500):
    """Collect polysemous (lemma, true_sense_id, sentence, candidates) groups from OEWN shards."""
    groups = []
    for ch in "abcdefghijklmnopqrstuvwxyz":
        shard_path = DICT_DIR / f"{ch}.json"
        if not shard_path.exists():
            continue
        data = json.loads(shard_path.read_text(encoding="utf-8"))
        for lemma, senses in data.items():
            if " " in lemma or len(senses) < 2:
                continue
            # Prefer moderately frequent words to mirror real reading
            if zipf.get(lemma, 2.0) < 2.8:
                continue
            for s in senses:
                for ex in s.get("e", [])[:1]:
                    if len(ex.split()) < 4:
                        continue
                    groups.append((lemma, s["id"], ex, senses))
                    break
            if len(groups) >= max_groups * 2:
                break
        if len(groups) >= max_groups * 2:
            break

    random.shuffle(groups)
    return groups[:max_groups]


def build_dataset(groups, zipf):
    X, y, meta = [], [], []
    for lemma, true_id, sent, senses in groups:
        avail_pos = {s["p"] for s in senses}
        pos_best, pos_probs = estimate_pos_simple(sent, lemma, avail_pos)
        feats_list = []
        labels_list = []
        for s in senses:
            f = extract_features(s, sent, sent, lemma, pos_best, pos_probs, zipf)
            feats_list.append(f)
            labels_list.append(1 if s["id"] == true_id else 0)
        if sum(labels_list) != 1:
            continue
        meta.append((len(X), len(X) + len(feats_list), lemma, senses, true_id))
        X.extend(feats_list)
        y.extend(labels_list)
    return np.array(X, dtype=np.float64), np.array(y, dtype=np.int32), meta


def evaluate_groups(X, meta, scores_fn):
    top1 = 0
    top3 = 0
    total = 0
    for start, end, _lemma, senses, true_id in meta:
        scores = scores_fn(X[start:end], senses)
        order = np.argsort(-scores)
        total += 1
        ranked_ids = [senses[i]["id"] for i in order]
        if ranked_ids[0] == true_id:
            top1 += 1
        if true_id in ranked_ids[:3]:
            top3 += 1
    return {
        "n_groups": total,
        "top1_accuracy": round(top1 / max(1, total), 4),
        "top3_recall": round(top3 / max(1, total), 4),
    }


def main():
    zipf = json.loads(FREQ_FILE.read_text(encoding="utf-8")) if FREQ_FILE.exists() else {}
    print("Collecting non-leaking polysemous groups from OEWN 2026...")
    groups = collect_groups(zipf, max_groups=3200)
    print(f"Collected {len(groups)} groups.")

    # Disjoint split by lemma
    lemmas = sorted({g[0] for g in groups})
    random.shuffle(lemmas)
    n_train = int(len(lemmas) * 0.70)
    n_val = int(len(lemmas) * 0.15)
    train_lemmas = set(lemmas[:n_train])
    val_lemmas = set(lemmas[n_train: n_train + n_val])
    test_lemmas = set(lemmas[n_train + n_val:])

    train_groups = [g for g in groups if g[0] in train_lemmas]
    val_groups = [g for g in groups if g[0] in val_lemmas]
    test_groups = [g for g in groups if g[0] in test_lemmas]

    print(f"Split by lemma: train={len(train_groups)} ({len(train_lemmas)} lemmas), "
          f"val={len(val_groups)} ({len(val_lemmas)} lemmas), "
          f"test={len(test_groups)} ({len(test_lemmas)} lemmas)")

    X_train, y_train, _ = build_dataset(train_groups, zipf)
    X_val, _y_val, meta_val = build_dataset(val_groups, zipf)
    X_test, _y_test, meta_test = build_dataset(test_groups, zipf)

    # Standardize features
    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)

    # Tune C on validation set
    best_c = 1.0
    best_val_acc = -1.0
    best_clf = None
    for c in [0.05, 0.2, 0.5, 1.0, 2.0, 5.0]:
        clf = LogisticRegression(C=c, max_iter=500, class_weight="balanced", random_state=SEED)
        clf.fit(X_train_s, y_train)
        def pred_val(feats, _senses, _clf=clf):
            xs = scaler.transform(feats)
            return _clf.predict_proba(xs)[:, 1]
        res = evaluate_groups(X_val, meta_val, pred_val)
        print(f"  Val C={c:<4} -> top1={res['top1_accuracy']:.4f}, top3={res['top3_recall']:.4f}")
        if res["top1_accuracy"] > best_val_acc:
            best_val_acc = res["top1_accuracy"]
            best_c = c
            best_clf = clf

    print(f"Selected C={best_c} (val top-1={best_val_acc:.4f})")

    # Evaluate baselines and trained model on strictly held-out test set
    mfs_res = evaluate_groups(
        X_test, meta_test,
        lambda feats, senses: np.array([-s.get("r", 99) for s in senses], dtype=np.float64),
    )
    lesk_res = evaluate_groups(
        X_test, meta_test,
        lambda feats, _senses: feats[:, 2] + feats[:, 3] + feats[:, 4] + feats[:, 5] + 0.01 * feats[:, 9],
    )
    cosine_res = evaluate_groups(
        X_test, meta_test,
        lambda feats, _senses: feats[:, 8] + 0.01 * feats[:, 9],
    )
    hybrid_res = evaluate_groups(
        X_test, meta_test,
        lambda feats, _senses: best_clf.predict_proba(scaler.transform(feats))[:, 1],
    )

    print("\n=== HELD-OUT TEST SET RESULTS (disjoint lemmas, held-out examples) ===")
    print(f"  Most-Frequent-Sense (MFS) : top-1={mfs_res['top1_accuracy']:.4f}  top-3={mfs_res['top3_recall']:.4f}")
    print(f"  Lexical Overlap (Lesk)    : top-1={lesk_res['top1_accuracy']:.4f}  top-3={lesk_res['top3_recall']:.4f}")
    print(f"  IDF-Cosine Similarity     : top-1={cosine_res['top1_accuracy']:.4f}  top-3={cosine_res['top3_recall']:.4f}")
    print(f"  Sabaq Trained Ranker      : top-1={hybrid_res['top1_accuracy']:.4f}  top-3={hybrid_res['top3_recall']:.4f}")

    # Export model JSON for exact TypeScript parity
    model_json = {
        "version": "sabaq-wsd-ranker-v1.0",
        "featureNames": FEATURE_NAMES,
        "weights": [round(float(w), 6) for w in best_clf.coef_[0]],
        "bias": round(float(best_clf.intercept_[0]), 6),
        "means": [round(float(m), 6) for m in scaler.mean_],
        "stds": [round(float(s), 6) for s in scaler.scale_],
        "trainedOn": f"Open English WordNet 2026 polysemous examples ({len(train_groups)} train groups, disjoint lemma split)",
        "regularizationC": best_c,
        "metrics": {
            "mfs_top1": mfs_res["top1_accuracy"],
            "lesk_top1": lesk_res["top1_accuracy"],
            "cosine_top1": cosine_res["top1_accuracy"],
            "hybrid_top1": hybrid_res["top1_accuracy"],
            "hybrid_top3": hybrid_res["top3_recall"],
            "test_groups": hybrid_res["n_groups"],
        },
    }
    MODEL_OUT.write_text(json.dumps(model_json, indent=2), encoding="utf-8")

    eval_report = {
        "seed": SEED,
        "split": {
            "train_groups": len(train_groups),
            "val_groups": len(val_groups),
            "test_groups": len(test_groups),
            "train_lemmas": len(train_lemmas),
            "val_lemmas": len(val_lemmas),
            "test_lemmas": len(test_lemmas),
        },
        "baselines_and_model": {
            "most_frequent_sense": mfs_res,
            "lexical_overlap_lesk": lesk_res,
            "idf_cosine": cosine_res,
            "sabaq_trained_ranker": hybrid_res,
        },
        "weights": dict(zip(FEATURE_NAMES, model_json["weights"])),
    }
    METRICS_OUT.write_text(json.dumps(eval_report, indent=2), encoding="utf-8")
    print(f"\nSaved trained model to {MODEL_OUT}")
    print(f"Saved metrics to {METRICS_OUT}")


if __name__ == "__main__":
    main()
