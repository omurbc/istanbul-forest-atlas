/* The informative page: language, day and night, header, the opening and the question box that leads to the analysis screen.
   The sections are drawn by pages.js, the opening by hero.js. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), root = document.documentElement, single = matchMedia("(max-width: 940px)"), query = new URLSearchParams(location.search);
  const { num, ha, pc, pcs, names } = GeoBot, SHORT = { en: GeoBot.SHORT.en, tr: ["Ormanlık alan", ...GeoBot.SHORT.tr.slice(1)] };
  let D = null, lang = "en", hero = null, at = { t: 0, p: 0 };
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k === "onclick") e.addEventListener("click", v); else e.setAttribute(k, v === true ? "" : v); }
    e.append(...kids.flat().filter((x) => x != null && x !== false));
    return e;
  }
  const T = {
    en: {
      doc: "Istanbul Forest Atlas, 2013 to 2026", brand: "Istanbul Forest Atlas", skip: "Skip to the findings", nav: "Sections", menu: "Menu", menux: "Close", other: "Türkçe", day: "Day", night: "Night",
      n_find: "Findings", n_method: "Method", n_data: "Data", n_about: "About", title: "Change in the forests of Istanbul, 2013 to 2026", go: "Analyse with GeoChatBot",
      y_h: "Loss by year", p_h: "Largest loss areas", d_h: "Loss by district", c_h: "The lost areas today", m1_h: "Summer composites", m2_h: "Land-cover classification", m3_h: "Rule for permanent loss", m4_h: "Check of the loss map", a1_h: "Project", a2_h: "GeoChatBot and voice", a3_h: "Limits",
      school: "Istanbul Technical University, Geomatics Engineering", top: "Back to the top",
      bot: "GeoChatBot",
      ask: "Question", send: "Ask",
      wait: "Loading the trees", photo: "Landsat 8/9",
    },
    tr: {
      doc: "İstanbul Orman Atlası (2013-2026)", brand: "İstanbul Orman Atlası", skip: "Bulgulara geç", nav: "Bölümler", menu: "Menü", menux: "Kapat", other: "English", day: "Gündüz", night: "Gece",
      n_find: "Bulgular", n_method: "Yöntem", n_data: "Veriler", n_about: "Hakkında", title: "İstanbul ormanlarının değişimi (2013-2026)", go: "GeoChatBot ile analiz",
      y_h: "Yıllara göre kayıp", p_h: "En büyük kayıp alanları", d_h: "İlçelere göre kayıp", c_h: "Kayıp alanlarının bugünkü durumu", m1_h: "Bulutsuz yaz görüntüleri", m2_h: "Arazi örtüsü sınıflandırması", m3_h: "Kalıcı kayıp ölçütü", m4_h: "Doğruluk değerlendirmesi", a1_h: "Proje", a2_h: "GeoChatBot ve sesli sohbet", a3_h: "Sınırlılıklar",
      school: "İstanbul Teknik Üniversitesi, Geomatik Mühendisliği", top: "Başa dön",
      bot: "GeoChatBot",
      ask: "Soru", send: "Sor",
      wait: "Ağaçlar yükleniyor", photo: "Landsat 8/9",
    },
  };
  const t = (k) => T[lang][k], say = (en, tr) => (lang === "tr" ? tr : en);

  /* ------------------------------------------------------ language, theme */
  function speak(l, keep) {
    lang = l === "tr" ? "tr" : "en";
    if (keep) try { localStorage.setItem("lang", lang); } catch { /* private window */ }
    root.lang = lang;
    document.title = t("doc");
    document.querySelectorAll("[data-t]").forEach((e) => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll("[data-ta]").forEach((e) => e.setAttribute("aria-label", t(e.dataset.ta)));
    $("#lang").textContent = t("other"); $("#lang").lang = lang === "tr" ? "en" : "tr";
    $("#menu").textContent = t(root.dataset.menu ? "menux" : "menu");
    theme();
    if (D) { captions(); draw(); }
  }
  function theme(next) {
    if (next) { root.classList.add("cut"); root.dataset.theme = next; void root.offsetWidth; setTimeout(() => root.classList.remove("cut")); try { localStorage.setItem("theme", next); } catch { /* private window */ } }
    const night = root.dataset.theme === "night";
    $("#theme").textContent = t(night ? "day" : "night");
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--bar").trim();
    if (!D) return;
    for (const [y, c] of Object.entries(D.meta.loss_colors)) root.style.setProperty(`--y${y}`, night ? GeoCore.flip(c) : c);
    D.meta.class_colors.forEach((c, k) => root.style.setProperty(`--k${k}`, night ? GeoCore.dim(c) : c));
    if (hero) hero.colours();
    GeoForest.mount($("#forest"));
    if (next) draw();
  }
  function menu(on) {
    if (on) root.dataset.menu = "open"; else delete root.dataset.menu;
    $("#menu").setAttribute("aria-expanded", !!on);
    for (const e of document.querySelectorAll("main, footer")) e.inert = !!on;
    $("#menu").textContent = t(on ? "menux" : "menu");
  }
  function wire() {
    $("#menu").addEventListener("click", () => menu(!root.dataset.menu));
    $("#nav").addEventListener("click", (e) => { if (e.target.closest("a")) menu(false); });
    single.addEventListener("change", () => menu(false));
    $("#lang").addEventListener("click", () => speak(lang === "tr" ? "en" : "tr", true));
    $("#theme").addEventListener("click", () => theme(root.dataset.theme === "night" ? "day" : "night"));
    $("#spin").addEventListener("click", () => spin(!hero.turning()));
    addEventListener("keydown", (e) => { if (e.key === "Escape" && root.dataset.menu) { menu(false); $("#menu").focus(); } });
    const links = new Map([...document.querySelectorAll('#nav a[href^="#"]')].map((a) => [a.hash.slice(1), a]));
    // the last section that has passed the middle of the window: right too after a jump over several sections
    const mark = () => { const now = [...links.keys()].filter((id) => document.getElementById(id).getBoundingClientRect().top < innerHeight * .45).at(-1); links.forEach((a, id) => { if (id === now) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }); };
    const seen = new IntersectionObserver(mark, { rootMargin: "-45% 0px -54% 0px" });
    document.querySelectorAll("main > section").forEach((s) => seen.observe(s));
    const over = () => {
      const b = $("#hero").getBoundingClientRect().bottom;
      root.toggleAttribute("data-over", b > innerHeight * .62);
      const end = $("#geochatbot").getBoundingClientRect().bottom; root.toggleAttribute("data-band", end > 64); $(".bar").style.setProperty("--k", `${(100 * Math.max(0, Math.min(1, (end - 64) / (single.matches ? 180 : 220)))).toFixed(1)}%`);
      $("#scene").style.setProperty("--out", Math.max(0, Math.min(1, (innerHeight - b) / (innerHeight * .55))).toFixed(3));
    };
    over(); addEventListener("scroll", over, { passive: true });
    const tip = $("#tip"), hide = () => { tip.hidden = true; };
    document.addEventListener("pointerover", (e) => {
      const s = e.pointerType === "mouse" && e.target.closest && e.target.closest("[data-tip]");
      if (!s) return hide();
      tip.textContent = s.dataset.tip; tip.hidden = false;
      const r = s.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight, up = r.top - hh - 8;
      tip.style.transform = `translate(${Math.round(Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2)))}px, ${Math.round(up < 8 ? r.bottom + 8 : up)}px)`;
    });
    document.addEventListener("pointerdown", hide);
    addEventListener("scroll", hide, { passive: true });
  }

  /* ----------------------------------------------------------- the opening */
  const SPOTS = [["airport", "Istanbul Airport", "İstanbul Havalimanı"], ["terkos", "Lake Terkos", "Terkos Gölü"], ["bridge", "Yavuz Sultan Selim Bridge", "Yavuz Sultan Selim Köprüsü"]];
  let loss = [], tags = [];
  function captions() {
    const A = D.annual, first = loss.slice(0, 4).reduce((a, b) => a + b, 0), late = loss.slice(4), part = (100 * A.loss_total_ha) / A.years[0].classes["Tree cover"], air = D.hotspots.features[0].properties.area_ha;
    $("#cap1").replaceChildren(h("h2", {}, say("2014 to 2017: airport, bridge and motorway", "2014-2017: havalimanı, köprü ve otoyol")), h("p", {}, say(`${pc((100 * first) / A.loss_total_ha, "en", 0)} of the permanent loss happened in these four years.`, `Kalıcı kaybın ${pcs((100 * first) / A.loss_total_ha, 0)} bu dört yılda gerçekleşti.`)));
    const port = D.hotspots.features[0].properties, built = pcs((100 * port.loss_to["Built-up"]) / port.area_ha, 0);
    $("#cap2").replaceChildren(h("h2", {}, say("Istanbul Airport opened in 2018", "İstanbul Havalimanı 2018'de açıldı")), h("p", {}, say(`${ha(air, "en")} of trees were lost here; ${pc((100 * port.loss_to["Built-up"]) / port.area_ha, "en", 0)} of that land is built-up in 2026.`, `Havalimanı ve çevresinde orman kaybı ${num(air, "tr")} hektarı buldu; bu alanın ${built} 2026'da yapılaşmış durumda.`)));
    $("#cap3").replaceChildren(h("h2", {}, say("2018 to 2025: smaller patches", "2018-2025: küçük ve dağınık kayıplar")), h("p", {}, say(`Across the province, ${num(Math.min(...late), "en")} to ${ha(Math.max(...late), "en")} were lost per year.`, `İl genelinde yıllık kayıp ${num(Math.min(...late), "tr")} ile ${ha(Math.max(...late), "tr")} arasında değişti.`)));
    $("#cap4").replaceChildren(h("h2", {}, say(`${ha(A.loss_total_ha, "en")} of tree cover lost by 2025`, `${ha(A.loss_total_ha, "tr")} kalıcı orman kaybı`)), h("p", {}, say(`${pc(part, "en")} of the tree cover of 2013`, `2014-2025 toplamı, 2013'teki ormanlık alanın ${pcs(part)}`)),
      h("div", { class: "key" }, h("ol", { "aria-hidden": "true" }, loss.map((_, i) => h("li", { style: `--c:var(--y${2014 + i})` }))), h("p", { class: "num" }, h("span", {}, "2014"), h("span", {}, "2025"))), h("a", { class: "btn", href: "analiz.html" }, t("go")));
    fit();
    if (!hero) return;
    $("#one").textContent = say(`One tree stands for ${hero.perTree} ha.`, `Her ağaç ${hero.perTree} hektarı temsil eder.`);
    spin();
    tags = SPOTS.map(([k, en, tr]) => ({ at: hero.info.places[k], e: h("span", {}, say(en, tr)) }));
    $("#tags").replaceChildren(...tags.map((x) => x.e));
    year(at.t, true);
  }
  let shown = "";
  function year(time, force) {
    const y = Math.min(12, Math.ceil(time - 1e-6)), done = loss.slice(0, Math.max(0, y - 1)).reduce((a, b) => a + b, 0) + (y > 0 ? loss[y - 1] * Math.min(1, time - y + 1) : 0), text = `${2013 + Math.max(0, y)}|${Math.round(done / 10)}|${lang}`;
    if (text === shown && !force) return;
    shown = text;
    const sum = time >= 12 ? D.annual.loss_total_ha : Math.round(done / 10) * 10;
    let b = $("#now b"); if (!b) b = h("b");
    GeoDots.set(b, 2013 + Math.max(0, y));
    const words = h("span", {}, y > 0 ? say(`${ha(sum, "en")} lost in total`, `toplam kayıp ${ha(sum, "tr")}`) : say("summer", "yazı"));
    if (b.isConnected) b.nextSibling.replaceWith(words); else $("#now").replaceChildren(b, words);
  }
  function onFrame({ p, t: time, project }) {
    at = { p, t: time };
    const s = p < .1 ? 0 : p < .43 ? 1 : p < .66 ? 2 : p < .87 ? 3 : 4, scene = $("#scene"), show = p > .14 && p < .66;
    if (scene.dataset.stage !== String(s)) { scene.dataset.stage = s; fit(); }
    year(time);
    $("#tags").dataset.on = show ? "" : "no";
    if (show) for (const x of tags) { const [a, b] = project(...x.at); x.e.style.transform = `translate(${a.toFixed(1)}px, ${b.toFixed(1)}px)`; x.e.classList.toggle("off", (x === tags[0] && p > .4) || b < 150 || (free.x > 12 && a < free.x) || b > free.y + free.h + 20); }
  }
  /* The map turns around the middle of the space that the text leaves: beside it, or above it on phones */
  let free = { x: 0, y: 0, w: 1, h: 1 };
  function fit() {
    const scene = $("#scene"), W = scene.clientWidth, H = scene.clientHeight, s = scene.dataset.stage, cap = $(`#cap${s}`), top = $("#bar").offsetHeight;
    if (!single.matches && W / H > 1.05) { const x = Math.max(W * .37, cap.offsetLeft + cap.offsetWidth + 32); free = { x, y: top, w: W - x - cap.offsetLeft, h: H - top - 24 }; }
    else { const text = H - cap.offsetTop; scene.style.setProperty("--text", `${text}px`); free = { x: 12, y: top, w: W - 24, h: H - top - text - 12 }; }
  }
  /* the shadow behind the words, in shares of the screen: from the left, or from below where the words stand under the map */
  function veil() {
    const s = $("#scene"), W = s.clientWidth, H = s.clientHeight, text = free.x > 12 ? 0 : parseFloat(s.style.getPropertyValue("--text")) || 340;
    return text ? { from: (text - 40) / H, to: (text + 160) / H, top: 150 / H, below: true } : { from: .15, to: .64, top: 150 / H, below: false };
  }
  function spin(on) {
    if (on !== undefined) hero.spin(on);
    $("#spin").hidden = false;
    $("#spin").textContent = hero.turning() ? say("Stop turning", "Dönüşü durdur") : say("Turn the map", "Haritayı döndür");
  }
  /* Without WebGL, or with reduced motion: the satellite picture of 2026 with the mapped losses */
  function flat() { $("#hero").classList.add("flat"); GeoPages.still(); }

  /* -------------------------------------------------------------- sections */
  const link = (p) => { location.href = `analiz.html?${p.kind === "district" ? `q=${encodeURIComponent(names(p.name, lang))}` : `yer=${p.lon ?? p.center?.[0]},${p.lat ?? p.center?.[1]}`}`; };
  const rings = (g, min) => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat()).map((r) => r.map((q) => GeoCore.toMerc(...q)))
    .filter((r) => [0, 1].some((k) => Math.max(...r.map((q) => q[k])) - Math.min(...r.map((q) => q[k])) > min))
    .flatMap((r) => r.slice(1).map((q, i) => [...r[i], ...q]));
  const draw = () => { const p = { D, lang, h, num, ha, pc, pcs, SHORT, names, yearColor: (y) => `var(--y${y})`, classColor: (k) => `var(--k${k})`, rings, dark: root.dataset.theme === "night", open: link }; GeoPages.draw(p); GeoDemo.mount(p); };

  async function start() {
    let saved = null;
    try { saved = localStorage.getItem("lang"); } catch { /* private window */ }
    speak(query.get("lang") || saved || "en", !!query.get("lang"));
    wire();
    D = await GeoCore.loadData();
    loss = D.annual.years.filter((y) => y.year > 2013 && y.year < 2026).map((y) => y.loss_ha);
    speak(lang);
    try {
      fit(); new ResizeObserver(fit).observe($("#scene"));
      hero = await GeoHero.mount($("#hero"), { onFrame, onTurn: () => spin(), onLost: flat, room: () => free, veil, colors: () => loss.map((_, i) => { const c = D.meta.loss_colors[2014 + i]; return root.dataset.theme === "night" ? GeoCore.flip(c) : c; }) });
    } catch (e) { console.error(e); }
    if (hero) captions(); else flat();
    window.hero = hero;
    draw();
  }
  start().catch((e) => { console.error(e); $("#hero").classList.add("flat"); $(".still").remove(); $("#lead").textContent = say("The map data could not be loaded. Check the connection and reload the page.", "Harita verisi yüklenemedi. Bağlantını kontrol edip sayfayı yenile."); });
})();
