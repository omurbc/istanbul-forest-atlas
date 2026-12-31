/* Loss by district: the province as a model, cut into its 39 districts. The top of a block is the satellite picture of 2026 on its
   relief, the sides show the soil, the height is the area of trees lost there. Outlines from src/28_district_blocks.py, heights from
   annual.json. Plain WebGL 2; without it the same map lies flat as SVG. */
(function () {
  "use strict";
  const AT = "data/hero/", REV = new URL(document.currentScript.src).search, RAD = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  /* km of the model: base under every block, edge of the map of heights around the frame */
  const HOME = -10, SWING = 21, LIFT = .8, NIGHT = [.663, .753, .863].map((v) => v * .72), SPOT = { Silivri: [.0138, .6119], "Çatalca": [.1087, .1857], "Şile": [.7705, .605], "Eyüpsultan": [.475, .5048] }, BASE = 1.2, EDGE = 14, SUN = [-.5, .7, .51].map((v, _, a) => v / Math.hypot(...a));

  /* space in km around the middle of the frame: x to the east, y up, z to the south */
  const COMMON = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2D;
    uniform mat4 uVP; uniform vec3 uSun, uExpo; uniform vec4 uD[39]; uniform vec4 uBox; uniform vec2 uKm; uniform float uTop, uLift, uFine; uniform sampler2D uHigh, uNear, uFar;
    vec2 at(vec2 p) { return (p - uBox.xy) / uBox.zw; }`;
  const LIGHT = `
    /* way to the sun through the map of heights. The light has a size: the farther the edge, the softer its shadow */
    float sun(vec3 p) {
      float v = 1., t = .3;
      for (int i = 0; i < 40; i++) {
        vec3 q = p + uSun * t; vec2 m = at(q.xz); if (q.y > uTop || m.x < 0. || m.y > 1.) break;
        float w = .09 * t; v = min(v, .5 + .5 * (q.y - textureLod(uHigh, m, log2(max(1., w * uFine))).r) / w);
        if (v <= 0.) return 0.;
        t *= 1.13;
      }
      return v * v * (3. - 2. * v);
    }
    /* open sky over a point: what the heights around it leave */
    float sky(vec3 p, vec2 n) {
      float a = texture(uNear, at(p.xz + n * 1.1)).r - p.y, b = texture(uFar, at(p.xz + n * 6.)).r - p.y;
      return (1. - .5 * clamp(a / 1.6, 0., 1.)) * (1. - .5 * clamp(b / 8., 0., 1.));
    }
    vec3 lin(vec3 c) { return c * c; }
    vec3 lit(vec3 c, vec3 n, float s, float a) {
      return sqrt(c * (vec3(1.18, 1.12, 1.) * max(dot(n, uSun), 0.) * s + vec3(.42, .47, .54) * a * (.6 + .4 * n.y) + vec3(.13, .125, .12) * a * (1. - n.y))) * uExpo;
    }`;
  const TOP_V = `${COMMON}
    in vec4 aA; out vec3 vP; out float vG;
    void main() { vec4 d = uD[int(aA.w + .5)]; vP = vec3(aA.x, d.x + aA.z * uLift, aA.y); vG = d.z; gl_Position = uVP * vec4(vP, 1.); }`;
  const TOP_F = `${COMMON}${LIGHT}
    in vec3 vP; in float vG; out vec4 o; uniform sampler2D uSat, uRelief; uniform vec2 uTexel; uniform float uSlope;
    void main() {
      vec2 f = vP.xz / uKm + .5, e = uTexel;
      vec4 s = texture(uSat, f); vec3 c = lin(s.rgb / max(s.a, .02));
      vec2 g = vec2(texture(uRelief, f - vec2(e.x, 0.)).r - texture(uRelief, f + vec2(e.x, 0.)).r, texture(uRelief, f - vec2(0., e.y)).r - texture(uRelief, f + vec2(0., e.y)).r) * uSlope;
      vec3 n = normalize(vec3(g.x, 1., g.y));
      c = lit(c, n, sun(vP + vec3(0., .06, 0.)), sky(vP, vec2(0.)));
      o = vec4(mix(c, sqrt(c), .22 * vG), 1.);
    }`;
  const WALL_V = `${COMMON}
    in vec4 aA, aB; out vec3 vP, vN; out vec2 vS; out float vG;
    void main() {
      vec4 d = uD[int(aA.w + .5)]; float top = d.x + aA.z * uLift;
      vP = vec3(aA.x, mix(d.y, top, aB.w), aA.y); vN = vec3(aB.x, 0., aB.y); vS = vec2(aB.z, top - vP.y); vG = d.z; gl_Position = uVP * vec4(vP, 1.);
    }`;
  const WALL_F = `${COMMON}${LIGHT}
    in vec3 vP, vN; in vec2 vS; in float vG; out vec4 o; uniform sampler2D uSat, uSoil; uniform vec2 uCut;
    float spot(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
    float wave(float x) { float i = floor(x), f = x - i; return mix(spot(i), spot(i + 1.), f * f * (3. - 2. * f)); }
    void main() {
      vec3 n = normalize(vN); float q = max(vS.y, 0.);
      vec3 c = lin(texture(uSoil, vec2(vS.x, q) / uCut).rgb);
      /* the plants of the top hang over the cut */
      vec4 s = texture(uSat, (vP.xz - n.xz * .12) / uKm + .5); float hang = .16 + .34 * wave(vS.x * 2.6) * wave(vS.x * 7.1 + 3.);
      c = mix(lin(s.rgb / max(s.a, .02)) * .8, c, smoothstep(hang - .06, hang + .08, q));
      vec3 p = vP + n * .32;
      c = lit(c, normalize(n + vec3(0., .16, 0.)), dot(n, uSun) > 0. ? sun(p) : 0., sky(vP, n.xz) * mix(.55, 1., smoothstep(0., 1.6, vP.y)));
      o = vec4(mix(c, sqrt(c), .22 * vG), 1.);
    }`;
  /* the cut edge catches the light, so that two green blocks of the same height stay two */
  const RIM_V = `${COMMON}
    in vec4 aA, aB; out float vA, vG; out vec3 vP; void main() { vec4 d = uD[int(aA.w + .5)]; vec2 p = aA.xy - aB.xy * .34 * (1. - aB.w); vP = vec3(p.x, d.x + aA.z * uLift + .02, p.y); vA = aB.w; vG = d.z; gl_Position = uVP * vec4(vP, 1.); }`;
  const RIM_F = `${COMMON}${LIGHT}
    in float vA, vG; in vec3 vP; out vec4 o;
    void main() { vec3 c = lit(vec3(.66, .58, .42), vec3(0., 1., 0.), sun(vP), sky(vP, vec2(0.))); o = vec4(mix(c, sqrt(c), .22 * vG), 1.) * smoothstep(0., .5, vA) * .8; }`;
  /* the trees of the opening that still stand (one for 10 ha, none on pale ground or on an edge): crowns with their own light and shade */
  const TREE_V = `${COMMON}${LIGHT}
    in vec2 aQ; in vec4 iT; uniform vec3 uRight, uUp, uBack; uniform float uTree, uReliefKm; uniform sampler2D uRelief, uSat; out vec2 vQ; flat out vec3 vC, vS; flat out float vR;
    void main() {
      vec4 d = uD[int(iT.w + .5)]; vec2 f = iT.xy / uKm + .5; vec4 g = textureLod(uSat, f, 1.5); vec3 m = g.rgb / max(g.a, .02); float s = uTree * mix(.76, 1.26, fract(iT.z * 7.31)) * smoothstep(.56, .4, dot(m, vec3(.35, .5, .15)));
      if (s < .1) { gl_Position = vec4(2., 2., 2., 1.); return; }
      vec3 p = vec3(iT.x, d.x + (texture(uRelief, f).r * uReliefKm - d.w) * uLift, iT.y), c = p + vec3(0., .42 * s, 0.);
      vQ = aQ; vR = iT.z; vC = lin(m); vS = vec3(sun(p + vec3(0., s, 0.)), sky(p + vec3(0., s, 0.), vec2(0.)), d.z);
      gl_Position = uVP * vec4(c + (uRight * aQ.x * .5 + uUp * aQ.y * .56) * s + uBack * .3 * s, 1.);
    }`;
  const TREE_F = `${COMMON}${LIGHT}
    in vec2 vQ; flat in vec3 vC, vS; flat in float vR; uniform vec3 uRight, uUp, uBack; out vec4 o;
    float spot(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + vR * 91.7) * 43758.5453); }
    float leaf(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(spot(i), spot(i + vec2(1., 0.)), f.x), mix(spot(i + vec2(0., 1.)), spot(i + 1.), f.x), f.y); }
    void main() {
      float k = leaf(vQ * 2.6 + 9.), r = length(vQ) + .3 * (k - .5), a = clamp((.86 - r) / max(fwidth(r), .001) + .5, 0., 1.);
      if (a < .05) discard;
      vec3 n = normalize(uRight * vQ.x + uUp * vQ.y + uBack * sqrt(max(0., 1. - r * r)) + (leaf(vQ * 5.) - .5) * .7);
      vec3 c = (mix(vec3(.03, .066, .02), vec3(.082, .12, .034), vR * vR) + vC * .35) * mix(.8, 1.5, clamp(dot(vC, vec3(6.)) , 0., 1.));
      c = lit(c * mix(.75, 1.25, k), n, vS.x * smoothstep(-1.1, .1, vQ.y), vS.y * smoothstep(-1.3, .4, vQ.y));
      o = vec4(mix(c, sqrt(c), .22 * vS.z), a);
    }`;
  /* the page is the ground: only the shadow is drawn */
  const PAGE_V = `${COMMON}
    in vec2 aQ; out vec3 vP; void main() { vP = vec3(aQ.x, 0., aQ.y); gl_Position = uVP * vec4(vP, 1.); }`;
  const PAGE_F = `${COMMON}${LIGHT}
    in vec3 vP; out vec4 o; uniform vec4 uShade; uniform vec2 uPage;
    void main() {
      float f = .6 * sun(vP + vec3(0., .02, 0.)) + .4 * sky(vP, vec2(0.));
      float a = uShade.a * (1. - sqrt(f)) + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
      /* no hard cut where the picture ends */
      vec2 q = min(gl_FragCoord.xy, uPage - gl_FragCoord.xy); o = vec4(uShade.rgb, 1.) * clamp(a, 0., 1.) * smoothstep(0., .02 * uPage.x, min(q.x, q.y));
    }`;
  const HIGH_V = `${COMMON}
    in vec4 aA; out float vY; void main() { vec4 d = uD[int(aA.w + .5)]; vY = d.x + aA.z * uLift; gl_Position = vec4(at(aA.xy) * 2. - 1., 0., 1.); }`;
  const HIGH_F = `#version 300 es
    precision highp float; in float vY; out vec4 o; void main() { o = vec4(vY, 0., 0., 1.); }`;
  const BLUR_V = `#version 300 es
    in vec2 aQ; out vec2 vQ; void main() { vQ = aQ * .5 + .5; gl_Position = vec4(aQ, 0., 1.); }`;
  const BLUR_F = `#version 300 es
    precision highp float; in vec2 vQ; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep;
    void main() { float v = 0., w = 0.; for (int i = -8; i <= 8; i++) { float k = float(i) / 3.2, g = exp(-.5 * k * k); v += g * texture(uTex, vQ + uStep * k).r; w += g; } o = vec4(v / w, 0., 0., 1.); }`;

  const FULL_F = `#version 300 es
    precision mediump float; out vec4 o; void main() { o = vec4(1.); }`;

  let files = null;
  const load = () => files = files || (async () => {
    const small = matchMedia("(max-width: 599px), (max-height: 599px)").matches, get = (f) => fetch(AT + f + REV).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; });
    const bitmap = async (f, o) => createImageBitmap(await (await get(f)).blob(), o);
    const [info, bin, sat, relief, soil] = await Promise.all([get("blocks.json").then((r) => r.json()), get("blocks.bin").then((r) => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()),
      bitmap(`s26${small ? "_s" : ""}.webp`, { premultiplyAlpha: "premultiply" }), bitmap("blocks_relief.webp", { colorSpaceConversion: "none", premultiplyAlpha: "none" }), bitmap("blocks_soil.webp")]);
    const trees = await get("trees.bin").then((r) => r.arrayBuffer()).catch(() => null);
    return { info, bin, sat, relief, soil, trees };
  })();

  /* ------------------------------------------------------------- the model */
  function model(canvas, { info, bin, sat, relief, soil, trees }, loss) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, stencil: true, powerPreference: "high-performance" });
    if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) return null;
    const [KW, KH] = info.km, N = info.districts.length, BOX = [-KW / 2 - EDGE, -KH / 2 - EDGE, KW + 2 * EDGE, KH + 2 * EDGE];
    function program(v, f) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, a = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace("[0]", ""); u[n] = gl.getUniformLocation(p, n); }
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
      return { p, u, a };
    }
    const T = program(TOP_V, TOP_F), S = program(WALL_V, WALL_F), G = program(PAGE_V, PAGE_F), E = program(RIM_V, RIM_F), F = program(TREE_V, TREE_F), O = program(BLUR_V, FULL_F), M = program(HIGH_V, HIGH_F), B = program(BLUR_V, BLUR_F);

    /* tops: x, z, relief over the mean of the district in km, district. sides: the same, then normal, way along the outline, foot or rim */
    const n = info.n, X = new Uint16Array(bin, 0, n), Y = new Uint16Array(bin, 2 * n, n), tri = new Uint16Array(bin, 4 * n, 3 * info.t), R = new Uint8Array(bin, 4 * n + 6 * info.t, n), tops = new Float32Array(4 * n), side = [], sideTri = [];
    info.districts.forEach((d, k) => {
      for (let i = d.v[0]; i < d.v[0] + d.v[1]; i++) tops.set([(X[i] / 65535 - .5) * KW, (Y[i] / 65535 - .5) * KH, (R[i] / 255 * info.relief_m - d.m) / 1000, k], 4 * i);
      for (const [first, m] of d.rings) {
        const at = (i) => 4 * (first + ((i % m) + m) % m), x = (i) => tops[at(i)], z = (i) => tops[at(i) + 1], long = (i) => Math.hypot(x(i + 1) - x(i), z(i + 1) - z(i)), v0 = side.length / 8;
        let s = 0;
        for (let i = 0; i <= m; i++) {
          let nx = 0, nz = 0;
          for (const way of [1, -1]) for (let j = way > 0 ? i : i - 1, left = .5; left > 0; j += way) { const l = long(j), w = Math.min(left, l) / l; nx += (z(j + 1) - z(j)) * w; nz -= (x(j + 1) - x(j)) * w; left -= l; }
          const l = Math.hypot(nx, nz) || 1;
          for (const up of [0, 1]) side.push(x(i), z(i), tops[at(i) + 2], k, nx / l, nz / l, s, up);
          s += long(i);
          if (i < m) { const a = v0 + 2 * i; sideTri.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
        }
      }
    });
    const buffer = (data, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
    const link = (Q, name, size, stride, at) => { const k = Q.a[name]; if (k === undefined) return; gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, size, gl.FLOAT, false, stride, at); };
    const vao = (fill) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); fill(); gl.bindVertexArray(null); return v; };
    const topBuf = buffer(tops), triBuf = buffer(tri, gl.ELEMENT_ARRAY_BUFFER), onTop = (Q) => vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, topBuf); link(Q, "aA", 4, 16, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triBuf); });
    const topVao = onTop(T), highVao = onTop(M), sideBuf = buffer(new Float32Array(side)), sideIdx = buffer(new Uint32Array(sideTri), gl.ELEMENT_ARRAY_BUFFER), onSide = (Q) => vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, sideBuf); link(Q, "aA", 4, 32, 0); link(Q, "aB", 4, 32, 16); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sideIdx); }), sideVao = onSide(S), rimVao = onSide(E);
    const far = KW * .95, pageVao = vao(() => { buffer(new Float32Array([-far, -far, far, -far, -far, far, far, far])); link(G, "aQ", 2, 0, 0); }), quadVao = vao(() => { buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); link(B, "aQ", 2, 0, 0); }), fullVao = vao(() => { buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); link(O, "aQ", 2, 0, 0); });

    /* which district lies at a place: outlines painted once, one shade for each */
    const FINE = 6, gw = Math.round(KW * FINE), gh = Math.round(KH * FINE), place = new Uint8Array(gw * gh);
    {
      const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); c.width = gw; c.height = gh;
      info.districts.forEach((d, k) => { g.fillStyle = `rgb(${6 * (k + 1)},0,0)`; g.beginPath(); for (const [first, m] of d.rings) { for (let i = first; i < first + m; i++) g[i === first ? "moveTo" : "lineTo"](X[i] / 65535 * gw, Y[i] / 65535 * gh); g.closePath(); } g.fill("evenodd"); });
      const px = g.getImageData(0, 0, gw, gh).data; for (let i = 0; i < place.length; i++) if (px[4 * i + 3] > 127) place[i] = Math.round(px[4 * i] / 6);
    }
    const over = (x, z) => { const i = Math.floor((x / KW + .5) * gw), j = Math.floor((z / KH + .5) * gh); return i < 0 || j < 0 || i >= gw || j >= gh ? 0 : place[j * gw + i]; };
    /* no tree on an edge, and a clearing in front of the border with a neighbour: there the crowns would hide the cut */
    const clear = (x, z, k) => [-.46, .46].every((e) => over(x + e, z) === k && over(x, z + e) === k) && [.7, 1, 1.3, 1.6].every((e) => { const o = over(x, z - e); return !o || o === k; });
    let wood = null;
    if (trees) {
      const m = trees.byteLength / 6, xy = new Uint16Array(trees, 0, 2 * m), yr = new Uint8Array(trees, 4 * m, m), rd = new Uint8Array(trees, 5 * m, m), list = [];
      for (let i = 0; i < m; i++) if (!yr[i]) { const x = (xy[2 * i] / 65535 - .5) * KW, z = (xy[2 * i + 1] / 65535 - .5) * KH, k = over(x, z); if (k && clear(x, z, k)) list.push(x, z, rd[i] / 255, k - 1); }
      wood = { n: list.length / 4, vao: vao(() => { buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); link(F, "aQ", 2, 0, 0); buffer(new Float32Array(list)); link(F, "iT", 4, 16, 0); gl.vertexAttribDivisor(F.a.iT, 1); }) };
    }

    /* pictures and the map of heights with its two blurred copies */
    const UNIT = { sat: 0, relief: 1, soil: 2, high: 3, near: 4, far: 5, tmp: 6 }, sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    function picture(unit, img, round) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, round ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (sharper) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    function field(unit, w, mips) {
      const h = Math.round(w * BOX[3] / BOX[2]), f = gl.createFramebuffer(), t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips || 1, gl.R16F, w, h);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { f, w, h, unit };
    }
    picture(UNIT.sat, sat); picture(UNIT.relief, relief); picture(UNIT.soil, soil, true);
    const high = field(UNIT.high, 1080, 7), near = field(UNIT.near, 540), wide = field(UNIT.far, 270), tmpN = field(UNIT.tmp, 540), tmpW = field(UNIT.tmp + 1, 270);

    /* heights */
    const most = Math.max(...loss), D = new Float32Array(4 * N), K = { tree: .52, tall: 27, tilt: 37, fov: 20, lift: 3.2, slope: 3 };
    let W = 1, H = 1, vp = new Float32Array(16), cam = null, light = null, framed = null, reach = 0, ink = { expo: [1, 1, 1], shade: [.07, .12, .12, .9] };
    const set = (k, up, lift, glow) => { D[4 * k] = BASE + K.tall * loss[k] / most * up + lift; D[4 * k + 1] = lift; D[4 * k + 2] = glow; D[4 * k + 3] = info.districts[k].m / 1000; };
    const hull = []; for (let i = 0; i < side.length; i += 8 * 10) hull.push([side[i], side[i + 1], side[i + 3]]);

    /* camera: the whole model fits into the box at every angle and never comes closer than at the first one */
    function camera(turn, box, first) {
      const t = K.tilt * RAD, F = 1 / Math.tan(K.fov * RAD / 2), asp = W / H, st = Math.sin(t), ct = Math.cos(t);
      const fit = (angle, d) => {
        const su = Math.sin(angle * RAD), cu = Math.cos(angle * RAD), pts = []; let e = null;
        for (const [x, z, k] of hull) for (const y of [0, BASE + K.tall * loss[k] / most]) pts.push([x * cu - z * su, -x * su * st + y * ct - z * cu * st, x * su * ct + y * st + z * cu * ct]);
        const look = () => { e = [1e9, -1e9, 1e9, -1e9]; for (const [a, b, c] of pts) { const px = F / asp * a / (d - c), py = F * b / (d - c); if (px < e[0]) e[0] = px; if (px > e[1]) e[1] = px; if (py < e[2]) e[2] = py; if (py > e[3]) e[3] = py; } };
        for (let i = 0; i < 4; i++) { look(); d *= Math.max((e[1] - e[0]) / (2 * box.w / W), (e[3] - e[2]) / (2 * box.h / H)); }
        if (d < reach) d = reach;
        look(); return { d, e, su, cu };
      };
      if (box !== framed) { framed = box; reach = 0; reach = fit(first, 480).d; }
      const { d, e, su, cu } = fit(turn, reach), back = [su * ct, st, cu * ct], right = [cu, 0, -su], up = [-su * st, ct, -cu * st];
      const sx = 2 * (box.x + box.w / 2) / W - 1 - (e[0] + e[1]) / 2, sy = 1 - 2 * (box.y + box.h) / H - e[2], n_ = d - 150, f_ = d + 170, A = (f_ + n_) / (n_ - f_), Z = 2 * f_ * n_ / (n_ - f_);
      const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, 0, 0, -d, 1], proj = [F / asp, 0, 0, 0, 0, F, 0, 0, -sx, -sy, A, -1, 0, 0, Z, 0];
      vp.fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let j = 0; j < 4; j++) vp[4 * c + r] += proj[4 * j + r] * view[4 * c + j];
      cam = { back, right, up, d, F, asp, sx, sy }; light = [cu * SUN[0] + su * SUN[2], SUN[1], -su * SUN[0] + cu * SUN[2]];
    }
    const project = (x, y, z) => { const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; return [(.5 + .5 * (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w) * W, (.5 - .5 * (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w) * H]; };

    /* upper outline of the model on the screen, one value for 8 px, and the highest point of every block: labels stand above them */
    const line = new Float32Array(1024), crest = new Float32Array(N);
    function skyline() {
      line.fill(H); crest.fill(H);
      for (let i = 0, px = 0, py = 0; i < side.length; i += 16) {
        const k = side[i + 3], [x, y] = project(side[i], D[4 * k] + side[i + 2] * K.lift, side[i + 1]), b0 = Math.round(x / 8);
        if (y < crest[k]) crest[k] = y;
        if (b0 >= 0 && b0 < 1024 && y < line[b0]) line[b0] = y;
        if (side[i + 6] && x !== px) for (let b = Math.max(0, Math.ceil(Math.min(x, px) / 8)); b <= Math.min(1023, Math.max(x, px) / 8); b++) line[b] = Math.min(line[b], py + (y - py) * (8 * b - px) / (x - px));
        px = x; py = y;
      }
      return { line, crest };
    }
    /* the point where a label stands: on the ground of its block */
    const spots = info.districts.map((d) => { const [fx, fy] = SPOT[d.name] || d.at, x = (fx - .5) * KW, z = (fy - .5) * KH; let near = 1e9, y = 0; for (let i = d.v[0]; i < d.v[0] + d.v[1]; i++) { const q = Math.hypot(tops[4 * i] - x, tops[4 * i + 1] - z); if (q < near) { near = q; y = tops[4 * i + 2]; } } return [x, y, z]; });
    const spot = (k) => project(spots[k][0], D[4 * k] + spots[k][1] * K.lift, spots[k][2]);
    /* the district under a point of the screen: along the ray, through the heights */
    function pick(x, y) {
      const a = (2 * x / W - 1 - cam.sx) * cam.asp / cam.F, b = (1 - 2 * y / H - cam.sy) / cam.F, v = [0, 1, 2].map((i) => cam.right[i] * a + cam.up[i] * b - cam.back[i]), eye = cam.back.map((c) => c * cam.d);
      if (v[1] > -.02) return -1;
      const end = eye[1] / -v[1], step = .15 / Math.hypot(v[0], v[2]);
      for (let s = (eye[1] - BASE - K.tall - 2) / -v[1]; s < end; s += step) { const k = over(eye[0] + v[0] * s, eye[2] + v[2] * s) - 1; if (k >= 0 && eye[1] + v[1] * s <= D[4 * k]) return k; }
      return -1;
    }

    function use(Q) {
      const u = Q.u; gl.useProgram(Q.p);
      if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp); if (u.uD) gl.uniform4fv(u.uD, D);
      gl.uniform4fv(u.uBox, BOX); gl.uniform2f(u.uKm, KW, KH); gl.uniform1f(u.uLift, K.lift); gl.uniform3fv(u.uSun, light); gl.uniform3fv(u.uExpo, ink.expo); gl.uniform1f(u.uTop, BASE + K.tall + 1.5); gl.uniform1f(u.uFine, 1.8 * high.w / BOX[2]);
      gl.uniform1i(u.uHigh, UNIT.high); gl.uniform1i(u.uNear, UNIT.near); gl.uniform1i(u.uFar, UNIT.far); gl.uniform1i(u.uSat, UNIT.sat); gl.uniform1i(u.uRelief, UNIT.relief); gl.uniform1i(u.uSoil, UNIT.soil);
    }
    function heights() {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, high.f); gl.viewport(0, 0, high.w, high.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); use(M); gl.bindVertexArray(highVao); gl.drawElements(gl.TRIANGLES, tri.length, gl.UNSIGNED_SHORT, 0);
      gl.activeTexture(gl.TEXTURE0 + UNIT.high); gl.generateMipmap(gl.TEXTURE_2D);
      gl.useProgram(B.p); gl.bindVertexArray(quadVao);
      for (const [from, to, km, way] of [[high, tmpN, .35, 0], [tmpN, near, .35, 1], [near, tmpW, 3, 0], [tmpW, wide, 3, 1]]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.uniform1i(B.u.uTex, from.unit); gl.uniform2f(B.u.uStep, way ? 0 : km / BOX[2], way ? km / BOX[3] : 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function draw() {
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
      use(T); gl.uniform2f(T.u.uTexel, 1 / relief.width, 1 / relief.height); gl.uniform1f(T.u.uSlope, info.relief_m / 1000 * K.slope / (2 * KW / relief.width)); gl.bindVertexArray(topVao); gl.drawElements(gl.TRIANGLES, tri.length, gl.UNSIGNED_SHORT, 0);
      use(S); gl.uniform2f(S.u.uCut, 48, 34); gl.bindVertexArray(sideVao); gl.drawElements(gl.TRIANGLES, sideTri.length, gl.UNSIGNED_INT, 0);
      if (wood && K.tree) { use(F); gl.uniform1f(F.u.uTree, K.tree); gl.uniform1f(F.u.uReliefKm, info.relief_m / 1000); gl.uniform3fv(F.u.uRight, cam.right); gl.uniform3fv(F.u.uUp, cam.up); gl.uniform3fv(F.u.uBack, cam.back); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.bindVertexArray(wood.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, wood.n); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        /* soft edges leave holes in the picture where it is transparent: fill the alpha of every sample that a tree covers */
        gl.stencilFunc(gl.EQUAL, 1, 255); gl.colorMask(false, false, false, true); gl.disable(gl.DEPTH_TEST); gl.useProgram(O.p); gl.bindVertexArray(fullVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.enable(gl.DEPTH_TEST); gl.colorMask(true, true, true, true); gl.disable(gl.STENCIL_TEST); }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      use(E); gl.bindVertexArray(rimVao); gl.drawElements(gl.TRIANGLES, sideTri.length, gl.UNSIGNED_INT, 0);
      use(G); gl.uniform4fv(G.u.uShade, ink.shade); gl.uniform2f(G.u.uPage, canvas.width, canvas.height); gl.bindVertexArray(pageVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }
    function size() {
      W = canvas.clientWidth; H = canvas.clientHeight; const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    return { gl, K, set, heights, camera, draw, size, skyline, spot, pick, ink, info };
  }

  /* ------------------------------------------------------------- the picture on the page */
  const TEXT = {
    tr: { name: "İlçelere göre orman kaybı, üç boyutlu harita", keys: "Sol ve sağ ok tuşları ilçeler arasında geçer, Enter ilçeyi haritada açar.", pick: "İlçe seç", of: (p, P) => `ilçedeki ormanlık alanın ${P.pcs(p)}`, head: ["İlçe", "Kayıp (ha)", "2013'teki ormanlık alana oranı"] },
    en: { name: "Tree cover loss by district, a map in three dimensions", keys: "The left and right arrow keys move between the districts, Enter opens one on the map.", pick: "Choose a district", of: (p, P) => `${P.pc(p, "en")} of its tree cover`, head: ["District", "Loss (ha)", "Share of the tree cover of 2013"] },
  };
  /* for the flat map: longitude and latitude to km from the corner of the satellite picture (UTM 35N, series of Krüger) */
  const plan = ([lon, lat]) => {
    const n = 1 / 595.514447, q = 2 * Math.sqrt(n) / (1 + n), A = .9996 * 6378.137 / (1 + n) * (1 + n * n / 4), l = (lon - 27) * RAD, i = Math.sin(lat * RAD), t = Math.sinh(Math.atanh(i) - q * Math.atanh(q * i)), x = Math.atan2(t, Math.cos(l)), y = Math.asinh(Math.sin(l) / Math.hypot(t, Math.cos(l)));
    let e = y, v = x; [n / 2 - 2 / 3 * n * n, 13 / 48 * n * n].forEach((a, j) => { const w = 2 * j + 2; e += a * Math.cos(w * x) * Math.sinh(w * y); v += a * Math.sin(w * x) * Math.cosh(w * y); });
    return [500 + A * e - 580.935, 4605.555 - A * v];
  };
  const rise = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 + 8.2 * t) * Math.exp(-8.2 * t));

  function build(el, first) {
    let P = first, m = null, W = 1, H = 1, box = null, active = -1, by = "", turn = HOME, speed = 0, goal = HOME, press = null, mouse = null, seen = false, begun = 0, done = false, held = false, frame = 0, last = 0, plane = false, small = false, mood = first.dark ? 1 : 0, order = [], stand = [], tags = [], up = [], lift = [];
    const { h } = P, canvas = h("canvas", { class: "bk-gl", "aria-hidden": "true" }), plates = h("div", { "aria-hidden": "true" }), view = h("div", { class: "bk-view", role: "application", tabindex: "0" }, canvas, plates), live = h("p", { class: "sr", "aria-live": "polite" }), table = h("div", { class: "sr" }), menu = h("select", {}), chosen = h("label", { class: "bk-pick" }, menu);
    chosen.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>');
    const row = (n) => P.D.annual.districts.find((d) => d.district === n), name = (k) => P.names(m.info.districts[k].name, P.lang), wake = () => { if (!frame && m && seen) frame = requestAnimationFrame(tick); };
    el.classList.add("bk"); el.replaceChildren(view, chosen, live, table);

    /* words, again for every change of language and theme */
    function update(next) {
      P = next; const t = TEXT[P.lang], list = [...P.D.annual.districts].sort((a, b) => b.loss_ha - a.loss_ha);
      view.setAttribute("aria-label", `${t.name}. ${t.keys}`);
      table.replaceChildren(h("table", {}, h("caption", {}, t.name), h("thead", {}, h("tr", {}, t.head.map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, list.map((d) => h("tr", {}, h("th", { scope: "row" }, h("button", { type: "button", tabindex: "-1", onclick: () => open(d.district) }, P.names(d.district, P.lang))), h("td", {}, P.num(d.loss_ha, P.lang)), h("td", {}, P.pc(d.loss_pct_of_2013_tree, P.lang)))))));
      const kept = menu.value; menu.setAttribute("aria-label", t.pick);
      menu.replaceChildren(h("option", { value: "" }, t.pick), ...list.map((d) => [d.district, P.names(d.district, P.lang)]).sort((a, b) => a[1].localeCompare(b[1], "tr")).map(([v, n]) => h("option", { value: v }, n))); menu.value = kept;
      if (plane) flat(); if (!m) return;
      tags.forEach((g, k) => { const d = row(m.info.districts[k].name); g.name.textContent = name(k); g.ha.textContent = P.ha(d.loss_ha, P.lang); g.of.textContent = d.loss_ha ? t.of(d.loss_pct_of_2013_tree, P) : ""; });
      live.textContent = ""; measure(); wake();
    }
    /* size of every label, short and with the share */
    function measure() {
      for (const wide of [0, 1]) { for (const g of tags) g.el.classList.toggle("act", !!wide); for (const g of tags) g.size[wide] = [g.el.offsetWidth, g.el.offsetHeight]; }
      tags.forEach((g, k) => { g.el.classList.toggle("act", k === active); g.snap = true; });
    }
    const lay = (k) => m.set(k, up[k], LIFT * lift[k], lift[k]);
    function resize() {
      W = view.clientWidth; H = view.clientHeight; if (!m || !W) return;
      small = W < 560; const edge = small ? 12 : (W - el.clientWidth) / 2;
      Object.assign(m.K, small ? { tall: 58, tilt: 47, tree: .95 } : { tall: 28, tilt: 37, tree: clamp(630 / W, .5, .8) });
      box = { x: edge, y: small ? 74 : 60, w: W - 2 * edge - (small ? 6 : 0), h: H - (small ? 92 : 84) };
      stand = order.slice(0, small ? 3 : 5); m.size(); measure(); up.forEach((_, k) => lay(k)); m.camera(turn, box, HOME); m.heights(); wake();
    }

    function tick(now) {
      frame = 0; if (!m) return; const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)), still = calm.matches; last = now; let busy = false, moved = false;
      if (!done && begun) {
        const t = still ? 9 : (now - begun) / 1000, n = order.length - 1;
        order.forEach((k, i) => { up[k] = rise(t - Math.max(0, .9 * ((n - i) / n) ** 3 - .2)); lay(k); }); done = t > 1.75; moved = true; busy = !done;
        if (!still && !held && begun > 0) turn = goal = HOME - 9 * (1 - rise(t / 1.75));
      }
      if (!press?.moved && (speed || turn !== goal)) {
        /* let go: the map runs on a little and comes to rest */
        const w = 9, x = turn - goal, q = speed + w * x, e = Math.exp(-w * dt); turn = goal + (x + q * dt) * e; speed = (speed - w * q * dt) * e;
        if (still || (Math.abs(turn - goal) < .02 && Math.abs(speed) < .1)) { turn = goal; speed = 0; } else busy = true;
      }
      m.camera(turn, box, HOME);
      if (mouse && !press && done) { const k = near(...mouse, 5); if (k >= 0 || by === "mouse") point(k, "mouse"); }
      lift.forEach((v, k) => { const to = k !== active ? 0 : press && !press.moved && !press.touch ? .3 : 1; if (v === to) return; const n = still ? to : v + (to - v) * (1 - Math.exp(-dt * 16)); lift[k] = Math.abs(n - to) < .01 ? to : n; lay(k); moved = true; if (lift[k] !== to) busy = true; });
      const night = P.dark ? 1 : 0; if (mood !== night) { mood = still ? night : clamp(mood + Math.sign(night - mood) * dt * 5); busy = busy || mood !== night; }
      m.ink.expo = NIGHT.map((v) => lerp(1, v, mood)); m.ink.shade = [.07, .12, .12, .9].map((v, i) => lerp(v, i === 3 ? 1 : 0, mood));
      if (moved) m.heights();
      m.draw(); if (place(dt, still)) busy = true;
      if (busy) wake();
    }

    /* labels: the largest stand on the page above the model, the active one stands over its block */
    function place(dt, still) {
      const { line, crest } = m.skyline(), taken = [], on = new Set(), dot = Math.min(devicePixelRatio || 1, 2), r = (v) => Math.round(v * dot) / dot; let busy = false;
      for (const k of active < 0 ? stand : [active, ...stand.filter((k) => k !== active)]) {
        if (up[k] < .86) continue;
        const g = tags[k], act = k === active, [w, hh] = g.size[act ? 1 : 0], [w0, h0] = g.size[0], [ax, ay] = m.spot(k);
        let x = ax - 1, side = "r", y = crest[k];
        if (x + w > W - 4) { if (ax + 1 - w >= 4) { x = ax + 1 - w; side = "l"; } else { x = clamp(ax - w / 2, 4, W - 4 - w); side = "t"; } }
        if (small || stand.includes(k)) { const wide = small ? w : w0, from = side === "l" ? ax - wide : x; for (let b = Math.max(0, Math.floor(from / 8)); b <= Math.min(1023, Math.ceil((from + wide) / 8)); b++) y = Math.min(y, line[b]); }
        y = Math.max(2, y - 12 - hh);
        const area = [x, y, x + w, y + hh];
        if (!act && taken.some((q) => area[0] < q[2] && area[2] > q[0] && area[1] < q[3] && area[3] > q[1])) continue;
        taken.push(area, [ax - 3, y, ax + 3, ay]); on.add(k); g.at = area;
        if (!g.on || g.snap || still) g.y = y; else { g.y += (y - g.y) * (1 - Math.exp(-dt * 14)); if (Math.abs(g.y - y) < .4) g.y = y; else busy = true; }
        g.snap = false; g.el.dataset.side = side; g.el.style.transform = `translate(${r(x)}px, ${r(g.y)}px)`;
        const top = side === "t" ? hh : 0; g.pin.style.transform = `translate(${r(ax - 1) - r(x)}px, ${top}px)`; g.pin.style.height = `${Math.max(0, r(ay - g.y - top))}px`;
      }
      tags.forEach((g, k) => { if (on.has(k) !== g.on) g.el.classList.toggle("on", g.on = on.has(k)); });
      return busy;
    }

    /* pointing, turning, opening */
    const label = (x, y) => tags.findIndex((g) => g.on && g.at && x >= g.at[0] && x <= g.at[2] && y >= g.at[1] && y <= g.at[3]);
    const near = (x, y, far) => { let k = label(x, y); if (k < 0) k = m.pick(x, y); for (let d = Math.min(7, far); k < 0 && d <= far; d += 7) for (let a = 0; a < 8 && k < 0; a++) k = m.pick(x + d * Math.cos(a * Math.PI / 4), y + d * Math.sin(a * Math.PI / 4)); return k; };
    function point(k, how) {
      if (k === active) return;
      if (active >= 0) tags[active].el.classList.remove("act");
      active = k; by = k < 0 ? "" : how; el.dataset.by = by; menu.value = k < 0 ? "" : m.info.districts[k].name; view.style.cursor = by === "mouse" ? "pointer" : "";
      if (k >= 0) { const g = tags[k]; g.el.classList.add("act"); if (how !== "mouse") live.textContent = `${name(k)}: ${g.ha.textContent}${g.of.textContent && `, ${g.of.textContent}`}`; }
      wake();
    }
    const open = (n) => P.open(P.D.places.find((x) => x.kind === "district" && x.name === n)), go = (k) => open(m.info.districts[k].name);
    const at = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    view.addEventListener("pointerdown", (e) => { if (e.button || press || !m || !begun) return; press = { id: e.pointerId, x: e.clientX, v: 0, t: e.timeStamp, moved: false, touch: e.pointerType !== "mouse" }; goal = turn; speed = 0; wake(); });
    view.addEventListener("pointermove", (e) => {
      if (!press) { if (e.pointerType === "mouse") { mouse = at(e); wake(); } return; }
      if (e.pointerId !== press.id) return;
      if (!press.moved) { if (Math.abs(e.clientX - press.x) < (press.touch ? 8 : 4)) return; Object.assign(press, { moved: true, x: e.clientX, from: turn, t: e.timeStamp }); view.setPointerCapture(e.pointerId); el.dataset.turn = ""; held = true; if (by !== "key") point(-1); return; }
      /* past the limit the map follows less and less */
      const want = press.from - (e.clientX - press.x) * 190 / W - HOME, over = Math.max(0, Math.abs(want) - SWING), to = HOME + Math.sign(want) * (Math.min(Math.abs(want), SWING) + 9 * (1 - 1 / (1 + over / 18)));
      press.v = lerp(press.v, (to - turn) / Math.max(.004, (e.timeStamp - press.t) / 1000), .5); press.t = e.timeStamp; turn = goal = to; wake();
    });
    const release = (e, ended) => {
      if (!press || e.pointerId !== press.id) return; const p = press; press = null; delete el.dataset.turn; wake();
      if (p.moved) { speed = calm.matches || e.timeStamp - p.t > 90 ? 0 : clamp(p.v, -140, 140); goal = clamp(turn + speed * .16, HOME - SWING, HOME + SWING); mouse = !p.touch && ended ? at(e) : null; wake(); return; }
      if (!ended) return;
      if (e.target.closest(".bk-tag.act")) return go(active);
      const k = near(...at(e), p.touch ? 21 : 5);
      if (k >= 0 && (!p.touch || k === active)) go(k); else point(k, "touch");
    };
    view.addEventListener("pointerup", (e) => release(e, true)); view.addEventListener("pointercancel", (e) => release(e, false));
    view.addEventListener("pointerleave", (e) => { if (e.pointerType !== "mouse" || press) return; mouse = null; if (by === "mouse") point(-1); });
    view.addEventListener("focus", () => { if (m && active < 0 && view.matches(":focus-visible")) point(order[0], "key"); });
    view.addEventListener("blur", () => { if (m && by !== "mouse") point(-1); live.textContent = ""; });
    view.addEventListener("keydown", (e) => {
      if (!m || e.altKey || e.ctrlKey || e.metaKey) return;
      const way = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = order.indexOf(active);
      if (way) { e.preventDefault(); mouse = null; point(order[clamp(i < 0 ? 0 : i + way, 0, order.length - 1)], "key"); } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); go(active); } else if (e.key === "Escape" && active >= 0) { mouse = null; point(-1); live.textContent = ""; }
    });

    /* for fingers: many districts are smaller than a fingertip */
    menu.addEventListener("change", () => { if (plane) { if (menu.value) open(menu.value); } else if (m) { mouse = null; point(m.info.districts.findIndex((d) => d.name === menu.value), "touch"); } });

    async function start() {
      try {
        const data = await load(), loss = data.info.districts.map((d) => row(d.name).loss_ha); m = model(canvas, data, loss); if (!m) throw new Error("no WebGL 2");
        order = loss.map((_, k) => k).sort((a, b) => loss[b] - loss[a]); up = loss.map(() => 0); lift = loss.map(() => 0);
        tags = loss.map(() => { const g = { size: [], on: false, snap: true, y: 0, name: h("b"), ha: h("span", { class: "num" }), of: h("em", { class: "num" }), pin: h("i") }; g.el = h("span", { class: "bk-tag" }, g.pin, g.name, g.ha, g.of); return g; });
        plates.replaceChildren(...tags.map((g) => g.el)); update(P); resize(); new ResizeObserver(resize).observe(view); document.fonts?.ready.then(() => { measure(); wake(); });
        canvas.addEventListener("webglcontextlost", () => flat());
        new IntersectionObserver(([e]) => {
          seen = e.isIntersecting; if (!m) return;
          if (seen) { last = performance.now(); if (!begun && (e.intersectionRatio >= .35 || calm.matches)) begun = last; el.dataset.ready = ""; wake(); } else if (by !== "key") { mouse = null; point(-1); }
        }, { threshold: [0, .35] }).observe(view);
      } catch (e) { console.warn("blocks:", e.message); flat(); }
    }
    /* without WebGL, or if a file is missing: the same map from above, the loss as a wash of soil over the picture */
    function flat() {
      m = press = null; plane = true; active = -1; el.dataset.flat = ""; delete el.dataset.by; delete el.dataset.turn; const list = P.D.annual.districts, most = Math.max(...list.map((d) => d.loss_ha)), ring = (r) => `M${r.map((q) => plan(q).map((v) => v.toFixed(2)).join(" ")).join("L")}Z`;
      const shape = P.D.districts.features.map((f) => ({ d: row(f.properties.name), path: (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).flat().map(ring).join("") }));
      const box = h("div", { class: "bk-flat" }); view.setAttribute("role", "img"); view.setAttribute("aria-label", TEXT[P.lang].name); view.removeAttribute("tabindex"); view.replaceChildren(box);
      box.innerHTML = `<svg viewBox="0 0 168 88.2"><clipPath id="bk-land"><path d="${shape.map((s) => s.path).join("")}"/></clipPath><rect width="168" height="88.2" clip-path="url(#bk-land)" class="land"/><image href="${AT}s26.webp" width="168" height="88.2" preserveAspectRatio="none" clip-path="url(#bk-land)"/>${shape.map((s, i) => `<path class="bk-cut" data-i="${i}" d="${s.path}" fill-opacity="${(.72 * s.d.loss_ha / most).toFixed(3)}"/>`).join("")}</svg>`;
      box.querySelectorAll(".bk-cut").forEach((e) => { const d = shape[e.dataset.i].d; e.dataset.tip = `${P.names(d.district, P.lang)}\n${P.ha(d.loss_ha, P.lang)}${d.loss_ha ? `, ${TEXT[P.lang].of(d.loss_pct_of_2013_tree, P)}` : ""}`; e.addEventListener("click", () => open(d.district)); });
      box.append(...[...list].sort((a, b) => b.loss_ha - a.loss_ha).slice(0, 5).map((d) => { const [x, y] = plan([d.lon, d.lat]); return h("span", { style: `left:${(x / 1.68).toFixed(2)}%;top:${(y / .882).toFixed(2)}%` }, h("b", {}, P.names(d.district, P.lang)), P.ha(d.loss_ha, P.lang)); }));
    }
    new IntersectionObserver((list, io) => { if (!list.some((e) => e.isIntersecting)) return; io.disconnect(); start(); }, { rootMargin: "600px" }).observe(el);
    return { update, still(t, k) { begun = -1e9; done = false; turn = goal = t; speed = 0; if (k) { Object.assign(m.K, k); box = { ...box }; } seen = true; wake(); }, get model() { return m; }, get state() { return { active, by, turn, done, seen, frame, up, order, stand, tags }; } };
  }

  async function mount(el, P) { if (!el.blocks) el.blocks = build(el, P); el.blocks.update(P); }
  window.GeoBlocks = { mount };
})();
