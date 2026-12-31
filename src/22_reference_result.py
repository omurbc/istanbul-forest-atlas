"""Result of a reference sample: the readings of two vision-language models that did not see the map (reader_a.csv,
reader_b.csv), the settled labels of the pixels on which they differ (SETTLED,
a third model reading on enlarged chips before the strata were opened; P161 of the development sample afterwards, it is no loss
in either reading) and the error-adjusted area of permanent loss with its 95 % interval (stratified
estimator of Olofsson et al. 2014).

Sample 1 is the development sample: drawn from the map of an earlier rule (lossyear_classes_fall.tif, written by
09_annual.py) and used to develop the final rule. Sample 2 is the accuracy sample, drawn from the final map.

Run: python 22_reference_result.py 1|2
Outputs: final_labels.csv and result.json in results/reference/development_sample or accuracy_sample"""
import importlib
import json
import sys

import numpy as np
import pandas as pd

from config import DATA, NODATA_CLASS, OUT, YEARS

S = int(sys.argv[1])
SETTLED = {1: """P008 other other;P011 tree other 2015;P021 other other;P039 tree other 2015;P044 tree other 2026
P045 tree tree never;P161 other other;P049 tree other 2017;P059 other other;P063 tree other 2017;P065 tree other 2023;P080 tree tree 2017
P089 tree tree never;P096 tree tree never;P101 tree tree 2019;P102 tree tree 2019;P110 tree tree 2015;P117 other other
P119 other other;P127 tree tree never;P131 tree tree 2015;P133 other other;P144 tree other 2015;P151 tree tree never
P152 tree other 2015;P155 other other;P165 tree other 2019;P168 tree tree 2021;P180 other other;P181 other other
P193 other other;P208 other other;P223 other tree;P224 tree other 2026;P228 tree other 2026;P235 tree other 2026""",
           2: """Q013 other tree;Q015 other other;Q035 tree other 2017;Q056 other tree;Q057 other other;Q081 other other;Q087 tree tree never
Q092 tree tree never;Q096 other other;Q101 tree other 2019;Q102 tree tree never;Q107 other tree;Q110 tree tree 2019;Q124 tree other 2019
Q129 other other;Q130 tree other 2015;Q131 tree other 2019;Q138 other other;Q139 tree tree never;Q153 tree tree never;Q159 tree other 2015
Q171 tree other 2023;Q181 other tree;Q192 tree tree never;Q195 tree other 2017;Q196 tree other 2025;Q198 tree tree never;Q205 other other
Q206 tree other 2019;Q227 tree other 2025;Q228 tree tree never;Q233 tree other 2017;Q235 tree tree never;Q236 tree tree 2017"""}[S]
REF, MAP = (OUT / "reference" / "development_sample", "lossyear_classes_fall") if S == 1 else (OUT / "reference" / "accuracy_sample", "lossyear_cnn")

pts = pd.read_csv(REF / "points.csv").set_index("id")
W = {k: v["ha"] for k, v in json.loads((REF / "strata.json").read_text()).items()}
rd = {r: pd.read_csv(REF / f"reader_{r}.csv", dtype=str, keep_default_na=False).set_index("id").loc[pts.index] for r in "ab"}
a, b = rd["a"], rd["b"]
same = (a.cover_2013 == b.cover_2013) & (a.cover_2026 == b.cover_2026)
final = a[["cover_2013", "cover_2026", "trees_gone_by"]].copy()
final["source"] = np.where(same, "both readers", "settled")
final.loc[same & (a.trees_gone_by != b.trees_gone_by), "trees_gone_by"] = ""  # the readers agree on the change but not on its date
settled = [s.split() for s in SETTLED.replace("\n", ";").split(";") if s]
assert sorted(s[0] for s in settled) == sorted(final.index[~same])
for i, *v in settled:
    final.loc[i, ["cover_2013", "cover_2026", "trees_gone_by"]] = v + [""] * (3 - len(v))
final["stratum"] = pts.stratum
final.join(pts[["lon", "lat"]]).to_csv(REF / "final_labels.csv")


def estimate(t):
    loss = (t.cover_2013 == "tree") & (t.cover_2026 == "other")
    p = {k: loss[pts.stratum == k].mean() for k in W}
    n = pts.stratum.value_counts()
    area = {k: W[k] * p[k] for k in W}
    se = np.sqrt(sum(W[k] ** 2 * p[k] * (1 - p[k]) / (n[k] - 1) for k in W))
    tot = sum(area.values())
    q = p["A"]
    v = {k: W[k] ** 2 * p[k] * (1 - p[k]) / (n[k] - 1) for k in W}
    rest = tot - area["A"]
    pa_se = np.sqrt((rest ** 2 * v["A"] + area["A"] ** 2 * (sum(v.values()) - v["A"])) / tot ** 4)  # delta method for A / (A + rest)
    return {"loss_found": {k: [int(loss[pts.stratum == k].sum()), int(n[k])] for k in W}, "users_accuracy": q,
            "users_accuracy_ci": 1.96 * float(np.sqrt(q * (1 - q) / (n["A"] - 1))), "loss_ha": tot, "ci_ha": 1.96 * float(se),
            "producers_accuracy": area["A"] / tot, "producers_accuracy_ci": 1.96 * float(pa_se), "tree_2013": {k: float((t.cover_2013[pts.stratum == k] == "tree").mean()) for k in W},
            "table": {k: (t.cover_2013 + ">" + t.cover_2026)[pts.stratum == k].value_counts().to_dict() for k in W}}


L = lambda t: (t.cover_2013 == "tree") & (t.cover_2026 == "other")
la, lb = L(a), L(b)
po, pe = (la == lb).mean(), la.mean() * lb.mean() + (1 - la.mean()) * (1 - lb.mean())
res = {"n": len(final), "agree_loss": po, "kappa_loss": (po - pe) / (1 - pe), "agree_all": float(same.mean()), "settled": int((~same).sum()),
       "final": estimate(final), "reader_a": estimate(a), "reader_b": estimate(b)}
import rasterio
with rasterio.open(OUT / "maps" / f"{MAP}.tif") as s:
    ly = s.read(1)
m = final[(final.stratum == "A") & L(final) & final.trees_gone_by.str.isdigit()]
chips = [2013, 2015, 2017, 2019, 2021, 2023, 2026] if S == 1 else [2013, 2015, 2017, 2019, 2021, 2023, 2025, 2026]
y = np.array([ly[pts.row[i], pts.col[i]] for i in m.index]).astype(int)
y = np.where(y < 100, y + 2000, y)
g = m.trees_gone_by.astype(int).values
prev = np.array([max(c for c in chips if c < k) for k in g])
res["timing"] = {"n": len(m), "inside_interval": float(((y > prev) & (y <= g)).mean()), "within_one_year": float(((y >= prev) & (y <= g + 1)).mean())}
if S == 2:  # losses of the disturbance stratum that the map leaves out: is their NBR back in the range of undisturbed forest in 2026?
    prep, chg = importlib.import_module("02_prepare"), importlib.import_module("05_change")
    band = lambda f, b=1: rasterio.open(f).read(b)
    maps = [chg.majority(band(OUT / "maps" / f"cnn_{t}.tif")) for t in YEARS]  # cloud gaps filled as in 09_annual.py
    for t in range(1, len(maps)):
        maps[t] = np.where(maps[t] == NODATA_CLASS, maps[t - 1], maps[t])
    for t in range(len(maps) - 2, -1, -1):
        maps[t] = np.where(maps[t] == NODATA_CLASS, maps[t + 1], maps[t])
    stable = np.logical_and.reduce([m == 0 for m in maps])
    nbr = prep.nd(*(np.clip(band(DATA / f"landsat_{YEARS[-1]}.tif", b), 0, 1) for b in (4, 6)))
    r = nbr[pts.row, pts.col] - np.nanmedian(nbr[stable])
    limit = np.nanpercentile(nbr[stable] - np.nanmedian(nbr[stable]), 5)
    missed = ((final.stratum == "B") & L(final)).values
    res["missed_disturbance"] = {"nbr_back_in_range_2026": int((r[missed] >= limit).sum()), "n": int(missed.sum()), "limit_2026": float(limit)}
(REF / "result.json").write_text(json.dumps(res, indent=1, default=float))
print(json.dumps(res, indent=1, default=float))
