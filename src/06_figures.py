"""Figures (PNG 300 dpi + PDF) and tables (CSV + Markdown).

Figures (results/figures): fig3_landcover, fig4_change, fig5_accuracy, fig6_hansen.
Tables (results/tables): t1..t5 *.csv / *.md, mcnemar.json
"""
import json

import geopandas as gpd
import matplotlib
import numpy as np
import pandas as pd
import rasterio

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import ListedColormap
from matplotlib.patches import Patch, Rectangle
from pyproj import Transformer
from scipy import ndimage

from config import BBOX_LL, CLASSES, CRS, DATA, FIG, OUT, TAB

plt.rcParams.update({"font.family": ["Times New Roman", "DejaVu Serif"], "font.size": 8, "axes.titlesize": 8,
                     "axes.labelsize": 8, "legend.fontsize": 7, "xtick.labelsize": 7,
                     "ytick.labelsize": 7, "axes.linewidth": 0.6, "savefig.dpi": 300})
COL1, COL2 = 3.5, 7.16  # narrow and wide figure, inches
BEST = "cnn"
# ESA WorldCover colours for the merged classes
PAL = ["#006400", "#ffbb22", "#f096ff", "#fa0000", "#b4b4b4", "#0064c8"]
SEA = "#e6ebef"
to_utm = Transformer.from_crs("EPSG:4326", CRS, always_xy=True)
to_ll = Transformer.from_crs(CRS, "EPSG:4326", always_xy=True)
FIG.mkdir(parents=True, exist_ok=True)

with rasterio.open(DATA / "landsat_2026.tif") as s:
    T, H, W = s.transform, s.height, s.width
EXT = [T.c / 1e3, (T.c + W * T.a) / 1e3, (T.f + H * T.e) / 1e3, T.f / 1e3]  # km
sea = ~np.load(DATA / "study.npy")  # sea and land outside the province
_districts = gpd.read_file(DATA / "istanbul_districts.geojson").to_crs(CRS)


def districts(ax, color="#ffffff", lw=0.35, alpha=0.8):
    """District boundaries in km coordinates."""
    for geom in _districts.geometry:
        for poly in getattr(geom, "geoms", [geom]):
            x, y = poly.exterior.xy
            ax.plot(np.array(x) / 1e3, np.array(y) / 1e3, color=color, lw=lw, alpha=alpha)


def save(fig, name):
    fig.savefig(FIG / f"{name}.png", bbox_inches="tight", pad_inches=0.02)
    fig.savefig(FIG / f"{name}.pdf", bbox_inches="tight", pad_inches=0.02)
    plt.close(fig)
    print("saved", name)


def rgb(year, win=None):
    with rasterio.open(DATA / f"landsat_{year}.tif") as s:
        a = s.read([3, 2, 1], window=win).transpose(1, 2, 0)
    return np.clip(np.nan_to_num(a) / 0.16, 0, 1) ** 0.8


def readmap(name):
    with rasterio.open(OUT / "maps" / f"{name}.tif") as s:
        return s.read(1)


def km_axes(ax, ticks=True):
    ax.set_xlim(EXT[0], EXT[1])
    ax.set_ylim(EXT[2], EXT[3])
    if ticks:
        ax.set_xlabel("Easting (km), UTM 35N")
        ax.set_ylabel("Northing (km)")
    else:
        ax.set_xticks([])
        ax.set_yticks([])


def scalebar(ax, km=10, color="k"):
    x0 = EXT[0] + 2
    y0 = EXT[2] + 2
    ax.add_patch(Rectangle((x0, y0), km, 0.45, fc=color, ec="white", lw=0.5))
    ax.text(x0 + km / 2, y0 + 0.9, f"{km} km", ha="center", va="bottom", fontsize=6.5, color=color,
            bbox=dict(boxstyle="round,pad=0.1", fc="white", ec="none", alpha=0.75))


def north(ax, color="k"):
    x, y = EXT[1] - 2.5, EXT[3] - 7
    ax.annotate("N", xy=(x, y + 4), xytext=(x, y), ha="center", va="center", fontsize=7,
                color=color, arrowprops=dict(arrowstyle="-|>", color=color, lw=0.8))


# ---------------------------------------------------------------- land cover
def class_rgb(m):
    out = np.ones(m.shape + (3,))
    for i, c in enumerate(PAL):
        out[m == i] = matplotlib.colors.to_rgb(c)
    out[sea] = matplotlib.colors.to_rgb(SEA)
    return out


def fig3():
    fig, axs = plt.subplots(1, 2, figsize=(COL2, 2.55))
    for ax, y, lab in zip(axs, (2013, 2026), "ab"):
        ax.imshow(class_rgb(readmap(f"{BEST}_{y}")), extent=EXT, interpolation="nearest")
        districts(ax, color="#333333", lw=0.25, alpha=0.6)
        km_axes(ax, ticks=False)
        ax.set_title(f"({lab}) {y}", loc="left")
    scalebar(axs[0], 10)
    north(axs[1])
    handles = [Patch(fc=c, ec="none", label=n) for c, n in zip(PAL, CLASSES)]
    handles.append(Patch(fc=SEA, ec="#bbbbbb", lw=0.4, label="Sea (excluded)"))
    plt.subplots_adjust(wspace=0.03, bottom=0.12)
    fig.legend(handles=handles, loc="lower center", ncol=7, frameon=False,
               bbox_to_anchor=(0.5, 0.0), handlelength=1.2, columnspacing=1.0)
    save(fig, "fig3_landcover")


# ---------------------------------------------------------------- change
CH_COL = {0: "#f2f2f2", 1: "#ffbb22", 2: "#f096ff", 3: "#fa0000", 4: "#6e6e6e", 5: "#0064c8",
          6: "#35978f", 7: "#cfe3cf"}
CH_LAB = {7: "Stable tree cover", 3: "Loss -> built-up", 4: "Loss -> bare/mine",
          1: "Loss -> shrub/grass", 2: "Loss -> cropland", 5: "Loss -> water", 6: "Tree gain"}


def fig4():
    ch = readmap(f"change_{BEST}_2013_2026")
    m13 = readmap(f"{BEST}_2013")
    m26 = readmap(f"{BEST}_2026")
    code = ch.copy()
    stable_tree = (ch == 0) & (m13 == 0) & (m26 == 0)
    code[stable_tree] = 7
    img = np.ones(ch.shape + (3,))
    for k, c in CH_COL.items():
        img[code == k] = matplotlib.colors.to_rgb(c)
    img[sea] = matplotlib.colors.to_rgb(SEA)
    img[(ch == 255) & ~sea] = (1, 1, 1)

    fig = plt.figure(figsize=(COL2, 4.25))
    ax = fig.add_axes([0.0, 0.38, 0.72, 0.6])
    ax.imshow(img, extent=EXT, interpolation="nearest")
    km_axes(ax, ticks=False)
    scalebar(ax, 5)
    north(ax)
    ax.set_title(f"(a) Tree-cover change 2013-2026 ({BEST.upper()} maps, 3x3 majority, MMU 0.45 ha)",
                 loc="left")
    handles = [Patch(fc=CH_COL[k], ec="none", label=v) for k, v in CH_LAB.items()]
    handles.append(Patch(fc="#f2f2f2", ec="#bbbbbb", lw=0.4, label="Other, unchanged"))
    handles.append(Patch(fc=SEA, ec="#bbbbbb", lw=0.4, label="Sea (excluded)"))
    fig.legend(handles=handles, loc="center left", bbox_to_anchor=(0.73, 0.68), frameon=False,
               fontsize=6.8, handlelength=1.4)
    zooms = [("Istanbul Airport", 41.262, 28.738, 95), ("Pirinççi quarries", 41.203, 28.842, 45)]
    rects = []
    for i, (name, lat, lon, half) in enumerate(zooms):
        x, y = to_utm.transform(lon, lat)
        r, c = ~T * (x, y)
        r, c = int(c), int(r)
        win = rasterio.windows.Window(c - half, r - half, 2 * half, 2 * half)
        sub_loss = (ch[r - half:r + half, c - half:c + half] >= 1) & (ch[r - half:r + half, c - half:c + half] <= 5)
        for j, yr in enumerate((2013, 2026)):
            a = fig.add_axes([0.005 + (2 * i + j) * 0.25, 0.0, 0.24, 0.31])
            a.imshow(rgb(yr, win), interpolation="bilinear")
            if yr == 2026:
                a.contour(sub_loss, levels=[0.5], colors="#ffff00", linewidths=0.4)
            a.set_xticks([])
            a.set_yticks([])
            lab = "bcde"[2 * i + j]
            a.set_title(f"({lab}) {name}, {yr}", loc="left", fontsize=7)
        x0, y0 = (c - half) * 0.03 + EXT[0], EXT[3] - (r + half) * 0.03
        ax.add_patch(Rectangle((x0, y0), 2 * half * 0.03, 2 * half * 0.03, fill=False, ec="k", lw=0.7))
        ax.text(x0 + 0.3, y0 + 2 * half * 0.03 + 0.4, "b, c" if i == 0 else "d, e", fontsize=6.5,
                bbox=dict(boxstyle="round,pad=0.1", fc="white", ec="none", alpha=0.8))
    save(fig, "fig4_change")


# ---------------------------------------------------------------- accuracy + importance
def fig5():
    acc = {m: json.loads((TAB / f"accuracy_{m}.json").read_text()) for m in ("rf", "cnn")}
    imp = json.loads((TAB / "importance_rf.json").read_text())
    fig, (a, b) = plt.subplots(1, 2, figsize=(COL2, 2.1), gridspec_kw={"width_ratios": [1.15, 1]})
    y = np.arange(len(CLASSES))
    for k, (m, c) in enumerate((("rf", "#9ecae1"), ("cnn", "#2171b5"))):
        f1 = [acc[m]["per_class"][cl]["F1"] for cl in CLASSES]
        a.barh(y + (0.2 if k == 0 else -0.2), f1, height=0.38, color=c,
               label=f"{m.upper()} (OA {acc[m]['OA']:.3f}, macro-F1 {acc[m]['macro_F1']:.3f})")
        for yy, v in zip(y + (0.2 if k == 0 else -0.2), f1):
            a.text(v + 0.005, yy, f"{v:.2f}", va="center", fontsize=6)
    a.set_yticks(y)
    a.set_yticklabels(CLASSES)
    a.invert_yaxis()
    a.set_xlim(0.5, 1.06)
    a.set_xlabel("F1 score on spatially held-out test blocks")
    a.legend(loc="upper center", frameon=False, fontsize=6.3, ncol=2, bbox_to_anchor=(0.45, -0.22),
             columnspacing=0.8, handlelength=1.0)
    a.set_title("(a) Per-class F1, RF vs CNN", loc="left")
    items = sorted(imp.items(), key=lambda kv: kv[1]["mean"])
    names = [k.replace("nir08", "NIR").replace("swir16", "SWIR1").replace("swir22", "SWIR2")
             .replace("blue", "Blue").replace("green", "Green").replace("red", "Red") for k, _ in items]
    b.barh(names, [v["mean"] for _, v in items], xerr=[v["std"] for _, v in items],
           color="#7a9a7a", error_kw=dict(lw=0.6, capsize=1.5))
    b.set_xlabel("Drop in macro-F1 when permuted")
    b.set_title("(b) RF permutation importance", loc="left")
    for ax in (a, b):
        ax.spines[["top", "right"]].set_visible(False)
    plt.subplots_adjust(wspace=0.45)
    save(fig, "fig5_accuracy")


# ---------------------------------------------------------------- Hansen yearly loss
def fig6():
    h = pd.read_csv(TAB / "hansen_yearly.csv")
    fig, ax = plt.subplots(figsize=(COL1, 1.9))
    col = ["#c51b3b" if 2014 <= y <= 2018 else "#999999" for y in h.year]
    ax.bar(h.year, h.loss_ha, color=col, width=0.75)
    ax.axvspan(2013.5, 2025.5, color="#f3e6b3", alpha=0.5, lw=0, zorder=0)
    ax.text(2019.5, h.loss_ha.max() * 0.93, "study period\n2013-2026", ha="center", fontsize=6.5)
    ax.set_xlim(2000.3, 2025.7)
    ax.set_ylabel("Tree-cover loss (ha)")
    ax.set_xticks(range(2001, 2026, 4))
    ax.spines[["top", "right"]].set_visible(False)
    ax.text(2001, h.loss_ha.max() * 0.93, "highlighted: 2014-2018", fontsize=6.3,
            color="#c51b3b", va="top")
    save(fig, "fig6_hansen")


# ---------------------------------------------------------------- tables
def md(df, name, floatfmt=None):
    df.to_csv(TAB / f"{name}.csv", index=False)
    (TAB / f"{name}.md").write_text(df.to_markdown(index=False, floatfmt=floatfmt or "g"))


def tables():
    scenes = json.loads((DATA / "scenes.json").read_text())
    base = json.loads((DATA / "base_dates.json").read_text())
    t1 = pd.DataFrame([
        ["Landsat 8/9 OLI Collection 2 Level-2 SR", "USGS (via Microsoft Planetary Computer)", "30 m",
         f"every summer 2013-2026, {sum(len(v) for v in scenes.values())} scenes searched",
         "Model input, all epochs"],
        ["ESA WorldCover v200", "ESA / Copernicus", "10 m", "2021", "Training and test labels"],
        ["Hansen Global Forest Change v1.13", "Univ. of Maryland", "1 arc-second (~30 m)", "2001-2025",
         "Comparison of tree-cover loss; sea mask"],
        ["geoBoundaries TUR ADM1", "geoBoundaries (OSM-based)", "vector", "2021", "Province boundary"],
    ], columns=["Dataset", "Provider", "Resolution", "Date", "Use"])
    md(t1, "t1_data")

    acc = {m: json.loads((TAB / f"accuracy_{m}.json").read_text()) for m in ("rf", "cnn")}
    rows = []
    for cl in CLASSES:
        r = {"Class": cl, "Test px": int(np.sum(acc["rf"]["confusion"][CLASSES.index(cl)]))}
        for m in ("rf", "cnn"):
            for k in ("PA", "UA", "F1"):
                r[f"{m.upper()} {k}"] = round(acc[m]["per_class"][cl][k], 3)
        rows.append(r)
    for k in ("OA", "kappa", "macro_F1"):
        rows.append({"Class": k, **{f"{m.upper()} F1": round(acc[m][k], 3) for m in ("rf", "cnn")}})
    md(pd.DataFrame(rows), "t2_accuracy")

    ch = {m: json.loads((TAB / f"change_{m}.json").read_text()) for m in ("rf", "cnn")}
    c = ch[BEST]
    t3 = pd.DataFrame({"Class": CLASSES,
                       **{str(y): [round(c["area_ha"][str(y)][cl]) for cl in CLASSES] for y in (2013, 2021, 2026)}})
    t3["Change 2013-2026 (ha)"] = t3["2026"] - t3["2013"]
    t3["Change (%)"] = (100 * t3["Change 2013-2026 (ha)"] / t3["2013"]).round(1)
    md(t3, "t3_area")

    rows = []
    for m in ("rf", "cnn"):
        h = ch[m]["hansen"]
        rows.append({"Model": m.upper(), "Tree loss 2013-2026 (ha)": round(ch[m]["tree_loss_ha"]),
                     "Tree gain (ha)": round(ch[m]["tree_gain_ha"]),
                     "Hansen loss 2014-2025 (ha)": round(h["hansen_loss_2014_2025_ha"]),
                     "Our loss in Hansen loss (%)": round(100 * h["share_of_our_loss_in_hansen_loss"], 1),
                     "  with 1-px tolerance (%)": round(100 * h["share_of_our_loss_in_hansen_loss_1px"], 1),
                     "Hansen loss detected (%)": round(100 * h["share_of_hansen_loss_in_our_loss"], 1),
                     "  with 1-px tolerance (%) ": round(100 * h["share_of_hansen_loss_in_our_loss_1px"], 1),
                     "Hansen loss back to tree in 2026 (%)": round(100 * h["share_of_hansen_loss_tree_again_2026"], 1)})
    md(pd.DataFrame(rows), "t4_hansen")

    hs = pd.read_csv(TAB / f"hotspots_{BEST}.csv").head(6)
    names = {0: "Istanbul Airport (Tayakadın, Arnavutköy)", 1: "Akpınar, Eyüpsultan",
             2: "Yeniköy coast, Arnavutköy", 3: "Pirinççi quarries, Eyüpsultan",
             4: "Çiftalan, Eyüpsultan", 5: "Balaban, Arnavutköy"}
    hs.insert(0, "Location (OSM reverse geocode)", [names.get(i, "") for i in range(len(hs))])
    md(hs, "t5_hotspots")
    print("tables written")


def mcnemar():
    lab = rasterio.open(DATA / "labels_30m.tif").read(1)
    blocks = np.load(DATA / "blocks.npy")
    valid = ~np.isnan(np.load(DATA / "feat_2021.npy")).any(0)
    test = (blocks == 2) & (lab != 255) & valid
    rf, cnn = readmap("rf_2021")[test], readmap("cnn_2021")[test]
    y = lab[test]
    b = int(((rf == y) & (cnn != y)).sum())
    c = int(((rf != y) & (cnn == y)).sum())
    chi2 = (abs(b - c) - 1) ** 2 / (b + c)
    res = {"rf_right_cnn_wrong": b, "rf_wrong_cnn_right": c, "chi2": chi2, "n": int(test.sum())}
    (TAB / "mcnemar.json").write_text(json.dumps(res, indent=1))
    print("McNemar", res)


if __name__ == "__main__":
    fig3()
    fig4()
    fig5()
    fig6()
    tables()
    mcnemar()
