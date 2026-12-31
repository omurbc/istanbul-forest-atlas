/* Satellite picture of one place, drawn from map tiles into a canvas. Summers up to 2015 come from the
   Landsat composites of this study (30 m), later ones from the yearly Sentinel-2 mosaics of EOX (10 m). */
(function (global) {
  "use strict";

  const HALF = Math.PI * 6378137; // half the width of the world in the map projection (EPSG:3857)
  const LAST = 2025; // newest yearly mosaic
  const eox = (y) => (z, c, r) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless${y > 2016 ? `-${y}` : ""}_3857/default/g/${z}/${r}/${c}.jpg`;
  const own = (y) => (z, c, r) => `data/place_${y}/${c}_${r}.webp`;
  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });

  const sensorOf = (year) => (year <= 2015 ? { year, name: "Landsat", m: 30 } : { year: Math.min(year, LAST), name: "Sentinel-2", m: 10 });

  /* view = { x, y, half } is the middle and half the width of the picture in metres of the projection.
     Draws tile by tile and resolves with the picture that is really shown. */
  async function paint(canvas, view, year) {
    const run = (canvas.run = (canvas.run || 0) + 1), dpr = Math.min(2, global.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr), g = canvas.getContext("2d");
    if (!w || !h) return null;
    canvas.width = w;
    canvas.height = h;
    g.imageSmoothingQuality = "high";
    const k = w / (2 * view.half), X = (x) => (x - view.x) * k + w / 2, Y = (y) => (view.y - y) * k + h / 2; // projection -> pixels
    let s = sensorOf(year);
    // whole pixels, so that neighbouring tiles meet without a seam
    const place = (img, x0, y1, x1, y0) => { const [l, t, r, b] = [X(x0), Y(y1), X(x1), Y(y0)].map(Math.round); if (canvas.run === run) g.drawImage(img, l, t, r - l, b - t); };
    const tiles = async (url, z, bounds) => {
      const size = (2 * HALF) / 2 ** z, col = (x) => Math.floor((x + HALF) / size), row = (y) => Math.floor((HALF - y) / size), jobs = [];
      const hh = view.half * h / w;
      for (let c = col(view.x - view.half); c <= col(view.x + view.half); c++) for (let r = row(view.y + hh); r <= row(view.y - hh); r++) {
        if (bounds && (c < bounds.x[0] || c > bounds.x[1] || r < bounds.y[0] || r > bounds.y[1])) continue;
        const x = c * size - HALF, y = HALF - r * size;
        jobs.push(load(url(z, c, r)).then((i) => place(i, x, y, x + size, y - size)));
      }
      await Promise.all(jobs);
    };
    const { place_tiles: P, corners: C } = global.GeoCore.data.meta;
    if (s.m === 30) await tiles(own(s.year), P.z, P);
    else try {
      await tiles(eox(s.year), Math.max(8, Math.min(14, Math.ceil(Math.log2((HALF * k) / 128) - 0.35))));
    } catch (e) { // the mosaics are not reachable: the coarser picture behind the map
      console.warn(e);
      const [x0, y1] = global.GeoCore.toMerc(...C[0]), [x1, y0] = global.GeoCore.toMerc(...C[2]);
      s = { year, name: "Landsat", m: 30 };
      const img = await load(`data/rgb_${year}.webp`);
      if (canvas.run === run) g.clearRect(0, 0, w, h);
      place(img, x0, y1, x1, y0);
    }
    if (canvas.run !== run) return null;
    if (view.edges) {
      g.lineCap = "round";
      const thin = view.half > 4000 ? 0.7 : 1; // a wide view shows many lines
      for (const [width, color] of [[2.8, "rgba(0, 0, 0, .55)"], [1.3, "#fff"]]) {
        g.beginPath();
        for (const [x0, y0, x1, y1] of view.edges) { g.moveTo(X(x0), Y(y0)); g.lineTo(X(x1), Y(y1)); }
        g.lineWidth = width * thin * dpr;
        g.strokeStyle = color;
        g.stroke();
      }
    }
    if (view.point) {
      for (const [width, color] of [[4, "rgba(0, 0, 0, .5)"], [2, "#fff"]]) {
        g.beginPath();
        g.arc(w / 2, h / 2, 9 * dpr, 0, 7);
        g.lineWidth = width * dpr;
        g.strokeStyle = color;
        g.stroke();
      }
    }
    return s;
  }

  global.GeoSight = { paint, sensorOf };
})(window);
