"""Pictures for two parts of the landing page, site/data/cover/.

strip   What replaced the lost trees: one place for each class of 2026, before and after, in the same light.
        <class>_2013.webp   Landsat 8 of 30 July 2013, the only scene of that summer without a cloud over all six places
                            (Collection 1 Level-1, Google Cloud): colour of 30 m, detail of the panchromatic band, 15 m
        <class>_2026.webp   Sentinel-2 L2A, all clear scenes of June to August 2026 (Planetary Computer) joined to a grid of 5 m
        <class>_YYYY_m.webp flat cuts of the narrow places for phones
land    Land-cover classification, the same 60 x 20 km twice:
        land_2026.webp      Landsat composite of this study, natural colours
        land_classes.webp   class numbers of cnn_2026 times 40, pixel by pixel (cover.js draws the borders as smooth lines)

The places lie where permanent loss of the network (lossyear_cnn) became the class in question (cnn_2026 after the majority filter).
The script prints how much of every picture that is, so that a place can be judged.
Usage: 29_cover_pictures.py <folder for downloaded pieces> [strip land]
"""
import importlib
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="1")
import numpy as np
import planetary_computer as pc
import pystac
import pystac_client
import rasterio
from PIL import Image
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.windows import Window
from scipy import ndimage
from shapely.geometry import box, shape

from config import BBOX_LL, CLASSES, CRS, DATA, OUT, ROOT

WEB = ROOT / "site" / "data"
OUT_ = WEB / "cover"
TMP = Path(sys.argv[1]) if len(sys.argv) > 1 else None
to_utm, to_ll = (Transformer.from_crs(a, b, always_xy=True) for a, b in ((4326, CRS), (CRS, 4326)))

# class: name, latitude and longitude of the middle, metres on the ground for one pixel of the page (strip 320 px high)
PLACES = {
    1: ("shrub", 41.1522, 28.0612, 7.5),   # Silivri, cleared slopes
    0: ("trees", 41.3680, 28.1290, 10.),   # forest between Silivri and Çatalca, roads and pads of a wind farm
    3: ("built", 41.2695, 28.7350, 10.),   # Istanbul Airport
    4: ("bare", 41.1430, 29.4405, 10.),    # quarries at Şile
    2: ("crop", 41.0607, 29.3080, 7.),     # cleared slope at Çekmeköy
    5: ("water", 41.1990, 28.8485, 5.),    # lake in the quarry of Pirinççi
}
# flat cuts for phones: middle, width in km, height in pixels of 860, turned to the left or not
FLAT = {4: (41.1478, 29.4330, 3.1, 190, False), 2: (41.0605, 29.3080, 1.9, 72, False), 5: (41.1990, 28.8485, 1.0, 40, True)}
FULL, HIGH, FLAT_W = 2960, 680, 860  # the strip in file pixels: 1480 x 340 px of the page, two for one
S2, L8 = (665, 560, 492), (655, 561, 482)  # middle of the red, green and blue band, nm
SCENE = "LC08_L1TP_180031_20130730_20170503_01_T1"
URL = f"/vsicurl/https://storage.googleapis.com/gcp-public-data-landsat/LC08/01/180/031/{SCENE}/{SCENE}_%s.TIF"
FOREST = np.array([.0285, .0455, .0262])  # reflectance of dense forest that every picture gets, red green blue
LAND = (1390, 880, 667, 2000)  # row, column, height, width of the wide pair: all six classes, no open sea


def majority(name):
    with rasterio.open(OUT / "maps" / f"{name}.tif") as s:
        return importlib.import_module("05_change").majority(s.read(1))


# ------------------------------------------------------------------ colours
def spectrum(bands):
    """Linear sRGB of a surface whose spectrum runs straight between its three bands (CIE 1931 observer, daylight)."""
    l = np.arange(400, 701, 1.)
    g = lambda m, a, b: np.exp(-.5 * ((l - m) / np.where(l < m, a, b)) ** 2)
    xyz = np.stack([1.056 * g(599.8, 37.9, 31.) + .362 * g(442., 16., 26.7) - .065 * g(501.1, 20.4, 26.2),
                    .821 * g(568.8, 46.9, 40.5) + .286 * g(530.9, 16.3, 31.1), 1.217 * g(437., 11.8, 36.) + .681 * g(459., 26., 13.8)])
    xyz = xyz * l ** -5. / (np.exp(1.4388e7 / (l * 6504.)) - 1)
    r, gr, b = bands
    w = np.stack([np.interp(l, (gr, r), (0, 1)), np.interp(l, (b, gr, r), (0, 1, 0)), np.interp(l, (b, gr), (1, 0))])
    m = (xyz @ w.T) / (xyz.sum(1) / np.array([.95047, 1, 1.08883]))[:, None]
    m = np.array([[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.2040, 1.0570]]) @ m
    return m / m.sum(1, keepdims=True)


def daylight(x, bands, expo=4.6, bend=.62, sat=1.07, black=.010, mix=.45, straw=.30, local=.30):
    """Reflectance (red, green, blue) to a natural daylight picture: soft shoulder for bright ground, dry ground straw and not pink."""
    x = x.copy()
    warm = np.clip((x[0] - x[1]) / np.maximum(x[0], .02) / .25, 0, 1) * (x[1] > x[2])
    x[1] += straw * warm * (x[0] - x[1])
    y = np.tensordot(mix * spectrum(bands) + (1 - mix) * np.eye(3), x, 1) - black
    lum = np.maximum(np.tensordot([.2126, .7152, .0722], y, 1), 5e-4)
    y, v = lum + (y - lum) * sat, lum * expo
    base = np.exp(ndimage.gaussian_filter(np.log(v), 14))  # large forms follow the curve, small ones keep their contrast
    t = base / (1 + bend * base) * (v / base) ** (1 + local * np.clip(base - .25, 0, 1))
    t = np.where(t > .8, .8 + .2 * (1 - np.exp(-(t - .8) / .2)), t)
    z = np.clip(y / lum, 0, None) * t
    top = z.max(0)
    z = t + (z - t) * np.clip(np.where(top > 1, (1 - t) / np.maximum(top - t, 1e-4), 1), 0, 1)
    return np.clip(z, 0, 1) ** (1 / 2.2)


def picture(x):
    return Image.fromarray((np.clip(x, 0, 1).transpose(1, 2, 0) * 255).round().astype("u1"))


# ----------------------------------------------- summer 2026, Sentinel-2
def tries(f, n=4):
    for k in range(n):
        try:
            return f()
        except Exception:
            if k == n - 1:
                raise
            time.sleep(1 + k)


def scenes():
    f = TMP / "s2_2026.json"
    if not f.exists():
        cat = pystac_client.Client.open("https://planetarycomputer.microsoft.com/api/stac/v1")
        found = cat.search(collections=["sentinel-2-l2a"], bbox=BBOX_LL, datetime="2026-06-01/2026-08-31", query={"eo:cloud_cover": {"lt": 30}}).items()
        json.dump([i.to_dict() for i in found], open(f, "w"))
    return sorted((pystac.Item.from_dict(d) for d in json.load(open(f))), key=lambda i: i.properties["eo:cloud_cover"])


def native(item, band, x0, y1, w, h, px):
    """Window on the pixels of the scene itself, as reflectance."""
    def go():
        with rasterio.open(pc.sign(item).assets[band].href) as s:
            return s.read(1, window=Window(round((x0 - s.transform.c) / px), round((s.transform.f - y1) / px), w, h), boundless=True, fill_value=0).astype("f4")
    a = tries(go)
    offset = 1000 if float(item.properties.get("s2:processing_baseline", "0")) >= 4 else 0
    return a if band == "SCL" else np.where(a == 0, np.nan, (a - offset) / 1e4)


def clear(x0, y1, w, h):
    """Every scene that is clear over the window: (n, 3, h, w), valid pixels, dates."""
    lon, lat = to_ll.transform([x0, x0 + w * 10] * 2, [y1, y1, y1 - h * 10, y1 - h * 10])
    here, its, seen = box(min(lon), min(lat), max(lon), max(lat)), [], set()
    for i in scenes():
        day = i.datetime.strftime("%Y%m%d%H")
        if i.properties["s2:mgrs_tile"].startswith("35") and day not in seen and shape(i.geometry).contains(here):
            seen.add(day)
            its.append(i)
    with ThreadPoolExecutor(16) as p:
        bad = [np.isin(s, (0, 1, 3, 8, 9, 10)) for s in p.map(lambda i: native(i, "SCL", x0, y1, w // 2, h // 2, 20), its)]
        keep = [k for k, b in enumerate(bad) if b.mean() < .12]
        x = np.stack(list(p.map(lambda q: native(its[q[0]], q[1], x0, y1, w, h, 10), [(k, b) for k in keep for b in ("B04", "B03", "B02")])))
    x = x.reshape(len(keep), 3, h, w)
    ok = np.stack([~ndimage.binary_dilation(ndimage.binary_opening(bad[k], np.ones((2, 2))), iterations=3).repeat(2, 0).repeat(2, 1) for k in keep]) & ~np.isnan(x).any(1)
    return np.nan_to_num(x), ok, [its[k].datetime.strftime("%Y-%m-%d") for k in keep]


def shift_of(a, ref, ok):
    """Shift of a scene against the median in pixels: phase correlation, peak read to 1/20 pixel."""
    win = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1])) * ndimage.gaussian_filter(ok.astype("f4"), 2)
    flat = lambda v: (lambda c: (c - ndimage.gaussian_filter(c, 3)) * win)(np.clip(v, *np.percentile(v, (1, 97))))
    r = np.fft.rfft2(flat(a)) * np.conj(np.fft.rfft2(flat(ref)))
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])[None]
    r = r / (np.abs(r) + 1e-9 * np.abs(r).max()) * np.exp(-(fy ** 2 + fx ** 2) / (2 * .18 ** 2)) * (np.abs(r) > np.percentile(np.abs(r), 40))
    c = np.roll(np.fft.irfft2(r, a.shape), (4, 4), (0, 1))[:9, :9]
    z = ndimage.zoom(c, 20, order=3)
    i, j = np.unravel_index(z.argmax(), z.shape)
    return i * 8 / (z.shape[0] - 1) - 4, j * 8 / (z.shape[0] - 1) - 4


def join(x, ok, k, blur, rounds):
    """A k times finer picture out of many scenes that lie a little apart: iterative back-projection with a robust mean."""
    n, b, h, w = x.shape
    med = np.nanmedian(np.where(ok[:, None], x, np.nan), 0)
    med = np.where(np.isnan(med), np.median(x, 0), med)
    sh, y = [shift_of(x[i].mean(0), med.mean(0), ok[i]) for i in range(n)], np.empty_like(x)
    for i in range(n):  # light and haze of every scene brought to the median, slowly varying
        wide = np.maximum(ndimage.gaussian_filter(ok[i].astype("f4"), 25), 1e-3)
        s = lambda v: ndimage.gaussian_filter(v * ok[i], 25) / wide
        for j in range(b):
            a = ndimage.shift(med[j], sh[i], order=1, mode="nearest")
            ma, mx = s(a), s(x[i, j])
            y[i, j] = np.clip(s((a - ma) * (x[i, j] - mx)) / np.maximum(s((x[i, j] - mx) ** 2), 1e-7), .6, 1.6) * (x[i, j] - mx) + ma
    out = np.stack([ndimage.zoom(m, k, order=3, mode="nearest", grid_mode=True) for m in med])
    lens = lambda v: ndimage.gaussian_filter(v, blur * k, mode="nearest")
    see = lambda v, s: ndimage.shift(lens(v), (s[0] * k, s[1] * k), order=1, mode="nearest").reshape(h, k, w, k).mean((1, 3))
    back = lambda r, s: lens(ndimage.shift(r.repeat(k, 0).repeat(k, 1), (-s[0] * k, -s[1] * k), order=1, mode="nearest"))
    for _ in range(rounds):
        for j in range(b):
            res = np.stack([np.where(ok[i], y[i, j] - see(out[j], sh[i]), 0) for i in range(n)])
            t = 1.5 * np.median(np.abs(res[ok])) + .002
            wt = ok / (1 + (res / (2 * t)) ** 2)
            out[j] += sum(back(res[i] * wt[i], sh[i]) for i in range(n)) / np.maximum(sum(back(wt[i].astype("f4"), sh[i]) for i in range(n)), .3)
    return out


def after(x0, y1, w, h):
    x, ok, days = clear(x0, y1, w, h)
    return join(x, ok, 2, .5, 14), days


# ------------------------------------------- 30 July 2013, Landsat 8
def band(b, x0, y1, w, h):
    px = 15 if b == "B8" else 30
    def go():
        with rasterio.open(URL % b) as s:
            c, r = round((x0 - s.transform.c) / px), round((s.transform.f - y1) / px)
            return s.read(1, window=Window(c, r, w // px, h // px)).astype("f4") * 2e-5 - .1, (s.transform.c + c * px, s.transform.f - r * px)
    return tries(go)


def raw(x0, y1, w, h):
    with ThreadPoolExecutor(4) as p:
        a = list(p.map(lambda b: band(b, x0, y1, w, h), ("B4", "B3", "B2", "B8")))
    return np.stack([v[0] for v in a[:3]]), a[0][1], a[3][0], a[3][1]


def to_surface():
    """One line for each band from the scene (top of the atmosphere) to the surface reflectance of the composite of this study."""
    a, b = [], []
    for _, lat, lon, _ in PLACES.values():
        x, y = to_utm.transform(lon, lat)
        c, at, _, _ = raw(np.floor((x - 3000) / 30) * 30, np.ceil((y + 3000) / 30) * 30, 6000, 6000)
        with rasterio.open(DATA / "landsat_2013.tif") as s, WarpedVRT(s, crs=CRS, transform=from_origin(*at, 30, 30), width=c.shape[2], height=c.shape[1], resampling=Resampling.bilinear) as v:
            r = v.read([3, 2, 1])
        ok = np.isfinite(r).all(0) & (r > 0).all(0)
        a.append(c[:, ok])
        b.append(r[:, ok])
    a, b, out = np.concatenate(a, 1), np.concatenate(b, 1), []
    for p, q in zip(a, b):
        w = np.ones(p.size)
        for _ in range(20):  # clouds and changes lose their weight
            f = np.polyfit(p, q, 1, w=np.sqrt(w))
            r = np.abs(q - np.polyval(f, p))
            w = 1 / (1 + (r / (2 * np.median(r))) ** 2)
        out.append(f)
    return np.array(out)


def before(x0, y1, w, h, line):
    """Colour of the 30 m bands and detail of the 15 m panchromatic band, on the 5 m grid of the picture of 2026."""
    x, y = np.floor((x0 - 240) / 30) * 30, np.ceil((y1 + 240) / 30) * 30
    c, at, p, g = raw(x, y, (w * 10 + 570) // 30 * 30, (h * 10 + 570) // 30 * 30)
    c = c * line[:, :1, None] + line[:, 1:, None]
    fine = join(p[None, None], np.ones((1,) + p.shape, bool), 3, .42, 10)[0]
    yy, xx = np.meshgrid(g[1] - 2.5 - 5 * np.arange(fine.shape[0]), g[0] + 2.5 + 5 * np.arange(fine.shape[1]), indexing="ij")
    col = np.stack([ndimage.map_coordinates(v, ((at[1] - yy) / 30 - .5, (xx - at[0]) / 30 - .5), order=3, mode="nearest") for v in c])
    low, grey = ndimage.gaussian_filter(fine, 2.6), np.maximum(col.mean(0), .01)
    gain = np.polyfit(low[::7, ::7].ravel(), col.mean(0)[::7, ::7].ravel(), 1)[0]
    z = col + (fine - low) * gain * (np.maximum(col, .004) / grey) ** .7
    yy, xx = np.meshgrid((g[1] - y1) / 5 + np.arange(2 * h), (x0 - g[0]) / 5 + np.arange(2 * w), indexing="ij")
    return np.stack([ndimage.map_coordinates(v, (yy, xx), order=1, mode="nearest") for v in z])


# --------------------------------------------------------------- the strip
def cuts(shares):
    """Everything that is stored: class, year-free name, middle, metres for one file pixel, width, height, turned."""
    for k, (name, lat, lon, m) in PLACES.items():
        yield k, name, lat, lon, 320 * m / HIGH, round(shares[k] * FULL), HIGH, False
        if k in FLAT:
            lat, lon, km, h, turned = FLAT[k]
            yield k, name + "%s_m", lat, lon, km * 1000 / FLAT_W, FLAT_W, h, turned


def cut(a, x0, y1, lat, lon, mpp, w, h, turned, order=3):
    """Part of a 5 m picture (or of a map, order 0) on its own grid."""
    if turned:
        w, h = h, w
    x, y = to_utm.transform(lon, lat)
    c = (x + (np.arange(w) - (w - 1) / 2) * mpp - x0) / 5 - .5
    r = (y1 - y + (np.arange(h) - (h - 1) / 2) * mpp) / 5 - .5
    assert c[0] > -1 and r[0] > -1 and c[-1] < a.shape[2] and r[-1] < a.shape[1], "the cut leaves its window"
    at = np.meshgrid(r, c, indexing="ij")
    out = np.stack([ndimage.map_coordinates(v, at, order=order, mode="nearest") for v in a])
    return np.rot90(out, 1, (1, 2)) if turned else out


def strip():
    lost = json.load(open(WEB / "annual.json"))["loss_to"]
    shares = {k: lost[c] / sum(lost.values()) for k, c in enumerate(CLASSES)}
    with rasterio.open(OUT / "maps" / "lossyear_cnn.tif") as s:
        maps, T, back = [s.read(1)], s.transform, Transformer.from_crs(CRS, s.crs, always_xy=True)
    maps += [majority("cnn_2013"), majority("cnn_2026")]
    todo, line, made = list(cuts(shares)), None, {}
    for k, (name, *_) in PLACES.items():
        c = np.array([(x - s * w / 2 * m, x + s * w / 2 * m, y - s * h / 2 * m, y + s * h / 2 * m) for q, _, lat, lon, m, w, h, turned in todo if q == k
                      for x, y, s in [(*to_utm.transform(lon, lat), 1)] for w, h in [(h, w) if turned else (w, h)]])
        x0, y1 = np.floor((c[:, 0].min() - 120) / 20) * 20, np.ceil((c[:, 3].max() + 120) / 20) * 20
        w, h = (2 * int(np.ceil(v / 20)) for v in (c[:, 1].max() + 120 - x0, y1 - c[:, 2].min() + 120))
        f = TMP / f"{name}_{int(x0)}_{int(y1)}_{w}_{h}.npz"
        if not f.exists():
            line = to_surface() if line is None else line
            new, days = after(x0, y1, w, h)
            np.savez(f, new=new.astype("f4"), old=before(x0, y1, w, h, line).astype("f4"), days=days)
        z = np.load(f)
        xx, yy = np.meshgrid(x0 + 2.5 + 5 * np.arange(2 * w), y1 - 2.5 - 5 * np.arange(2 * h))
        cc, rr = ~T * back.transform(xx, yy)
        made[k] = dict(x0=x0, y1=y1, new=z["new"], old=z["old"], days=z["days"], maps=np.stack([m[np.floor(rr).astype(int), np.floor(cc).astype(int)] for m in maps]))
    # haze differs from place to place and year to year: forest that stayed forest gets one tone everywhere
    for y, gain in (("new", (1, 1, .97)), ("old", (1.01, 1, 1.07))):  # both years meet halfway (measured on ground that did not change)
        tone = {}
        for k, d in made.items():
            d[y] = d[y] * np.array(gain)[:, None, None]
            ly, m13, m26 = d["maps"]
            wood = ndimage.binary_erosion((ly == 0) & (m13 == 0) & (m26 == 0), iterations=6)
            tone[k] = np.array([np.median(v[wood]) for v in d[y]]) if wood.mean() > .03 else None
        for k, d in made.items():  # at the airport no forest is left: the quarry lake 10 km away has the same scenes
            d[y] += np.clip(FOREST - (tone[k] if tone[k] is not None else tone[5]), -.008, .008)[:, None, None]
    OUT_.mkdir(parents=True, exist_ok=True)
    total = 0
    for k, name, lat, lon, mpp, w, h, turned in todo:
        d = made[k]
        ly, m13, m26 = cut(d["maps"], d["x0"], d["y1"], lat, lon, mpp, w, h, turned, 0)
        for y, year, bands in (("old", 2013, L8), ("new", 2026, S2)):
            f = OUT_ / ((name % f"_{year}") if "%" in name else f"{name}_{year}")
            f = f.with_name(f.name + ".webp")
            picture(daylight(cut(d[y], d["x0"], d["y1"], lat, lon, mpp, w, h, turned), bands)).save(f, quality=QUALITY, method=6)
            total += f.stat().st_size
        print(f"{f.name[:-10] if '_m' not in f.name else f.name[:-12] + ' flat':12s} {w} x {h}, {w * mpp / 1000:.2f} x {h * mpp / 1000:.2f} km, {len(d['days'])} scenes; trees in 2013 {100 * (m13 == 0).mean():.0f}%, "
              f"lost {100 * (ly > 0).mean():.0f}%, lost and now {CLASSES[k].lower()} {100 * ((ly > 0) & (m26 == k)).mean():.0f}%")
    print(f"strip {total / 1024:.0f} KB")


# ----------------------------------------------- the picture and its classes
def land():
    r, c, h, w = LAND
    e = 40  # a margin, so that filters do not see the edge
    with rasterio.open(DATA / "landsat_2026.tif") as s:
        x = s.read([3, 2, 1])[:, r - e:r + h + e, c - e:c + w + e]
    with rasterio.open(OUT / "maps" / "cnn_2026.tif") as s:
        k = s.read(1)[r:r + h, c:c + w]
    hole = ~np.isfinite(x).all(0) | (np.nan_to_num(x[:2]) <= 0).any(0)
    near = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True)
    x = x[:, near[0], near[1]]  # missing pixels take the value beside them
    x[2] = np.maximum(x[2], .55 * x[1])  # the blue band fails on some bright roofs: no yellow specks
    x = x + .5 * (x - np.stack([ndimage.gaussian_filter(b, .85) for b in x]))
    picture(daylight(x, L8, expo=5.0)[:, e:-e, e:-e]).save(OUT_ / "land_2026.webp", quality=76, method=6)
    if (k > 5).any():
        k = k[tuple(ndimage.distance_transform_edt(k > 5, return_distances=False, return_indices=True))]
    Image.fromarray(k * 40).convert("RGB").save(OUT_ / "land_classes.webp", lossless=True, quality=100, method=6)
    for f in ("land_2026.webp", "land_classes.webp"):
        print(f, f"{(OUT_ / f).stat().st_size / 1024:.0f} KB")
    print("share of the classes:", {n: round(float((k == i).mean()), 3) for i, n in enumerate(CLASSES)})


QUALITY = 86
if __name__ == "__main__":
    if TMP is None:
        sys.exit(__doc__)
    TMP.mkdir(parents=True, exist_ok=True)
    for part in sys.argv[2:] or ("strip", "land"):
        {"strip": strip, "land": land}[part]()
