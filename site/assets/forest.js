/* The page ends in a forest: single trees first, then a closed canopy that becomes the ground of the footer. The trees are those of
   the opening (data/hero/tree_views.webp). One in 22 is a stump, like one hectare in 22 of the tree cover of 2013. */
(function () {
  "use strict";
  const REV = new URL(document.currentScript.src).search;
  const rnd = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
  let pic = null, last = "";
  function paint(c) {
    const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1), night = document.documentElement.dataset.theme === "night", key = [w, h, dpr, night].join();
    if (!pic || !w || key === last) return;
    last = key;
    const g = c.getContext("2d"), cell = pic.width / 16, S = w < 700 ? 54 : 66, tall = S * 1.25, px = S * .5, py = S * .2, edge = parseFloat(getComputedStyle(c).getPropertyValue("--edge")), green = night ? "18,48,31" : "20,73,47";
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); g.scale(dpr, dpr); g.imageSmoothingQuality = "high";
    // the ground under the closed canopy
    const ground = g.createLinearGradient(0, edge * .62, 0, edge * 1.05); ground.addColorStop(0, `rgba(${green},0)`); ground.addColorStop(1, `rgba(${green},1)`);
    const trees = [];
    for (let j = 0; j * py < h + tall; j++) for (let i = -1; i * px < w + S; i++) {
      const x = (i + .5 * (j % 2) + (rnd(i, j, 1) - .5) * .8) * px, y = S * 1.3 + (j + (rnd(i, j, 2) - .5) * .8) * py, wave = Math.sin(x / 97) * .1 + Math.sin(x / 41 + 2) * .06 + Math.sin(x / 260 + 1) * .12, d = (y - S * 1.3) / edge + wave;
      if (rnd(i, j, 3) < Math.pow(Math.max(0, Math.min(1, d * 1.15)), 1.7)) trees.push([x, y, Math.floor(rnd(i, j, 4) * 16), rnd(i, j, 5), .8 + .32 * rnd(i, j, 6), rnd(i, j, 7) < 1 / 22]);
    }
    trees.sort((a, b) => a[1] - b[1]);
    g.fillStyle = night ? "rgba(0,0,0,.3)" : "rgba(28,48,36,.16)";
    for (const [x, y, , , s, cut] of trees) if (y < edge && !cut) { const k = night ? "0,0,0" : "28,48,36", b = g.createRadialGradient(0, 0, 0, 0, 0, 1); b.addColorStop(0, `rgba(${k},.34)`); b.addColorStop(.55, `rgba(${k},.17)`); b.addColorStop(1, `rgba(${k},0)`); g.save(); g.translate(x + S * .14 * s, y + S * .01); g.scale(S * .42 * s, S * .17 * s); g.fillStyle = b; g.fillRect(-1, -1, 2, 2); g.restore(); }
    g.fillStyle = ground; g.fillRect(0, 0, w, h);
    for (const [x, y, turn, kind, s, cut] of trees) {
      const row = cut ? 10 : kind < .34 ? 0 : kind < .62 ? 1 : kind < .74 ? 2 : kind < .9 ? 3 : 4; // oak, beech, linden, black pine, stone pine
      g.drawImage(pic, turn * cell, row * cell * 1.25, cell, cell * 1.25, x - (S * s) / 2, y - tall * s * .84, S * s, tall * s);
    }
    g.globalCompositeOperation = "source-atop";
    if (night) { g.fillStyle = "rgba(8,20,16,.58)"; g.fillRect(0, 0, w, h); }
    const over = g.createLinearGradient(0, edge * .5, 0, edge * 1.12); over.addColorStop(0, `rgba(${green},0)`); over.addColorStop(.5, `rgba(${green},.42)`); over.addColorStop(1, `rgba(${green},.9)`);
    g.fillStyle = over; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "source-over";
  }
  function mount(c) {
    if (pic) return paint(c);
    const o = new IntersectionObserver((l) => {
      if (!l.some((x) => x.isIntersecting)) return;
      o.disconnect();
      const i = new Image();
      i.onload = () => { pic = i; new ResizeObserver(() => paint(c)).observe(c); };
      i.src = `data/hero/tree_views${matchMedia("(max-width: 699px)").matches ? "_s" : ""}.webp${REV}`;
    }, { rootMargin: "900px 0px" });
    o.observe(c);
  }
  window.GeoForest = { mount };
})();
