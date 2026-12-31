"""Figures and tables for the year-by-year analysis (CNN unless stated).

fig4_lossyear  permanent loss of 2013 tree cover coloured by loss year + 2013/2026 chips
fig6_annual    (a) annual loss, CNN and RF vs Hansen GFC; (b) raw annual tree area
t4_annual      agreement with Hansen, two-date vs annual
t5_hotspots    largest loss patches with their main loss years; site/data/hotspots.geojson
t6_loss_to     2026 class of the lost 2013 tree cover
"""
import importlib
import json

import matplotlib
import numpy as np
import pandas as pd
import rasterio
from matplotlib import colormaps
from matplotlib.colors import to_rgb

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
from pyproj import Transformer
from rasterio import features
from scipy import ndimage
from shapely.geometry import mapping, shape
from shapely.ops import transform as shp_transform, unary_union

from config import CLASSES, CRS, DATA, OUT, TAB

f6 = importlib.import_module("06_figures")  # style, helpers, extent
BEST = "cnn"
HA = 0.09
LOSS_YEARS = list(range(2014, 2026))
ramp = colormaps["magma"]
YCOL = {y: ramp(0.12 + 0.76 * i / (len(LOSS_YEARS))) for i, y in enumerate(LOSS_YEARS + [2026])}
sea = ~np.load(DATA / "study.npy")


def read(path):
    with rasterio.open(path) as s:
        return s.read(1), s.profile


ly, prof = read(OUT / "maps" / f"lossyear_{BEST}.tif")
T = prof["transform"]


def fig4():
    img = np.ones(ly.shape + (3,))
    m13 = read(OUT / "maps" / f"{BEST}_2013.tif")[0]
    img[m13 == 0] = to_rgb("#d8e6d3")  # 2013 tree cover, for context
    img[(m13 != 0) & (m13 != 255)] = to_rgb("#f2f2f2")
    for y in LOSS_YEARS:
        img[ly == y] = YCOL[y][:3]
    img[sea] = to_rgb(f6.SEA)
    fig = plt.figure(figsize=(f6.COL2, 4.1))
    ax = fig.add_axes([0.0, 0.37, 0.72, 0.6])
    ax.imshow(img, extent=f6.EXT, interpolation="nearest")
    f6.districts(ax, color="#555555", lw=0.25, alpha=0.6)
    f6.km_axes(ax, ticks=False)
    f6.scalebar(ax, 10)
    f6.north(ax)
    ax.set_title("(a) Confirmed loss of 2013 tree cover by year of loss, 2014-2025 (CNN), Istanbul", loc="left")
    cax = fig.add_axes([0.745, 0.62, 0.22, 0.035])
    cols = [YCOL[y] for y in LOSS_YEARS]
    cax.imshow([cols], aspect="auto", extent=[2013.5, 2025.5, 0, 1])
    cax.set_yticks([])
    cax.set_xticks([2014, 2017, 2020, 2023, 2025])
    cax.tick_params(labelsize=6.5)
    cax.set_title("Year of loss", fontsize=7, loc="left")
    from matplotlib.patches import Patch
    fig.legend(handles=[Patch(fc="#d8e6d3", label="Tree cover 2013, kept"), Patch(fc="#f2f2f2", ec="#bbb", lw=0.4, label="Other land"),
                        Patch(fc=f6.SEA, ec="#bbb", lw=0.4, label="Sea (excluded)")],
               loc="upper left", bbox_to_anchor=(0.735, 0.58), frameon=False, fontsize=6.8)
    to_utm = Transformer.from_crs("EPSG:4326", CRS, always_xy=True)
    zooms = [("Istanbul Airport", 41.262, 28.738, 95), ("Pirinççi quarries", 41.203, 28.842, 45)]
    for i, (name, lat, lon, half) in enumerate(zooms):
        r, c = ~T * to_utm.transform(lon, lat)
        r, c = int(c), int(r)
        win = rasterio.windows.Window(c - half, r - half, 2 * half, 2 * half)
        sub = ly[r - half:r + half, c - half:c + half] > 0
        for j, yr in enumerate((2013, 2026)):
            a = fig.add_axes([0.005 + (2 * i + j) * 0.25, 0.0, 0.24, 0.31])
            a.imshow(f6.rgb(yr, win), interpolation="bilinear")
            if yr == 2026:
                a.contour(sub, levels=[0.5], colors="#ffff00", linewidths=0.4)
            a.set_xticks([])
            a.set_yticks([])
            a.set_title(f"({'bcde'[2 * i + j]}) {name}, {yr}", loc="left", fontsize=7)
        x0, y0 = (c - half) * 0.03 + f6.EXT[0], f6.EXT[3] - (r + half) * 0.03
        ax.add_patch(Rectangle((x0, y0), 2 * half * 0.03, 2 * half * 0.03, fill=False, ec="k", lw=0.7))
        ax.text(x0 + 0.3, y0 + 2 * half * 0.03 + 0.4, "b, c" if i == 0 else "d, e", fontsize=6.5,
                bbox=dict(boxstyle="round,pad=0.1", fc="white", ec="none", alpha=0.8))
    f6.save(fig, "fig4_lossyear")


def fig6():
    a = {m: pd.read_csv(TAB / f"annual_{m}.csv") for m in ("cnn", "rf")}
    hj = json.loads((TAB / "annual_hansen_cnn.json").read_text())
    fig, (ax, bx) = plt.subplots(1, 2, figsize=(f6.COL2, 2.15), gridspec_kw={"width_ratios": [1.35, 1]})
    yrs = np.array(LOSS_YEARS)
    get = lambda m, col: np.array([a[m].loc[a[m].year == y, col].item() for y in yrs])
    w = 0.27
    ax.bar(yrs - w, get("cnn", "permanent_loss_ha"), w, color="#1f4d2e", label="Permanent loss (CNN)")
    ax.bar(yrs, get("cnn", "disturbance_ha"), w, color="#8fb996", label="Disturbance incl. regrowth (CNN)")
    ax.bar(yrs + w, get("cnn", "hansen_ha"), w, color="#c51b8a", label="Hansen GFC v1.13")
    ax.set_xticks(yrs[::2])
    ax.set_ylabel("Tree-cover loss (ha)")
    ax.set_title(f"(a) Annual loss of 2013 tree cover, Istanbul (r = {hj['pearson_r_annual_loss_vs_hansen_2014_2025']:.2f} "
                 f"and {hj['pearson_r_disturbance_vs_hansen_2014_2025']:.2f} with Hansen)", loc="left", fontsize=7.2)
    ax.legend(frameon=False, fontsize=6.3, loc="upper right")
    c = a["cnn"]
    bx.plot(c.year, c.tree_cover_ha / 1000, "o-", color="#9aa79a", ms=2.5, lw=0.8, label="single summer")
    bx.plot(c.year, c.tree_cover_3yr_mean_ha / 1000, "-", color="#1f4d2e", lw=1.6, label="3-year mean")
    bx.set_ylabel("Tree cover (1000 ha)")
    bx.set_xticks(range(2013, 2027, 3))
    bx.set_title("(b) Tree-cover area per summer (CNN)", loc="left", fontsize=7.2)
    bx.legend(frameon=False, fontsize=6.3)
    for x in (ax, bx):
        x.spines[["top", "right"]].set_visible(False)
    plt.subplots_adjust(wspace=0.28)
    f6.save(fig, "fig6_annual")


def districts_table():
    import geopandas as gpd
    from rasterio import features as rfeat
    g = gpd.read_file(DATA / "istanbul_districts.geojson")
    g["shapeName"] = g["shapeName"].replace({"Prince Islands": "Adalar"})
    gu = g.to_crs(CRS)
    zone = rfeat.rasterize([(geom, i + 1) for i, geom in enumerate(gu.geometry)], out_shape=ly.shape,
                           transform=T, fill=0, dtype="int16")
    m13 = read(OUT / "maps" / f"{BEST}_2013.tif")[0]
    m26 = importlib.import_module("05_change").majority(read(OUT / "maps" / f"{BEST}_2026.tif")[0])
    dist = read(OUT / "maps" / f"distyear_{BEST}.tif")[0]
    regrown = read(OUT / "maps" / f"regrown_{BEST}.tif")[0]
    with rasterio.open(DATA / "hansen.tif") as s_:
        hly, tc, dm = s_.read()
    hmask = (hly >= 14) & (hly <= 25) & (tc >= 30) & ~sea

    def stats(name, z, point):
        tree = float(((m13 == 0) & z).sum() * HA)
        loss = float(((ly > 0) & z).sum() * HA)
        yrs = pd.Series(ly[(ly > 0) & z]).value_counts()
        return {"district": name, "tree_2013_ha": round(tree), "loss_ha": round(loss),
                "classes_2013": [round(float(((m13 == k) & z).sum() * HA)) for k in range(6)],
                "classes_2026": [round(float(((m26 == k) & z).sum() * HA)) for k in range(6)],
                "loss_pct_of_2013_tree": round(100 * loss / tree, 3) if tree else 0.0,
                "hansen_ha": round(float((hmask & z).sum() * HA)),
                "peak_year": int(yrs.index[0]) if len(yrs) else None,
                "by_year": {str(int(k)): round(float(v * HA)) for k, v in yrs.sort_index().items()},
                "loss_to": {CLASSES[k]: round(float(((m26 == k) & (ly > 0) & z).sum() * HA)) for k in range(6)},
                "disturbed_ha": round(float(((dist > 0) & z).sum() * HA)),
                "regrown_ha": round(float(((regrown > 0) & z).sum() * HA)),
                "lat": round(point.y, 4), "lon": round(point.x, 4)}

    rows = [stats(name, zone == i, g.geometry.iloc[i - 1].representative_point()) for i, name in enumerate(g.shapeName, 1)]
    # the strip 500 m on each side of the Northern Marmara Motorway (O-7), axis from OpenStreetMap
    road = gpd.read_file(DATA / "osm_motorway_o7.geojson")
    strip = rfeat.rasterize([road.to_crs(CRS).buffer(500).union_all()], out_shape=ly.shape, transform=T, fill=0, dtype="uint8") > 0
    corridor = stats("Northern Marmara Motorway", strip & (zone > 0) & ~sea, road.geometry.iloc[0].representative_point())
    corridor.update(width_m=500, bbox=[round(float(v), 4) for v in road.total_bounds])
    (TAB / "t8_motorway.json").write_text(json.dumps(corridor, indent=1, ensure_ascii=False))
    rows.sort(key=lambda r: -r["loss_ha"])
    (TAB / "t7_districts.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    df = pd.DataFrame([{k: v for k, v in r.items() if k not in ("by_year", "loss_to", "classes_2013", "classes_2026", "lat", "lon")} for r in rows])
    df.to_csv(TAB / "t7_districts.csv", index=False)
    (TAB / "t7_districts.md").write_text(df.head(15).to_markdown(index=False))
    print(df.head(15).to_string(index=False))


def tables():
    m26 = importlib.import_module("05_change").majority(read(OUT / "maps" / f"{BEST}_2026.tif")[0])
    lost = ly > 0
    t6 = pd.DataFrame({"2026 class": CLASSES,
                       "Area (ha)": [round(float((lost & (m26 == i)).sum() * HA)) for i in range(len(CLASSES))]})
    t6 = t6[t6["Area (ha)"] > 0]
    t6["Share (%)"] = (100 * t6["Area (ha)"] / t6["Area (ha)"].sum()).round(1)
    t6.to_csv(TAB / "t6_loss_to.csv", index=False)
    (TAB / "t6_loss_to.md").write_text(t6.to_markdown(index=False))

    two = {m: json.loads((TAB / f"change_{m}.json").read_text()) for m in ("rf", "cnn")}
    ann = {m: json.loads((TAB / f"annual_hansen_{m}.json").read_text()) for m in ("rf", "cnn")}
    hy = pd.read_csv(TAB / "annual_cnn.csv")
    hansen_total = hy.loc[(hy.year >= 2014) & (hy.year <= 2025), "hansen_ha"].sum()
    pick = lambda k, f=round: [f(ann[m][k]) for m in ("rf", "cnn")]
    rows = [
        ("Tree loss, two dates 2013 vs 2026 (ha)", *[round(two[m]["tree_loss_ha"]) for m in ("rf", "cnn")]),
        ("Tree gain, two dates (ha)", *[round(two[m]["tree_gain_ha"]) for m in ("rf", "cnn")]),
        ("Permanent loss, annual 2014-2025 (ha)", *pick("permanent_loss_ha_2014_2025")),
        ("Disturbance incl. regrowth, 2014-2025 (ha)", *pick("disturbance_ha_2014_2025")),
        ("Disturbed area regrown by 2026 (%)", *[round(100 * ann[m]["share_of_disturbance_regrown_by_2026"], 1) for m in ("rf", "cnn")]),
        ("Established gain, annual (ha)", *pick("gain_ha")),
        ("Hansen loss 2014-2025 (ha)", round(hansen_total), round(hansen_total)),
        ("Annual r with Hansen, permanent loss", *[round(ann[m]["pearson_r_annual_loss_vs_hansen_2014_2025"], 2) for m in ("rf", "cnn")]),
        ("Annual r with Hansen, disturbance", *[round(ann[m]["pearson_r_disturbance_vs_hansen_2014_2025"], 2) for m in ("rf", "cnn")]),
        ("Hansen loss inside our disturbance, 1-px (%)", *[round(100 * ann[m]["share_of_hansen_in_disturbance_1px"], 1) for m in ("rf", "cnn")]),
        ("Same loss year as Hansen (%)", *[round(100 * ann[m]["loss_year_same_as_hansen"], 1) for m in ("rf", "cnn")]),
        ("Loss year within 1 year (%)", *[round(100 * ann[m]["loss_year_within_1"], 1) for m in ("rf", "cnn")]),
        ("Northern zone: permanent loss (ha)", *[round(ann[m]["north_zone"]["loss_ha"]) for m in ("rf", "cnn")]),
        ("Northern zone: Hansen loss (ha)", *[round(ann[m]["north_zone"]["hansen_ha"]) for m in ("rf", "cnn")]),
        ("Northern zone: annual r with Hansen", *[round(ann[m]["north_zone"]["pearson_r"], 2) for m in ("rf", "cnn")]),
    ]
    t4 = pd.DataFrame(rows, columns=["Measure", "RF", "CNN"])
    t4.to_csv(TAB / "t4_annual.csv", index=False)
    (TAB / "t4_annual.md").write_text(t4.to_markdown(index=False))

    # one patch = lost pixels at most two pixels (60 m) apart: old forest roads do not cut a clearing in two
    lab, n = ndimage.label(ndimage.binary_dilation(lost, np.ones((3, 3))), structure=np.ones((3, 3)))
    lab = np.where(lost, lab, 0)
    sizes = ndimage.sum(lost, lab, range(1, n + 1))
    order = np.argsort(sizes)[::-1][:10] + 1
    to_ll = Transformer.from_crs(CRS, "EPSG:4326", always_xy=True)
    with rasterio.open(DATA / "hansen.tif") as s:
        hly, tc, dm = s.read()
    hmask = (hly >= 14) & (hly <= 25) & (tc >= 30)
    names = json.loads((DATA / "places_osm.json").read_text())
    import geopandas as gpd
    from shapely.geometry import Point
    prov = gpd.read_file(DATA / "istanbul_province.geojson").geometry.iloc[0]
    villages = [p for p in names if p["kind"] in ("village", "suburb", "quarter", "town", "neighbourhood")
                and prov.contains(Point(p["lon"], p["lat"]))]
    dg = gpd.read_file(DATA / "istanbul_districts.geojson")
    rows, feats = [], []
    for rank, i in enumerate(order, 1):
        m = lab == i
        rr, cc = ndimage.center_of_mass(m)
        lon, lat = to_ll.transform(*(T * (cc + 0.5, rr + 0.5)))
        near = min(villages, key=lambda p: (p["lat"] - lat) ** 2 + ((p["lon"] - lon) * 0.75) ** 2)
        yrs = pd.Series(ly[m]).value_counts()
        main = ", ".join(str(y) for y in yrs.index[:2])
        name = "Istanbul Airport" if rank == 1 else near["name"]
        d26 = CLASSES[int(np.bincount(m26[m], minlength=6)[:6].argmax())]
        rows.append({"Location": name, "Area (ha)": round(float(sizes[i - 1] * HA)),
                     "Lat, Lon": f"{lat:.3f}, {lon:.3f}", "Main loss years": main, "2026 class": d26,
                     "Hansen (%)": round(100 * float(hmask[m].mean()))})
        g = unary_union([shape(gg) for gg, v in features.shapes(m.astype(np.uint8), mask=m, transform=T) if v == 1])
        g = shp_transform(to_ll.transform, g.simplify(30, preserve_topology=True))
        feats.append({"type": "Feature", "geometry": mapping(g), "properties": {
            "rank": rank, "name": name, "area_ha": rows[-1]["Area (ha)"], "class_2026": d26,
            "district": dg.shapeName[dg.contains(Point(lon, lat))].iloc[0],
            "by_year": {str(int(k)): round(float(v * HA)) for k, v in yrs.sort_index().items()},
            "loss_to": {CLASSES[k]: round(float((m & (m26 == k)).sum() * HA)) for k in range(6)},
            "hansen_pct": rows[-1]["Hansen (%)"], "loss_years": main, "lat": round(lat, 5), "lon": round(lon, 5)}})
    t5 = pd.DataFrame(rows)
    t5.to_csv(TAB / "t5_hotspots.csv", index=False)
    (TAB / "t5_hotspots.md").write_text(t5.to_markdown(index=False))
    (DATA.parent / "site" / "data" / "hotspots.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":"), ensure_ascii=False))
    print(t4.to_string(index=False))
    print(t5.to_string(index=False))
    print(t6.to_string(index=False))


if __name__ == "__main__":
    fig4()
    fig6()
    districts_table()
    tables()
