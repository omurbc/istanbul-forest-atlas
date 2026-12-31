"""Istanbul Airport for the opening scene of the site: ground, time plan and 3D model, site/data/hero/airport*.

airport_plan.webp (+ _s)  the finished ground, 4 m per pixel, transparent outside the airport
airport_site.png          16 m per pixel: R levelled platform, G time of the final surface (t * 20), B no trees or houses here
airport.bin               triangles, 20 bytes per corner: int16 x y z base (0.5 m), int8 normal, uint8 sky, r g b, glow, start end gone (t * 20), 0
airport.json              box, origin, parts of airport.bin, runways, aircraft stands, cranes, haul roads

t counts years: 0 is summer 2013, 5 is summer 2018, 5.3 is 29 October 2018. x points east, y up, z south, in metres from the terminal.
Outlines: OpenStreetMap contributors (ODbL). Heights without a tag in OpenStreetMap are estimates.
The years follow the summer pictures air_YYYY.webp and the dates of the news: ground-breaking 7 June 2014, first runway
paved early 2017, first landing 21 June 2018, opening 29 October 2018, third runway 14 June 2020. The ground between the
two western runway pairs is finished with the opening here; in the pictures its cargo area grows until 2021.

Usage: 26_airport_model.py <osm.json> [plan] [model]
osm.json   Overpass API, "out body geom" of nwr[aeroway], way/relation[building], way[highway], way[amenity=parking],
           way[landuse] in 41.19,28.66,41.33,28.82
"""
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer
from rasterio import features
from rasterio.transform import Affine
from scipy import ndimage, sparse
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

from config import ROOT

HERO = ROOT / "site" / "data" / "hero"
ORIGIN = (645957.86, 4569376.19)  # EPSG:32635, middle of the terminal
TURN = np.radians(1.89)  # terminal and runways are turned by this angle against the grid
BOX = (-4300, -4700, 3892, 2500)  # west, north, east, south in m
LEVEL = 95  # m above the sea: middle of cut and fill inside the fence
SOLID = 1000  # m2: smaller buildings are only painted on the ground
PLANE = 2.1  # planes are drawn larger than life by this factor, the stands leave room for them
CRANE = 66  # m, height at which the jib of the crane model turns
rng = np.random.default_rng(2018)


def frac(x, z):
    """Metres from the terminal to fractions of the province picture (frame of 24_hero_data.py)."""
    c, r = (ORIGIN[0] + x - 579975) / 30, (4609635 - ORIGIN[1] + z) / 30
    return (c - 32) / 5600, (r - 136) / 2940


def turn(p, back=False):
    """x, z to u, v along the axes of the terminal, and back."""
    a = TURN if back else -TURN
    p = np.asarray(p, float)
    return np.stack([p[..., 0] * np.cos(a) + p[..., 1] * np.sin(a), -p[..., 0] * np.sin(a) + p[..., 1] * np.cos(a)], -1)


# ---- OpenStreetMap

class Osm:
    def __init__(self, path):
        self.tr = Transformer.from_crs(4326, 32635, always_xy=True)
        self.all = []
        for e in json.load(open(path))["elements"]:
            t = e.get("tags", {})
            if e["type"] == "way" and e.get("geometry"):
                self.all.append((t, self.line(e["geometry"]), e["id"]))
            elif e["type"] == "relation":
                ring = {k: list(polygonize([LineString(self.line(m["geometry"])) for m in e["members"] if m.get("geometry") and m["role"] == k])) for k in ("outer", "inner")}
                if ring["outer"]:
                    self.all.append((t, unary_union(ring["outer"]).difference(unary_union(ring["inner"])), e["id"]))

    def line(self, g):
        e, n = self.tr.transform([p["lon"] for p in g], [p["lat"] for p in g])
        return np.c_[np.array(e) - ORIGIN[0], ORIGIN[1] - np.array(n)]

    def areas(self, test):
        out = []
        for t, g, i in self.all:
            if test(t):
                g = g if not isinstance(g, np.ndarray) else Polygon(g).buffer(0) if len(g) > 3 and np.allclose(g[0], g[-1]) else None
                if g is not None and g.area > 0:
                    out.append((t, g, i))
        return out

    def lines(self, test):
        return [(t, LineString(g), i) for t, g, i in self.all if test(t) and isinstance(g, np.ndarray) and len(g) > 1]


def raster(shapes, step, grow=0):
    w, h = round((BOX[2] - BOX[0]) / step), round((BOX[3] - BOX[1]) / step)
    shapes = [s.buffer(grow) if grow else s for s in shapes]
    shapes = [(s, 1) for s in shapes if not s.is_empty]
    if not shapes:
        return np.zeros((h, w), "f4")
    return features.rasterize(shapes, out_shape=(h, w), transform=Affine(step, 0, BOX[0], 0, step, BOX[1]), dtype="uint8").astype("f4")


def noise(h, w, cell, octaves=3):
    out, k = np.zeros((h, w), "f4"), 1.0
    for _ in range(octaves):
        n = rng.normal(size=(int(h / cell) + 3, int(w / cell) + 3)).astype("f4")
        out += k * np.asarray(Image.fromarray(n).resize((w, h), Image.BICUBIC))
        cell, k = max(cell / 2.2, 1), k * .6
    return out / out.std()


# ---- what lies where

def site(osm):
    s = {}
    way = lambda k, *v: (lambda t: t.get(k) in v)
    fence = osm.areas(way("aeroway", "aerodrome"))[0][1].difference(box(1790, 640, 9000, 9000))  # without the east-west strip, under construction in 2026
    s["fence"] = fence
    s["grass"] = [g for _, g, _ in osm.areas(way("landuse", "grass")) if g.centroid.x < 1800 and g.centroid.y < 1720]
    s["apron"] = [g for _, g, _ in osm.areas(way("aeroway", "apron")) if g.centroid.x < 1500]
    s["runway"] = [(t, g) for t, g, _ in osm.lines(way("aeroway", "runway")) if g.centroid.x < 1800]
    s["taxi"] = [g for _, g, _ in osm.lines(way("aeroway", "taxiway")) if g.centroid.x < 1800]
    s["stand"] = [g for _, g, _ in osm.lines(way("aeroway", "parking_position")) if g.centroid.x < 1700]
    s["terminal"] = [g for _, g, i in osm.areas(lambda t: True) if i == 687768729][0]
    big = [(t, g, i) for t, g, i in osm.areas(lambda t: "building" in t) if -3800 < g.centroid.x < 1500 and -4200 < g.centroid.y < 1720 and i != 687768729 and t["building"] not in ("house", "school")]
    s["building"] = big
    s["parking"] = [g for _, g, _ in osm.areas(way("amenity", "parking")) if -3800 < g.centroid.x < 1500 and g.centroid.y < 1750]
    wide = {"motorway": 17, "motorway_link": 9, "trunk": 14, "trunk_link": 9, "primary": 11, "primary_link": 8, "secondary": 9, "tertiary": 9, "unclassified": 8, "service": 6}
    s["road"] = [(t["highway"], g, wide[t["highway"]]) for t, g, _ in osm.lines(lambda t: t.get("highway") in wide and t.get("tunnel") != "yes")]
    pave = unary_union([g.buffer(42) for g in s["taxi"]] + [g.buffer(float(t["width"]) / 2 + 9) for t, g in s["runway"]] + [a.buffer(6) for a in s["apron"]])
    s["pave"] = pave.intersection(fence).difference(unary_union(s["grass"]))
    near = [g.buffer(70) for _, g, _ in big if g.area > 250 and g.centroid.y > -4300] + [g.buffer(40) for g in s["parking"]] + [s["terminal"].buffer(200)]
    near += [g.buffer(25) for k, g, w in s["road"] if k in ("primary", "service", "unclassified", "secondary", "tertiary") and -3700 < g.centroid.x < 1500 and -500 < g.centroid.y < 1680]
    court = Polygon([(-520, 250), (560, 250), (760, 1500), (420, 1660), (-560, 1690)])  # in front of the terminal, to the ring road
    s["land"] = unary_union(near + [fence, court]).buffer(90).buffer(-90)
    s["solid"] = [(t, g, i) for t, g, i in big if g.area >= SOLID or t.get("man_made") == "storage_tank"]  # these stand in the model, the others are painted
    return s


def flow(mask, seed, a, b):
    """Time that runs from a to b along the pavement, away from the seed."""
    out = np.zeros(mask.shape, "f4")
    n = np.full(mask.shape, -1)
    n[mask] = np.arange(mask.sum())
    rows, cols, cost = [], [], []
    for dy, dx, c in ((0, 1, 1), (1, 0, 1), (1, 1, 1.414), (1, -1, 1.414)):
        p = n[max(0, -dy):mask.shape[0] - dy, max(0, -dx):mask.shape[1] - max(0, dx)]
        q = n[dy:, max(0, dx):mask.shape[1] + min(0, dx)]
        ok = (p >= 0) & (q >= 0)
        rows.append(p[ok]), cols.append(q[ok]), cost.append(np.full(ok.sum(), c))
    g = sparse.coo_matrix((np.concatenate(cost), (np.concatenate(rows), np.concatenate(cols))), (mask.sum(),) * 2).tocsr()
    start = n[mask & seed]
    d = sparse.csgraph.dijkstra(g, directed=False, indices=start, min_only=True) if len(start) else np.zeros(mask.sum())
    far = np.isfinite(d)
    top = np.percentile(d[far], 99.5) or 1
    out[mask] = np.where(far, a + (b - a) * np.clip(d / top, 0, 1), b)
    return out


def years(s):
    """When each spot gets its final surface, on 16 m pixels."""
    k = 16
    h, w = round((BOX[3] - BOX[1]) / k), round((BOX[2] - BOX[0]) / k)
    x, z = np.meshgrid(BOX[0] + k * (np.arange(w) + .5), BOX[1] + k * (np.arange(h) + .5))
    uv = turn(np.stack([x, z], -1))
    u, v = uv[..., 0], uv[..., 1]
    pave = raster([s["pave"]], k, 6) > 0
    t = np.zeros((h, w), "f4")
    zones = [  # where, from where the paving moves, from, to: read from the summer pictures 2016 to 2021
        (u < -2540, v < -3950, 2.9, 3.85),
        ((u >= -2540) & (u < -1800) & (v < -780), v > -900, 4.7, 5.35),
        ((u >= -2540) & (u < -1800) & (v >= -780), u > -1850, 4.55, 5.2),
        ((u >= -1800) & (u < -1075) & (v < 60), v < -3950, 4.3, 5.2),
        ((u > 835) & (v < 45), v > -60, 6.1, 6.9),
        ((u >= -1075) & (u <= 835) & (v < -950), u < -1000, 3.6, 4.6),
        ((u >= -1075) & (u <= 835) & (v >= -950) & (v < -600), v < -930, 4.25, 4.85),
        ((abs(u - 13) < 800) & (v >= -600) & (v < 700), v < -580, 4.4, 5.05),
    ]
    left = pave.copy()
    for where, seed, a, b in zones:
        m = left & where
        t = np.where(m, flow(m, seed, a, b), t)
        left &= ~where
    t = np.where(left, flow(left, v < 100, 4.75, 5.25), t)
    main = raster([g.buffer(w_ / 2 + 10) for r, g, w_ in s["road"] if r.startswith(("motorway", "trunk"))], k) > 0
    side = raster([g.buffer(w_ / 2 + 10) for r, g, w_ in s["road"] if not r.startswith(("motorway", "trunk"))], k) > 0
    t = np.where((t == 0) & side, 4.5 + .7 * np.clip((1700 - z) / 2200, 0, 1), t)
    t = np.where((t == 0) & main, 4.7 + .6 * np.clip((3000 - x) / 7000, 0, 1), t)
    i = ndimage.distance_transform_edt(t == 0, return_distances=False, return_indices=True)
    around = t[tuple(i)]
    rest = np.clip(around + .3 + .1 * noise(h, w, 9), 4.5, 5.35)
    rest = np.where((u > 835) & (v < 45), np.maximum(around, 6) + .1, rest)
    return np.where(t > 0, t, rest), pave


# ---- picture of the finished ground

def plan(s):
    k = 2  # draw at 2 m, deliver at 4 m
    h, w = round((BOX[3] - BOX[1]) / k), round((BOX[2] - BOX[0]) / k)
    x, z = np.meshgrid((BOX[0] + k * (np.arange(w) + .5)).astype("f4"), (BOX[1] + k * (np.arange(h) + .5)).astype("f4"))
    soft, fine, grain = noise(h, w, 220), noise(h, w, 26), noise(h, w, 2, 1)
    rgb = np.empty((h, w, 3), "f4")
    rgb[:] = (190, 182, 165)  # yards: gravel and dry soil
    rgb *= (1 + .04 * soft + .03 * fine)[..., None]

    def lay(mask, colour, a=1.0, rough=0.0):
        m = (mask * a)[..., None]
        rgb[:] = rgb * (1 - m) + (np.array(colour, "f4") * (1 + rough * fine[..., None])) * m

    def smooth(m, r):
        return ndimage.gaussian_filter(m, r / k)

    def thin(shapes):
        """Lines narrower than a pixel of the final picture: soft instead of stepped."""
        return np.clip(smooth(raster(shapes, k), 2.2) * 1.5, 0, 1)

    # grass: dry in summer, mown in lanes along the runways
    uv = turn(np.stack([x, z], -1))
    u, v = uv[..., 0].astype("f4"), uv[..., 1].astype("f4")
    green = raster(s["grass"], k)
    lanes = np.sin(u * 2 * np.pi / 46) * .5 + np.sin(u * 2 * np.pi / 46 * .5 + 1) * .2
    dry = np.clip(.45 + .28 * soft + .16 * fine, 0, 1)[..., None]
    turf = (np.array((104, 116, 68), "f4") * (1 - dry) + np.array((150, 143, 98), "f4") * dry) * (1 + .035 * lanes + .025 * grain)[..., None]
    used = raster([g for _, g, _ in s["building"]] + s["parking"] + [g.buffer(w_ / 2) for r, g, w_ in s["road"]] + [s["pave"], s["terminal"]], k)
    away = ndimage.distance_transform_edt(used == 0).astype("f4") * k
    wild = np.clip((away - 26 + 9 * fine) / 34, 0, 1)[..., None] * .85  # nobody drives there: dry grass
    rgb[:] = np.where(green[..., None] > 0, turf, rgb * (1 - wild) + turf * 1.06 * wild)

    # pavement: asphalt, lighter shoulders, concrete aprons in slabs
    pave = raster([s["pave"]], k)
    inner = raster([g.buffer(13) for g in s["taxi"]], k)
    lay(pave, (137, 132, 125), 1, .02)
    lay(pave * smooth(inner, 5), (108, 106, 105), 1, .025)
    apron = raster(s["apron"], k) * raster([s["fence"]], k)
    slab = rng.normal(size=(h // 15 + 2, w // 15 + 2)).astype("f4")
    slabs = np.kron(slab, np.ones((15, 15), "f4"))[:h, :w]
    lay(apron, (199, 193, 181), 1, .012)
    rgb *= (1 + apron * (.017 * slabs + .02 * soft))[..., None]
    joint = ((np.arange(h) % 15 == 0)[:, None] | (np.arange(w) % 15 == 0)[None, :]).astype("f4")
    rgb *= (1 - .07 * apron * joint)[..., None]

    # aircraft stands: worn strips with their yellow line
    stand = raster([g.buffer(9) for g in s["stand"]], k)
    rgb *= (1 - .10 * apron * smooth(stand, 9) * np.clip(1 + .5 * fine, 0, 2))[..., None]
    lay(thin([g.buffer(1.5) for g in s["stand"]]) * pave, (206, 176, 92), .55)
    lay(thin([g.buffer(1.8) for g in s["taxi"]]) * pave, (205, 170, 78), .6)

    # runways
    for t, g in s["runway"]:
        a, b = np.array(g.coords[0]), np.array(g.coords[-1])
        if a[1] > b[1]:
            a, b = b, a
        length, half = np.hypot(*(b - a)), float(t["width"]) / 2
        d = (b - a) / length
        i0, i1 = [int(np.clip((q - BOX[1]) / k, 0, h)) for q in (a[1] - 40, b[1] + 40)]
        j0, j1 = [int(np.clip((q - BOX[0]) / k, 0, w)) for q in (min(a[0], b[0]) - 90, max(a[0], b[0]) + 90)]
        part = np.s_[i0:i1, j0:j1]
        along = (x[part] - a[0]) * d[0] + (z[part] - a[1]) * d[1]
        side = (x[part] - a[0]) * -d[1] + (z[part] - a[1]) * d[0]
        end = np.minimum(along, length - along)
        soft_ = lambda d, r: np.clip((r - np.abs(d)) / 3 + .5, 0, 1)  # 1 within r of 0, edge of 3 m
        on = np.clip(end / 3 + .5, 0, 1)
        c = rgb[part]

        def paint(m, colour, a_=1.0):
            m = np.clip(m * on, 0, 1)[..., None] * a_
            c[:] = c * (1 - m) + np.array(colour, "f4") * m

        paint(soft_(side, half + 8), (124, 120, 115))
        paint(soft_(side, half), (90, 90, 92))
        c *= (1 + .03 * fine[part] * on * (abs(side) < half))[..., None]
        rubber = np.exp(-(side / (half * .34)) ** 2) * np.clip((end - 120) / 200, 0, 1) * np.clip((1250 - end) / 700, 0, 1)
        paint(rubber * np.clip(.75 + .35 * fine[part], 0, 1), (54, 54, 57), .62)
        paint(soft_(abs(side) - (half - 2.6), 1.4), (226, 224, 216), .8)
        paint(soft_(side, 1.7) * soft_(along % 100 - 30, 30) * (end > 95), (232, 230, 222), .95)
        stripe = half / 4.2
        paint(soft_(end - 34, 24) * (abs(side) < half - 5) * soft_(abs(side) % stripe - stripe * .7, stripe * .28), (236, 234, 226), .92)
        for at, wide_, long_ in ((150, 3, 26), (300, 3, 26), (400, 5.5, 58), (600, 2.2, 26), (750, 2.2, 26)):
            paint(soft_(end - at - long_ / 2, long_ / 2) * soft_(abs(side) - half * .42, wide_), (232, 230, 222), .9)

    # roads, car parks
    for kinds, tone in ((("service", "unclassified", "tertiary", "secondary"), (139, 135, 128)), (("primary", "primary_link"), (124, 121, 117)), (("motorway", "motorway_link", "trunk", "trunk_link"), (117, 115, 113))):
        rs = [(g, w_) for r, g, w_ in s["road"] if r in kinds]
        lay(smooth(raster([g.buffer(w_ / 2 + 4) for g, w_ in rs], k), 2) * (1 - apron) * (1 - pave), (173, 166, 152), .8)
        lay(np.clip(smooth(raster([g.buffer(w_ / 2) for g, w_ in rs], k), 1.8) * 1.2, 0, 1) * (1 - apron) * (1 - .6 * pave), tone, 1, .015)
    lots = raster(s["parking"], k)
    lay(lots, (156, 153, 147), 1, .015)
    row = (((v + 4000) % 17 > 2) & ((v + 4000) % 17 < 12) & ((u + 5000) % 90 > 8)).astype("f4")
    cars = lots * row * (rng.random((h, w)) < .62)
    paintbox = np.array([(230, 230, 227), (212, 213, 213), (190, 191, 191), (120, 121, 122), (84, 85, 88), (150, 128, 120)], "f4")
    rgb[:] = np.where(cars[..., None] > 0, paintbox[rng.integers(0, 6, (h, w))], rgb)

    # buildings: their foot is dark, no hard edge between model and ground
    foot = raster([g for _, g, _ in s["building"]] + [s["terminal"]], k)
    rgb *= (1 - .34 * np.clip(smooth(foot, 9) * 1.7, 0, 1))[..., None]
    lay(raster([g for _, g, i in s["solid"]], k), (181, 176, 166), 1, .01)
    roofs = [(210, 207, 200), (190, 193, 195), (222, 218, 208), (176, 176, 172)]
    for n, tone in enumerate(roofs):
        lay(raster([g for _, g, i in s["building"] if i % 4 == n and g.area < SOLID], k), tone, 1, .01)
    rgb *= (1 + .012 * grain)[..., None]

    inside = smooth(raster([s["land"]], k, -30), 26)
    road = raster([g.buffer(w_ / 2 + 5) for r, g, w_ in s["road"] if r.startswith(("motorway", "trunk", "primary"))], k)
    rim = np.minimum.reduce([x - BOX[0], BOX[2] - x, z - BOX[1], BOX[3] - z])
    alpha = np.maximum(np.clip(inside, 0, 1), smooth(road, 2.5) * .95) * np.clip((rim - 30) / 420, 0, 1)
    out = np.concatenate([rgb, alpha[..., None] * 255], -1)
    out = out.reshape(h // 2, 2, w // 2, 2, 4)
    a = np.maximum(out[..., 3:], .01)
    out = np.concatenate([(out[..., :3] * a).sum((1, 3)) / a.sum((1, 3)), out[..., 3:].mean((1, 3))], -1)
    im = Image.fromarray(np.clip(out, 0, 255).round().astype("u1"))
    for name, i, kb in (("airport_plan.webp", im, 700), ("airport_plan_s.webp", im.resize((im.width // 2, im.height // 2), Image.LANCZOS), 240)):
        q = 88
        while True:
            i.save(NEW / name, quality=q, alpha_quality=80, method=6)
            size = (NEW / name).stat().st_size
            if size <= kb * 1000 or q < 40:
                print(name, i.size, f"{size / 1000:.0f} KB, quality {q}")
                break
            q -= 4

    # platform, time, no trees
    t, pav = years(s)
    k = 16
    land = raster([s["land"]], k) > 0
    out_ = ndimage.distance_transform_edt(~land) * k
    r = np.where(land, 1, .5 + .5 * np.cos(np.pi * np.clip(out_ / 320, 0, 1)))
    road = raster([g.buffer(w_ / 2 + 70) for q, g, w_ in s["road"] if q.startswith(("motorway", "trunk", "primary"))], k) > 0
    keep = (ndimage.distance_transform_edt(~(land | pav)) * k <= 100) | road
    site_ = np.stack([r * 255, np.clip(t * 20, 0, 255), keep * 255], -1).round().astype("u1")
    Image.fromarray(site_).save(NEW / "airport_site.png", optimize=True)
    print("airport_site.png", site_.shape[1::-1], f"{(NEW / 'airport_site.png').stat().st_size / 1000:.0f} KB, years {t.min():.2f} to {t.max():.2f}")


# ---- model

METAL, GUTTER, WHITE, STEEL = (206, 206, 200), (184, 185, 181), (236, 234, 228), (171, 177, 181)
HALL, HALL2 = (181, 182, 179), (156, 158, 157)  # the great roof is darker than the aprons in the summer pictures
GLASS, GLASS2, SKY, DARK = (72, 90, 101), (88, 105, 115), (70, 86, 98), (58, 61, 66)
BETON, BETON2, FORM, YELLOW = (184, 178, 167), (166, 160, 149), (187, 165, 124), (226, 172, 46)


def spread(v, *shape):
    return np.broadcast_to(np.asarray(v, float), shape)


class Mesh:
    """Triangles with their colour and their time; heights in m, base is the height from which a part grows."""
    def __init__(self):
        self.parts = []

    def tri(self, p, hint, colour, t=(0, 0), base=0, gone=0, glow=0, normal=None):
        p = np.asarray(p, float).reshape(-1, 3, 3)
        n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        size = np.linalg.norm(n, axis=1)
        k = len(p)
        hint = spread(hint, k, 3)
        back = (n * hint).sum(1) < 0
        q = np.where(back[:, None, None], p[:, [0, 2, 1]], p)
        n = np.where(back[:, None], -n, n) / np.maximum(size, 1e-9)[:, None]
        nn = np.repeat(n[:, None], 3, 1) if normal is None else np.asarray(normal, float).reshape(k, 3, 3)
        if normal is not None:
            nn = np.where(back[:, None, None], nn[:, [0, 2, 1]], nn)
        ok = size > 1e-4
        each = lambda v: np.repeat(spread(v, k)[:, None], 3, 1)
        self.parts.append([a[ok] for a in (q, nn, np.repeat(spread(colour, k, 3)[:, None], 3, 1), *map(each, (t[0], t[1], base, gone, glow)))])

    def quad(self, p, hint, colour, t=(0, 0), base=0, gone=0, glow=0, normal=None):
        p = np.asarray(p, float).reshape(-1, 4, 3)
        k = len(p)
        two = lambda v: np.repeat(spread(v, k), 2)
        two3 = lambda v: np.repeat(spread(v, k, 3), 2, 0)
        n = None if normal is None else np.asarray(normal, float).reshape(-1, 4, 3)[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3, 3)
        self.tri(p[:, [0, 1, 2, 0, 2, 3]].reshape(-1, 3, 3), two3(hint), two3(colour), (two(t[0]), two(t[1])), two(base), two(gone), two(glow), n)

    def box(self, c, size, colour, t=(0, 0), base=None, gone=0, glow=0, angle=0, y=0, top=None, sides="nswe", lid=True):
        """Upright box: middle of the foot, length width height; no floor."""
        a, b, h = size
        ca, sa = np.cos(angle), np.sin(angle)
        at = lambda i, j: (c[0] + i * a / 2 * ca - j * b / 2 * sa, c[1] + i * a / 2 * sa + j * b / 2 * ca)
        ring = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]
        base = y if base is None else base
        way = {"n": (0, 1, 0, -1), "e": (1, 2, 1, 0), "s": (2, 3, 0, 1), "w": (3, 0, -1, 0)}
        for k in sides:
            i, j, dx, dz = way[k]
            p, q = ring[i], ring[j]
            self.quad([(p[0], y, p[1]), (q[0], y, q[1]), (q[0], y + h, q[1]), (p[0], y + h, p[1])], (dx * ca - dz * sa, 0, dx * sa + dz * ca), colour, t, base, gone, glow)
        if lid:
            self.quad([(x, y + h, z) for x, z in ring], (0, 1, 0), colour if top is None else top, t, base, gone)

    def loft(self, rings, colour, t=(0, 0), base=0, gone=0, glow=0, axis=None, smooth=True):
        """Skin over rings of points (m, n, 3); colour, base and glow per ring and side if given as (m - 1, n, ..)."""
        r = np.asarray(rings, float)
        m, n = r.shape[:2]
        mid = r.mean(1, keepdims=True)
        out = r - mid
        next_ = np.roll(r, -1, 1) - np.roll(r, 1, 1)
        up = np.gradient(r, axis=0)
        nrm = np.cross(next_, up)
        nrm /= np.maximum(np.linalg.norm(nrm, axis=2, keepdims=True), 1e-9)
        nrm = np.where(((nrm * out).sum(2) < 0)[..., None], -nrm, nrm)
        i, j = np.meshgrid(np.arange(m - 1), np.arange(n), indexing="ij")
        i, j = i.ravel(), j.ravel()
        k = (j + 1) % n
        p = np.stack([r[i, j], r[i, k], r[i + 1, k], r[i + 1, j]], 1)
        nn = np.stack([nrm[i, j], nrm[i, k], nrm[i + 1, k], nrm[i + 1, j]], 1)
        pick = lambda v, d: np.asarray(v, float).reshape((m - 1) * n, *np.shape(v)[2:]) if np.ndim(v) == d + 2 else v
        self.quad(p, nn.mean(1), pick(colour, 1), (pick(t[0], 0), pick(t[1], 0)), pick(base, 0), pick(gone, 0), pick(glow, 0), nn if smooth else None)

    def done(self):
        return [np.concatenate([p[i] for p in self.parts]).reshape(-1, *self.parts[0][i].shape[2:]) for i in range(8)]


def vary(n, colour, by):
    return np.clip(np.array(colour, float) + rng.normal(size=(n, 1)) * by, 0, 255)


def walls(m, line, levels, t, step=29):
    """Facade along a line (seen with the building on its right side): stone foot, glass, fins."""
    p = np.asarray(line, float)
    for a, b in zip(p[:-1], p[1:]):
        d = b - a
        length = np.hypot(*d)
        k = max(1, round(length / step))
        out = np.array([d[1], -d[0]]) / length
        s = np.linspace(0, 1, k + 1)
        q = a + d * s[:, None]
        for (y0, y1, colour, light), when in zip(levels, t):
            f = lambda c, y: np.c_[c[:, 0], np.full(len(c), y), c[:, 1]]
            c = vary(k, colour, 5)
            tt = when(q[:-1])
            m.quad(np.stack([f(q[:-1], y0), f(q[1:], y0), f(q[1:], y1), f(q[:-1], y1)], 1), (out[0], 0, out[1]), c, (tt, tt + .25), y0, 0, light * rng.uniform(.35, 1, k))
        y0, y1 = levels[-1][0], levels[-1][1]
        e, r = d / length * 1.6, q[1:-1] + out * .8
        if len(r):
            f = lambda c, y: np.c_[c[:, 0], np.full(len(c), y), c[:, 1]]
            tt = t[-1](r)
            m.quad(np.stack([f(r - e, y0), f(r + e, y0), f(r + e, y1), f(r - e, y1)], 1), (out[0], 0, out[1]), WHITE, (tt - .2, tt), y0)


ARC = np.array([-.5, -.34, -.13, .13, .34, .5])


def vaults(m, bays, v0, v1, valley, rise, pieces, light, when, fronts=(True, True)):
    """Barrel vaults side by side along v, with leaf-shaped skylights on the crown."""
    lift = lambda f: valley + rise * (1 - 4 * f ** 2)
    for a, b in zip(bays[:-1], bays[1:]):
        w, mid = b - a, (a + b) / 2
        n = np.stack([8 * ARC * rise / w, np.ones(6), np.zeros(6)], 1)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        cut = np.linspace(v0, v1, pieces + 1)
        for p, q in zip(cut[:-1], cut[1:]):
            t0 = when(mid, (p + q) / 2)
            u, y = mid + ARC * w, lift(ARC)
            pts = np.stack([np.stack([u[:-1], y[:-1], np.full(5, p)], 1), np.stack([u[1:], y[1:], np.full(5, p)], 1), np.stack([u[1:], y[1:], np.full(5, q)], 1), np.stack([u[:-1], y[:-1], np.full(5, q)], 1)], 1)
            nn = np.stack([n[:-1], n[1:], n[1:], n[:-1]], 1)
            c = np.array([HALL2, HALL, HALL, HALL, HALL2], float) + rng.normal() * 4
            m.quad(pts, (0, 1, 0), c, (t0, t0 + .22), valley - 13, 0, 0, nn)
        k = max(1, round((v1 - v0) / light))
        for j in range(k):
            c = v0 + (j + .5) * (v1 - v0) / k
            l, half = light * .40, w * .115
            top = lift(np.array(0.)) + 1.6
            ring = np.array([(0, -l), (half, -l * .45), (half, l * .45), (0, l), (-half, l * .45), (-half, -l * .45)])
            pts = np.array([(mid + x, top - (.7 + rise * 4 * (x / w) ** 2 if x else 0), c + z) for x, z in ring])
            t0 = when(mid, c) + .3
            m.tri(pts[[0, 1, 5, 1, 2, 5, 2, 4, 5, 2, 3, 4]], (0, 1, 0), vary(1, SKY, 7), (t0, t0 + .05), top - 1.5, 0, 110)
        for on, v, side in ((fronts[0], v0, -1), (fronts[1], v1, 1)):
            u, y = mid + ARC * w, lift(ARC)
            t0 = when(mid, v) + .2
            if on == "open":  # roof edge only
                pts = np.stack([np.stack([u[:-1], y[:-1] - 2.2, np.full(5, v)], 1), np.stack([u[1:], y[1:] - 2.2, np.full(5, v)], 1), np.stack([u[1:], y[1:], np.full(5, v)], 1), np.stack([u[:-1], y[:-1], np.full(5, v)], 1)], 1)
                m.quad(pts, (0, 0, side), WHITE, (t0, t0 + .1), valley - 3)
            elif on:
                z = v + side * .3
                pts = np.stack([np.stack([u[:-1], np.full(5, valley - .5), np.full(5, z)], 1), np.stack([u[1:], np.full(5, valley - .5), np.full(5, z)], 1), np.stack([u[1:], y[1:] - .4, np.full(5, z)], 1), np.stack([u[:-1], y[:-1] - .4, np.full(5, z)], 1)], 1)
                m.quad(pts, (0, 0, side), GLASS2, (t0, t0 + .1), valley - .5, 0, 130)


def hall(m):
    """Main building: slabs, columns, steel arches, then vaulted roof and glass."""
    u0, u1, w0, w1, n0, wing, south, front = -272, 306, -381, 405, -8, 165, 375, 435
    bays = np.linspace(u0, u1, 13)
    # concrete: slabs in bays from west to east, light and dark by age
    for y, y0, a, b, nu, nv in ((9, 0, 2.3, 2.75, 6, 4), (19, 9, 2.65, 3.1, 6, 4), (29, 19, 2.95, 3.45, 10, 6)):
        for x0, x1, z0, z1, n1, n2 in ((u0, u1, n0, south, nu, nv), (w0, u0, n0, wing, 2, 2), (u1, w1, n0, wing, 2, 2)):
            gu, gv = np.linspace(x0, x1, n1 + 1), np.linspace(z0, z1, n2 + 1)
            i, j = [k.ravel() for k in np.meshgrid(np.arange(n1), np.arange(n2), indexing="ij")]
            pts = np.stack([np.stack([gu[i + p], np.full(len(i), y), gv[j + q]], 1) for p, q in ((0, 0), (1, 0), (1, 1), (0, 1))], 1)
            t0 = a + (b - a) * np.clip((gu[i] - w0) / (w1 - w0) * .7 + .3 * (j % 3) / 2, 0, 1)
            c = vary(len(i), BETON, 7)
            fresh = rng.random(len(i)) < .16
            c[fresh] = vary(fresh.sum(), FORM, 8)
            m.quad(pts, (0, 1, 0), c, (t0, t0 + .12), y0, 4.75)
        ring = np.array([(w0, n0), (w1, n0), (w1, wing), (u1, wing), (u1, south), (u0, south), (u0, wing), (w0, wing), (w0, n0)], float)
        for p, q in zip(ring[:-1], ring[1:]):
            d = (q - p) / np.hypot(*(q - p))
            m.quad([(p[0], y - 1.6, p[1]), (q[0], y - 1.6, q[1]), (q[0], y, q[1]), (p[0], y, p[1])], (d[1], 0, -d[0]), BETON2, (a + .2, b), y0, 4.75)
    # columns and arches
    rows = np.linspace(n0 + 10, south - 10, 5)
    cu, cv = [k.ravel() for k in np.meshgrid(bays[::2], rows, indexing="ij")]
    t0 = 3.0 + .4 * (cv - n0) / (south - n0)
    for dx, dz in ((2.4, 0), (0, 2.4)):
        pts = np.stack([np.stack([cu + a * dx, np.full(len(cu), y), cv + a * dz], 1) for a, y in ((-1, 0), (1, 0), (1, 38), (-1, 38))], 1)
        m.quad(pts, (dz, 0, dx), vary(len(cu), BETON, 5), (t0, t0 + .18), 0, 4.75)
    f = np.array([-.5, -.2, .2, .5])
    for a, b in zip(bays[:-1], bays[1:]):
        for v in np.linspace(n0 + 8, front - 6, 5):
            u, y = (a + b) / 2 + f * (b - a), 37.4 + 5 * (1 - 4 * f ** 2)
            pts = np.stack([np.stack([u[:-1], y[:-1], np.full(3, v - 2)], 1), np.stack([u[1:], y[1:], np.full(3, v - 2)], 1), np.stack([u[1:], y[1:], np.full(3, v + 2)], 1), np.stack([u[:-1], y[:-1], np.full(3, v + 2)], 1)], 1)
            t0 = 3.25 + .5 * (v - n0) / (front - n0) + .1 * abs(a - 17) / 290
            m.quad(pts, (0, 1, 0), STEEL, (t0, t0 + .1), 30, 4.75)
    # roof and facade
    when = lambda u, v: 3.6 + .62 * (v - n0) / (front - n0) + .2 * abs(u - 17) / 290
    vaults(m, bays, n0, front, 38, 5.2, 4, 37, when, (True, "open"))
    vaults(m, np.linspace(w0, u0, 3), n0, wing, 37.6, 5.2, 2, 37, when)
    vaults(m, np.linspace(u1, w1, 3), n0, wing, 37.6, 5.2, 2, 37, when)
    t = [lambda p: 3.7 + .5 * (p[:, 1] - n0) / (front - n0), lambda p: 3.95 + .6 * (p[:, 1] - n0) / (front - n0)]
    levels = [(0, 7, (188, 183, 172), 40), (7, 38, GLASS, 210)]
    for line in ([(405, -8), (68, -8)][::-1], [(-41, -8), (-381, -8)][::-1]):
        walls(m, line, levels, t)
    walls(m, [(405, -8), (405, 165), (306, 165), (306, 375), (-272, 375), (-272, 165), (-381, 165), (-381, -8)], levels, t)
    x = np.linspace(u0, u1, 13)
    for dx, dz in ((1.6, 0), (0, 1.6)):
        m.quad(np.stack([np.stack([x + a * dx, np.full(13, y), np.full(13, front - 3.) + a * dz], 1) for a, y in ((-1, 0), (1, 0), (1, 38), (-1, 38))], 1), (dz, 0, dx), WHITE, (3.5, 3.8), 0)


def pier(m, left, right, start, reach, caps):
    """Long building between two edges (n, 2): roof with a rib at every station, glass on both sides."""
    left, right = np.asarray(left, float), np.asarray(right, float)
    n = len(left)
    edge, crown = 17, 6.2
    g = np.array([0, .2, .42, .58, .8, 1])
    y = edge + crown * (1 - (2 * g - 1) ** 2)
    pts = left[:, None] * (1 - g[:, None]) + right[:, None] * g[:, None]
    ring = np.dstack([pts[..., 0], np.broadcast_to(y, (n, 6)), pts[..., 1]])
    wide = np.hypot(*(right - left).T)
    across = (right - left) / wide[:, None]
    slope = 4 * crown * (2 * g - 1)[None] / wide[:, None]
    nrm = np.dstack([across[:, :1] * slope, np.ones((n, 6)), across[:, 1:] * slope])
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    mid = (left + right) / 2
    d = np.clip(np.hypot(*((mid[:-1] + mid[1:]) / 2 - start).T) / reach, 0, 1)
    i, j = [k.ravel() for k in np.meshgrid(np.arange(n - 1), np.arange(5), indexing="ij")]
    c = np.where(((j == 0) | (j == 4))[:, None], GUTTER, METAL) + ((i % 2) * 7 - 3.5)[:, None] + rng.normal(size=(n - 1, 1))[i] * 2
    t0 = 3.55 + .75 * d[i]
    quad = lambda r: np.stack([r[i, j], r[i, j + 1], r[i + 1, j + 1], r[i + 1, j]], 1)
    m.quad(quad(ring), (0, 1, 0), c, (t0, t0 + .18), 9, 0, 0, quad(nrm))
    for k in range(n - 1):  # skylight
        a, b = (pts[k, 2] + pts[k, 3]) / 2, (pts[k + 1, 2] + pts[k + 1, 3]) / 2
        e = (b - a) / np.hypot(*(b - a))
        s, l, h = np.array([-e[1], e[0]]), np.hypot(*(b - a)), min(wide[k], 60) * .085
        c0 = (a + b) / 2
        r = [c0 + e * p * l + s * q * h for p, q in ((-.38, 0), (-.2, 1), (.2, 1), (.38, 0), (.2, -1), (-.2, -1))]
        top = edge + crown + 1.4
        p3 = np.array([(x, top - (.35 if q else 0), z) for (x, z), q in zip(r, (0, 1, 1, 0, 1, 1))])
        t1 = 3.9 + .75 * d[k]
        m.tri(p3[[0, 1, 5, 1, 2, 5, 2, 4, 5, 2, 3, 4]], (0, 1, 0), vary(1, SKY, 7), (t1, t1 + .05), top - 1.5, 0, 110)
        # structure: deck, columns and arch
        t2 = 2.45 + .75 * d[k]
        q = [left[k], right[k], right[k + 1], left[k + 1]]
        m.quad([(x, 9, z) for x, z in q], (0, 1, 0), vary(1, FORM if rng.random() < .15 else BETON, 7), (t2, t2 + .12), 0, 4.7)
        if k % 2 == 0:
            f = np.array([0, .3, .7, 1])
            u = left[k] * (1 - f[:, None]) + right[k] * f[:, None]
            yy = edge - .5 + crown * (1 - (2 * f - 1) ** 2)
            w = e * 1.8
            t3 = 2.95 + .7 * d[k]
            m.quad([[(u[a_][0] - w[0], yy[a_], u[a_][1] - w[1]), (u[a_ + 1][0] - w[0], yy[a_ + 1], u[a_ + 1][1] - w[1]), (u[a_ + 1][0] + w[0], yy[a_ + 1], u[a_ + 1][1] + w[1]), (u[a_][0] + w[0], yy[a_], u[a_][1] + w[1])] for a_ in range(3)], (0, 1, 0), STEEL, (t3 + .15, t3 + .25), 10, 4.7)
            for x, z in (left[k], right[k]):
                m.quad([(x - w[0], 0, z - w[1]), (x + w[0], 0, z + w[1]), (x + w[0], 17, z + w[1]), (x - w[0], 17, z - w[1])], (x - c0[0], 0, z - c0[1]), BETON2, (t3, t3 + .15), 0, 4.7)
    # sides: glass above a dark foot, white roof edge
    for line, sign in ((left, -1), (right, 1)):
        a, b = line[:-1], line[1:]
        out = (sign * across[:-1])
        f = lambda c_, h, o=0: np.c_[c_[:, 0] + out[:, 0] * o, np.full(len(c_), h), c_[:, 1] + out[:, 1] * o]
        t4 = 3.85 + .7 * d
        hint = np.c_[out[:, 0], np.zeros(n - 1), out[:, 1]]
        m.quad(np.stack([f(a, 0), f(b, 0), f(b, 15.4, 1.5), f(a, 15.4, 1.5)], 1), hint, np.where((np.arange(n - 1) % 2)[:, None], GLASS, GLASS2) + rng.normal(size=(n - 1, 1)) * 3, (t4, t4 + .2), 0, 0, 200 * rng.uniform(.4, 1, n - 1))
        m.quad(np.stack([f(a, 15.2, 2.4), f(b, 15.2, 2.4), f(b, 17.2, 1.2), f(a, 17.2, 1.2)], 1), hint, WHITE, (t4 - .1, t4), 15.2)
    for k, on in ((0, caps[0]), (n - 1, caps[1])):
        if on is None:
            continue
        nose, r = np.asarray(on, float), ring[k]
        w3 = [(left[k], nose), (nose, right[k])]
        for (p, q), idx in zip(w3, ((0, 1, 2), (3, 4, 5))):
            o = (p + q) / 2 - mid[1 if k == 0 else -2]
            m.quad([(p[0], 0, p[1]), (q[0], 0, q[1]), (q[0], 17, q[1]), (p[0], 17, p[1])], (o[0], 0, o[1]), GLASS2, (4.55, 4.75), 0, 0, 170)
            top = np.array([r[idx[0]], r[idx[1]], r[idx[2]], (nose[0], 18.4, nose[1])])
            m.tri(top[[0, 1, 3, 1, 2, 3]], (0, 1, 0), METAL, (4.3, 4.5), 9)
        m.tri([ring[k][2], ring[k][3], (nose[0], 18.4, nose[1])], (0, 1, 0), METAL, (4.3, 4.5), 9)


def piers(m, step=37):
    at = lambda line, v: np.interp(v, [p[1] for p in line], [p[0] for p in line])
    v = np.arange(-440, 520, step)
    col = lambda line: np.c_[at(line, v), v]
    lo = [(-579, -464), (-418, 29), (-412, 67), (-417, 125), (-549, 532)]
    li = [(-469, -481), (-468, -278), (-381, -8), (-381, 165), (-440, 354), (-441, 547)]
    ro = [(604, -471), (444, 21), (437, 73), (446, 127), (575, 526)]
    ri = [(494, -488), (492, -277), (405, -8), (405, 165), (465, 343), (467, 543)]
    pier(m, np.r_[[lo[0]], col(lo), [lo[-1]]], np.r_[[li[0]], col(li), [li[-1]]], (-400, 60), 560, ((-528, -484), (-495, 553)))
    pier(m, np.r_[[ri[0]], col(ri), [ri[-1]]], np.r_[[ro[0]], col(ro), [ro[-1]]], (424, 60), 560, ((548, -492), (521, 549)))
    v = np.r_[-567, -540, np.linspace(-508, -112, 12), -78, -43, -8]
    cl, cr = [(-31, -567), (-12, -508), (-11, -116), (-41, -8)], [(54, -567), (36, -508), (35, -120), (68, -8)]
    pier(m, col(cl), col(cr), (13, 0), 570, ((11, -581), None))


def bridges(m, s):
    """Passenger bridges: what the outline of OpenStreetMap has beyond the piers."""
    whole = affinity.rotate(s["terminal"], np.degrees(TURN), origin=(0, 0))
    body = whole.buffer(-11, join_style=2).buffer(11.5, join_style=2)
    rest = whole.difference(body)
    out = []
    for g in getattr(rest, "geoms", [rest]):
        if g.area < 60:
            continue
        r = np.array(g.minimum_rotated_rectangle.exterior.coords)[:4]
        a, b = r[1] - r[0], r[2] - r[1]
        if np.hypot(*b) > np.hypot(*a):
            a, b = b, a
        l, w = np.hypot(*a), np.hypot(*b)
        if l < 12 or l > 75 or w > 16:
            continue
        c, ang, t0 = r.mean(0), np.arctan2(a[1], a[0]), 4.55 + .3 * rng.random()
        m.box(c, (l, 4.6, 4), (214, 214, 209), (t0, t0 + .1), 4.4, 0, 120, ang, 4.4, (232, 231, 226), "ns")
        out.append((c, ang))
    return out


def towers(m, s):
    """Control tower in the shape of a tulip, 90 m high, between the runways; apron tower east of the terminal."""
    by = {i: turn(np.array(g.centroid.coords[0])) for _, g, i in s["building"]}

    def flower(c, seg, heights, radii, squash, t, petals):
        a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
        ring = np.stack([np.stack([c[0] + WIDE * r * np.cos(a), np.full(seg, h), c[1] + WIDE * r * q * np.sin(a)], 1) for h, r, q in zip(heights, radii, squash)])
        k = len(heights) - 1
        colour, glow = np.empty((k, seg, 3)), np.zeros((k, seg))
        colour[:] = WHITE
        if petals:
            colour[1:, 1::4], glow[1:, 1::4] = GLASS, 60
        cab = [i for i in range(k) if heights[i] >= heights[-1] * .8 and heights[i + 1] <= heights[-1] * .93]
        colour[cab], glow[cab] = (48, 62, 74), 255
        low = np.repeat(np.array(heights[:-1], float)[:, None], seg, 1)
        t0 = t[0] + (t[1] - t[0]) * low / heights[-1]
        m.loft(ring, colour, (t0, t0 + .12), low, 0, glow)
        m.tri(ring[-1][np.array([(0, i, i + 1) for i in range(1, seg - 1)]).ravel()], (0, 1, 0), WHITE, (t[1], t[1] + .1), heights[-1])

    WIDE = 1.35  # a little wider than life, else it is a needle once the heights are raised
    at = by[572703385]
    flower(at, 12, (0, 14, 34, 52, 63, 72, 76, 83, 88, 90), (10.5, 8.6, 7.4, 8.4, 11, 13.8, 14.6, 14.4, 11.5, 8), (.8,) * 10, (3.35, 4.25), True)
    m.box(at + (0, 26), (84, 32, 9), (212, 208, 199), (3.5, 3.8), top=(190, 188, 182))
    at = by[596215848]
    flower(at, 8, (0, 26, 40, 47, 53, 56), (8.5, 5.8, 7.4, 10.4, 10.6, 8), (1,) * 6, (3.9, 4.5), False)
    m.box(at + (0, -26), (34, 22, 8), (212, 208, 199), (4.0, 4.3), top=(190, 188, 182))


def car_park(m):
    for c, size in (((-162, 540), (206, 172)), ((204, 540), (222, 172))):
        for k in range(6):
            t0 = 3.75 + .13 * k
            m.box(c, (size[0] - 5, size[1] - 5, 2.2), (54, 56, 60), (t0, t0 + .1), y=3.4 * k, lid=False, glow=170)
            m.box(c, (*size, 1.3), (204, 199, 189), (t0 + .05, t0 + .12), y=3.4 * k + 2.2, top=(156, 153, 147), gone=0 if k == 5 else 4.9)
        for i in range(6):  # rows of cars on the upper deck
            z = c[1] - size[1] / 2 + 16 + i * 28
            for j in range(3):
                x = c[0] + (j - 1) * size[0] * .31
                m.quad([(x - 28, 21.4, z - 3), (x + 28, 21.4, z - 3), (x + 28, 21.4, z + 3), (x - 28, 21.4, z + 3)], (0, 1, 0), vary(1, (112, 113, 116), 22), (5.0, 5.05), 21)
    m.quad([(-56, .8, 456), (90, .8, 456), (90, .8, 624), (-56, .8, 624)], (0, 1, 0), (118, 128, 84), (4.9, 5.0), 0)
    for v in (478, 512, 546, 580, 612):
        m.box((18, v), (26, 15, 4.5), WHITE, (4.8, 4.9), top=SKY)


def drive(m):
    """Raised road in front of the entrance with its two ramps."""
    p = np.array([(-262, 820, 0), (-286, 690, 6), (-312, 590, 9), (-318, 500, 9), (-296, 430, 9), (-240, 403, 9), (17, 403, 9), (274, 403, 9), (330, 430, 9), (352, 500, 9), (346, 590, 9), (320, 690, 6), (296, 820, 0)], float)
    d = np.gradient(p[:, :2], axis=0)
    d /= np.hypot(*d.T)[:, None]
    s = np.c_[-d[:, 1], d[:, 0]] * np.array([9, 9, 11, 12, 14, 25, 25, 25, 14, 12, 11, 9, 9])[:, None]
    l, r = np.c_[p[:, 0] - s[:, 0], p[:, 2] + .4, p[:, 1] - s[:, 1]], np.c_[p[:, 0] + s[:, 0], p[:, 2] + .4, p[:, 1] + s[:, 1]]
    t0 = 4.1 + .5 * np.linspace(0, 1, 12)
    m.quad(np.stack([l[:-1], r[:-1], r[1:], l[1:]], 1), (0, 1, 0), (132, 129, 124), (t0, t0 + .1), 0)
    for e, o in ((l, -1), (r, 1)):
        low = e.copy()
        low[:, 1] = np.maximum(low[:, 1] - 2.6, 0)
        m.quad(np.stack([low[:-1], low[1:], e[1:], e[:-1]], 1), np.c_[s[:-1, 0] * o, np.zeros(12), s[:-1, 1] * o], (206, 201, 191), (t0, t0 + .1), 0)


def buildings(m, s):
    """All other buildings of some size: OpenStreetMap outlines, heights by levels or by size."""
    skip = {572703385, 596215848, 1116947583, 1392389847, 1333488164}  # towers and forecourt have their own shape; a hotel without a known date
    for t, g, i in s["solid"]:
        u, v = turn(np.array(g.centroid.coords[0]))
        if i in skip or t.get("building") in ("garages", "mosque") or t.get("aeroway") == "terminal" or (-300 < u < 340 and 370 < v < 720):
            continue
        g = affinity.rotate(g, np.degrees(TURN), origin=(0, 0))
        g = max(getattr(g, "geoms", [g]), key=lambda q: q.area)
        r = np.array(g.minimum_rotated_rectangle.exterior.coords)[:4]
        a, b = r[1] - r[0], r[2] - r[1]
        if np.hypot(*b) > np.hypot(*a):
            a, b = b, a
        c, ang = r.mean(0), np.arctan2(a[1], a[0])
        fill = np.sqrt(g.area / (np.hypot(*a) * np.hypot(*b)))  # an outline with wings becomes a box of the same area
        l, w = np.hypot(*a) * fill, np.hypot(*b) * fill
        level = str(t.get("building:levels", ""))
        hangar = t.get("aeroway") == "hangar" or t["building"] == "hangar"
        h = 15 if t.get("man_made") == "storage_tank" else int(level) * 3.6 if level.isdigit() else 20 if hangar else 13 if g.area > 6000 else 9 if g.area > 2500 else 7
        if v < -2350 and -2540 < u < -1800:  # summer pictures: cargo from 2019, the northern field from 2021 on
            t0 = 6.9 + .5 * rng.random()
        elif v < -700 and -2540 < u < -1800:
            t0 = 6.9 if g.area > 20000 else 5.1 + .8 * rng.random()
        else:
            t0 = 4.2 + .8 * rng.random()
        when = (t0, t0 + .3)
        if t.get("man_made") == "storage_tank":
            r, e = np.sqrt(g.area / np.pi), np.linspace(0, 2 * np.pi, 9, endpoint=False)
            ring = np.stack([np.stack([c[0] + r * np.cos(e), np.full(9, y), c[1] + r * np.sin(e)], 1) for y in (0, h)])
            m.loft(ring, (224, 223, 217), when)
            m.tri(ring[1][np.array([(0, k, k + 1) for k in range(1, 8)]).ravel()], (0, 1, 0), (234, 233, 228), when)
        elif hangar or g.area > 6000 and not level.isdigit():
            hall_of_bays(m, c, l, w, h, ang, when, i, hangar)
        else:
            roof = vary(1, [(202, 199, 191), (182, 186, 189), (216, 213, 205)][i % 3], 5)[0]
            m.box(c, (l, w, h), vary(1, (208, 203, 193), 7)[0], when, angle=ang, top=roof)
            if g.area > 1500:  # window bands on the long sides
                m.box(c, (l * .92, w + 1.2, h * .34), GLASS2, (when[1], when[1] + .1), angle=ang, y=h * .42, sides="ns", lid=False, glow=170 * (i % 3 > 0))


def hall_of_bays(m, c, l, w, h, ang, when, i, gates):
    """Hangar or warehouse: ridged roof in bays, gates on the long side."""
    ca, sa = np.cos(ang), np.sin(ang)
    at = lambda x, y, z: (c[0] + x * ca - z * sa, y, c[1] + x * sa + z * ca)
    wall = vary(1, (196, 197, 194), 6)[0]
    m.box(c, (l, w, h), wall, when, angle=ang, lid=False, glow=40)
    n = int(np.clip(round(l / 55), 2, 6))
    tone = np.array([(200, 201, 197), (178, 185, 190), (211, 207, 198)][i % 3], float)
    for x0, x1 in zip(np.linspace(-l / 2, l / 2, n + 1)[:-1], np.linspace(-l / 2, l / 2, n + 1)[1:]):
        mid, top = (x0 + x1) / 2, h + 3.2
        m.quad([[at(x0, h, -w / 2), at(mid, top, -w / 2), at(mid, top, w / 2), at(x0, h, w / 2)], [at(mid, top, -w / 2), at(x1, h, -w / 2), at(x1, h, w / 2), at(mid, top, w / 2)]], (0, 1, 0), [tone + 5, tone - 9], (when[0] + .15, when[1]), h - 6)
        for z in (-w / 2, w / 2):
            m.tri([at(x0, h, z), at(x1, h, z), at(mid, top, z)], (-sa * z, 0, ca * z), wall, (when[0] + .15, when[1]), h - 6)
        g = (x1 - x0) * (.40 if gates else .3)
        m.quad([at(mid - g, 0, w / 2 + .5), at(mid + g, 0, w / 2 + .5), at(mid + g, h * (.75 if gates else .45), w / 2 + .5), at(mid - g, h * (.75 if gates else .45), w / 2 + .5)], (-sa, 0, ca), (104, 114, 122), (when[1], when[1] + .1), 0, 0, 90)


def camp(m):
    """Site huts, gone when the airport opens."""
    for i in range(12):
        c = (-430 + (i % 6) * 36, 900 + (i // 6) * 44)
        m.box(c, (29, 14, 6), (226, 227, 224), (1.15 + .03 * i, 1.25 + .03 * i), gone=5.0, top=[(128, 148, 166), (206, 208, 206)][i % 2])


# ---- small meshes with their own foot, looking along +x

def crane_mast():
    m = Mesh()
    for k in range(6):
        m.box((0, 0), (3.2, 3.2, 11), YELLOW if k % 2 else (240, 205, 110), y=11 * k, lid=False)
    m.box((0, 0), (7.5, 7.5, 1.6), BETON2)
    return m


def crane_jib():
    """Turns around its y axis; stands CRANE m above its origin, at the top of the mast."""
    m = Mesh()
    y = CRANE
    m.box((0, 0), (4, 4, 2), (92, 96, 100), y=y - 1)
    m.box((2.6, 2.4), (3, 2.2, 3.2), (228, 229, 226), y=y, top=(150, 156, 160))
    m.box((0, 0), (2, 2, 11), YELLOW, y=y)
    for k in range(5):
        x0, x1, c = 1 + k * 11, 12 + k * 11, YELLOW if k % 2 else (240, 205, 110)
        for z in (-1.4, 1.4):
            m.quad([(x0, y + 2.4, z), (x1, y + 2.4, z), (x1, y + 5.4, 0), (x0, y + 5.4, 0)], (0, .5, z), c)
    m.box((-9, 0), (16, 2.4, 1.8), YELLOW, y=y + 2.6)
    m.box((-15, 0), (4.5, 3.2, 5), (150, 147, 141), y=y - .6)
    for a, b in (((0, 11), (38, 5.4)), ((0, 11), (-15, 4.4))):
        m.quad([(a[0], y + a[1], -.4), (b[0], y + b[1], -.4), (b[0], y + b[1], .4), (a[0], y + a[1], .4)], (0, 1, 0), DARK)
    m.quad([(40, y - 26, -.3), (40.6, y - 26, .3), (40.6, y + 3, .3), (40, y + 3, -.3)], (0, 0, 1), DARK)
    m.box((40.3, 0), (6, 3.6, 2.4), (176, 170, 158), y=y - 28)
    return m


def truck():
    m = Mesh()
    m.box((0, 0), (9, 2.6, .9), DARK, y=1.1)
    m.box((3.3, 0), (2.4, 2.7, 2.6), YELLOW, y=1.3)
    m.quad([(4.52, 2.6, -1.1), (4.52, 2.6, 1.1), (4.52, 3.6, 1.1), (4.52, 3.6, -1.1)], (1, 0, 0), GLASS)
    b = lambda x, y, z: (x, y, z)
    p = [b(1.9, 1.9, -1.6), b(1.9, 1.9, 1.6), b(-4.4, 2.3, 1.6), b(-4.4, 2.3, -1.6), b(2.4, 4.3, -1.8), b(2.4, 4.3, 1.8), b(-5, 4, 1.8), b(-5, 4, -1.8)]
    for q, h in (((0, 1, 5, 4), (1, 0, 0)), ((1, 2, 6, 5), (0, 0, 1)), ((3, 0, 4, 7), (0, 0, -1)), ((2, 3, 7, 6), (-1, 0, 0))):
        m.quad([p[i] for i in q], h, YELLOW)
    rim, top = [(2.2, 3.9, -1.65), (2.2, 3.9, 1.65), (-4.7, 3.7, 1.65), (-4.7, 3.7, -1.65)], [(.9, 5.0, 0), (-3.1, 4.8, 0)]
    m.quad([[rim[1], rim[2], top[1], top[0]], [rim[3], rim[0], top[0], top[1]]], [(0, 1, 1), (0, 1, -1)], [(184, 160, 122), (172, 148, 111)])
    m.tri([rim[0], rim[1], top[0], rim[2], rim[3], top[1]], [(1, 1, 0), (-1, 1, 0)], (178, 154, 116))
    for x in (3, -1.6, -3.4):
        for z in (-1.35, 1.35):
            m.box((x, z), (1.5, .6, 1.5), (40, 41, 44), sides="ns" if z else "n")
    return m


def digger():
    m = Mesh()
    for z in (-1.4, 1.4):
        m.box((0, z), (4.6, .8, 1.1), DARK)
    m.box((-.4, 0), (4.2, 2.8, 1.7), YELLOW, y=1.2)
    m.box((1.1, -.8), (1.6, 1.2, 1.5), GLASS, y=2.4, top=YELLOW)
    arm = [(1.6, 2.2), (5.2, 5.6), (8.2, 2.4)]
    for (x0, y0), (x1, y1) in zip(arm[:-1], arm[1:]):
        for z in (-.35, .35):
            m.quad([(x0, y0 - .4, z), (x1, y1 - .4, z), (x1, y1 + .4, z), (x0, y0 + .4, z)], (0, 0, z), YELLOW)
        m.quad([(x0, y0 + .4, -.35), (x1, y1 + .4, -.35), (x1, y1 + .4, .35), (x0, y0 + .4, .35)], (0, 1, 0), YELLOW)
    m.box((8.2, 0), (1.6, 1.8, 1.5), DARK, y=.9)
    return m


def plane():
    """Wide-body airliner, 63 m long, 60 m wide; white with a blue-grey tail, no name."""
    m = Mesh()
    white, tail, grey = (240, 241, 241), (96, 122, 146), (196, 200, 204)
    seg = 8
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False) + np.pi / seg
    x = np.array([31.5, 29.5, 25, 12, -12, -22, -31.5])
    r = np.array([.35, 1.7, 2.8, 2.9, 2.9, 2.3, .5])
    y = np.array([4.6, 4.8, 5.3, 5.4, 5.4, 6.1, 7.4])
    ring = np.stack([np.stack([np.full(seg, p), h + q * np.sin(a), q * np.cos(a)], 1) for p, q, h in zip(x, r, y)])
    m.loft(ring, white)
    for s in (-1, 1):
        root, tip = [(9, 4.6, 2.5 * s), (-4, 4.6, 2.5 * s)], [(-9.5, 6.8, 29 * s), (-12.5, 6.8, 29 * s)]
        kink = [(-3.2, 5.5, 13 * s), (-7.5, 5.5, 13 * s)]
        m.quad([[root[0], root[1], kink[1], kink[0]], [kink[0], kink[1], tip[1], tip[0]]], (0, 1, 0), grey)
        m.quad([[(p[0], p[1] - .5, p[2]) for p in (root[0], root[1], kink[1], kink[0])], [(p[0], p[1] - .3, p[2]) for p in (kink[0], kink[1], tip[1], tip[0])]], (0, -1, 0), (150, 154, 158))
        m.quad([tip[0], tip[1], (-13.6, 9.2, 30 * s), (-11.8, 9.2, 30 * s)], (0, 0, s), tail)
        m.quad([(-24.5, 7.4, 1.4 * s), (-29.5, 7.6, 1.2 * s), (-32, 8.2, 9.6 * s), (-29.6, 8.2, 9.6 * s)], (0, 1, 0), grey)
        e = np.linspace(0, 2 * np.pi, 6, endpoint=False)
        eng = np.stack([np.stack([np.full(6, p), 3.1 + q * np.sin(e), 9.4 * s + q * np.cos(e)], 1) for p, q in ((6.6, 1.5), (4, 1.75), (-.4, 1.0))])
        m.loft(eng, white)
        m.tri(eng[0][np.array([(0, k, k + 1) for k in range(1, 5)]).ravel()], (1, 0, 0), DARK)
    for s in (-.28, .28):
        m.quad([(-20.5, 8.0, s), (-29.6, 8.4, s), (-33, 17, s * .3), (-29.4, 17, s * .3)], (0, 0, s), tail)
    m.quad([(-20.5, 8.0, 0), (-29.4, 17, -.1), (-29.4, 17, .1), (-20.5, 8.0, .28)], (1, 1, 0), tail)
    return m


# ---- light from the sky

def sky(p, n, tops, cell, x0, z0):
    """Share of the open sky at each corner, from a height picture of the finished airport."""
    h, w = tops.shape
    az = np.linspace(0, 2 * np.pi, 16, endpoint=False) + .1
    el = np.radians([12, 32, 52, 74])
    start = p + n * np.array([1, .6, 1]) * 1.2
    total, seen = np.zeros(len(p)), np.zeros(len(p))
    reach = np.array([5, 9, 15, 24, 38, 60, 95, 150.])
    for a in az:
        d = np.array([np.cos(a), np.sin(a)])
        horizon = np.zeros(len(p))
        for r in reach:
            i = np.clip(((start[:, 2] + d[1] * r - z0) / cell).astype(int), 0, h - 1)
            j = np.clip(((start[:, 0] + d[0] * r - x0) / cell).astype(int), 0, w - 1)
            horizon = np.maximum(horizon, np.arctan2(tops[i, j] - start[:, 1], r))
        for e in el:
            c = np.clip((n * np.array([np.cos(e) * d[0], np.sin(e), np.cos(e) * d[1]])).sum(1), 0, None) * np.cos(e)
            total += c
            seen += c * (e > horizon)
    return np.where(total > 0, seen / np.maximum(total, 1e-6), .5)


def heights(p, cell, x0, z0, w, h):
    tops = np.zeros((h, w), "f4")
    for t in p.reshape(-1, 3, 3):
        a, b, c = t[:, [0, 2]]
        i0, i1 = int((min(a[1], b[1], c[1]) - z0) / cell), int((max(a[1], b[1], c[1]) - z0) / cell) + 1
        j0, j1 = int((min(a[0], b[0], c[0]) - x0) / cell), int((max(a[0], b[0], c[0]) - x0) / cell) + 1
        i0, j0 = max(i0, 0), max(j0, 0)
        det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(det) < 1e-6 or i0 >= h or j0 >= w:
            continue
        x, z = np.meshgrid(x0 + (np.arange(j0, min(j1, w)) + .5) * cell, z0 + (np.arange(i0, min(i1, h)) + .5) * cell)
        l0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (z - c[1])) / det
        l1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (z - c[1])) / det
        on = (l0 >= -.01) & (l1 >= -.01) & (l0 + l1 <= 1.01)
        y = l0 * t[0, 1] + l1 * t[1, 1] + (1 - l0 - l1) * t[2, 1]
        part = tops[i0:i0 + x.shape[0], j0:j0 + x.shape[1]]
        part[on] = np.maximum(part[on], y[on])
    return tops


CORNER = np.dtype([("p", "<i2", 3), ("base", "<i2"), ("n", "i1", 3), ("sky", "u1"), ("c", "u1", 3), ("glow", "u1"), ("t0", "u1"), ("t1", "u1"), ("gone", "u1"), ("free", "u1")])


def pack(arrays, light):
    p, n, c, t0, t1, base, gone, glow = arrays
    out = np.zeros(len(p), CORNER)
    out["p"], out["base"] = np.round(p * 2), np.round(base * 2)
    out["n"], out["sky"], out["c"] = np.round(n * 127), np.round(np.clip(light, 0, 1) * 255), np.round(np.clip(c, 0, 255))
    out["glow"], out["t0"], out["t1"], out["gone"] = np.round(glow), np.round(t0 * 20), np.round(np.maximum(t1, t0 + .05) * 20), np.round(gone * 20)
    return out


def gates(s):
    """Stands along the piers: directions of the yellow lines of OpenStreetMap, room for planes of PLANE times their size."""
    body = s["terminal"].buffer(-11, join_style=2).buffer(11, join_style=2)
    out = []
    for g in s["stand"]:
        p = np.array(g.coords)
        d = [Point(p[0]).distance(body), Point(p[-1]).distance(body)]
        if not 6 < min(d) < 62:
            continue
        p = p[::-1] if d[0] < d[1] else p
        way = (p[-1] - p[-2]) / np.hypot(*(p[-1] - p[-2]))
        ray = LineString([p[-1], p[-1] + way * 90])
        if not ray.intersects(body):
            continue
        wall = p[-1] + way * ray.intersection(body).distance(Point(p[-1]))
        c = wall - way * (31.5 * PLANE + 16)
        if Point(c).distance(body) > 30 * PLANE - 4:  # the wings stay clear of the building
            out.append((c, np.arctan2(way[1], way[0])))
    out.sort(key=lambda q: np.arctan2(q[0][1] - 60, q[0][0]))
    best = []
    for first in range(len(out)):  # as many as fit without touching wings
        keep = []
        for c, a in out[first:] + out[:first]:
            if all(np.hypot(*(c - k[0])) > 64.1 * PLANE for k in keep):
                keep.append((c, a))
        best = max(best, keep, key=len)
    return [[round(float(c[0]), 1), round(float(c[1]), 1), round(float(a), 3)] for c, a in best]


def model(s):
    m = Mesh()
    hall(m)
    piers(m)
    bridges(m, s)
    towers(m, s)
    car_park(m)
    drive(m)
    camp(m)
    buildings(m, s)
    small = {"crane_mast": crane_mast(), "crane_jib": crane_jib(), "truck": truck(), "digger": digger(), "plane": plane()}
    own = {k: v.done() for k, v in small.items()}
    a = m.done()
    p, n = a[0], a[1]
    stays = a[6] == 0
    x0, z0, cell = p[:, 0].min() - 60, p[:, 2].min() - 60, 4
    tops = heights(p[stays], cell, x0, z0, int((p[:, 0].max() + 60 - x0) / cell), int((p[:, 2].max() + 60 - z0) / cell))
    light = sky(p, n, tops, cell, x0, z0)
    light = np.where(stays, light, .62 + .38 * np.clip(p[:, 1] / 38, 0, 1))  # the shell is seen before the roof is on
    for i in (0, 1):  # back from the axes of the terminal to east and south
        xz = turn(a[i][:, [0, 2]], back=True)
        a[i] = np.stack([xz[:, 0], a[i][:, 1], xz[:, 1]], 1)
    blocks, parts, at = [], {}, 0
    for name, arrays, l in [("site", a, light)] + [(k, v, .62 + .38 * np.clip(.5 + .8 * v[1][:, 1], 0, 1)) for k, v in own.items()]:
        blocks.append(pack(arrays, l))
        parts[name] = [at, len(arrays[0])]
        at += len(arrays[0])
    (NEW / "airport.bin").write_bytes(np.concatenate(blocks).tobytes())
    back = lambda u, v: [round(float(k), 1) for k in turn((u, v), back=True)]
    third = "18/36"  # in use since June 2020, the others since the opening
    tower = next(turn(np.array(g.centroid.coords[0])) for _, g, i in s["building"] if i == 572703385)
    info = {
        "box": [round(k, 5) for k in (*frac(BOX[0], BOX[1]), *frac(BOX[2], BOX[3]))], "at": [round(k, 5) for k in frac(0, 0)], "level_m": LEVEL, "crane_m": CRANE, "plane_size": PLANE, "stride": CORNER.itemsize, "parts": parts,
        "runways": [{"a": [round(float(k), 1) for k in g.coords[0]], "b": [round(float(k), 1) for k in g.coords[-1]], "open": 6.95 if t["ref"] == third else 5.3} for t, g in s["runway"]],
        "gates": gates(s),
        "cranes": [[*back(u, v), h, a_, b] for u, v, h, a_, b in ((-190, -34, 66, 2.25, 4.35), (210, -34, 66, 2.3, 4.35), (17, 170, 74, 2.35, 3.95), (-306, 270, 66, 2.3, 4.5), (340, 270, 66, 2.35, 4.5), (-420, -330, 58, 2.45, 4.45), (446, -330, 58, 2.5, 4.45), (72, -420, 58, 2.5, 4.5), (-560, 380, 58, 2.6, 4.55), (tower[0] + 30, tower[1], 96, 3.25, 4.3))],
        "haul": [[back(u, v) for u, v in line] for line in (
            [(-2300, -3650), (-2120, -2950), (-2330, -2150), (-2060, -1350), (-2200, -650), (-1900, 150), (-1250, 560), (-780, 480), (-740, 160), (-1150, 330), (-1760, -60), (-2330, -760), (-2220, -1500), (-2440, -2300), (-2260, -3000), (-2300, -3650)],
            [(-590, 720), (-700, 200), (-760, -500), (-300, -760), (13, -700), (330, -760), (780, -500), (720, 200), (610, 700), (780, 260), (860, -560), (330, -860), (-320, -860), (-860, -560), (-780, 260), (-590, 720)],
            [(-1500, 500), (-1250, -400), (-1340, -1500), (-1470, -2700), (-1340, -3700), (-1200, -2700), (-1140, -1400), (-1080, -300), (-1290, 480), (-1500, 500)],
            [(330, 800), (520, 690), (800, 700), (1080, 100), (1190, -1000), (1190, -2300), (1110, -1200), (960, 60), (700, 600), (480, 820), (330, 800)],
            [(-900, -1080), (-300, -1010), (300, -1030), (820, -1070), (300, -900), (-300, -910), (-900, -1080)],
            [(-2500, 700), (-1900, 900), (-900, 1240), (-300, 1350), (300, 1300), (-300, 1200), (-950, 1120), (-2000, 760), (-2500, 700)])],
    }
    (NEW / "airport.json").write_text(json.dumps(info, separators=(",", ":")))
    print("airport.bin", at, "corners", parts, f"{(NEW / 'airport.bin').stat().st_size / 1000:.0f} KB; gates", len(info["gates"]), "cranes", len(info["cranes"]))


if __name__ == "__main__":
    what = sys.argv[2:] or ["plan", "model"]
    here = site(Osm(sys.argv[1]))
    with tempfile.TemporaryDirectory(dir=HERO, prefix=".air") as d:  # the finished files move to their place together
        NEW = Path(d)
        if "plan" in what:
            plan(here)
        if "model" in what:
            model(here)
        for p in NEW.iterdir():
            p.replace(HERO / p.name)
