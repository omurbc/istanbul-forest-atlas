"""Patch-based CNN (9 x 9 pixel context, 270 m) trained on the same pixels as the RF.

Four valid 3x3 convolutions shrink a 9x9 patch to 1x1, so the same network runs
fully convolutionally over a whole image and returns one class per pixel.
Outputs: results/tables/accuracy_cnn_raw.json (before the prior correction of 12_evaluate.py),
         results/maps/cnn_2021.tif, data/cnn.pt
"""
import json

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from common import N_PER_CLASS, SEED, evaluate, load, sample, write_map
from config import CLASSES, DATA, NODATA_CLASS, TAB

PATCH, HALF = 9, 4
EPOCHS, BATCH, LR = 40, 512, 1e-3
dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
torch.manual_seed(SEED)
np.random.seed(SEED)


class PatchCNN(nn.Module):
    def __init__(self, cin, k):
        super().__init__()
        ch = [cin, 32, 64, 64, 128]
        self.convs = nn.ModuleList(nn.Conv2d(a, b, 3) for a, b in zip(ch[:-1], ch[1:]))
        self.bns = nn.ModuleList(nn.BatchNorm2d(b) for b in ch[1:])
        self.drop = nn.Dropout2d(0.3)
        self.head = nn.Conv2d(128, k, 1)

    def forward(self, x):
        for conv, bn in zip(self.convs, self.bns):
            x = F.relu(bn(conv(x)))
        return self.head(self.drop(x))


feats, lab, blocks = load(2021)
valid = ~np.isnan(feats).any(0)
mu = np.nanmean(feats[:, valid & (blocks == 0)], axis=1)
sd = np.nanstd(feats[:, valid & (blocks == 0)], axis=1)
np.save(DATA / "cnn_norm.npy", np.stack([mu, sd]))


def norm_pad(f):
    z = (f - mu[:, None, None]) / sd[:, None, None]
    z = np.nan_to_num(z, nan=0.0).astype(np.float32)
    return np.pad(z, ((0, 0), (HALF, HALF), (HALF, HALF)), mode="reflect")


Z = norm_pad(feats)


def patches(r, c):
    idx = np.arange(-HALF, HALF + 1)
    return Z[:, (r[:, None] + idx)[:, :, None] + HALF, (c[:, None] + idx)[:, None, :] + HALF] \
        .transpose(1, 0, 2, 3)


tr_r, tr_c = sample(lab, blocks, valid, split=0, n_per_class=N_PER_CLASS)
va_r, va_c = sample(lab, blocks, valid, split=1, n_per_class=3000, seed=7)
Xtr, ytr = torch.from_numpy(patches(tr_r, tr_c)), torch.from_numpy(lab[tr_r, tr_c].astype(np.int64))
Xva, yva = torch.from_numpy(patches(va_r, va_c)).to(dev), lab[va_r, va_c]

net = PatchCNN(Z.shape[0], len(CLASSES)).to(dev)
opt = torch.optim.AdamW(net.parameters(), lr=LR, weight_decay=1e-4)
sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, EPOCHS)
best, history = -1, []


def predict_patches(x):
    net.eval()
    with torch.no_grad():
        return torch.cat([net(x[i:i + 4096]).argmax(1).flatten().cpu()
                          for i in range(0, len(x), 4096)]).numpy()


for ep in range(EPOCHS):
    net.train()
    perm = torch.randperm(len(Xtr))
    loss_sum = 0.0
    for i in range(0, len(perm), BATCH):
        b = perm[i:i + BATCH]
        x = Xtr[b]
        k = int(torch.randint(4, (1,)))  # rotation / flip augmentation
        x = torch.rot90(x, k, (2, 3))
        if torch.rand(1) < 0.5:
            x = torch.flip(x, (3,))
        x, y = x.contiguous().to(dev), ytr[b].to(dev)
        loss = F.cross_entropy(net(x)[:, :, 0, 0], y)
        opt.zero_grad()
        loss.backward()
        opt.step()
        loss_sum += loss.item() * len(b)
    sched.step()
    pv = predict_patches(Xva)
    f1 = np.mean([2 * ((pv == c) & (yva == c)).sum() / max((pv == c).sum() + (yva == c).sum(), 1)
                  for c in range(len(CLASSES))])
    history.append({"epoch": ep + 1, "loss": loss_sum / len(perm), "val_macro_F1": float(f1)})
    print(f"epoch {ep + 1:2d} loss {loss_sum / len(perm):.4f} val macro-F1 {f1:.4f}")
    if f1 > best:
        best = f1
        torch.save(net.state_dict(), DATA / "cnn.pt")
(TAB / "cnn_history.json").write_text(json.dumps(history, indent=1))
net.load_state_dict(torch.load(DATA / "cnn.pt"))


def predict_image(f):
    """Fully convolutional inference in row strips."""
    z = torch.from_numpy(norm_pad(f))
    h = f.shape[1]
    out = np.empty(f.shape[1:], np.uint8)
    net.eval()
    with torch.no_grad():
        for y0 in range(0, h, 200):
            y1 = min(y0 + 200, h)
            x = z[None, :, y0:y1 + 2 * HALF].to(dev)
            out[y0:y1] = net(x).argmax(1)[0].cpu().numpy()
    return out


# Test: same held-out pixels as the RF
pred21 = predict_image(feats)
te_r, te_c = sample(lab, blocks, valid, split=2, n_per_class=None)
evaluate(lab[te_r, te_c], pred21[te_r, te_c], "cnn_raw")

# 2021 map for the McNemar test; every other year is predicted in 09_annual.py
write_map(np.where(valid, pred21, NODATA_CLASS), "cnn_2021")
