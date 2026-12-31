"""The felled logs of the charts by year: twelve pieces of oak, beech, chestnut, pine and hornbeam, modelled by rule and
rendered in Blender into one picture (site/data/logs.webp), stacked by site/assets/logs.js.

1. Blender -b --factory-startup -P src/27_logs.py -- WORK 256 [logs]      renders WORK/log_NN.npy (linear light, 256 samples)
2. .venv/bin/python src/27_logs.py WORK                                    tone, sheet, WebP

Units: diameter of a log = 1. Orthographic camera 8 degrees above the horizon; the logs lie level and point away to the right by
16 degrees, so the far end appears .67 to the right and .32 above the cut face. Cell 1.9 x 1.5, centre of the cut face at (.56, .56)."""
import math, sys, time
from pathlib import Path
import numpy as np
try:
    import bpy
except ImportError:
    bpy = None

D, W, H, CX, CY, COLS, SS = 160, 1.9, 1.5, .56, .56, 4, 3       # px per diameter, cell in diameters, place of the face, columns, oversampling
TURN, ELEV, LONG = math.asin(.28), math.asin(.14), 2.4
NU, NV, NR, NB = 1500, 900, 470, 70                             # steps around, along, across the wood, across the bark
rgb = lambda *c: np.where(np.array(c) / 255 <= .04045, np.array(c) / 255 / 12.92, ((np.array(c) / 255 + .055) / 1.055) ** 2.4)
soft = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t

OAK = dict(sap=rgb(226, 198, 152), heart=rgb(196, 151, 100), core=.80, rings=34, late=.34, rays=.060, bark="ridges", around=32, stretch=12, thick=.022, deep=.046, dark=rgb(74, 61, 50), light=rgb(168, 150, 129))
BEECH = dict(sap=rgb(231, 200, 158), heart=rgb(209, 165, 122), core=.42, rings=28, late=.24, rays=.035, bark="smooth", around=9, stretch=1, thick=.022, deep=.022, dark=rgb(112, 100, 84), light=rgb(178, 167, 147))
CHESTNUT = dict(sap=rgb(229, 203, 156), heart=rgb(178, 130, 82), core=.88, rings=22, late=.38, rays=.025, bark="ridges", around=24, stretch=14, thick=.020, deep=.040, dark=rgb(80, 60, 45), light=rgb(168, 140, 111))
PINE = dict(sap=rgb(238, 200, 148), heart=rgb(208, 145, 86), core=.56, rings=25, late=.48, rays=.015, bark="plates", around=21, stretch=2.6, thick=.020, deep=.050, dark=rgb(70, 47, 35), light=rgb(178, 128, 94))
HORNBEAM = dict(sap=rgb(235, 212, 173), heart=rgb(222, 192, 150), core=.5, rings=34, late=.20, rays=.035, bark="smooth", around=9, stretch=1, thick=.020, deep=.020, dark=rgb(100, 89, 74), light=rgb(162, 150, 130), flutes=.005)
# split: width of the main check, checks: number of hairlines, fat: thickness
LOGS = [dict(OAK, seed=1, split=.009, checks=3), dict(BEECH, seed=2, checks=2, lichen=.45, fat=1.02), dict(PINE, seed=3, checks=3, fat=.97), dict(CHESTNUT, seed=4, split=.007, checks=4),
        dict(OAK, seed=5, checks=5, moss=.50, fat=1.03), dict(HORNBEAM, seed=6, checks=2, fat=.96), dict(PINE, seed=7, split=.006, checks=2, bare=(30, 1.05)), dict(BEECH, seed=8, checks=4, heart=rgb(160, 122, 84), core=.44),
        dict(OAK, seed=9, checks=6, heart=rgb(187, 139, 90), stub=(47, .90, .23), fat=1.01), dict(CHESTNUT, seed=10, checks=3, moss=.34, fat=.98), dict(PINE, seed=11, split=.008, checks=3, core=.40, fat=1.03), dict(BEECH, seed=12, checks=2, lichen=.70, fat=.98)]


# ------------------------------------------------------------------ surfaces
def field(rng, shape, fu, fv, power=2.2):
    """smooth random surface, periodic, about fu waves along the first and fv along the second side, mean 0, deviation 1"""
    a, b = np.fft.fftfreq(shape[0], 1 / shape[0])[:, None], np.fft.rfftfreq(shape[1], 1 / shape[1])[None]
    f = np.fft.irfft2(np.fft.rfft2(rng.normal(size=shape)) * (1 + (a / fu) ** 2 + (b / fv) ** 2) ** (-power / 2), shape)
    return (f - f.mean()) / f.std()


def plates(rng, u, v, nu, nv):
    """cracked surface: distance from the joints between irregular plates, u and v in 0..1, periodic in u; also a random number per plate"""
    gu, gv, gr = rng.uniform(.08, .92, (nu, nv + 6)), rng.uniform(.08, .92, (nu, nv + 6)), rng.random((nu, nv + 6))
    x, y = u * nu, np.clip(v * nv, -.9, nv + .9) + 3; i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b, who = np.full(x.shape, 9.), np.full(x.shape, 9.), np.zeros(x.shape)
    for di in range(-2, 3):
        for dj in range(-2, 3):
            p, q = (i + di) % nu, np.clip(j + dj, 0, nv + 5); d = np.hypot(i + di + gu[p, q] - x, j + dj + gv[p, q] - y)
            near = d < a; b = np.where(near, a, np.minimum(b, d)); who = np.where(near, gr[p, q], who); a = np.where(near, d, a)
    return b - a, who


def bark(rng, s):
    """height 0..1 and colour of the bark over (around, along)"""
    u, v = np.meshgrid(np.arange(NU) / NU, np.linspace(0, 1, NV), indexing="ij"); sh = (NU, NV)
    fine, grain, broad = field(rng, sh, 190, 120, 2.6), field(rng, sh, 260, 22, 2.4), field(rng, sh, 3, 2, 3)
    if s["bark"] == "smooth":
        folds = field(rng, sh, 5, 46, 3); warts = soft(1.7, 2.6, field(rng, sh, 42, 30, 3.2))
        blot = field(rng, sh, 16, 12, 2.8); h = np.clip(.5 + .12 * broad + .10 * folds + .045 * fine + .07 * blot + .35 * warts, 0, 1.2); t = np.clip(.50 + .16 * broad + .10 * folds + .10 * fine + .17 * blot - .30 * soft(1.1, 2.3, field(rng, sh, 9, 40, 3)), 0, 1)
        return h, mix(s["dark"], s["light"], t[..., None])
    wu, wv = field(rng, sh, 7, 5, 3), field(rng, sh, 9, 6, 3); nv = max(3, round(s["around"] * LONG / math.pi / s["stretch"]))
    gap, who = plates(rng, u + .007 * wu + .08 * v * (s["bark"] == "ridges") + .0012 * grain, v + .03 * wv, s["around"], nv); gap2, _ = plates(rng, u + .006 * wu + .001 * grain, v + .02 * wv, s["around"] * 2, nv * (4 if s["bark"] == "plates" else 3))
    body, small = soft(.03, .42 if s["bark"] == "ridges" else .26, gap), soft(.0, .30, gap2)
    if s["bark"] == "plates":                                     # pine: flat plates of thin scales
        scale = field(rng, sh, 20, 26, 2.6); step = (np.floor(scale * 1.6 + who * 3) % 3) / 2; h = body * (.60 + .20 * who + .14 * step + .06 * small + .018 * fine)
        t = np.clip(body * (.42 + .30 * who + .24 * step + .10 * fine), 0, 1.1)
    else:
        h = body * (.62 + .26 * who + .10 * small + .018 * fine + .022 * grain); t = np.clip(body * (.46 + .22 * who + .20 * small) + .10 * grain + .06 * fine, 0, 1.1)
    return np.clip(h, 0, 1.15), mix(s["dark"] * .60, s["light"], t[..., None]) * (1 + .08 * broad)[..., None]


def log(s):
    """vertices, colours and faces of the side and of the cut face; the axis runs along +y, the cut face looks to -y"""
    rng = np.random.default_rng(s["seed"] * 77); a = np.arange(NU) / NU * 2 * math.pi; y = np.linspace(0, LONG, NV)
    wave = sum(q * np.cos(k * a + rng.uniform(0, 6.283)) for k, q in ((2, .013), (3, .010), (4, .005), (5, .004))) + s.get("flutes", 0) * np.cos(7 * a + rng.uniform(0, 6.283) + .8 * np.sin(a))
    mean = s["thick"] + s["deep"] * .62; Rw = .5 * s.get("fat", 1) - mean + wave                                      # radius of the wood
    h, col = bark(rng, s); b = s["thick"] + s["deep"] * h; ang, along = np.meshgrid(a, y, indexing="ij")
    around = lambda deg: ((np.degrees(ang) - deg + 180) % 360 - 180) * math.pi / 360                # distance on the bark from a direction, in diameters
    if "moss" in s:
        m = soft(1.15 - 1.5 * s["moss"], 1.75 - 1.5 * s["moss"], field(rng, h.shape, 7, 5, 2.4) * .8 + .9 * np.cos(ang - math.radians(82)) + .4 * (.6 - h)); tuft = field(rng, h.shape, 230, 190, 1.6)
        col = mix(col, mix(rgb(70, 72, 38), rgb(132, 134, 78), np.clip(.5 + .28 * tuft, 0, 1)[..., None]), (m * .80)[..., None]); b = b + m * (.007 + .003 * tuft)
    if "lichen" in s:
        m = soft(1.5 - s["lichen"], 1.75 - s["lichen"], field(rng, h.shape, 12, 9, 2.8)) * (.75 + .25 * soft(-1, 1, field(rng, h.shape, 80, 60, 2))); col = mix(col, rgb(196, 200, 178), (m * .7)[..., None]); b = b + .0015 * m
    if "bare" in s:                                              # bark scraped off, smooth pale wood underneath
        deg, at = s["bare"]; q = np.hypot(around(deg) / .13, (along - at) / .95) + .15 * field(rng, h.shape, 22, 6, 2.6); m = 1 - soft(.94, 1.0, q); rim = np.exp(-((q - 1.0) / .06) ** 2)
        wood = rgb(222, 172, 112) * (1 + .11 * field(rng, h.shape, 170, 5, 2))[..., None]; col = mix(mix(col, rgb(112, 62, 38), (rim * .7)[..., None]), wood, m[..., None]); b = mix(b, .003 + 0 * b, m)
    if "stub" in s: deg, at, size = s["stub"]; b = b + .060 * np.exp(-(np.hypot(around(deg), (along - at) * .75) / (size * .80)) ** 2)          # the bark swells around a branch
    taper = 1 - .035 * y / LONG; bow = .010 * np.sin(y / LONG * math.pi) * rng.choice([-1, 1]); r = Rw[:, None] * taper + b
    side = np.stack([r * np.cos(ang) + bow, along, r * np.sin(ang)], -1); col = col * (1 - .25 * np.exp(-along / .012))[..., None]
    # ---- the cut: rings, heartwood, rays, checks, marks of the saw
    px, pz = rng.uniform(-.075, .075, 2); ex, ez = Rw * np.cos(a) - px, Rw * np.sin(a) - pz; o = np.argsort(np.arctan2(ez, ex)); ea, ed = np.arctan2(ez, ex)[o], np.hypot(ex, ez)[o]
    q = np.concatenate([np.linspace(0, 1, NR), np.linspace(0, 1, NB + 1)[1:] + 1]); inner = np.clip(q, 0, 1)[None]; outer = np.clip(q - 1, 0, 1)[None]
    R = Rw[:, None] * inner + b[:, :1] * outer; X, Z = R * np.cos(a)[:, None], R * np.sin(a)[:, None]; sh = X.shape
    dx, dz = X - px, Z - pz; dist, phi = np.hypot(dx, dz), np.arctan2(dz, dx); edge = np.interp(phi, ea, ed, period=2 * math.pi); t = np.clip(dist / edge, 0, 1)
    # noise in the plane of the cut, so that nothing converges at the centre
    N = 1024; flat = lambda fu, fv, p=2.4: (lambda f: f[((X + .55) / 1.1 * N).astype(int) % N, ((Z + .55) / 1.1 * N).astype(int) % N])(field(rng, (N, N), fu, fv, p))
    n = s["rings"]; width = np.exp(rng.normal(0, .32, n)) * np.linspace(1.35, .75, n); ends = np.append(0, np.cumsum(width) / width.sum()); ends[-1] = 1.2
    w = np.clip(t + (.010 * flat(5, 5, 3) + .0022 * flat(40, 40)) * soft(0, .25, t), 0, 1.1); i = np.clip(np.searchsorted(ends, w, side="right") - 1, 0, n - 1); pos = (w - ends[i]) / (ends[i + 1] - ends[i])
    strong = np.where(rng.random(n) < .28, 2.0, .60) * rng.uniform(.75, 1.25, n); late = soft(.35, .97, pos) ** 1.6 * strong[i]; band = np.interp(np.arange(n), np.arange(0, n + 5, 2.4), rng.normal(0, 1, len(np.arange(0, n + 5, 2.4)))); tone = 1 + (rng.normal(0, .028, n) + .060 * band)[i]
    core = soft(-.020, .020, s["core"] + .020 * flat(4, 4, 3) + .004 * flat(18, 18) - t); wood = mix(s["sap"], s["heart"], core[..., None]) * tone[..., None]
    wood = wood * (1 - s["late"] * late)[..., None] ** np.array([.85, 1.05, 1.35])
    spokes = field(rng, (2048, 64), 420, 2.5, 1.6); wedge = field(rng, (2048, 1), 7, 1, 2.4)[((phi / 6.2832 + .5) * 2047).astype(int), 0]; rays = spokes[((phi / 6.2832 + .5) * 2047).astype(int), (t * 40).astype(int)]; wood = wood * (1 + s["rays"] * rays * soft(.05, .4, t) + .045 * flat(5, 5, 2.6) + .030 * flat(150, 150, 1.2) + .035 * wedge * soft(.1, .8, t))[..., None]
    saw = rng.uniform(-.5, .5) + .9; along_saw = X * math.cos(saw) + Z * math.sin(saw); across = -X * math.sin(saw) + Z * math.cos(saw); line = field(rng, (4096, 1), 210, 1, 1.8)[:, 0] * .55 + field(rng, (4096, 1), 24, 1, 3)[:, 0] * .6
    mark = line[(((along_saw + .22 * across ** 2) + .6) / 1.3 * 4095).astype(int)] * (.7 + .3 * flat(3, 3, 3)); wood = wood * (1 + .026 * mark)[..., None]; rise = .0013 * mark
    first, many = rng.uniform(0, 6.283), s["checks"] + 1
    for k in range(many):                                        # checks run out from the pith, most of them hairlines
        wide = s.get("split", .0035) if k == 0 else rng.uniform(.0018, .0036); reach = rng.uniform(.70, .96) if k == 0 else rng.uniform(.25, .75); c = first + (k * 6.283 / many + rng.normal(0, .55) if k else 0)
        jag = field(rng, (512, 1), 5, 1, 2.4)[:, 0]; path = c + .045 * jag[(t * 511).astype(int)]; off = np.abs(dist * np.sin(phi - path)); ahead = np.cos(phi - path) > 0
        gape = wide * np.clip(np.sin(np.clip(t / reach, 0, 1) ** .7 * math.pi), 0, 1) ** .6; m = np.where(ahead & (t < reach), 1 - soft(.4, 1.0, off / np.maximum(gape, 1e-5)), 0); wood = wood * (1 - .72 * m)[..., None]; rise = rise - .030 * m
    wood = wood * (1 - .42 * np.exp(-(dist / .013) ** 2) - .10 * soft(.86, 1, t))[..., None]                # pith, moist edge
    skin = mix(rgb(142, 92, 60), s["dark"] * .9, soft(.12, .75, outer)[..., None]) * (1 + .20 * flat(120, 120, 1.6))[..., None]; line_ = np.exp(-((q[None] - 1.0) / .10) ** 2)
    face = np.where((q > 1)[None, :, None], skin, wood * (1 - .38 * soft(.985, 1, inner))[..., None]); face = face * (1 - .10 * soft(-.1, .55, -Z / .5 * .8 + X / .5 * .35))[..., None]
    rise = rise * (q <= 1)[None] - .004 * outer * (1 + .8 * flat(60, 60, 2)); cut = np.stack([X + bow[0], -rise, Z], -1)
    ids = lambda m0, n0, base: (lambda I, J: np.stack([base + I * n0 + J, base + ((I + 1) % m0) * n0 + J, base + ((I + 1) % m0) * n0 + J + 1, base + I * n0 + J + 1], -1).reshape(-1, 4))(*np.meshgrid(np.arange(m0), np.arange(n0 - 1), indexing="ij"))
    parts = [(side.reshape(-1, 3), col.reshape(-1, 3), ids(NU, NV, 0)), (cut.reshape(-1, 3), face.reshape(-1, 3), ids(NU, sh[1], 0)[:, ::-1])]
    if "stub" in s:
        out = np.array([math.cos(math.radians(deg)), 0, math.sin(math.radians(deg))]); e = .74 * out - np.array([0, .67, 0]); f = -e; x = np.cross(f, [0, 0, 1.]); x /= np.linalg.norm(x); M = np.stack([x, f, np.cross(x, f)]); C = out * .49 + [0, at, 0] + e * .085
        small = {**{k: v for k, v in s.items() if k not in ("stub", "moss", "lichen", "split")}, "seed": s["seed"] + 50, "thick": .045, "deep": .05, "rings": 8, "core": .3, "sap": s["sap"] * .74, "heart": s["heart"] * .62}
        parts += [(C + size * v @ M, c, i) for v, c, i in log(small)]
    return parts


# ------------------------------------------------------------------ Blender
def blender(work, samples, which):
    from mathutils import Vector
    sc = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    pref = bpy.context.preferences.addons["cycles"].preferences; pref.compute_device_type = "METAL"; pref.refresh_devices()
    for d in pref.devices: d.use = d.type == "METAL"
    sc.render.engine = "CYCLES"; cy = sc.cycles; cy.device = "GPU"; cy.samples = samples; cy.use_adaptive_sampling = False; cy.use_denoising = False; cy.max_bounces = 6; cy.diffuse_bounces = 4; cy.sample_clamp_indirect = 4; cy.pixel_filter_type = "BLACKMAN_HARRIS"; cy.filter_width = 1.2
    rd = sc.render; rd.resolution_x, rd.resolution_y, rd.resolution_percentage = round(W * D) * SS, round(H * D) * SS, 100; rd.film_transparent = True; rd.image_settings.file_format = "OPEN_EXR"; rd.image_settings.color_mode = "RGBA"; rd.image_settings.color_depth = "16"

    def material(name, rough, shine):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; c = t.nodes.new("ShaderNodeVertexColor"); c.layer_name = "Col"; t.links.new(c.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = rough; b.inputs["Specular IOR Level"].default_value = shine; return m
    skin, cut = material("bark", .85, .22), material("cut", .62, .30)

    def mesh(name, v, c, f, mat):
        me = bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set("co", v.astype(np.float32).ravel()); me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel())
        me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 4, dtype=np.int32)); me.polygons.foreach_set("use_smooth", np.ones(len(f), bool)); me.update(calc_edges=True)
        a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.column_stack([np.clip(c, 0, 1), np.ones(len(c))]).astype(np.float32).ravel()); me.materials.append(mat)
        o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.rotation_euler = (0, 0, -TURN); return o

    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 4.3; sun.data.angle = math.radians(6); sun.data.color = (1, .955, .88); sun.rotation_euler = Vector((-.60, -.46, .66)).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("sky"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (.74, .85, 1, 1); bg.inputs[1].default_value = .72
    # what lies below takes the light away from the lower side: two logs and the ground, both invisible
    a = np.linspace(0, 2 * math.pi, 97); g = np.array([[-20, -20, -1.37], [20, -20, -1.37], [20, 20, -1.37], [-20, 20, -1.37]], float); hide = [mesh("ground", g, np.full((4, 3), .22), np.array([[0, 1, 2, 3]]), skin)]
    for x in (-.5, .5):
        v = np.concatenate([np.stack([x + .485 * np.cos(a), np.full(97, y), -.866 + .485 * np.sin(a)], -1) for y in (.0, LONG)]); i = np.arange(96); hide.append(mesh("below", v, np.full((len(v), 3), .20), np.stack([i, i + 1, i + 98, i + 97], -1), skin))
    for o in hide: o.visible_camera = False
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.type = "ORTHO"; cam.data.sensor_fit = "HORIZONTAL"; cam.data.ortho_scale = W; cam.data.clip_end = 50; sc.collection.objects.link(cam); sc.camera = cam
    dx, dz = W / 2 - CX, H / 2 - CY; up = np.array([0, math.sin(ELEV), math.cos(ELEV)]); back = np.array([0, -math.cos(ELEV), math.sin(ELEV)]); cam.location = np.array([dx, 0, 0]) + up * dz + back * 12; cam.rotation_euler = (math.pi / 2 - ELEV, 0, 0)
    for k in which:
        t0 = time.time(); parts = log(LOGS[k]); t1 = time.time(); both = [mesh("part", *q, cut if i % 2 else skin) for i, q in enumerate(parts)]; rd.filepath = str(work / "cell.exr"); bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(rd.filepath); px = np.empty(rd.resolution_x * rd.resolution_y * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); np.save(work / f"log_{k:02d}.npy", px.reshape(rd.resolution_y, rd.resolution_x, 4)[::-1].astype(np.float16))
        for o in both: me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
        print(f"LOG {k}: model {t1 - t0:.1f} s, render {time.time() - t1:.1f} s", flush=True)


# ------------------------------------------------------------------ sheet
def sheet(work, out):
    from PIL import Image
    from scipy import ndimage as nd
    cw, ch = round(W * D), round(H * D); big = np.zeros((math.ceil(len(LOGS) / COLS) * ch, COLS * cw, 4), np.float32)
    for k in range(len(LOGS)):
        f = work / f"log_{k:02d}.npy"
        if not f.exists(): continue
        s = np.nan_to_num(np.load(f).astype(np.float32)).reshape(ch, SS, cw, SS, 4).mean((1, 3)); a = np.clip(s[..., 3], 0, 1); x = s[..., :3] / np.maximum(a, 1e-4)[..., None] * .96
        x = x * (1 + x / 2.6) / (1 + x * .62); y = np.where(x <= .0031308, 12.92 * x, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055); y = np.clip(y, 0, 1); y = np.clip(y + .10 * (y - .45) * (1 - np.abs(2 * y - 1)), 0, 1)
        i = nd.distance_transform_edt(a < .6, return_distances=False, return_indices=True); y = np.where((a < .6)[..., None], y[i[0], i[1]], y); r, c = divmod(k, COLS); big[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] = np.dstack([y, a])
        e = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]).max()
        if e > 0: print("log", k, "touches the border of its cell", e)
    im = Image.fromarray((big * 255 + .5).astype(np.uint8)); im.save(work / "logs.png"); im.save(out, quality=88, alpha_quality=85, method=6, exact=True); print(out.name, im.size, out.stat().st_size // 1000, "KB")


if __name__ == "__main__":
    if bpy:
        a = sys.argv[sys.argv.index("--") + 1:]; P = Path(a[0]); P.mkdir(parents=True, exist_ok=True); blender(P, int(a[1]) if len(a) > 1 else 64, [int(x) for x in a[2].split(",")] if len(a) > 2 else range(len(LOGS)))
    else:
        P = Path(sys.argv[1]); sheet(P, Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[1] / "site/data/logs.webp")
