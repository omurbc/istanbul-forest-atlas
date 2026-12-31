"""Helpers shared by the RF and CNN scripts: sampling, metrics, writing maps."""
import json

import numpy as np
import rasterio
from sklearn.metrics import cohen_kappa_score, confusion_matrix

from config import CLASSES, DATA, NODATA_CLASS, OUT, TAB

N_PER_CLASS = 15000  # training pixels per class (same set for RF and CNN)
SEED = 42


def load(year=2021):
    feats = np.load(DATA / f"feat_{year}.npy")
    with rasterio.open(DATA / "labels_30m.tif") as src:
        lab = src.read(1)
    blocks = np.load(DATA / "blocks.npy")
    return feats, lab, blocks


def sample(lab, blocks, valid, split, n_per_class, seed=SEED):
    """Row/col indices of up to n_per_class labelled pixels per class in one split."""
    rng = np.random.default_rng(seed)
    rows, cols = [], []
    for c in range(len(CLASSES)):
        r, k = np.nonzero((lab == c) & (blocks == split) & valid)
        if n_per_class and len(r) > n_per_class:
            pick = rng.choice(len(r), n_per_class, replace=False)
            r, k = r[pick], k[pick]
        rows.append(r)
        cols.append(k)
    return np.concatenate(rows), np.concatenate(cols)


def prior_weights():
    """Prior correction (Saerens et al. 2002): the models are trained on a balanced sample, so
    their posteriors are rescaled by (class share in the training blocks) / (1 / number of classes)."""
    return np.load(DATA / "class_prior.npy") * len(CLASSES)


def predict_rf(rf, f, ok, chunk=1_000_000):
    """Prior-corrected RF prediction for the valid pixels of a (10, H, W) stack, in chunks."""
    w = prior_weights()
    idx = np.flatnonzero(ok)
    out = np.full(ok.size, NODATA_CLASS, np.uint8)
    flat = f.reshape(f.shape[0], -1)
    for i in range(0, idx.size, chunk):
        j = idx[i:i + chunk]
        out[j] = (rf.predict_proba(flat[:, j].T) * w).argmax(1)
    return out.reshape(ok.shape)


def evaluate(y_true, y_pred, name):
    """Confusion matrix (rows = reference, columns = prediction) and accuracy measures."""
    k = len(CLASSES)
    cm = confusion_matrix(y_true, y_pred, labels=range(k))
    diag = np.diag(cm).astype(float)
    pa = diag / cm.sum(1)  # producer's accuracy (recall)
    ua = diag / np.maximum(cm.sum(0), 1)  # user's accuracy (precision)
    f1 = 2 * pa * ua / np.maximum(pa + ua, 1e-9)
    res = {
        "model": name,
        "n_test": int(cm.sum()),
        "OA": float(diag.sum() / cm.sum()),
        "kappa": float(cohen_kappa_score(y_true, y_pred, labels=range(k))),
        "macro_F1": float(f1.mean()),
        "per_class": {c: {"PA": float(pa[i]), "UA": float(ua[i]), "F1": float(f1[i])}
                      for i, c in enumerate(CLASSES)},
        "confusion": cm.tolist(),
    }
    TAB.mkdir(parents=True, exist_ok=True)
    (TAB / f"accuracy_{name}.json").write_text(json.dumps(res, indent=1))
    print(f"{name}: OA {res['OA']:.4f}  kappa {res['kappa']:.4f}  macro-F1 {res['macro_F1']:.4f}")
    for c, v in res["per_class"].items():
        print(f"   {c:12s} PA {v['PA']:.3f} UA {v['UA']:.3f} F1 {v['F1']:.3f}")
    return res


def write_map(arr, name):
    """Class map to GeoTIFF; sea and land outside the province are written as NoData."""
    (OUT / "maps").mkdir(parents=True, exist_ok=True)
    arr = np.where(np.load(DATA / "study.npy"), arr, NODATA_CLASS)
    with rasterio.open(DATA / "labels_30m.tif") as ref:
        p = ref.profile
    p.update(dtype="uint8", nodata=NODATA_CLASS, count=1)
    with rasterio.open(OUT / "maps" / f"{name}.tif", "w", **p) as dst:
        dst.write(arr.astype(np.uint8), 1)
