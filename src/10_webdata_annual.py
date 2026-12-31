"""Web data for the year-by-year map and the GeoChatBot (all in EPSG:3857, site/data/).

rgb_{year}.webp     true colour, sea transparent
lc_{year}.png       CNN land cover
lossyear.png        our permanent loss coloured by year (2014-2026)
hansen.png          Hansen GFC v1.13 loss 2014-2025, same year colours
tree_2013.png       tree cover of 2013 as a one-colour mask, the backdrop of the loss layers
airport_{year}.webp Istanbul Airport in true colour, for the picture beside the map
place_{year}/       30 m true colour in map tiles for the satellite picture of a clicked place (2013-2015)
traj.bin.gz         per pixel, row-major: 7 bytes = 14 class nibbles (2013..2026, 15 = none),
                    1 byte our loss year (0 or year-2000), 1 byte Hansen loss year (0 or year-2000),
                    1 byte year of the first clearing, regrowth included (0 or year-2000)
nbr.bin.gz          spectral evidence: for every pixel with a first-clearing year, in row-major order,
                    14 signed bytes = 100 x relative NBR (pixel minus median of undisturbed forest),
                    -128 = no clear observation
meta.json           grid (width, height, x0, y1, res in EPSG:3857), corners, years, palettes
annual.json         per-year areas, loss, Hansen; accuracy; headline numbers
places.json         gazetteer for the chatbot (OSM places + study sites + loss patches)
"""
import gzip
import importlib
import json

import numpy as np
import pandas as pd
import rasterio
from matplotlib import colormaps
from matplotlib.colors import to_hex
from PIL import Image
from rasterio.warp import Resampling

from config import CLASSES, DATA, OUT, TAB, YEARS

wd = importlib.import_module("08_webdata")  # grid, reprojection helpers, base layers
WEB, BEST = wd.WEB, wd.BEST
sea = ~np.load(DATA / "study.npy")
PLACE_WHITE, PLACE_GAMMA = 0.25, 0.75  # stretch of the place pictures, close to the look of the Sentinel-2 mosaics
TRAJ_M = 60.0  # ground resolution of the trajectory file used by point queries
TT, TW, TH = wd.calculate_default_transform(wd.CRS, "EPSG:3857", wd.SRC_W, wd.SRC_H, wd.left, wd.bottom,
                                            wd.right, wd.top, resolution=TRAJ_M * wd.MERC_K)
TG = (TT, TW, TH)
LOSS_YEARS = list(range(2014, 2027))
from matplotlib.colors import LinearSegmentedColormap
ramp = LinearSegmentedColormap.from_list("loss", ["#efa43a", "#e56a26", "#c43a1d", "#8c2217", "#4d130f"])
LOSS_PAL = {y: to_hex(ramp(i / (len(LOSS_YEARS) - 1))) for i, y in enumerate(LOSS_YEARS)}


def webp(year):
    with rasterio.open(DATA / f"landsat_{year}.tif") as s:
        b = s.read([3, 2, 1]).astype(np.float32)
    b[:, sea] = np.nan
    a = np.stack([wd.to3857(x, Resampling.bilinear, np.nan) for x in b], -1)
    valid = ~np.isnan(a).any(-1)
    img = (np.clip(np.nan_to_num(a) / 0.16, 0, 1) ** 0.8 * 255).astype(np.uint8)
    rgba = np.dstack([img, (valid * 255).astype(np.uint8)])
    Image.fromarray(rgba).save(WEB / f"rgb_{year}.webp", quality=82, method=6)


OV_M = 90.0
OT, OW, OH = wd.calculate_default_transform(wd.CRS, "EPSG:3857", wd.SRC_W, wd.SRC_H, wd.left, wd.bottom,
                                            wd.right, wd.top, resolution=OV_M * wd.MERC_K)


def class_maps():
    maps = {}
    for y in YEARS:
        with rasterio.open(OUT / "maps" / f"{BEST}_{y}.tif") as s:
            maps[y] = s.read(1)
        if not (WEB / f"lc_{y}.png").exists():
            wd.palette_layer(maps[y], dict(enumerate(wd.PAL)), f"lc_{y}")
    return maps


def spectral_evidence(maps, dst):
    prep = importlib.import_module("02_prepare")
    stable = np.all([maps[y] == 0 for y in YEARS], 0)
    sel = dst > 0
    out = np.empty((int(sel.sum()), len(YEARS)), np.int8)
    for i, y in enumerate(YEARS):
        with rasterio.open(DATA / f"landsat_{y}.tif") as s:
            nir, sw2 = (np.clip(s.read(b), 0, 1) for b in (4, 6))
        nbr = np.where(np.isnan(nir + sw2), np.nan, prep.nd(nir, sw2)).astype(np.float32)
        rel = wd.to3857(nbr - np.nanmedian(nbr[stable]), Resampling.nearest, np.nan, TG)[sel]
        out[:, i] = np.where(np.isnan(rel), -128, np.clip(np.nan_to_num(rel) * 100, -127, 127).round())
    (WEB / "nbr.bin.gz").write_bytes(gzip.compress(out.tobytes(), 9))
    print("nbr evidence", out.shape, (WEB / "nbr.bin.gz").stat().st_size / 1e6, "MB gz")


def place_tiles(years=(2013, 2014, 2015), z=11, px=512):
    """True colour at 30 m in map tiles, for the satellite picture of a clicked place in the summers
    before the yearly Sentinel-2 mosaics. Sea and neighbouring provinces stay in."""
    size = 2 * np.pi * 6378137 / 2**z  # tile width in EPSG:3857
    west, south, east, north = wd.Transformer.from_crs(wd.CRS, "EPSG:3857", always_xy=True).transform_bounds(
        wd.left, wd.bottom, wd.right, wd.top)
    half = np.pi * 6378137
    c0, c1 = int((west + half) // size), int((east + half) // size)
    r0, r1 = int((half - north) // size), int((half - south) // size)
    from affine import Affine
    grid = (Affine(size / px, 0, c0 * size - half, 0, -size / px, half - r0 * size), (c1 - c0 + 1) * px, (r1 - r0 + 1) * px)
    for y in years:
        folder = WEB / f"place_{y}"
        folder.mkdir(exist_ok=True)
        with rasterio.open(DATA / f"landsat_{y}.tif") as s:
            a = np.stack([wd.to3857(s.read(b).astype(np.float32), Resampling.cubic, np.nan, grid) for b in (3, 2, 1)], -1)
        clear = ~np.isnan(a).any(-1)
        img = (np.clip(np.nan_to_num(a) / PLACE_WHITE, 0, 1) ** PLACE_GAMMA * 255).astype(np.uint8)
        rgba = np.dstack([img, (clear * 255).astype(np.uint8)])
        for r in range(r1 - r0 + 1):
            for c in range(c1 - c0 + 1):
                Image.fromarray(rgba[r * px:(r + 1) * px, c * px:(c + 1) * px]).save(
                    folder / f"{c0 + c}_{r0 + r}.webp", quality=82, method=6)
        print("place tiles", y, f"{sum(f.stat().st_size for f in folder.iterdir()) / 1e6:.1f} MB")
    return {"z": z, "x": [c0, c1], "y": [r0, r1], "years": list(years)}


def airport(px=(720, 480), half_m=5600):
    """Istanbul Airport in every summer at 30 m, for the picture beside the map (EPSG:3857, like the map)."""
    from affine import Affine
    x, y = wd.Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True).transform(28.7429, 41.262)
    k = half_m * wd.MERC_K * 2 / px[0]  # metres of the projection per pixel
    grid = (Affine(k, 0, x - k * px[0] / 2, 0, -k, y + k * px[1] / 2), px[0], px[1])
    for year in YEARS:
        with rasterio.open(DATA / f"landsat_{year}.tif") as s:
            a = np.stack([wd.to3857(s.read(b).astype(np.float32), Resampling.cubic, np.nan, grid) for b in (3, 2, 1)], -1)
        gap = np.isnan(a).any(-1)
        img = np.clip(np.nan_to_num(a) / PLACE_WHITE, 0, 1) ** PLACE_GAMMA * 255
        img[gap] = (205, 212, 207)
        Image.fromarray(img.astype(np.uint8)).save(WEB / f"airport_{year}.webp", quality=84, method=6)
        print("airport", year, f"no clear view {100 * gap.mean():.0f}%")


def main():
    for y in YEARS:
        if not (WEB / f"rgb_{y}.webp").exists():
            webp(y)
    print("webp done", sum((WEB / f"rgb_{y}.webp").stat().st_size for y in YEARS) / 1e6, "MB")
    maps = class_maps()
    wd.palette_layer(np.where(maps[2013] == 0, 0, 255), {0: "#c3dcc8"}, "tree_2013")
    with rasterio.open(OUT / "maps" / f"lossyear_{BEST}.tif") as s:
        ly = s.read(1).astype(np.int16)
    with rasterio.open(OUT / "maps" / f"distyear_{BEST}.tif") as s:
        dy = s.read(1).astype(np.int16)
    wd.palette_layer(np.where(ly > 0, ly - 2000, 0).astype(np.uint8),
                     {y - 2000: c for y, c in LOSS_PAL.items()}, "lossyear")
    with rasterio.open(DATA / "hansen.tif") as s:
        hly, tc, dm = s.read()
    hmask = (hly >= 14) & (hly <= 25) & (tc >= 30) & (dm == 1) & ~sea
    wd.palette_layer(np.where(hmask, hly, 0).astype(np.uint8),
                     {y - 2000: c for y, c in LOSS_PAL.items() if y <= 2025}, "hansen")

    # trajectory binary on a coarser 3857 grid (point queries and ring statistics)
    H, W = TH, TW
    nib = []
    for y in YEARS:
        a = wd.to3857(maps[y].astype(np.uint8), Resampling.nearest, 255, TG)
        nib.append(np.where(a == 255, 15, a).astype(np.uint8))
    nib.append(np.full((H, W), 15, np.uint8)) if len(nib) % 2 else None
    packed = [(nib[i] << 4) | nib[i + 1] for i in range(0, len(nib), 2)]
    our = wd.to3857(np.where(ly > 0, ly - 2000, 0).astype(np.uint8), Resampling.nearest, 0, TG)
    han = wd.to3857(np.where((hly >= 1) & (tc >= 30) & (dm == 1) & ~sea, hly, 0).astype(np.uint8),
                    Resampling.nearest, 0, TG)
    dst = wd.to3857(np.where(dy > 0, dy - 2000, 0).astype(np.uint8), Resampling.nearest, 0, TG)
    spectral_evidence(maps, dst)
    traj = np.stack(packed + [our, han, dst], -1).astype(np.uint8)  # (H, W, 10)
    raw = traj.tobytes()
    (WEB / "traj.bin.gz").write_bytes(gzip.compress(raw, 9))
    print("traj", traj.shape, len(raw) / 1e6, "MB raw ->", (WEB / "traj.bin.gz").stat().st_size / 1e6, "MB gz")

    meta = {"width": W, "height": H, "x0": TT.c, "y1": TT.f, "res": TT.a,
            "corners": json.loads((WEB / "bounds.json").read_text()), "years": YEARS,
            "overview_corners": [[round(a, 6), round(b, 6)] for a, b in (
                wd.Transformer.from_crs("EPSG:3857", "EPSG:4326", always_xy=True).transform(x, y_)
                for x, y_ in ((OT.c, OT.f), (OT.c + OW * OT.a, OT.f), (OT.c + OW * OT.a, OT.f + OH * OT.e),
                              (OT.c, OT.f + OH * OT.e)))],
            "classes": CLASSES, "class_colors": wd.PAL,
            "loss_colors": {str(y): c for y, c in LOSS_PAL.items()}, "bytes_per_pixel": int(traj.shape[-1]),
            "place_tiles": place_tiles()}
    airport()
    (WEB / "meta.json").write_text(json.dumps(meta, indent=1))

    ann = {m: pd.read_csv(TAB / f"annual_{m}.csv") for m in ("cnn", "rf")}
    hj = {m: json.loads((TAB / f"annual_hansen_{m}.json").read_text()) for m in ("cnn", "rf")}
    acc = {m: json.loads((TAB / f"accuracy_{m}.json").read_text()) for m in ("rf", "cnn")}
    a = ann[BEST]
    ref = json.loads((OUT / "reference" / "accuracy_sample" / "result.json").read_text())  # from 22_reference_result.py
    annual = {
        "years": [{"year": int(r.year), "loss_ha": round(r.permanent_loss_ha),
                   "hansen_ha": None if pd.isna(r.hansen_ha) else round(r.hansen_ha),
                   "tree_ha": round(r.tree_cover_smoothed_ha),
                   "gap_pct": round(100 * hj[BEST]["gap_filled_share_by_year"][str(int(r.year))], 1),
                   "classes": {c: round(a.loc[a.year == r.year, c].item()) for c in CLASSES}}
                  for r in a.itertuples()],
        "loss_total_ha": round(hj[BEST]["permanent_loss_ha_2014_2025"]),
        "loss_total_rf_ha": round(hj["rf"]["permanent_loss_ha_2014_2025"]),
        "gain_ha": round(hj[BEST]["gain_ha"]),
        "loss_to": dict(pd.read_csv(TAB / "t6_loss_to.csv").set_index("2026 class")["Area (ha)"].items()),
        "disturbed_ha": round(hj[BEST]["disturbance_ha_2014_2025"]),
        "regrown_pct": round(100 * hj[BEST]["share_of_disturbance_regrown_by_2026"]),
        "regrown_ha": round(hj[BEST]["disturbance_ha_2014_2025"] * hj[BEST]["share_of_disturbance_regrown_by_2026"]),
        "nbr_limit": [hj[BEST]["nbr_check"]["limit"][str(y)] for y in YEARS],
        "hansen": {"r": round(hj[BEST]["pearson_r_annual_loss_vs_hansen_2014_2025"], 2),
                   "year_within_1": round(100 * hj[BEST]["loss_year_within_1"]),
                   "overlap_1px": round(100 * hj[BEST]["share_of_our_permanent_loss_in_hansen_1px"]),
                   "r_disturbance": round(hj[BEST]["pearson_r_disturbance_vs_hansen_2014_2025"], 2),
                   "total_2014_2025_ha": round(a.loc[(a.year >= 2014) & (a.year <= 2025), "hansen_ha"].sum())},
        "loss_check": {"n": ref["n"], "confirmed": ref["final"]["loss_found"]["A"][0], "of": ref["final"]["loss_found"]["A"][1],
                       "pct": round(100 * ref["final"]["users_accuracy"]), "ci": round(100 * ref["final"]["users_accuracy_ci"]),
                       "full_ha": round(ref["final"]["loss_ha"] / 100) * 100, "full_ci_ha": round(ref["final"]["ci_ha"] / 100) * 100},
        "accuracy": {m: {"OA": round(v["OA"], 3), "kappa": round(v["kappa"], 3), "macro_F1": round(v["macro_F1"], 3),
                         "F1": {c: round(v["per_class"][c]["F1"], 3) for c in CLASSES}} for m, v in acc.items()},
        "base_dates": json.loads((DATA / "base_dates.json").read_text()),
        "districts": json.loads((TAB / "t7_districts.json").read_text()),
    }
    (WEB / "annual.json").write_text(json.dumps(annual, indent=1, ensure_ascii=False))

    hs = json.loads((WEB / "hotspots.geojson").read_text())
    osm = json.loads((DATA / "places_osm.json").read_text())
    import geopandas as gpd
    from shapely.geometry import Point
    prov = gpd.read_file(DATA / "istanbul_province.geojson").geometry.iloc[0]
    dist = json.loads((TAB / "t7_districts.json").read_text())
    # outline of the strip behind the motorway statistics (11_annual_figs.py), for the map
    strip = gpd.read_file(DATA / "osm_motorway_o7.geojson").to_crs(32635).buffer(500).union_all().simplify(25)
    strip = gpd.GeoSeries([strip.intersection(gpd.GeoSeries([prov], crs=4326).to_crs(32635).iloc[0])], crs=32635).to_crs(4326)
    strip.to_file(WEB / "motorway.geojson", driver="GeoJSON", COORDINATE_PRECISION=5)
    sites = [
        {"name": "Istanbul Airport", "aliases": ["istanbul airport", "airport", "havalimani", "havaalani",
                                                  "istanbul havalimani", "3. havalimani", "ucuncu havalimani", "new airport"],
         "lat": 41.262, "lon": 28.742, "kind": "site"},
        {"name": "Belgrad Forest", "aliases": ["belgrad", "belgrad forest", "belgrad ormani"], "lat": 41.18, "lon": 28.975, "kind": "site"},
        {"name": "Terkos Lake", "aliases": ["terkos", "terkos lake", "terkos golu"], "lat": 41.33, "lon": 28.55, "kind": "site"},
        {"name": "Yavuz Sultan Selim Bridge", "aliases": ["yavuz sultan selim", "3. kopru", "ucuncu kopru", "bridge",
                                                           "kopru", "third bridge"], "lat": 41.2027, "lon": 29.1117, "kind": "site"},
        {"name": "Northern Marmara Motorway", "aliases": ["kuzey marmara", "otoyol", "motorway", "highway", "otoban"],
         "lat": 41.215, "lon": 28.96, "kind": "corridor", "stats": json.loads((TAB / "t8_motorway.json").read_text())},
        {"name": "Ağaçlı mining area", "aliases": ["agacli"],
         "lat": 41.255, "lon": 28.83, "kind": "site"},
        {"name": "Ömerli Reservoir", "aliases": ["omerli", "omerli baraji", "omerli reservoir"], "lat": 41.05, "lon": 29.37, "kind": "site"},
        {"name": "Polonezköy", "aliases": ["polonezkoy"], "lat": 41.11, "lon": 29.212, "kind": "site"},
        {"name": "Sabiha Gökçen Airport", "aliases": ["sabiha gokcen", "sabiha gokcen havalimani", "sabiha gokcen airport"],
         "lat": 40.8986, "lon": 29.3092, "kind": "site"},
        {"name": "Atatürk Airport", "aliases": ["ataturk havalimani", "ataturk airport"], "lat": 40.9769, "lon": 28.8146, "kind": "site"},
        {"name": "Aydos Forest", "aliases": ["aydos", "aydos ormani", "aydos forest"], "lat": 40.935, "lon": 29.253, "kind": "site"},
        {"name": "Sazlıdere Reservoir", "aliases": ["sazlidere", "sazlidere baraji", "sazlidere dam", "kanal istanbul"], "lat": 41.12, "lon": 28.70, "kind": "site"},
        {"name": "Atatürk Arboretum", "aliases": ["arboretum", "ataturk arboretumu"], "lat": 41.1755, "lon": 28.985, "kind": "site"},
        {"name": "Büyükada", "aliases": ["buyukada"], "lat": 40.858, "lon": 29.119, "kind": "site"},
        {"name": "Kilyos", "aliases": ["kilyos"], "lat": 41.2453, "lon": 29.0371, "kind": "site"},
    ]
    for d in dist:
        sites.append({"name": d["district"], "aliases": [d["district"].lower()] + (["adalar"] if d["district"] == "Adalar" else []),
                      "lat": d["lat"], "lon": d["lon"], "kind": "district", "stats": d})
    for f in hs["features"]:
        p = f["properties"]
        sites.append({"name": p["name"], "aliases": [p["name"].lower()], "lat": p["lat"], "lon": p["lon"],
                      "kind": "hotspot", "rank": p["rank"]})
    for o in osm:
        if o["kind"] in ("village", "suburb", "quarter", "town", "neighbourhood", "hamlet", "water") \
                and prov.contains(Point(o["lon"], o["lat"])):
            sites.append({"name": o["name"], "aliases": [], "lat": o["lat"], "lon": o["lon"], "kind": o["kind"]})
    (WEB / "places.json").write_text(json.dumps(sites, ensure_ascii=False))
    print("places", len(sites))


if __name__ == "__main__":
    main()
