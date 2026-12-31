/* Istanbul Airport in the opening. While the trees fall the platform is levelled, then runways and aprons are paved, the terminal rises
   under cranes and dump trucks drive; after the opening planes stand at the gates and take off. Outlines from OpenStreetMap, model and
   times from src/26_airport_model.py. Trucks, cranes and planes are drawn larger than life, as the trees are. */
(function () {
  "use strict";
  const OPEN = 5.3, UNIT = .0005, STRIDE = 20;
  const VERT = (COMMON) => `${COMMON}
    in vec3 aP; in float aB, aO; in vec3 aN; in vec4 aC, aT; uniform vec2 uAt; uniform float uUp, uFlat; out vec4 vC;
    void put(vec3 w, vec3 n, float on) {
      if (on <= .001 || uMap > .98) { gl_Position = vec4(2., 2., 2., 1.); return; }
      if (uFlat > .5) { w.xz -= uSun.xz / uSun.y * w.y; w.y = .004; }
      w.xz += (uAt - uC) * uKm; w.y = w.y * (1. - uMap) + hill(uAt); gl_Position = uVP * vec4(w, 1.);
      vec3 c = aC.rgb * light(normalize(n)) * mix(.42, 1.08, aO) * uExpo + vec3(1., .8, .52) * aC.a * uNight;
      vC = uFlat > .5 ? vec4(.03, .06, .05, .45) : vec4(mix(c, uAir_, haze(w)), 1.);
    }`;
  /* a building grows from its own foot between two dates */
  const SITE = (COMMON) => VERT(COMMON) + `
    void main() {
      vec3 when = aT.xyz * 12.75; float q = clamp((uT - when.x) / max(when.y - when.x, .04), 0., 1.);
      q = 1. - pow(1. - q, 2.); if (when.z > 0.) q *= 1. - smoothstep(when.z, when.z + .3, uT);
      put(vec3(aP.x, (aB + (aP.y - aB) * q) * uUp, aP.z) * ${UNIT}, vec3(aN.x * uUp, aN.y, aN.z * uUp), q);
    }`;
  /* cranes, trucks and planes. iA: x and z in km from the terminal, heading, size; iB: first and last date, height in km, pitch */
  const PART = (COMMON) => VERT(COMMON) + `
    in vec4 iA, iB;
    void main() {
      float on = smoothstep(iB.x, iB.x + .3, uT) * (iB.y > 0. ? 1. - smoothstep(iB.y, iB.y + .3, uT) : 1.), c = cos(iA.z), s = sin(iA.z), a = cos(iB.w), b = sin(iB.w);
      vec3 p = aP * ${UNIT} * iA.w * on, n = vec3(aN.x * a - aN.y * b, aN.x * b + aN.y * a, aN.z); p = vec3(p.x * a - p.y * b, p.x * b + p.y * a, p.z);
      put(vec3(iA.x + p.x * c - p.z * s, iB.z + p.y, iA.y + p.x * s + p.z * c), vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c), on);
    }`;
  const FRAG = `#version 300 es
    precision mediump float; in vec4 vC; out vec4 o; void main() { o = vC; }`;

  /* what the opening needs at once: the plan of times, the model and its list of parts */
  async function load(get, bitmap) {
    const [info, bin, site] = await Promise.all([get("airport.json").then((r) => r.json()), get("airport.bin").then((r) => r.arrayBuffer()), bitmap("airport_site.png", { colorSpaceConversion: "none", premultiplyAlpha: "none" })]);
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); c.width = site.width; c.height = site.height; g.drawImage(site, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data, [x0, y0, x1, y1] = info.box, w = c.width, h = c.height;
    /* a tree that still stands beside a runway moves off the pavement to the nearest free spot */
    const taken = (i, j) => i >= 0 && j >= 0 && i < w && j < h && px[4 * (j * w + i) + 2] > 127;
    const aside = (x, y) => {
      const i = Math.floor((x - x0) / (x1 - x0) * w), j = Math.floor((y - y0) / (y1 - y0) * h);
      if (!taken(i, j)) return [x, y];
      for (let r = 2; r < w; r += 2) for (let k = 0; k < 24; k++) { const a = i + Math.round(r * Math.cos(k * .2618)), b = j + Math.round(r * Math.sin(k * .2618)); if (!taken(a, b)) return [x0 + (a + .5) / w * (x1 - x0), y0 + (b + .5) / h * (y1 - y0)]; }
      return [x, y];
    };
    return { info, bin, site, aside };
  }

  function mount(gl, { info, bin }, { COMMON, program, vao, use, blend }) {
    const S = program(SITE(COMMON), FRAG), P = program(PART(COMMON), FRAG), mesh = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, mesh); gl.bufferData(gl.ARRAY_BUFFER, bin, gl.STATIC_DRAW);
    const shape = (Q) => { gl.bindBuffer(gl.ARRAY_BUFFER, mesh); for (const [n, size, type, norm, at] of [["aP", 3, gl.SHORT, false, 0], ["aB", 1, gl.SHORT, false, 6], ["aN", 3, gl.BYTE, true, 8], ["aO", 1, gl.UNSIGNED_BYTE, true, 11], ["aC", 4, gl.UNSIGNED_BYTE, true, 12], ["aT", 4, gl.UNSIGNED_BYTE, true, 16]]) { const k = Q.a[n]; if (k === undefined) continue; gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, size, type, norm, STRIDE, at); } };
    const siteVao = vao(() => shape(S)), M = 1 / 1000;
    /* one buffer per kind: eight numbers for each piece */
    const kind = (part, n) => { const b = gl.createBuffer(), d = new Float32Array(8 * n), [first, count] = info.parts[part]; return { b, d, n, first, count, v: vao(() => { shape(P); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); for (const [k, at] of [[P.a.iA, 0], [P.a.iB, 16]]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, at); gl.vertexAttribDivisor(k, 1); } }) }; };
    const put = (k, i, ...v) => k.d.set(v, 8 * i), send = (k) => { gl.bindBuffer(gl.ARRAY_BUFFER, k.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, k.d); };

    const cranes = info.cranes, top = info.crane_m || 70, mast = kind("crane_mast", cranes.length), jib = kind("crane_jib", cranes.length), BIG = 3.1;
    cranes.forEach(([x, z, h, from, to], i) => put(mast, i, x * M, z * M, i, BIG * h / top, from, to, 0, 0)); send(mast);
    /* stands far enough apart for planes of this size */
    const gates = [], WING = 2.1; for (const g of info.gates) if (gates.every((q) => Math.hypot(q[0] - g[0], q[1] - g[1]) > 64 * WING)) gates.push(g);
    const parked = kind("plane", gates.length); gates.forEach(([x, z, a], i) => put(parked, i, x * M, z * M, a, WING, OPEN + .1 + ((i * 7) % 11) * .06, 0, 0, 0)); send(parked);

    /* trucks follow the haul roads, each at its own distance */
    const roads = info.haul.map((line) => { const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); return { line, at, long: at[at.length - 1] }; });
    const fleet = roads.flatMap((r, i) => Array.from({ length: Math.max(3, Math.round(r.long / 1100)) }, (_, k, n = Math.max(3, Math.round(r.long / 1100))) => ({ r, off: (k + .37 * i) / n, back: k % 2 })));
    const on = (r, s) => { let i = 1; while (i < r.at.length - 1 && s > r.at[i]) i++; const k = clampTo((s - r.at[i - 1]) / Math.max(1, r.at[i] - r.at[i - 1])), a = r.line[i - 1], b = r.line[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const clampTo = (x) => Math.min(1, Math.max(0, x)), trucks = kind("truck", fleet.length), flying = kind("plane", 2), away = info.runways.filter((r) => r.open <= OPEN + .1);
    function drive(sec) {
      fleet.forEach(({ r, off, back }, i) => { const u = (off + sec * 190 / r.long * (back ? -1 : 1)) % 1, s = (u < 0 ? u + 1 : u) * r.long, p = on(r, s), q = on(r, s + (back ? -60 : 60)), side = back ? 45 : -45, a = Math.atan2(q[1] - p[1], q[0] - p[0]); put(trucks, i, (p[0] - Math.sin(a) * side * .5) * M, (p[1] + Math.cos(a) * side * .5) * M, a, 8, 1.7, 4.9, 0, 0); });
      cranes.forEach(([x, z, h, from, to], i) => put(jib, i, x * M, z * M, i * 1.9 + .55 * Math.sin(sec * .22 + i * 2.1) + sec * .03 * (i % 2 ? 1 : -1), BIG * h / top, from, to, 0, 0));
      /* one plane takes off, another one lands, both towards the Black Sea */
      [0, 1].forEach((k) => {
        const r = away[k % away.length]; if (!r) return;
        const [a, b] = r.a[1] > r.b[1] ? [r.a, r.b] : [r.b, r.a], long = Math.hypot(b[0] - a[0], b[1] - a[1]), t = (sec + 7 * k) % 15, dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
        let s, y = 0, up = 0, size = WING * 1.1;
        if (!k) { s = 60 + 46 * t * t; const l = Math.max(0, s - long * .62); y = l * .16; up = .2 * clampTo(l / 500); size *= clampTo((15 - t) / 2) * clampTo(t * 2); }
        else { const e = clampTo(t / 11); s = -5200 + (long * .82 + 5200) * (1 - (1 - e) ** 2.2); y = Math.max(0, 150 - s) * .1; up = y > 0 ? .06 : 0; size *= clampTo(t) * clampTo((14 - t) / 1.2); }
        put(flying, k, (a[0] + (b[0] - a[0]) / long * s) * M, (a[1] + (b[1] - a[1]) / long * s) * M, dir, Math.max(.001, size), OPEN + .3, 0, y * 2 * M, up);
      });
      for (const k of [trucks, jib, flying]) send(k);
    }
    function pass(k, flat) {
      use(S, k); gl.uniform2fv(S.u.uAt, info.at); gl.uniform1f(S.u.uUp, 3.4); gl.uniform1f(S.u.uFlat, flat); gl.bindVertexArray(siteVao); gl.drawArrays(gl.TRIANGLES, ...info.parts.site);
      use(P, k); gl.uniform2fv(P.u.uAt, info.at); gl.uniform1f(P.u.uUp, 1); gl.uniform1f(P.u.uFlat, flat);
      for (const q of [mast, jib, trucks, parked, flying]) { gl.bindVertexArray(q.v); gl.drawArraysInstanced(gl.TRIANGLES, q.first, q.count, q.n); }
    }
    /* shadows first: the stencil lets every spot on the ground darken only once */
    function draw(k, sec, time) {
      if (time < 1.4) return;
      drive(sec);
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-3, -6); blend(true); pass(k, 1); blend(false); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.STENCIL_TEST);
      pass(k, 0);
    }
    return { draw };
  }
  window.GeoAirport = { load, mount };
})();
