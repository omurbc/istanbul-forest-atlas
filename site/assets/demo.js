/* The GeoChatBot section of the landing page as a small working scene. A rectangle is drawn on the map, the satellite picture inside
   it runs from 2013 to 2026, the lost trees fly out as logs, and a question sorts the logs by what covers the ground today.
   The visitor can draw a rectangle too; the first real input ends the demonstration. Every figure is counted from
   data/hero/demo.bin (src/31_demo_data.py). Until the data are there, and if anything fails, a picture of the map stands in its place. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), coarse = matchMedia("(pointer: coarse)"), few = matchMedia("(max-width: 699px)");
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, part = (t, a, b) => clamp((t - a) / (b - a));
  const soft = (t) => t * t * (3 - 2 * t), land = (t) => 1 - (1 - t) ** 2.4;
  /* Seconds, one thing at a time: the map alone; the cursor appears, holds, lets go; the years run and the figure counts; the question is typed and sent;
     the answer; the logs are sorted; a rest to read; the scene fades */
  const T = { seen: .8, grab: 1.4, drop: 2.6, run: 2.9, ran: 6.1, ask: 7.6, type: 8.2, typed: 9.2, sent: 9.7, said: 10.1, sort: 10.5, sorted: 12.4, fade: 16.9, end: 17.6 };
  const FLY = .8, YEARS = 14, OTHER = 6;
  let P = null, map = null, box = null, parts = null, view = null, from = null, time = 0, last = 0, frame = 0, seen = false, own = false, still = false, rounds = 0;

  /* --------------------------------------------------------------- data */
  const REV = new URL(document.currentScript.src).search; // new files with every version: browsers keep data for a day
  const get = (name) => fetch(`data/hero/${name}${REV}`).then((r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r; });
  const bitmap = async (name) => createImageBitmap(await (await get(name)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  function sheet(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  async function load() {
    const [m, v] = await Promise.all([get("demo.json").then((r) => r.json()), get("demo.bin").then((r) => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())]);
    map = { ...m, v: new Uint8Array(v), pics: [] };
    await GeoLogs.ready;
    // the summers inside the rectangle, on the grid of the map; phones take four of them
    const all = Array.from({ length: YEARS }, (_, i) => i), take = few.matches ? [0, 3, 5, 13] : all;
    await Promise.all(take.map(async (i) => {
      const src = await bitmap(`air_${2013 + i}.webp`), s = sheet(map.w, map.h), q = s.getContext("2d");
      q.imageSmoothingQuality = "high"; q.setTransform(...map.air); q.drawImage(src, 0, 0); src.close();
      map.pics[i] = s;
    }));
    map.take = take;
  }
  /* A picture of the map at twice its size (on phones at its size) with soft outlines instead of pixel steps: every point mixes the colours of the 3 x 3 pixels
     around it (quadratic B-spline). pick gives the colour of a value of the map, or 0. */
  let gl = null, glUse = null;
  function soften(pick) {
    const k = few.matches ? 1 : 2, out = sheet(k * map.w, k * map.h), g = out.getContext("2d");
    if (!gl) {
      gl = sheet(out.width, out.height).getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
      if (gl) {
        const p = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, `#version 300 es
          out vec2 vP; void main() { vP = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(vP * 2. - 1., 0., 1.); }`], [gl.FRAGMENT_SHADER, `#version 300 es
          precision highp float; uniform sampler2D uMap; uniform vec4 uCol[80]; in vec2 vP; out vec4 o;
          void main() {
            ivec2 size = textureSize(uMap, 0); vec2 q = vec2(vP.x, 1. - vP.y) * vec2(size), t = fract(q) - .5; ivec2 i = ivec2(floor(q)); vec4 s = vec4(0.);
            vec3 wx = vec3(.5 * (.5 - t.x) * (.5 - t.x), .75 - t.x * t.x, .5 * (.5 + t.x) * (.5 + t.x)), wy = vec3(.5 * (.5 - t.y) * (.5 - t.y), .75 - t.y * t.y, .5 * (.5 + t.y) * (.5 + t.y));
            for (int j = 0; j < 9; j++) { ivec2 d = ivec2(j % 3, j / 3); s += uCol[int(texelFetch(uMap, clamp(i + d - 1, ivec2(0), size - 1), 0).r * 255. + .5)] * wx[d.x] * wy[d.y]; }
            o = s.a > 0. ? vec4(s.rgb / s.a, 1.) * smoothstep(.3, .56, s.a) : vec4(0.);
          }`]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
        gl.linkProgram(p); gl.useProgram(p); glUse = gl.getUniformLocation(p, "uCol");
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, map.w, map.h, 0, gl.RED, gl.UNSIGNED_BYTE, map.v);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      }
    }
    if (gl) {
      const c = new Float32Array(320);
      for (let v = 0; v < 80; v++) { const n = pick(v); if (n) c.set([(n & 255) / 255, ((n >> 8) & 255) / 255, ((n >> 16) & 255) / 255, 1], 4 * v); }
      gl.viewport(0, 0, out.width, out.height); gl.uniform4fv(glUse, c); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      g.drawImage(gl.canvas, 0, 0);
      return out;
    }
    const c = sheet(map.w, map.h), im = c.getContext("2d").createImageData(map.w, map.h), px = new Uint32Array(im.data.buffer);
    for (let i = 0; i < px.length; i++) px[i] = pick(map.v[i]);
    c.getContext("2d").putImageData(im, 0, 0); g.drawImage(c, 0, 0, out.width, out.height);
    return out;
  }
  /* The land in light colours, and the lost pixels once by year and once by today's class */
  function paint() {
    const css = getComputedStyle(root), rgb = (c) => { const n = parseInt(c.trim().slice(1), 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; };
    const ground = (P.dark ? ["#0d171d", "#1b221e", "#24392d"] : ["#c3d6e0", "#eef1ec", "#b4cfbb"]).map(rgb);
    const year = Array.from({ length: 12 }, (_, i) => rgb(css.getPropertyValue(`--y${2014 + i}`))), kind = Array.from({ length: 6 }, (_, k) => rgb(css.getPropertyValue(`--k${k}`)));
    map.base = soften(() => ground[1]);
    const g = map.base.getContext("2d"), pic = map.pics[map.take.at(-1)], all = [0, 0, map.base.width, map.base.height]; // the land carries the texture of the satellite picture
    g.drawImage(soften((v) => (v > 1 ? ground[2] : 0)), 0, 0);
    g.filter = `grayscale(1) contrast(${P.dark ? 1.25 : 1.1}) brightness(${P.dark ? 1.1 : 1.9})`; g.globalCompositeOperation = P.dark ? "screen" : "multiply"; g.globalAlpha = P.dark ? .22 : .42; g.drawImage(pic, ...all);
    g.filter = "none"; g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.drawImage(soften((v) => (v ? 0 : ground[0])), 0, 0);
    map.year = soften((v) => (v > 2 ? year[Math.floor((v - 3) / 6)] : 0));
    map.kind = soften((v) => (v > 2 ? kind[(v - 3) % 6] : 0));
    if (gl) { gl.getExtension("WEBGL_lose_context")?.loseContext(); gl = null; } // its memory is needed elsewhere
  }

  /* Hectares in a rectangle, and the logs they make */
  function count([x0, y0, x1, y1]) {
    const by = Array.from({ length: 12 }, () => []), kinds = [0, 0, 0, 0, 0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = map.v[y * map.w + x] - 3; if (v >= 0) { by[Math.floor(v / 6)].push(y * map.w + x); kinds[v % 6]++; } }
    const px = by.flat(), ha = px.length * .09, unit = ha >= 450 ? 100 : ha >= 45 ? 10 : 1, n = ha ? Math.max(1, Math.round(ha / unit)) : 0;
    // five heaps at most: the smallest classes stand together
    const rank = kinds.map((k, i) => [k, i]).filter(([k]) => k).sort((a, b) => b[0] - a[0]), few = rank.length > 5 ? rank.slice(4).map(([, i]) => i) : [], heaps = kinds.map((k, i) => (few.includes(i) ? 0 : k));
    heaps[OTHER] = few.reduce((s, i) => s + kinds[i], 0);
    const each = heaps.map((k) => (k * n) / Math.max(1, px.length)), logs = each.map(Math.floor);
    each.map((e, k) => [e - logs[k], k]).sort((a, b) => b[0] - a[0]).slice(0, n - logs.reduce((a, b) => a + b, 0)).forEach(([, k]) => logs[k]++);
    const upto = []; by.reduce((s, l, i) => (upto[i] = s + l.length * .09), 0);
    const starts = Array.from({ length: n }, (_, i) => { const j = Math.floor(((i + .5) / n) * px.length); let y = 0; while (upto[y] / .09 <= j) y++; return { x: px[j] % map.w, y: Math.floor(px[j] / map.w), year: 2014 + y }; });
    return { ha, unit, n, upto, starts, share: heaps.map((k) => (100 * k) / Math.max(1, px.length)), logs };
  }
  /* The map shows about 2,000 ha of lost trees as 2,000 ha, not as 1,998 */
  const near = (ha, of = ha) => (of >= 1000 ? Math.round(ha / 10) * 10 : of >= 10 ? Math.round(ha) : Math.round(ha * 10) / 10);
  /* Hectares lost up to the time t; the logs of a year leave while its loss is counted */
  const lost = (t) => { const u = 13 * part(t, T.run, T.ran), k = Math.min(11, Math.floor(u)); return lerp(k ? parts.upto[k - 1] : 0, parts.upto[k], Math.min(1, u - k)); };

  /* ------------------------------------------------------------- places */
  function layout() {
    const stage = $("#demo"), pane = $("#dm-map"), c = pane.querySelector("canvas"), fly = $("#dm-fly"), yard = $("#dm-yard"), dpr = Math.min(2, devicePixelRatio || 1);
    const r = stage.getBoundingClientRect(), m = pane.getBoundingClientRect(), y = yard.getBoundingClientRect(), w = pane.clientWidth, h = pane.clientHeight;
    const z = Math.max(w < 620 ? w / 620 : 1, w / map.w, h / map.h), b = map.box;
    view = { dpr, w, h, z, ox: clamp((b[0] + b[2]) / 2 - w / z / 2, 0, map.w - w / z), oy: clamp((b[1] + b[3]) / 2 - h / z / 2 + (w < 620 ? 44 : 14), 0, map.h - h / z), mx: m.left - r.left, my: m.top - r.top, yx: y.left - r.left, yy: y.top - r.top, yw: y.width, yh: y.height, W: r.width, H: r.height };
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    fly.width = Math.round(r.width * dpr); fly.height = Math.round(r.height * dpr);
    heap();
  }
  /* Where every log lies: first in one heap, then in one heap per class */
  function heap() {
    if (!parts || !view) return;
    const { yw, yh, yx, yy } = view, foot = 48, floor = yy + yh - foot, order = parts.logs.map((n, k) => [n, k]).filter(([n]) => n).sort((a, b) => b[0] - a[0] || (a[1] === OTHER) - (b[1] === OTHER) || parts.share[b[1]] - parts.share[a[1]]);
    const size = (fits) => { let d = 42; while (d > 6 && !fits(d)) d -= .5; return d; };
    // the heap is as large as its place allows; a little narrower if the logs grow by it
    const broadest = clamp(Math.round(Math.sqrt(parts.n * 2.2)), 3, 9), [d1, wide] = [broadest, broadest - 1, broadest - 2].filter((w) => w > 2).map((w) => [size((d) => { const s = GeoLogs.size(parts.n, d, w); return s.w <= yw && s.h <= yh - foot; }), w]).reduce((a, b) => (b[0] > a[0] ? b : a));
    const w1 = GeoLogs.size(parts.n, d1, wide).w, one = GeoLogs.spots(parts.n, d1, { wide, seed: 5 });
    // a class with more than three logs stands three wide, the others two, and each gets the room that it needs
    const broad = order.map(([n]) => (n > 3 ? 3 : 2)), room = (d) => Array.from({ length: Math.max(3, order.length) }, (_, i) => GeoLogs.size(9, d, broad[i] || 2).w + 4), all = (l) => l.reduce((a, b) => a + b, 0);
    const d2 = Math.min(d1, size((d) => all(room(d)) <= yw && order.every(([n], i) => GeoLogs.size(n, d, broad[i]).h <= yh - foot - 24))), need = room(d2), cells = need.map((w) => w + (yw - all(need)) / need.length);
    const two = order.flatMap(([n, k], i) => GeoLogs.spots(n, d2, { wide: broad[i], seed: k + 2 }).map((s) => ({ ...s, x: yx + all(cells.slice(0, i)) + (cells[i] - GeoLogs.size(n, d2, broad[i]).w) / 2 + s.x, y: floor - s.y })));
    parts.items = parts.starts.map((s, i) => ({ s, a: { ...one[i], x: yx + (yw - w1) / 2 + one[i].x, y: floor - one[i].y, d: d1 }, b: { ...two[i], d: d2 }, leave: T.run + ((s.year - 2013 - .5) / 13) * (T.ran - T.run) + ((i * 7) % 5) * .045 }));
    // the last ones to arrive are the first ones to leave
    parts.items.forEach((q, i) => { q.go = T.sort + ((parts.n - 1 - i) / parts.n) * 1; });
    $("#dm-cls").replaceChildren(...order.map(([n, k], i) => P.h("li", { style: `--c:${k === OTHER ? "#8d9a92" : k ? P.classColor(k) : "#7fb08f"};--up:${Math.round(GeoLogs.size(n, d2, broad[i]).h)}px` }, P.h("b", { class: "num" }, P.pc(parts.share[k], P.lang, 0)), P.h("span", {}, k === OTHER ? P.say("Other", "Diğer") : k ? P.SHORT[P.lang][k] : P.say("Thinned forest", "Seyrelen orman")))));
    $("#dm-cls").style.gridTemplateColumns = cells.map((w) => `${w.toFixed(1)}px`).join(" ");
  }
  const most = () => { const s = parts.share.slice(0, 6); return s.indexOf(Math.max(...s)); };
  function choose(b) { box = b; parts = count(b); if (view) heap(); }
  const ll = (x, y) => { const R = 6378137, f = 180 / Math.PI; return [((map.x + x * map.res) / R) * f, (2 * Math.atan(Math.exp((map.y - y * map.res) / R)) - Math.PI / 2) * f]; };
  const bounds = (b) => { const [w, n] = ll(b[0], b[1]), [e, s] = ll(b[2], b[3]); return [w, s, e, n].map((v) => v.toFixed(5)).join(); };
  const km = (px) => P.num(px * .03, P.lang, px * .03 < 10 ? 1 : 0), measured = (b) => `${km(b[2] - b[0])} × ${km(b[3] - b[1])} km`;

  /* -------------------------------------------------------------- words */
  let written = "", counted = -1;
  /* The large number, "3.620" in #dm-fig and "ha" in #dm-ha, or "%41" alone. full, the text it ends with, holds the room, so nothing moves while it counts */
  function large(text, full = text) {
    const [figure, unit = ""] = text.split("\u00a0"), e = $("#dm-fig");
    const room = full.split("\u00a0")[0]; GeoDots.set(e, figure.padStart(room.length, " "), room); $("#dm-ha").textContent = unit;
  }
  function write(t) {
    const asked = t < T.drop ? 0 : t < T.sent ? 1 : 2, said = t < T.run ? 0 : t < T.said ? 1 : 2, gone = t >= T.fade, share = said === 2 && parts.n > 0, tr = P.lang === "tr";
    const stage = !parts.n || gone ? 0 : t >= T.sort + 1.2 ? 2 : t > T.run + .6 ? 1 : 0, big = said && !gone && !(parts.n && said === 1 && t >= T.said - .2) ? 1 : 0; // the area fades out before the share comes
    const typed = t > T.type && t < T.sent && !own ? P.say("What replaced the trees?", "Yerine ne geldi?").slice(0, Math.ceil(part(t, T.type, T.typed) * 24)) : "", key = [asked, said, gone, stage, big, typed, P.lang].join();
    if (key !== written) {
      written = key; counted = -1; phrase(asked, said, stage, typed, tr);
      if (share) large(P.pc(parts.share[most()], P.lang, 0));
      $("#demo").dataset.big = big; $("#demo").toggleAttribute("data-gone", gone);
    }
    // the running area, twelve times a second at most: two short texts change and nothing else
    const sum = !said || share ? -1 : near(t < T.ran ? lost(Math.floor(t * 12) / 12) : parts.ha, parts.ha);
    if (sum !== counted) { counted = sum; const now = P.ha(sum, P.lang); if (sum >= 0) { large(now, P.ha(near(parts.ha), P.lang)); if (parts.n) $("#dm-a b").textContent = now; } }
  }
  function phrase(asked, said, stage, typed, tr) {
    const q = $("#dm-q"), a = $("#dm-a"), top = most(), b = (x) => P.h("b", {}, x);
    q.textContent = asked === 0 ? "" : asked === 1 ? `${P.say("Selected area", "Seçilen alan")}: ${measured(box)}` : P.say("What replaced the trees?", "Yerine ne geldi?");
    a.replaceChildren(...(said === 0 ? [P.say("Draw an area on the map.", "Haritada bir alan çiz.")] : !parts.n ? [P.say("No permanent loss of trees here.", "Bu alanda kalıcı orman kaybı yok.")]
      : said === 1 ? (tr ? ["Bu alandaki kalıcı orman kaybı ", b(""), "."] : [b(""), " of trees were lost here."])
      : tr ? [`${P.num(near(parts.ha), "tr")} hektarlık kaybın `, b(P.pcs(parts.share[top], 0)), ` 2026'da ${["seyrelen orman", "çalı ve çayır", "tarım alanı", "yapılaşmış alan", "çıplak alan ya da maden ocağı", "su"][top]}.`] : [b(`${P.pc(parts.share[top], "en", 0)} of the ${P.ha(near(parts.ha), "en")}`), ` is ${["thinned forest", "shrub and grass", "cropland", "built-up land", "bare ground or quarry", "water"][top]} in 2026.`]));
    $("#dm-unit").textContent = parts.n ? P.say(`One log stands for ${parts.unit} ha.`, `Her tomruk ${parts.unit} hektarı temsil eder.`) : "";
    $("#demo").dataset.stage = stage;
    $("#q").placeholder = typed || P.say("Ask about a place or a year", "Bir yer ya da yıl sor");
    $("#ask").classList.toggle("typed", !!typed);
  }

  /* ------------------------------------------------------------ pictures */
  const rect = (t) => { // the rectangle of the demonstration at the time t
    const f = soft(part(t, T.grab + .1, T.drop - .1));
    return own || t >= T.drop ? box : f > 0 ? [box[0], box[1], lerp(box[0], box[2], f), lerp(box[1], box[3], f)] : null;
  };
  function drawMap(t) {
    const g = $("#dm-map canvas").getContext("2d"), { dpr, z, ox, oy, w, h } = view, k = dpr * z, r = own === "draw" ? from.r : rect(t), gone = own ? 0 : part(t, T.fade, T.end);
    g.setTransform(k, 0, 0, k, -ox * k, -oy * k);
    g.imageSmoothingQuality = "high";
    g.globalAlpha = 1; g.drawImage(map.base, 0, 0, map.w, map.h);
    g.globalAlpha = r ? lerp(.5, 1, gone) : 1; g.drawImage(map.year, 0, 0, map.w, map.h);
    g.globalAlpha = 1; if (w >= 620) names(g, z);
    if (!r) return;
    const [x0, y0, x1, y1] = r, on = 1 - gone, year = clamp(13 * part(t, T.run, T.ran), 0, 13);
    g.save();
    g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
    // two neighbouring summers are blended
    const a = [...map.take].reverse().find((i) => i <= year + 1e-6), b = map.take.find((i) => i > year + 1e-6);
    g.globalAlpha = on; g.drawImage(map.pics[a], 0, 0);
    if (b !== undefined && year > a) { g.globalAlpha = on * soft((year - a) / (b - a)); g.drawImage(map.pics[b], 0, 0); }
    const wipe = soft(part(t, T.sort, T.sorted - .3));
    if (wipe > 0) { g.beginPath(); g.rect(x0, y0, (x1 - x0) * wipe, y1 - y0); g.clip(); g.globalAlpha = on * .86; g.drawImage(map.kind, 0, 0, map.w, map.h); }
    g.restore();
    // outline, size and year, in CSS pixels
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = on;
    const [px, py, qx, qy] = [(x0 - ox) * z, (y0 - oy) * z, (x1 - ox) * z, (y1 - oy) * z];
    if (qx - px < 6 || qy - py < 6) { g.globalAlpha = 1; return; }
    g.lineWidth = 2; g.strokeStyle = "#fff"; g.strokeRect(px, py, qx - px, qy - py);
    g.lineWidth = 1; g.strokeStyle = "rgba(20,33,26,.7)"; g.strokeRect(px - 1.5, py - 1.5, qx - px + 3, qy - py + 3);
    if (qx - px < 96 || qy - py < 60) { g.globalAlpha = 1; return; }
    g.font = `600 ${w < 620 ? 18 : 24}px Geist, system-ui, sans-serif`; g.fillStyle = "#fff"; g.textAlign = "left"; g.shadowColor = "rgba(6,14,10,.75)"; g.shadowBlur = 8 * dpr;
    g.fillText(2013 + Math.round(year), px + 14, qy - 14);
    g.shadowBlur = 0; g.globalAlpha = 1;
  }
  /* Names on the light map, under the rectangle */
  const NAMES = [[28.60, 41.342, "Lake Terkos", "Terkos Gölü", 0], [28.862, 41.336, "Black Sea", "Karadeniz", 0], [28.60, 41.223, "Tayakadın", "Tayakadın", 1]].slice(0, 2);
  function names(g, z) {
    g.save(); g.font = `500 ${13 / z}px Geist, system-ui, sans-serif`; g.textAlign = "center"; g.fillStyle = P.dark ? "#7d98a6" : "#54717f";
    for (const [lon, lat, en, tr] of NAMES) { const R = 6378137, x = ((lon * Math.PI / 180) * R - map.x) / map.res, y = (map.y - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * R) / map.res; g.fillText(P.say(en, tr), x, y); }
    g.restore();
  }
  const place = (x, y) => [view.mx + (x - view.ox) * view.z, view.my + (y - view.oy) * view.z];
  function drawLogs(g, t) {
    const gone = own ? 0 : part(t, T.fade, T.end);
    if (!parts.items || t < T.run || gone === 1 || own === "draw") return;
    g.globalAlpha = 1 - gone;
    const air = [], rest = [], below = !view.mx; // on phones the heap lies below the map: the logs pass on the right of the figure
    parts.items.forEach((q, i) => {
      const f = part(t, q.leave, q.leave + FLY), e = part(t, q.go, q.go + FLY);
      if (f <= 0) return;
      if (f < 1) { const [x, y] = place(q.s.x, q.s.y), k = land(f), to = lerp(x, q.a.x, k); air.push([below ? lerp(to, Math.max(to, view.W - 34 - (i % 4) * 9), Math.sqrt(Math.sin(Math.PI * k))) : to, lerp(y, q.a.y, k) - Math.sin(Math.PI * k) * 70, q.a.k, lerp(7, q.a.d, k), lerp(-1.6, q.a.turn, k)]); }
      else if (e <= 0) rest.push([i, q.a.x, q.a.y, q.a.k, q.a.d, q.a.turn]);
      else if (e < 1) { const k = soft(e); air.push([lerp(q.a.x, q.b.x, k), lerp(q.a.y, q.b.y, k) - Math.sin(Math.PI * k) * 34, q.a.k, lerp(q.a.d, q.b.d, k), lerp(q.a.turn, q.b.turn, k)]); }
      else rest.push([1000 + i, q.b.x, q.b.y, q.a.k, q.b.d, q.b.turn]);
    });
    rest.sort((a, b) => a[0] - b[0]).forEach(([, x, y, k, d, turn]) => GeoLogs.log(g, x, y, d, k, turn));
    air.forEach(([x, y, k, d, turn]) => GeoLogs.log(g, x, y, d, k, turn));
    g.globalAlpha = 1;
  }
  /* The cursor of the demonstration; its tip is the point that acts */
  function drawCursor(g, t) {
    if (own || still || t < T.seen || t > T.sent + .9) return;
    const A = place(box[0], box[1]), B = place(box[2], box[3]), r = $("#demo").getBoundingClientRect(), q = $("#q").getBoundingClientRect(), s = $("#ask .send").getBoundingClientRect();
    const Q = [q.left - r.left + 28, q.top - r.top + q.height / 2], S = [s.left - r.left + s.width / 2, s.top - r.top + s.height / 2], O = [B[0] - 30, view.my + view.h - 24], R = [B[0] - 60, B[1] + 34];
    const go = (a, b, f) => { const k = soft(f), bow = Math.sin(Math.PI * k) * Math.min(26, Math.hypot(b[0] - a[0], b[1] - a[1]) * .06); return [lerp(a[0], b[0], k) + bow, lerp(a[1], b[1], k) - bow]; };
    let p = t < T.grab ? go(O, A, part(t, T.seen, T.grab)) : t < T.drop ? null : t < T.ask ? go(B, R, part(t, T.drop + .2, T.drop + .9)) : t < T.typed ? go(R, Q, part(t, T.ask, T.type - .1)) : go(Q, S, part(t, T.typed + .05, T.sent - .15));
    if (!p) { const b = rect(t); p = b ? place(b[2], b[3]) : A; }
    const press = (t > T.grab - .04 && t < T.drop) || (t > T.type - .08 && t < T.type + .1) || (t > T.sent - .12 && t < T.sent + .06), k = press ? .88 : 1;
    const up = coarse.matches ? part(t, T.drop + .05, T.drop + .3) - part(t, T.ask + .15, T.ask + .4) : 0; // a finger is gone between two touches
    g.save(); g.globalAlpha = Math.min(part(t, T.seen, T.seen + .25), 1 - part(t, T.sent + .4, T.sent + .8), 1 - up); g.translate(p[0], p[1]); g.scale(k, k);
    if (coarse.matches) { g.beginPath(); g.arc(0, 0, 15, 0, 7); g.fillStyle = "rgba(255,255,255,.55)"; g.strokeStyle = "rgba(20,33,26,.5)"; g.fill(); g.stroke(); g.restore(); return; }
    g.beginPath(); [[0, 0], [0, 19], [4.6, 14.9], [7.7, 21.8], [10.9, 20.4], [7.9, 13.7], [13.9, 13.4]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 5 * view.dpr; g.shadowOffsetY = 2 * view.dpr; g.fillStyle = "#14211a"; g.fill(); g.shadowColor = "transparent"; g.lineWidth = 1.5; g.lineJoin = "round"; g.strokeStyle = "#fff"; g.stroke();
    g.restore();
  }
  function draw(t = time) {
    if (!map || !view || !parts) return;
    write(t); drawMap(t);
    const g = $("#dm-fly").getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, $("#dm-fly").width, $("#dm-fly").height); g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawLogs(g, t); drawCursor(g, t);
  }

  /* --------------------------------------------------------------- clock */
  function tick(now) {
    frame = 0;
    if (!seen || still) return;
    if (now - last < 14) { frame = requestAnimationFrame(tick); return; } // 60 pictures a second are enough on a faster screen
    const dt = Math.min(.05, (now - last) / 1000 || 0);
    last = now; time += dt;
    if (own && time > T.ran + 1.2 && time < T.sent) time = T.sent; // no cursor has to walk to the question box
    if (own && time >= T.sorted + .3) { time = T.sorted + .3; halt(); return; }
    if (!own && time >= T.end) { time = 0; rounds++; }
    if (!own && rounds > 1 && time >= T.sorted + 1) { halt(); return; } // twice, then the scene rests on its result
    if (time < T.sorted + .9 || time > T.fade) draw();
    frame = requestAnimationFrame(tick);
  }
  function run() { still = false; label(); if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  function halt() { still = true; label(); draw(); }
  function label() {
    const b = $("#dm-play");
    b.textContent = still || calm.matches ? P.say("Play", "Oynat") : P.say("Stop", "Durdur");
    b.hidden = calm.matches;
    const go = $("#dm-go"); go.hidden = false; go.textContent = P.say("Open the analysis", "Analiz ekranını aç"); go.href = own && own !== "draw" ? `analiz.html?alan=${bounds(box)}` : "analiz.html";
    const f = $("#dm-area"); f.disabled = !own || own === "draw"; f.value = f.disabled ? "" : bounds(box);
  }
  const rest = () => { time = T.sorted + .5; halt(); };

  /* -------------------------------------------------------------- input */
  function wire() {
    const pane = $("#dm-map"), at = (e) => { const r = pane.getBoundingClientRect(); return [clamp(view.ox + (e.clientX - r.left) / view.z, 0, map.w), clamp(view.oy + (e.clientY - r.top) / view.z, 0, map.h)]; };
    pane.addEventListener("pointerdown", (e) => {
      if (e.button || e.pointerType === "touch" || e.target.closest("a, button")) return;
      e.preventDefault(); pane.setPointerCapture(e.pointerId);
      from = { p: at(e), r: null, was: [own, box, time] };
    });
    pane.addEventListener("pointermove", (e) => {
      if (!from) return;
      const p = at(e), q = from.p;
      if (own !== "draw" && Math.hypot(p[0] - q[0], p[1] - q[1]) * view.z < 5) return;
      own = "draw"; still = true; time = T.drop - .01;
      from.r = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])].map(Math.round);
      $("#demo").dataset.stage = $("#demo").dataset.big = 0; $("#dm-q").textContent = `${P.say("Selected area", "Seçilen alan")}: ${measured(from.r)}`; $("#dm-a").textContent = ""; written = "";
      drawMap(time); const g = $("#dm-fly").getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 1e4, 1e4);
    });
    const drop = (e) => {
      if (!from) return;
      const r = from.r, [was, b, t] = from.was;
      from = null;
      if (own !== "draw") return;
      if (e.type === "pointerup" && r && r[2] - r[0] > 11 && r[3] - r[1] > 11) { own = true; choose(r); time = T.run; if (calm.matches) rest(); else run(); say(); }
      else { own = was; box = b; time = t; if (own || calm.matches) rest(); else run(); }
    };
    pane.addEventListener("pointerup", drop); pane.addEventListener("pointercancel", drop);
    $("#dm-play").addEventListener("click", () => { if (!still) return halt(); if (own || rounds > 1) { own = false; rounds = 0; time = 0; choose(map.box); } run(); });
    $("#q").addEventListener("focus", () => { if (!own && !still) { time = Math.max(time, T.sorted + .5) % T.fade; halt(); } });
    new IntersectionObserver((l) => { seen = l.at(-1).isIntersecting; if (seen && !still && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } }, { threshold: .35 }).observe($("#demo"));
    let w = 0; new ResizeObserver(() => { const n = $("#demo").offsetWidth + $("#demo").offsetHeight / 1e4; if (n !== w) { w = n; layout(); draw(); } }).observe($("#demo"));
    calm.addEventListener("change", () => (calm.matches ? rest() : label()));
  }
  /* The result of the visitor's own rectangle, once, for screen readers */
  function say() { const k = most(); $("#dm-live").textContent = parts.n ? P.say(`${P.ha(near(parts.ha), "en")} of trees lost; most of it is now ${P.SHORT.en[k]}.`, `${P.ha(near(parts.ha), "tr")} orman kaybı; bugünkü en yaygın sınıf: ${P.SHORT.tr[k].toLocaleLowerCase("tr")}.`) : P.say("No permanent loss of trees here.", "Bu alanda kalıcı orman kaybı yok."); }

  let begun = false;
  function mount(p) {
    P = { ...p, say: (en, tr) => (p.lang === "tr" ? tr : en) };
    written = "";
    if (map && view) { paint(); heap(); label(); draw(); return; }
    // what is right without the scene too
    $("#dm-a").textContent = P.say("Ask about a place or a year, or open the analysis.", "Bir yer ya da yıl sor veya analiz ekranını aç."); $("#q").placeholder = P.say("Ask about a place or a year", "Bir yer ya da yıl sor");
    $("#dm-go").hidden = false; $("#dm-go").textContent = P.say("Open the analysis", "Analiz ekranını aç");
    if (begun) return;
    begun = true;
    const o = new IntersectionObserver(async (l) => {
      if (!l.some((x) => x.isIntersecting)) return;
      o.disconnect();
      try { await load(); paint(); choose(map.box); layout(); draw(0); } catch (e) { console.warn("demo", e); map = view = null; mount(P); return; }
      $("#demo").dataset.ready = "";
      wire(); label();
      if (calm.matches) rest();
    }, { rootMargin: "700px 0px" });
    o.observe($("#demo"));
  }
  /* for tests: the scene at one moment */
  const show = (t) => { still = true; time = t; draw(); };
  window.GeoDemo = { mount, show, get state() { return { time, own, still, box, parts, seen, rounds }; } };
})();
