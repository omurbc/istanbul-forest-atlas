"""What the two classifiers rely on (results/tables/importance_bands.json).

One Landsat band at a time is shuffled between the samples and the four indices are recomputed from
the shuffled band, so an index cannot give the lost information back. The CNN gets the whole 9 x 9
patch of that band from another sample. Same class-balanced test subset for both models
(2,000 pixels per class, 10 repeats); measure: fall of macro-F1.
Second question: what the CNN gains from the neighbourhood. Its 9 x 9 patch is replaced by copies of
the centre pixel."""
import json

import joblib
import numpy as np
import torch
from sklearn.metrics import f1_score

from common import load, sample
from config import BANDS, DATA, TAB
from importlib import import_module

nd = import_module("02_prepare").nd
H, REPEATS = 4, 10
feats, lab, blocks = load(2021)
valid = ~np.isnan(feats).any(0)
r, c = sample(lab, blocks, valid, split=2, n_per_class=2000, seed=1)
y = lab[r, c]
bands = np.pad(np.nan_to_num(feats[:6]), ((0, 0), (H, H), (H, H)), mode="reflect")
idx = np.arange(-H, H + 1)
P = bands[:, (r[:, None] + idx)[:, :, None] + H, (c[:, None] + idx)[:, None, :] + H].transpose(1, 0, 2, 3)


def stack(p):
    """Six bands -> ten features, same formulas as in 02_prepare.py."""
    _, green, red, nir, sw1, sw2 = p.transpose(1, 0, 2, 3)
    return np.concatenate([p, np.stack([nd(nir, red), nd(sw1, nir), nd(green, sw1), nd(nir, sw2)], 1)], 1).astype(np.float32)


ns = {}
exec(open("04_cnn.py").read().split("feats, lab, blocks = load(2021)")[0], ns)
dev = ns["dev"]
net = ns["PatchCNN"](10, 6).to(dev)
net.load_state_dict(torch.load(DATA / "cnn.pt", map_location=dev))
net.eval()
mu, sd = (a[None, :, None, None].astype(np.float32) for a in np.load(DATA / "cnn_norm.npy"))
rf = joblib.load(DATA / "rf.joblib")


def cnn(f):
    with torch.no_grad():
        return torch.cat([net(torch.from_numpy(((f[i:i + 4096] - mu) / sd).astype(np.float32)).to(dev))[:, :, 0, 0].argmax(1).cpu()
                          for i in range(0, len(f), 4096)]).numpy()


models = {"cnn": cnn, "rf": lambda f: rf.predict(f[:, :, H, H])}
score = lambda pred: f1_score(y, pred, average="macro")
base = {m: score(p(stack(P))) for m, p in models.items()}
res = {"n": int(len(y)), "macro_F1": base, "drop": {m: {} for m in models}}
rng = np.random.default_rng(42)
for b, name in enumerate(BANDS):
    d = {m: [] for m in models}
    for _ in range(REPEATS):
        q = P.copy()
        q[:, b] = P[rng.permutation(len(y)), b]
        f = stack(q)
        for m, p in models.items():
            d[m].append(base[m] - score(p(f)))
    for m in models:
        res["drop"][m][name] = {"mean": float(np.mean(d[m])), "sd": float(np.std(d[m]))}
    print(name, {m: round(res["drop"][m][name]["mean"], 3) for m in models}, flush=True)
centre = np.broadcast_to(P[:, :, H:H + 1, H:H + 1], P.shape).copy()
pc = cnn(stack(centre))
res["cnn_without_neighbourhood"] = float(score(pc))
full = cnn(stack(P))
f1c = lambda p: [round(float(v), 3) for v in f1_score(y, p, average=None)]
res["cnn_f1_by_class"] = {"patch": f1c(full), "centre_only": f1c(pc)}
(TAB / "importance_bands.json").write_text(json.dumps(res, indent=1))
print(json.dumps(res, indent=0)[:1500])
