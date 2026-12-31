"""Shaded relief for the map of the analysis page.

relief.webp         grey hillshade of everything the map can show, EPSG:3857, aligned to zoom 10 tiles
forest_relief.webp  forest of 2013 (the mask of forest_2013.webp, unchanged) in green under the same light
forest_far.webp     the same at a third of the size, so that its edges stay smooth in the view of the whole province

usage: python 39_relief.py DEM_FOLDER DATA_FOLDER
"""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.features import rasterize
from rasterio.warp import transform_geom
from scipy import ndimage

DEM, DATA = Path(sys.argv[1]), Path(sys.argv[2])
X0, X1, Y0, Y1 = 586, 601, 379, 388  # zoom 10 tiles, the last ones not included
FOREST = (27.947784, 41.63444, 30.007636, 40.745397)  # west, north, east, south of forest_2013.webp
FLAT = 0.62  # tone of level ground in relief.webp; core.js maps it to the land colour of day or night
SCALE = 0.8  # size of relief.webp against the terrain tiles

lon2x = lambda lon: (lon + 180) / 360 * 1024 * 256
lat2y = lambda lat: (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * 1024 * 256
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

rgb = np.concatenate([np.concatenate([np.asarray(Image.open(DEM / f"10_{x}_{y}.png").convert("RGB")) for x in range(X0, X1)], 1) for y in range(Y0, Y1)]).astype("f4")
raw = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
h, w = raw.shape
land = raw > 0.5
lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (Y0 * 256 + np.arange(h) + 0.5) / (1024 * 256)))))
cell = (2 * np.pi * 6378137 / (1024 * 256) * np.cos(np.radians(lat)))[:, None]  # ground size of a pixel, m

# mountains outside the province are pressed down, so that the low hills of Istanbul set the scale
height = np.maximum(raw, 0)
height = np.where(height > 350, 350 + 450 * (1 - np.exp((350 - height) / 700)), height)


def shade(sigma, z):
    """Light from the north-west, softened with two side lights; 0 on level ground, about -1 to 1."""
    a = ndimage.gaussian_filter(height, sigma)
    dy, dx = np.gradient(a)
    p, q = z * dx / cell, z * dy / cell  # rise towards the east and towards the south
    n = np.sqrt(1 + p * p + q * q)
    out = 0
    for az, weight in ((315, 0.6), (270, 0.2), (0, 0.2)):
        e, s = np.sin(np.radians(az)), -np.cos(np.radians(az))
        el = np.radians(42)
        out = out + weight * ((-(p * e + q * s) * np.cos(el) + np.sin(el)) / n - np.sin(el))
    return out


s = 0.62 * shade(0.9, 5.5) + 0.55 * shade(3.2, 9)
s = np.where(s < 0, s * 1.05, s * 1.5)

# calmer with distance from the province, and gone before the edge of the picture
yy, xx = np.mgrid[0:h, 0:w].astype("f4")
box = [lon2x(FOREST[0]) - X0 * 256, lat2y(FOREST[1]) - Y0 * 256, lon2x(FOREST[2]) - X0 * 256, lat2y(FOREST[3]) - Y0 * 256]
m = 2 * np.pi * 6378137 / (1024 * 256)
grid = rasterio.Affine(m, 0, X0 * 256 * m - np.pi * 6378137, 0, -m, np.pi * 6378137 - Y0 * 256 * m)
own = json.loads((DATA / "province.json").read_text())["features"][1]["geometry"]
prov = rasterize([transform_geom("EPSG:4326", "EPSG:3857", own)], (h, w), transform=grid)
s *= 1 - 0.5 * smooth(ndimage.distance_transform_edt(prov == 0), 0, 260)
rim = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
s *= smooth(rim, 0, 260)
s = np.where(ndimage.binary_dilation(land, iterations=2), s, 0)

# ---- grey relief
g = np.where(s < 0, FLAT + s * 0.95, FLAT + s * 0.75)
W, H = round(w * SCALE), round(h * SCALE)
small = lambda a: np.asarray(Image.fromarray(a.astype("f4")).resize((W, H), Image.LANCZOS))
grey = (np.clip(small(g), 0.02, 1) * 255).round().astype("u1")
near = ndimage.gaussian_filter(ndimage.binary_dilation(land, iterations=5).astype("f4"), 1.2)
alpha = (np.clip(small(near * smooth(rim, 4, 120)), 0, 1) * 17).round().astype("u1") * 15
im = Image.merge("RGBA", [Image.fromarray(grey)] * 3 + [Image.fromarray(alpha)])
im.save(DATA / "relief.webp", quality=int(sys.argv[3]) if len(sys.argv) > 3 else 40, method=6)
n = 1024 * 256
print("relief.webp", im.size, (DATA / "relief.webp").stat().st_size // 1000, "KB; west, north, east, south:",
      [round(v, 6) for v in (X0 / 1024 * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * Y0 / 1024)))), X1 / 1024 * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * Y1 / 1024)))))],
      "tones p1 p50 p99", np.percentile(g[land], [1, 50, 99]).round(2))

# ---- forest under the same light
mask = np.asarray(Image.open(DATA / "forest_2013.webp").convert("RGBA"))[..., 3]
fh, fw = mask.shape
cy = box[1] + (np.arange(fh) + 0.5) / fh * (box[3] - box[1]) - 0.5
cx = box[0] + (np.arange(fw) + 0.5) / fw * (box[2] - box[0]) - 0.5
sf = ndimage.map_coordinates(ndimage.spline_filter(s, 3), np.meshgrid(cy, cx, indexing="ij"), order=3, prefilter=False)
stops = [-0.75, -0.3, 0, 0.22, 0.5]
greens = np.array([(62, 106, 78), (88, 136, 100), (122, 168, 126), (148, 189, 144), (174, 207, 164)], "f4")  # light enough for the dark reds of the last years
col = np.stack([np.interp(sf, stops, greens[:, k]) for k in range(3)], -1)
out = np.dstack([col.round().astype("u1"), mask])
Image.fromarray(out).save(DATA / "forest_relief.webp", quality=int(sys.argv[4]) if len(sys.argv) > 4 else 26, alpha_quality=100, method=6)
print("forest_relief.webp", (fw, fh), (DATA / "forest_relief.webp").stat().st_size // 1000, "KB")

size = (fw // 3, fh // 3)
part = lambda a: np.asarray(Image.fromarray(a.astype("f4")).resize(size, Image.BOX))
a = part(mask / 255)
far = np.stack([part(col[..., k] * (mask / 255)) / np.maximum(a, 1e-3) for k in range(3)], -1)
tint = np.stack([part(col[..., k]) for k in range(3)], -1)
far = np.where(a[..., None] > 0.05, far, tint)
far = np.dstack([np.clip(far, 0, 255).round().astype("u1"), ((a * 15).round() * 17).astype("u1")])
Image.fromarray(far).save(DATA / "forest_far.webp", quality=50, alpha_quality=100, method=6)
print("forest_far.webp", size, (DATA / "forest_far.webp").stat().st_size // 1000, "KB")
