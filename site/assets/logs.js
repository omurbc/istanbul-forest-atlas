/* Piles of felled logs. The pictures of twelve logs come from src/27_logs.py. Every log points away from the viewer to the upper
   right, so a pile is drawn from the ground upwards and from left to right: right and upper neighbours lie in front.
   All lengths below are in diameters of a log. */
const GeoLogs = (() => {
  "use strict";
  const KINDS = 12, COLS = 4, DIAM = 160, CELL = [304, 240], FACE = [89.6, 150.4];    // sheet in px: diameter of a log, cell, centre of the cut face
  const BACK = [.672, .323], STEP = [.96, .857], LEFT = .03, RIGHT = .12, FALL = 1.3;  // far end of a log, next log and next row, margins (shadow on the right), height of the fall
  const levels = [], ready = new Promise((done) => {
    const i = new Image(); i.onerror = () => done(false); i.src = "data/logs.webp?v=4";
    i.onload = () => {                                                                // the sheet in full, half, quarter and eighth size
      for (let k = 0, from = i; k < 4; k++) { const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = i.width >> k; c.height = i.height >> k; g.imageSmoothingQuality = "high"; g.drawImage(from, 0, 0, c.width, c.height); levels.push(c); from = c; }
      done(true);
    };
  });
  const random = (seed) => { let s = (Math.abs(Math.round(seed)) * 7919 + 104729) % 2147483647; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  function rows(n, wide) { const out = []; for (let k = 0; n > 0; k++) { const m = Math.min(n, wide - (k % 2)); out.push(m); n -= m; } return out; }
  function size(n, d, wide = 3) {
    const r = rows(n, wide).length;
    return n ? { w: Math.ceil(((Math.min(n, wide) - 1) * STEP[0] + 1 + BACK[0] + LEFT + RIGHT) * d), h: Math.ceil(((r - 1) * STEP[1] + 1 + BACK[1] + LEFT) * d) } : { w: 0, h: 0 };
  }
  /* The places of the logs in drawing order. No two of the last eleven logs look the same, none lies quite in line */
  function spots(n, d, { wide = 3, seed = 1 } = {}) {
    const rnd = random(seed), out = []; let bag = [];
    rows(n, wide).forEach((m, k) => {
      // the last row lies where most logs rest on two others: the outer places of a wide row have only one below them
      const free = wide - (k % 2) - m, lean = k && !(k % 2) ? 1 : 0, rest = (f) => { let c = 0; for (let i = f; i < f + m; i++) c += i >= lean && i < wide - (k % 2) - lean; return c; };
      const places = Array.from({ length: free + 1 }, (_, f) => f), most = Math.max(...places.map(rest)), good = places.filter((f) => rest(f) === most), from = k ? good[Math.floor(rnd() * good.length)] : 0;
      for (let i = 0; i < m; i++) {
        if (!bag.length) { bag = Array.from({ length: KINDS }, (_, q) => q); for (let q = KINDS - 1; q; q--) { const j = Math.floor(rnd() * (q + 1)); [bag[q], bag[j]] = [bag[j], bag[q]]; } }
        const near = rnd() * .30 - .12;                                              // how far it sticks out towards the viewer
        out.push({ x: (LEFT + .5 + (from + i + (k % 2) / 2) * STEP[0] - .28 * near) * d, y: (.5 + k * STEP[1] - (k ? .134 * near : 0)) * d, k: bag.pop(), turn: (rnd() - .5) * .07 });
      }
    });
    return out;
  }
  /* One log; x, y: centre of its cut face */
  function log(g, x, y, d, k, turn = 0) {
    if (!levels.length) return;
    const m = g.getTransform(), px = d * Math.hypot(m.a, m.b); let l = 0; while (l < 3 && (DIAM >> (l + 1)) >= px * .98) l++;
    const q = 1 << l, s = d / DIAM, i = ((Math.round(k) % KINDS) + KINDS) % KINDS;
    g.save(); g.translate(x, y); if (turn) g.rotate(turn); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(levels[l], (i % COLS) * CELL[0] / q, Math.floor(i / COLS) * CELL[1] / q, CELL[0] / q, CELL[1] / q, -FACE[0] * s, -FACE[1] * s, CELL[0] * s, CELL[1] * s); g.restore();
  }
  /* The shadow that a log throws on the logs drawn before it: a soft line as wide as the log, from the cut face to the far end */
  function shade(g, x, y, d, a) {
    g.save(); g.globalCompositeOperation = "source-atop"; g.lineCap = "round"; g.strokeStyle = `rgba(20, 13, 8, ${.17 * a})`;
    for (let k = 0; k < 6; k++) { g.lineWidth = d * (1.02 + .05 * k); g.beginPath(); g.moveTo(x + .015 * d, y + .035 * d); g.lineTo(x + BACK[0] * d, y - BACK[1] * d); g.stroke(); }
    g.restore();
  }
  function blot(g, x, y, rx, ry, turn, a) {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0, `rgba(16, 14, 10, ${a})`); f.addColorStop(.55, `rgba(16, 14, 10, ${a * .55})`); f.addColorStop(1, "rgba(16, 14, 10, 0)");
    g.save(); g.globalCompositeOperation = "destination-over"; g.translate(x, y); g.rotate(turn); g.scale(rx, ry); g.fillStyle = f; g.fillRect(-1, -1, 2, 2); g.restore();
  }
  /* A pile that stands on the lower edge of the canvas. grow 0..1: the logs come down one after the other; the room for the fall lies above the box of the canvas */
  function pile(canvas, n, d, { wide = 3, seed = 1, grow = 1 } = {}) {
    const dpr = Math.min(3, devicePixelRatio || 1), { w, h } = size(n, d, wide), room = grow < 1 ? Math.ceil(FALL * d) : 0, W = Math.round(w * dpr), H = Math.round((h + room) * dpr), g = canvas.getContext("2d");
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; canvas.style.width = `${w}px`; canvas.style.height = `${h + room}px`; canvas.style.marginTop = room ? `${-room}px` : ""; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h + room); if (!levels.length) return;
    const at = spots(n, d, { wide, seed }), part = 1 / (1 + (n - 1) * .15), base = h + room, m = Math.min(n, wide); let low = 0;
    at.forEach(({ x, y, k, turn }, i) => {
      const t = Math.min(1, Math.max(0, (grow - (n > 1 ? i / (n - 1) : 0) * (1 - part)) / part)); if (!t) return;
      const up = base - y - FALL * d * (1 - t * t); if (i < m) low = Math.max(low, t * t);
      shade(g, x, up, d, t * t); g.globalAlpha = Math.min(1, t / .25); log(g, x, up, d, k, turn); g.globalAlpha = 1;
    });
    if (!low) return;
    // shadow on the ground: along the last log to the right, and a narrow one below all of them
    const right = (LEFT + .5 + (m - 1) * STEP[0]) * d;
    blot(g, right + .60 * d, base - .16 * d, .66 * d, .19 * d, -.44, .46 * low); blot(g, right / 2 + .26 * d, base - .01 * d, right / 2 + .24 * d, .085 * d, 0, .55 * low);
  }
  return { ready, size, pile, log, spots };
})();
