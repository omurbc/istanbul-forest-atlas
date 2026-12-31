/* Two pictures of the landing page, made of satellite images (src/29_cover_pictures.py).
   GeoCover.strip(el, P): what stands today where trees were lost for good. Six places side by side, each as wide as its share of the loss.
     One wipe leads from 2013 to 2026; later every place shows its own past on hover, tap or focus.
   GeoCover.classes(el, P): the Landsat picture of summer 2026 and the class map of the network, the same land, behind one divider.
   Both may be called again after a change of language or theme: texts and colours change, the entrance is not repeated. */
(function (global) {
  "use strict";
  const DIR = "data/cover/", REV = "?v=3", ORDER = [1, 0, 3, 4, 2, 5], FILE = ["trees", "shrub", "crop", "built", "bare", "water"], FLAT = [4, 2, 5]; // FLAT: classes with a flat cut for phones
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), phone = "(max-width: 640px)";
  const seen = (el, opt, ok) => new Promise((r) => { const o = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting && ok(e))) { o.disconnect(); r(); } }, opt); o.observe(el); });
  const near = (el) => seen(el, { rootMargin: "600px" }, () => true);
  const inView = (el) => seen(el, { threshold: [0, .15, .3, .45] }, (e) => e.intersectionRatio >= .45 || e.intersectionRect.height > .6 * innerHeight); // half of it, or as much as a low window can hold
  const pause = (ms) => new Promise((r) => setTimeout(r, ms)), frame = () => new Promise(requestAnimationFrame);
  const say = (P, en, tr) => (P.lang === "tr" ? tr : en);

  /* ------------------------------------------------ what replaced the trees */
  function strip(el, P) {
    const { h, lang, D } = P, A = D.annual, K = D.meta.classes, from = A.years[0].year, to = A.years[A.years.length - 1].year;
    const v = (k) => A.loss_to[K[k]], sum = ORDER.reduce((s, k) => s + v(k), 0);
    const label = (k) => `${P.pc((100 * v(k)) / sum, lang, 0)} ${k ? P.SHORT[lang][k].toLocaleLowerCase(lang) : say(P, "thinned forest", "seyrelen orman")}`;
    let box = el.querySelector(".gcv-strip");
    if (!box) {
      const pic = (k, y) => h("picture", {}, FLAT.includes(k) && h("source", { media: phone, "data-src": `${DIR}${FILE[k]}_${y}_m.webp${REV}` }), h("img", { alt: "", decoding: "async", draggable: "false", "data-src": `${DIR}${FILE[k]}_${y}.webp${REV}` }));
      let left = 0;
      box = h("div", { class: "gcv-strip", role: "group" }, ORDER.map((k, i) => {
        const w = v(k) / sum, e = h("button", { type: "button", class: `gcv-seg is-${FILE[k]}${i > 3 ? " slim" : ""}`, "data-k": k, "aria-pressed": "false", style: `--c:${P.classColor(k)};--l:${left.toFixed(4)};--w:${w.toFixed(4)};flex-grow:${v(k)}` },
          h("span", { class: "gcv-pic" }, pic(k, to), i === 0 && h("span", { class: "gcv-yr num" }, to), h("span", { class: "gcv-then" }, pic(k, from), h("span", { class: "gcv-yr num" }, from))), h("span", { class: "gcv-tag num", "data-then": from }));
        left += w;
        return e;
      }));
      el.replaceChildren(box);
      wire(box);
    }
    box.setAttribute("aria-label", say(P, `Cover in ${to} of the area lost since ${from}`, `${from} sonrasında orman kaybı görülen alanların ${to} yılındaki arazi örtüsü`));
    for (const e of box.children) {
      const k = +e.dataset.k;
      e.querySelector(".gcv-tag").textContent = label(k);
      e.setAttribute("aria-label", `${label(k)}, ${P.ha(v(k), lang)}. ${say(P, `Show ${from}`, `${from} görüntüsünü göster`)}`);
    }
  }
  /* the past of a place: hover does it in CSS for the mouse; focus, Enter and a tap switch the pressed state */
  function wire(box) {
    let mouse = false;
    const press = (e, on) => e.setAttribute("aria-pressed", on), close = (but) => box.querySelectorAll('[aria-pressed="true"]').forEach((e) => { if (e !== but) press(e, false); });
    box.addEventListener("pointerdown", (e) => { mouse = e.pointerType === "mouse"; });
    box.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) press(e.target, true); });
    box.addEventListener("focusout", (e) => press(e.target, false));
    box.addEventListener("click", (e) => {
      const s = e.target.closest(".gcv-seg");
      if (!s || (mouse && e.detail)) return;
      close(s); press(s, s.getAttribute("aria-pressed") !== "true");
    });
    document.addEventListener("pointerdown", (e) => { if (!box.contains(e.target)) close(); });
    const load = near(box).then(() => Promise.all([...box.querySelectorAll("picture")].map(async (p) => {
      for (const s of p.children) s.setAttribute(s.tagName === "IMG" ? "src" : "srcset", s.dataset.src);
      try { await p.querySelector("img").decode(); } catch { p.closest(".gcv-pic").classList.add("gone"); } // the class colour stays
    }))).then(() => box.setAttribute("data-ready", ""));
    Promise.all([load, inView(box)]).then(async () => {
      if (!calm.matches) await pause(500); // first the forest, then the wipe
      box.setAttribute("data-on", "");
      await pause(calm.matches ? 0 : 1850);
      box.setAttribute("data-done", "");
    });
  }

  /* -------------------------------------------- the picture and the class map */
  function classes(el, P) {
    const { h, lang, D } = P, K = D.meta.classes, { cnn, rf } = D.annual.accuracy, one = (x) => P.pc(100 * x, lang, 1), year = D.annual.years[D.annual.years.length - 1].year;
    let box = el.querySelector(".gcv-land");
    if (!box) {
      box = h("div", { class: "gcv-land" },
        h("div", { class: "gcv-view" }, h("img", { class: "gcv-photo", alt: "", draggable: "false", decoding: "async" }),
          h("div", { class: "gcv-line", role: "slider", tabindex: "0", "aria-valuemin": "0", "aria-valuemax": "100", "aria-orientation": "horizontal" }, h("span", { class: "gcv-knob" }))),
        h("ul", { class: "gcv-key num" }), h("p", { class: "gcv-acc num" }));
      box.querySelector(".gcv-knob").innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/></svg>';
      el.replaceChildren(box);
      divider(box);
    }
    box.querySelector(".gcv-photo").alt = say(P, `Landsat picture of western Istanbul, summer ${year}`, `İstanbul'un batısının Landsat görüntüsü, ${year} yazı`);
    box.querySelector(".gcv-line").setAttribute("aria-label", say(P, "Divider between the satellite picture and the class map", "Uydu görüntüsü ile sınıf haritası arasındaki çizgi"));
    box.querySelector(".gcv-key").replaceChildren(...K.map((k, i) => h("li", {}, h("i", { style: `--c:${P.classColor(i)}` }), `${P.SHORT[lang][i]} `, h("span", {}, h("span", { class: i ? "sr" : "" }, "F1 "), P.num(cnn.F1[k], lang, 3)))));
    box.querySelector(".gcv-acc").replaceChildren(h("span", { class: "sr" }, say(P, "Overall accuracy: ", "Genel doğruluk: ")), say(P, `CNN ${one(cnn.OA)}, random forest ${one(rf.OA)}`, `CNN ${one(cnn.OA)}, rastgele orman ${one(rf.OA)}`));
    paint(box);
  }
  async function read(src) {
    const img = new Image(); img.src = src; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, g = Object.assign(document.createElement("canvas"), { width: w, height: h }).getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, w, h).data, k = new Uint8Array(w * h);
    for (let i = 0; i < k.length; i++) k[i] = Math.round(d[i * 4] / 40);
    return { w, h, k };
  }
  /* The map is stored as class numbers and drawn here in the colours of the page, for the pixels of this screen. Borders are smooth lines:
     every pixel weighs the 16 cells around it (cubic B-spline), the strongest class wins, a close call is mixed. Works in short pieces. */
  const spline = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
  function rgb(name) {
    const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); g.fillRect(0, 0, 1, 1);
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }
  async function paint(box) {
    const m = box.map, view = box.querySelector(".gcv-view");
    if (!m || !view.clientWidth) return;
    const dpr = Math.min(devicePixelRatio || 1, 3), W = Math.round(view.clientWidth * dpr), H = Math.round(view.clientHeight * dpr), tone = [0, 1, 2, 3, 4, 5].map((k) => rgb(`--k${k}`)), key = `${W} ${H} ${tone}`;
    if (box.key === key) return;
    box.key = key;
    const s = Math.max(W / m.w, H / m.h), solid = tone.map(([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r), edge = s / .667; // width of a mixed border: one pixel
    const side = (n, size) => Array.from({ length: n }, (_, i) => { const u = (i + .5 - (n - size * s) / 2) / s - .5, f = Math.floor(u); return { at: [-1, 0, 1, 2].map((d) => Math.max(0, Math.min(size - 1, f + d))), w: spline(u - f) }; });
    const xs = side(W, m.w), ys = side(H, m.h), out = new ImageData(W, H), px = new Uint32Array(out.data.buffer), sum = new Float32Array(6), k = m.k;
    let t0 = performance.now();
    for (let y = 0; y < H; y++) {
      if (performance.now() - t0 > 6) { await frame(); if (box.key !== key) return; t0 = performance.now(); }
      const { at: ry, w: wy } = ys[y], rows = ry.map((r) => r * m.w);
      for (let x = 0; x < W; x++) {
        const { at: cx, w: wx } = xs[x], a = k[rows[1] + cx[1]];
        let same = true;
        for (let j = 0; j < 4 && same; j++) same = k[rows[j] + cx[0]] === a && k[rows[j] + cx[1]] === a && k[rows[j] + cx[2]] === a && k[rows[j] + cx[3]] === a;
        if (same) { px[y * W + x] = solid[a]; continue; }
        sum.fill(0);
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) sum[k[rows[j] + cx[i]]] += wy[j] * wx[i];
        let p = 0, q = -1;
        for (let c = 1; c < 6; c++) if (sum[c] > sum[p]) { q = p; p = c; } else if (q < 0 || sum[c] > sum[q]) q = c;
        const mix = .5 * Math.max(0, 1 - (sum[p] - sum[q]) * edge);
        if (!mix) { px[y * W + x] = solid[p]; continue; }
        const A = tone[p], B = tone[q], c = (i) => Math.round(A[i] + (B[i] - A[i]) * mix);
        px[y * W + x] = (255 << 24) | (c(2) << 16) | (c(1) << 8) | c(0);
      }
    }
    const old = view.querySelectorAll(".gcv-map"), next = Object.assign(document.createElement("canvas"), { className: "gcv-map", width: W, height: H });
    next.setAttribute("aria-hidden", "true"); next.getContext("2d").putImageData(out, 0, 0);
    view.querySelector(".gcv-line").before(next);
    if (old.length && !calm.matches) await next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease" }).finished; // new colours come softly
    old.forEach((c) => c.remove());
  }
  function divider(box) {
    const view = box.querySelector(".gcv-view"), line = box.querySelector(".gcv-line");
    let at = 100, wide = 1, left = 0, run = 0, hold = null;
    const set = (x) => { at = Math.max(0, Math.min(100, x)); const d = devicePixelRatio || 1; view.style.setProperty("--x", `${Math.round((at * wide * d) / 100) / d}px`); line.setAttribute("aria-valuenow", Math.round(at)); };
    const stop = () => { cancelAnimationFrame(run); run = 0; };
    /* a way of several stops, [place, milliseconds] each; any touch ends it */
    const glide = (way) => {
      let a = at, i = 0, t0 = 0;
      const step = (now) => {
        t0 = t0 || now;
        const [b, ms] = way[i], t = Math.min(1, (now - t0) / ms);
        set(a + (b - a) * (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2));
        if (t === 1) { a = b; t0 = now; i++; }
        run = i < way.length ? requestAnimationFrame(step) : 0;
      };
      stop(); run = requestAnimationFrame(step);
    };
    /* the line comes to the pointer softly and then stays with it; held at the knob it keeps its distance */
    const follow = (now) => { const q = hold.knob ? 1 : Math.max(0, 1 - (now - hold.t) / 300) ** 3; set(hold.p - hold.off * q); run = hold.knob || !q ? 0 : requestAnimationFrame(follow); };
    const place = (e) => (100 * (e.clientX - left)) / wide;
    const take = (e) => { hold.p = place(e); hold.off = hold.p - at; hold.t = performance.now(); hold.on = true; stop(); run = requestAnimationFrame(follow); };
    view.addEventListener("pointerdown", (e) => {
      if (e.button || hold || !box.map) return;
      left = view.getBoundingClientRect().left;
      hold = { id: e.pointerId, x: e.clientX, knob: !!e.target.closest(".gcv-line") };
      view.setPointerCapture(e.pointerId);
      if (hold.knob || e.pointerType === "mouse") take(e); // a finger may only want to scroll the page
    });
    view.addEventListener("pointermove", (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      if (!hold.on) { if (Math.abs(e.clientX - hold.x) > 4) take(e); return; }
      hold.p = place(e);
      if (!run) run = requestAnimationFrame(follow);
    });
    view.addEventListener("pointerup", (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      const { knob } = hold;
      hold = null; stop();
      if (!knob && Math.abs(place(e) - at) > .5) glide([[place(e), 300]]); // a tap, or a click shorter than the way
    });
    view.addEventListener("pointercancel", () => { hold = null; stop(); });
    line.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2, PageDown: -10, PageUp: 10, Home: -100, End: 100 }[e.key];
      if (!d) return;
      e.preventDefault(); stop(); set(at + d * (e.shiftKey ? 5 : 1));
    });
    let later = 0;
    new ResizeObserver(() => { wide = view.clientWidth || 1; set(at); clearTimeout(later); later = setTimeout(paint, 180, box); }).observe(view);
    const load = near(box).then(async () => {
      const photo = box.querySelector(".gcv-photo"); photo.src = `${DIR}land_2026.webp${REV}`;
      const [map] = await Promise.all([read(`${DIR}land_classes.webp${REV}`), photo.decode()]);
      box.map = map; await paint(box); box.setAttribute("data-ready", "");
    });
    Promise.all([load, inView(view)]).then(() => { if (calm.matches) set(50); else if (!hold) glide([[6, 1000], [50, 600]]); }).catch(() => box.setAttribute("data-gone", ""));
  }

  global.GeoCover = { strip, classes };
})(window);
