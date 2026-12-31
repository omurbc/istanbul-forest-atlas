"""Opening scene of the site (WebGL 2 miniature of the province): pictures, relief and trees, site/data/hero/.

s13.webp, s26.webp (+ _s)   the province in summer 2013 and 2026, same frame and colours as province.webp
ground.png                  relief, land and shallow water of the wider area (R height, G land, B land blurred)
far.png                     the same, coarser, as far as the view reaches: 700 x 510 km
trees.bin                   one tree for 10 ha of the tree cover of 2013, with the year of its permanent loss
hero.json                   counts, places and the window of the air pictures
air_YYYY.webp               the area of Istanbul Airport and Lake Terkos in every summer, 30 m

The frame is that of 23_site_images.py: UTM 35N, 168.0 x 88.2 km, fractions fx to the east and fy to the south.
Usage: 24_hero_data.py <folder with dem/ and mask/> [sat ground far trees air meta]
dem/Z_X_Y.png    terrain tiles, zoom 10 for ground.png and 8 for far.png, https://s3.amazonaws.com/elevation-tiles-prod/terrarium/Z/X/Y.png
mask/dm_*.tif    Hansen GFC v1.13 datamask, 50N_020E and 50N_030E (coast and lakes outside the province)
"""
import heapq
import importlib
import json
import os
import sys
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio import features
from rasterio.transform import Affine
from rasterio.warp import Resampling, reproject, transform, transform_geom
from scipy import ndimage
from scipy.spatial import cKDTree

from config import DATA, OUT, PROVINCE, ROOT, YEARS

WEB = ROOT / "site" / "data"
HERO = WEB / "hero"
NEW = HERO / f".new{os.getpid()}"  # files move to their place together when all parts are done
R0, R1, C0, C1 = 136, 3076, 32, 5632  # frame and colours of 23_site_images.py
LO, HI, GAMMA, SAT = (.014, .022, .013), (.215, .205, .178), 1.6, 1.06
WATER = np.array([.13, .27, .34])[:, None, None]  # darkest colour of water in the pictures: no black sea in daylight
EXT = (-.85, -.75, 1.65, 1.75)  # ground.png in fractions of the frame
FAR = (-1.6, -2.4, 2.6, 3.4)  # far.png
AIR = (930, 1842, 1499, 2865)  # rows and columns (30 m) of the airport pictures: Terkos, airport, motorway at Odayeri
HA_PER_TREE = 10
H_MAX, KNEE = 600, 250  # m; true heights in the province, outside it (up to 1600 m) compressed above KNEE
rng = np.random.default_rng(305)

with rasterio.open(DATA / "landsat_2026.tif") as s:
    T, crs, shape = s.transform, s.crs, s.shape
sea = np.load(DATA / "sea.npy")


def shrink(x, k):
    h, w = x.shape[0] // k, x.shape[1] // k
    return x[:h * k, :w * k].reshape(h, k, w, k).mean((1, 3))


def frac(lon, lat):
    e, n = transform("EPSG:4326", crs, [lon], [lat])
    c, r = ~T * (e[0], n[0])
    return [round((c - C0) / (C1 - C0), 4), round((r - R0) / (R1 - R0), 4)]


def province():
    prov = json.load(open(PROVINCE))
    p = features.rasterize([(transform_geom("EPSG:4326", crs, f["geometry"]), 1) for f in prov["features"]], out_shape=shape, transform=T, dtype="uint8")
    return p.astype(bool) & ~sea


def new(name):
    NEW.mkdir(parents=True, exist_ok=True)
    return NEW / name


def majority(name):
    return importlib.import_module("05_change").majority(classes(name))


def classes(name):
    with rasterio.open(OUT / "maps" / f"{name}.tif") as s:
        return s.read(1)


def lakes():
    """Water in most summers, 90 ha or more."""
    n, _ = ndimage.label((sum((classes(f"cnn_{y}") == 5).astype("u1") for y in YEARS) >= 7) & ~sea)
    return (np.bincount(n.ravel()) >= 1000)[n] & (n > 0)


# ---- satellite pictures

def levels(years):
    """Gain and offset per band that bring every summer to the mean of 2013 and 2026. Measured on forest and
    built-up land that keep their class, so haze and drought go and the changes stay."""
    a, b = classes("cnn_2013")[::4, ::4], classes("cnn_2026")[::4, ::4]
    keep = (a == b) & ((a == 0) | (a == 3))
    q = {}
    for y in {*years, 2013, 2026}:
        with rasterio.open(DATA / f"landsat_{y}.tif") as s:
            x = s.read([3, 2, 1])[:, ::4, ::4][:, keep]
        q[y] = np.nanpercentile(x, np.arange(5, 96, 5), axis=1).T
    ref = (q[2013] + q[2026]) / 2
    return {y: np.array([np.polyfit(q[y][i], ref[i], 1) for i in range(3)], "f4") for y in years}


def summer(y, level, win):
    """Levelled true colour of a window, pixels without data, near infrared, water (class; the sea has none: near infrared)."""
    r0, r1, c0, c1 = win
    with rasterio.open(DATA / f"landsat_{y}.tif") as s:
        x = s.read([3, 2, 1, 4], window=((r0, r1), (c0, c1)))
    gap = np.isnan(x).any(0)
    x = np.nan_to_num(x)
    water = np.where(sea[r0:r1, c0:c1], (x[3] < .1) & ~gap, classes(f"cnn_{y}")[r0:r1, c0:c1] == 5)
    return x[:3] * level[:, :1, None] + level[:, 1:, None], gap, x[3], water


def dark(x, nir, water, others):
    """Cloud shadows and black specks (errors of the surface reflectance): darker than the same place in each of
    the four nearest summers, so that cleared or built-up land stays as it is. Lakes and ponds stay too: water in
    another summer as well, or almost black in the near infrared."""
    n, _ = ndimage.label(water & (np.any([o[3] for o in others], 0) | (nir < .035)))
    lake = ndimage.binary_dilation((np.bincount(n.ravel()) >= 6)[n] & (n > 0))
    least = lambda f: np.min([np.where(o[1], 9, f(o)) for o in others], 0)
    light, light0, nir0 = x.sum(0), least(lambda o: o[0].sum(0)), least(lambda o: o[2])
    ok = (~water & (light > .068)).astype("f4")
    around = ndimage.uniform_filter(light * ok, 15) / np.maximum(ndimage.uniform_filter(ok, 15), 1e-3)
    speck = (light < .068) & (light < .8 * light0) & (light < .8 * around)
    return (light < .02) | (~lake & (speck | ((light < .6 * light0) & (nir < .5 * nir0) & (nir < .12))))


def offset(d, v, at, k=8):
    """Mean difference of the pixels v around the pixels at, from a coarse grid."""
    h, w = v.shape
    pad = lambda a: np.pad(a, ((0, -h % k), (0, -w % k)), mode="edge")
    n = ndimage.gaussian_filter(shrink(pad(v.astype("f4")), k), 5) + 1e-4
    grid = np.stack(np.nonzero(at)).astype("f4") / k - .5 + .5 / k
    return np.stack([ndimage.map_coordinates(ndimage.gaussian_filter(shrink(pad(b * v), k), 5) / n, grid, order=1, mode="nearest") for b in d])


def fill(x, bad, others):
    """Specks from the pixels around them. Larger gaps from the other summers in the given order, levelled to the
    unchanged land around and soft at the edge."""
    cloud = ndimage.binary_dilation(ndimage.binary_opening(bad, np.ones((4, 4))), iterations=4)
    soft = np.clip(2 * ndimage.gaussian_filter(cloud.astype("f4"), 4), 0, 1)
    todo, out, ok = cloud.copy(), x.copy(), (~bad).astype("f4")
    speck, share = bad & ~cloud, np.maximum(ndimage.gaussian_filter(ok, 2), 1e-3)
    for b in out:
        b[speck] = (ndimage.gaussian_filter(b * ok, 2) / share)[speck]
    for z, zbad in others:
        if not todo.any():
            break
        take, edge = todo & ~zbad, ~todo & ~zbad & (soft > .01)
        d = x - z
        same = ~bad & ~zbad & ~cloud & (np.abs(d).max(0) < .025)
        for at, w in ((take, 1), (edge, soft[edge])):
            v = np.maximum(z[:, at] + offset(d, same, at), .85 * z[:, at])
            out[:, at] += (v - out[:, at]) * w
        soft[edge] = 0
        todo &= ~take
    if todo.any():
        i = ndimage.distance_transform_edt(todo, return_distances=False, return_indices=True)
        out = out[:, i[0], i[1]]
    return out


def colour(x):
    x = np.stack([x[0], x[1], np.maximum(x[2], .62 * x[1] * np.clip((x[1] - .12) / .08, 0, 1))])  # bright roofs have too little blue
    x = np.stack([np.clip((b - l) / (h - l), 0, 1) for b, l, h in zip(x, LO, HI)]) ** (1 / GAMMA)
    grey = (x * np.array([.3, .59, .11])[:, None, None]).sum(0)
    return np.clip(grey + (x - grey) * SAT, 0, 1)


def save(im, path, kb, quality=84):
    while True:
        im.save(path, quality=quality, alpha_quality=90, method=6, exact=True)
        if path.stat().st_size <= kb * 1000 or quality < 40:
            return print(path.name, im.size, f"{path.stat().st_size / 1000:.0f} KB, quality {quality}")
        quality -= 4


def sat():
    """Both years, with the lakes in their median colour of all summers: algae do not count as a change."""
    win = (R0, R1, C0, C1)
    level = levels(YEARS)
    lake = lakes()[R0:R1, C0:C1]
    calm = []
    for y in YEARS:
        with rasterio.open(DATA / f"landsat_{y}.tif") as s:
            v = s.read([3, 2, 1], window=((R0, R1), (C0, C1)))[:, lake] * level[y][:, :1] + level[y][:, 1:]
        calm.append(np.where(classes(f"cnn_{y}")[R0:R1, C0:C1][lake] == 5, v, np.nan))
    calm = np.nanmedian(calm, 0)
    for y in (2013, 2026):
        picture(y, level, win, lake, calm)


def picture(y, level, win, lake, calm):
    order = sorted((k for k in YEARS if k != y), key=lambda k: abs(k - y))[:4]
    x, gap, nir, water = summer(y, level[y], win)
    others = [summer(k, level[k], win) for k in order]
    land = province()[R0:R1, C0:C1]
    bad = (gap | dark(x, nir, water, others)) & land
    print(y, "repaired share of land", round(float(bad.sum() / land.sum()), 5))
    x = fill(x, bad, [(o[0], o[1] | (o[0].sum(0) < .05)) for o in others])
    del others
    x[:, lake] = np.where((water | bad)[lake], calm, x[:, lake])
    wet = shrink((water & (lake | ~bad)).astype("f4"), 2)
    a = shrink(land.astype("f4"), 2)
    x = np.stack([shrink(b * land, 2) / np.maximum(a, 1e-6) for b in x])
    x = colour(x)
    x += np.maximum(WATER - x, 0) * wet  # below: the colour of the coast runs on under the transparent sea, no dark rim
    near = ndimage.gaussian_filter(a, 4) + 1e-3
    x = np.where(a > 0, x, np.stack([(ndimage.gaussian_filter(b * a, 4) + 1e-3 * (b * a).sum() / a.sum()) / near for b in x]))
    im = Image.fromarray((np.concatenate([x, a[None]]).transpose(1, 2, 0) * 255).round().astype("u1"))
    save(im, new(f"s{y % 100}.webp"), 405, 74)
    save(im.resize((im.width // 2, im.height // 2), Image.LANCZOS), new(f"s{y % 100}_s.webp"), 150)


def air():
    r0, r1, c0, c1 = AIR
    level = levels(YEARS)
    stack = {y: summer(y, level[y], AIR) for y in YEARS}
    open_sea = ndimage.median_filter(sea[r0:r1, c0:c1], 7)  # no single pixels along the coast
    shore = open_sea | lakes()[r0:r1, c0:c1]
    calm = np.zeros((3, *shore.shape), "f4")  # sea and lakes do not flicker: median of the summers with water
    calm[:, shore] = np.nan_to_num(np.nanmedian([np.where(v[3][shore], v[0][:, shore], np.nan) for v in stack.values()], 0))
    calm = np.stack([ndimage.gaussian_filter(b, 2) for b in calm]) / np.maximum(ndimage.gaussian_filter(shore.astype("f4"), 2), .1)
    far = ndimage.binary_erosion(open_sea, iterations=12, border_value=1)
    bad = {}
    for y in YEARS:
        x, gap, nir, water = stack[y]
        close = sorted((k for k in YEARS if k != y), key=lambda k: abs(k - y))[:4]
        bad[y] = (gap | dark(x, nir, water, [stack[k] for k in close])) & ~open_sea
    for y in YEARS:
        print(y, "repaired share of land", round(float(bad[y].sum() / (~open_sea).sum()), 4), end="  ")
        order = [k for k in reversed(YEARS) if k < y] + [k for k in YEARS if k > y]
        _, gap, _, water = stack[y]
        four = lambda k: np.concatenate([stack[k][0], stack[k][3][None]])  # water goes along, it has its own colour
        *x, w = fill(four(y), bad[y], ((four(k), bad[k]) for k in order))
        still = far | (shore & (water | gap | bad[y]))
        x, w = colour(np.where(still, calm, x)), np.where(still, 1, np.clip(w, 0, 1))
        x += np.maximum(WATER - x, 0) * w
        im = Image.fromarray((x.transpose(1, 2, 0) * 255).round().astype("u1"))
        save(im, new(f"air_{y}.webp"), 118, 60)
        save(im.resize((im.width // 2, im.height // 2), Image.LANCZOS), new(f"air_s_{y}.webp"), 60, 70)  # for phones


# ---- relief

def region(src, ext, w, zoom, lon, lat):
    """Height and share of land of an area around the province, w pixels wide."""
    x0, y0 = T * (C0 + ext[0] * (C1 - C0), R0 + ext[1] * (R1 - R0))
    x1, y1 = T * (C0 + ext[2] * (C1 - C0), R0 + ext[3] * (R1 - R0))
    h = round((y0 - y1) / (x1 - x0) * w)
    G = Affine((x1 - x0) / w, 0, x0, 0, (y1 - y0) / h, y0)

    tiles = {tuple(map(int, p.stem.split("_")[1:])): p for p in (src / "dem").glob(f"{zoom}_*.png")}
    tx, ty = sorted({k[0] for k in tiles}), sorted({k[1] for k in tiles})
    rgb = np.concatenate([np.concatenate([np.asarray(Image.open(tiles[i, j]).convert("RGB")) for i in tx], 1) for j in ty]).astype("f4")
    dem = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    side = 2 * np.pi * 6378137 / 2 ** zoom
    D = Affine(side / 256, 0, tx[0] * side - np.pi * 6378137, 0, -side / 256, np.pi * 6378137 - ty[0] * side)
    height, land = np.zeros((h, w), "f4"), np.zeros((h, w), "f4")
    reproject(dem, height, src_transform=D, src_crs="EPSG:3857", dst_transform=G, dst_crs=crs, resampling=Resampling.average)
    reproject((dem > 0).astype("f4"), land, src_transform=D, src_crs="EPSG:3857", dst_transform=G, dst_crs=crs, resampling=Resampling.average)

    for p in sorted((src / "mask").glob("dm_*.tif")):  # Hansen datamask: 1 = land, else water
        with rasterio.open(p) as s:
            win = s.window(max(lon[0], s.bounds.left), max(lat[0], s.bounds.bottom), min(lon[1], s.bounds.right), lat[1]).round_offsets().round_lengths()
            k = max(1, int(G.a / 100))
            m = shrink((s.read(1, window=win) == 1).astype("f4"), k)
            part, seen = np.zeros((h, w), "f4"), np.zeros((h, w), "f4")
            for a, out in ((m, part), (np.ones_like(m), seen)):
                reproject(a, out, src_transform=s.window_transform(win) * Affine.scale(k), src_crs=s.crs, dst_transform=G, dst_crs=crs, resampling=Resampling.average)
        land = np.where(seen > .99, part, land)
    return height, land, G


def far(src):
    height, land, G = region(src, FAR, 1000, 8, (24, 34), (37.9, 44))
    n, _ = ndimage.label(land < .9)
    size = np.bincount(n.ravel(), land.ravel() < .5)
    land = np.where((n > 0) & (size[n] < 20), 1, land)  # lakes under 10 km2
    inland = (n > 0) & (size[n] < 3000)
    height = np.maximum(height, 0) * np.where(inland, 1, land)
    height = np.where(height > KNEE, KNEE + (H_MAX - KNEE) * (1 - np.exp((KNEE - height) / 500)), height)
    out = np.stack([height / H_MAX, land, ndimage.gaussian_filter(land, 3000 / G.a)], -1)
    Image.fromarray((np.clip(out, 0, 1) * 255).round().astype("u1")).save(new("far.png"), optimize=True)
    print("far.png", land.shape[::-1], f"{new('far.png').stat().st_size / 1000:.0f} KB, {G.a:.0f} m per pixel")


def ground(src):
    height, land, G = region(src, EXT, 2400, 10, (25.9, 31.6), (39.9, 42.5))
    h, w = land.shape

    own = ~sea & ~lakes()
    prov = province()
    inner, share = np.zeros((h, w), "f4"), np.zeros((h, w), "f4")
    near = ndimage.binary_dilation(prov, iterations=60)  # the province and the sea in front of its coast
    for a, out in ((own & near, inner), (near, share)):
        reproject(a.astype("f4"), out, src_transform=T, src_crs=crs, dst_transform=G, dst_crs=crs, resampling=Resampling.average)
    land = np.clip(inner + land * (1 - share), 0, 1)
    n, _ = ndimage.label(land < .98)
    size = np.bincount(n.ravel(), land.ravel() < .5)
    land = np.where((n > 0) & (size[n] < 40), 1, land)  # ponds and rivers outside the province, under 1 km2
    inland = (n > 0) & (size[n] < 40000)  # everything but the two seas keeps the height of its surface

    height = ndimage.gaussian_filter(np.maximum(height, 0), 1.2) * np.where(inland, 1, land)
    reproject(prov.astype("f4"), share, src_transform=T, src_crs=crs, dst_transform=G, dst_crs=crs, resampling=Resampling.average)
    share = np.clip(2 * ndimage.gaussian_filter(share, 3000 / G.a), 0, 1)
    soft = np.where(height > KNEE, KNEE + (H_MAX - KNEE) * (1 - np.exp((KNEE - height) / 500)), height)
    height = height * share + soft * (1 - share)
    coast = ndimage.gaussian_filter(land, 3000 / G.a)
    out = np.stack([height / H_MAX, land, coast], -1)
    Image.fromarray((np.clip(out, 0, 1) * 255).round().astype("u1")).save(new("ground.png"), optimize=True)
    print("ground.png", (w, h), f"{new('ground.png').stat().st_size / 1000:.0f} KB, {G.a:.0f} m per pixel, highest {height.max():.0f} m")


# ---- trees

def hilbert(x, y, bits=13):
    """Position on a Hilbert curve: neighbours on the curve are neighbours on the ground."""
    x, y, d, n = x.astype(np.int64), y.astype(np.int64), np.zeros(x.size, np.int64), 1 << bits
    for s in (1 << b for b in reversed(range(bits))):
        rx, ry = (x & s) > 0, (y & s) > 0
        d += s * s * ((3 * rx) ^ ry)
        x, y = np.where(rx & ~ry, n - 1 - x, x), np.where(rx & ~ry, n - 1 - y, y)
        x, y = np.where(ry, x, y), np.where(ry, y, x)
    return d


def scatter(mask, kind, count, ha):
    """count[i] points on the pixels of the mask with kind i, each for ha hectares: evenly spaced without rows, never
    at the shore. The first half of the list is an even set as well. Returns fractions of the frame and kinds."""
    n, step = sum(count), np.sqrt(ha / .09)
    mask = mask & ~ndimage.binary_dilation(sea | lakes(), iterations=4)
    mask[:R0], mask[R1:], mask[:, :C0], mask[:, C1:] = 0, 0, 0, 0
    r, c = np.nonzero(mask)
    k, pix = kind[r, c], np.stack([c, r], 1).astype("f8")
    order = np.argsort(hilbert(c, r))
    own = [order[k[order] == i] for i in range(len(count))]
    pts = np.concatenate([pix[o[((np.arange(m) + rng.random(m)) * o.size / m).astype(int)]] for o, m in zip(own, count)])
    cat = np.repeat(np.arange(len(count)), count)
    near = [cKDTree(pix[o]) for o in own]

    def relax(move, area, rounds):
        """Every point goes to the middle of the pixels nearest to it, then to the closest pixel of its own kind."""
        for _ in range(rounds):
            i = cKDTree(pts[move | (cat > 0)]).query(area, workers=-1)[1]
            idx = np.flatnonzero(move | (cat > 0))[i]
            m = np.bincount(idx, minlength=n)
            mid = np.stack([np.bincount(idx, area[:, j], n) for j in (0, 1)], 1) / np.maximum(m, 1)[:, None]
            for q in range(len(count)):
                t = np.flatnonzero(move & (cat == q) & (m > 0))
                if t.size:
                    pts[t] = pix[own[q][near[q].query(mid[t])[1]]]

    if (cat > 0).any():
        relax(cat > 0, pix[k > 0], 3)
    relax(cat == 0, pix[rng.random(len(pix)) < .35], 5)
    place = pix[own[0]]
    for _ in range(4):  # points of kind 0 that touch another one: best of the free places around
        d, j = cKDTree(pts).query(pts, 2)
        for t in np.flatnonzero((d[:, 1] < .47 * step) & (cat == 0)):
            free = place[near[0].query_ball_point(pts[t], 2.4 * step)]
            others = np.delete(pts, t, 0)
            pts[t] = free[cKDTree(others[np.abs(others - pts[t]).max(1) < 6 * step]).query(free)[0].argmax()]

    first = thin(pts, cat, count, ha)
    seq = np.concatenate([rng.permutation(np.flatnonzero(first)), rng.permutation(np.flatnonzero(~first))])
    print(n, "points on", round(mask.sum() * .09), "ha, distance to the next one, m: min, 1, 50, 99 %",
          np.percentile(cKDTree(pts).query(pts, 2)[0][:, 1] * 30, [0, 1, 50, 99]).round().tolist())
    return (pts[seq] + rng.uniform(.1, .9, (n, 2)) - (C0, R0)) / (C1 - C0, R1 - R0), cat[seq].astype("u1")


def pack(name, xy, *extra):
    """x and y as Uint16 (little endian) over the frame, then one byte per point for every extra column."""
    new(name).write_bytes((xy * 65535).round().astype("<u2").tobytes() + b"".join(e.astype("u1").tobytes() for e in extra))


def losses():
    annual = json.load(open(WEB / "annual.json"))["years"]
    return round(annual[0]["classes"]["Tree cover"] / HA_PER_TREE), [round(v["loss_ha"] / HA_PER_TREE) for v in annual[1:13]]


def trees():
    n, count = losses()
    loss = classes("lossyear_cnn").astype(int)
    forest = ((majority("cnn_2013") == 0) & np.load(DATA / "study.npy")) | (loss > 0)
    xy, year = scatter(forest, np.where(loss > 0, loss - 2013, 0), [n - sum(count), *count], HA_PER_TREE)
    pack("trees.bin", xy, year, rng.integers(0, 256, n))
    print("by year", np.bincount(year)[1:].tolist(), "first half", np.bincount(year[:n // 2]).tolist())


def meta():
    n, count = losses()
    size = lambda name: next(p for p in (NEW / name, HERO / name) if p.exists()).stat().st_size
    assert size("trees.bin") == 6 * n
    r0, r1, c0, c1 = AIR
    hero = {"ext": EXT, "far": FAR, "n": n, "ha_per_tree": HA_PER_TREE, "trees_by_year": count,
            "height_max": H_MAX,
            "air": [round(v, 5) for v in ((c0 - C0) / (C1 - C0), (r0 - R0) / (R1 - R0), (c1 - C0) / (C1 - C0), (r1 - R0) / (R1 - R0))],
            "places": {"airport": frac(28.742, 41.262), "bridge": frac(29.1115, 41.2025),
                       "motorway": motorway(classes("lossyear_cnn")), "terkos": frac(28.56, 41.33)},
            "km_wide": (C1 - C0) * .03}
    new("hero.json").write_text(json.dumps(hero))
    print(hero)


def thin(pts, cat, count, ha):
    """An evenly spaced half (Yuksel 2015): the most crowded point goes first, until every kind has half of its points."""
    n, reach = len(pts), 2 * np.sqrt(2 * ha / .09 / (2 * np.sqrt(3)))
    nb = cKDTree(pts).query_ball_point(pts, reach)
    w = lambda i, j: (1 - np.hypot(*(pts[i] - pts[j])) / reach) ** 8
    crowd = np.array([sum(w(i, j) for j in nb[i] if j != i) for i in range(n)])
    left = [count[0] // 2]
    for i, m in enumerate(count[1:]):
        left.append((m + (sum(v % 2 for v in count[1:i + 1]) % 2)) // 2)
    stay = np.ones(n, bool)
    now = np.bincount(cat)
    heap = [(-crowd[i], i) for i in range(n)]
    heapq.heapify(heap)
    while heap and (now > left).any():
        v, i = heapq.heappop(heap)
        if not stay[i] or -v != crowd[i] or now[cat[i]] <= left[cat[i]]:
            continue
        stay[i] = False
        now[cat[i]] -= 1
        for j in nb[i]:
            if stay[j]:
                crowd[j] -= w(i, j)
                heapq.heappush(heap, (-crowd[j], j))
    return stay


def motorway(loss):
    """Point of the Northern Marmara Motorway with the most loss within 1 km, away from the airport."""
    lines = [np.array(f["geometry"]["coordinates"])[:, :2] for f in json.load(open(DATA / "osm_motorway_o7.geojson"))["features"] if f["geometry"]["type"] == "LineString"]
    p = np.concatenate(lines)
    x, y = transform("EPSG:4326", crs, p[:, 0], p[:, 1])
    c, r = ~T * (np.array(x), np.array(y))
    share = ndimage.uniform_filter((loss > 0).astype("f4"), 67)
    a, b = ~T * [v[0] for v in transform("EPSG:4326", crs, [28.742], [41.262])]
    far = np.hypot(c - a, r - b) > 270  # 8 km
    ok = far & (c > C0) & (c < C1) & (r > R0) & (r < R1)
    i = np.flatnonzero(ok)[share[r[ok].astype(int), c[ok].astype(int)].argmax()]
    return frac(*p[i])


if __name__ == "__main__":
    src, parts = Path(sys.argv[1]), sys.argv[2:] or ["sat", "ground", "far", "trees", "air", "meta"]
    for p in parts:
        {"sat": sat, "ground": lambda: ground(src), "far": lambda: far(src), "trees": trees, "air": air, "meta": meta}[p]()
    for f in NEW.iterdir():
        f.replace(HERO / f.name)
    NEW.rmdir()
