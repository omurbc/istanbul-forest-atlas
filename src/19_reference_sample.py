"""Reference sample for the loss map: a stratified random sample of pixels that both classifiers map as
tree cover in 2013, and the sheets of image chips from which two vision-language models read each of them.

This is the accuracy sample (250 pixels, ids Q...), drawn after the loss rule was fixed; it measures the
accuracy of the final map. The development sample (240 pixels, ids P..., results/reference/development_sample)
was drawn the same way from the map of an earlier rule and served to improve the rule.

Strata   A  permanent loss
         B  disturbed, but no permanent loss
         C  no loss mapped, but another source points to one (Hansen GFC loss 2014-2025, or trees of
            2017 gone by 2023 in the IO land cover, or a non-tree CNN class in 2026)
         D  the remaining tree cover of 2013
Chips    450 m x 450 m around the pixel: Landsat 8 summers 2013 and 2015 (30 m) and Sentinel-2 L2A
         summers 2017, 2019, 2021, 2023, 2025, 2026 (10 m), true colour above, NIR-SWIR1-red below.
The sheets carry only a running number in random order, not the stratum or any map value.

Outputs: results/reference/accuracy_sample/points.csv (number, stratum, position) and strata.json (areas), and
the sheets in the folder given on the command line."""
import importlib
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import planetary_computer as pc
import pystac_client
import rasterio
from matplotlib import font_manager
from PIL import Image, ImageDraw, ImageFont
from pyproj import Transformer
from rasterio.windows import from_bounds
from shapely.geometry import Point, shape

from config import BBOX_LL, CRS, DATA, OUT

dl = importlib.import_module("01_download")
chg = importlib.import_module("05_change")
io = importlib.import_module("17_io_loss_check")
HA, HALF, PX = 0.09, 225, 150
N = {"A": 90, "B": 30, "C": 40, "D": 90}
S2_YEARS = (2017, 2019, 2021, 2023, 2025, 2026)
S2_BANDS = ("B02", "B03", "B04", "B08", "B11")
REF = OUT / "reference" / "accuracy_sample"


def strata():
    cnn13, loss, dist = io.read("cnn_2013"), io.read("lossyear_cnn") > 0, io.read("distyear_cnn") > 0
    base = (chg.majority(cnn13) == 0) & (chg.majority(io.read("rf_2013")) == 0) & io.study
    c26 = chg.majority(io.read("cnn_2026"))
    with rasterio.open(DATA / "hansen.tif") as s:
        hly, tc, _ = s.read()
    t17, _ = io.io_tree(2017)
    t23, _ = io.io_tree(2023)
    hint = ((hly >= 14) & (hly <= 25) & (tc >= 30)) | (t17 & ~t23) | (c26 != 0)
    free = base & ~loss & ~dist
    return {"A": loss, "B": base & dist & ~loss, "C": free & hint, "D": free & ~hint}


def points(st):
    rng = np.random.default_rng(20261227)
    T = rasterio.open(OUT / "maps" / "cnn_2013.tif").transform
    rows = []
    for k, m in st.items():
        idx = np.flatnonzero(m)
        for j in rng.choice(idx, N[k], replace=False):
            r, c = divmod(int(j), m.shape[1])
            x, y = T * (c + 0.5, r + 0.5)
            rows.append({"stratum": k, "row": r, "col": c, "x": x, "y": y})
    df = pd.DataFrame(rows).sample(frac=1, random_state=7).reset_index(drop=True)
    df.insert(0, "id", [f"Q{i:03d}" for i in range(1, len(df) + 1)])
    df["lon"], df["lat"] = Transformer.from_crs(CRS, "EPSG:4326", always_xy=True).transform(df.x.values, df.y.values)
    return df


def window(src, x, y, n):
    """n x n samples of the 450 m square around (x, y), in the sample's own CRS (UTM 35N)."""
    w = from_bounds(x - HALF, y - HALF, x + HALF, y + HALF, src.transform)
    return src.read(1, window=w, out_shape=(n, n), boundless=True, fill_value=0)


def sentinel(df, year, cat):
    items = cat.search(collections=["sentinel-2-l2a"], bbox=BBOX_LL, datetime=f"{year}-06-15/{year}-08-31",
                       query={"eo:cloud_cover": {"lt": 30}}).item_collection()
    items = sorted((i for i in items if i.properties["s2:mgrs_tile"].startswith("35")), key=lambda i: i.properties["eo:cloud_cover"])
    geo = [shape(i.geometry) for i in items]
    cand = [[k for k, g in enumerate(geo) if g.contains(Point(lo, la).buffer(0.004))] for lo, la in zip(df.lon, df.lat)]
    pick, rank, todo = {}, 0, list(range(len(df)))
    pool = ThreadPoolExecutor(12)

    def scl(job):
        k, idx = job
        with rasterio.open(pc.sign(items[k]).assets["SCL"].href) as src:
            return [(i, k, float(np.isin(window(src, df.x[i], df.y[i], 23), (0, 1, 3, 8, 9, 10)).mean())) for i in idx]

    while todo and rank < 25:  # the least cloudy scene whose own chip is clear
        jobs = {}
        for i in todo:
            if rank < len(cand[i]):
                jobs.setdefault(cand[i][rank], []).append(i)
        for out in pool.map(scl, jobs.items()):
            for i, k, bad in out:
                if bad <= 0.02:
                    pick[i] = k
        todo = [i for i in todo if i not in pick and rank + 1 < len(cand[i])]
        rank += 1
    chips = {}

    def read(job):
        (k, band), idx = job
        it = pc.sign(items[k])
        shift = 1000 if float(it.properties.get("s2:processing_baseline", "0")) >= 4 else 0
        with rasterio.open(it.assets[band].href) as src:
            return [(i, band, (window(src, df.x[i], df.y[i], 45).astype(np.float32) - shift) / 1e4) for i in idx]

    jobs = {}
    for i, k in pick.items():
        for b in S2_BANDS:
            jobs.setdefault((k, b), []).append(i)
    for out in pool.map(read, jobs.items()):
        for i, b, a in out:
            chips.setdefault(i, {})[b] = a
    dates = {i: items[k].datetime.strftime("%d %b %Y") for i, k in pick.items()}
    print(year, "chips", len(pick), "of", len(df), "scenes", len(set(pick.values())), flush=True)
    return chips, dates


def picture(b):
    """(true colour, NIR-SWIR1-red) chips from reflectance bands."""
    f = lambda a, top: np.clip(a / top, 0, 1) ** 0.8
    tc = np.dstack([f(b["B04"], 0.17), f(b["B03"], 0.15), f(b["B02"], 0.13)])
    fc = np.dstack([f(b["B08"], 0.5), f(b["B11"], 0.4), f(b["B04"], 0.2)])
    return [Image.fromarray((a * 255).astype(np.uint8)).resize((PX, PX), Image.BICUBIC) for a in (tc, fc)]


def main(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    REF.mkdir(parents=True, exist_ok=True)
    st = strata()
    (REF / "strata.json").write_text(json.dumps({k: {"ha": round(float(m.sum() * HA), 1), "n": N[k]} for k, m in st.items()}, indent=1))
    print((REF / "strata.json").read_text())
    df = points(st)
    df.to_csv(REF / "points.csv", index=False)
    cat = pystac_client.Client.open(dl.STAC)
    s2 = {y: sentinel(df, y, cat) for y in S2_YEARS}
    ls = {}
    for y in (2013, 2015):
        with rasterio.open(DATA / f"landsat_{y}.tif") as src:
            ls[y] = {i: dict(zip(("B02", "B03", "B04", "B08", "B11"),
                                 np.nan_to_num(src.read((1, 2, 3, 4, 5), window=from_bounds(df.x[i] - HALF, df.y[i] - HALF, df.x[i] + HALF, df.y[i] + HALF, src.transform),
                                                        boundless=True, fill_value=0)))) for i in range(len(df))}
    font = ImageFont.truetype(font_manager.findfont("DejaVu Sans"), 13)
    gap, head, per = 6, 20, 5
    cols = [("L8", 2013), ("L8", 2015)] + [("S2", y) for y in S2_YEARS]
    w, h = len(cols) * (PX + gap) + gap, per * (head + 2 * PX + 3 * gap)
    for s in range(0, len(df), per):
        im = Image.new("RGB", (w, h), "white")
        d = ImageDraw.Draw(im)
        for j, i in enumerate(range(s, min(s + per, len(df)))):
            y0 = j * (head + 2 * PX + 3 * gap)
            for k, (sat, yr) in enumerate(cols):
                x0 = gap + k * (PX + gap)
                bands = ls[yr].get(i) if sat == "L8" else s2[yr][0].get(i)
                label = f"{df.id[i]}  L8 summer {yr}" if sat == "L8" else f"S2 {s2[yr][1].get(i, str(yr) + ' none')}"
                d.text((x0, y0 + 3), label, fill="black", font=font)
                if bands is None:
                    continue
                for q, chip in enumerate(picture(bands)):
                    yy = y0 + head + q * (PX + gap)
                    im.paste(chip, (x0, yy))
                    c = PX / 2
                    d.rectangle([x0 + c - 6, yy + c - 6, x0 + c + 6, yy + c + 6], outline=(255, 255, 0) if q == 0 else (255, 255, 255))
        im.save(folder / f"sheet_{s // per + 1:02d}.png")
    print("sheets", (len(df) + per - 1) // per)


if __name__ == "__main__":
    main(sys.argv[1])
