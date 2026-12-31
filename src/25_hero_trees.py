"""The trees of the opening on the landing page: five species and a stump, modelled by rule and rendered in Blender
from 16 sides and two heights into one picture (site/data/hero/tree_views.webp, half size: tree_views_s.webp).

1. Blender -b --factory-startup -P src/25_hero_trees.py -- WORK 128 [rows]          renders WORK/row_NN.npy (linear light, 128 samples)
2. .venv/bin/python src/25_hero_trees.py WORK                                       tone, atlas, WebP

Cell: 1.0 x 1.25 units around the point (0, 0, 0.5), orthographic, camera on the -Y side. Column k: turned by k x 22.5 degrees.
Rows 0-4 oak, beech, linden, black pine, stone pine from 36 degrees; 5-9 the same from 66 degrees; 10 and 11 the stump."""
import math, sys, time
from pathlib import Path
import numpy as np
try:
    import bpy
except ImportError:
    bpy = None

CW, CH, COLS, SS = 128, 160, 16, 2
KINDS = ["oak", "beech", "linden", "black_pine", "stone_pine", "stump"]
ROWS = [(k, 36) for k in KINDS[:5]] + [(k, 66) for k in KINDS[:5]] + [("stump", 36), ("stump", 66)]
SUN = np.array([-.71, -.24, .66])          # a little more from the left than the light of the ground, so that every crown has a bright and a dark side
GLOW = np.array([-.66, .06, .75])          # upper left in both views
UP = np.array([0., 0., 1.])


# ------------------------------------------------------------------ geometry
def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def fib(n, rng, jitter=.0, lo=-1., hi=1.):
    """n directions spread evenly over the sphere between two heights"""
    i = np.arange(n) + .5
    z = np.clip(hi - i / n * (hi - lo) + rng.normal(0, jitter, n), -1, 1)
    a = i * math.pi * (3 - math.sqrt(5)) + rng.uniform(0, 6.283) + rng.normal(0, jitter * 2.5, n)
    r = np.sqrt(1 - z * z)
    return np.stack([np.cos(a) * r, np.sin(a) * r, z], 1)


class Shape:
    """quads with one colour per corner; leaves also carry the direction their clump faces, so that light models the clumps"""
    def __init__(self):
        self.v, self.c, self.f, self.d, self.n = [], [], [], [], 0

    def add(self, v, c, f, d=None):
        self.v.append(v); self.c.append(np.broadcast_to(c, v.shape)); self.f.append(f + self.n); self.n += len(v)
        if d is not None: self.d.append(d)

    def quads(self, corners, colour, face=None):
        n = len(corners)
        self.add(corners.reshape(-1, 3), np.repeat(colour, 4, 0), np.arange(4 * n).reshape(-1, 4), None if face is None else np.repeat(unit(face), 4, 0))

    def tube(self, p, r, colour, rng, sides=7, rough=.0):
        """a bent, tapering stem along the points p"""
        k = len(p); t = unit(np.gradient(p, axis=0)); ref = np.array([1., .3, .1]) if abs(t[:, 2]).mean() > .6 else UP
        u = unit(np.cross(t, ref)); w = np.cross(t, u); a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
        rr = r[:, None] * (1 + rough * rng.normal(size=(k, sides)))
        v = p[:, None] + rr[..., None] * (np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * w[:, None])
        i, j = np.meshgrid(np.arange(k - 1), np.arange(sides), indexing="ij"); j2 = (j + 1) % sides
        f = np.stack([i * sides + j, i * sides + j2, (i + 1) * sides + j2, (i + 1) * sides + j], -1).reshape(-1, 4)
        c = np.asarray(colour) * rng.uniform(.7, 1.25, (k * sides, 1))
        self.add(v.reshape(-1, 3), c, f)


def leaves(shape, rng, p, nrm, length, width, colour, face):
    """one folded leaf (or spray of leaves) per point"""
    n = len(p); face = unit(face); nrm = unit(face + nrm * .55); side = unit(np.cross(nrm, rng.normal(size=(n, 3)))); fwd = np.cross(nrm, side)
    l = (length * rng.uniform(.75, 1.25, n))[:, None]; w = (width * rng.uniform(.75, 1.25, n))[:, None]
    q = np.stack([p - fwd * l / 2, p + side * w / 2 - nrm * w * .16, p + fwd * l / 2 - nrm * l * .1, p - side * w / 2 - nrm * w * .16], 1)
    shape.quads(q, colour, face)


def tufts(shape, rng, p, axis, n, length, width, colour, face, spread=.8):
    """needles around the end of a shoot"""
    m = len(p); P = np.repeat(p, n, 0); A = np.repeat(axis, n, 0); C = np.repeat(colour, n, 0)
    F = np.repeat(unit(face), n, 0); d = unit(A + rng.normal(size=(m * n, 3)) * spread); s = unit(np.cross(F + rng.normal(size=(m * n, 3)) * .15, d)) * width / 2
    a = P + A * (rng.uniform(-.7, .25, (m * n, 1)) * length); b = a + d * (length * rng.uniform(.7, 1.15, (m * n, 1)))
    shape.quads(np.stack([a - s, b - s * .5, b + s * .5, a + s], 1), C * rng.uniform(.85, 1.15, (m * n, 1)), F + d * .3)


def crevice(p, own, c, rad, squash=1.):
    """dark where two clumps meet, 1 on their free side"""
    q = [1, 1, 1 / squash]; m = np.linalg.norm(p[:, None] * q - c[None] * q, axis=2) - rad[None]; m[np.arange(len(p)), own] = 9
    t = np.clip((m.min(1) + .03) / .085, 0, 1); return (.40 + .66 * t * t * (3 - 2 * t))[:, None]


def bend(a, b, sag, rng, k=7, wob=.012):
    """a branch from a to b that first runs outwards and then turns up"""
    s = np.linspace(0, 1, k)[:, None]; h = b - a; mid = a + np.array([h[0] * .62, h[1] * .62, h[2] * sag])
    p = (1 - s) ** 2 * a + 2 * s * (1 - s) * mid + s ** 2 * b
    p[1:-1] += rng.normal(0, wob, (k - 2, 3))
    return p


def trunk(wood, rng, top, r0, r1, colour, lean=.02, k=12, flare=.55):
    s = np.linspace(0, 1, k); x = np.cumsum(rng.normal(0, lean / 3, (k, 2)), 0) * np.sqrt(s)[:, None]
    p = np.column_stack([x, s * top]); r = r0 + (r1 - r0) * s ** .8; r = r * (1 + flare * np.exp(-p[:, 2] / .018))
    p = np.vstack([p[:1], [p[0] * .5 + p[1] * .5 * 0 + [0, 0, .015]], [[*(p[1, :2] * .5), .04]], p[1:]]) if k > 4 else p
    r = np.interp(p[:, 2], s * top, r0 + (r1 - r0) * s ** .8) * (1 + flare * np.exp(-p[:, 2] / .018))
    wood.tube(p, r, colour, rng, 10, .05)
    return lambda z: np.array([np.interp(z, p[:, 2], p[:, 0]), np.interp(z, p[:, 2], p[:, 1]), z])


def broadleaf(rng, H, R, cz, Rz, low, lumps, lump, sub, leaf, dens, green, warm, bark, r0, base, squash=.86, uneven=.1):
    """trunk, limbs to big clumps, twigs to small clumps, leaves on the shells of the small clumps"""
    wood, green_ = Shape(), Shape()
    ax = trunk(wood, rng, cz + .1, r0, r0 * .35, bark)
    d = fib(lumps, rng, .07, -low, 1.); rad = rng.uniform(*lump, lumps); Rr = R * (1 + rng.normal(0, uneven, lumps))
    c = np.array([0, 0, cz]) + d * np.column_stack([Rr, Rr, Rz * (1 + rng.normal(0, uneven * .7, lumps))]) - d * rad[:, None] * .92
    inner = fib(max(4, lumps // 5), rng, .1, -.4, .8); ci = np.array([0, 0, cz]) + inner * [R * .42, R * .42, Rz * .4]
    c = np.vstack([c, ci]); d = np.vstack([d, inner]); rad = np.append(rad, np.full(len(ci), lump[0])); deep = np.arange(len(c)) >= lumps
    for i in range(len(c)):
        zs = np.clip(c[i, 2] - .55 * np.hypot(*c[i, :2]) - .05, base, cz + .06); a = ax(zs)
        wood.tube(bend(a, c[i], .25, rng), np.linspace(r0 * .42, .0032, 7), bark, rng, 6, .04)
        e = unit(fib(sub, rng, .05) + rng.normal(0, .22, (sub, 3))); out = unit(d[i] * .7 + UP * .6); e = e[e @ out > -.3]; m = len(e)
        sc = c[i] + e * rad[i] * [1, 1, squash] * rng.uniform(.72, 1.02, (m, 1)); sr = rad[i] * rng.uniform(.22, .50, m)
        for j in range(m):
            wood.tube(np.array([c[i], (c[i] + sc[j]) / 2 + rng.normal(0, .006, 3), sc[j]]), np.array([.0028, .002, .0012]), bark, rng, 4)
        tone = green * (1 + rng.normal(0, .07)) * (1 + np.array([.10, 0, -.06]) * rng.normal(0, .8)) * (.72 if deep[i] else 1)
        n = np.maximum(8, (dens * sr ** 2 / (leaf[0] * leaf[1])).astype(int)); q = np.repeat(np.arange(m), n); N = len(q)
        g = unit(rng.normal(size=(N, 3))); ok = g @ unit(out * .6 + UP * .5) > -.45; g, q = g[ok], q[ok]; N = len(q)
        p = sc[q] + g * sr[q, None] * [1, 1, .8] * rng.uniform(.5, 1.08, (N, 1))
        nrm = unit(g * .8 + UP * .6 + e[q] * .4 + rng.normal(size=(N, 3)) * .5)
        fresh = np.clip((p[:, 2] - cz) / Rz * .5 + .35 + rng.normal(0, .3, N), 0, 1)[:, None]
        col = tone * (1 + (warm - 1) * fresh) * rng.uniform(.86, 1.14, (N, 1)) * np.clip(.62 + .5 * (p[:, 2:] - base) / (cz + Rz - base), .55, 1.1) * crevice(p, i, c, rad)
        leaves(green_, rng, p, nrm, *leaf, col, unit(p - c[i]) * .95 + g * .38 + unit(p - [0, 0, cz - .1]) * .4)
    return wood, green_


def black_pine(rng):
    wood, green = Shape(), Shape(); H, zb, bark = .965, .23, (.10, .076, .058)
    ax = trunk(wood, rng, H, .021, .003, bark, .012, 16, .35); z = zb; P, A, C = [], [], []
    while z < .93:
        t = (z - zb) / (H - zb); n = int(rng.integers(4, 7)); a0 = rng.uniform(0, 6.283)
        for j in range(n):
            a = a0 + j * 6.283 / n + rng.normal(0, .22); L = (.335 * (1 - t) ** .78 * rng.uniform(.6, 1.12) + .03) * (.72 if t < .1 else 1)
            s = np.linspace(0, 1, 8); rise = -.02 + .62 * t + rng.normal(0, .07); u = np.array([math.cos(a), math.sin(a), 0])
            p = ax(z + rng.normal(0, .008)) + u * (L * s)[:, None] + UP * (L * (rise * s - .16 * np.sin(math.pi * s) + .2 * s ** 2))[:, None]; p[1:] += rng.normal(0, .004, (7, 3))
            wood.tube(p, np.linspace(.0062 * (1 - .55 * t), .0016, 8), bark, rng, 5)
            for q in np.linspace(.34, 1, int(3 + L * 20)):
                b = np.array([np.interp(q, s, p[:, k]) for k in range(3)])
                for side in ((-1, 1) if q < .97 else (0,)):
                    g = unit(u * math.cos(side * 1.0) + np.cross(UP, u) * math.sin(side * 1.0) + UP * rng.uniform(.12, .42)); l = min(.11, (L * (1 - q) * .5 + .032) * rng.uniform(.75, 1.2))
                    if side: wood.tube(np.array([b, b + g * l * .55, b + g * l + UP * l * .12]), np.array([.0022, .0016, .001]), bark, rng, 4)
                    m = max(1, int(round(l / .021)))
                    for i in range(m):
                        w = 1 - i / m * .72
                        P.append(b + g * l * w + UP * l * .12 * w + rng.normal(0, .003, 3)); A.append(unit(g * .75 + UP * .75)); C.append((.72 + .42 * w * q) * rng.uniform(.82, 1.18) * (.7 + .35 * t))
        z += rng.uniform(.052, .072) * (1 - .25 * t)
    for i in range(16):
        P.append(ax(H - .002 * i) + rng.normal(0, .006, 3)); A.append(unit(UP + rng.normal(0, .35, 3))); C.append(1.1)
    P, A, C = np.array(P), np.array(A), np.array(C)
    tufts(green, rng, P, A, 30, .025, .0030, np.array([.037, .070, .039]) * C[:, None] * (1 + np.array([.12, .02, -.08]) * rng.normal(0, .7, (len(P), 1))), unit(P * [1, 1, 0]) * .55 + A * .4 + UP * .75)
    return wood, green


def stone_pine(rng):
    wood, green = Shape(), Shape(); bark = (.15, .085, .055); ax = trunk(wood, rng, .62, .021, .010, bark, .03, 12, .4)
    n = 19; d = fib(n, rng, .05, .02, 1.); rad = rng.uniform(.085, .135, n); R = .385 * (1 + rng.normal(0, .1, n))
    c = ax(.60) * [.5, .5, 0] + [0, 0, .625] + d * np.column_stack([R, R, .285 * (1 + rng.normal(0, .1, n))]) - d * rad[:, None] * .8; P, A, C, F, own = [], [], [], [], []
    for i in range(n):
        a = ax(np.clip(.60 - .30 * np.hypot(*c[i, :2]) / .385 + rng.normal(0, .02), .33, .61))
        wood.tube(bend(a, c[i] - [0, 0, rad[i] * .35], .3, rng, 8, .010), np.linspace(.0095, .003, 8), bark, rng, 6, .04)
        e = fib(34, rng, .05, -.25, 1.); m = len(e); sc = c[i] + e * rad[i] * [1.1, 1.1, .62] * rng.uniform(.7, 1.03, (m, 1)); f = rng.normal(0, .07)
        for j in range(m):
            wood.tube(np.array([c[i] - [0, 0, rad[i] * .3], (c[i] + sc[j]) / 2, sc[j]]), np.array([.003, .002, .0012]), bark, rng, 4)
            k = 11; g = unit(e[j] * .7 + UP * .7 + rng.normal(size=(k, 3)) * .5)
            own.append(np.full(k, i)); P.append(sc[j] + g * rng.uniform(.0, .026, (k, 1)) + rng.normal(0, .007, (k, 3))); A.append(g); F.append(np.repeat([e[j] * .6 + d[i] * .35 + UP * .7], k, 0)); C.append(np.full(k, (1 + f) * rng.uniform(.8, 1.2) * (.8 + .3 * max(e[j, 2], 0))))
    P, A, C, F = np.vstack(P), np.vstack(A), np.concatenate(C), np.vstack(F); C = C * crevice(P, np.concatenate(own), c, rad * 1.02, .7)[:, 0]
    tufts(green, rng, P, A, 20, .022, .0029, np.array([.058, .094, .032]) * C[:, None] * (1 + np.array([.12, .02, -.08]) * rng.normal(0, .7, (len(P), 1))), F)
    return wood, green


def cut_face(shape, rng, centre, normal, rx, rings=26, sides=64):
    """light wood with growth rings; rx(angle) is the outline"""
    u = unit(np.cross(normal, [.2, 1, .1])); w = np.cross(normal, u); a = np.linspace(0, 2 * math.pi, sides, endpoint=False); s = np.linspace(.02, 1, rings)
    v = centre + (s[:, None, None] * rx(a)[None, :, None]) * (np.cos(a)[None, :, None] * u + np.sin(a)[None, :, None] * w)
    ring = .5 + .5 * np.sin(s * 40 + rng.normal(0, .3)); tone = np.where(s > .95, .45, 1 - .16 * ring * (s > .05))[:, None, None] * rng.uniform(.9, 1.1, (rings, sides, 1))
    c = np.where((s < .55)[:, None, None], np.array([.72, .52, .28]), np.array([.84, .66, .40])) * tone
    i, j = np.meshgrid(np.arange(rings - 1), np.arange(sides), indexing="ij"); j2 = (j + 1) % sides
    shape.add(v.reshape(-1, 3), c.reshape(-1, 3), np.stack([i * sides + j, (i + 1) * sides + j, (i + 1) * sides + j2, i * sides + j2], -1).reshape(-1, 4))
    return v[-1]


def stump(rng):
    wood = Shape(); k = 14; sides = 64; a = np.linspace(0, 2 * math.pi, sides, endpoint=False); lob = 1 + .07 * np.sin(3 * a + 1) + .05 * np.sin(5 * a + 2)
    z = np.linspace(0, .118, k); prof = .066 * (1 + .62 * np.exp(-z / .024)); r = prof[:, None] * (1 + (lob - 1) * (1 + 2.2 * np.exp(-z / .03))[:, None]) * (1 + .035 * np.sin(17 * a) + rng.normal(0, .012, (k, sides)))
    v = np.stack([r * np.cos(a), r * np.sin(a), np.repeat(z[:, None], sides, 1)], -1); i, j = np.meshgrid(np.arange(k - 1), np.arange(sides), indexing="ij"); j2 = (j + 1) % sides
    wood.add(v.reshape(-1, 3), np.array([.33, .235, .15]) * (1 + .28 * np.sin(17 * a))[None, :, None].repeat(k, 0).reshape(-1, 1) * rng.uniform(.75, 1.2, (k * sides, 1)), np.stack([i * sides + j, i * sides + j2, (i + 1) * sides + j2, (i + 1) * sides + j], -1).reshape(-1, 4))
    cut_face(wood, rng, np.array([0, 0, .118]), np.array([0, 0, 1.]), lambda q: np.interp((np.arctan2(-np.sin(q), np.cos(q)) + 0) % (2 * math.pi), a, r[-1], period=2 * math.pi) * 1.0)
    bark = (.34, .245, .155)
    def log(o, d, L, a0, a1):
        d = unit(np.array(d, float)); p = np.array(o, float) + d * np.linspace(-L / 2, L / 2, 9)[:, None]; wood.tube(p, np.linspace(a0, a1, 9), bark, rng, 28, .025)
        for e, q, z in ((p[0], -1, a0), (p[-1], 1, a1)): cut_face(wood, rng, e + d * q * .0006, d * q, lambda w, z=z: np.full(len(w), z), 18, 40)
    log((.13, -.185, .056), (.90, .43, 0), .42, .060, .053)
    log((-.17, .10, .050), (-.35, .62, .70), .10, .056, .054)                      # a short piece that shows its cut side upwards
    n = 1500; a = rng.uniform(0, 6.283, n); q = .06 + np.abs(rng.normal(0, .085, n)); q = q[q < .30]; n = len(q); a = a[:n]                # chips and sawdust
    c = np.column_stack([np.cos(a) * q, np.sin(a) * q, rng.uniform(.002, .006, n)]); u = unit(np.column_stack([rng.normal(size=(n, 2)), np.zeros(n)])); w = np.cross(UP, u); l = rng.uniform(.0025, .0068, (n, 1)); b = l * rng.uniform(.4, .8, (n, 1))
    wood.quads(np.stack([c - u * l - w * b, c + u * l - w * b, c + u * l + w * b, c - u * l + w * b], 1), np.array([.72, .56, .34]) * rng.uniform(.7, 1.1, (n, 1)))
    return wood, Shape()


def models():
    r = lambda s: np.random.default_rng(s)
    return {
        "oak": lambda: broadleaf(r(11), .95, .435, .60, .335, .40, 21, (.110, .160), 30, (.0150, .0108), 4.8, np.array([.057, .097, .026]), np.array([1.34, 1.22, .95]), (.115, .092, .066), .026, .20),
        "beech": lambda: broadleaf(r(24), .98, .335, .585, .37, .66, 26, (.090, .132), 28, (.0140, .0098), 5.0, np.array([.045, .098, .029]), np.array([1.30, 1.24, .95]), (.21, .19, .165), .021, .16, uneven=.07),
        "linden": lambda: broadleaf(r(37), .88, .325, .545, .315, .50, 18, (.092, .140), 26, (.0150, .0112), 4.6, np.array([.092, .150, .037]), np.array([1.26, 1.18, .95]), (.15, .12, .09), .018, .18, uneven=.10),
        "black_pine": lambda: black_pine(r(5)), "stone_pine": lambda: stone_pine(r(8)), "stump": lambda: stump(r(3)),
    }


# ------------------------------------------------------------------ Blender
def blender(work, samples, rows):
    sc = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    pref = bpy.context.preferences.addons["cycles"].preferences; pref.compute_device_type = "METAL"; pref.refresh_devices()
    for d in pref.devices: d.use = d.type == "METAL"
    sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "GPU"; cy.samples = samples; cy.use_adaptive_sampling = False; cy.use_denoising = False
    cy.max_bounces = 7; cy.diffuse_bounces = 4; cy.glossy_bounces = 2; cy.transmission_bounces = 4; cy.sample_clamp_indirect = 4; cy.pixel_filter_type = "BLACKMAN_HARRIS"; cy.filter_width = 1.3
    rd = sc.render; rd.resolution_x, rd.resolution_y, rd.resolution_percentage = CW * SS, CH * SS, 100; rd.film_transparent = True; rd.use_persistent_data = True
    rd.image_settings.file_format = "OPEN_EXR"; rd.image_settings.color_mode = "RGBA"; rd.image_settings.color_depth = "16"

    def material(name, leaf):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); new = t.nodes.new
        col = new("ShaderNodeVertexColor"); col.layer_name = "Col"; out = new("ShaderNodeOutputMaterial"); dif = new("ShaderNodeBsdfDiffuse"); t.links.new(col.outputs[0], dif.inputs[0])
        if leaf:
            at = new("ShaderNodeAttribute"); at.attribute_name = "Face"; tf = new("ShaderNodeVectorTransform"); tf.vector_type = "NORMAL"; tf.convert_from = "OBJECT"; tf.convert_to = "WORLD"; t.links.new(at.outputs["Vector"], tf.inputs[0]); t.links.new(tf.outputs[0], dif.inputs["Normal"])
            pos = new("ShaderNodeNewGeometry"); rel = new("ShaderNodeVectorMath"); rel.operation = "SUBTRACT"; rel.inputs[1].default_value = (0, 0, .58); t.links.new(pos.outputs["Position"], rel.inputs[0])
            dot = new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"; dot.inputs[1].default_value = tuple(unit(GLOW)); t.links.new(rel.outputs[0], dot.inputs[0])
            rng_ = new("ShaderNodeMapRange"); rng_.inputs[1].default_value, rng_.inputs[2].default_value, rng_.inputs[3].default_value, rng_.inputs[4].default_value = -.33, .33, .36, 1.75; t.links.new(dot.outputs["Value"], rng_.inputs[0])
            side = new("ShaderNodeVectorMath"); side.operation = "SCALE"; t.links.new(col.outputs[0], side.inputs[0]); t.links.new(rng_.outputs[0], side.inputs["Scale"]); t.links.new(side.outputs[0], dif.inputs[0])
            hue = new("ShaderNodeMixRGB"); hue.blend_type = "MULTIPLY"; hue.inputs[0].default_value = 1; hue.inputs[2].default_value = (1.25, 1.25, .6, 1); t.links.new(side.outputs[0], hue.inputs[1])
            tr = new("ShaderNodeBsdfTranslucent"); t.links.new(hue.outputs[0], tr.inputs[0]); t.links.new(tf.outputs[0], tr.inputs["Normal"]); mix = new("ShaderNodeMixShader"); mix.inputs[0].default_value = .24; t.links.new(dif.outputs[0], mix.inputs[1]); t.links.new(tr.outputs[0], mix.inputs[2])
            gl = new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = .5; gl.inputs["Color"].default_value = (1, 1, 1, 1); top = new("ShaderNodeMixShader"); top.inputs[0].default_value = .018
            t.links.new(mix.outputs[0], top.inputs[1]); t.links.new(gl.outputs[0], top.inputs[2]); t.links.new(top.outputs[0], out.inputs[0])
        else: t.links.new(dif.outputs[0], out.inputs[0])
        return m
    mats = [material("wood", False), material("leaf", True)]

    def mesh(name, shape, mat, smooth):
        v, c, f = np.vstack(shape.v), np.vstack(shape.c), np.vstack(shape.f); me = bpy.data.meshes.new(name)
        me.vertices.add(len(v)); me.vertices.foreach_set("co", v.astype(np.float32).ravel()); me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel())
        me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 4, dtype=np.int32)); me.polygons.foreach_set("use_smooth", np.full(len(f), smooth)); me.update(calc_edges=True)
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.column_stack([np.clip(c, 0, 1), np.ones(len(c))]).astype(np.float32).ravel())
        if shape.d: a = me.attributes.new("Face", "FLOAT_VECTOR", "POINT"); a.data.foreach_set("vector", np.vstack(shape.d).astype(np.float32).ravel())
        me.materials.append(mat); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

    from mathutils import Vector
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 5.2; sun.data.angle = math.radians(5); sun.data.color = (1, .955, .87); sun.rotation_euler = Vector(SUN).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("sky"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (.66, .80, 1, 1); bg.inputs[1].default_value = .52
    g = Shape(); g.quads(np.array([[[-30, -30, 0], [30, -30, 0], [30, 30, 0], [-30, 30, 0]]], float), np.array([[.13, .135, .075]])); ground = mesh("ground", g, mats[0], False); ground.visible_camera = False
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.type = "ORTHO"; cam.data.sensor_fit = "HORIZONTAL"; cam.data.ortho_scale = 1.0; cam.data.clip_end = 50; sc.collection.objects.link(cam); sc.camera = cam
    built, make = {}, models()
    for r in rows:
        kind, elev = ROWS[r]; t0 = time.time()
        if kind not in built:
            wood, green = make[kind](); wide = max(np.hypot(*np.vstack(x.v)[:, :2].T).max() for x in (wood, green) if x.n)
            for x in (wood, green): x.v = [a * [min(1, .455 / wide), min(1, .455 / wide), 1] for a in x.v]  # stays inside the cell on every side
            built[kind] = [mesh(kind + "_wood", wood, mats[0], True)] + ([mesh(kind + "_leaf", green, mats[1], False)] if green.n else [])
            v = np.vstack(wood.v + green.v); print(f"MODEL {kind}: {sum(len(f) for f in wood.f + green.f)} quads, height {v[:, 2].max():.3f}, radius {np.hypot(v[:, 0], v[:, 1]).max():.3f}", flush=True)
        for k, objs in built.items():
            for o in objs: o.hide_render = k != kind
        e = math.radians(elev); cam.location = (0, -10 * math.cos(e), .5 + 10 * math.sin(e)); cam.rotation_euler = (math.pi / 2 - e, 0, 0)
        strip = np.zeros((CH * SS, CW * SS * COLS, 4), np.float16)
        for k in range(COLS):
            for o in built[kind]: o.rotation_euler = (0, 0, k * math.pi / 8)
            rd.filepath = str(work / "cell.exr"); bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(rd.filepath); px = np.empty(CW * SS * CH * SS * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
            strip[:, k * CW * SS:(k + 1) * CW * SS] = px.reshape(CH * SS, CW * SS, 4)[::-1]
        np.save(work / f"row_{r:02d}.npy", strip); print(f"ROW {r} {kind} {elev}: {time.time() - t0:.1f} s", flush=True)


if bpy:
    a = sys.argv[sys.argv.index("--") + 1:]; W = Path(a[0]); W.mkdir(parents=True, exist_ok=True)
    blender(W, int(a[1]) if len(a) > 1 else 32, [int(x) for x in a[2].split(",")] if len(a) > 2 else range(len(ROWS)))


# ------------------------------------------------------------------ atlas
def half(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def srgb(x):
    return np.where(x <= .0031308, 12.92 * x, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)


def tone(rgb, kind):
    """exposure, a soft shoulder and a little more depth in the shade"""
    x = np.nan_to_num(rgb).astype(np.float64) * EXPOSE[kind]; x = x * (1 + x / 2.2) / (1 + x)
    y = srgb(np.clip(x, 0, 1)); grey = (.3 * y[..., 0] + .59 * y[..., 1] + .11 * y[..., 2])[..., None]
    y = grey + (y - grey) * 1.02; return np.clip(y + .20 * (y - .36) * (1 - np.abs(2 * y - 1)), 0, 1)


EXPOSE = {"oak": 2.05, "beech": 2.05, "linden": 2.4, "black_pine": 2.45, "stone_pine": 2.15, "stump": 1.35}


def filled(rgb, a):
    """colour under the transparent pixels: the average of the nearest leaves, smooth so that it costs few bytes"""
    p = [np.dstack([rgb * a[..., None], a])]
    while min(p[-1].shape[:2]) > 4 and not (p[-1].shape[0] % 2 or p[-1].shape[1] % 2): p.append(half(p[-1]) * 4)
    low = p[-1][..., :3] / np.maximum(p[-1][..., 3:], 1e-6); m = p[-1][..., :3].sum((0, 1)) / max(p[-1][..., 3].sum(), 1e-6); low = np.where(p[-1][..., 3:] > 1e-4, low, m)
    for q in p[-2::-1]:
        up = low.repeat(2, 0).repeat(2, 1); w = np.clip(q[..., 3:] * (4 if q is not p[0] else 1), 0, 1); low = q[..., :3] / np.maximum(q[..., 3:], 1e-6) * w + up * (1 - w) if q is not p[0] else np.where(q[..., 3:] > .02, q[..., :3] / np.maximum(q[..., 3:], 1e-6), up)
    return low


def atlas(work, out):
    from PIL import Image
    big = np.zeros((CH * len(ROWS), CW * COLS, 4), np.float32)
    for r, (kind, elev) in enumerate(ROWS):
        f = work / f"row_{r:02d}.npy"
        if not f.exists(): continue
        s = half(np.load(f).astype(np.float32)); a = np.clip(s[..., 3], 0, 1); rgb = tone(s[..., :3] / np.maximum(a, 1e-4)[..., None], kind)
        for k in range(COLS):
            x = slice(k * CW, (k + 1) * CW); big[r * CH:(r + 1) * CH, x] = np.dstack([filled(rgb[:, x], a[:, x]), a[:, x]])
    out.mkdir(parents=True, exist_ok=True); im = Image.fromarray((big * 255 + .5).astype(np.uint8), "RGBA"); im.save(work / "atlas.png")
    pre = big.copy(); pre[..., :3] *= big[..., 3:]; h = half(pre); hr = np.where(h[..., 3:] > .004, h[..., :3] / np.maximum(h[..., 3:], 1e-6), half(big)[..., :3]); small = Image.fromarray((np.dstack([hr, h[..., 3]]) * 255 + .5).astype(np.uint8), "RGBA")
    for name, pic, q in (("tree_views", im, 86), ("tree_views_s", small, 88)):
        pic.save(out / f"{name}.webp", quality=q, alpha_quality=70, method=6, exact=True); print(name, pic.size, (out / f"{name}.webp").stat().st_size // 1000, "KB")


if not bpy and __name__ == "__main__":
    W = Path(sys.argv[1]); atlas(W, Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / "site/data/hero")
