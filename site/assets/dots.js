/* Numbers made of dots. Every character is a small grid whose dots switch on and off one by one; the plain text stays for screen readers.
   GeoDots.set(element, "12.358") writes or changes a number in place, GeoDots.count(element, value, words) counts up to it once it is in view. */
(function (global) {
  "use strict";
  const DIGIT = {
    0: ".####. #....# #....# #....# #....# #....# #....# .####.", 1: "...#.. ..##.. .#.#.. ...#.. ...#.. ...#.. ...#.. .#####",
    2: ".####. #....# .....# ....#. ..##.. .#.... #..... ######", 3: ".####. #....# .....# ..###. .....# .....# #....# .####.",
    4: "....#. ...##. ..#.#. .#..#. #...#. ###### ....#. ....#.", 5: "###### #..... #####. .....# .....# .....# #....# .####.",
    6: "..###. .#.... #..... #####. #....# #....# #....# .####.", 7: "###### .....# ....#. ....#. ...#.. ...#.. ..#... ..#...",
    8: ".####. #....# #....# .####. #....# #....# #....# .####.", 9: ".####. #....# #....# #....# .##### .....# ....#. .###..",
    "%": "##...# ##...# ....#. ...#.. ..#... .#.... #...## #...##", " ": "...... ...... ...... ...... ...... ...... ...... ......" };
  const MARK = { ".": ". . . . . . . #", ",": ".. .. .. .. .. .. .# #.", "/": "...# ...# ..#. ..#. .#.. .#.. #... #..." }, ROWS = 8, GAP = 1.5, NS = "http://www.w3.org/2000/svg";
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), grid = (ch) => (MARK[ch] || DIGIT[ch] || DIGIT[" "]).split(" ");
  const node = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };

  /* form is a text with the same places, when the number itself still has empty ones */
  function set(el, text, form = text) {
    text = String(text);
    if (el._text === text) return;
    const shape = [...String(form)].map((c) => (MARK[c] ? c : "0")).join("");
    if (el._shape !== shape) {
      const svg = node("svg", { "aria-hidden": "true" }), sr = document.createElement("span"); let x = 0, after = false; // in "74/90" the part from the slash on is lighter
      sr.className = "sr"; el._cells = [];
      for (const c of shape) {
        const wide = grid(c)[0].length, dots = []; after = after || c === "/";
        for (let r = 0; r < ROWS; r++) for (let q = 0; q < wide; q++) {
          if (MARK[c] && grid(c)[r][q] !== "#") { dots.push(null); continue; }
          const d = node("circle", { cx: (x + q + .5).toFixed(2), cy: r + .5, r: .4, ...(after && { "fill-opacity": .42 }) }); d.style.setProperty("--d", (q * 7 + r * 5 + el._cells.length * 3) % 11); svg.append(d); dots.push(d);
        }
        el._cells.push(dots); x += wide + GAP;
      }
      svg.setAttribute("viewBox", `0 0 ${x - GAP} ${ROWS}`); svg.style.aspectRatio = `${x - GAP} / ${ROWS}`;
      el.replaceChildren(sr, svg); el._shape = shape; void svg.getBoundingClientRect(); // so that the first dots fade in too
    }
    el.classList.add("dots"); el.firstChild.textContent = text; el._text = text;
    [...text].forEach((c, i) => {
      const g = grid(c), w = g[0].length;
      el._cells[i].forEach((d, k) => { if (d) d.classList.toggle("on", MARK[shape[i]] ? c === shape[i] : g[Math.floor(k / w)][k % w] === "#"); });
    });
  }

  /* words turns a value into its text; the text of the final value gives the number of places, so that nothing moves while it counts */
  function count(el, value, words) {
    const end = words(value), pad = (s) => s.padStart(end.length, " ");
    if (calm.matches || !global.IntersectionObserver) return set(el, end);
    if (el._seen) return set(el, end);
    set(el, " ".repeat(end.length), end);
    new IntersectionObserver((l, o) => {
      if (!l.some((x) => x.isIntersecting)) return;
      o.disconnect(); el._seen = true;
      const t0 = performance.now(), run = (now) => { const t = Math.min(1, (now - t0) / 1100), v = t < 1 ? value * (1 - (1 - t) ** 3) : value, s = pad(words(v)); set(el, s.length > end.length ? end : s, end); if (t < 1) setTimeout(() => requestAnimationFrame(run), 70); };
      requestAnimationFrame(run);
    }, { threshold: .4 }).observe(el);
  }
  global.GeoDots = { set, count };
})(window);
