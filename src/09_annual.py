"""Year-by-year analysis 2013-2026 with the trained RF and CNN (no retraining).

1. Features for every summer composite, class maps for every year (results/maps/{model}_{year}.tif).
2. Per pixel tree / non-tree series after a 3x3 spatial majority per year.
   Cloud gaps in a year take the previous (else next) year's class; pixels need >= 11 of 14
   observed years.
3. Loss of 2013 tree cover (rule fixed after the development sample): the pixel is tree
   cover in 2013 in the maps of both classifiers; its NBR is inside the range of undisturbed forest in
   the (up to) three summers before t (mean), below that range in t, t+1, 2026 and >= 75 % of the
   summers from t on, and falls by at least NBR_DROP. The range is given per summer by the pixels that
   are tree cover in all 14 maps; its lower limit is their RANGE_PCT-th percentile. Sieve 5 px (0.45 ha).
   "Disturbance" leaves out the conditions on the summers after t+1.
4. The two simpler rules tried before are kept for comparison: classes only, classes + NBR fall.
5. Annual tables and a comparison with Hansen GFC v1.13 loss years.

Outputs: results/tables/annual_{model}.csv, annual_hansen_{model}.json,
         results/maps/lossyear_{model}.tif, distyear_{model}.tif (0 none, else year of the
         permanent loss / of the first clearing, regrowth included), regrown_{model}.tif (1 = disturbed,
         no permanent loss, and tree cover again in 2026)
"""
import importlib
import json
import warnings

import joblib
import numpy as np
import pandas as pd
import rasterio
import torch

from common import predict_rf, prior_weights, write_map
from config import CLASSES, DATA, NODATA_CLASS, OUT, TAB, YEARS

prep = importlib.import_module("02_prepare")
chg = importlib.import_module("05_change")
HA = 0.09
K = len(CLASSES)
sea = ~np.load(DATA / "study.npy")  # everything outside the study area (sea, other provinces)
NBR_DROP = 0.10  # lower limit of low-severity change in the dNBR scale of Key and Benson (2006)
RANGE_PCT = 5  # percentile of undisturbed forest that ends its NBR range, per summer


def predict_all():
    rf = joblib.load(DATA / "rf.joblib")
    src = open("04_cnn.py").read()
    ns = {}
    exec(src.split("feats, lab, blocks = load(2021)")[0], ns)  # PatchCNN class + constants
    dev = ns["dev"]
    net = ns["PatchCNN"](10, K).to(dev)
    net.load_state_dict(torch.load(DATA / "cnn.pt", map_location=dev))
    net.eval()
    mu, sd = np.load(DATA / "cnn_norm.npy")
    w_t = torch.tensor(prior_weights(), dtype=torch.float32, device=dev)[None, :, None, None]
    half = ns["HALF"]
    for y in YEARS:
        f = prep.features(y)
        ok = ~np.isnan(f).any(0) & ~sea
        write_map(predict_rf(rf, f, ok), f"rf_{y}")
        z = np.nan_to_num((f - mu[:, None, None]) / sd[:, None, None]).astype(np.float32)
        z = torch.from_numpy(np.pad(z, ((0, 0), (half, half), (half, half)), mode="reflect"))
        cnn = np.empty(ok.shape, np.uint8)
        with torch.no_grad():
            for y0 in range(0, ok.shape[0], 200):
                y1 = min(y0 + 200, ok.shape[0])
                p = torch.softmax(net(z[None, :, y0:y1 + 2 * half].to(dev)), 1) * w_t
                cnn[y0:y1] = p.argmax(1)[0].cpu().numpy()
        write_map(np.where(ok, cnn, NODATA_CLASS), f"cnn_{y}")
        print("predicted", y, "valid", round(ok.sum() / (~sea).sum(), 4))


def read(name):
    with rasterio.open(OUT / "maps" / f"{name}.tif") as s:
        return s.read(1), s.profile


def temporal_majority(t):
    """3-year majority on a (years, H, W) boolean stack, edges padded with their own value."""
    p = np.concatenate([t[:1], t, t[-1:]], 0).astype(np.uint8)
    return (p[:-2] + p[1:-1] + p[2:]) >= 2


def relative_nbr(start, stable):
    """NBR minus the median NBR of undisturbed forest in the same summer, for the start pixels.

    The subtraction takes out differences in image date, atmosphere and drought between the years.
    Returns (flat index of the start pixels, which of them are undisturbed, array years x pixels)."""
    idx = np.flatnonzero(start)
    st = stable.ravel()[idx]
    rel = np.empty((len(YEARS), idx.size), np.float32)
    for i, y in enumerate(YEARS):
        with rasterio.open(DATA / f"landsat_{y}.tif") as s:
            nir, sw2 = (np.clip(s.read(b).ravel()[idx], 0, 1) for b in (4, 6))
        nbr = np.where(np.isnan(nir + sw2), np.nan, prep.nd(nir, sw2))
        rel[i] = nbr - np.nanmedian(nbr[st])
    return idx, st, rel


def nan_mean(a):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # all-cloud windows give NaN, i.e. not confirmed
        return np.nanmean(a, 0)


def fall(rel, i):
    return nan_mean(rel[max(0, i - 3):i]) - nan_mean(rel[i:i + 2])


def to_map(shape, idx, year):
    """Year per start pixel -> raster, patches below the minimum mapping unit dropped."""
    m = np.zeros(shape, np.int16)
    m.ravel()[idx] = year
    return np.where(chg.sieve(m > 0), m, 0)


def class_events(shape, idx, nt, rel, threshold, permanent):
    """Earlier rules: first summer t with the class non-tree in t and t+1 (and, if permanent, in 2026 and in
    at least 75 % of the summers from t on). threshold None = classes only, else the NBR fall it needs."""
    year = np.zeros(idx.size, np.int16)
    for i in range(1, len(YEARS) - 1):
        cond = (year == 0) & nt[i] & nt[i + 1]
        if permanent:
            cond &= nt[-1] & (nt[i:].mean(0) >= 0.75)
        if threshold is not None:
            cond &= fall(rel, i) >= threshold
        year[cond] = YEARS[i]
    return to_map(shape, idx, year)


def below_range(rel, st, pct):
    """(years x pixels: NBR below the range of undisturbed forest, limit per summer). Cloud gaps keep the
    state of the summer before."""
    limit = np.array([np.nanpercentile(r[st], pct) for r in rel], np.float32)
    low = np.zeros(rel.shape, bool)
    for i, r in enumerate(rel):
        low[i] = np.where(np.isnan(r), low[i - 1] if i else False, r < limit[i])
    return low, limit


def events(shape, idx, base, rel, low, limit, drop, permanent):
    """First summer t that meets the final rule, per pixel (0 = none)."""
    above = rel - limit[:, None]
    year = np.zeros(idx.size, np.int16)
    for i in range(1, len(YEARS) - 1):
        cond = base & (year == 0) & low[i] & low[i + 1] & (nan_mean(above[max(0, i - 3):i]) >= 0) & (fall(rel, i) >= drop)
        if permanent:  # still open in 2026 and in at least 75 % of the summers from t on
            cond &= low[-1] & (low[i:].mean(0) >= 0.75)
        year[cond] = YEARS[i]
    return to_map(shape, idx, year)


def annual(model):
    maps, prof = [], None
    for y in YEARS:
        m, prof = read(f"{model}_{y}")
        maps.append(chg.majority(m))
    S = np.stack(maps)
    observed = (S != NODATA_CLASS)
    n_obs = observed.sum(0)
    fill_share = {y: float((~observed[i] & ~sea).sum() / (~sea).sum()) for i, y in enumerate(YEARS)}
    for t in range(1, len(YEARS)):  # cloud gaps: previous year's class, then next year's
        S[t] = np.where(S[t] == NODATA_CLASS, S[t - 1], S[t])
    for t in range(len(YEARS) - 2, -1, -1):
        S[t] = np.where(S[t] == NODATA_CLASS, S[t + 1], S[t])
    valid = ~sea & (n_obs >= len(YEARS) - 3)
    tree_raw = S == 0
    tree = temporal_majority(tree_raw)  # smoothed series, used for the area curve only
    n = len(YEARS)
    nt = ~tree_raw

    # Loss of 2013 tree cover, see the head of this file. A loss that shows up only in 2026 cannot
    # be confirmed yet and is not counted.
    start = tree_raw[0] & valid
    stable = tree_raw.all(0) & valid
    other = chg.majority(read(f"{'rf' if model == 'cnn' else 'cnn'}_2013")[0]) == 0
    idx, st, rel = relative_nbr(start, stable)
    base = other.ravel()[idx]
    low, limit = below_range(rel, st, RANGE_PCT)
    final = lambda lo, li, drop, perm: events(start.shape, idx, base, rel, lo, li, drop, perm)
    loss_year_p = final(low, limit, NBR_DROP, True)
    persistent = loss_year_p > 0

    # Disturbance (comparable with Hansen's stand-replacing loss): the same fall, whatever happens
    # after t+1 (regrowth after harvest included)
    dist_year = final(low, limit, NBR_DROP, False)
    regrown = (dist_year > 0) & ~persistent & tree_raw[-1]

    # Established gain: non-tree in 2013, tree in each of the last three summers
    gain = chg.sieve(valid & ~tree_raw[0] & tree_raw[-3:].all(0))

    rows = []
    for i, y in enumerate(YEARS):
        r = {"year": y,
             "tree_cover_ha": float((tree_raw[i] & valid).sum() * HA),
             "tree_cover_smoothed_ha": float((tree[i] & valid).sum() * HA),
             "permanent_loss_ha": float((loss_year_p == y).sum() * HA),
             "disturbance_ha": float((dist_year == y).sum() * HA),
             "tree_cover_3yr_mean_ha": None}
        for k, c in enumerate(CLASSES):
            r[c] = float(((S[i] == k) & valid).sum() * HA)
        rows.append(r)
    df = pd.DataFrame(rows)
    df["tree_cover_3yr_mean_ha"] = df.tree_cover_ha.rolling(3, center=True, min_periods=2).mean()
    df = df.round(1)

    with rasterio.open(DATA / "hansen.tif") as s:
        hly, tc, dm = s.read()
    land = valid & (dm == 1)
    hmask = land & (tc >= 30) & (hly >= 14) & (hly <= 25)
    df["hansen_ha"] = [float(((hly == y - 2000) & land & (tc >= 30)).sum() * HA) if 2001 <= y <= 2025 else np.nan
                       for y in YEARS]
    df.to_csv(TAB / f"annual_{model}.csv", index=False)

    both = persistent & hmask
    dy = (loss_year_p[both] - (hly[both].astype(int) + 2000))
    yrs = [y for y in YEARS if 2014 <= y <= 2025]
    by_year = lambda m: np.array([(m == y).sum() * HA for y in yrs])
    ours = np.array([df.loc[df.year == y, "permanent_loss_ha"].item() for y in yrs])
    hans = np.array([df.loc[df.year == y, "hansen_ha"].item() for y in yrs])
    res = {
        "model": model,
        "valid_land_share": float(valid.sum() / (~sea).sum()),
        "gap_filled_share_by_year": fill_share,
        "permanent_loss_ha_2014_2025": float(persistent.sum() * HA),
        "tree_cover_min_ha": float(df.tree_cover_ha.min()), "tree_cover_max_ha": float(df.tree_cover_ha.max()),
        "tree_cover_cv_pct": float(100 * df.tree_cover_ha.std() / df.tree_cover_ha.mean()),
        "tree_cover_trend_ha_per_year": float(np.polyfit(df.year, df.tree_cover_ha, 1)[0]),
        "gain_ha": float(gain.sum() * HA),
        "tree_cover_2013_ha": float(df.tree_cover_ha.iloc[0]), "tree_cover_2026_ha": float(df.tree_cover_ha.iloc[-1]),
        "tree_cover_smoothed_2013_ha": float(df.tree_cover_smoothed_ha.iloc[0]),
        "tree_cover_smoothed_2026_ha": float(df.tree_cover_smoothed_ha.iloc[-1]),
        "pearson_r_annual_loss_vs_hansen_2014_2025": float(np.corrcoef(ours, hans)[0, 1]),
        "pixels_in_both": int(both.sum()),
        "loss_year_same_as_hansen": float((dy == 0).mean()),
        "loss_year_within_1": float((np.abs(dy) <= 1).mean()),
        "loss_year_within_2": float((np.abs(dy) <= 2).mean()),
        "median_year_difference_ours_minus_hansen": float(np.median(dy)),
        "share_of_our_permanent_loss_in_hansen_1px": float((persistent & chg.ndimage.binary_dilation(hmask, np.ones((3, 3)))).sum() / persistent.sum()),
    }
    dis = np.array([df.loc[df.year == y, "disturbance_ha"].item() for y in yrs])
    res["disturbance_ha_2014_2025"] = float((dist_year > 0).sum() * HA)
    res["pearson_r_disturbance_vs_hansen_2014_2025"] = float(np.corrcoef(dis, hans)[0, 1])
    res["share_of_disturbance_regrown_by_2026"] = float(regrown.sum() / (dist_year > 0).sum())
    res["tree_2013_both_ha"] = float(base.sum() * HA)
    res["loss_classed_tree_2026"] = float(tree_raw[-1][persistent].mean())
    grow = lambda m: chg.ndimage.binary_dilation(m, np.ones((3, 3)))
    res["share_of_disturbance_in_hansen_1px"] = float(((dist_year > 0) & grow(hmask)).sum() / max((dist_year > 0).sum(), 1))
    res["share_of_hansen_in_disturbance_1px"] = float((hmask & grow(dist_year > 0)).sum() / max(hmask.sum(), 1))
    # northern megaproject zone (the first study window: 28.55-29.15 E, 41.10-41.36 N)
    from pyproj import Transformer
    tr = Transformer.from_crs("EPSG:4326", prof["crs"], always_xy=True)
    (x0, y0), (x1, y1) = tr.transform(28.55, 41.10), tr.transform(29.15, 41.36)
    T_ = prof["transform"]
    c0, r1 = ~T_ * (x0, y0)
    c1, r0 = ~T_ * (x1, y1)
    zone = np.zeros(start.shape, bool)
    zone[int(r0):int(r1), int(c0):int(c1)] = True
    zl = np.array([((loss_year_p == y) & zone).sum() * HA for y in yrs])
    zh = np.array([((hly == y - 2000) & land & (tc >= 30) & zone).sum() * HA for y in yrs])
    res["north_zone"] = {"loss_ha": float(zl.sum()), "hansen_ha": float(zh.sum()),
                         "pearson_r": float(np.corrcoef(zl, zh)[0, 1])}
    # undisturbed forest: scatter of the relative NBR and how often it falls by NBR_DROP or more
    falls = np.concatenate([fall(rel[:, st], i) for i in range(1, n - 1)])
    falls = falls[np.isfinite(falls)]
    check = {"threshold": NBR_DROP, "range_pct": RANGE_PCT, "limit": {str(y): round(float(v), 3) for y, v in zip(YEARS, limit)},
             "stable_forest_ha": float(stable.sum() * HA), "stable_forest_mean": float(falls.mean()), "stable_forest_sd": float(falls.std()),
             "stable_forest_share_over_threshold": float((falls >= NBR_DROP).mean()), "runs": []}
    near = grow(hmask)
    nt_ = np.stack([a.ravel()[idx] for a in nt])

    def row(name, perm, dist=None):
        out = {"rule": name}
        for key, m in (("permanent", perm), ("disturbance", dist)):
            if m is not None:
                out[key] = {"ha": float((m > 0).sum() * HA), "r_hansen": float(np.corrcoef(by_year(m), hans)[0, 1]),
                            "share_in_hansen_1px": float(near[m > 0].mean()), "by_year": by_year(m).round(1).tolist()}
        check["runs"].append(out)

    for name, th in (("classes", None), ("classes + fall", NBR_DROP)):
        m = class_events(start.shape, idx, nt_, rel, th, True)
        row(name, m, class_events(start.shape, idx, nt_, rel, th, False))
        if model == "cnn":
            prof.update(dtype="uint16", nodata=0)
            with rasterio.open(OUT / "maps" / f"lossyear_{name.replace(' + ', '_')}.tif", "w", **prof) as d:
                d.write(m.astype(np.uint16), 1)
    row("final", loss_year_p, dist_year)
    if model == "cnn":
        for pct in (2.5, 10):
            lo, li = below_range(rel, st, pct)
            row(f"range {pct}", final(lo, li, NBR_DROP, True))
        for drop in (0.05, 0.15):
            row(f"fall {drop}", final(low, limit, drop, True))
    res["nbr_check"] = check
    (TAB / f"annual_hansen_{model}.json").write_text(json.dumps(res, indent=1))
    prof.update(dtype="uint16", nodata=0)
    for name, m in (("lossyear", loss_year_p), ("distyear", dist_year), ("regrown", regrown)):
        with rasterio.open(OUT / "maps" / f"{name}_{model}.tif", "w", **prof) as d:
            d.write(m.astype(np.uint16), 1)
    print(df[["year", "tree_cover_ha", "tree_cover_smoothed_ha", "permanent_loss_ha", "hansen_ha"]].to_string(index=False))
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    if "--skip-predict" not in __import__("sys").argv:
        predict_all()
    argv = __import__("sys").argv
    for model in [m for m in ("cnn", "rf") if m in argv] or ("cnn", "rf"):
        annual(model)
