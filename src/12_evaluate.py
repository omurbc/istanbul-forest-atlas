"""Prior-corrected accuracy on the held-out test blocks (final numbers in accuracy_{rf,cnn}.json).

The class shares of the training blocks are the prior (data/class_prior.npy); posteriors of both
models are multiplied by prior / (1/6) before the argmax (Saerens et al. 2002). Raw, uncorrected
numbers from 03_rf.py and 04_cnn.py are kept as accuracy_{rf,cnn}_raw.json."""
import json, joblib, numpy as np, torch
from common import load, sample, evaluate
from config import DATA, CLASSES
feats, lab, blocks = load(2021)
valid = ~np.isnan(feats).any(0)
tr_r, tr_c = sample(lab, blocks, valid, split=0, n_per_class=None)
prior = np.bincount(lab[tr_r, tr_c], minlength=6) / len(tr_r)   # class mix in the training blocks
print("true prior", prior.round(4))
te_r, te_c = sample(lab, blocks, valid, split=2, n_per_class=None)
y = lab[te_r, te_c]
rf = joblib.load(DATA / "rf.joblib")
p_rf = rf.predict_proba(feats[:, te_r, te_c].T)
ns = {}; exec(open("04_cnn.py").read().split("feats, lab, blocks = load(2021)")[0], ns)
net = ns["PatchCNN"](10, 6).to(ns["dev"]); net.load_state_dict(torch.load(DATA / "cnn.pt", map_location=ns["dev"])); net.eval()
mu, sd = np.load(DATA / "cnn_norm.npy"); H = 4
z = np.pad(np.nan_to_num((feats - mu[:, None, None]) / sd[:, None, None]).astype(np.float32), ((0, 0), (H, H), (H, H)), mode="reflect")
idx = np.arange(-H, H + 1); out = []
with torch.no_grad():
    for i in range(0, len(te_r), 20000):
        r, c = te_r[i:i+20000], te_c[i:i+20000]
        x = z[:, (r[:, None] + idx)[:, :, None] + H, (c[:, None] + idx)[:, None, :] + H].transpose(1, 0, 2, 3)
        out.append(torch.softmax(net(torch.from_numpy(np.ascontiguousarray(x)).to(ns["dev"]))[:, :, 0, 0], 1).cpu().numpy())
p_cnn = np.concatenate(out)
w = prior / (1 / 6)
np.save(DATA / "class_prior.npy", prior)
for name, p in (("rf", p_rf), ("cnn", p_cnn)):
    evaluate(y, (p * w).argmax(1), name)
