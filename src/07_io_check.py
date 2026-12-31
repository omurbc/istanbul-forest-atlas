"""Robustness check of the net area trends against an independent product:
Impact Observatory / Esri annual 10 m land cover v02 (Sentinel-2), 2017-2023.

Output: results/tables/io_lulc_trend.csv (trees and built area, ha, land only)
"""
import importlib

import numpy as np
import pandas as pd
import planetary_computer as pc
import pystac_client

from config import BBOX_LL, TAB

dl = importlib.import_module("01_download")
sea30 = ~np.load(dl.DATA / "study.npy")  # outside the study area
sea10 = np.kron(sea30, np.ones((3, 3), bool))[: dl.H10, : dl.W10]

cat = pystac_client.Client.open(dl.STAC)
rows = []
for year in range(2017, 2024):
    items = cat.search(collections=["io-lulc-annual-v02"], bbox=BBOX_LL,
                       datetime=f"{year}-01-01/{year}-12-31").item_collection()
    out = np.zeros((dl.H10, dl.W10), np.uint8)
    for it in items:
        a = dl.warp(pc.sign(it).assets["data"].href, dl.T10, dl.W10, dl.H10)
        out = np.where(out == 0, a, out)
    land = ~sea10 & (out != 0)
    rows.append({"year": year,
                 "trees_ha": float(((out == 2) & land).sum() * 0.01),
                 "built_ha": float(((out == 7) & land).sum() * 0.01),
                 "crops_ha": float(((out == 5) & land).sum() * 0.01),
                 "rangeland_ha": float(((out == 11) & land).sum() * 0.01),
                 "bare_ha": float(((out == 8) & land).sum() * 0.01)})
    print(rows[-1])
pd.DataFrame(rows).round(0).to_csv(TAB / "io_lulc_trend.csv", index=False)
