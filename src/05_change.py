"""Change analysis 2013 -> 2021 -> 2026 and comparison with Hansen GFC v1.13.

Outputs (results/tables): change_{model}.json, hotspots_{model}.csv, hansen_yearly.csv
        (results/maps):   change_{model}_2013_2026.tif
"""
import json

import numpy as np
import pandas as pd
import rasterio
from pyproj import Transformer
from scipy import ndimage

from config import CLASSES, CRS, DATA, NODATA_CLASS, OUT, TAB

HA = 0.09  # one 30 m pixel in hectares
MMU = 5  # minimum mapping unit for change patches, pixels (0.45 ha)
TREE = 0
K = len(CLASSES)


def majority(m):
    """3x3 majority filter on a class map (NoData kept)."""
    counts = np.stack([ndimage.uniform_filter((m == c).astype(np.float32), 3) for c in range(K)])
    out = counts.argmax(0).astype(np.uint8)
    out[m == NODATA_CLASS] = NODATA_CLASS
    return out


def sieve(mask):
    lab, n = ndimage.label(mask, structure=np.ones((3, 3)))
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool)
    keep[1:] = sizes >= MMU
    return keep[lab]


def read(name):
    with rasterio.open(OUT / "maps" / f"{name}.tif") as s:
        return s.read(1), s.profile


def from_to(a, b, ok):
    m = np.zeros((K, K))
    np.add.at(m, (a[ok], b[ok]), 1)
    return (m * HA).round(1)


def run(model):
    maps = {y: majority(read(f"{model}_{y}")[0]) for y in (2013, 2021, 2026)}
    prof = read(f"{model}_2013")[1]
    ok = np.logical_and.reduce([m != NODATA_CLASS for m in maps.values()])
    a, b = maps[2013], maps[2026]

    loss = sieve(ok & (a == TREE) & (b != TREE))
    gain = sieve(ok & (a != TREE) & (b == TREE))
    res = {"model": model, "valid_share": float(ok.mean()),
           "area_ha": {str(y): {c: float(((m == i) & ok).sum() * HA) for i, c in enumerate(CLASSES)}
                       for y, m in maps.items()},
           "from_to_2013_2026_ha": from_to(a, b, ok).tolist(),
           "tree_loss_ha": float(loss.sum() * HA), "tree_gain_ha": float(gain.sum() * HA),
           "tree_loss_to_ha": {c: float((loss & (b == i)).sum() * HA) for i, c in enumerate(CLASSES)}}
    for y0, y1 in ((2013, 2021), (2021, 2026)):
        l = sieve(ok & (maps[y0] == TREE) & (maps[y1] != TREE))
        res[f"tree_loss_{y0}_{y1}_ha"] = float(l.sum() * HA)

    # Hansen GFC v1.13: loss 2014-2025 inside its tree cover 2000 >= 30 % mask
    with rasterio.open(DATA / "hansen.tif") as s:
        lossyear, tc2000, datamask = s.read()
    land = ok & (datamask == 1)
    h_loss = land & (tc2000 >= 30) & (lossyear >= 14) & (lossyear <= 25)
    ours = loss & land
    grow = lambda m: ndimage.binary_dilation(m, np.ones((3, 3)))
    res["hansen"] = {
        "hansen_loss_2014_2025_ha": float(h_loss.sum() * HA),
        "our_loss_ha_on_land": float(ours.sum() * HA),
        "share_of_our_loss_in_hansen_loss": float((ours & h_loss).sum() / ours.sum()),
        "share_of_hansen_loss_in_our_loss": float((ours & h_loss).sum() / h_loss.sum()),
        "share_of_our_loss_in_hansen_loss_1px": float((ours & grow(h_loss)).sum() / ours.sum()),
        "share_of_hansen_loss_in_our_loss_1px": float((h_loss & grow(ours)).sum() / h_loss.sum()),
        "share_of_hansen_loss_tree_again_2026": float((h_loss & (b == TREE)).sum() / h_loss.sum()),
        "share_of_our_loss_where_hansen_tc2000_ge30": float((ours & (tc2000 >= 30)).sum() / ours.sum()),
    }

    # Change raster: 0 stable, 1-5 tree loss to class (1 shrub/grass ... 5 water), 6 tree gain
    ch = np.zeros(a.shape, np.uint8)
    ch[loss] = b[loss]
    ch[gain] = 6
    ch[~ok] = 255
    prof.update(nodata=255)
    with rasterio.open(OUT / "maps" / f"change_{model}_2013_2026.tif", "w", **prof) as d:
        d.write(ch, 1)

    # Largest loss patches with their centre in lon/lat
    lab, n = ndimage.label(loss, structure=np.ones((3, 3)))
    sizes = ndimage.sum(loss, lab, range(1, n + 1))
    top = np.argsort(sizes)[::-1][:10] + 1
    to_ll = Transformer.from_crs(CRS, "EPSG:4326", always_xy=True)
    t = prof["transform"]
    rows = []
    for i in top:
        r, c = ndimage.center_of_mass(lab == i)
        lon, lat = to_ll.transform(*(t * (c + 0.5, r + 0.5)))
        dest = np.bincount(b[lab == i], minlength=K)
        rows.append({"area_ha": round(float(sizes[i - 1] * HA), 1), "lat": round(lat, 4),
                     "lon": round(lon, 4), "main_2026_class": CLASSES[int(dest.argmax())],
                     "hansen_overlap": round(float(h_loss[lab == i].mean()), 3)})
    pd.DataFrame(rows).to_csv(TAB / f"hotspots_{model}.csv", index=False)
    (TAB / f"change_{model}.json").write_text(json.dumps(res, indent=1))
    print(json.dumps({k: v for k, v in res.items() if k not in ("from_to_2013_2026_ha", "area_ha")}, indent=1))
    print(pd.DataFrame(rows))

    yearly = [{"year": 2000 + y, "loss_ha": float(((lossyear == y) & land & (tc2000 >= 30)).sum() * HA)}
              for y in range(1, 26)]
    pd.DataFrame(yearly).to_csv(TAB / "hansen_yearly.csv", index=False)
    return maps


if __name__ == "__main__":
    for model in ("rf", "cnn"):
        run(model)
