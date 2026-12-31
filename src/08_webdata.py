"""Web map layers: EPSG:3857 PNG overlays, loss-patch GeoJSON and a stats file.

Outputs (site/data/): rgb_2013.png, rgb_2026.png, lc_2013.png, lc_2026.png, change.png,
hansen.png, bounds.json, hotspots.geojson, stats.json
"""
import json

import numpy as np
import pandas as pd
import rasterio
from matplotlib.colors import to_rgb
from PIL import Image
from pyproj import Transformer
from rasterio import features
from rasterio.warp import Resampling, calculate_default_transform, reproject
from scipy import ndimage
from shapely.geometry import mapping, shape
from shapely.ops import transform as shp_transform, unary_union

from config import CLASSES, CRS, DATA, OUT, TAB

WEB = OUT.parent / "site" / "data"
WEB.mkdir(parents=True, exist_ok=True)
BEST = "cnn"
# Natural hues (forest, grass, field, roofs, bare ground, water), chosen so that the six classes stay apart
# for colour-blind readers: smallest pairwise distance 11.6 (OKLab x 100) against 1.4 for the ESA colours.
PAL = ["#0c5434", "#b7c26d", "#f5e2b5", "#d15c32", "#a09893", "#3975a5"]
CH_COL = {1: "#ffbb22", 2: "#f096ff", 3: "#fa0000", 4: "#6e6e6e", 5: "#0064c8", 6: "#35978f"}

with rasterio.open(DATA / "landsat_2026.tif") as s:
    SRC_T, SRC_W, SRC_H = s.transform, s.width, s.height
    left, bottom, right, top = s.bounds
DISPLAY_M = 45.0  # ground resolution of the web overlays (keeps textures below 4096 px)
MERC_K = 1 / np.cos(np.radians(41.2))  # Web Mercator scale at Istanbul
DST_T, DST_W, DST_H = calculate_default_transform(CRS, "EPSG:3857", SRC_W, SRC_H,
                                                  left, bottom, right, top, resolution=DISPLAY_M * MERC_K)
sea = ~np.load(DATA / "study.npy")  # sea and land outside the province are transparent


def to3857(arr, resampling, nodata, grid=None):
    t, w, h = grid or (DST_T, DST_W, DST_H)
    out = np.full((h, w), nodata, arr.dtype)
    reproject(arr, out, src_transform=SRC_T, src_crs=CRS, dst_transform=t,
              dst_crs="EPSG:3857", resampling=resampling, src_nodata=nodata, dst_nodata=nodata)
    return out


def save_png(rgba, name):
    Image.fromarray(rgba).save(WEB / f"{name}.png", optimize=True)
    print(name, rgba.shape, f"{(WEB / f'{name}.png').stat().st_size / 1e6:.2f} MB")


def rgb_layer(year):
    with rasterio.open(DATA / f"landsat_{year}.tif") as s:
        b = s.read([3, 2, 1]).astype(np.float32)
    b[:, sea] = np.nan
    bands = [to3857(x, Resampling.bilinear, np.nan) for x in b]
    a = np.stack(bands, -1)
    valid = ~np.isnan(a).any(-1)
    img = np.clip(np.nan_to_num(a) / 0.16, 0, 1) ** 0.8
    rgba = np.zeros((DST_H, DST_W, 4), np.uint8)
    rgba[..., :3] = (img * 255).astype(np.uint8)
    rgba[..., 3] = valid * 255
    save_png(rgba, f"rgb_{year}")


def palette_layer(arr, colors, name):
    a = to3857(arr.astype(np.uint8), Resampling.nearest, 255)
    rgba = np.zeros((DST_H, DST_W, 4), np.uint8)
    for k, c in colors.items():
        rgba[a == k] = [int(v * 255) for v in to_rgb(c)] + [255]
    save_png(rgba, name)


def read_map(name):
    with rasterio.open(OUT / "maps" / f"{name}.tif") as s:
        return s.read(1)


if __name__ == "__main__":
    rgb_layer(2013)
    rgb_layer(2026)
    for y in (2013, 2026):
        palette_layer(read_map(f"{BEST}_{y}"), dict(enumerate(PAL)), f"lc_{y}")
    ch = read_map(f"change_{BEST}_2013_2026")
    palette_layer(ch, CH_COL, "change")
    with rasterio.open(DATA / "hansen.tif") as s:
        lossyear, tc2000, datamask = s.read()
    hl = np.where((lossyear >= 14) & (lossyear <= 25) & (tc2000 >= 30) & (datamask == 1) & ~sea, 1, 0)
    palette_layer(hl, {1: "#c51b8a"}, "hansen")

    # corner coordinates for MapLibre image sources (lon, lat): TL, TR, BR, BL
    to_ll = Transformer.from_crs("EPSG:3857", "EPSG:4326", always_xy=True)
    x0, y1 = DST_T * (0, 0)
    x1, y0 = DST_T * (DST_W, DST_H)
    corners = [to_ll.transform(x, y) for x, y in ((x0, y1), (x1, y1), (x1, y0), (x0, y0))]
    (WEB / "bounds.json").write_text(json.dumps([[round(a, 6), round(b, 6)] for a, b in corners]))

    # loss patches as polygons (largest 10)
    loss = (ch >= 1) & (ch <= 5)
    lab, n = ndimage.label(loss, structure=np.ones((3, 3)))
    sizes = ndimage.sum(loss, lab, range(1, n + 1))
    order = np.argsort(sizes)[::-1][:10] + 1
    hs = pd.read_csv(TAB / f"hotspots_{BEST}.csv")
    names = ["Istanbul Airport", "Akpınar", "Yeniköy coast", "Pirinççi quarries", "Çiftalan",
             "Balaban", "Işıklar", "Çiftalan east", "Patch 9", "Patch 10"]
    districts = ["Arnavutköy", "Eyüpsultan", "Arnavutköy", "Eyüpsultan", "Eyüpsultan", "Arnavutköy",
                 "Eyüpsultan", "Eyüpsultan", "", ""]
    utm_to_ll = Transformer.from_crs(CRS, "EPSG:4326", always_xy=True).transform
    m26 = read_map(f"{BEST}_2026")
    feats = []
    for rank, i in enumerate(order, 1):
        m = (lab == i).astype(np.uint8)
        geoms = [shape(g) for g, v in features.shapes(m, mask=m.astype(bool), transform=SRC_T) if v == 1]
        g = unary_union(geoms).simplify(30, preserve_topology=True)
        g = shp_transform(utm_to_ll, g)
        dest = np.bincount(m26[lab == i], minlength=6)[:6]
        row = hs.iloc[rank - 1]
        feats.append({"type": "Feature", "geometry": mapping(g), "properties": {
            "rank": rank, "name": names[rank - 1], "district": districts[rank - 1],
            "area_ha": round(float(sizes[i - 1] * 0.09)), "class_2026": CLASSES[int(dest.argmax())],
            "hansen_pct": round(float(row["hansen_overlap"]) * 100),
            "lat": float(row["lat"]), "lon": float(row["lon"])}})
    (WEB / "hotspots.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                                       separators=(",", ":")))

    # headline numbers
    chg = json.loads((TAB / f"change_{BEST}.json").read_text())
    acc = {m: json.loads((TAB / f"accuracy_{m}.json").read_text()) for m in ("rf", "cnn")}
    hy = pd.read_csv(TAB / "hansen_yearly.csv")
    stats = {
        "loss_ha": round(chg["tree_loss_ha"]), "loss_rf_ha": round(json.loads((TAB / "change_rf.json").read_text())["tree_loss_ha"]),
        "gain_ha": round(chg["tree_gain_ha"]),
        "loss_to": {k: round(v) for k, v in chg["tree_loss_to_ha"].items() if v > 0},
        "area": {y: {k: round(v) for k, v in chg["area_ha"][y].items()} for y in ("2013", "2021", "2026")},
        "hansen": {"loss_ha": round(chg["hansen"]["hansen_loss_2014_2025_ha"]),
                   "overlap_1px_pct": round(100 * chg["hansen"]["share_of_our_loss_in_hansen_loss_1px"], 1),
                   "yearly": [{"year": int(r.year), "ha": round(r.loss_ha)} for r in hy.itertuples()]},
        "accuracy": {m: {"OA": round(a["OA"], 3), "kappa": round(a["kappa"], 3), "macro_F1": round(a["macro_F1"], 3)}
                     for m, a in acc.items()},
        "dates": {"2013": "30 Jul 2013", "2026": "18 Jul 2026"},
    }
    (WEB / "stats.json").write_text(json.dumps(stats, indent=1, ensure_ascii=False))
    print("hotspots", [f["properties"]["area_ha"] for f in feats])
    print("corners", corners)
