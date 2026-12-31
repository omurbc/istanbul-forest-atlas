"""Loss by district as a model: the province cut into its 39 districts, site/data/hero/.

blocks.bin           gzip: vertices of all tops (x, y as Uint16 over the frame, relief as Uint8), then triangles (3 x Uint16)
blocks.json          districts in the order of their loss: name, vertices, triangles, outlines, mean relief, label points
blocks_relief.webp   heights of the frame for the shading, 0 to 600 m in 256 steps
blocks_soil.webp     the cut through the ground for the sides, 48 km along the wall (closes on itself) and 34 km deep, drawn here

The frame is that of 24_hero_data.py: UTM 35N, 168.0 x 88.2 km. Borders are geoBoundaries, the coast is the edge of the
land in the Landsat mask, so that the satellite picture s26.webp covers every top to its rim. The heights of the blocks
are not stored here: the page takes them from data/annual.json.
"""
import gzip
import importlib
import json

import geopandas as gpd
import numpy as np
import shapely
from contourpy import contour_generator
from PIL import Image
from scipy import ndimage
from scipy.spatial import Delaunay
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely.ops import polylabel, unary_union

from config import DATA, ROOT

frame = importlib.import_module("24_hero_data")
WEB = ROOT / "site" / "data"
HERO = WEB / "hero"
KM = 0.03  # one pixel
W, H = (frame.C1 - frame.C0) * KM, (frame.R1 - frame.R0) * KM
GAP, RIM, ROUND = .4, .045, .3  # km: cut between two districts, coast drawn back from the last pixel of the picture, smallest bend
FINE, STEP, GRID = .04, .7, 1.1  # km: tolerance of the outlines, longest side of an outline, spacing of the relief points
SMALL = .1  # km2: parts below this size are left out (rocks, pier heads)
H_MAX = frame.H_MAX


def parts(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon"]


def coast():
    """The land of the province as polygons in km from the upper left corner of the frame."""
    land = frame.province()[frame.R0:frame.R1, frame.C0:frame.C1]
    soft = ndimage.gaussian_filter(np.pad(land, 1).astype("f4"), 1.5)
    out = []
    for pts, off in zip(*contour_generator(z=soft, fill_type="OuterOffset").filled(.5, 9)):
        rings = [(pts[a:b] - .5) * KM for a, b in zip(off[:-1], off[1:])]
        out.append(Polygon(rings[0], [r for r in rings[1:] if Polygon(r).area > .3]))
    return unary_union([p.buffer(0) for p in out if p.area > SMALL / 2])


def cut():
    """One polygon per district: the borders become gaps, the coast is that of the satellite picture."""
    g = gpd.read_file(DATA / "istanbul_districts.geojson").to_crs(frame.crs)
    g["shapeName"] = g["shapeName"].replace({"Prince Islands": "Adalar"})
    T = ~frame.T
    own = [shapely.transform(p, lambda q: np.stack([(T.a * q[:, 0] + T.c - frame.C0) * KM, (T.e * q[:, 1] + T.f - frame.R0) * KM], 1)) for p in g.geometry]
    land = coast()
    tree = shapely.STRtree(own)
    lines = [own[i].boundary.intersection(own[j].boundary) for i, j in tree.query(own, "intersects").T if i < j]
    cuts = unary_union([x for x in lines if x.length > 0]).buffer(GAP / 2)
    out, taken, rim = {}, [], land.buffer(-RIM)
    for i, p in enumerate(own):
        near = [own[j] for j in tree.query(p.buffer(.7)) if j != i]
        reach = p.buffer(.6, join_style="mitre").difference(unary_union(near + taken)).union(p).intersection(land)  # up to the coast of the picture
        taken.append(reach)
        r = ROUND if p.area > 40 else ROUND / 2  # calm outlines: a tall side should not look like a curtain
        shape = reach.difference(cuts).intersection(rim).buffer(-r).buffer(2 * r).buffer(-r).intersection(rim).simplify(FINE)
        out[g.shapeName[i]] = [q for q in parts(shapely.set_precision(shape, .008)) if q.area > SMALL]
    return out


def mesh(p):
    """Triangles of a polygon with points inside for the relief. Returns points, triangles, outlines (first, count)."""
    rings = [np.array(shapely.segmentize(r, STEP).coords)[:-1] for r in [p.exterior, *p.interiors]]
    x0, y0, x1, y1 = p.bounds
    rows = np.arange(y0, y1, GRID * .866)
    grid = np.concatenate([np.stack([np.arange(x0 + GRID / 2 * (i % 2), x1, GRID), np.full(np.arange(x0 + GRID / 2 * (i % 2), x1, GRID).size, y)], 1) for i, y in enumerate(rows)])
    free = p.buffer(-.45 * GRID)
    grid = grid[shapely.contains_xy(free, *grid.T)] if len(grid) and not free.is_empty else np.zeros((0, 2))
    for _ in range(12):
        rings = [np.round(r / (W, H) * 65535) for r in rings]
        rings = [r[(r != np.roll(r, 1, 0)).any(1)] for r in rings]
        edge = np.concatenate(rings)
        pts = np.concatenate([edge, np.round(grid / (W, H) * 65535)])
        km = pts / 65535 * (W, H)
        tri = Delaunay(km).simplices
        have = {tuple(sorted(e)) for t in tri for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
        first, done, new = 0, True, []
        for r in rings:  # every side of the outline has to be a side of a triangle: halve those that are not
            n, line = len(r), []
            for i in range(n):
                line.append(r[i])
                if tuple(sorted((first + i, first + (i + 1) % n))) not in have:
                    line.append((r[i] + r[(i + 1) % n]) / 2)
                    done = False
            first += n
            new.append(np.array(line) / 65535 * (W, H))
        if done:
            break
        rings = new
    else:
        raise RuntimeError("outline not in the mesh")
    shape = Polygon(rings[0] / 65535 * (W, H), [r / 65535 * (W, H) for r in rings[1:]])
    mid = km[tri].mean(1)
    tri = tri[shapely.contains_xy(shape, *mid.T)]
    a, b, c = km[tri[:, 0]], km[tri[:, 1]], km[tri[:, 2]]
    turn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    tri[turn > 0] = tri[turn > 0][:, ::-1]  # all the same way round
    assert abs(np.abs(turn).sum() / 2 - shape.area) < 1e-3 * shape.area + 1e-3, (np.abs(turn).sum() / 2, shape.area)
    at = np.cumsum([0, *map(len, rings)])
    return pts.astype("u2"), tri.astype("u4"), [[int(i), int(j - i)] for i, j in zip(at[:-1], at[1:])]


def relief():
    """The frame of the relief of 24_hero_data.py (0 to 600 m)."""
    g = np.asarray(Image.open(HERO / "ground.png"))[..., 0].astype("f4")
    h, w = g.shape
    x0, y0, x1, y1 = frame.EXT
    a, b = [round(-x0 / (x1 - x0) * w), round((1 - x0) / (x1 - x0) * w)], [round(-y0 / (y1 - y0) * h), round((1 - y0) / (y1 - y0) * h)]
    return ndimage.gaussian_filter(g, .8)[b[0]:b[1], a[0]:a[1]]


def soil(px=32, long=48, deep=34):
    """A drawn soil profile: horizons, fine beds, stones and roots. Rows are depth, columns run along the wall."""
    rng = np.random.default_rng(28)
    h, w = deep * px, long * px

    def noise(fx, fy, slope=1.6):
        """Fractal noise that closes on itself; fx, fy = lowest frequency in cycles per km."""
        r = np.hypot(np.fft.rfftfreq(w, 1 / px)[None] / fx, np.fft.fftfreq(h, 1 / px)[:, None] / fy)
        x = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((h, w))) * np.where(r < .7, 0, np.maximum(r, .7) ** -slope), (h, w))
        return x / x.std()

    def line(f, slope=1.3):
        u = np.fft.rfftfreq(w, 1 / px) / f
        x = np.fft.irfft(np.fft.rfft(rng.standard_normal(w)) * np.where(u < .7, 0, np.maximum(u, .7) ** -slope), w)
        return x / x.std()

    def rgb(c):
        return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255

    # horizons: depth of the upper edge in km of the model, unevenness, colour
    horizons = [(0, 0, "#43352a"), (.8, .16, "#5f4937"), (1.9, .3, "#7b6049"), (4.4, .5, "#96795b"), (8.2, .8, "#a78c6c"), (11.5, .9, "#94795e"), (15.5, 1., "#ab9678"), (20.5, 1.1, "#9a8a75"), (27, 1.2, "#8a7d6d")]
    depth = np.repeat((np.arange(h)[:, None] + .5) / px, w, 1)
    d = depth + (noise(.05, .12, 2.) * .45 + noise(.35, .7, 1.8) * .1) * np.clip(depth / 3, .15, 1.4)
    col = np.zeros((h, w, 3)) + rgb(horizons[0][2])
    for at, rough, c in horizons[1:]:
        edge = at + line(.12) * rough * .5 + line(.9) * rough * .18
        t = np.clip((d - edge) / max(.12, rough * .55) + .5, 0, 1)
        t = (t * t * (3 - 2 * t))[..., None]
        col = col * (1 - t) + rgb(c) * t
    # fine beds, clearer with depth, and patches of warmer ground
    beds = [np.interp(d, np.linspace(-6, 44, n), ndimage.gaussian_filter1d(rng.standard_normal(n), s) * 1.5) for n, s in ((2400, 1.1), (500, 1.))]
    col *= (1 + (.07 * beds[0] + .085 * beds[1]) * np.clip((depth - 1.5) / 6, 0, 1) * np.clip(.6 + .35 * noise(.06, .3, 1.8), .1, 1.2))[..., None]
    col *= 1 + noise(.08, .25, 1.8)[..., None] * np.array([.035, .02, -.01]) + noise(.3, .5, 1.7)[..., None] * .035
    crumbs = noise(1.2, 1.6, 1.15) * .5 + noise(5, 5, .9) * .35
    # stones, most of them in two layers; light from the upper left
    shade, cover, tone, n = np.ones((h, w)), np.zeros((h, w)), np.zeros((h, w, 3)), 0
    while n < 2600:
        y = rng.uniform(1., deep - .3)
        if rng.random() > np.interp(y, [1, 2.2, 4.2, 5, 6.2, 9, 11.2, 12, 13, 20, 34], [.03, .25, .5, 1, .3, .18, .3, .8, .3, .22, .16]):
            continue
        n += 1
        x, s = rng.uniform(0, long), np.clip(rng.lognormal(-2.7, .55), .035, .34)
        a, b, t = s * rng.uniform(1, 1.7), s * rng.uniform(.65, 1), rng.normal(0, .35)
        reach, cy, cx = int(a * px) + 3, int(y * px), int(x * px)
        ys, xs = np.arange(max(0, cy - reach), min(h, cy + reach + 1)), np.arange(cx - reach, cx + reach + 1)
        gy, gx = np.meshgrid(ys / px + .5 / px - y, xs / px + .5 / px - x, indexing="ij")
        u, v = gx * np.cos(t) + gy * np.sin(t), -gx * np.sin(t) + gy * np.cos(t)
        ang = np.arctan2(v / b, u / a)
        r = np.hypot(u / a, v / b) / (1 + .1 * np.sin(3 * ang + rng.uniform(0, 6)) + .07 * np.sin(5 * ang + rng.uniform(0, 6)))
        m, ix = np.clip((1 - r) * s * px + .5, 0, 1), np.ix_(ys, xs % w)
        base = [rgb("#a99a83"), rgb("#97876f"), rgb("#857865"), rgb("#b8a98d"), rgb("#8f765c")][rng.integers(5)] * rng.uniform(.88, 1.1)
        dark = np.clip(1.25 - np.hypot((u - .22 * s) / (a * 1.15), (v - .3 * s) / (b * 1.2)), 0, .45) * 1.1
        lit = .8 + .42 * np.sqrt(np.clip(1 - r ** 2, 0, 1)) - .3 * (gx / a * .55 + gy / b * .85) * np.clip(r, 0, 1)
        tone[ix] = tone[ix] * (1 - m[..., None]) + (base * lit[..., None]) * m[..., None]
        cover[ix] = cover[ix] * (1 - m) + m
        shade[ix] = shade[ix] * (1 - dark * (1 - m) * .75) * (1 - m) + m
    gx, gy = np.roll(crumbs, 1, 1) - np.roll(crumbs, -1, 1), np.roll(crumbs, 1, 0) - np.roll(crumbs, -1, 0)
    col = col * (shade * np.clip(1 + gx * .1 + gy * .13, .7, 1.32))[..., None]
    col = col * (1 - cover[..., None] * .92) + tone * cover[..., None] * .92
    col *= (1 + rng.standard_normal((h, w)) * .025)[..., None]
    for _ in range(150):  # roots below the turf
        x, y, a = rng.uniform(0, long), rng.uniform(.25, .9), rng.normal(np.pi / 2, .5)
        for i in range(int(rng.uniform(15, 70))):
            a += rng.normal(0, .18)
            x, y = x + np.cos(a) / px, y + np.sin(a) / px
            if 0 < y < 3.4:
                col[int(y * px), int(x * px) % w] *= .8 if i % 9 == 0 else .62
    return Image.fromarray((np.clip(col, 0, 1) * 255).round().astype("u1")).resize((w // 2, h // 2), Image.LANCZOS)


def main():
    annual = json.loads((WEB / "annual.json").read_text())["districts"]
    loss = {d["district"]: d["loss_ha"] for d in annual}
    blocks, high = cut(), relief()
    assert set(loss) == set(blocks) and len(blocks) == 39
    xy, tris, info, nv, nt = [], [], [], 0, 0
    for name in sorted(blocks, key=lambda n: -loss[n]):
        shapes = [orient(p) for p in sorted(blocks[name], key=lambda p: -p.area)]  # land on the left of every outline
        v0, t0, rings = nv, nt, []
        for p in shapes:
            pts, tri, lines = mesh(p)
            xy.append(pts)
            tris.append(tri + nv)
            rings += [[a + nv, n] for a, n in lines]
            nv, nt = nv + len(pts), nt + len(tri)
        at = polylabel(shapes[0], .1)
        info.append({"name": name, "v": [v0, nv - v0], "t": [t0, nt - t0], "rings": rings, "at": [round(at.x / W, 5), round(at.y / H, 5)], "km2": round(sum(p.area for p in shapes), 2)})
    xy, tris = np.concatenate(xy), np.concatenate(tris)
    assert nv < 65536
    r = ndimage.map_coordinates(high, [xy[:, 1] / 65535 * high.shape[0] - .5, xy[:, 0] / 65535 * high.shape[1] - .5], order=1, mode="nearest").round().astype("u1")
    for d in info:
        d["m"] = round(float(r[d["v"][0]:d["v"][0] + d["v"][1]].mean()) / 255 * H_MAX, 1)
    raw = xy[:, 0].astype("<u2").tobytes() + xy[:, 1].astype("<u2").tobytes() + tris.astype("<u2").tobytes() + r.tobytes()
    (HERO / "blocks.bin").write_bytes(gzip.compress(raw, 9, mtime=0))
    (HERO / "blocks.json").write_text(json.dumps({"km": [round(W, 3), round(H, 3)], "n": nv, "t": nt, "relief_m": H_MAX, "districts": info}, ensure_ascii=False, separators=(",", ":")))
    Image.fromarray(high.round().astype("u1")).save(HERO / "blocks_relief.webp", quality=82, method=6)
    soil().save(HERO / "blocks_soil.webp", quality=70, method=6)
    print(nv, "points,", nt, "triangles,", sum(len(d["rings"]) for d in info), "outlines with", sum(n for d in info for _, n in d["rings"]), "points")
    for f in ("blocks.bin", "blocks.json", "blocks_relief.webp", "blocks_soil.webp"):
        print(f, f"{(HERO / f).stat().st_size / 1000:.0f} KB")
    print("raw", len(raw) // 1000, "KB")


if __name__ == "__main__":
    main()
