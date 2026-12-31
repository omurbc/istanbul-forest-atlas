/* Istanbul tree-cover change: data access, geometry and the map.
   No build step, no keys. create() needs maplibre-gl 5 on the page; the rest also runs in Node. */
(function (global) {
  "use strict";

  const BASE = global.GEO_DATA_BASE || "data/";
  // data files carry the version of this script, so that a new release never meets data from a visitor's cache
  const V = global.document && document.currentScript ? new URL(document.currentScript.src).search : "";
  const at = (f) => BASE + f + V;
  const HOME = [27.97, 40.8, 29.96, 41.6]; // the province: west, south, east, north
  const STYLE = "https://tiles.openfreemap.org/styles/positron";
  // without the server of the base map the layers of this study still show, on a plain ground
  let stylePromise = null;
  const loadStyle = () => (stylePromise = stylePromise || fetch(STYLE).then((r) => { if (!r.ok) throw new Error("base map " + r.status); return r.json(); })
    .catch((e) => { console.warn(e); return { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": "#cbdae2" } }] }; }));
  const R = 6378137;
  const LAYERS = ["loss", "hansen", "landcover", "imagery"];
  const FAR = 9.6; // from this zoom on the largest patches have an outline

  let D = null;
  let trajPromise = null, nbrPromise = null;

  /* ------------------------------------------------------------------ data */
  // Safari runs deferred scripts before the stylesheets apply, and the scenes read their sizes and colours from them
  async function styled() {
    if (!global.document) return;
    const root = document.documentElement, own = [...document.querySelectorAll('link[rel="stylesheet"][href^="assets/"]')];
    while (!(own.every((l) => l.sheet) && getComputedStyle(root).getPropertyValue("--page"))) await new Promise((r) => setTimeout(r, 25));
    void document.body.offsetWidth; root.classList.remove("cut");
  }
  async function loadData() {
    if (D) return D;
    const get = (f) => fetch(at(f)).then((r) => {
      if (!r.ok) throw new Error(f + " " + r.status);
      return r.json();
    });
    const [meta, annual, hotspots, places, districts, province] = await Promise.all([
      get("meta.json"), get("annual.json"), get("hotspots.geojson"), get("places.json"), get("districts.geojson"), get("province.json"), styled(),
    ]);
    D = { meta, annual, hotspots, places, districts, province };
    districts.features.forEach((f) => { f.bbox = bboxOf(f.geometry); });
    hotspots.features.forEach((f) => { f.bbox = bboxOf(f.geometry); });
    return D;
  }

  const gunzip = async (r) => {
    if (!r.ok) throw new Error(r.url + " " + r.status);
    return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  };
  // a failed download is not kept, so that the next click asks again
  function loadTraj() {
    return (trajPromise = trajPromise || fetch(at("traj.bin.gz")).then(gunzip).catch((e) => { trajPromise = null; throw e; }));
  }
  /* NBR series of every pixel that was cleared at least once, in row-major order; starts[r] is the
     number of such pixels above row r */
  function loadNbr() {
    return (nbrPromise = nbrPromise || Promise.all([loadTraj(), fetch(at("nbr.bin.gz")).then(gunzip)]).then(([t, b]) => {
      const m = D.meta, starts = new Uint32Array(m.height + 1), o = m.bytes_per_pixel;
      for (let r = 0, n = 0; r < m.height; r++) {
        starts[r] = n;
        for (let c = 0, i = r * m.width * o + o - 1; c < m.width; c++, i += o) if (t[i]) n++;
      }
      return { series: new Int8Array(b.buffer), starts };
    }).catch((e) => { nbrPromise = null; throw e; }));
  }

  const fold = (s) => s.toLocaleLowerCase("tr")
    .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u")
    .replace(/ö/g, "o").replace(/ç/g, "c").replace(/â/g, "a").replace(/î/g, "i").replace(/i̇/g, "i")
    .replace(/[^a-z0-9.% ]+/g, " ").replace(/\.(?!\d)|(?<!\d)\./g, " ").replace(/\s+/g, " ").trim();

  /* ------------------------------------------------------------- geometry */
  const toMerc = (lon, lat) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];

  function bboxOf(g) {
    const b = [180, 90, -180, -90];
    const walk = (c) => {
      if (typeof c[0] !== "number") return c.forEach(walk);
      b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]);
    };
    walk(g.coordinates);
    return b;
  }

  function inside(g, x, y) {
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    return polys.some((rings) => {
      let hit = false;
      for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    });
  }

  function districtOf(lon, lat) {
    const f = D.districts.features.find((d) => lon >= d.bbox[0] && lon <= d.bbox[2] && lat >= d.bbox[1] && lat <= d.bbox[3] && inside(d.geometry, lon, lat));
    return f ? f.properties.name : null;
  }

  function pixelOf(lon, lat) {
    const m = D.meta, [x, y] = toMerc(lon, lat);
    const col = Math.floor((x - m.x0) / m.res), row = Math.floor((m.y1 - y) / m.res);
    return col < 0 || row < 0 || col >= m.width || row >= m.height ? null : { row, col };
  }

  const year = (b) => (b ? 2000 + b : null);
  const nClassBytes = () => Math.ceil(D.meta.years.length / 2);

  /* Class of every summer, loss year, first clearing, Hansen year and, where cleared, the NBR series */
  async function pointInfo(lon, lat) {
    await loadData();
    const px = pixelOf(lon, lat);
    if (!px) return null;
    const m = D.meta, t = await loadTraj(), o = (px.row * m.width + px.col) * m.bytes_per_pixel, nb = nClassBytes();
    const classes = m.years.map((_, i) => {
      const b = t[o + (i >> 1)], v = i % 2 === 0 ? b >> 4 : b & 15;
      return v === 15 ? null : v;
    });
    const p = { lon, lat, classes, lossYear: year(t[o + nb]), hansenYear: year(t[o + nb + 1]), clearedYear: year(t[o + nb + 2]), nbr: null };
    if (p.clearedYear) {
      const { series, starts } = await loadNbr();
      let k = starts[px.row];
      for (let c = 0, i = px.row * m.width * m.bytes_per_pixel + nb + 2; c < px.col; c++, i += m.bytes_per_pixel) if (t[i]) k++;
      p.nbr = Array.from(series.subarray(k * m.years.length, (k + 1) * m.years.length), (v) => (v === -128 ? null : v / 100));
    }
    return p;
  }

  /* Loss, first clearings and today's class on the 60 m trajectory grid. haOf(row) is the ground area of a pixel,
     keep(row, col) picks the pixels. */
  async function tally(r0, r1, c0, c1, haOf, keep) {
    const t = await loadTraj(), m = D.meta, nb = nClassBytes(), last = m.years.length - 1;
    const s = { total: 0, byYear: {}, hansen: 0, first: m.classes.map(() => 0), now: m.classes.map(() => 0), land: 0, to: {}, disturbed: 0, regrown: 0 };
    for (let r = Math.max(0, r0); r <= Math.min(m.height - 1, r1); r++) {
      const ha = haOf(r);
      for (let c = Math.max(0, c0); c <= Math.min(m.width - 1, c1); c++) {
        if (keep && !keep(r, c)) continue;
        const o = (r * m.width + c) * m.bytes_per_pixel, first = t[o] >> 4;
        if (first === 15) continue;
        const b = t[o + (last >> 1)], now = last % 2 === 0 ? b >> 4 : b & 15, y = t[o + nb], h = t[o + nb + 1];
        s.land += ha;
        s.first[first] += ha;
        if (now < 15) s.now[now] += ha;
        if (y) { s.total += ha; s.byYear[2000 + y] = (s.byYear[2000 + y] || 0) + ha; const k = m.classes[now]; if (k) s.to[k] = (s.to[k] || 0) + ha; }
        if (h >= 14) s.hansen += ha;
        if (t[o + nb + 2]) { s.disturbed += ha; if (now === 0 && !y) s.regrown += ha; }
      }
    }
    return s;
  }

  /* The same inside a circle */
  async function lossAround(lon, lat, km) {
    await loadData();
    const c = pixelOf(lon, lat);
    if (!c) return null;
    const ground = D.meta.res * Math.cos(lat * Math.PI / 180), rpx = Math.ceil((km * 1000) / ground), ha = (ground * ground) / 1e4;
    return { km, ...(await tally(c.row - rpx, c.row + rpx, c.col - rpx, c.col + rpx, () => ha, (r, cc) => (r - c.row) ** 2 + (cc - c.col) ** 2 <= rpx * rpx)) };
  }

  /* The same inside a box [west, south, east, north]: every pixel whose middle lies in it */
  async function lossIn([w, s, e, n]) {
    await loadData();
    const m = D.meta, [x0, y0] = toMerc(w, s), [x1, y1] = toMerc(e, n), col = (x) => (x - m.x0) / m.res - 0.5, row = (y) => (m.y1 - y) / m.res - 0.5;
    const haOf = (r) => (m.res / Math.cosh((m.y1 - (r + 0.5) * m.res) / R)) ** 2 / 1e4;
    return tally(Math.ceil(row(y1)), Math.floor(row(y0)), Math.ceil(col(x0)), Math.floor(col(x1)), haOf);
  }

  function ringBox(lon, lat, km) {
    const dx = km / (111.32 * Math.cos(lat * Math.PI / 180)), dy = km / 110.57;
    return [lon - dx, lat - dy, lon + dx, lat + dy];
  }

  /* Borders of the loss mapped up to a summer inside a box of the map projection, as line pieces */
  async function lossEdges(x0, y0, x1, y1, upto, min = 1) {
    await loadData();
    const t = await loadTraj(), m = D.meta, nb = nClassBytes(), out = [];
    const lost = (r, c) => {
      if (r < 0 || c < 0 || r >= m.height || c >= m.width) return false;
      const y = t[(r * m.width + c) * m.bytes_per_pixel + nb];
      return y > 0 && 2000 + y <= upto;
    };
    const r0 = Math.floor((m.y1 - y1) / m.res) - 1, c0 = Math.floor((x0 - m.x0) / m.res) - 1;
    const h = Math.ceil((m.y1 - y0) / m.res) - r0 + 1, w = Math.ceil((x1 - m.x0) / m.res) - c0 + 1, on = new Uint8Array(w * h);
    for (let i = 0; i < on.length; i++) on[i] = lost(r0 + Math.floor(i / w), c0 + (i % w));
    if (min > 1) { // patches of fewer than `min` pixels are left out
      const seen = new Uint8Array(on.length);
      on.forEach((v, i) => {
        if (!v || seen[i]) return;
        const part = [i];
        seen[i] = 1;
        for (const q of part) for (const n of [q - w, q + w, q % w ? q - 1 : -1, (q + 1) % w ? q + 1 : -1]) if (on[n] && !seen[n]) { seen[n] = 1; part.push(n); }
        if (part.length < min) for (const q of part) on[q] = 0;
      });
    }
    /* a soft line instead of pixel steps: the mask smoothed on a grid of half pixels, then marching squares */
    const W = 2 * w, H = 2 * h, near = [[1, 9 / 32], [0, 22 / 32], [-1, 1 / 32]], at_ = (r, c) => (r < 0 || c < 0 || r >= h || c >= w ? 0 : on[r * w + c]), z = new Float32Array(W * H);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const sr = r % 2 ? 1 : -1, sc = c % 2 ? 1 : -1;
      for (const [i, a] of near) for (const [j, b] of near) z[r * W + c] += a * b * at_((r >> 1) + i * sr, (c >> 1) + j * sc);
    }
    const X = (c) => m.x0 + (c0 + (c + 0.5) / 2) * m.res, Y = (r) => m.y1 - (r0 + (r + 0.5) / 2) * m.res, T = 0.42;
    for (let r = 0; r + 1 < H; r++) for (let c = 0; c + 1 < W; c++) {
      const i = r * W + c, a = z[i], b = z[i + 1], d = z[i + W + 1], e = z[i + W], hit = [], cross = (u, v, f) => { if (u > T !== v > T) hit.push(f((T - u) / (v - u))); };
      cross(a, b, (t) => [X(c + t), Y(r)]);
      cross(b, d, (t) => [X(c + 1), Y(r + t)]);
      cross(e, d, (t) => [X(c + t), Y(r + 1)]);
      cross(a, e, (t) => [X(c), Y(r + t)]);
      for (let k = 0; k + 1 < hit.length; k += 2) out.push([...hit[k], ...hit[k + 1]]);
    }
    return out;
  }

  /* ------------------------------------------------------------------ map */
  /* Two looks of one base map. By night the lightness of the loss colours is turned round and their hue stays
     (see flip). The relief and the forest are one picture each: the numbers under relief and forest say how dark
     and how light it is drawn (and how strong its colour is), ground is the tone this gives to level land. */
  const TONES = {
    day: { land: "#f1f3f2", ground: "#d3d3d3", relief: [0.55, 1], forest: [0, 1, 0], water: "#cbdae2", road: "#ffffff", casing: "#d8dedb", building: "#e4e9e6", ink: "#14211a", paper: "#ffffff", name: "#22302a", place: "#5a6760", sea: "#64808e", halo: "rgba(255, 255, 255, .92)" },
    night: { land: "#1b221e", ground: "#333333", relief: [0.05, 0.293], forest: [0, 0.52, 0.36], water: "#0d171d", road: "#2e3833", casing: "#141a17", building: "#232b27", ink: "#eef3ef", paper: "#121815", name: "#e2eae5", place: "#97a49c", sea: "#64808e", halo: "rgba(13, 19, 16, .9)" },
  };
  function flip(hex) {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), d = 255 - (2 * (v[0] + v[1] + v[2])) / 3;
    return "#" + v.map((x) => Math.round(Math.min(255, Math.max(0, x + d))).toString(16).padStart(2, "0")).join("");
  }
  const NIGHT_LC = [0.14, 0.92]; // darkest and lightest tone of the land-cover colours by night
  const dim = (hex) => "#" + [1, 3, 5].map((i) => Math.round(255 * NIGHT_LC[0] + (NIGHT_LC[1] - NIGHT_LC[0]) * parseInt(hex.slice(i, i + 2), 16)).toString(16).padStart(2, "0")).join("");
  const PLACES = ["label_other", "label_village", "label_town", "label_city", "label_city_capital"];
  // where the middle of a district would put its name on a large loss patch or on water
  const NAME_AT = { Arnavutköy: [28.572, 41.2], Eyüpsultan: [28.88, 41.155], Sarıyer: [29.035, 41.205], Beykoz: [29.2, 41.165], Şile: [29.62, 41.12], Büyükçekmece: [28.53, 41.075], Adalar: [29.09, 40.855] };

  function tuneBasemap(map) {
    const inside = ["within", D.province.features[1].geometry];
    const own = [...D.annual.districts.map((d) => d.district), "Istanbul", "İstanbul"];
    for (const l of map.getStyle().layers) {
      if (/^(landcover_wood|landuse_residential|park)$|shield|^boundary|^label_(state|country)/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
      // the districts have a layer of their own
      if (/^(label|airport|highway-name|water_name)/.test(l.id)) { // local names, in ordinary letters
        map.setLayoutProperty(l.id, "text-field", ["coalesce", ["get", "name:latin"], ["get", "name"]]);
        map.setLayoutProperty(l.id, "text-transform", "none");
      }
      if (PLACES.includes(l.id)) map.setFilter(l.id, ["all", l.filter, inside, ["!", ["in", ["coalesce", ["get", "name:latin"], ["get", "name"], ""], ["literal", own]]]]);
    }
    // the map is about the province: around it only land and sea. A plain cover hides the rest, the sea and the bridges come back on top of it
    const style = map.getStyle().layers, top = style.find((l) => l.type === "symbol")?.id, copy = (l, id, filter) => map.addLayer({ ...l, id, filter }, top);
    map.addSource("around", { type: "geojson", data: D.province.features[0] });
    map.addLayer({ id: "around", type: "fill", source: "around", paint: { "fill-antialias": false } }, top);
    const water = style.find((l) => l.id === "water");
    if (water) copy(water, "water_top", water.filter);
    for (const l of style) if (/^highway_(major|motorway)_(casing|inner|subtle)$/.test(l.id)) copy(l, `${l.id}_top`, ["all", l.filter, ["==", ["get", "brunnel"], "bridge"], inside]);
    for (const l of style) if (/_bridge_/.test(l.id)) { map.setFilter(l.id, ["all", l.filter, inside]); map.moveLayer(l.id, top); }
    if (map.getLayer("label_village")) map.setLayerZoomRange("label_village", 10.4, 24);
    if (map.getLayer("label_other")) map.setLayerZoomRange("label_other", 11.6, 24);
  }

  /* Colours of the base map, of the names and of every line, for day or night and for the layer under them */
  function dress(map, state) {
    const T = TONES[state.night ? "night" : "day"], photo = state.layer === "imagery", lossView = SHAPES.includes(state.layer), land = lossView ? T.ground : T.land, paint = (id, p, v) => map.setPaintProperty(id, p, v);
    for (const l of map.getStyle().layers) {
      const s = l["source-layer"], colour = l.type === "fill" ? "fill-color" : "line-color";
      if (l.type === "background") paint(l.id, "background-color", land);
      else if (l.id === "around") paint(l.id, "fill-color", land);
      else if (/^water(way|_top)?$/.test(l.id)) paint(l.id, colour, T.water);
      else if (l.type === "symbol" && s) { paint(l.id, "text-color", /^water/.test(s) ? T.sea : T.place); paint(l.id, "text-halo-color", T.halo); }
      else if (s === "transportation" || s === "aeroway") paint(l.id, colour, /casing/.test(l.id) ? T.casing : T.road);
      else if (s === "building") paint(l.id, "fill-color", T.building);
    }
    const line = photo ? "#ffffff" : T.ink, sel = ["boolean", ["feature-state", "sel"], false];
    paint("districts-line", "line-color", line);
    paint("districts-line", "line-opacity", ["case", sel, 0.9, photo ? 0.42 : state.layer === "landcover" ? 0.3 : 0.36]);
    paint("names", "text-color", T.name);
    paint("names", "text-halo-color", T.halo);
    paint("hotspots-line", "line-color", T.ink);
    paint("probe-ring", "line-color", line);
    paint("probe-halo", "circle-stroke-color", T.paper);
    paint("probe", "circle-stroke-color", T.ink);
    paint("area-halo", "line-color", T.paper);
    paint("area", "line-color", T.ink);
    for (const id of ["relief", "forest_far", "forest"]) if (map.getLayer(id)) { const [low, high, colour = 0] = T[id === "relief" ? id : "forest"]; paint(id, "raster-brightness-min", low); paint(id, "raster-brightness-max", high); paint(id, "raster-saturation", colour); }
    if (map.getLayer("landcover")) { paint("landcover", "raster-brightness-min", state.night ? NIGHT_LC[0] : 0); paint("landcover", "raster-brightness-max", state.night ? NIGHT_LC[1] : 1); }
  }

  const NOW = { duration: 0, delay: 0 };

  /* The images of the map from bottom to top. Each one is fetched when its layer is first shown. */
  const IMAGES = {
    relief: () => "relief.webp",
    forest_far: () => "forest_far.webp", // the forest of 2013 under the light of the relief, for the whole province
    forest: () => "forest_relief.webp", // and with every pixel, from closer up (both from src/39_relief.py)
    imagery: (y) => `rgb_${y}.webp`,
    landcover: (y) => `lc_${y}.png`,
  };
  const RELIEF = [[26.015625, 42.293564], [31.289062, 42.293564], [31.289062, 39.909736], [26.015625, 39.909736]];
  function image(map, id, y) {
    const url = at(IMAGES[id](y)), coordinates = id === "relief" ? RELIEF : D.meta.corners, source = map.getSource(id);
    if (source) { if (source.url !== url) source.updateImage({ url, coordinates }); return; }
    const order = Object.keys(IMAGES), above = order.slice(order.indexOf(id) + 1).find((k) => map.getLayer(k)) || "roof", sea = id === "relief" && map.getLayer("water_top");
    map.addSource(id, { type: "image", url, coordinates });
    map.addLayer({ id, type: "raster", source: id, paint: { "raster-resampling": "linear", "raster-fade-duration": 0, "raster-saturation-transition": NOW, "raster-brightness-min-transition": NOW, "raster-brightness-max-transition": NOW } }, sea ? "water_top" : above); // the relief lies under the sea and the lakes, so the shore stays sharp
  }

  /* The losses are outlines with their year (src/32_loss_shapes.py). A thin rim keeps small patches visible from far away. */
  const SHAPES = ["loss", "hansen"];
  function shapes(map, id, y, night) {
    const colour = ["match", ["get", "y"], ...Object.entries(D.meta.loss_colors).flatMap(([k, c]) => [+k, night ? flip(c) : c]), "#000000"], filter = ["<=", ["get", "y"], y];
    if (!map.getSource(id)) {
      map.addSource(id, { type: "geojson", data: at(`${id}_shapes.json`), maxzoom: 14, tolerance: 0.25, buffer: 32 });
      map.addLayer({ id, type: "fill", source: id, filter, paint: { "fill-color": colour, "fill-color-transition": NOW } }, "roof");
      map.addLayer({ id: id + "-rim", type: "line", source: id, filter, maxzoom: 13, layout: { "line-join": "round" }, paint: { "line-color": colour, "line-color-transition": NOW, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 1, 9, 0.8, 11, 0.5, 13, 0] } }, "roof");
    }
    for (const [k, p] of [[id, "fill-color"], [id + "-rim", "line-color"]]) { map.setFilter(k, filter); map.setPaintProperty(k, p, colour); }
  }

  function addOverlays(map) {
    const label = map.getStyle().layers.find((x) => x.type === "symbol"), before = label && label.id;
    const sel = ["boolean", ["feature-state", "sel"], false], point = (properties, coordinates) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates } });
    map.addSource("districts", { type: "geojson", data: D.districts });
    map.addLayer({ id: "roof", type: "background", layout: { visibility: "none" } }, before); // the pictures and the losses go under it
    map.addLayer({ id: "districts-line", type: "line", source: "districts", paint: { "line-width": ["case", sel, 1.8, 0.7] } }, before);
    map.addSource("hotspots", { type: "geojson", data: D.hotspots, promoteId: "rank" });
    map.addLayer({ id: "hotspots-line", type: "line", source: "hotspots", minzoom: FAR, paint: { "line-width": ["case", sel, 1.6, 0.8], "line-opacity": ["case", sel, 0.95, 0] } }, before);
    // district names, the largest first; where two would overlap the smaller one waits for a closer zoom
    map.addSource("names", { type: "geojson", data: { type: "FeatureCollection", features: D.annual.districts.map((d) => point({ name: d.district, land: d.classes_2013.reduce((a, b) => a + b, 0) }, NAME_AT[d.district] || [d.lon, d.lat])) } });
    map.addLayer({ id: "names", type: "symbol", source: "names", layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 8.4, 11, 10, 12.5, 13, 16], "text-max-width": 9, "text-padding": 1, "symbol-sort-key": ["-", 0, ["get", "land"]] },
      paint: { "text-halo-width": 1.5 } });
    map.addSource("probe", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: "probe-ring", type: "line", source: "probe", filter: ["==", "$type", "Polygon"], paint: { "line-width": 1.6, "line-dasharray": [2, 2], "line-opacity": 0.8 } });
    for (const [id, width] of [["probe-halo", 5], ["probe", 2.4]]) map.addLayer({ id, type: "circle", source: "probe", filter: ["==", "$type", "Point"], paint: { "circle-radius": 8, "circle-color": "rgba(0, 0, 0, 0)", "circle-stroke-width": width } });
    map.addSource("area", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    for (const [id, width] of [["area-halo", 5], ["area", 2]]) map.addLayer({ id, type: "line", source: "area", paint: { "line-width": width } });
  }

  function applyState(map, state) {
    if (!map.getSource("districts")) return;
    const { layer, year, night } = state, lossView = layer === "loss" || layer === "hansen";
    // the loss layers hold everything lost up to the summer; the picture under them shows from zoom 10
    const on = { relief: lossView, forest_far: lossView, forest: lossView, imagery: layer === "imagery" || (lossView && map.getZoom() > 9.9), landcover: layer === "landcover", loss: layer === "loss", hansen: layer === "hansen" };
    for (const [id, v] of Object.entries(on)) {
      if (v) (SHAPES.includes(id) ? shapes : image)(map, id, year, night);
      for (const k of [id, id + "-rim"]) if (map.getLayer(k)) map.setLayoutProperty(k, "visibility", v ? "visible" : "none");
    }
    map.setLayoutProperty("hotspots-line", "visibility", layer === "loss" ? "visible" : "none");
    // under the losses: grey relief and the forest of 2013 in green, and from closer up a faint image for fields and roads
    const ground = { relief: ["interpolate", ["linear"], ["zoom"], 9.5, 1, 12.5, 0.6], forest_far: ["step", ["zoom"], 1, 9.7, 0], forest: ["interpolate", ["linear"], ["zoom"], 9.3, 0, 9.7, 1, 12.5, 0.8] };
    if (lossView) for (const id in ground) map.setPaintProperty(id, "raster-opacity", ground[id]);
    const paint = (p, v) => map.getLayer("imagery") && map.setPaintProperty("imagery", p, v);
    paint("raster-saturation", lossView ? -0.75 : 0);
    paint("raster-opacity", lossView ? ["interpolate", ["linear"], ["zoom"], 10, 0, 12.5, 0.45] : 1);
    paint("raster-brightness-min", lossView && !night ? 0.35 : 0);
    paint("raster-brightness-max", lossView && night ? 0.6 : 1);
    dress(map, state);
  }

  function makeMap(container, style, center, zoom, still) {
    const map = new maplibregl.Map({ container, style: { ...structuredClone(style), transition: { duration: 0, delay: 0 } }, center, zoom, maxZoom: 15.5, trackResize: false,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, scrollZoom: !!still, cooperativeGestures: !still && matchMedia("(hover: none)").matches, pixelRatio: Math.min(devicePixelRatio || 1, 2) });
    map.touchZoomRotate.disableRotation();
    // a year that is left before its picture has arrived is not a fault
    map.on("error", ({ error }) => { if (!/abort/i.test(error && error.message)) console.error(error); });
    // the style names sprites that its sprite sheet does not have
    map.on("styleimagemissing", (e) => { if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
    return map;
  }

  /* Degrees and minutes along the top and the left edge, as on a printed map sheet */
  function graticule(map, box, split) {
    const dm = (v) => { const m = Math.round(v * 60); return `${Math.floor(m / 60)}°${String(m % 60).padStart(2, "0")}′`; };
    const draw = () => {
      const { clientWidth: w, clientHeight: h } = map.getContainer(), b = map.getBounds(), minute = w / (b.getEast() - b.getWest()) / 60, step = [1, 2, 5, 10, 15, 30, 60].find((x) => x * minute > 110) || 60, marks = [];
      const every = (from, to, put) => { for (let k = Math.ceil((from * 60) / step); k * step <= to * 60; k++) put((k * step) / 60); };
      const mark = (cls, at, v) => { const e = document.createElement("i"); e.className = cls; e.style.transform = cls === "x" ? `translateX(${at}px)` : `translateY(${at}px)`; e.textContent = dm(v); marks.push(e); };
      const cut = split() * w; // the years of a comparison take the place of the degrees beside them
      every(b.getWest(), b.getEast(), (v) => { const x = Math.round(map.project([v, b.getNorth()]).x); if (x > 56 && x < w - 44 && !(x > cut - 98 && x < cut + 56)) mark("x", x, v); });
      every(b.getSouth(), b.getNorth(), (v) => { const y = Math.round(map.project([b.getWest(), v]).y); if (y > 34 && y < h - 20 && !(map.getLayer("names") && map.queryRenderedFeatures([[0, y - 4], [48, y + 20]], { layers: ["names"] }).length)) mark("y", y, v); });
      box.replaceChildren(...marks);
    };
    map.on("move", draw);
    map.on("resize", draw);
    map.on("idle", draw);
    draw();
    return draw;
  }

  async function create(opts) {
    await loadData();
    const state = { year: opts.year || 2026, layer: opts.layer || "loss", night: !!opts.night, compare: { on: false, a: 2013, b: 2026, split: 0.5 } };
    const listeners = new Set(), emit = () => listeners.forEach((f) => f(state));
    const style = await loadStyle(), main = makeMap(opts.container, style, [28.96, 41.19], 8.8, opts.still);
    opts.scale.append(new maplibregl.ScaleControl({ unit: "metric", maxWidth: 80 }).onAdd(main));
    let side = null, wrap = null, handle = null, syncing = false, free = { top: 12, right: 12, bottom: 12, left: 12 }, lastBox = null;
    const degrees = graticule(main, opts.frame, () => (handle ? state.compare.split : NaN));
    const ready = new Promise((res) => main.once("style.load", () => { tuneBasemap(main); addOverlays(main); applyState(main, state); mark(main); res(); }));
    // the picture under the losses joins in when the map comes close enough to show it
    for (const e of ["moveend", "idle"]) main.on(e, () => { if (!main.getLayer("imagery") && main.getZoom() > 9.9 && main.getSource("districts")) redraw(); });

    // what is marked on the map: a place, a chosen area, a district or a patch
    const marks = { probe: null, area: null, pick: [null, null] };
    const mark = (map) => {
      for (const id of ["probe", "area"]) if (marks[id]) map.getSource(id).setData(marks[id]);
      const [kind, id] = marks.pick;
      D.districts.features.forEach((f) => map.setFeatureState({ source: "districts", id: f.id }, { sel: kind === "district" && [].concat(id).includes(f.properties.name) }));
      D.hotspots.features.forEach((f) => map.setFeatureState({ source: "hotspots", id: f.properties.rank }, { sel: kind === "hotspot" && f.properties.rank === id }));
    };
    const markAll = () => { for (const m of [main, side]) if (m && m.getSource("area")) mark(m); }; // a map that is still loading is marked when it is ready

    const sync = (from, to) => from.on("move", () => {
      if (syncing || !side) return;
      syncing = true;
      to().jumpTo({ center: from.getCenter(), zoom: from.getZoom() });
      syncing = false;
    });
    // on a page that scrolls the wheel belongs to the map only after a click on it; opts.still: the page itself never scrolls
    let wheel = !!opts.still;
    const setWheel = (on) => { wheel = on; for (const m of [main, side]) if (m) m.scrollZoom[on ? "enable" : "disable"](); };
    opts.container.addEventListener("pointerdown", () => setWheel(true));
    opts.container.addEventListener("wheel", (e) => { if (!wheel && (e.ctrlKey || e.metaKey)) setWheel(true); }, { capture: true, passive: true });
    if (!opts.still) opts.container.addEventListener("pointerleave", () => setWheel(false));
    sync(main, () => side);
    const half = (which) => ({ ...state, year: state.compare[which] }), camera = () => ({ center: main.getCenter(), zoom: main.getZoom() });
    /* the whole province is the widest view, and the map does not leave it */
    function hold() {
      const M = maplibregl.MercatorCoordinate, c = opts.container.clientWidth && main.cameraForBounds([[HOME[0], HOME[1]], [HOME[2], HOME[3]]], { padding: free });
      if (!c) return; // the map has no size yet
      const { x, y } = M.fromLngLat(c.center), k = 1.03 / (1024 * 2 ** c.zoom), w = opts.container.clientWidth * k, h = opts.container.clientHeight * k;
      const whole = main.getZoom() < main.getMinZoom() + 0.02, box = [new M(x - w, y + h).toLngLat(), new M(x + w, y - h).toLngLat()];
      for (const m of [main, side]) if (m) { m.setMaxBounds(null); m.setMinZoom(c.zoom); if (whole) m.jumpTo(c); m.setMaxBounds(box); }
    }
    // both maps always have the size and the camera of the frame, so that the two summers lie exactly on each other
    new ResizeObserver(() => {
      for (const m of [main, side]) if (m) { m.resize(); m.redraw(); }
      hold();
      if (side) side.jumpTo(camera());
      moveSplit(state.compare.split);
    }).observe(opts.container);

    function layoutSplit() {
      if (!wrap) return;
      const w = opts.container.clientWidth, x = Math.round(w * state.compare.split);
      wrap.style.clipPath = `inset(0 ${w - x}px 0 0)`;
      handle.style.transform = `translateX(${x}px)`;
      handle.setAttribute("aria-valuenow", Math.round(state.compare.split * 100));
      handle.setAttribute("aria-valuetext", `${state.compare.a}: ${Math.round(state.compare.split * 100)}%`);
      // a year tag goes when its side is too narrow to hold it
      for (const [cls, room] of [["a", x - free.left], ["b", w - free.right - x]]) { const tag = handle.querySelector("." + cls); tag.classList.toggle("off", room < 28 + tag.offsetWidth); }
      degrees();
    }
    function moveSplit(v) {
      if (!wrap) return;
      const w = opts.container.clientWidth;
      state.compare.split = Math.min(1 - (free.right + 24) / w, Math.max((free.left + 24) / w, v));
      layoutSplit();
    }
    function tagSplit() {
      if (!handle) return;
      handle.querySelector(".a").textContent = state.compare.a;
      handle.querySelector(".b").textContent = state.compare.b;
      handle.setAttribute("aria-label", opts.splitLabel ? opts.splitLabel(state.compare.a, state.compare.b) : "Swipe");
    }
    function openCompare() {
      if (wrap) return;
      wrap = document.createElement("div");
      wrap.className = "geo-compare-a";
      opts.container.appendChild(wrap);
      side = makeMap(wrap, style, main.getCenter(), main.getZoom(), opts.still);
      const mine = side;
      hold();
      setWheel(wheel);
      side.once("style.load", () => { if (side !== mine) return; tuneBasemap(side); addOverlays(side); applyState(side, half("a")); mark(side); });
      side.on("click", (e) => main.fire("click", { lngLat: e.lngLat, point: e.point, originalEvent: e.originalEvent }));
      sync(side, () => main);
      handle = document.createElement("div");
      handle.className = "geo-compare-handle";
      handle.setAttribute("role", "slider");
      handle.setAttribute("aria-valuemin", "0");
      handle.setAttribute("aria-valuemax", "100");
      handle.tabIndex = 0;
      handle.innerHTML = '<span class="geo-compare-tag a num"></span><span class="geo-compare-tag b num"></span><span class="geo-compare-knob"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 6l-5 6 5 6M15 6l5 6-5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
      opts.container.appendChild(handle);
      let dragging = false;
      handle.addEventListener("pointerdown", (e) => { dragging = true; handle.setPointerCapture(e.pointerId); });
      handle.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const r = opts.container.getBoundingClientRect();
        moveSplit((e.clientX - r.left) / r.width);
      });
      handle.addEventListener("pointerup", () => { dragging = false; });
      handle.addEventListener("pointercancel", () => { dragging = false; });
      handle.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        moveSplit(state.compare.split + (e.key === "ArrowLeft" ? -0.04 : 0.04));
      });
      const w = opts.container.clientWidth;
      moveSplit((free.left + (w - free.left - free.right) / 2) / w);
    }
    function closeCompare() {
      if (!wrap) return;
      side.remove(); wrap.remove(); handle.remove();
      side = wrap = handle = null;
      degrees();
    }
    const redraw = () => {
      applyState(main, state.compare.on ? half("b") : state);
      if (side) applyState(side, half("a"));
    };
    const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

    const api = {
      map: main, state, data: D, FAR,
      onChange(f) { listeners.add(f); },
      ready: () => ready,
      setYear(y) {
        state.year = +y;
        if (state.compare.on) state.compare.b = state.year;
        redraw(); emit();
      },
      setLayer(l) {
        if (!LAYERS.includes(l) || l === state.layer) return;
        state.layer = l;
        redraw(); emit();
      },
      setCompare(on, a, b) {
        state.compare.on = !!on;
        if (a) state.compare.a = +a;
        if (b) state.compare.b = +b;
        if (on) { state.year = state.compare.b; openCompare(); tagSplit(); layoutSplit(); } else closeCompare();
        redraw(); emit();
      },
      /* The part of the window that no panel covers. Every camera move aims at it. */
      setFree(pad, refit) { free = pad; hold(); moveSplit(state.compare.split); if (refit && lastBox) this.fit(lastBox, 300); },
      setNight(on) { state.night = on; redraw(); },
      fit(box, ms) {
        lastBox = box;
        main.fitBounds([[box[0], box[1]], [box[2], box[3]]], { padding: free, maxZoom: 13.6, duration: calm() ? 0 : ms ?? 900, essential: true });
      },
      forget() { lastBox = null; },
      /* Pan only when a panel hides the point */
      reveal(lon, lat) {
        const p = main.project([lon, lat]), w = opts.container.clientWidth, h = opts.container.clientHeight;
        if (p.x > free.left && p.x < w - free.right && p.y > free.top && p.y < h - free.bottom) return;
        main.easeTo({ center: [lon, lat], offset: [(free.left - free.right) / 2, (free.top - free.bottom) / 2], duration: calm() ? 0 : 500 });
      },
      select(kind, id) {
        marks.pick = [kind, id];
        if (kind === "corridor") marks.probe = at(id); // outline of the strip, drawn like a circle
        markAll();
      },
      /* Frame of a chosen area [west, south, east, north]; without one the frame goes */
      frame(b) {
        const ring = b && [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]];
        marks.area = { type: "FeatureCollection", features: ring ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } }] : [] };
        markAll();
      },
      preload(y) {
        for (const id of Object.keys(IMAGES)) if (id !== "forest" && main.getLayer(id) && main.getLayoutProperty(id, "visibility") !== "none") new Image().src = at(IMAGES[id](y));
      },
      probe(lon, lat, km) {
        const features = [];
        if (lon != null) features.push({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: {} });
        if (km) {
          const [x0, y0, x1, y1] = ringBox(lon, lat, km), ring = [];
          for (let i = 0; i <= 72; i++) { const a = (i / 72) * 2 * Math.PI; ring.push([(x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(a), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(a)]); }
          features.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: {} });
        }
        marks.probe = { type: "FeatureCollection", features };
        markAll();
      },
    };
    return api;
  }

  global.GeoCore = { HOME, create, loadData, pointInfo, lossAround, lossIn, lossEdges, flip, dim, toMerc, districtOf, ringBox, fold, LAYERS, get data() { return D; } };
})(typeof window === "undefined" ? globalThis : window);
