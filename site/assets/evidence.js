/* Two pictures of the method section, both made of satellite images (src/30_check_wall.py, data/check/).
   GeoEvidence.rule(el, P)   one pixel at the airport in 14 summers: the points of its curve are the place itself
   GeoEvidence.wall(el, P)   the 90 checked points of mapped loss, first in 2013, then today
   Both may be called again (language, theme): the words change in place, nothing loads or moves a second time. */
(function () {
  "use strict";
  const V = new URL(document.currentScript.src).search, calm = matchMedia("(prefers-reduced-motion: reduce)"), made = new WeakMap();
  const wait = (ms) => new Promise((ok) => setTimeout(ok, calm.matches ? 0 : ms));
  const json = (f) => fetch(f + V).then((r) => { if (!r.ok) throw new Error(`${f} ${r.status}`); return r.json(); });
  const image = (f) => new Promise((ok, no) => { const i = new Image(); i.onload = () => i.decode().then(() => ok(`url("${i.src}")`), no); i.onerror = () => no(new Error(f)); i.src = f + V; });
  function when(e, opts, run) { // once
    const o = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { o.disconnect(); run(); } }, opts);
    o.observe(e);
  }
  function svg(tag, a) { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in a) e.setAttribute(k, a[k]); return e; }
  /* Picture k of a sheet as a background; zoom 1 shows all of it, more shows its middle */
  function show(e, url, k, cols, rows, zoom) {
    const at = (n, all) => (100 * ((n + .5) * zoom - .5)) / (all * zoom - 1);
    e.style.background = `${url} ${at(k % cols, cols)}% ${at(Math.floor(k / cols), rows)}% / ${100 * cols * zoom}% ${100 * rows * zoom}%`;
  }
  /* A smooth line through all points that never overshoots them (monotone cubic), level at both ends */
  function smooth(p) {
    const s = p.slice(1).map((b, i) => (b[1] - p[i][1]) / (b[0] - p[i][0])), m = p.map((_, i) => (i === 0 || i === p.length - 1 || s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i])));
    return p.slice(1).map((b, i) => { const a = p[i], d = (b[0] - a[0]) / 3; return `C${[a[0] + d, a[1] + m[i] * d, b[0] - d, b[1] - m[i + 1] * d, ...b].map((v) => v.toFixed(1)).join(" ")}`; }).join("");
  }
  const put = (e, ...kids) => { e.replaceChildren(...kids.flat().filter((x) => x != null && x !== false)); return e; };

  /* The enlarged picture. It grows out of the small one; from one to the next it glides while the pictures blend.
     The keyboard gets it at once, without a movement. */
  function lens(box, h) {
    const pop = h("div", { class: "ev-pop", "aria-hidden": "true" });
    let on = null, late = 0, at = null;
    box.append(pop);
    function open(b, fill, place, quick, touch) {
      clearTimeout(late);
      if (touch && on) close(true);
      if (touch) { b.after(pop); pop.removeAttribute("aria-hidden"); } else pop.setAttribute("aria-hidden", "true"); // next in reading order, with its link
      const first = !on, old = pop.lastChild, card = h("div", { class: "ev-card" });
      if (on) on.classList.remove("ev-on");
      (on = b).classList.add("ev-on");
      fill(card);
      if (old && !first && !quick) { old.classList.add("ev-old"); card.classList.add("ev-new"); setTimeout(() => old.remove(), 240); } else pop.replaceChildren();
      while (pop.childElementCount > 1) pop.firstChild.remove();
      pop.append(card);
      const a = box.getBoundingClientRect(), r = b.getBoundingClientRect(), w = card.offsetWidth, hh = card.offsetHeight, c = { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height / 2, h: r.height };
      const [x, y, s] = place(c, w, hh, a, first ? null : at);
      at = { x, y, c };
      if (first) {
        pop.style.transition = "none"; pop.classList.remove("ev-in");
        pop.style.transform = `translate(${Math.min(a.width - w * (1 + s) / 2, Math.max(w * (s - 1) / 2, c.x - w / 2))}px, ${c.y - hh / 2}px) scale(${s})`; // small, over the picture, never past the edge
        pop.getBoundingClientRect();
      }
      pop.style.transition = quick ? "none" : "";
      pop.classList.add("ev-in");
      pop.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
    function close(now) {
      clearTimeout(late);
      const end = () => { if (!on) return; on.classList.remove("ev-on"); on = null; pop.style.transition = ""; pop.classList.remove("ev-in"); };
      if (now) end(); else late = setTimeout(end, 80);
    }
    return { open, close, get on() { return on; } };
  }
  /* Mouse, finger and keyboard for a set of buttons: one tab stop, arrow keys inside. step(i, key) gives the next one. */
  function handle(box, list, step, L, open, act) {
    let touch = false;
    const of = (e) => { const b = e.target.closest && e.target.closest("button"); return b ? list.indexOf(b) : -1; };
    box.addEventListener("pointerover", (e) => { const i = of(e); if (e.pointerType === "mouse") { if (i < 0) L.close(); else open(i, false); } });
    box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") L.close(); });
    box.addEventListener("pointerdown", (e) => { touch = e.pointerType !== "mouse"; });
    box.addEventListener("click", (e) => { const i = of(e); if (i < 0) return; if (touch && e.detail) { if (L.on === list[i]) L.close(true); else open(i, false, true); } else if (act) act(i); else open(i, true); });
    box.addEventListener("focusin", (e) => { const i = of(e); if (i >= 0 && list[i].matches(":focus-visible")) open(i, true); });
    box.addEventListener("focusout", (e) => { if (!touch && !box.contains(e.relatedTarget)) L.close(); });
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return L.close(true);
      const i = of(e), n = i < 0 ? -1 : step(i, e.key);
      if (n < 0 || n >= list.length || n === i) return;
      e.preventDefault();
      list[i].tabIndex = -1; list[n].tabIndex = 0; list[n].focus();
    });
    document.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse" && L.on && !box.contains(e.target)) L.close(true); });
  }

  /* ------------------------------------------------ when is a loss permanent */
  const REST = 2.4; // km of the place in a small picture
  function rule(el, P) {
    let S = made.get(el);
    if (!S) made.set(el, (S = startRule(el, P)));
    S.P = P;
    S.words();
  }
  function startRule(el, P0) {
    const h = P0.h, S = { P: P0 }, say = (en, tr) => (S.P.lang === "tr" ? tr : en), N = 14;
    const back = svg("svg", { class: "er-back", "aria-hidden": "true" }), band = svg("path", { class: "er-band" }), limit = svg("path", { class: "er-limit" }), strings = svg("path", { class: "er-strings" }), line = svg("path", { class: "er-line" }), fall = svg("path", { class: "er-fall" });
    const thread = svg("g", { class: "er-thread" });
    thread.append(strings, line, fall);
    back.append(band, limit, thread);
    const name = h("span", { class: "er-name" }), lost = h("span", { class: "er-lost num" }), stay = h("span", { class: "er-stay num" }), here = h("span", { class: "er-here" }), years = h("div", { class: "er-years num", "aria-hidden": "true" }), sr = h("div", { class: "sr" });
    const chips = Array.from({ length: N }, () => h("button", { type: "button", class: "er-chip", tabindex: -1 }, h("i")));
    const plot = h("div", { class: "er-plot", role: "group" }, back, name, lost, here, stay, years, chips);
    put(el, h("div", { class: "ev er" }, plot, sr));
    const L = lens(plot, h);
    let ex = null, pics = null, url = "", lim = null, w0 = 0, all = true, size = 68;
    const below = (v) => (v < 0 ? say(`NBR ${num(-v)} below the forest`, `NBR, ormanın ${num(-v)} altında`) : say("NBR like the forest", "NBR, ormanla aynı")), num = (v) => S.P.num(v, S.P.lang, 2);

    S.words = () => {
      if (!ex) return;
      const at = ex.lost, last = 2012 + N;
      name.textContent = say("NBR range of undisturbed forest", "Bozulmamış ormanın NBR aralığı");
      lost.textContent = say(`${at}: loss`, `${at}: kayıp`);
      stay.textContent = say(`${last}: permanent`, `${last}: kalıcı`);
      here.textContent = say("Istanbul Airport", "İstanbul Havalimanı");
      plot.style.setProperty("--c", S.P.yearColor(at));
      plot.setAttribute("aria-label", say("A pixel at Istanbul Airport, summers 2013 to 2026", "İstanbul Havalimanı'nda bir piksel, 2013-2026 yazları"));
      chips.forEach((b, i) => b.setAttribute("aria-label", `${2013 + i}: ${below(ex.nbr[i])}`));
      put(sr, h("table", {}, h("caption", {}, say("NBR of one pixel at Istanbul Airport, difference from the median of undisturbed forest. A loss is permanent when the value falls by at least 0.10 out of the range of the forest and stays below it in two summers in a row and in 2026.",
        "İstanbul Havalimanı'ndaki bir pikselin NBR değeri, bozulmamış ormanın ortancasından farkı. Değer en az 0,10 düşerek orman aralığının altına iner, art arda iki yaz ve 2026'da altında kalırsa kayıp kalıcı sayılır.")),
        h("thead", {}, h("tr", {}, [say("Summer", "Yaz"), say("Pixel", "Piksel"), say("Lower limit of the forest (5th percentile)", "Ormanın alt sınırı (yüzde 5'lik dilim)")].map((x) => h("th", { scope: "col" }, x)))),
        h("tbody", {}, ex.nbr.map((v, i) => h("tr", {}, h("th", { scope: "row" }, 2013 + i), h("td", {}, num(v)), h("td", {}, num(lim[i])))))));
      if (L.on) L.close(true);
      draw();
    };
    function draw() {
      const W = plot.clientWidth;
      if (!ex || !W) return;
      w0 = W;
      all = W / N >= 46;
      size = 2 * Math.round(all ? Math.min(39, W / N * .4) : (2 * W - 151) / 28 - .3); // on phones every second one, with room for a point between
      const H = all ? Math.round(Math.min(390, Math.max(300, W * .298))) : 300, foot = 30, pad = all ? 14 : 10, v = ex.nbr, top = Math.max(...v), low = Math.min(...v), at = ex.lost - 2013;
      const k = (H - foot - pad - size) / (top - low), y = (n) => pad + size / 2 + (top - n) * k, a = all ? pad + size / 2 : 10, x = (i) => a + (i * (W - a - pad - size / 2)) / (N - 1), f = (n) => n.toFixed(1);
      const pts = v.map((n, i) => `${f(x(i))} ${f(y(n))}`), edge = `0 ${f(y(lim[0]))}H${f(x(0))}${smooth(lim.map((n, i) => [x(i), y(n)]))}H${W}`;
      plot.style.height = `${H}px`;
      plot.style.setProperty("--s", `${size}px`); plot.style.setProperty("--k", `${Math.max(6, 2 * Math.round(size * .06))}px`); // the mark, whole pixels
      back.setAttribute("viewBox", `0 0 ${W} ${H}`);
      band.setAttribute("d", `M${edge}V12Q${W} 0 ${W - 12} 0H12Q0 0 0 12Z`);
      limit.setAttribute("d", `M${edge}`);
      line.setAttribute("d", `M${pts.slice(0, at).join("L")}M${pts.slice(at).join("L")}`);
      fall.setAttribute("d", `M${pts[at - 1]}L${pts[at]}`);
      const big = (i) => all || i % 2;
      strings.setAttribute("d", v.map((n, i) => (big(i) ? `M${f(x(i))} ${f(y(n))}V${H - foot + 4}` : "")).join(""));
      chips.forEach((b, i) => {
        b.classList.toggle("er-dot", !big(i)); b.classList.toggle("er-hit", i === at);
        b.style.left = `${Math.round(x(i))}px`; b.style.top = `${Math.round(y(v[i]))}px`; b.style.setProperty("--d", `${Math.round(i <= at - 1 ? i * 130 : 480 + (i - at) * 85)}ms`);
        if (url) show(b.firstChild, url, i, pics.cols, Math.ceil(N / pics.cols), pics.km / REST);
      });
      put(years, v.map((_, i) => (big(i) ? h("span", { style: `left:${f(x(i))}px`, class: i === at ? "er-hit" : null }, 2013 + i) : null)));
      lost.style.left = `${f((x(at - 1) + x(at)) / 2 + (all ? 18 : 14))}px`;
      const over = (from, to) => Math.min(...v.slice(from, to).map(y)) - size / 2 - (all ? 22 : 18); // just above these pictures
      for (const e of [name, stay]) e.style.right = `${pad}px`;
      stay.style.top = `${f(over(N - 2, N))}px`;
      lost.style.top = `${f(over(N - 2, N) - (lost.offsetLeft + lost.offsetWidth + 12 > stay.offsetLeft ? 28 : 0))}px`; // one line for both, if they fit
      here.style.left = `${f(all ? x(at + 5) : W - pad)}px`; here.style.top = `${f(all ? over(at + 2, at + 9) : over(N - 3, N) - 24)}px`;
      name.style.top = `${f(y(lim[N - 2]) / 2)}px`;
    }
    const last = (i, key) => ({ ArrowRight: i + (all ? 1 : 2), ArrowDown: i + (all ? 1 : 2), ArrowLeft: i - (all ? 1 : 2), ArrowUp: i - (all ? 1 : 2), Home: all ? 0 : 1, End: N - 1 }[key] ?? -1);
    handle(plot, chips, last, L, (i, quick) => {
      if (!ex || L.on === chips[i]) return;
      L.open(chips[i], (pop) => {
        const pic = h("i", { class: "ev-pic" });
        if (url) show(pic, url, i, pics.cols, Math.ceil(N / pics.cols), 1.02);
        put(pop, url && h("div", { class: "ev-one" }, pic), h("p", { class: "ev-cap num" }, h("b", {}, 2013 + i), h("span", {}, below(ex.nbr[i]))));
      }, (c, w, hh, a) => [Math.min(a.width - w, Math.max(0, c.x - w / 2)), Math.min(a.height - hh + 24, Math.max(-8, c.y - w / 2)), .4], quick);
    });
    when(el, { rootMargin: "600px 0px" }, async () => {
      try {
        ex = await json("data/example.json"); lim = S.P.D.annual.nbr_limit;
        S.words(); chips[0].tabIndex = 0;
        [pics, url] = await Promise.all([json("data/check/rule.json"), image("data/check/rule.webp")]);
        draw();
      } catch (e) { console.warn(e); plot.classList.add("ev-plain"); if (!ex) return void (plot.hidden = true); }
      new ResizeObserver(() => { if (plot.clientWidth !== w0) { L.close(true); draw(); } }).observe(plot);
      if (!all) { chips[0].tabIndex = -1; chips[1].tabIndex = 0; }
      when(plot, { threshold: .6 }, () => { plot.classList.add("er-go"); setTimeout(() => plot.classList.add("er-done"), 2400); });
    });
    return S;
  }

  /* ------------------------------------------------------ how good is the map */
  const NEAR = 1.0; // km of a place on the wall
  function wall(el, P) {
    let S = made.get(el);
    if (!S) made.set(el, (S = startWall(el, P)));
    S.P = P;
    S.words();
  }
  function startWall(el, P0) {
    const h = P0.h, S = { P: P0 }, say = (en, tr) => (S.P.lang === "tr" ? tr : en), C = P0.D.annual.loss_check;
    const words = h("p", { class: "ew-line" }), years = [2013, 2026], turn = years.map((y) => h("button", { type: "button", class: "num", onclick: () => flip(y) }, y)), sw = h("div", { class: "ew-switch", role: "group" }, turn);
    const cells = Array.from({ length: C.of }, (_, k) => h("button", { type: "button", class: k < C.confirmed ? "ew-c" : "ew-c ew-no", tabindex: k ? -1 : 0 }, h("i"), h("i", { class: "ew-now" })));
    const grid = h("div", { class: "ew-grid", role: "group" }, cells), rest = h("p", { class: "ew-rest num" }), sr = h("div", { class: "sr" });
    const box = h("div", { class: "ev ew" }, h("div", { class: "ew-top" }, words, sw), grid, rest, sr);
    put(el, box);
    const L = lens(grid, h);
    let data = null, urls = null, wave = 0, cols = 15, rows = 6, shown = 0;
    const why = (p) => (p.ok ? null : p.t2013 === "tree" ? say("Not confirmed: still wooded", "Doğrulanmadı: hâlâ ormanlık") : say("Not confirmed: not wooded in 2013 either", "Doğrulanmadı: 2013'te de ormanlık değil"));
    const where = (p) => (p.ok ? say(`lost in ${p.year}`, `kayıp yılı ${p.year}`) : say(`mapped loss of ${p.year}`, `haritada kayıp yılı ${p.year}`));

    S.words = () => {
      put(words, ...say([`${C.confirmed} of ${C.of} mapped loss points were confirmed on satellite images (${C.pct}\u00a0±\u00a0${C.ci}%).`], [`Haritadaki ${C.of} kayıp noktasının ${S.P.pcs(C.confirmed, 0).slice(1)} uydu görüntüleriyle doğrulandı (%${C.pct}\u00a0±\u00a0${C.ci}).`]));
      rest.textContent = say(`${C.of - C.confirmed} not confirmed`, `${C.of - C.confirmed} doğrulanmadı`);
      sw.setAttribute("aria-label", say("Summer of the pictures", "Görüntülerin yılı"));
      grid.setAttribute("aria-label", say("Checked points of the loss map", "Kayıp haritasının kontrol edilen noktaları"));
      if (!data) return;
      cells.forEach((b, k) => { const p = data.points[k]; b.setAttribute("aria-label", `${S.P.names(p.district, S.P.lang)}, ${where(p)}. ${why(p) || say("Confirmed", "Doğrulandı")}. ${say("Open on the map", "Haritada aç")}`); });
      put(sr, h("table", {}, h("caption", {}, words.textContent), h("thead", {}, h("tr", {}, [say("District", "İlçe"), say("Year of loss on the map", "Haritadaki kayıp yılı"), say("Check", "Kontrol")].map((x) => h("th", { scope: "col" }, x)))),
        h("tbody", {}, data.points.map((p) => h("tr", {}, h("th", { scope: "row" }, S.P.names(p.district, S.P.lang)), h("td", {}, p.year), h("td", {}, why(p) || say("Confirmed", "Doğrulandı")))))));
      L.close(true);
    };
    /* 15 x 6 or 10 x 9, filled column by column; on phones 6 x 15, filled row by row */
    function lay() {
      const W = grid.clientWidth;
      cols = W >= 700 ? 15 : W >= 500 ? 10 : 6; rows = C.of / cols;
      grid.dataset.cols = cols;
      cells.forEach((b, k) => { const c = cols > 6 ? Math.floor(k / rows) : k % 6, r = cols > 6 ? k % rows : Math.floor(k / 6); b.at = [c, r]; b.style.gridArea = `${r + 1} / ${c + 1}`; });
    }
    const pace = (ms) => cells.forEach((b) => { const [c, r] = b.at; b.style.setProperty("--d", `${Math.round(cols > 6 ? (c / (cols - 1)) * ms + ((c * 7 + r * 5) % 6) * ms * .03 : c * 36 + (r / rows) * ms * .3)}ms`); });
    const mark = (y) => turn.forEach((b, i) => b.setAttribute("aria-pressed", String(years[i] === y)));
    function flip(y) {
      wave++; pace(420); mark(y); grid.classList.add("ew-fast", "ew-judged"); box.classList.add("ew-judged");
      cells.forEach((b) => b.classList.toggle("ew-today", y === years[1]));
    }
    async function run() { // 2013, then one wave to today, then the 16 step back
      if (wave) return;
      const me = ++wave;
      pace(1500);
      await wait(700);
      if (me !== wave) return;
      if (cols > 6) { mark(years[1]); cells.forEach((b) => b.classList.add("ew-today")); await wait(2300); }
      else {
        mark(years[1]);
        await new Promise((ok) => { // every row when it is on the screen
          let left = rows;
          for (let r = 0; r < rows; r++) when(cells[r * 6], { threshold: .7 }, () => { if (me === wave) for (let c = 0; c < 6; c++) cells[r * 6 + c].classList.add("ew-today"); if (!--left) ok(); });
        });
        await wait(900);
      }
      if (me === wave) { grid.classList.add("ew-judged"); box.classList.add("ew-judged"); }
    }
    const step = (i, key) => {
      const [c, r] = cells[i].at, to = { ArrowRight: [c + 1, r], ArrowLeft: [c - 1, r], ArrowDown: [c, r + 1], ArrowUp: [c, r - 1] }[key];
      return key === "Home" ? 0 : key === "End" ? cells.length - 1 : to ? cells.findIndex((b) => b.at[0] === to[0] && b.at[1] === to[1]) : -1;
    };
    handle(grid, cells, step, L, (i, quick, touch) => {
      if (!data || L.on === cells[i]) return;
      const p = data.points[i];
      L.open(cells[i], (pop) => {
        put(pop, h("div", { class: "ev-two" }, years.map((y, j) => { const pic = h("i", { class: "ev-pic" }); if (urls) show(pic, urls[j], i, data.cols, 6, 1.02); return h("figure", {}, pic, h("figcaption", { class: "num" }, y)); })),
          h("p", { class: "ev-cap num" }, h("b", {}, S.P.names(p.district, S.P.lang)), h("span", {}, where(p)), why(p) && h("em", {}, why(p))),
          touch && h("button", { type: "button", class: "tool", onclick: (e) => { e.stopPropagation(); S.P.open({ lon: p.lon, lat: p.lat }); } }, say("Open on the map", "Haritada aç")));
      }, (c, w, hh, a, was) => {
        const d = c.h / 2 + 8, fitR = c.x + d + w <= a.width, fitL = c.x - d - w >= 0, right = fitR && !(fitL && was && was.x < was.c.x);
        if (fitR || fitL) return [right ? c.x + d : c.x - d - w, Math.max(0, Math.min(Math.max(c.y - hh / 2, 72 - a.top), Math.min(a.height, innerHeight - 8 - a.top) - hh)), .4];
        const up = c.y - d - hh;
        return [Math.min(a.width - w, Math.max(0, c.x - w / 2)), a.top + up > 72 && a.top + c.y + d + hh > innerHeight - 8 ? up : c.y + d, .4];
      }, quick, touch);
    }, (i) => { if (data) S.P.open({ lon: data.points[i].lon, lat: data.points[i].lat }); });

    lay(); mark(years[0]);
    new ResizeObserver(() => { if (grid.clientWidth !== shown) { shown = grid.clientWidth; L.close(true); lay(); } }).observe(grid);
    when(el, { rootMargin: "600px 0px" }, async () => {
      try {
        data = await json("data/check/wall.json");
        S.words();
        urls = await Promise.all(years.map((y) => image(`data/check/wall_${y}.webp`)));
        cells.forEach((b, k) => years.forEach((_, j) => show(b.children[j], urls[j], k, data.cols, 6, data.km / NEAR)));
        grid.classList.add("ew-ready");
        if (calm.matches) return flip(years[1]);
        when(grid, { threshold: cols > 6 ? .55 : .2 }, run);
      } catch (e) { console.warn(e); grid.classList.add("ev-plain", "ew-judged"); box.classList.add("ew-judged"); sw.hidden = true; }
    });
    return S;
  }

  window.GeoEvidence = { rule, wall };
})();
