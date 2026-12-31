"""First screen of the site: the province cut out of the Landsat composite of 2026, and its loss years.

site/data/province.webp, province_s.webp   true colour, sea and neighbours transparent
site/data/province_loss.png                loss year - 2013 (0 = none) on a 120 m grid of the same frame
"""
import json

import numpy as np
import rasterio
from PIL import Image
from rasterio import features
from rasterio.warp import transform, transform_geom

from config import DATA, OUT, PROVINCE, ROOT

WEB = ROOT / "site" / "data"
R0, R1, C0, C1 = 136, 3076, 32, 5632  # province with a small margin, in 30 m pixels
LO, HI, GAMMA, SAT = (.014, .022, .013), (.215, .205, .178), 1.6, 1.06


def shrink(x, k):
    h, w = x.shape[0] // k, x.shape[1] // k
    return x[:h * k, :w * k].reshape(h, k, w, k).mean((1, 3))


with rasterio.open(DATA / "landsat_2026.tif") as s:
    T, crs, shape = s.transform, s.crs, s.shape
    rgb = np.nan_to_num(s.read([3, 2, 1], window=((R0, R1), (C0, C1))).astype("f4"))
prov = json.load(open(PROVINCE))
land = features.rasterize([(transform_geom("EPSG:4326", crs, f["geometry"]), 1) for f in prov["features"]], out_shape=shape, transform=T, dtype="uint8").astype(bool)
land = (land & ~np.load(DATA / "sea.npy"))[R0:R1, C0:C1]

a = shrink(land.astype("f4"), 2)
x = np.stack([shrink(b * land, 2) / np.maximum(a, 1e-6) for b in rgb])
x = np.stack([np.clip((b - l) / (h - l), 0, 1) for b, l, h in zip(x, LO, HI)]) ** (1 / GAMMA)
grey = (x * np.array([.3, .59, .11])[:, None, None]).sum(0)
x = np.clip(grey + (x - grey) * SAT, 0, 1)
im = Image.fromarray((np.concatenate([x, a[None]]).transpose(1, 2, 0) * 255).round().astype("u1"))
im.save(WEB / "province.webp", quality=74, alpha_quality=90, method=6)
im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(WEB / "province_s.webp", quality=78, alpha_quality=90, method=6)

with rasterio.open(OUT / "maps" / "lossyear_cnn.tif") as s:
    y = s.read(1)[R0:R1, C0:C1].astype(int)
years = sorted(set(np.unique(y)) - {0, 255})
print("loss years in the raster", years)
share = np.stack([shrink((y == v).astype("f4"), 4) for v in years])
top, any_ = share.argmax(0), share.sum(0) >= 3 / 16  # patches of two or three pixels stay visible
idx = np.where(any_, np.array(years)[top] % 100 - 13, 0).astype("u1")
Image.fromarray(idx).convert("RGB").save(WEB / "province_loss.png", optimize=True)  # three equal bands: Safari changes the values of a grey picture


def frac(lon, lat):
    e, n = transform("EPSG:4326", crs, [lon], [lat])
    c, r = ~T * (e[0], n[0])
    return round((c - C0) / (C1 - C0), 4), round((r - R0) / (R1 - R0), 4)


print("size", im.size, "ratio", round(im.width / im.height, 4))
for n, p in {"airport": (28.742, 41.262), "bridge": (29.1115, 41.2025), "motorway west": (28.33, 41.19), "motorway east": (29.27, 41.17)}.items():
    print(n, frac(*p))

# one real pixel for the method section: its NBR in every summer against the limit of undisturbed forest
import gzip

meta = json.load(open(WEB / "meta.json"))
W, H, B, N = meta["width"], meta["height"], meta["bytes_per_pixel"], len(meta["years"])
traj = np.frombuffer(gzip.open(WEB / "traj.bin.gz").read(), "u1").reshape(H, W, B)
nbr = np.frombuffer(gzip.open(WEB / "nbr.bin.gz").read(), "i1").reshape(-1, N)
cleared, loss = traj[..., (N + 1) // 2 + 2] > 0, traj[..., (N + 1) // 2]
order = np.cumsum(cleared.ravel()) - 1
x, y = (np.radians([28.742]) * 6378137)[0], 6378137 * np.log(np.tan(np.pi / 4 + np.radians(41.262) / 2))
r, c = int((meta["y1"] - y) / meta["res"]), int((x - meta["x0"]) / meta["res"])
rows, cols = np.nonzero(loss == 16)  # lost in 2016, every summer seen, the nearest one to the middle of the airport
full = [(abs(i - r) + abs(j - c), i, j) for i, j in zip(rows, cols) if abs(i - r) + abs(j - c) < 40 and (nbr[order[i * W + j]] != -128).all()]
_, i, j = min(full)
lon = np.degrees((meta["x0"] + (j + .5) * meta["res"]) / 6378137)
lat = np.degrees(2 * np.arctan(np.exp((meta["y1"] - (i + .5) * meta["res"]) / 6378137)) - np.pi / 2)
example = {"lon": round(float(lon), 5), "lat": round(float(lat), 5), "lost": 2016, "nbr": [round(int(v) / 100, 2) for v in nbr[order[i * W + j]]]}
json.dump(example, open(WEB / "example.json", "w"))
print("example", example)
