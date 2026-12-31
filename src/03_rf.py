"""Random Forest on per-pixel features (6 bands + 4 indices), trained on 2021.

Outputs: results/tables/accuracy_rf_raw.json (before the prior correction of 12_evaluate.py), importance_rf.json,
         results/maps/rf_{year}.tif, data/rf.joblib
"""
import json

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.inspection import permutation_importance

from common import N_PER_CLASS, SEED, evaluate, load, predict_rf, sample, write_map
from config import DATA, TAB
from importlib import import_module

FEATURES = import_module("02_prepare").FEATURES

feats, lab, blocks = load(2021)
valid = ~np.isnan(feats).any(0)
X = lambda r, c: feats[:, r, c].T

r, c = sample(lab, blocks, valid, split=0, n_per_class=N_PER_CLASS)
rf = RandomForestClassifier(n_estimators=300, max_features="sqrt", n_jobs=-1,
                            random_state=SEED, oob_score=True)
rf.fit(X(r, c), lab[r, c])
print(f"trained on {len(r)} pixels, OOB {rf.oob_score_:.4f}")
joblib.dump(rf, DATA / "rf.joblib", compress=3)

# Test: every pure labelled pixel inside the held-out test blocks
rt, ct = sample(lab, blocks, valid, split=2, n_per_class=None)
evaluate(lab[rt, ct], rf.predict(X(rt, ct)), "rf_raw")

# Permutation importance on a class-balanced test subset (2000 px per class)
rs, cs = sample(lab, blocks, valid, split=2, n_per_class=2000, seed=1)
pi = permutation_importance(rf, X(rs, cs), lab[rs, cs], scoring="f1_macro",
                            n_repeats=10, random_state=SEED, n_jobs=-1)
imp = {f: {"mean": float(m), "std": float(s)}
       for f, m, s in zip(FEATURES, pi.importances_mean, pi.importances_std)}
(TAB / "importance_rf.json").write_text(json.dumps(imp, indent=1))
print({k: round(v["mean"], 4) for k, v in sorted(imp.items(), key=lambda x: -x[1]["mean"])})

# 2021 map for the McNemar test; every other year is predicted in 09_annual.py
ok = valid & np.load(DATA / "study.npy")
write_map(predict_rf(rf, feats, ok), "rf_2021")
