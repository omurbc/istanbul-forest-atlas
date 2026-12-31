/* The opening: a model of Istanbul that fills the screen and turns slowly in daylight. One tree stands for a fixed number of hectares.
   It stands where the 2013 map shows tree cover and is felled in the year for which the map shows the loss.
   Scrolling moves the years and the view, dragging turns the model. Plain WebGL 2: ground with relief and satellite
   pictures, trees as pre-rendered views (src/25_hero_trees.py), shadows, wood chips and dust. */
(function () {
  "use strict";
  const AT = "data/hero/", REV = new URL(document.currentScript.src).search, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, soft = (t) => t * t * (3 - 2 * t);
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), RAD = Math.PI / 180, SUN = [-.62, .66, .42].map((v, _, a) => v / Math.hypot(...a)), PACE = -5;

  /* What the view shows along the scroll: the point it turns around in fractions of the province picture, the width of the view there in km
     (on a wide and on a narrow screen), the height angle. At the end the whole province lies flat beside the text. */
  const VIEW = [{ p: 0, x: .475, y: .46, w: [92, 42], tilt: 40 }, { p: .17, x: .3869, y: .411, w: [19, 10.5], tilt: 37 }, { p: .62, x: .3869, y: .411, w: [17, 9.5], tilt: 42 }, { p: .82, x: .5, y: .5, w: [200, 150], tilt: 54 }, { p: 1, x: .5, y: .5, w: null, tilt: 89.9 }];
  /* Scroll to year: 0 is summer 2013, 12 is summer 2025 */
  const CLOCK = [[0, 0], [.17, 0], [.5, 5], [.62, 6], [.84, 12], [1, 12]], MAP = .84;
  const along = (list, p) => { let i = 1; while (i < list.length - 1 && p > list[i][0]) i++; const [a, u] = list[i - 1], [b, v] = list[i]; return lerp(u, v, clamp((p - a) / (b - a))); };

  /* space in km around the turning point: x to the east, y up, z to the south */
  const COMMON = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2DArray;
    uniform sampler2D uGround, uFar; uniform mat4 uVP; uniform vec4 uExt, uExtF; uniform vec2 uKm, uC; uniform vec3 uEye, uSun, uAir_; uniform vec2 uFog; uniform float uR, uLift, uMap, uT, uNight, uPortOn, uLevel; uniform vec3 uExpo; uniform vec4 uPort; uniform sampler2D uSite;
    vec2 place(vec2 m) { return uC + m / uKm; }
    float haze(vec3 w) { return smoothstep(uFog.x, uFog.y, distance(w, uEye)) * .7 * (1. - uMap); }
    float within(vec2 z, float e) { vec2 b = smoothstep(vec2(0.), vec2(e), z) * smoothstep(vec2(0.), vec2(e), 1. - z); return b.x * b.y; }
    vec2 inFine(vec2 f) { return (f - uExt.xy) / (uExt.zw - uExt.xy); }
    vec2 inFar(vec2 f) { return (f - uExtF.xy) / (uExtF.zw - uExtF.xy); }
    float height(vec2 f) { return mix(textureLod(uFar, inFar(f), 0.).r * within(inFar(f), .05), textureLod(uGround, inFine(f), 0.).r, within(inFine(f), .06)); }
    vec2 atPort(vec2 f) { return (f - uPort.xy) / (uPort.zw - uPort.xy); }
    float platform(vec2 f) { vec2 z = atPort(f); return uPortOn * within(z, .01) * textureLod(uSite, z, 0.).r; }
    float hill(vec2 f) { return mix(height(f), uLevel, platform(f) * smoothstep(1.3, 3.2, uT)) * uLift * (1. - uMap); }
    float light(vec3 n) { return mix(.54, 1.12, clamp(dot(n, uSun) * .72 + .28, 0., 1.)); }`;
  const GROUND_V = COMMON + `
    in vec2 aP; out vec2 vF; out vec3 vW;
    void main() { vec2 m = aP * uR; vF = place(m); vW = vec3(m.x, hill(vF), m.y); gl_Position = uVP * vec4(vW, 1.); }`;
  const groundF = (light) => COMMON + `
    in vec2 vF; in vec3 vW; out vec4 o;
    uniform sampler2D uA, uB, uLoss, uPlan, uWood; uniform sampler2DArray uAir; uniform vec4 uAirBox; uniform vec2 uTexel, uTexelF; uniform float uBlend, uAirOn; uniform vec3 uSea, uShoal, uLand, uPale, uLeaf, uCol[12];
    uniform float uNear;
    float spot(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(spot(i), spot(i + vec2(1., 0.)), f.x), mix(spot(i + vec2(0., 1.)), spot(i + 1.), f.x), f.y); }
    void main() {
      vec2 uv = inFine(vF), uf = inFar(vF), e = uTexel * 1.6, d = 2. * e * (uExt.zw - uExt.xy) * uKm, h = uTexelF, k_ = 2. * h * (uExtF.zw - uExtF.xy) * uKm;
      float in_e = within(uv, .06), flat_ = platform(vF) * smoothstep(1.3, 3.2, uT);
      vec4 g = mix(texture(uFar, uf), texture(uGround, uv), in_e);
      float dry = smoothstep(.42, .58, g.g);
      vec2 fine = vec2(texture(uGround, uv - vec2(e.x, 0.)).r - texture(uGround, uv + vec2(e.x, 0.)).r, texture(uGround, uv - vec2(0., e.y)).r - texture(uGround, uv + vec2(0., e.y)).r) / d;
      vec2 wide = vec2(0.), du = dFdx(uf), dv = dFdy(uf); if (in_e < 1.) wide = vec2(textureGrad(uFar, uf - vec2(h.x, 0.), du, dv).r - textureGrad(uFar, uf + vec2(h.x, 0.), du, dv).r, textureGrad(uFar, uf - vec2(0., h.y), du, dv).r - textureGrad(uFar, uf + vec2(0., h.y), du, dv).r) / k_ * within(uf, .05) * 1.5;
      vec2 fall = mix(wide, fine, in_e) * uLift * (1. - flat_);
      vec3 n = normalize(vec3(fall.x, 1., fall.y));
      vec3 c = uLand; float own = 0.;
      vec2 in_ = step(vec2(.0015), vF) * step(vF, vec2(.9985));
      vec4 s = texture(uA, vF); if (uBlend > 0.) s = mix(s, texture(uB, vF), uBlend); s *= in_.x * in_.y; c = c * (1. - s.a) + s.rgb; own = s.a;
      vec2 q = (vF - uAirBox.xy) / (uAirBox.zw - uAirBox.xy), m = smoothstep(vec2(0.), vec2(.1), q) * smoothstep(vec2(0.), vec2(.1), 1. - q);
      float w = m.x * m.y * uAirOn * own;
      if (w > 0.) { float k = clamp(uT, 0., 13.), a = floor(k); c = mix(c, mix(texture(uAir, vec3(q, a)).rgb, texture(uAir, vec3(q, min(13., a + 1.))).rgb, smoothstep(.1, .9, k - a)), w); }
      c = mix(c, pow(max(c, vec3(0.)), vec3(.86)) * vec3(1.02, 1.03, .96), own); vec2 km_ = vF * uKm; if (uNear > 0.) c *= 1. + uNear * (${light ? ".16 * grain(km_ * 14.) + .18 * grain(km_ * 43.) - .17" : ".1 * grain(km_ * 14.) + .12 * grain(km_ * 43.) + .13 * grain(km_ * 97. + 3.) + .1 * grain(km_ * 210. + 7.) - .225"});
      /* the map at the end: quiet relief, only the forest keeps its colour, and the losses lie on top without shade */
      vec4 lost = vec4(0.);
      vec3 plan = mix(c, mix(uPale, uLeaf * clamp(.6 + 1.9 * dot(c, vec3(.3, .59, .11)), .78, 1.14), texture(uWood, vF).r), own);
      if (own > 0. && uT > 0.) {
        ivec2 size = textureSize(uLoss, 0), i = ivec2(floor(vF * vec2(size))); vec2 t = fract(vF * vec2(size)) - .5; vec4 k = vec4(0.);
        vec3 wx = vec3(.5 * (.5 - t.x) * (.5 - t.x), .75 - t.x * t.x, .5 * (.5 + t.x) * (.5 + t.x)), wy = vec3(.5 * (.5 - t.y) * (.5 - t.y), .75 - t.y * t.y, .5 * (.5 + t.y) * (.5 + t.y));
        for (int j = 0; j < 9; j++) { ivec2 o_ = ivec2(j % 3, j / 3); int y = int(texelFetch(uLoss, clamp(i + o_ - 1, ivec2(0), size - 1), 0).r * 255. + .5); if (y > 0) k += vec4(uCol[y - 1], 1.) * smoothstep(float(y) - .55, float(y), uT) * wx[o_.x] * wy[o_.y]; }
        if (k.a > 0.) { float on = smoothstep(.22, .5, k.a); c = mix(c, k.rgb / k.a, .34 * on); lost = vec4(k.rgb / k.a, on); }
      }
      if (uPortOn > .5) {
        vec2 z = atPort(vF); float box = within(z, .01);
        if (box > 0.) {
          vec2 site = texture(uSite, z).rg; vec4 pave = texture(uPlan, z); float when = site.g * 12.75, km = grain(vF * uKm * 6.);
          vec3 soil = mix(vec3(.72, .6, .45), vec3(.83, .74, .6), km) * (.86 + .28 * grain(vF * uKm * 40.));
          c = mix(c, soil, box * site.r * smoothstep(1.2, 2.4, uT) * (1. - smoothstep(4.6, 6.2, uT)) * .8);
          float on = box * step(.02, when) * smoothstep(when - .1, when + .05, uT); c = c * (1. - pave.a * on) + pave.rgb * on;
        }
      }
      float lit = light(n) * mix(1., clamp(1. - (mix(textureLod(uFar, uf, 2.).r, textureLod(uGround, uv, 4.).r, in_e) - g.r) * 2.4, .74, 1.07), 1. - flat_);
      c = mix(c * lit, mix(mix(c * lit, plan * lit, own), lost.rgb, lost.a), uMap) * mix(uExpo, vec3(1.), uMap * own);
      vec3 sea = mix(mix(uSea, uShoal, smoothstep(.02, .6, g.b)), vec3(1.), .28 * smoothstep(.1, .42, g.g));
      o = vec4(mix(mix(sea, c, dry), uAir_, haze(vW)) + (spot(gl_FragCoord.xy) - .5) / 255., 1.);
    }`;
  /* what a tree, its shadow, its stump and its dust share: where it stands, how far it has fallen, how large it is */
  const TREE = `
    in vec2 iP; in float iY, iR; uniform float uSize, uGrow;
    float rnd(float s) { return fract(sin(s * 78.233 + iR * 12.9898 + iP.x * 311.7) * 43758.5453); }
    float felling() { return iY < .5 ? 0. : max(0., (uT - (iY - 1. + .3 * iR)) / .46); }
    float lean(float l) { float q = clamp((l - .32) / .42, 0., 1.); return l < .32 ? .03 * sin(l * 58.9) : pow(q, 2.5) - (l > .74 && l < 1. ? .055 * sin((l - .74) * 12.08) : 0.); }
    float away() { return iY < .5 ? 0. : smoothstep(iY + .06, iY + .7, uT); }
    float grown() { float t = clamp(uGrow * 1.7 - .7 * rnd(9.), 0., 1.); return 1. - pow(1. - t, 3.) * cos(t * 5.); }
    float bulk(float r) { return uSize * mix(.8, 1.22, rnd(1.)) * grown() * smoothstep(1., .97, r) * (1. - uMap); }
    const vec4 GONE = vec4(2., 2., 2., 1.);`;
  const TREES_V = COMMON + TREE + `
    in vec2 aQ; uniform float uTurn, uStump; uniform vec3 uCol[12]; out vec2 vQ; flat out vec4 vL, vK; flat out vec3 vW, vY, vP;
    void main() {
      vec2 m = (iP - uC) * uKm; float r = length(m) / uR, s = r < 1. ? bulk(r) : 0., l = felling(), a = 0., d = rnd(4.) * 6.2832;
      if (uStump > .5) s *= step(.32, l) * (1. - platform(iP) * smoothstep(iY + .25, iY + .9, uT)); else { s *= 1. - away(); a = lean(l) * 1.46; }
      if (s <= 0.) { gl_Position = GONE; return; }
      vec3 base = vec3(m.x, hill(iP), m.y), axis = vec3(cos(d) * sin(a), cos(a), sin(d) * sin(a)), see = normalize(uEye - base), side = normalize(cross(axis, see)), up = cross(see, side);
      base.y += .1 * s * sin(a);
      gl_Position = uVP * vec4(base + (axis * .5 + side * aQ.x * .5 + up * aQ.y * .625) * s, 1.);
      vQ = vec2(.5 + .5 * aQ.x, .5 - .5 * aQ.y);
      float k = rnd(2.), kind = uStump > .5 ? 10. : k < .33 ? 0. : k < .57 ? 1. : k < .76 ? 2. : k < .9 ? 3. : 4., over = kind + (uStump > .5 ? 1. : 5.);
      float turn = mod(rnd(7.) * 16. - uTurn, 16.), c = floor(turn), e = mod(c + 1., 16.);
      vL = vec4(kind * 16. + c, kind * 16. + e, over * 16. + c, over * 16. + e);
      vW = vec3(turn - c, clamp((degrees(asin(abs(dot(see, axis)))) - 36.) / 30., 0., 1.), iY > .5 && uStump < .5 ? smoothstep(0., .5, l) : 0.);
      vK = vec4(mix(vec3(.86, .9, .84), vec3(1.14, 1.09, 1.02), rnd(5.)) * uExpo, haze(base)); vP = uAir_; vY = iY > .5 ? uCol[int(iY) - 1] : vec3(0.);
    }`;
  const TREES_F = `#version 300 es
    precision highp float; precision highp sampler2DArray;
    in vec2 vQ; flat in vec4 vL, vK; flat in vec3 vW, vY, vP; uniform sampler2DArray uTree; out vec4 o;
    void main() {
      vec4 c = mix(texture(uTree, vec3(vQ, vL.x)), texture(uTree, vec3(vQ, vL.y)), vW.x);
      if (vW.y > 0.) c = mix(c, mix(texture(uTree, vec3(vQ, vL.z)), texture(uTree, vec3(vQ, vL.w)), vW.x), vW.y);
      float a = clamp((c.a - .42) / max(fwidth(c.a), .06) + .5, 0., 1.);
      if (a < .1) discard;
      vec3 leaf = c.rgb / max(c.a, .01) * vK.rgb;
      o = vec4(mix(mix(leaf, vY * clamp(dot(leaf, vec3(.3, .59, .11)) * 2.7 + .12, 0., 1.35), vW.z * .86), vP, vK.a), a);
    }`;
  const SHADE_V = COMMON + TREE + `
    in vec2 aQ; out vec2 vQ; out float vD;
    void main() {
      vec2 m = (iP - uC) * uKm; float r = length(m) / uR, s = r < 1. ? bulk(r) * (1. - away()) : 0., f = clamp(lean(felling()), 0., 1.);
      if (s <= 0.) { gl_Position = GONE; return; }
      vQ = aQ; vec2 dir = normalize(-uSun.xz); float len = s * mix(.5, .3, f), wide = s * .4;
      vec2 at = m + dir * (len * .7 + aQ.x * (len + wide * .3)) + vec2(-dir.y, dir.x) * aQ.y * wide;
      vec3 w = vec3(at.x, hill(place(at)) + .03 * s, at.y); vD = 1. - haze(w); gl_Position = uVP * vec4(w, 1.);
    }`;
  const SHADE_F = `#version 300 es
    precision mediump float; in vec2 vQ; in float vD; out vec4 o; void main() { o = vec4(.03, .07, .04, .46 * vD * (1. - smoothstep(.25, 1., length(vQ)))); }`;
  /* a soft shadow on the map, so that white words can stand on it: from the left (from below on narrow screens) and under the header */
  const VEIL_V = `#version 300 es
    in vec2 aQ; void main() { gl_Position = vec4(aQ, 0., 1.); }`;
  const VEIL_F = `#version 300 es
    precision highp float; uniform vec4 uBox; uniform vec2 uSize; uniform float uTop; out vec4 o;
    float spot(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 p = vec2(gl_FragCoord.x / uSize.x, 1. - gl_FragCoord.y / uSize.y); float side = uBox.z > .5 ? 1. - p.y : p.x;
      float light = smoothstep(uBox.x, uBox.y, side) * mix(.03, 1., smoothstep(uTop * .15, uTop, p.y)); // one shadow, without a ridge where its two parts meet
      vec3 c = mix(vec3(.34, .48, .53), vec3(1.), light);
      o = vec4(c + (spot(gl_FragCoord.xy + 7.) - .5) * 1.7 / 255., 1.);
    }`;
  /* chips fly from the cut, dust rises where the crown lands, leaves drift */
  const DUST_V = COMMON + TREE + `
    in vec2 aQ; in float aI; uniform vec3 uCol[12]; out vec2 vQ; flat out vec4 vC; flat out float vS;
    void main() {
      vec2 m = (iP - uC) * uKm; float r = length(m) / uR, s = r < 1. ? bulk(r) : 0., l = felling(), d = rnd(4.) * 6.2832, a = rnd(11. + aI), b = rnd(37. + aI), t, size;
      vec3 at = vec3(m.x, hill(iP), m.y), way = vec3(cos(d), 0., sin(d)), out_ = vec3(cos(a * 6.2832), 0., sin(a * 6.2832));
      if (aI < 6.) { t = (l - .1 * mod(aI, 3.)) / .34; at += (out_ * (.08 + .5 * t * (.5 + b)) + vec3(0., .1 + 1.1 * t * (.6 + .6 * b) - 1.5 * t * t, 0.)) * s; size = .05 * s; vC = vec4(.95, .82, .6, 1. - t * t); vS = 1.; }
      else if (aI < 11.) { t = (l - .7) / .75; at += (way * (.2 + .17 * (aI - 6.)) + out_ * .3 * t + vec3(0., .05 + .34 * t * (.5 + b), 0.)) * s; size = (.1 + .3 * sqrt(max(t, 0.))) * s; vC = vec4(.86, .8, .69, .5 * (1. - t) * smoothstep(0., .12, t)); vS = 0.; }
      else { t = (l - .6) / .85; at += (way * (.55 + .3 * b) + out_ * .5 * t + vec3(0., .3 + .7 * t - 1. * t * t, 0.)) * s; size = .055 * s; vC = vec4(uCol[max(int(iY), 1) - 1], 1. - t * t); vS = 1.; }
      if (s <= 0. || t <= 0. || t >= 1.) { gl_Position = GONE; return; }
      vec3 see = normalize(uEye - at), side = normalize(cross(vec3(0., 1., 0.), see)), up = cross(see, side);
      vQ = aQ; gl_Position = uVP * vec4(at + (side * aQ.x + up * aQ.y) * size, 1.);
    }`;
  const DUST_F = `#version 300 es
    precision mediump float; in vec2 vQ; flat in vec4 vC; flat in float vS; out vec4 o; void main() { float r = length(vQ); o = vec4(vC.rgb, vC.a * (vS > .5 ? 1. - smoothstep(.6, 1., r) : (1. - r) * (1. - r) * step(r, 1.))); }`;
  async function mount(root, opt) {
    const canvas = root.querySelector("canvas.gl"), gl = calm.matches || !canvas ? null : canvas.getContext("webgl2", { antialias: true, alpha: false, stencil: true, powerPreference: "high-performance" });
    if (!gl) return null;
    /* Phones get smaller files and fewer trees; phones and tablets fewer pixels and triangles, and 30 pictures a second. A media query decides:
       innerWidth is too large for a moment while a phone lays out the page, and then a phone got everything meant for a large screen. */
    const small = matchMedia("(max-width: 599px), (max-height: 599px)").matches, light = small || matchMedia("(pointer: coarse)").matches, get = (f) => fetch(AT + f + REV).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; });
    const bitmap = async (f, o) => createImageBitmap(await (await get(f)).blob(), o), RAW = { colorSpaceConversion: "none", premultiplyAlpha: "none" }, PRE = { premultiplyAlpha: "premultiply" }, s_ = small ? "_s" : "";
    const [info, ground, wide, first, bin, views, port] = await Promise.all([get("hero.json").then((r) => r.json()), bitmap("ground.png", RAW), bitmap("far.png", RAW), bitmap(`s13${s_}.webp`, PRE), get("trees.bin").then((r) => r.arrayBuffer()), bitmap(`tree_views${s_}.webp`), GeoAirport.load(get, bitmap).catch((e) => { console.warn("airport", e); return null; })]);
    const KM = [info.km_wide, info.km_wide * first.height / first.width], EXT = info.ext;

    /* programs */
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
    const G = program(GROUND_V, groundF(light)), T = program(TREES_V, TREES_F), S = program(SHADE_V, SHADE_F), P = program(DUST_V, DUST_F), V = program(VEIL_V, VEIL_F);
    const buffer = (data, target = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
    const link = (Q, name, size, stride, at, each) => { const k = Q.a[name]; if (k === undefined) return; gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, size, gl.FLOAT, false, stride, at); if (each) gl.vertexAttribDivisor(k, 1); };
    const vao = (fill) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); fill(); gl.bindVertexArray(null); return v; };

    /* textures */
    const UNIT = { ground: 0, a: 1, b: 2, loss: 3, air: 4, tree: 5, site: 6, plan: 7, far: 8, wood: 9 }, sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    function texture(unit, img, sharp, mips) {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sharp ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sharp ? gl.NEAREST : mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      if (mips) { gl.generateMipmap(gl.TEXTURE_2D); if (sharper) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
      img.close?.(); // the graphics card has its own copy
    }
    function stack(unit, w, h, n) {
      const levels = 1 + Math.floor(Math.log2(Math.max(w, h)));
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture()); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, w, h, n);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    }
    const layer = (i, b) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); };
    const step = [1 / ground.width, 1 / ground.height], stepF = [1 / wide.width, 1 / wide.height], cw = views.width / 16, ch = views.height / 12, cells = await Promise.all(Array.from({ length: 192 }, (_, i) => createImageBitmap(views, (i % 16) * cw, Math.floor(i / 16) * ch, cw, ch, PRE)));
    views.close(); texture(UNIT.ground, ground, false, true); texture(UNIT.far, wide, false, true); texture(UNIT.a, first, false, true); texture(UNIT.b, new ImageData(1, 1)); texture(UNIT.loss, new ImageData(1, 1), true); texture(UNIT.wood, new ImageData(1, 1)); texture(UNIT.site, port ? port.site : new ImageData(1, 1)); texture(UNIT.plan, new ImageData(1, 1)); stack(UNIT.air, 1, 1, 14);
    stack(UNIT.tree, cw, ch, 192); cells.forEach((b, i) => layer(i, b)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

    /* ground: rings around the turning point */
    const nr = light ? 72 : 200, na = light ? 288 : 840, net = new Float32Array((nr + 1) * (na + 1) * 2), idx = new Uint32Array(nr * na * 6);
    for (let j = 0, k = 0; j <= nr; j++) for (let i = 0; i <= na; i++) { const t = 2 * Math.PI * i / na; net[k++] = Math.cos(t) * j / nr; net[k++] = Math.sin(t) * j / nr; }
    for (let j = 0, k = 0; j < nr; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i; idx.set([a, a + na + 1, a + 1, a + 1, a + na + 1, a + na + 2], k); k += 6; }
    const quad = buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), onQuad = (Q, name) => { gl.bindBuffer(gl.ARRAY_BUFFER, quad); link(Q, name, 2, 0, 0); };
    const veilVao = vao(() => onQuad(V, "aQ"));
    const groundVao = vao(() => { buffer(net); link(G, "aP", 2, 0, 0); buffer(idx, gl.ELEMENT_ARRAY_BUFFER); });

    /* trees, and once more those that are felled */
    const share = small ? 2 : 1, n = Math.floor(info.n / share), xy = new Uint16Array(bin, 0, 2 * info.n), yr = new Uint8Array(bin, 4 * info.n, info.n), rd = new Uint8Array(bin, 5 * info.n, info.n);
    const pack = (test) => { const list = []; for (let i = 0; i < n; i++) if (test(i)) { const x = xy[2 * i] / 65535, y = xy[2 * i + 1] / 65535; list.push(...(port && !yr[i] ? port.aside(x, y) : [x, y]), yr[i], rd[i] / 255); } return { b: buffer(new Float32Array(list)), n: list.length / 4 }; };
    const all = pack(() => true), felled = pack((i) => yr[i] > 0), stand = (Q, inst) => { gl.bindBuffer(gl.ARRAY_BUFFER, inst.b); link(Q, "iP", 2, 16, 0, true); link(Q, "iY", 1, 16, 8, true); link(Q, "iR", 1, 16, 12, true); };
    const treeVao = vao(() => { onQuad(T, "aQ"); stand(T, all); }), stumpVao = vao(() => { onQuad(T, "aQ"); stand(T, felled); }), shadeVao = vao(() => { onQuad(S, "aQ"); stand(S, all); });
    const BITS = 15, bits = []; for (let i = 0; i < BITS; i++) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) bits.push(a, b, i);
    const dustVao = vao(() => { buffer(new Float32Array(bits)); link(P, "aQ", 2, 12, 0); link(P, "aI", 1, 12, 8); stand(P, felled); });

    const works = port && GeoAirport.mount(gl, port, { COMMON, program, vao, use, blend: (on) => blend(on) });

    /* later pictures: the airport's ground, the province of 2026, the losses, the region of the airport in every summer */
    let airOn = 0, airGoal = 0, both = 0;
    const later = async () => {
      if (port) bitmap(`airport_plan${s_}.webp`, PRE).then((b) => { texture(UNIT.plan, b, false, true); wake(); }).catch(console.warn);
      const [last, loss, wood] = await Promise.all([bitmap(`s26${s_}.webp`, PRE), bitmap("../province_loss.png", RAW), bitmap(`wood${s_}.webp`, RAW)]);
      texture(UNIT.b, last, false, true); texture(UNIT.loss, loss, true); texture(UNIT.wood, wood, false, true); both = 1; wake();
      const pics = await Promise.all(Array.from({ length: 14 }, (_, i) => bitmap(`air${s_}_${2013 + i}.webp`)));
      stack(UNIT.air, pics[0].width, pics[0].height, 14); pics.forEach((b, i) => layer(i, b)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); airGoal = 1; wake();
    };

    /* view */
    let W = 1, H = 1, vp = null, eye = null, side = null, shown = null, free = null;
    const FOV = 25 * RAD, F = 1 / Math.tan(FOV / 2);
    function pose(p) {
      let i = 1; while (i < VIEW.length - 1 && p > VIEW[i].p) i++;
      const a = VIEW[i - 1], b = VIEW[i], t = soft(clamp((p - a.p) / (b.p - a.p))), k = {}, wide = W / H > 1.05 ? 0 : 1, last = KM[0] * W / Math.min(free.w, free.h * KM[0] / KM[1]);
      for (const q of ["x", "y", "tilt"]) k[q] = lerp(a[q], b[q], t);
      k.w = Math.exp(lerp(Math.log(a.w ? a.w[wide] : last), Math.log(b.w ? b.w[wide] : last), t));
      k.cx = free.x + free.w / 2; k.cy = free.y + free.h * lerp(.52, .5, clamp((p - .8) / .2));
      k.zoom = clamp(Math.log(k.w / 17) / Math.log(200 / 17)); k.map = soft(clamp((p - MAP) / .12));
      return k;
    }
    function camera(k, turn) {
      const asp = W / H, d = k.w * F / (2 * asp), t = k.tilt * RAD, u = turn * RAD, sx = 2 * k.cx / W - 1, sy = 1 - 2 * k.cy / H;
      const back = [Math.sin(u) * Math.cos(t), Math.sin(t), Math.cos(u) * Math.cos(t)], right = [Math.cos(u), 0, -Math.sin(u)], up = [-Math.sin(u) * Math.sin(t), Math.cos(t), -Math.cos(u) * Math.sin(t)];
      eye = back.map((v) => v * d); side = [Math.cos(u) * SUN[0] + Math.sin(u) * SUN[2], SUN[1], -Math.sin(u) * SUN[0] + Math.cos(u) * SUN[2]];
      /* the ground reaches as far as the corners of the screen */
      k.r = 0; for (const nx of [-1, 1]) for (const ny of [-1, 1]) { const a = (nx - sx) * asp / F, b = (ny - sy) / F, v = back.map((_, i) => right[i] * a + up[i] * b - back[i]), l = v[1] < -.02 ? -eye[1] / v[1] : 1e3; k.r = Math.max(k.r, Math.hypot(eye[0] + v[0] * l, eye[2] + v[2] * l)); }
      k.r *= 1.05; k.d = d;
      const near = d * .2, far = d + k.r * 1.6, A = (far + near) / (near - far), Z = (2 * far * near) / (near - far);
      const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, 0, 0, -d, 1], proj = [F / asp, 0, 0, 0, 0, F, 0, 0, -sx, -sy, A, -1, 0, 0, Z, 0];
      vp = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let j = 0; j < 4; j++) vp[4 * c + r] += proj[4 * j + r] * view[4 * c + j];
    }
    const project = (fx, fy) => { const x = (fx - shown.x) * KM[0], z = (fy - shown.y) * KM[1], w = vp[3] * x + vp[11] * z + vp[15]; return [(.5 + .5 * (vp[0] * x + vp[8] * z + vp[12]) / w) * W, (.5 - .5 * (vp[1] * x + vp[9] * z + vp[13]) / w) * H]; };

    /* colours follow day and night */
    let ink = null;
    const rgb = (c) => { const m = c.trim().match(/^#(..)(..)(..)$/); return m ? m.slice(1).map((x) => parseInt(x, 16) / 255) : [1, 1, 1]; };
    function colours() { const s = getComputedStyle(root), v = (k) => rgb(s.getPropertyValue(k)); ink = { air: v("--air"), night: +s.getPropertyValue("--dark"), sea: v("--sea"), shoal: v("--shoal"), land: v("--beyond"), pale: v("--pale"), leaf: v("--leaf"), expo: v("--sun").map((x) => x * +s.getPropertyValue("--expo")), loss: new Float32Array(opt.colors().flatMap(rgb)) }; wake(); }

    let goal = 0, now = 0, time = 0, grow = 0, turn = opt.from || 24, pace = PACE * 9, turning = true, drag = null, home = null, last = 0, raf = 0, seen = true, late = 0, cap = light ? 1.5 : 2, sec = 0, idle = false, tick = 0, beat = 0, probe = 0, slow = false, least = 0;
    function resize() {
      const r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
      const dpr = Math.min(devicePixelRatio || 1, cap, Math.sqrt(4.2e6 / (W * H)));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); wake();
    }
    function use(Q, k) {
      gl.useProgram(Q.p); const u = Q.u;
      gl.uniform1i(u.uGround, UNIT.ground); gl.uniform1i(u.uFar, UNIT.far); gl.uniform4fv(u.uExtF, info.far); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uExt, EXT); gl.uniform2fv(u.uKm, KM); gl.uniform2f(u.uC, k.x, k.y); gl.uniform1f(u.uR, k.r); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uSun, side); gl.uniform3fv(u.uAir_, ink.air); gl.uniform1f(u.uNight, ink.night); gl.uniform1i(u.uSite, UNIT.site); gl.uniform1f(u.uPortOn, port ? 1 : 0); if (port) { gl.uniform4fv(u.uPort, port.info.box); gl.uniform1f(u.uLevel, port.info.level_m / info.height_max); }
      gl.uniform2f(u.uFog, k.d * 1.1, k.d * 2); gl.uniform1f(u.uLift, info.height_max / 1000 * lerp(2.6, 6.5, k.zoom)); gl.uniform1f(u.uMap, k.map); gl.uniform3fv(u.uExpo, ink.expo); gl.uniform1f(u.uT, time); gl.uniform1f(u.uSize, k.size); gl.uniform1f(u.uGrow, grow);
      if (u.uCol) gl.uniform3fv(u.uCol, ink.loss);
      for (const [q, c] of [["uSea", "sea"], ["uShoal", "shoal"], ["uLand", "land"], ["uPale", "pale"], ["uLeaf", "leaf"]]) if (u[q]) gl.uniform3fv(u[q], ink[c]);
    }
    const blend = (on) => { if (on) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); } else gl.disable(gl.BLEND); gl.depthMask(!on); };
    function draw(p) {
      const k = shown = pose(p), flat = soft(clamp((p - .78) / .12)), way = lerp(turn, home ?? turn, flat);
      k.size = Math.sqrt(info.ha_per_tree * share / 100) * lerp(1.2, share > 1 ? 3.1 : 3.7, k.zoom); camera(k, way);
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...ink.air, 1); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      use(G, k); gl.uniform1i(G.u.uA, UNIT.a); gl.uniform1i(G.u.uB, UNIT.b); gl.uniform1i(G.u.uLoss, UNIT.loss); gl.uniform1i(G.u.uAir, UNIT.air); gl.uniform1i(G.u.uPlan, UNIT.plan); gl.uniform1i(G.u.uWood, UNIT.wood); gl.uniform4fv(G.u.uAirBox, info.air); gl.uniform2fv(G.u.uTexel, step); gl.uniform2fv(G.u.uTexelF, stepF); gl.uniform1f(G.u.uBlend, both * clamp(time / 12)); gl.uniform1f(G.u.uAirOn, airOn); gl.uniform1f(G.u.uNear, 1 - soft(clamp(k.zoom * 1.6)));
      gl.bindVertexArray(groundVao); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
      if (k.map < 1 && grow > 0) {
        if (works) works.draw(k, sec, time);
        use(S, k); blend(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); gl.bindVertexArray(shadeVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all.n); gl.disable(gl.POLYGON_OFFSET_FILL); blend(false);
        use(T, k); gl.uniform1i(T.u.uTree, UNIT.tree); gl.uniform1f(T.u.uTurn, way / 22.5); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.uniform1f(T.u.uStump, 1); gl.bindVertexArray(stumpVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, felled.n);
        gl.uniform1f(T.u.uStump, 0); gl.bindVertexArray(treeVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all.n); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        if (time % 1) { use(P, k); blend(true); gl.bindVertexArray(dustVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6 * BITS, felled.n); blend(false); }
      }
      const veil = opt.veil(), end = veil.below ? 0 : soft(clamp((p - .8) / .12));
      gl.useProgram(V.p); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); gl.depthMask(false);
      gl.uniform4f(V.u.uBox, veil.from * lerp(1, .8, end), veil.to * lerp(1, .74, end), veil.below ? 1 : 0, 0); gl.uniform2f(V.u.uSize, canvas.width, canvas.height); gl.uniform1f(V.u.uTop, veil.top);
      gl.bindVertexArray(veilVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND); gl.depthMask(true);
      gl.bindVertexArray(null);
      opt.onFrame({ p, t: time, map: k.map, project });
    }
    function frame(ms) {
      raf = 0;
      if (!seen || !ink) return;
      const step = tick ? ms - tick : 0, still = idle && now === goal && !drag; tick = ms;
      if (step && step < 25) beat = 0;
      /* A browser that saves energy gives 30 pictures a second to every page. A few steps without drawing tell this from a slow device. */
      if (probe) {
        if (probe < 4) least = Math.min(least, step);
        if (!--probe) { if (least > 25) beat = least; else if (slow) { if (cap > 1) { cap = Math.max(1, cap * .75); resize(); } else if (light && turning) { turning = false; opt.onTurn?.(); } } slow = false; }
        last = ms; return wake();
      }
      if (last && ms - last < (still || (light && !drag) ? 30 : 14)) return wake(); // 30 pictures a second on phones and while the model only turns, 60 while it is moved
      const gap = last ? ms - last : 16, dt = Math.min(.05, gap / 1000); last = ms;
      /* a device that cannot keep up gets fewer pixels within a second, and in the end a model that turns only under the finger */
      late = gap > (light || still || beat ? 45 : 30) ? late + Math.min(gap, 120) : Math.max(0, late - gap / 4);
      if (late > 900) { late = 0; slow = true; probe = 5; least = 1e3; }
      if (!grow) { probe = 5; least = 1e3; } // asked once at the start, while the model comes up
      now += (goal - now) * (1 - Math.exp(-dt * 7)); if (Math.abs(goal - now) < 2e-4) now = goal;
      /* the years run on their own pace towards a whole year, so that no tree stops half way */
      const year = Math.round(along(CLOCK, now)), far = year - time; time = Math.abs(far) < .004 ? year : time + Math.sign(far) * Math.min(Math.abs(far), dt * Math.max(far > 0 ? .5 : 1.2, Math.abs(far) * 1.1));
      grow = Math.min(1, grow + dt / 1.8); airOn = Math.min(airGoal, airOn + dt / .5);
      const want = opt.room(); let moving = false; for (const q in want) { const v = free[q] + (want[q] - free[q]) * (1 - Math.exp(-dt * 5)); moving = moving || Math.abs(want[q] - v) > .5; free[q] = Math.abs(want[q] - v) > .5 ? v : want[q]; }
      const level = now > .78; if (level && home === null) home = Math.round(turn / 360) * 360; else if (!level) home = null;
      pace += ((turning && !level ? PACE : 0) - pace) * (1 - Math.exp(-dt * 1.6)); if (!drag) turn += pace * dt;
      if (turning) sec += dt;
      draw(now);
      const busy = drag || moving || Math.abs(pace) > 15 || now !== goal || time !== year || grow < 1 || airOn < airGoal; idle = !busy;
      if (busy || (turning && !level) || Math.abs(pace) > .05) wake(); else last = tick = 0;
    }
    function wake() { if (!raf && seen) raf = requestAnimationFrame(frame); }
    const read = () => { const r = root.getBoundingClientRect(); goal = clamp(-r.top / (r.height - canvas.clientHeight)); wake(); };

    /* dragging sideways turns the model; up and down still scrolls the page */
    canvas.addEventListener("pointerdown", (e) => { if (e.button || now > .78) return; drag = { id: e.pointerId, x: e.clientX, at: e.timeStamp, v: 0 }; canvas.setPointerCapture(e.pointerId); wake(); });
    canvas.addEventListener("pointermove", (e) => { if (!drag || e.pointerId !== drag.id) return; const d = -(e.clientX - drag.x) * .32, dt = Math.max(1, e.timeStamp - drag.at) / 1000; turn += d; drag.v = lerp(drag.v, d / dt, .4); drag.x = e.clientX; drag.at = e.timeStamp; wake(); });
    for (const k of ["pointerup", "pointercancel"]) canvas.addEventListener(k, (e) => { if (!drag || e.pointerId !== drag.id) return; pace = e.timeStamp - drag.at > 90 ? 0 : clamp(drag.v, -160, 160); drag = null; if (e.type === "pointerup") { turning = false; opt.onTurn?.(); } wake(); });

    free = { ...opt.room() }; colours(); resize(); read(); now = goal; time = Math.round(along(CLOCK, now));
    addEventListener("scroll", read, { passive: true });
    new ResizeObserver(() => { resize(); read(); }).observe(canvas);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = tick = 0; if (seen) { if (canvas.width < 2) resize(); wake(); } else if (light) canvas.width = canvas.height = 1; }, { rootMargin: light ? "200px 0px" : "0px" }).observe(root); // out of sight a phone gets the memory of the picture back
    canvas.addEventListener("webglcontextlost", () => { seen = false; opt.onLost(); });
    root.dataset.ready = "";
    later().catch(console.warn);
    return { colours, info, port: !!port, perTree: info.ha_per_tree * share, turning: () => turning, spin(on) { turning = on; if (!on) pace = 0; wake(); },
      still(p, t, angle, s) { seen = false; if (s !== undefined) sec = s; goal = now = p; time = t; free = { ...opt.room() }; grow = 1; airOn = airGoal; if (angle !== undefined) turn = angle; home = p > .78 ? Math.round(turn / 360) * 360 : null; draw(p); } };
  }
  window.GeoHero = { mount };
})();
