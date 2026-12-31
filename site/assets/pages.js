/* The sections around the map: opening picture, findings, method, data, about.
   Every figure in the text and in the charts is read from data/annual.json. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), REV = new URL(document.currentScript.src).search, calm = matchMedia("(prefers-reduced-motion: reduce)");
  let P = null;
  const say = (en, tr) => (P.lang === "tr" ? tr : en);
  const put = (s, ...kids) => { const e = $(s); if (e) e.replaceChildren(...kids.flat().filter((x) => x != null && x !== false)); return e; };
  const h = (...a) => P.h(...a), num = (v, d) => P.num(v, P.lang, d), ha = (v) => P.ha(v, P.lang), pc = (v, d) => P.pc(v, P.lang, d), name = (n) => P.names(n, P.lang), pcs = (v, d) => P.pcs(v, d);
  function svg(tag, a, ...kids) {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in a) if (a[k] != null) e.setAttribute(k, a[k]);
    e.append(...kids);
    return e;
  }
  /* Runs once, shortly before the element comes into view */
  function near(e, run) {
    const o = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { o.disconnect(); run(); } }, { rootMargin: "400px 0px" });
    o.observe(e);
  }

  /* ---------------------------------------------------------- first screen */
  function lead() {
    const A = P.D.annual;
    put("#lead", say(`Landsat images show that Istanbul has permanently lost ${num(A.loss_total_ha)} hectares of trees since 2013.`, `Landsat uydu görüntüleri, İstanbul'da 2013'ten bu yana ${num(A.loss_total_ha)} hektarlık kalıcı orman kaybı yaşandığını gösteriyor.`));
    const pic = $("#h-img");
    if (pic) pic.alt = say("Istanbul province from space: a Landsat image of summer 2026 with the losses of 2014 to 2025 in orange and red", "İstanbul ilinin 2026 yazına ait Landsat görüntüsü; 2014-2025 kayıpları turuncudan kırmızıya doğru renklendirilmiştir");
  }
  /* The losses appear on the picture year by year, once */
  async function paintLoss() {
    const c = $("#h-loss"), i = new Image();
    if (!c) return;
    i.src = "data/province_loss.png" + REV;
    await i.decode();
    c.width = i.width;
    c.height = i.height;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(i, 0, 0);
    const from = g.getImageData(0, 0, c.width, c.height).data, out = g.createImageData(c.width, c.height), px = new Uint32Array(out.data.buffer), at = Array.from({ length: 13 }, () => []);
    for (let k = 0; k < px.length; k++) if (from[4 * k]) at[from[4 * k]].push(k);
    g.clearRect(0, 0, c.width, c.height);
    const color = (y) => { const v = parseInt(P.D.meta.loss_colors[y].slice(1), 16); return (0xff000000 | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0; };
    const step = (n) => { const v = color(2013 + n); for (const k of at[n]) px[k] = v; };
    const show = () => g.putImageData(out, 0, 0);
    if (calm.matches) { for (let n = 1; n < 13; n++) step(n); return show(); }
    for (let n = 1; n < 13; n++) { await new Promise((f) => setTimeout(f, n === 1 ? 350 : 130)); step(n); show(); }
  }

  /* -------------------------------------------------------------- findings */
  /* Three key figures made of dots, each with a small picture of dots under it */
  function keys() {
    const A = P.D.annual, all = A.years.filter((y) => y.year > 2013 && y.year < 2026), C = A.loss_check, part = (100 * A.loss_total_ha) / A.years[0].classes["Tree cover"];
    const field = (list, w, hh) => svg("svg", { viewBox: `0 0 ${w} ${hh}`, class: "key-f", "aria-hidden": "true" }, ...list.map(([x, y, r, o]) => svg("circle", { cx: x + .5, cy: y + .5, r, opacity: o })));
    const card = (kind, words, value, text, unit, pic) => { const n = h("span"); GeoDots.count(n, value, text); return h("article", { class: "key-c " + kind }, h("h3", {}, words), h("p", { class: "key-n" }, n, unit && h("span", { class: "key-u" }, unit)), pic); };
    const tall = Math.max(...all.map((y) => Math.round(y.loss_ha / 200))), bars = all.flatMap((y, i) => Array.from({ length: Math.round(y.loss_ha / 200) }, (_, k) => [i * 2.4, tall - 1 - k, .34, 1]));
    const trees = Array.from({ length: 100 }, (_, i) => [i % 25, Math.floor(i / 25), .34, i < Math.floor(part) ? .28 : i < part ? .6 : 1]), points = Array.from({ length: C.of }, (_, i) => [i % 18, Math.floor(i / 18), .34, i < C.confirmed ? 1 : .22]);
    put("#keys",
      card("key-loss", say("Permanent forest loss, 2014 to 2025", "Kalıcı orman kaybı (2014-2025)"), A.loss_total_ha, (v) => num(Math.round(v)), "ha", field(bars, 11 * 2.4 + 1, tall)),
      card("key-part", say("Share of the forest of 2013", "2013'teki ormanlık alana oranı"), part, (v) => pc(v, 1), null, field(trees, 25, 4)),
      card("key-sure", say("Loss points confirmed on satellite images", "Uydu görüntüsüyle doğrulanan kayıp noktası"), C.confirmed, (v) => `${Math.round(v)}/${C.of}`, null, field(points, 18, 5)));
  }
  function years() {
    const A = P.D.annual, all = A.years.filter((y) => y.year > 2013 && y.year < 2026), sum = all.filter((y) => y.year < 2018).reduce((s, y) => s + y.loss_ha, 0);
    put("#y-p", say(`${pc((100 * sum) / A.loss_total_ha, 0)} of the loss happened between 2014 and 2017, when the airport, the bridge and the motorway were built.`,
      `Kaybın ${pcs((100 * sum) / A.loss_total_ha, 0)}, havalimanı, köprü ve otoyolun inşa edildiği 2014-2017 döneminde gerçekleşti.`));
    put("#y-one", say(`One log stands for ${LOG} ha.`, `Her tomruk ${LOG} hektarı temsil eder.`));
    put("#f-years",
      h("div", { class: "yc", "aria-hidden": "true" }, all.map((y) => h("div", { class: "yc-col", style: `--c:${P.yearColor(y.year)}`, "data-n": Math.round(y.loss_ha / LOG), "data-tip": `${y.year}\n${say("This study", "Bu çalışma")}: ${ha(y.loss_ha)}\nHansen: ${ha(y.hansen_ha)}` }, h("b", { class: "num" }, num(y.loss_ha)), h("canvas"), h("span", { class: "num" }, String(y.year))))),
      h("div", { class: "sr" }, h("table", {}, h("caption", {}, say("Loss by year in hectares", "Yıllara göre kayıp, hektar")), h("thead", {}, h("tr", {}, [say("Year", "Yıl"), say("This study", "Bu çalışma"), "Hansen"].map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, all.map((y) => h("tr", {}, h("th", { scope: "row" }, y.year), h("td", {}, num(y.loss_ha)), h("td", {}, num(y.hansen_ha))))))));
    piles();
  }
  /* One log stands for 100 ha. The piles are as large as the width allows; they come down once, from 2014 to 2025, when the chart is in view */
  const LOG = 100;
  let sized = null, eye = null, fell = 0;                          // fell: 0 not seen yet, 1 coming down, 2 all logs lie
  async function piles() {
    const ok = await GeoLogs.ready, box = $(".yc"), cols = box ? [...box.children] : []; if (!cols.length) return;
    const n = cols.map((c) => +c.dataset.n), d = Math.min(34, (cols[0].clientWidth * 95) / GeoLogs.size(3, 100).w);
    const draw = (i, grow) => { GeoLogs.pile(cols[i].querySelector("canvas"), n[i], d, { seed: i + 3, grow }); cols[i].toggleAttribute("data-on", grow === 1); };
    if (eye) eye.disconnect();
    if (!ok || calm.matches || fell) { fell = 2; cols.forEach((c, i) => draw(i, 1)); }
    else {
      cols.forEach((c, i) => draw(i, 0));
      eye = new IntersectionObserver((l) => {
        if (!l.some((x) => x.isIntersecting)) return;
        eye.disconnect(); fell = 1; const t0 = performance.now();
        requestAnimationFrame(function step(now) {
          if (fell !== 1) return;
          n.forEach((k, i) => { if (!cols[i].hasAttribute("data-on")) draw(i, Math.min(1, Math.max(0, (now - t0 - 45 * i) / (260 + 24 * k)))); });
          if (cols.every((c) => c.hasAttribute("data-on"))) fell = 2; else requestAnimationFrame(step);
        });
      }, { threshold: .4 });
      eye.observe(box);
    }
    if (!sized) { let w = 0; sized = new ResizeObserver(([e]) => { if (w && w !== e.contentRect.width) piles(); w = e.contentRect.width; }); sized.observe($("#f-years")); }
  }

  /* The five largest patches in 2013 and today */
  let pick = 1, shots = null, shown = "";
  function places() {
    const five = P.D.hotspots.features.slice(0, 5), now = five[pick - 1], p = now.properties, A = P.D.annual;
    put("#p-p", say(`${pc((100 * five[0].properties.area_ha) / A.loss_total_ha, 0)} of the loss lies in one place: Istanbul Airport.`, `Toplam kaybın ${pcs((100 * five[0].properties.area_ha) / A.loss_total_ha, 0)} İstanbul Havalimanı alanında gerçekleşti.`));
    put("#p-list", five.map(({ properties: q }) => h("li", {}, h("button", { type: "button", "aria-pressed": String(q.rank === pick), onclick: () => { pick = q.rank; places(); $(`#p-list li:nth-child(${pick}) button`).focus({ preventScroll: true }); } },
      h("span", { class: "t" }, h("b", {}, name(q.name)), h("small", { class: "num" }, `${name(q.district)}, ${q.loss_years.split(", ").sort().join(say(" and ", " ve "))}`)), h("span", { class: "v num" }, ha(q.area_ha))))));
    const box = $("#p-pics");
    if (!shots) {
      shots = [2013, 2025].map((y) => { const c = h("canvas", { role: "img" }), cap = h("figcaption"); box.append(h("figure", {}, h("div", { class: "pic" }, c), cap)); return { y, c, cap }; });
      near(box, () => { box.dataset.near = ""; draw(); new ResizeObserver(() => { shown = ""; draw(); }).observe(box); });
    }
    for (const { y, c, cap } of shots) { const s = GeoSight.sensorOf(y); c.parentElement.dataset.miss = say("The picture could not be loaded.", "Görüntü yüklenemedi."); cap.replaceChildren(h("b", { class: "num" }, y), ` ${s.name}, ${s.m} m`); c.setAttribute("aria-label", `${name(p.name)}, ${y}, ${s.name}`); }
    put("#p-foot", h("button", { type: "button", class: "tool", onclick: () => P.open({ ...p, kind: "hotspot" }) }, say("Open on the map", "Haritada aç")),
      h("p", {}, say("White line: outline of the loss patch. ", "Beyaz çizgi, kayıp alanının sınırını gösterir. "), h("a", { href: "https://cloudless.eox.at", target: "_blank", rel: "noopener" }, "EOxCloudless"), " by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2025)"));
    draw();
    function draw() {
      if (!("near" in box.dataset) || shown === `${pick}`) return;
      shown = `${pick}`;
      const f = P.D.hotspots.features[pick - 1], b = f.bbox, lat = (b[1] + b[3]) / 2, k = 111320, { clientWidth: w, clientHeight: hh } = shots[0].c;
      const half = Math.max(1500, 0.56 * (b[2] - b[0]) * k * Math.cos((lat * Math.PI) / 180), (0.56 * (b[3] - b[1]) * k * w) / hh) / Math.cos((lat * Math.PI) / 180), [x, y] = GeoCore.toMerc((b[0] + b[2]) / 2, lat);
      for (const s of shots) s.c.parentElement.classList.remove("fail"), GeoSight.paint(s.c, { x, y, half, edges: P.rings(f.geometry, half / 26) }, s.y).catch(() => s.c.parentElement.classList.add("fail"));
    }
  }

  /* The province as a model: the height of a district is its loss (blocks.js) */
  function districts() {
    const first = [...P.D.annual.districts].sort((a, b) => b.loss_ha - a.loss_ha), top = first[0], share = pcs(top.loss_pct_of_2013_tree);
    put("#d-p", say(`${name(top.district)} lost ${pc(top.loss_pct_of_2013_tree)} of its trees.`, `En büyük kayıp, 2013'teki ormanlık alanının ${share}n${share.at(-1)} yitiren Arnavutköy'de gerçekleşti.`));
    near($("#f-districts"), () => GeoBlocks.mount($("#f-districts"), P).catch(console.warn));
  }

  /* ---------------------------------------------------------------- method */
  function method() {
    put("#m1-p", say("The cloud-free Landsat views of every summer, merged at 30 m. Grey parts had no clear view.", "Her yaz için bulutsuz Landsat görüntüleri 30 m çözünürlükte birleştirildi. Gri alanlarda bulutsuz görüntü bulunmuyor."));
    if (!$("#f-frames img")) put("#f-frames", P.D.meta.years.map((y) => h("figure", {}, h("img", { src: `data/airport_${y}.webp`, width: 720, height: 480, loading: "lazy", alt: "" }), h("figcaption", { class: "num" }, y))));
    GeoCover.classes($("#f-classes"), P);
    put("#m3-p", say("A wooded pixel counts as lost when its vegetation index (NBR) falls by at least 0.10 and stays low for two summers in a row and in 2026.",
      "Bitki örtüsü indisi (NBR) en az 0,10 azalan, art arda iki yaz boyunca ve 2026'da da düşük kalan orman pikselleri kalıcı kayıp olarak kabul edildi."));
    GeoEvidence.rule($("#f-rule"), P);
    GeoEvidence.wall($("#f-check"), P);
  }

  /* ------------------------------------------------------------------ data */
  const SETS = [
    ["Landsat 8/9 Collection 2 Level-2", "https://doi.org/10.5066/P9OGBGM6", ["Summer composites, land cover, loss", "Yaz görüntüleri, sınıflandırma, kayıp haritası"], "30 m", "2013-2026", ["USGS, public domain", "USGS, kamu malı"]],
    ["ESA WorldCover v200", "https://doi.org/10.5281/zenodo.7254221", ["Training and test labels", "Eğitim ve test etiketleri"], "10 m", "2021", "CC BY 4.0"],
    ["Hansen Global Forest Change v1.13", "https://storage.googleapis.com/earthenginepartners-hansen/GFC-2025-v1.13/download.html", ["Comparison, sea mask", "Karşılaştırma, deniz maskesi"], "30 m", "2001-2025", "CC BY 4.0"],
    ["Impact Observatory Land Cover v02", "https://planetarycomputer.microsoft.com/dataset/io-lulc-annual-v02", ["Comparison", "Karşılaştırma"], "10 m", "2017, 2023", "CC BY 4.0"],
    ["Sentinel-2 Level-2A", "https://doi.org/10.5270/S2_-znk9xsj", ["Accuracy check of the map", "Haritanın doğruluk değerlendirmesi"], "10 m", "2017-2026", ["Copernicus, open", "Copernicus, açık"]],
    ["Sentinel-2 cloudless, EOX", "https://cloudless.eox.at", ["Satellite pictures of a chosen place", "Seçilen yerin uydu görüntüleri"], "10 m", "2016-2025", "CC BY-NC-SA 4.0"],
    ["geoBoundaries", "https://www.geoboundaries.org", ["Province and district borders", "İl ve ilçe sınırları"], "", "", "ODbL"],
    ["OpenStreetMap", "https://www.openstreetmap.org/copyright", ["Place names, Northern Marmara Motorway, base map", "Yer adları, Kuzey Marmara Otoyolu, altlık harita"], "", "2026", "ODbL"],
  ];
  function data() {
    const l = P.lang === "tr" ? 1 : 0, heads = say(["Dataset", "Use", "Pixel", "Years", "License"], ["Veri seti", "Kullanım amacı", "Çözünürlük", "Yıllar", "Lisans"]), one = (v) => (Array.isArray(v) ? v[l] : v);
    put("#data-p", say("All data are open.", "Kullanılan verilerin tamamı açık erişimlidir."));
    put("#data-table", h("thead", {}, h("tr", {}, heads.map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, SETS.map(([n, url, use, m, y, lic]) => h("tr", {}, h("th", { scope: "row" }, h("a", { href: url, target: "_blank", rel: "noopener" }, n)), h("td", { "data-h": heads[1] }, one(use)), h("td", { "data-h": heads[2], class: "num" }, m.replace(" ", "\u00a0")), h("td", { "data-h": heads[3], class: "num" }, y), h("td", { "data-h": heads[4] }, one(lic))))));
  }

  /* ----------------------------------------------------------------- about */
  function about() {
    put("#a-project", say("A project from Istanbul Technical University, Geomatics Engineering. Ömür Altunbey, 2026.",
      "İstanbul Teknik Üniversitesi, Geomatik Mühendisliği. Ömür Altunbey, 2026."));
    const reads = say("A classifier trained for this map works out what a question asks. Every number is computed from the data of the map.", "Soruları, bu harita için eğitilmiş bir sınıflandırma modeli yorumlar. Yanıtlardaki bütün sayılar haritanın kendi verilerinden hesaplanır.");
    const aloud = say("Speech is turned into text by the browser, usually with a service of its vendor. On the live site the answers are also read with an AI-generated voice; those recordings are not part of this copy.", "Sesli sorular tarayıcının konuşma tanıma özelliğiyle yazıya dönüştürülür; tarayıcılar bunun için genellikle üreticilerinin hizmetini kullanır. Yayındaki sitede yanıtlar yapay zekâ ile üretilmiş bir sesle de okunur; bu kayıtlar bu kopyada yer almaz.");
    put("#a-bot", h("p", {}, reads), h("p", {}, aloud));
    put("#a-limits", say(`Not an official forest inventory; nothing was checked in the field. By the random sample the real loss is larger than the map shows: ${num(P.D.annual.loss_check.full_ha)} ± ${ha(P.D.annual.loss_check.full_ci_ha)}.`,
      `Harita resmî bir orman envanteri değildir ve arazi çalışmasıyla doğrulanmamıştır. Rastgele örneklemeye dayalı tahmine göre gerçek kayıp haritadakinden yüksektir: ${num(P.D.annual.loss_check.full_ha)} ± ${ha(P.D.annual.loss_check.full_ci_ha)}.`));
    put("#credits", say("Landsat: U.S. Geological Survey. Loss comparison: Hansen/UMD/Google/USGS/NASA. Land cover: ESA WorldCover; Impact Observatory, Microsoft, Esri. Satellite pictures from 2016 on: EOxCloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016-2025). Pictures in Findings and Method: Landsat and Sentinel-2 (contains modified Copernicus Sentinel data 2015-2026). Terrain: Terrain Tiles (Mapzen); produced using Copernicus data and information funded by the European Union (EU-DEM layers); ETOPO1, NOAA; GMTED2010 and SRTM, U.S. Geological Survey. Airport model and base map: © OpenStreetMap contributors; OpenMapTiles, OpenFreeMap.",
      "Landsat: U.S. Geological Survey. Kayıp karşılaştırması: Hansen/UMD/Google/USGS/NASA. Arazi örtüsü: ESA WorldCover; Impact Observatory, Microsoft, Esri. 2016 ve sonrasının uydu görüntüleri: EOxCloudless, EOX IT Services GmbH (değiştirilmiş Copernicus Sentinel verisi içerir, 2016-2025). Bulgular ve Yöntem bölümlerindeki görüntüler: Landsat ve Sentinel-2 (değiştirilmiş Copernicus Sentinel verisi içerir, 2015-2026). Yükseklik: Terrain Tiles (Mapzen); Avrupa Birliği'nin finanse ettiği Copernicus verileri (EU-DEM); ETOPO1, NOAA; GMTED2010 ve SRTM, U.S. Geological Survey. Havalimanı modeli ve altlık harita: © OpenStreetMap katkıcıları; OpenMapTiles, OpenFreeMap."));
  }

  function draw(p) { P = p; lead(); keys(); years(); places(); districts(); GeoCover.strip($("#f-cover"), P); method(); data(); about(); }
  /* the opening without WebGL: the picture of 2026 and the losses on it */
  function still() { const i = $("#h-img"); i.srcset = "data/province_s.webp 1400w, data/province.webp 2800w"; i.sizes = "(max-width: 940px) 100vw, 1200px"; i.src = "data/province.webp" + REV; paintLoss().catch(console.warn); }
  window.GeoPages = { draw, still };
})();
