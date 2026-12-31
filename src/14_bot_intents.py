"""Intent classifier of the GeoChatBot: character n-grams, words and bilingual concepts in a multinomial
logistic regression. A turn that follows another one also carries the intent of the turn before.
Reads data/bot/train_*.jsonl (single questions) and conv_*.jsonl (conversations), extracts the features with
the page's own code (bot_mask.mjs), writes five held-out folds for bot_rules_cv.mjs and site/assets/intents.json
with weights quantised to 8 bits. --cv-only skips the export."""
import base64, collections, json, math, subprocess, sys
import numpy as np
from joblib import Parallel, delayed
from scipy.sparse import csr_matrix
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold
from config import OUT

ROOT = OUT.parent
MASKED = OUT / "chatbot" / "masked.json"
FOLDS = OUT / "chatbot" / "folds"  # held-out folds for bot_rules_cv.mjs, which adds the page's rules on top
N_FEATURES, C = 9000, 20.0


def matrix(docs, vocab, idf):
    r, c, v = [], [], []
    for i, d in enumerate(docs):
        row = [(vocab[k], (1 + math.log(n)) * idf[vocab[k]]) for k, n in d.items() if k in vocab]
        norm = math.sqrt(sum(x * x for _, x in row)) or 1
        for j, x in row:
            r.append(i); c.append(j); v.append(x / norm)
    return csr_matrix((v, (r, c)), shape=(len(docs), len(vocab)))


def fit(docs, y, k=N_FEATURES):
    df = collections.Counter(t for d in docs for t in d)
    vocab = {t: i for i, t in enumerate(sorted(t for t, n in df.items() if n >= 2))}
    idf = np.array([math.log((1 + len(docs)) / (1 + df[t])) + 1 for t in vocab])
    m = LogisticRegression(C=C, max_iter=400).fit(matrix(docs, vocab, idf), y)
    if k and len(vocab) > k:  # keep the terms with the largest weights, then fit again
        keep = np.sort(np.argsort(-np.abs(m.coef_).max(0))[:k])
        names = list(vocab)
        vocab = {names[j]: i for i, j in enumerate(keep)}
        idf = idf[keep]
        m = LogisticRegression(C=C, max_iter=400).fit(matrix(docs, vocab, idf), y)
    return vocab, idf, m


def lexicon(rows):
    """Words that tell the two languages apart: seen at least twice and ten times as often in one of them."""
    n = {"tr": collections.Counter(), "en": collections.Counter()}
    for r in rows:
        n[r["lang"]].update({w for w in r["masked"].split() if w not in ("xplace", "xyear", "xcity") and not any(c.isdigit() for c in w)})
    return {a: " ".join(sorted(w for w, c in n[a].items() if c >= 2 and c >= 10 * n[b][w])) for a, b in (("tr", "en"), ("en", "tr"))}


def export(model, words, rows):
    vocab, idf, m = model
    scale = np.abs(m.coef_).max(1) / 127
    q = np.rint(m.coef_ / scale[:, None]).astype(np.int8)
    return {"labels": list(m.classes_), "vocab": list(vocab), "idf": [round(float(x), 3) for x in idf], "scale": [round(float(x), 7) for x in scale],
            "bias": [round(float(x), 4) for x in m.intercept_], "weights": base64.b64encode(q.tobytes()).decode(), "words": words, "lang": lexicon(rows)}


def main():
    files = sorted(str(p) for p in (ROOT / "data" / "bot").glob("*.jsonl"))
    if "--masked" not in sys.argv:
        subprocess.run(["node", str(ROOT / "src" / "bot_mask.mjs"), str(MASKED), *files], check=True)
    d = json.loads(MASKED.read_text())
    seen, rows = set(), []
    for r in d["rows"]:
        k = (r["masked"], r["intent"])
        if r.get("conv") is not None or (k not in seen and r["masked"]):
            seen.add(k); rows.append(r)
    docs, y = [r["f"] for r in rows], np.array([r["intent"] for r in rows])
    single = np.array([r.get("conv") is None for r in rows])
    print(single.sum(), "distinct single questions,", (~single).sum(), "turns of conversations")

    # folds: single questions by label, conversations as a whole
    fold = np.empty(len(rows), int)
    idx = np.flatnonzero(single)
    for k, (_, b) in enumerate(StratifiedKFold(5, shuffle=True, random_state=0).split(idx, y[idx])):
        fold[idx[b]] = k
    of = np.random.default_rng(0).permutation(1 + max(r.get("conv") or 0 for r in rows)) % 5
    for i in np.flatnonzero(~single):
        fold[i] = of[rows[i]["conv"]]

    def one(k):
        a, b = np.flatnonzero(fold != k), np.flatnonzero(fold == k)
        model = export(fit([docs[i] for i in a], y[a]), d["words"], [rows[i] for i in a])
        held = [{c: rows[i].get(c) for c in ("q", "intent", "lang", "conv", "turn", "want")} for i in b]
        (FOLDS / f"bot_fold_{k}.json").write_text(json.dumps({"model": model, "rows": held}, ensure_ascii=False))

    FOLDS.mkdir(exist_ok=True)
    Parallel(5)(delayed(one)(k) for k in range(5))
    if "--cv-only" in sys.argv:
        return
    out = export(fit(docs, y), d["words"], rows)
    p = ROOT / "site" / "assets" / "intents.json"
    p.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("wrote", p.name, p.stat().st_size // 1024, "KB,", len(out["vocab"]), "features")


if __name__ == "__main__":
    main()
