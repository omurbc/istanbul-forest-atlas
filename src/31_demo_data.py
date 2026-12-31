"""Map of the small GeoChatBot scene on the landing page: site/data/hero/demo.bin and demo.json.

The window lies on the Web Mercator grid of the analysis map, so that a rectangle on it is a box of longitudes and latitudes.
One pixel is 30 m on the ground (0.09 ha); the classes are read from the 30 m rasters by nearest neighbour.
demo.bin   one byte for each pixel, row by row, gzip: 0 water, 1 land, 2 tree cover of 2013, 3 + 6 * (year - 2014) + class of 2026 where trees were lost for good
demo.json  size, x, y (upper left corner) and res of the grid in Mercator metres, the rectangle of the demonstration in pixels,
           the affine transform from the pixels of the pictures air_YYYY.webp to this grid"""
import gzip
import importlib
import json
import math

import numpy as np
from rasterio.warp import transform

hero = importlib.import_module("24_hero_data")
W, H, LON, LAT = 1200, 700, 28.752, 41.274
RES = 30 / math.cos(math.radians(LAT))
(X0,), (Y0,) = transform("EPSG:4326", "EPSG:3857", [LON], [LAT])
X0, Y0 = X0 - W / 2 * RES, Y0 + H / 2 * RES

loss, now, water = hero.classes("lossyear_cnn").astype(int), hero.classes("cnn_2026").astype(int), hero.sea | hero.lakes()
v = np.where(water, 0, np.where(hero.majority("cnn_2013") == 0, 2, 1))
v = np.where(loss > 0, 3 + 6 * (loss - 2014) + now, v).astype("u1")

c, r = np.meshgrid(np.arange(W) + .5, np.arange(H) + .5)
x, y = (np.array(a) for a in transform("EPSG:3857", hero.crs, (X0 + c * RES).ravel(), (Y0 - r * RES).ravel()))
col, row = ~hero.T * (x, y)
(hero.HERO / "demo.bin").write_bytes(gzip.compress(v[row.astype(int), col.astype(int)].tobytes(), 9, mtime=0))

r0, _, c0, _ = hero.AIR
A = np.stack([col - c0, row - r0, np.ones(col.size)], 1)[::97]
np.seterr(all="ignore")  # false alarms of this numpy build in matrix products
fit = [np.linalg.lstsq(A, b.ravel()[::97], rcond=None) for b in (c, r)]
print("affine, largest error in pixels", [round(float(np.abs(A @ f[0] - b.ravel()[::97]).max()), 3) for f, b in zip(fit, (c, r))])
(a, cc, e), (b, d, f) = (g[0] for g in fit)

patch = json.load(open(hero.WEB / "hotspots.geojson"))["features"][0]["geometry"]["coordinates"]
lon, lat = np.array([p for poly in patch for ring in poly for p in ring]).T
px, py = transform("EPSG:4326", "EPSG:3857", lon, lat)
bx, by = (np.array(px) - X0) / RES, (Y0 - np.array(py)) / RES
box = [int(bx.min()) - 10, int(by.min()) - 10, int(bx.max()) + 10, int(by.max()) + 10]
out = {"w": W, "h": H, "x": round(X0, 2), "y": round(Y0, 2), "res": round(RES, 5), "box": box, "air": [round(float(q), 6) for q in (a, b, cc, d, e, f)]}
json.dump(out, open(hero.HERO / "demo.json", "w"))
print(out, (hero.HERO / "demo.bin").stat().st_size // 1000, "KB")
