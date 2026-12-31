"""Forest of 2013 for the last view of the opening, in the frame of the province picture (23_site_images.py).

site/data/hero/wood.webp, wood_s.webp   share of forest per pixel, 60 m and 120 m; the same picture as on the map of the analysis page (forest_2013.webp)
Usage: 38_wood_2013.py [folder of the site]
"""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject

from config import DATA, ROOT

WEB = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "site"
R0, R1, C0, C1 = 136, 3076, 32, 5632  # as in 23_site_images.py

a = np.asarray(Image.open(WEB / "data" / "forest_2013.webp").convert("RGBA"))[..., 3].astype("f4") / 255
m = json.load(open(WEB / "data" / "meta.json"))
box = m["x0"], m["y1"] - m["height"] * m["res"], m["x0"] + m["width"] * m["res"], m["y1"]
with rasterio.open(DATA / "landsat_2026.tif") as src:
    T = src.transform * rasterio.Affine.translation(C0, R0)
for k, name in ((2, "wood.webp"), (4, "wood_s.webp")):
    out = np.zeros(((R1 - R0) // k, (C1 - C0) // k), "f4")
    reproject(a, out, src_transform=from_bounds(*box, a.shape[1], a.shape[0]), src_crs="EPSG:3857", dst_transform=T * rasterio.Affine.scale(k), dst_crs="EPSG:32635", resampling=Resampling.average if k > 2 else Resampling.bilinear)
    im = Image.fromarray((np.clip(out, 0, 1) * 255).round().astype("u1")).convert("RGB")
    path = WEB / "data" / "hero" / name
    im.save(path, quality=72, method=6)
    print(name, im.size, path.stat().st_size // 1000, "KB", round(out.mean(), 3))
