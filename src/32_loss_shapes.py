"""Outlines of the mapped losses for the web map: site/data/loss_shapes.json and hansen_shapes.json.

Every connected patch of one loss year becomes a polygon with a soft outline: the 30 m pixels are smoothed with a
quadratic B-spline and cut at the level that keeps the area of the patch. Property y: year of the loss (2014 to 2025).
Usage: 32_loss_shapes.py loss | hansen | forest | places (the ten largest patches of hotspots.geojson)
"""
import json
import sys

import numpy as np
import rasterio
import shapely
from PIL import Image
from contourpy import FillType, contour_generator
from rasterio import features
from rasterio.warp import transform, transform_geom
from scipy import ndimage

from config import DATA, OUT, ROOT

WEB = ROOT / "site" / "data"
FINE = 2  # samples per pixel along each axis
TOL = 6  # m, simplification of the outline


def soft(mask):
    """Quadratic B-spline of a mask, FINE samples per pixel."""
    x = (np.arange(FINE) + .5) / FINE - .5  # sample positions from the centre of the pixel
    w = np.stack([.5 * (.5 - x) ** 2, .75 - x ** 2, .5 * (.5 + x) ** 2])  # weights of the pixel before, at and after
    out = mask.astype("f4")
    for axis in (0, 1):
        n = np.pad(out, [(1, 1) if a == axis else (0, 0) for a in (0, 1)])
        cut = lambda d: n[d:d + out.shape[0]] if axis == 0 else n[:, d:d + out.shape[1]]
        out = np.stack([sum(w[k, i] * cut(k) for k in range(3)) for i in range(FINE)], axis + 1).reshape([s * (FINE if a == axis else 1) for a, s in enumerate(out.shape)])
    return out


def patches(mask):
    """Polygons of a mask in pixel coordinates (column, row). Each patch is cut at the level that keeps its area."""
    lab, n = ndimage.label(mask, np.ones((3, 3)))
    out = []
    for i, (r, c) in enumerate(ndimage.find_objects(lab)):
        r0, c0 = r.start - 2, c.start - 2
        part = np.pad(lab[r, c] == i + 1, 2)
        z = soft(part)
        q = (np.arange(z.shape[1]) + .5) / FINE + c0, (np.arange(z.shape[0]) + .5) / FINE + r0
        lines = contour_generator(*q, z, fill_type=FillType.OuterOffset)
        cut = lambda level: [shapely.Polygon(p[o[0]:o[1]], [p[a:b] for a, b in zip(o[1:-1], o[2:])]) for p, o in zip(*lines.filled(level, 9))]
        tries = (.55, .45, .35, .25, .15)
        out += cut(float(np.interp(part.sum(), [sum(p.area for p in cut(v)) for v in tries], tries)))
    return out


def rings_of(p, T, crs):
    """Rings in degrees of a polygon in pixel coordinates."""
    rings = []
    for ring in (p.exterior, *p.interiors):
        q = np.array(ring.coords)
        if len(q) < 4 or (ring is not p.exterior and shapely.Polygon(ring).area < 1):
            continue
        lon, lat = transform(crs, "EPSG:4326", *(T * (q[:, 0], q[:, 1])))
        rings.append([[round(a, 5), round(b, 5)] for a, b in zip(lon, lat)])
    return rings


def places(T, crs, shape):
    path = WEB / "hotspots.geojson"
    d = json.loads(path.read_text())
    for f in d["features"]:
        mask = features.rasterize([transform_geom("EPSG:4326", crs, f["geometry"])], out_shape=shape, transform=T).astype(bool)
        polys = [shapely.simplify(p, TOL / 30) for p in patches(mask)]
        f["geometry"] = {"type": "MultiPolygon", "coordinates": [rings_of(p, T, crs) for p in polys if p.area >= 1]}
        print(f["properties"]["name"], f["properties"]["area_ha"], "ha, pixels", round(mask.sum() * .09), "ha, drawn", round(sum(p.area for p in polys) * .09))
    path.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")))


def write(name, year, T, crs):
    ha = {}
    drawn, points = [], 0
    for y in range(2014, 2027):
        polys = patches(year == y)
        ha[y] = (round(sum(p.area for p in polys) * .09), round((year == y).sum() * .09))
        for p in polys:
            p = shapely.simplify(p, TOL / 30)
            if p.is_empty or p.area < .5:
                continue
            rings = rings_of(p, T, crs)
            points += sum(map(len, rings))
            drawn.append({"type": "Feature", "properties": {"y": y}, "geometry": {"type": "Polygon", "coordinates": rings}})
    path = WEB / f"{name}_shapes.json"
    path.write_text(json.dumps({"type": "FeatureCollection", "features": drawn}, separators=(",", ":")))
    print(path.name, len(drawn), "patches", points, "points", path.stat().st_size // 1000, "KB")
    print("ha drawn and mapped:", {y: v for y, v in ha.items()}, "total", np.array(list(ha.values())).sum(0))


def forest():
    """Tree cover of 2013 for the ground of the map: the 45 m picture of 10_webdata_annual.py with soft edges."""
    a = np.asarray(Image.open(WEB / "tree_2013.png").convert("RGBA"))
    k = ndimage.gaussian_filter((a[..., 3] > 127).astype("f4"), .9)
    out = np.empty_like(a)
    out[..., :3] = a[a[..., 3] > 127][0][:3]
    out[..., 3] = (np.clip((k - .22) / .56, 0, 1) * 15).round() * 17  # sixteen steps keep the file small
    Image.fromarray(out).save(WEB / "forest_2013.webp", lossless=True, quality=100, method=6)
    print("forest_2013.webp", (WEB / "forest_2013.webp").stat().st_size // 1000, "KB")


if __name__ == "__main__":
    part = sys.argv[1]
    if part == "forest":
        forest()
        sys.exit()
    with rasterio.open(OUT / "maps" / "lossyear_cnn.tif") as s:
        own, T, crs = s.read(1), s.transform, s.crs
    if part == "places":
        places(T, crs, own.shape)
    if part == "loss":
        write("loss", own, T, crs)
    if part == "hansen":  # the same selection as in 10_webdata_annual.py
        with rasterio.open(DATA / "hansen.tif") as s:
            hly, tc, dm = s.read()
        land = json.loads((WEB / "districts.geojson").read_text())["features"]  # the province only, as in the figures
        inside = features.rasterize([transform_geom("EPSG:4326", crs, f["geometry"]) for f in land], out_shape=own.shape, transform=T, dtype="uint8") > 0
        mask = inside & (hly >= 14) & (hly <= 25) & (tc >= 30) & (dm == 1) & ~np.load(DATA / "sea.npy")
        write("hansen", np.where(mask, hly.astype("i4") + 2000, 0), T, crs)
