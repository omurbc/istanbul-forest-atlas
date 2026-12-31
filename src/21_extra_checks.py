"""Five checks around the main numbers (results/tables/extra_checks.json).

1. Transfer in time: the map of every summer against the pure WorldCover 2021 labels of the test
   blocks. The labels are from 2021, so real land-cover change also counts as disagreement.
2. Block bootstrap: the 3 km test blocks are drawn with replacement (2,000 times) to get a 95 % interval
   for the accuracy lead of the CNN that respects the likeness of neighbouring pixels.
3. 95 % intervals (Fisher z) of the correlations with Hansen GFC; there are only 12 yearly values.
4. Lost pixels that the class map of 2026 still draws as tree cover: where they lie and what their
   spectra look like.
5. Cloud gaps and the loss year: how much of the loss of a summer had no clear view in the summer before,
   so that the clearing may be one year older."""
import importlib
import json

import numpy as np
import rasterio

from scipy import ndimage

from config import CLASSES, DATA, NODATA_CLASS, OUT, TAB, YEARS
from common import load, sample

feats, lab, blocks = load(2021)
valid = ~np.isnan(feats).any(0)
r, c = sample(lab, blocks, valid, split=2, n_per_class=None)
y = lab[r, c]
K = len(CLASSES)


def read(model, year):
    with rasterio.open(OUT / "maps" / f"{model}_{year}.tif") as s:
        return s.read(1)[r, c]


def f1s(cm):
    d = np.diagonal(cm, axis1=-2, axis2=-1).astype(float)
    return 2 * d / np.maximum(cm.sum(-1) + cm.sum(-2), 1)


res = {"n_test": int(len(y)), "by_year": {}}
for m in ("cnn", "rf"):
    res["by_year"][m] = {}
    for yr in YEARS:
        p = read(m, yr)
        ok = p != NODATA_CLASS
        res["by_year"][m][yr] = {"OA": float((p[ok] == y[ok]).mean()), "tree_PA": float((p[ok & (y == 0)] == 0).mean()),
                                 "tree_UA": float((y[ok & (p == 0)] == 0).mean())}

# block id = position in the 100 x 100 pixel (3 km) grid the split was drawn on
bid = np.unique((r // 100) * 1000 + c // 100, return_inverse=True)[1]
B = bid.max() + 1
cms = {}
for m in ("cnn", "rf"):
    p = read(m, 2021)
    p = np.where(p == NODATA_CLASS, 0, p)
    cms[m] = np.bincount(bid * K * K + y * K + p, minlength=B * K * K).reshape(B, K, K)
rng = np.random.default_rng(42)
w = np.stack([np.bincount(rng.integers(0, B, B), minlength=B) for _ in range(2000)])
boot = {m: np.tensordot(w, cms[m], 1) for m in cms}
oa = {m: np.trace(boot[m], axis1=1, axis2=2) / boot[m].sum((1, 2)) for m in cms}
mf = {m: f1s(boot[m]).mean(1) for m in cms}
ci = lambda v: [float(x) for x in np.percentile(v, [2.5, 97.5])]
res["bootstrap"] = {"blocks": int(B), "point_OA": {m: float(np.trace(cms[m].sum(0)) / cms[m].sum()) for m in cms},
                    "OA": {m: ci(oa[m]) for m in cms}, "macro_F1": {m: ci(mf[m]) for m in cms},
                    "OA_lead": ci(oa["cnn"] - oa["rf"]), "macro_F1_lead": ci(mf["cnn"] - mf["rf"])}

h = json.loads((TAB / "annual_hansen_cnn.json").read_text())
fisher = lambda q, n=12: [float(np.tanh(np.arctanh(q) + s * 1.959964 / np.sqrt(n - 3))) for s in (-1, 1)]
res["r_interval"] = {k: {"r": v, "ci95": fisher(v)} for k, v in {
    "permanent": h["pearson_r_annual_loss_vs_hansen_2014_2025"], "disturbance": h["pearson_r_disturbance_vs_hansen_2014_2025"],
    "north": h["north_zone"]["pearson_r"]}.items()}

chg = importlib.import_module("05_change")
full = lambda name: rasterio.open(OUT / "maps" / f"{name}.tif").read(1)
tree26 = chg.majority(full("cnn_2026")) == 0
lost = full("lossyear_cnn") > 0
odd = lost & tree26
stable = tree26.copy()
for yr in YEARS[:-1]:
    stable &= chg.majority(full(f"cnn_{yr}")) == 0
edge = ndimage.distance_transform_edt(tree26)
with rasterio.open(DATA / "landsat_2026.tif") as s:
    red, nir, sw2 = s.read((3, 4, 6))
ndvi, nbr = (nir - red) / (nir + red), (nir - sw2) / (nir + sw2)
res["lost_but_class_tree"] = {
    "ha": float(odd.sum() * 0.09), "share_of_loss": float(odd.sum() / lost.sum()),
    "within_two_pixels_of_other_land": float((edge[odd] < 2.5).mean()), "same_for_undisturbed_forest": float((edge[stable] < 2.5).mean()),
    "ndvi_2026": float(np.nanmedian(ndvi[odd])), "ndvi_2026_undisturbed": float(np.nanmedian(ndvi[stable])), "ndvi_2026_other_loss": float(np.nanmedian(ndvi[lost & ~tree26])),
    "nbr_2026": float(np.nanmedian(nbr[odd])), "nbr_2026_undisturbed": float(np.nanmedian(nbr[stable]))}
print(json.dumps(res["lost_but_class_tree"], indent=1))

ly = full("lossyear_cnn")
res["no_clear_view_the_summer_before"] = {}
for yr in range(2014, 2026):
    with rasterio.open(DATA / f"landsat_{yr - 1}.tif") as s:
        gap = np.isnan(s.read(4) + s.read(6))[ly == yr]
    res["no_clear_view_the_summer_before"][yr] = {"ha": float(gap.sum() * 0.09), "share": float(gap.mean())}
print(json.dumps(res["no_clear_view_the_summer_before"]))
(TAB / "extra_checks.json").write_text(json.dumps(res, indent=1))
print(json.dumps(res["bootstrap"], indent=1), json.dumps(res["r_interval"], indent=1))
for yr in YEARS:
    a, b = res["by_year"]["cnn"][yr], res["by_year"]["rf"][yr]
    print(yr, *(f"{v:.3f}" for v in (*a.values(), *b.values())))
