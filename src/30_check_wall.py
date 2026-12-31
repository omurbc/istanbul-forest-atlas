"""Pictures of the method section, site/data/check/: the 90 random points of mapped permanent loss that were checked on
satellite images (stratum A of results/reference/accuracy_sample), before and after, and the airport pixel of example.json in every summer.

wall_2013.webp   Landsat 8, 30 July 2013: colour bands sharpened with the panchromatic band, 15 m
wall_2026.webp   Sentinel-2 level 2A, summer 2026, 10 m
wall.json        position, district, year of loss and result of the check, in the order of both sheets
rule.webp        the airport pixel, one clear scene of every summer: Landsat 8 in 2013 and 2014, then Sentinel-2
rule.json        date and sensor of these 14 pictures (the NBR values of the chart come from the Landsat composites)

The confirmed points come first, then the others, both by year of loss. No point is left out or moved: every picture
has its pixel in the middle. All pictures go through one tone curve; none is edited by hand or filled from another date.
Usage: 30_check_wall.py <cache folder> [fetch wall rule]"""
import csv
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image, ImageFilter
from rasterio.enums import Resampling
from rasterio.warp import transform
from rasterio.windows import from_bounds

from config import DATA, OUT, ROOT

WEB = ROOT / "site" / "data"
TO = WEB / "check"
L1 = "gcp-public-data-landsat"  # Landsat Collection 1 level 1, open archive of Google Cloud; level 2 has no panchromatic band
SCENE = "LC08_L1TP_180031_20130730_20170503_01_T1"  # clear over all 90 points
AIR = {2013: SCENE, 2014: "LC08_L1TP_180031_20140701_*", 2015: "0812", 2016: "0724", 2017: "0722", 2018: "0717", 2019: "0707", 2020: "0810",
       2021: "0805", 2022: "0723", 2023: "0723", 2024: "0722", 2025: "0725", 2026: "0722"}  # clear over the airport, chosen by eye
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
HALF = 1200  # m, half the side of the raw windows
KM, CELL, COLS = 1.6, 160, 15  # side of a picture on the ground, in the sheet, pictures per row
AIR_HALF, AIR_KM, AIR_CELL = 2400, 4.0, 320  # the airport: raw window, side of a picture on the ground, in the sheet
S2 = ("B04", "B03", "B02")
FOREST = np.array([.003, .001, -.002])[:, None, None]  # Sentinel-2 to Landsat on forest that stands in both summers
NET = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".TIF,.tif", GDAL_HTTP_MAX_RETRY="4", GDAL_HTTP_RETRY_DELAY="1", VSI_CACHE="TRUE")


# ---- the sample

def inside(rings, x, y):
    hit = False
    for ring in rings:
        for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                hit = not hit
    return hit


def points():
    read = {r["id"]: r for r in csv.DictReader(open(OUT / "reference" / "accuracy_sample" / "final_labels.csv"))}
    with rasterio.open(OUT / "maps" / "lossyear_cnn.tif") as s:
        year = s.read(1)
    districts = [(f["properties"]["name"], g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]])
                 for f in json.load(open(WEB / "districts.geojson"))["features"] for g in [f["geometry"]]]
    out = []
    for p in csv.DictReader(open(OUT / "reference" / "accuracy_sample" / "points.csv")):
        if p["stratum"] != "A":
            continue
        r, lon, lat = read[p["id"]], float(p["lon"]), float(p["lat"])
        out.append({"id": p["id"], "lon": round(lon, 5), "lat": round(lat, 5), "x": float(p["x"]), "y": float(p["y"]),
                    "district": next(n for n, polys in districts if any(inside(q, lon, lat) for q in polys)),
                    "year": int(year[int(p["row"]), int(p["col"])]), "t2013": r["cover_2013"], "t2026": r["cover_2026"],
                    "ok": r["cover_2013"] == "tree" and r["cover_2026"] == "other"})
    return sorted(out, key=lambda p: (not p["ok"], p["year"], p["id"]))


# ---- raw windows, kept in the cache folder

def window(src, p, res, half=HALF):
    n = round(2 * half / res)
    return src.read(1, window=from_bounds(p["x"] - half, p["y"] - half, p["x"] + half, p["y"] + half, src.transform),
                    out_shape=(n, n), boundless=True, fill_value=0, resampling=Resampling.bilinear)


def level1(scene, b):
    return f"https://storage.googleapis.com/{L1}/LC08/01/180/031/{scene}/{scene}_{b}.TIF"


def clean(q):
    """Share of cloud, cloud shadow or no data in the quality band of level 1."""
    return float((((q >> 4) & 1) | (q & 1) | (((q >> 7) & 3) == 3)).mean())


def sentinel(item, b, ps, half=HALF):
    import planetary_computer as pc
    shift = 1000 if float(item.properties.get("s2:processing_baseline", "0")) >= 4 else 0
    with rasterio.Env(**NET), rasterio.open(pc.sign(item).assets[b].href) as s:
        return [(window(s, p, 10, half).astype("f4") - shift) / 1e4 for p in ps]


def fetch(cache, pts):
    import planetary_computer as pc
    import pystac_client
    from shapely.geometry import Point, shape

    def band(b):
        with rasterio.Env(**NET), rasterio.open(level1(SCENE, b)) as s:
            if b == "BQA":
                return b, [s.read(1, window=from_bounds(p["x"] - 900, p["y"] - 900, p["x"] + 900, p["y"] + 900, s.transform), out_shape=(60, 60)) for p in pts]
            return b, [window(s, p, 15 if b == "B8" else 30) for p in pts]

    with ThreadPoolExecutor(5) as pool:
        got = dict(pool.map(band, ("B2", "B3", "B4", "B8", "BQA")))
    print("Landsat", SCENE, "largest share of cloud or shadow in a picture", round(max(clean(q) for q in got.pop("BQA")), 4))
    np.savez_compressed(cache / "l13.npz", **{f"{p['id']}_{b}": a[i] for b, a in got.items() for i, p in enumerate(pts)})

    cat = pystac_client.Client.open(STAC)
    items = cat.search(collections=["sentinel-2-l2a"], bbox=(27.96, 40.78, 29.97, 41.60), datetime="2026-06-15/2026-08-31", query={"eo:cloud_cover": {"lt": 30}}).item_collection()
    items = sorted((i for i in items if i.properties["s2:mgrs_tile"].startswith("35")), key=lambda i: i.properties["eo:cloud_cover"])
    geo = [shape(i.geometry) for i in items]
    pick = {}
    for p in pts:  # the least cloudy scene that is clear around the point
        for k, g in enumerate(geo):
            if not g.contains(Point(p["lon"], p["lat"]).buffer(.016)):
                continue
            with rasterio.Env(**NET), rasterio.open(pc.sign(items[k]).assets["SCL"].href) as s:
                q = s.read(1, window=from_bounds(p["x"] - 900, p["y"] - 900, p["x"] + 900, p["y"] + 900, s.transform), out_shape=(90, 90), boundless=True, fill_value=0)
            if np.isin(q, (0, 1, 3, 8, 9, 10)).mean() <= .004:
                pick[p["id"]] = k
                break
    jobs = {}
    for p in pts:
        for b in S2:
            jobs.setdefault((pick[p["id"]], b), []).append(p)
    with ThreadPoolExecutor(12) as pool:
        raw = {f"{p['id']}_{b}": a for ((_, b), ps), out in zip(jobs.items(), pool.map(lambda j: sentinel(items[j[0][0]], j[0][1], j[1]), jobs.items())) for p, a in zip(ps, out)}
    np.savez_compressed(cache / "s2026.npz", **raw)
    dates = [items[k].datetime.strftime("%Y-%m-%d") for k in pick.values()]
    print("Sentinel-2 dates", {d: dates.count(d) for d in sorted(set(dates))})

    p, raw = airport(), {}
    for y, name in AIR.items():
        if name.endswith("*"):
            u = f"https://storage.googleapis.com/storage/v1/b/{L1}/o?prefix=LC08/01/180/031/{name[:-1]}&delimiter=/"
            name = json.load(urllib.request.urlopen(u, timeout=30))["prefixes"][-1].rstrip("/").split("/")[-1]
        if name.startswith("LC08"):
            for b in ("B2", "B3", "B4", "B8"):
                with rasterio.Env(**NET), rasterio.open(level1(name, b)) as s:
                    raw[f"{y}_{b}"] = window(s, p, 15 if b == "B8" else 30, AIR_HALF)
        else:
            day = f"{y}-{name[:2]}-{name[2:]}"
            item = max(cat.search(collections=["sentinel-2-l2a"], datetime=day, intersects={"type": "Point", "coordinates": [p["lon"], p["lat"]]}).item_collection(), key=lambda i: i.id)
            for b in S2:
                raw[f"{y}_{b}"] = sentinel(item, b, [p], AIR_HALF)[0]
            name = item.id
        print(y, name)
    np.savez_compressed(cache / "air.npz", **raw)


def airport():
    ex = json.load(open(WEB / "example.json"))
    with rasterio.open(DATA / "landsat_2026.tif") as s:
        e, n = transform("EPSG:4326", s.crs, [ex["lon"]], [ex["lat"]])
        c, r = (int(v) for v in ~s.transform * (e[0], n[0]))
        x, y = s.transform * (c + .5, r + .5)
    return {"lon": ex["lon"], "lat": ex["lat"], "x": x, "y": y}


# ---- colours

def surface(raw, own):
    """Level 1 windows (one or more) to surface reflectance, by one line per band against the composite of the study, and
    sharpened with the panchromatic band. raw = [{B2, B3, B4, B8}], own = [red, green, blue at 30 m]."""
    up = lambda a, n: np.asarray(Image.fromarray(a.astype("f4")).resize((n, n), Image.BICUBIC))
    line = {}
    for k, b in enumerate(("B4", "B3", "B2")):
        a, c = np.concatenate([r[b].ravel() for r in raw]).astype("f8"), np.concatenate([o[k].ravel() for o in own]).astype("f8")
        ok = np.isfinite(c) & (a > 0) & (c > 0) & (c < (.11 if b == "B2" else .3))
        line[b] = np.polyfit(a[ok], c[ok], 1)
        near = ok & (np.abs(np.polyval(line[b], a) - c) < .02)
        line[b] = np.polyfit(a[near], c[near], 1)
    out = []
    for r in raw:
        pan, n = r["B8"].astype("f4"), r["B8"].shape[0]
        detail = np.clip(pan / np.maximum(up(pan.reshape(n // 2, 2, n // 2, 2).mean((1, 3)), n), 1), .6, 1.6)
        out.append(np.stack([np.polyval(line[b], up(r[b], n) * detail) for b in ("B4", "B3", "B2")]))
    return out


def composite(y, p, half):
    with rasterio.open(DATA / f"landsat_{y}.tif") as s:
        n = round(half / 15)
        return s.read([3, 2, 1], window=from_bounds(p["x"] - half, p["y"] - half, p["x"] + half, p["y"] + half, s.transform),
                      out_shape=(3, n, n), boundless=True, fill_value=np.nan, resampling=Resampling.bilinear)


def tone(x):
    """Surface reflectance (red, green, blue) to natural colours. Bright ground and roofs bend softly towards white, so
    that they keep their structure; blue, which the atmospheric correction takes out of bright ground, is given back."""
    r, g, b = np.clip(x, 0, None)
    b = np.maximum(b, g * (.58 + .16 * np.clip((g - .08) / .06, 0, 1)))
    y = np.stack([np.clip((v - lo) / (hi - lo), 0, None) ** (1 / 1.5) for v, lo, hi in ((r, .008, .250), (g, .012, .235), (b, .010, .215))])
    y = np.where(y < .7, y, .7 + .3 * (1 - np.exp(-(y - .7) / .3)))
    grey = (y * np.array([.3, .59, .11])[:, None, None]).sum(0)
    return np.clip(grey + (y - grey) * 1.15, 0, 1)


def picture(x, km, half, side, sharp):
    """The middle km x km of a raw window."""
    n = x.shape[1] / 2
    h = n * km * 500 / half
    im = Image.fromarray((tone(x).transpose(1, 2, 0) * 255).round().astype("u1"))
    return im.resize((side, side), Image.LANCZOS, box=(n - h, n - h, n + h, n + h)).filter(ImageFilter.UnsharpMask(1.2, sharp, 0))


def sheet(ims, cols, name, quality):
    side, rows = ims[0].width, -(-len(ims) // cols)
    im = Image.new("RGB", (cols * side, rows * side))
    for k, i in enumerate(ims):
        im.paste(i, (k % cols * side, k // cols * side))
    TO.mkdir(parents=True, exist_ok=True)
    im.save(TO / name, quality=quality, method=6)
    print(name, im.size, f"{(TO / name).stat().st_size / 1000:.0f} KB")


def wall(cache, pts):
    L, S = np.load(cache / "l13.npz"), np.load(cache / "s2026.npz")
    first = surface([{b: L[f"{p['id']}_{b}"] for b in ("B2", "B3", "B4", "B8")} for p in pts], [composite(2013, p, HALF) for p in pts])
    last = [np.stack([S[f"{p['id']}_{b}"] for b in S2]) + FOREST for p in pts]
    sheet([picture(x, KM, HALF, CELL, 90) for x in first], COLS, "wall_2013.webp", 88)
    sheet([picture(x, KM, HALF, CELL, 40) for x in last], COLS, "wall_2026.webp", 82)
    keep = ("lon", "lat", "district", "year", "t2013", "t2026", "ok")
    (TO / "wall.json").write_text(json.dumps({"years": [2013, 2026], "km": KM, "cell": CELL, "cols": COLS, "points": [{k: p[k] for k in keep} for p in pts]}, ensure_ascii=False, separators=(",", ":")))
    check = json.load(open(WEB / "annual.json"))["loss_check"]
    assert (sum(p["ok"] for p in pts), len(pts)) == (check["confirmed"], check["of"])
    print("confirmed", sum(p["ok"] for p in pts), "of", len(pts))


def rule(cache, _):
    A, p, ims, info = np.load(cache / "air.npz"), airport(), [], []
    for y, name in AIR.items():
        old = name.startswith("LC08")
        x = surface([{b: A[f"{y}_{b}"] for b in ("B2", "B3", "B4", "B8")}], [composite(y, p, AIR_HALF)])[0] if old else np.stack([A[f"{y}_{b}"] for b in S2]) + FOREST
        ims.append(picture(x, AIR_KM, AIR_HALF, AIR_CELL, 90 if old else 30))
        info.append({"date": f"{y}-{name[21:23]}-{name[23:25]}" if old else f"{y}-{name[:2]}-{name[2:]}", "sensor": "Landsat 8" if old else "Sentinel-2"})
    sheet(ims, 7, "rule.webp", 76)
    (TO / "rule.json").write_text(json.dumps({"km": AIR_KM, "cell": AIR_CELL, "cols": 7, "pictures": info}, separators=(",", ":")))


if __name__ == "__main__":
    folder, parts = Path(sys.argv[1]), sys.argv[2:] or ["fetch", "wall", "rule"]
    folder.mkdir(parents=True, exist_ok=True)
    sample = points()
    for part in parts:
        {"fetch": fetch, "wall": wall, "rule": rule}[part](folder, sample)
