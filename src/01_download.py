"""Download and grid all inputs onto one 30 m UTM 35N grid.

The province boundary is not downloaded: data/istanbul_province.geojson is part of the repository.

Outputs (data/):
  landsat_{year}.tif            clearest summer date, cloud gaps filled from the next dates (6 bands, SR)
  source_{year}.tif             date that filled the pixel: 0 none, 1 the base date, 2 and up the next ones
  wc2021_10m.tif                ESA WorldCover 2021 codes on a 10 m grid nested in the 30 m grid
  hansen.tif                    Hansen GFC v1.13: lossyear, treecover2000, datamask
  scenes.json, base_dates.json  scene ids found for every summer, base date of every summer
"""
import datetime
import json
import os
import time

import numpy as np
import planetary_computer as pc
import pystac_client
import rasterio
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT

from config import BANDS, BBOX_LL, CRS, DATA, PROVINCE, RES, WINDOW, YEARS

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                  CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif,.TIF",
                  GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="2")
DATA.mkdir(exist_ok=True)
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"


def target_grid(res):
    """Grid snapped to the Landsat pixel lattice (corners at 30k + 15 m)."""
    tr = Transformer.from_crs("EPSG:4326", CRS, always_xy=True)
    xs, ys = zip(*[tr.transform(x, y) for x in BBOX_LL[::2] for y in BBOX_LL[1::2]])
    snap = lambda v, f: f((v - 15) / 30) * 30 + 15
    x0, x1 = snap(min(xs), np.floor), snap(max(xs), np.ceil)
    y0, y1 = snap(min(ys), np.floor), snap(max(ys), np.ceil)
    w, h = int(round((x1 - x0) / res)), int(round((y1 - y0) / res))
    return from_origin(x0, y1, res, res), w, h


T30, W30, H30 = target_grid(RES)
T10, W10, H10 = target_grid(10.0)
PROFILE = dict(driver="GTiff", crs=CRS, compress="deflate", tiled=True,
               blockxsize=256, blockysize=256)


def warp(href, transform, w, h, resampling=Resampling.nearest, dtype=None, tries=4):
    for k in range(tries):  # transient HTTP errors on the blob store
        try:
            return _warp(href, transform, w, h, resampling, dtype)
        except rasterio.errors.RasterioIOError:
            if k == tries - 1:
                raise
            time.sleep(5 * (k + 1))


def _warp(href, transform, w, h, resampling=Resampling.nearest, dtype=None):
    with rasterio.open(href) as src, WarpedVRT(
            src, crs=CRS, transform=transform, width=w, height=h,
            resampling=resampling, src_nodata=src.nodata) as vrt:
        a = vrt.read(1)
    return a.astype(dtype) if dtype else a


def find_scenes(cat, year):
    """All WRS path 180 Landsat 8/9 scenes of the summer window (scene cloud < 60 %)."""
    items = cat.search(collections=["landsat-c2-l2"], bbox=BBOX_LL,
                       datetime=f"{year}-{WINDOW[0]}/{year}-{WINDOW[1]}",
                       query={"eo:cloud_cover": {"lt": 60},
                              "platform": {"in": ["landsat-8", "landsat-9"]}}).item_collection()
    return sorted(i.id for i in items if i.properties["landsat:wrs_path"] == "180")


def province_mask():
    import geopandas as gpd
    from rasterio import features as rfeat
    g = gpd.read_file(PROVINCE).to_crs(CRS)
    return rfeat.rasterize([(geom, 1) for geom in g.geometry], out_shape=(H30, W30), transform=T30,
                           fill=0, dtype="uint8").astype(bool)


def landsat(cat, year, ids):
    """Best-available-pixel composite for one summer.

    1. Read only QA_PIXEL of every acquisition (both rows of a pass merged) and score each date:
       clear share inside the province minus 0.004 per day away from 24 July (day 205).
    2. Fill the composite from the best date downwards, each date only where the pixel is still
       empty and clear, until the province is covered. The best date is the base image.
    """
    coll = cat.get_collection("landsat-c2-l2")
    prov = province_mask()
    doy = lambda d: datetime.date(int(d[:4]), int(d[4:6]), int(d[6:])).timetuple().tm_yday
    scenes = {}
    for sid in ids:
        it = pc.sign(coll.get_item(sid))
        try:
            qa = warp(it.assets["qa_pixel"].href, T30, W30, H30)
        except rasterio.errors.RasterioIOError as e:
            print(year, sid, "skipped, unreadable QA:", str(e)[:60])
            continue
        # QA_PIXEL bits: 0 fill, 1 dilated cloud, 2 cirrus, 3 cloud, 4 cloud shadow
        good = (qa != 0) & ((qa & 0b11111) == 0)
        if good[prov].mean() > 0.01:
            scenes.setdefault(sid.split("_")[3], []).append((sid, good))
    score = {d: np.logical_or.reduce([g for _, g in v])[prov].mean() - 0.004 * abs(doy(d) - 205)
             for d, v in scenes.items()}
    order = sorted(score, key=score.get, reverse=True)
    out = np.full((len(BANDS), H30, W30), np.nan, np.float32)
    source = np.zeros((H30, W30), np.uint8)  # 0 none, k = k-th date used (1 = base)
    used = []
    for k, d in enumerate(order, 1):
        empty = np.isnan(out[0])
        if (empty & prov).mean() < 0.0005 * prov.mean():
            break
        for sid, good in scenes[d]:
            need = empty & good
            if not need.any():
                continue
            it = pc.sign(coll.get_item(sid))
            try:
                for i, b in enumerate(BANDS):
                    dn = warp(it.assets[b].href, T30, W30, H30, dtype=np.float32)
                    ok = need & (dn > 0)
                    out[i][ok] = dn[ok] * 0.0000275 - 0.2
                    del dn
            except rasterio.errors.RasterioIOError as e:
                print(year, sid, "skipped, unreadable asset on the mirror:", str(e)[:60])
                out[:, need] = np.nan
                continue
            filled = need & ~np.isnan(out).any(0)
            out[:, need & ~filled] = np.nan
            source[filled] = k
            empty = np.isnan(out[0])
        used.append(d)
        print(year, d, f"score {score[d]:.3f}, province filled {(~np.isnan(out[0]) & prov).sum() / prov.sum():.4f}")
    base_date = order[0]
    print(year, f"base {base_date} dates used {len(used)} of {len(order)}, "
                f"province valid {(~np.isnan(out[0]) & prov).sum() / prov.sum():.4f}")
    with rasterio.open(DATA / f"landsat_{year}.tif", "w", **PROFILE, width=W30, height=H30,
                       count=len(BANDS), dtype="float32", nodata=np.nan, transform=T30) as dst:
        dst.write(out)
        dst.descriptions = tuple(BANDS)
    with rasterio.open(DATA / f"source_{year}.tif", "w", **PROFILE, width=W30, height=H30,
                       count=1, dtype="uint8", transform=T30) as dst:
        dst.write(source, 1)
    return base_date


def worldcover():
    url = ("/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
           "ESA_WorldCover_10m_2021_v200_N39E027_Map.tif")
    a = warp(url, T10, W10, H10)
    with rasterio.open(DATA / "wc2021_10m.tif", "w", **PROFILE, width=W10, height=H10,
                       count=1, dtype="uint8", nodata=0, transform=T10) as dst:
        dst.write(a, 1)
    print("worldcover", np.unique(a, return_counts=True))


def hansen():
    base = ("/vsicurl/https://storage.googleapis.com/earthenginepartners-hansen/"
            "GFC-2025-v1.13/Hansen_GFC-2025-v1.13_{}_50N_020E.tif")
    layers = ["lossyear", "treecover2000", "datamask"]
    with rasterio.open(DATA / "hansen.tif", "w", **PROFILE, width=W30, height=H30,
                       count=3, dtype="uint8", transform=T30) as dst:
        for i, lyr in enumerate(layers, 1):
            dst.write(warp(base.format(lyr), T30, W30, H30, dtype=np.uint8), i)
            print("hansen", lyr, "done")
        dst.descriptions = tuple(layers)


if __name__ == "__main__":
    cat = pystac_client.Client.open(STAC)
    print("grid", W30, H30, T30)
    import sys
    years = [int(a) for a in sys.argv[1:]] or YEARS  # optional subset/order, e.g. 2026 2025 ...
    scenes = {y: find_scenes(cat, y) for y in YEARS}
    (DATA / "scenes.json").write_text(json.dumps(scenes, indent=1))
    scenes = {y: scenes[y] for y in years}
    bpath = DATA / "base_dates.json"
    base = json.loads(bpath.read_text()) if bpath.exists() else {}
    for year, ids in scenes.items():
        if not (DATA / f"landsat_{year}.tif").exists():
            d = landsat(cat, year, ids)
            base = json.loads(bpath.read_text()) if bpath.exists() else {}  # another run may have written
            base[str(year)] = d
            bpath.write_text(json.dumps(dict(sorted(base.items())), indent=1))
    if not (DATA / "wc2021_10m.tif").exists():
        worldcover()
    if not (DATA / "hansen.tif").exists():
        hansen()
