"""Second comparison of the loss map with an independent product: Impact Observatory annual land
cover (10 m, Sentinel-2), 2017 and 2023. Output: results/tables/io_loss_check.json

A 30 m pixel is tree in IO when at least 5 of its 9 pixels are. Question: where IO maps trees in
2017, how often are they gone in IO 2023 inside our loss of the years between, and how often in
forest that we map as undisturbed?"""
import importlib
import json

import numpy as np
import planetary_computer as pc
import pystac_client
import rasterio

from config import BBOX_LL, DATA, OUT, TAB

dl = importlib.import_module("01_download")
study = np.load(DATA / "study.npy")
H, W = study.shape
cat = pystac_client.Client.open(dl.STAC)


def io_tree(year):
    out = np.zeros((dl.H10, dl.W10), np.uint8)
    for it in cat.search(collections=["io-lulc-annual-v02"], bbox=BBOX_LL, datetime=f"{year}-01-01/{year}-12-31").item_collection():
        a = dl.warp(pc.sign(it).assets["data"].href, dl.T10, dl.W10, dl.H10)
        out = np.where(out == 0, a, out)
    out = out[:3 * H, :3 * W].reshape(H, 3, W, 3)
    return ((out == 2).sum((1, 3)) >= 5), ((out > 0).sum((1, 3)) == 9)


def read(name):
    with rasterio.open(OUT / "maps" / f"{name}.tif") as s:
        return s.read(1)


if __name__ == "__main__":
    t17, v17 = io_tree(2017)
    t23, v23 = io_tree(2023)
    ok = study & v17 & v23
    loss, dist, m13, m26 = read("lossyear_cnn"), read("distyear_cnn"), read("cnn_2013"), read("cnn_2026")
    stable = (m13 == 0) & (dist == 0) & (loss == 0) & (m26 == 0)
    res = {}
    for name, zone in {"loss_2018_2023": (loss >= 2018) & (loss <= 2023), "loss_2019_2022": (loss >= 2019) & (loss <= 2022), "undisturbed": stable}.items():
        was = zone & ok & t17
        res[name] = {"ha": round(float((zone & ok).sum() * 0.09)), "io_tree_2017_ha": round(float(was.sum() * 0.09)),
                     "gone_in_io_2023_pct": round(100 * float((was & ~t23).sum() / was.sum()), 1)}
    gone = ok & t17 & ~t23 & (m13 == 0)
    res["io_gone_2017_2023_ha"] = round(float(gone.sum() * 0.09))
    res["io_gone_that_we_map_as_disturbed_pct"] = round(100 * float((gone & (dist > 0)).sum() / gone.sum()), 1)
    (TAB / "io_loss_check.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res, indent=1))
