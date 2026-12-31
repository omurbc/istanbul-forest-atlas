/* The analysis screen: conversation, map with a chosen area, timeline, satellite pictures of a place.
   Data and map live in core.js, pictures in sight.js, questions in bot.js, speech in ear.js and voice.js. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), root = document.documentElement;
  const PROVINCE = GeoCore.HOME, SUMMERS = Array.from({ length: 14 }, (_, i) => 2013 + i);
  // `phone`: the conversation is a sheet over the map (also on an upright tablet); `wide`: room for a column of pictures beside the map; `tight`: short sentences
  const phone = matchMedia("(max-width: 600px), (max-width: 900px) and (min-height: 481px)"), wide = matchMedia("(min-width: 901px) and (min-height: 481px)"), tight = matchMedia("(max-width: 600px), (max-width: 900px) and (min-height: 481px), (max-height: 560px)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
  const query = new URLSearchParams(location.search);
  const tap = matchMedia("(hover: none)").matches; // fingers, no mouse
  const { num, ha, pc, pcs, CLASS, SHORT, names } = GeoBot;
  let D = null, geo = null, by = {}, lang = "en", timer = 0, before = null;
  // data colours are variables of the page, so that day and night change every chart at once
  const yearColor = (y) => `var(--y${y})`, classColor = (k) => `var(--k${k})`;

  /* Small element builder; text always goes in as text */
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "onclick") e.addEventListener("click", v); else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat().filter((x) => x != null && x !== false));
    return e;
  }

  /* ------------------------------------------------------------- language */
  const T = {
    en: {
      doc: "GeoChatBot, Istanbul Forest Atlas", skip: "Skip to the question box", home: "Home", bot: "GeoChatBot", other: "Türkçe", day: "Day", night: "Night", n_map: "Map", tomap: "Show the map",
      map: "Map of Istanbul. A click, or Enter for its centre, opens the satellite pictures and the 14 summers of a place.", close: "Close",
      line: (y, a) => `White line: loss mapped up to summer ${y}${a ? `, patches of ${a} and more` : ""}.`, ring: "White line: outline of the loss patch.", newest: (y) => `The mosaic of ${y} is the newest one.`, miss: "The picture could not be loaded.", picture: (y, n) => `Satellite picture, ${y}, ${n}`,
      thread: "Conversation", ask: "Question", hint: "Ask about a place or a year", send: "Ask", hearing: (l) => `Listening for ${l === "tr" ? "Turkish" : "English"}`, chat: "Voice chat", chatx: "End the voice chat", cut: "Stop reading and listen", opening: "Opening the microphone", listening: "Listening", thinking: "Thinking", speaking: "Speaking", say: "Read aloud", sayx: "Stop reading",
      deaf: { "not-allowed": "Microphone access is off. Allow it in the site settings of the browser, then try again.", "service-not-allowed": "Speech recognition is off in this browser. On iPhone and Mac, Dictation has to be on.", "audio-capture": "No microphone was found. Check that one is connected, then try again.", network: "The speech recognition of the browser cannot be reached. Check the connection, or type the question.", "language-not-supported": "This browser does not recognize this language. The question can be typed.", none: "This browser has no speech recognition. Use Chrome, Edge or Safari for the voice chat, or type the question.", quiet: "The voice chat was closed because nobody spoke.", silence: "Nothing was heard, so the voice chat was closed. Check the microphone, then try again." },
      layers: "Map layer", l_loss: "Loss year", l_hansen: "Hansen", l_landcover: "Land cover", l_imagery: "Satellite",
      zoom: "Map view", zout: "Zoom out", zin: "Zoom in", zall: "Whole province", summers: "Summer", compare: "Compare", comparex: "End comparison", stop: "End", play: "Play", pause: "Stop",
      split: (a, b) => `Divider between summer ${a} and summer ${b}`,
      intro: `${tap ? "Tap" : "Click"} a place on the map, select an area or ask a question.`,
      ex_h: "Example analyses", ex: ["Which district lost the most trees?", "How much was lost at the airport?", "What replaced the lost trees?", "Compare 2013 and 2026"], ex_area: "Select an area on the map",
      pick: "Select an area", pickx: "Cancel", how: "Drag a rectangle on the map.", how_k: " Press Enter to select the visible part, or Esc to cancel.", how_t: "Drag a rectangle on the map with one finger.", area: "Selected area", unframe: "Remove the frame", log: (n) => `One log stands for ${n} ha.`, k_own: "Permanent loss", k_han: "Hansen",
      failed: "The answer could not be computed. Check the connection and ask again.", nodata: "The map data could not be loaded. Check the connection and reload the page.",
      nomap: "This browser cannot draw the map because WebGL is off. Questions still work.",
      base: "Summer 2013 is the baseline. Losses are counted from 2014.",
      sum: (n, a, b, y) => [n, ` of tree cover permanently lost in the province ${a === b ? `in ${a}` : `from ${a} to ${b}`}${y ? `, ${y} of it in ${b}` : ""}`], share: (p) => `; that is ${p} of the tree cover of 2013.`,
      hsum: (n, a, b, y) => [n, ` of forest loss in Hansen Global Forest Change ${a === b ? `in ${a}` : `from ${a} to ${b}`}${y ? `, ${y} of it in ${b}` : ""}`], hall: "; clearings that grew back are included.",
      brief: (n, a, b) => [n, ` permanently lost ${a === b ? `in ${a}` : `from ${a} to ${b}`}`], hbrief: (n, a, b) => [n, ` of loss in Hansen ${a === b ? `in ${a}` : `from ${a} to ${b}`}`],
      image: (d) => `Main Landsat image of ${d}. Every clear view from 15 June to 31 August is combined.`, images: (a, b) => `Main Landsat images of ${a} (left) and ${b} (right).`,
      lcc: (a, b) => `Change from ${a} to ${b}, ha`, lc: (y) => `Summer ${y}`, gap: (p) => `no clear view: ${p}`,
      src: { loss: "Landsat 8/9, 30 m", hansen: "Hansen GFC v1.13, 30 m", landcover: "Landsat 8/9, labels: ESA WorldCover", imagery: "Landsat 8/9 (USGS), 30 m" },
      t13: "2013\nBaseline summer", t26: "2026\nNew losses count once the next summer confirms them",
    },
    tr: {
      doc: "GeoChatBot, İstanbul Orman Atlası", skip: "Soru kutusuna geç", home: "Ana sayfa", bot: "GeoChatBot", other: "English", day: "Gündüz", night: "Gece", n_map: "Harita", tomap: "Haritayı göster",
      map: "İstanbul haritası. Tıklanan yerin uydu görüntüleri ve 14 yazı açılır; Enter tuşu haritanın ortasını açar.", close: "Kapat",
      line: (y, a) => `Beyaz çizgi: ${y} yazına kadarki kayıp${a ? `, ${a} ve üstü alanlar` : ""}.`, ring: "Beyaz çizgi: kayıp alanının sınırı.", newest: (y) => `En yeni yıllık görüntü ${y} yılına ait.`, miss: "Görüntü yüklenemedi.", picture: (y, n) => `Uydu görüntüsü, ${y}, ${n}`,
      thread: "Konuşma", ask: "Soru", hint: "Bir yer ya da yıl sor", send: "Sor", hearing: (l) => `Dinleniyor (${l === "tr" ? "Türkçe" : "İngilizce"})`, chat: "Sesli sohbet", chatx: "Sesli sohbeti bitir", cut: "Okumayı durdur ve dinle", opening: "Mikrofon açılıyor", listening: "Dinliyor", thinking: "Düşünüyor", speaking: "Konuşuyor", say: "Sesli oku", sayx: "Okumayı durdur",
      deaf: { "not-allowed": "Mikrofon izni kapalı. Tarayıcının site ayarlarından izin verip yeniden dene.", "service-not-allowed": "Bu tarayıcıda konuşma tanıma kapalı. iPhone ve Mac'te Dikte'nin açık olması gerekir.", "audio-capture": "Mikrofon bulunamadı. Bağlı olduğunu kontrol edip yeniden dene.", network: "Tarayıcının konuşma tanıma hizmetine ulaşılamıyor. Bağlantını kontrol et ya da sorunu yaz.", "language-not-supported": "Bu tarayıcı bu dildeki konuşmayı tanımıyor. Sorunu yazabilirsin.", none: "Bu tarayıcıda konuşma tanıma yok. Sesli sohbet için Chrome, Edge ya da Safari kullan ya da sorunu yaz.", quiet: "Konuşan olmadığı için sesli sohbet kapandı.", silence: "Ses algılanmadığı için sesli sohbet kapandı. Mikrofonunu kontrol edip yeniden dene." },
      layers: "Harita katmanı", l_loss: "Kayıp yılı", l_hansen: "Hansen", l_landcover: "Arazi örtüsü", l_imagery: "Uydu",
      zoom: "Harita görünümü", zout: "Uzaklaş", zin: "Yakınlaş", zall: "Tüm il", summers: "Yıl seçimi", compare: "Karşılaştır", comparex: "Karşılaştırmayı bitir", stop: "Bitir", play: "Oynat", pause: "Durdur",
      split: (a, b) => `${a} ve ${b} yazları arasındaki ayırıcı`,
      intro: `Haritada bir yere ${tap ? "dokun" : "tıkla"}, bir alan seç ya da soru sor.`,
      ex_h: "Örnek analizler", ex: ["En çok orman kaybı hangi ilçede?", "Havalimanında ne kadar kayıp var?", "Kayıp alanları neye dönüştü?", "2013 ile 2026'yı karşılaştır"], ex_area: "Haritada bir alan seç",
      pick: "Alan seç", pickx: "Vazgeç", how: "Haritada bir dikdörtgen çiz.", how_k: " Görünen bölümü seçmek için Enter'a, vazgeçmek için Esc'ye bas.", how_t: "Haritada parmakla bir dikdörtgen çiz.", area: "Seçilen alan", unframe: "Çerçeveyi kaldır", log: (n) => `Her tomruk ${n} hektarı temsil eder.`, k_own: "Kalıcı kayıp", k_han: "Hansen",
      failed: "Yanıt alınamadı. Bağlantını kontrol edip soruyu yeniden sor.", nodata: "Harita verisi yüklenemedi. Bağlantını kontrol edip sayfayı yenile.",
      nomap: "Bu tarayıcıda WebGL kapalı olduğu için harita çizilemiyor. Sorular yine de çalışır.",
      base: "2013 başlangıç yılıdır; kayıplar 2014'ten itibaren hesaplanır.",
      sum: (n, a, b, y) => [`${a === b ? `${a} yılında` : `${a}-${b} döneminde`} il genelindeki kalıcı orman kaybı `, n, y ? ` (yalnızca ${b} yılında ${y})` : ""], share: (p) => `; bu, 2013'teki ormanlık alanın ${p}.`,
      hsum: (n, a, b, y) => [`Hansen verisine göre ${a === b ? `${a} yılında` : `${a}-${b} döneminde`} il genelindeki orman kaybı `, n, y ? ` (yalnızca ${b} yılında ${y})` : ""], hall: "; bu sayı, sonradan yeniden ağaçlanan alanları da içerir.",
      brief: (n, a, b) => [`${a === b ? `${a} yılında` : `${a}-${b} arasında`} `, n, " kalıcı kayıp"], hbrief: (n, a, b) => [`${a === b ? `${a} yılında` : `${a}-${b} arasında`} `, n, " kayıp (Hansen)"],
      image: (d) => `Ana Landsat görüntüsü ${d} tarihli; 15 Haziran-31 Ağustos arasındaki bütün bulutsuz görüntülerle birleştirildi.`, images: (a, b) => `Ana Landsat görüntüleri: solda ${a}, sağda ${b}.`,
      lcc: (a, b) => `${a}-${b} değişimi, ha`, lc: (y) => `${y} yazı`, gap: (p) => `bulutsuz görüntü yok: ${p}`,
      src: { loss: "Landsat 8/9, 30 m", hansen: "Hansen GFC v1.13, 30 m", landcover: "Landsat 8/9, etiketler: ESA WorldCover", imagery: "Landsat 8/9 (USGS), 30 m" },
      t13: "2013\nBaşlangıç yılı", t26: "2026\nYeni kayıplar sonraki yaz doğrulanınca sayılır",
    },
  };
  const t = (k) => T[lang][k];
  const tie = (s) => (typeof s === "string" ? s.replace(/(\d)-(?=\d)/g, "$1\u2060-\u2060") : s); // "2014-2025" stays on one line
  const cap = (s, l) => s.charAt(0).toLocaleUpperCase(l === "tr" ? "tr" : "en") + s.slice(1);

  function speak(l, keep) {
    lang = l === "tr" ? "tr" : "en";
    if (keep) try { localStorage.setItem("lang", lang); } catch { /* private window */ }
    root.lang = lang;
    document.title = t("doc");
    document.querySelectorAll("[data-t]").forEach((e) => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll("[data-ta]").forEach((e) => { e.setAttribute("aria-label", t(e.dataset.ta)); if (e.matches("button")) e.dataset.tip = t(e.dataset.ta); });
    $("#lang").textContent = t("other");
    $("#lang").lang = lang === "tr" ? "en" : "tr";
    $("#q").placeholder = t("hint");
    word(picking ? "pickx" : "pick");
    $("#field-hint").replaceChildren(t(matchMedia("(hover: none)").matches ? "how_t" : "how"), h("span", { class: "sr" }, t("how_k")));
    theme();
    ctx.ui = ctx.lang = lang;
    if (keep) chosen = true;
    if (talk && talk.ear) { mute(); heed(); }
    if (geo) geo.map.getCanvas().setAttribute("aria-label", t("map"));
    if (!D) return;
    intro(); ruler(); sync();
    if (area) tagArea();
    if (site && site.beside) look(spot(site.view), null);
  }
  function theme(next) {
    if (next) {
      root.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch { /* private window */ }
    }
    const night = root.dataset.theme === "night";
    $("#theme").textContent = t(night ? "day" : "night");
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue(phone.matches ? "--surface" : "--page").trim();
    if (!D) return;
    for (const [y, c] of Object.entries(D.meta.loss_colors)) root.style.setProperty(`--y${y}`, night ? GeoCore.flip(c) : c);
    D.meta.class_colors.forEach((c, k) => root.style.setProperty(`--k${k}`, night ? GeoCore.dim(c) : c));
    if (geo) geo.setNight(night);
  }

  /* ------------------------------------------------------------- timeline */
  const state = () => (geo ? geo.state : { year: 2026, layer: "loss", compare: { on: false } });
  const inside = (y) => y > 2013 && y < 2026, lossOf = (y) => (inside(y) ? by[y].loss_ha : 0), hansenOf = (y) => (inside(y) ? by[y].hansen_ha : 0);
  const total = (f, a, b) => SUMMERS.filter((y) => y > a && y <= b).reduce((s, y) => s + f(y), 0);
  const day = (y) => { const d = D.annual.base_dates[y]; return new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6))).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };

  /* 14 summers. The piles show the data set that the map shows, the lines under them its colours */
  const LOG = 100;
  function ruler() {
    $("#ruler").replaceChildren(...SUMMERS.map((y) => {
      const text = inside(y) ? `${y}\n${t("k_own")}: ${ha(lossOf(y), lang)}\n${t("k_han")}: ${ha(hansenOf(y), lang)}` : t(y === 2013 ? "t13" : "t26");
      return h("button", { type: "button", class: "col", "data-y": y, "data-tip": text, "aria-label": text.replace(/\n/g, ", ") },
        h("span", { class: "plot", style: inside(y) ? `--c:${yearColor(y)}` : null }, inside(y) && [h("canvas"), h("b", { class: "num" })]),
        h("span", { class: "yr num" }, h("s", {}, String(y).slice(0, 2)), String(y).slice(2)));
    }));
  }
  let stacked = "", sized = null;
  async function bars() {
    await GeoLogs.ready;
    if (!sized) { sized = new ResizeObserver(bars); sized.observe($("#ruler")); }
    const f = state().layer === "hansen" ? hansenOf : lossOf, plots = [...document.querySelectorAll(".plot")].filter((e) => e.children.length), most = Math.round(Math.max(...SUMMERS.map(lossOf), ...SUMMERS.map(hansenOf)) / LOG);
    const [wide, d] = [3, 4, 5].map((m) => { const s = GeoLogs.size(most, 100, m); return [m, 100 * Math.min(plots[0].clientHeight / s.h, plots[0].clientWidth / s.w)]; }).sort((a, b) => b[1] - a[1])[0], key = [f === lossOf, lang, wide, d].join();
    $("#key").textContent = t("log")(LOG);
    if (key === stacked && plots.every((e) => e.dataset.done)) return;
    stacked = key;
    for (const e of plots) {
      const y = +e.parentNode.dataset.y, [c, n] = e.children, k = Math.round(f(y) / LOG);
      GeoLogs.pile(c, k, d, { wide, seed: y - 2011 }); e.dataset.done = "";
      n.style.bottom = `${GeoLogs.size(k, d, wide).h + 2}px`; n.textContent = num(f(y), lang);
    }
  }

  /* Printed under the map: where its data come from */
  function source() {
    const { layer, year, compare: c } = state(), gap = by[c.on ? c.b : year].gap_pct;
    $("#source").textContent = [t("src")[layer], (layer === "landcover" || layer === "imagery") && gap >= 0.5 && t("gap")(pc(gap, lang))].filter(Boolean).join("; ");
  }

  /* One sentence on what the map shows; for land cover the classes with their areas */
  function stat() {
    const { year: y, layer, compare: c } = state(), box = $("#stat"), b = (x) => h("b", { class: "num" }, x);
    if (layer === "landcover") {
      const from = c.on ? Object.values(by[c.a].classes) : null, to = Object.values(by[c.on ? c.b : y].classes);
      const v = (k) => (from ? (to[k] >= from[k] ? "+" : "-") + num(Math.abs(to[k] - from[k]), lang) : num(to[k], lang));
      return box.replaceChildren(h("ul", { class: "classes" }, h("li", { class: `classes-h${c.on ? " diff" : ""}` }, c.on ? t("lcc")(c.a, c.b) : t("lc")(y)), to.map((_, k) => h("li", {}, h("i", { style: `--c:${classColor(k)}` }), `${SHORT[lang][k]} `, h("b", { class: "num" }, v(k), !k && !from && " ha")))));
    }
    if (layer === "imagery") return box.replaceChildren(tight.matches ? (c.on ? `${day(c.a)} / ${day(c.b)}` : `Landsat, ${day(y)}`) : c.on ? t("images")(day(c.a), day(c.b)) : t("image")(day(y)));
    const own = layer === "loss", f = own ? lossOf : hansenOf, a = c.on ? c.a + 1 : 2014, z = Math.min(c.on ? c.b : y, 2025);
    if (z < 2014 || z < a) return box.replaceChildren(t("base"));
    const all = a === 2014 && z === 2025, n = all ? (own ? D.annual.loss_total_ha : D.annual.hansen.total_2014_2025_ha) : total(f, a - 1, z);
    if (tight.matches) return box.replaceChildren(...t(own ? "brief" : "hbrief")(b(ha(n, lang)), a, z).map(tie));
    const part = (100 * n) / by[2013].classes["Tree cover"], rest = all && own ? t("share")(lang === "tr" ? pcs(part) : pc(part, lang)) : all ? t("hall") : ".";
    box.replaceChildren(...t(own ? "sum" : "hsum")(b(ha(n, lang)), a, z, !all && !c.on && z > a && ha(f(z), lang)).map(tie), rest);
  }

  /* Everything that follows the map's state */
  function sync() {
    const s = state(), c = s.compare, b = c.on ? c.b : s.year;
    source(); stat(); bars();
    document.querySelectorAll("[data-layer]").forEach((e) => e.setAttribute("aria-pressed", e.dataset.layer === s.layer));
    $("#cmp").toggleAttribute("data-on", c.on);
    $("#cmp").textContent = t(!c.on ? "compare" : tight.matches ? "stop" : "comparex");
    $("#play").textContent = t(timer ? "pause" : "play");
    document.querySelectorAll(".col").forEach((e) => {
      const y = +e.dataset.y, on = y === b || (c.on && y === c.a);
      e.setAttribute("aria-pressed", on);
      e.tabIndex = y === b ? 0 : -1;
      e.classList.toggle("later", y > b || (c.on && y <= c.a));
      e.classList.toggle("between", c.on && y > c.a && y < c.b);
    });
    if (site) shoot();
  }

  /* end: which side of a comparison a drag moves; without it the nearer side follows. The two never meet. */
  function pickYear(y, end) {
    play(false);
    const c = geo.state.compare;
    if (!c.on) { if (y !== geo.state.year) geo.setYear(y); return; }
    end = end || (y < c.a || (y < c.b && y - c.a <= c.b - y) ? "a" : "b");
    const [a, b] = end === "a" ? [Math.min(y, c.b - 1), c.b] : [c.a, Math.max(y, c.a + 1)];
    if (a !== c.a || b !== c.b) geo.setCompare(true, a, b);
    return end;
  }
  function compare(on) {
    play(false);
    const s = geo.state;
    if (on) {
      before = s.layer;
      if (s.layer === "loss" || s.layer === "hansen") geo.setLayer("imagery");
      geo.setCompare(true, s.year === 2013 ? 2013 : Math.min(s.compare.a, s.year - 1), s.year === 2013 ? 2026 : s.year);
    } else {
      geo.setCompare(false);
      if (before && s.layer === "imagery") geo.setLayer(before);
      before = null;
    }
  }
  function play(on) {
    clearInterval(timer);
    timer = 0;
    if (on && geo.state.compare.on) compare(false);
    if (on) {
      let y = geo.state.year >= 2026 ? 2013 : geo.state.year;
      timer = setInterval(() => {
        geo.setYear(++y);
        if (y >= 2026) play(false); else geo.preload(y + 1);
      }, 950);
      geo.setYear(y);
      geo.preload(y + 1);
    }
    $("#play").textContent = t(on ? "pause" : "play");
  }
  function wireTimeline() {
    const box = $("#ruler"), yearAt = (x) => { const r = box.getBoundingClientRect(); return 2013 + Math.max(0, Math.min(13, Math.floor(((x - r.left) / r.width) * 14))); };
    let hold = null;
    box.addEventListener("pointerdown", (e) => {
      if (e.button || hold) return;
      hold = { x: e.clientX, y: yearAt(e.clientX), end: null, touch: e.pointerType === "touch" };
      if (hold.touch) return; // a finger may be about to scroll the page
      box.setPointerCapture(e.pointerId);
      hold.end = pickYear(hold.y);
    });
    box.addEventListener("pointermove", (e) => {
      if (!hold || (hold.touch && Math.abs(e.clientX - hold.x) < 8)) return;
      const y = yearAt(e.clientX);
      if (hold.touch || y !== hold.y) { hold.touch = false; hold.y = y; hold.end = pickYear(y, hold.end); }
    });
    box.addEventListener("pointerup", (e) => { if (hold && hold.touch) pickYear(yearAt(e.clientX)); hold = null; });
    box.addEventListener("pointercancel", () => { hold = null; });
    box.addEventListener("click", (e) => { const b = e.target.closest(".col"); if (b && !e.detail) pickYear(+b.dataset.y); }); // Enter and space
    box.addEventListener("keydown", (e) => {
      const y = +(e.target.dataset.y || 0), to = { ArrowLeft: y - 1, ArrowRight: y + 1, Home: 2013, End: 2026 }[e.key], n = to && document.querySelector(`.col[data-y="${to}"]`);
      if (!y || !n) return;
      e.preventDefault();
      if (!geo.state.compare.on) pickYear(to);
      n.focus();
    });
    $("#cmp").addEventListener("click", () => compare(!geo.state.compare.on));
    $("#play").addEventListener("click", () => play(!timer));
  }

  /* Satellite pictures of one place: the first summer and the one on the map, or the two that are compared */
  let site = null;
  const dms = (v) => { const s = Math.round(v * 3600); return `${Math.floor(s / 3600)}°${String(Math.floor(s / 60) % 60).padStart(2, "0")}′${String(s % 60).padStart(2, "0")}″`; };
  const shot = () => h("figure", {}, h("figcaption", {}, h("b", { class: "num" }), h("span")), h("div", { class: "pic" }, h("canvas", { role: "img" })));

  /* Outline of a patch as line pieces; holes and islands narrower than `min` metres are left out */
  const rings = (g, min) => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat()).map((r) => r.map((q) => GeoCore.toMerc(...q)))
    .filter((r) => [0, 1].some((k) => Math.max(...r.map((q) => q[k])) - Math.min(...r.map((q) => q[k])) > min))
    .flatMap((r) => r.slice(1).map((q, i) => [...r[i], ...q]));

  /* p = { title, lon, lat, half (metres on the ground), point or patch (its outline) }. The pictures open in a column
     beside the map where the page has one, otherwise in the answer (slot) that talks about the place. */
  function look(p, slot) {
    const shots = [shot(), shot()], foot = h("p", { class: "shots-foot" }), beside = $("#sight") && wide.matches;
    if (!beside && !slot) return;
    site = { ...p, shots, foot, beside, drawn: "" };
    if (beside) $("#sight").replaceChildren(h("header", {}, h("div", {}, h("h3", {}, p.title), h("p", { class: "num" }, p.box ? measured(p.box) : `${dms(p.lat)} ${dms(p.lon)}`)), h("button", { type: "button", class: "tool", onclick: () => { away(); geo.map.getCanvas().focus({ preventScroll: true }); } }, t("close"))), ...shots, foot);
    else { const pair = h("div", { class: "pairs" }, shots, foot), card = slot.querySelector(".card"); if (card) card.before(pair); else slot.append(pair); }
    root.toggleAttribute("data-sight", beside);
    shoot();
  }
  function away() { site = null; root.removeAttribute("data-sight"); }
  /* Middle and half width, in metres of the projection, of a picture that holds the whole box */
  function around([w, s, e, n], pic) {
    const [x0, y0] = GeoCore.toMerc(w, s), [x1, y1] = GeoCore.toMerc(e, n);
    return [(x0 + x1) / 2, (y0 + y1) / 2, 0.53 * Math.max(x1 - x0, (y1 - y0) * (pic.clientWidth / pic.clientHeight || 1))];
  }
  async function shoot() {
    const p = site, { year, compare: c } = state(), ys = c.on ? [c.a, c.b] : [2013, year === 2013 ? 2026 : year], upto = ys[1], key = ys.join();
    if (p.drawn === key) return;
    p.drawn = key;
    const [x, y, half] = p.box ? around(p.box, p.shots[0].querySelector(".pic")) : [...GeoCore.toMerc(p.lon, p.lat), p.half / Math.cos((p.lat * Math.PI) / 180)], src = ys.map(GeoSight.sensorOf);
    const least = half > 2700 ? Math.round((half / 1000) ** 2) : 1, lines = p.patch || half < 7000; // wide views leave out the smallest patches, very wide ones all of them
    const foot = () => {
      const eox = src.filter((s) => s.m === 10).map((s) => s.year);
      p.foot.replaceChildren(h("span", {}, p.patch ? t("ring") : lines && t("line")(upto, least > 1 && ha(least * 0.09, lang)), src[1].year < upto && ` ${t("newest")(src[1].year)}`), ...credit(eox));
    };
    foot();
    const edges = p.patch ? rings(p.patch, half / 20) : lines && await GeoCore.lossEdges(x - half, y - 2 * half, x + half, y + 2 * half, upto, least);
    p.shots.forEach(async (f, i) => {
      const put = (s) => { const n = `${s.name}, ${s.m} m`; f.querySelector("b").textContent = s.year; f.querySelector("figcaption span").textContent = n; f.querySelector("canvas").setAttribute("aria-label", t("picture")(s.year, n)); };
      put(src[i]);
      f.setAttribute("aria-busy", "true");
      f.querySelector(".miss")?.remove();
      try {
        const got = await GeoSight.paint(f.querySelector("canvas"), { x, y, half, edges, point: p.point }, ys[i]);
        if (!got || p.drawn !== key) return; // a newer picture is on its way
        src[i] = got;
        put(got);
        foot();
      } catch (e) {
        if (p.drawn !== key) return;
        console.warn(e);
        f.querySelector(".pic").append(h("p", { class: "miss" }, t("miss")));
      }
      f.removeAttribute("aria-busy");
    });
  }
  const credit = (years) => (years.length ? [h("a", { href: "https://cloudless.eox.at", target: "_blank", rel: "noopener" }, "EOxCloudless"), ` by EOX IT Services GmbH (Contains modified Copernicus Sentinel data ${years.join(", ")})`] : []);
  /* The place an answer is about, if it is one spot */
  function spot(v) {
    const c = v.probe, round = c && c.lon != null && c.km;
    if (v.select && v.select.kind === "area") { const b = v.select.id; return { view: v, title: t("area"), lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2, box: b }; }
    if (!round && v.select && v.select.kind === "hotspot") {
      const { properties: p, bbox: b, geometry } = D.hotspots.features.find((f) => f.properties.rank === v.select.id), k = 111320;
      return { view: v, title: names(p.name, lang), patch: geometry, lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2, half: Math.max(1500, 0.58 * (b[2] - b[0]) * k * Math.cos((p.lat * Math.PI) / 180), 0.5 * (b[3] - b[1]) * k) };
    }
    if (!c || c.lon == null || !GeoCore.districtOf(c.lon, c.lat)) return null;
    return { view: v, title: names(c.name || GeoCore.districtOf(c.lon, c.lat), lang), lon: c.lon, lat: c.lat, half: c.km ? 1100 * c.km : 1500, point: true };
  }

  /* --------------------------------------------------------- conversation */
  const ctx = { ui: "en", point: null, turns: [], last: null };
  const thread = $("#thread");
  let first = null, busy = false, clicks = 0;

  const chips = (list) => (list.length ? h("div", { class: "chips" }, list.map((c) => h("button", { type: "button", class: "chip", onclick: () => send(c) }, c))) : null);
  function add(node, anchor) {
    const held = document.activeElement && document.activeElement.matches(".chip, .examples button"); // the pressed suggestion goes: focus stays in the conversation
    thread.querySelectorAll(".chips, .examples").forEach((c) => c.remove()); if (first && first !== node) first.remove();
    thread.append(node);
    if (held) thread.focus({ preventScroll: true });
    settle(anchor || node);
  }
  const settle = (node) => thread.scrollTo({ top: node.offsetTop - thread.offsetTop - 4, behavior: calm.matches ? "auto" : "smooth" });

  /* What can be asked, as long as nothing has been asked */
  const arrow = () => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", "M5 12h14M13 6l6 6-6 6"); s.append(p); return s; };
  function examples() {
    const list = [...(geo ? [[t("ex_area"), () => pick(true)]] : []), ...t("ex").map((q) => [q, () => send(q)])];
    return h("div", { class: "examples" }, h("h2", {}, t("ex_h")), h("ul", {}, list.map(([q, go]) => h("li", {}, h("button", { type: "button", onclick: go }, q, arrow())))));
  }
  function intro() {
    const only = !first || !first.nextElementSibling;
    const node = h("div", { class: "msg" }, h("p", {}, t("intro")), only && examples());
    if (first) first.replaceWith(node); else thread.prepend(node);
    first = node;
  }

  /* one question or one click on a place: my line, then the answer in its slot */
  async function turn(line, run, me) {
    if (busy) return;
    busy = true;
    clicks++;
    hush();
    if (talk) { mute(); mood("thinking"); }
    if (geo) { play(false); pick(false); }
    sheet(true);
    const slot = h("div", { class: "msg", "aria-busy": "true" }, h("div", { class: "wait" }, h("i"), h("i"), h("i")));
    if (me) { me.firstChild.textContent = line; me.removeAttribute("aria-busy"); } else me = h("div", { class: "msg me" }, h("p", {}, line));
    add(me);
    thread.append(slot);
    try {
      const r = await run();
      fill(slot, r);
      if (talk) reply(slot);
      show(r.view);
      const at = r.view && spot(r.view);
      if (at) look(at, slot);
      else if (r.view && (r.view.fit || r.view.select)) away(); // the map has gone somewhere else
      settle(me);
    } catch (e) {
      console.error(e);
      slot.replaceChildren(h("p", { class: "err" }, t("failed")), chips([line]));
    }
    slot.removeAttribute("aria-busy");
    busy = false;
    if (talk) heed();
  }
  const send = (text) => turn(text, () => GeoBot.ask(text, ctx));
  const openPlace = (p) => turn(names(p.name, lang), () => GeoBot.place(p, ctx, lang));
  function fill(slot, r) {
    const lines = r.text.split(/\n+/).map((x) => h("p", {}, tie(x))), b = h("button", { type: "button", class: "say", "aria-label": T[r.lang].say, "data-tip": T[r.lang].say, onclick: () => { if (reading === slot) return hush(); if (!talk) return readOut(slot); hush(); mute(); reply(slot); } });
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9.8v4.4h3l4 3.4V6.4l-4 3.4zM15 9.4a3.7 3.7 0 0 1 0 5.2M17.6 6.8a7.3 7.3 0 0 1 0 10.4"/></svg><svg class="stop" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>';
    lines[lines.length - 1].append(" ", b);
    if (reading === slot) hush();
    slot.lang = r.lang;
    slot.aloud = r.aloud;
    slot.replaceChildren(...[...lines, r.card && card(r.card, r.lang), chips(r.chips || [])].filter(Boolean));
  }

  /* --------------------------------------------------------------- voice
     The microphone opens a conversation that needs no server: ear.js turns speech into text, a turn answers it, the
     voice reads the answer (voice.js), then the microphone is open again. Any answer can also be read on its own. */
  let talk = null, reading = null, voice = null, chosen = false;
  const turkish = () => lang === "tr" || ctx.lang === "tr" || /\btr\b/i.test(navigator.languages.join(" ")) || Intl.DateTimeFormat().resolvedOptions().timeZone === "Europe/Istanbul";
  // a recogniser knows one language at a time: that of the last question, else the one that was chosen, else a guess
  const tongue = () => (ctx.turns.length ? ctx.lang : chosen || !turkish() ? lang : "tr");
  function note(why) { // what is wrong with the microphone stands in the conversation, the newest instead of the one before
    for (const n of thread.querySelectorAll(".note")) n.remove();
    if (why === "stop") return;
    const n = h("div", { class: "msg note" }, h("p", why === "quiet" ? {} : { class: "err" }, t("deaf")[why]));
    thread.append(n); // the suggestions stay
    sheet(true);
    settle(n);
  }
  const label = (k) => { const m = $("#mic"); m.dataset.ta = k; m.dataset.tip = t(k); m.setAttribute("aria-label", t(k)); };
  const mood = (k) => { $("#ask").dataset.state = k; $("#state").dataset.t = k; $("#state").textContent = k === "listening" && talk.lang !== lang ? t("hearing")(talk.lang) : t(k); };
  function live(on) { // the question box is a meter of what is heard or said
    $("#ask").classList.toggle("live", on);
    $("#ask").classList.remove("full");
    $("#q").value = "";
  }

  /* The button of the microphone: opens the conversation, cuts the voice off, ends the conversation */
  function listen() {
    if (talk) return reading ? hush() : part("stop");
    if (busy || !D) return;
    note(GeoEar.able ? "stop" : "none");
    if (!GeoEar.able) return;
    hush();
    GeoVoice.wake(); // a page may only make sounds after a tap
    talk = { ear: null, me: null, due: null, lang: "", words: false, last: false };
    sheet(true);
    live(true);
    label("chatx");
    mood("opening");
    hear();
    $("#heard").textContent = t("listening");
    let v = 0;
    const bars = [...$("#level").children], weight = [0.55, 0.85, 1, 0.8, 0.5];
    (function draw(time) {
      if (!talk || calm.matches) return; // the word beside the bars tells the state as well
      const at = talk.ear ? talk.ear.level : voice ? voice.level : 0;
      v += (Math.min(1, Math.sqrt(at) * 2.6) - v) * 0.35;
      bars.forEach((b, k) => { b.style.transform = `scaleY(${(0.16 + 0.84 * v * weight[k] * (0.8 + 0.2 * Math.sin(time / 90 + 1.9 * k))).toFixed(3)})`; });
      requestAnimationFrame(draw);
    })(0);
  }

  /* One question: the words stand in the conversation while they are heard, then they become a turn */
  function hear() {
    const l = talk.lang = tongue();
    let open = false;
    const ear = talk.ear = GeoEar.hear(l, ctx, {
      open: () => { open = true; mood("listening"); label("chatx"); },
      heard: (x) => {
        if (!x) { if (talk.me) talk.me.remove(); talk.me = null; return; }
        if (!talk.me) { thread.append(talk.me = h("div", { class: "msg me", "aria-busy": "true" }, h("p"))); settle(talk.me); } // the suggestions stay until it is a question
        const me = talk.me, tall = me.offsetHeight;
        talk.words = true;
        me.firstChild.textContent = cap(x, l);
        if (me.offsetHeight !== tall) settle(me);
      },
      said: (x) => {
        const me = talk.me;
        talk.ear = talk.me = null;
        ctx.lang = l; // "Beykoz" alone tells no language
        if (talk.told && GeoEar.again(x)) { me.remove(); return reply(talk.told); }
        talk.last = GeoEar.bye(x);
        if (talk.last && !/te[sş]ekk[uü]r|sa[gğ] ?ol|thank/i.test(x)) { me.remove(); part("stop"); } else turn(cap(x, l), () => GeoBot.ask(x, ctx), me); // thanks are answered first
      },
      fail: (why) => { talk.ear = null; part(why === "quiet" && !talk.words ? "silence" : why); },
    });
    setTimeout(() => { if (talk && talk.ear === ear && !open) mood("opening"); }, 400);
  }
  function mute() { // the microphone closes, words without an answer go
    if (talk.ear) talk.ear.stop();
    if (talk.me) talk.me.remove();
    talk.ear = talk.me = null;
  }
  /* Listens again as soon as nothing else goes on */
  function heed() {
    setTimeout(() => {
      if (!talk || talk.ear || talk.due || busy || reading || $("#q").value) return;
      if (talk.last) part("stop"); else hear();
    }, 150); // the last sound has to leave the room
  }
  /* Reads an answer of the conversation aloud, once the recogniser has let go of the microphone: it would hear the voice */
  async function reply(slot) {
    const now = talk;
    now.due = now.told = slot;
    await GeoEar.off();
    if (talk !== now || now.due !== slot) return;
    now.due = null;
    readOut(slot);
    if (reading) { mood("speaking"); label("cut"); } else heed();
  }
  /* The end of the conversation. Words that had no answer yet stay in the question box. */
  function part(why) {
    const words = talk.ear ? cap(talk.ear.text, talk.lang) : $("#q").value;
    mute();
    talk = null;
    hush();
    live(false);
    label("chat");
    $("#heard").textContent = "";
    note(why);
    if (words) { $("#q").value = words; $("#ask").classList.add("full"); }
  }

  function pressed(slot, on) {
    const b = slot.querySelector(".say"), k = on ? "sayx" : "say";
    b.toggleAttribute("data-on", on);
    b.setAttribute("aria-label", T[slot.lang][k]);
    b.dataset.tip = T[slot.lang][k];
  }
  function hush() {
    if (!reading) return;
    const slot = reading;
    reading = null;
    if (voice) voice.stop();
    voice = null;
    pressed(slot, false);
    if (talk) heed();
  }
  function readOut(slot) {
    const over = () => { if (reading === slot) hush(); };
    hush();
    if (!GeoVoice.can(slot.lang)) return;
    reading = slot;
    pressed(slot, true);
    voice = GeoVoice.read(slot.aloud, slot.lang);
    voice.done.then(over, (e) => { console.warn(e); over(); });
  }
  function voices() { for (const l of ["en", "tr"]) root.classList.toggle(`voice-${l}`, GeoVoice.can(l)); }

  async function readPoint(lon, lat) {
    const run = ++clicks;
    hush();
    ctx.point = { lon, lat };
    setArea(null);
    sheet(true);
    const r = await GeoBot.readPoint(lon, lat, lang), last = thread.lastElementChild;
    if (run !== clicks) return; // a newer click or question
    const node = h("div", { class: "msg", "data-point": true }), p = spot({ probe: { lon, lat } });
    fill(node, r);
    if (last && last.dataset.point) last.replaceWith(node); else add(node);
    if (p) look(p, node); else away();
    settle(node);
    await geo.ready();
    geo.probe(lon, lat);
    geo.select(null);
    geo.reveal(lon, lat);
  }

  /* Bring the map to what an answer talks about */
  async function show(v) {
    if (!v || !geo) return;
    await geo.ready();
    before = null;
    if (v.compare) { geo.setLayer(v.layer || "imagery"); geo.setCompare(true, ...v.compare); }
    else if (v.layer || v.year) {
      if (geo.state.compare.on) geo.setCompare(false);
      if (v.layer) geo.setLayer(v.layer);
      if (v.year) geo.setYear(v.year);
    }
    if (v.fit || v.probe) {
      const p = v.probe || {};
      geo.probe(p.lon, p.lat, p.km);
      geo.select(v.select ? v.select.kind : null, v.select && v.select.id);
    }
    if (v.fit || v.probe || v.select) setArea(v.select && v.select.kind === "area" ? v.select.id : null);
    if (v.fit) geo.fit(v.fit);
  }

  /* ------------------------------------------------- analysis of an area
     A rectangle drawn on the map, or the part of the map that is visible, is counted by the GeoChatBot. */
  let area = null, picking = false;
  function measured([w, s, e, n]) {
    const x = (e - w) * 111.32 * Math.cos(((s + n) * Math.PI) / 360), y = (n - s) * 111.05, f = (v) => num(v, lang, v < 10 ? 1 : 0);
    return `${f(x)} × ${f(y)} km`;
  }
  const word = (k) => { $("#area span").textContent = t(k); $("#area").setAttribute("aria-label", t(k)); };
  function pick(on) {
    if (on === picking || (on && busy)) return;
    picking = on;
    $("#area").toggleAttribute("data-on", on);
    word(on ? "pickx" : "pick");
    $("#field").hidden = !on;
    if (!on) return;
    play(false);
    sheet(false);
    $("#field").focus({ preventScroll: true });
  }
  function setArea(b) {
    area = b;
    geo.frame(b);
    measure();
    tagArea();
  }
  /* Size of the frame and the button that removes it, on its upper right corner */
  function tagArea() {
    const box = $("#size"), { clientWidth: W, clientHeight: H } = $("#view");
    if (!area) { box.hidden = true; return; }
    const a = geo.map.project([area[0], area[3]]), b = geo.map.project([area[2], area[1]]);
    box.hidden = b.x < 24 || a.x > W || b.y < 24 || a.y > H;
    box.querySelector("span").textContent = measured(area);
    box.style.transform = `translate(${Math.round(Math.max(0, Math.min(W, b.x + 1) - box.offsetWidth))}px, ${Math.round(Math.max(0, a.y - box.offsetHeight - 1))}px)`;
  }
  function analyse(b) {
    pick(false);
    $("#area").focus({ preventScroll: true });
    if (busy) return;
    setArea(b);
    return turn(`${t("area")}: ${measured(b)}`, () => GeoBot.area(b, ctx, lang));
  }
  function wireArea() {
    const field = $("#field"), band = $("#band"), { map } = geo;
    let from = null, to = null;
    const at = (e) => { const r = field.getBoundingClientRect(); return [Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top))]; };
    const span = (i) => [Math.min(from[i], to[i]), Math.max(from[i], to[i])];
    const box = () => { const [x0, x1] = span(0), [y0, y1] = span(1), a = map.unproject([x0, y1]), b = map.unproject([x1, y0]); return [a.lng, a.lat, b.lng, b.lat]; };
    const draw = () => { const [x0, x1] = span(0), [y0, y1] = span(1); band.style.cssText = `transform:translate(${x0}px,${y0}px);width:${x1 - x0}px;height:${y1 - y0}px`; band.dataset.size = x1 - x0 > 70 && y1 - y0 > 24 ? measured(box()) : ""; };
    field.addEventListener("pointerdown", (e) => { if (e.button || from) return; from = to = at(e); field.setPointerCapture(e.pointerId); field.classList.add("on"); draw(); band.hidden = false; });
    field.addEventListener("pointermove", (e) => { if (from) { to = at(e); draw(); } });
    const drop = (e) => {
      if (!from) return;
      const b = box(), done = e.type === "pointerup" && Math.abs(to[0] - from[0]) > 11 && Math.abs(to[1] - from[1]) > 11;
      from = null;
      band.hidden = true;
      field.classList.remove("on");
      if (done) analyse(b);
    };
    field.addEventListener("pointerup", drop);
    field.addEventListener("pointercancel", drop);
    field.addEventListener("wheel", (e) => { if (!from) map.getCanvas().dispatchEvent(new WheelEvent("wheel", e)); }, { passive: true });
    field.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; e.preventDefault(); const b = map.getBounds(); analyse([Math.max(b.getWest(), PROVINCE[0]), Math.max(b.getSouth(), PROVINCE[1]), Math.min(b.getEast(), PROVINCE[2]), Math.min(b.getNorth(), PROVINCE[3])]); });
    $("#area").addEventListener("click", () => pick(!picking));
    $("#size button").addEventListener("click", () => { setArea(null); ctx.area = null; if (site && site.box) away(); map.getCanvas().focus({ preventScroll: true }); });
    map.on("move", tagArea);
  }

  /* --------------------------------------------------------------- layout */
  const sheetBox = $("#sheet"), isOpen = () => document.body.classList.contains("open");
  function sheet(on) {
    if (!phone.matches || on === isOpen()) return;
    document.body.classList.toggle("open", on);
    if (!on) $("#q").blur();
    measure(true);
  }
  /* The part of the map that nothing covers; the camera and the divider of a comparison stay inside it */
  function measure(refit) {
    const box = $("#map").getBoundingClientRect(), small = phone.matches, cover = small && isOpen() ? Math.max(0, box.bottom - innerHeight + sheetBox.offsetHeight) : 0;
    root.style.setProperty("--knob", `${Math.round((box.height - cover) / 2)}px`);
    if (geo) geo.setFree({ top: area ? 50 : 30, right: small ? 14 : 54, bottom: cover ? cover + 14 : small ? 60 : 14, left: small ? 14 : 30 }, refit);
  }

  /* ---------------------------------------------------------------- cards */
  const say = (l, en, tr) => (l === "tr" ? tr : en);
  const swatch = (k) => `--c:${classColor(k)}`;
  const classIndex = (name) => D.meta.classes.indexOf(name);

  function yearBars(o, from, to, l, max) {
    const ys = SUMMERS.slice(1, -1), top = max || Math.max(...ys.map((y) => o[y] || 0), 1), inside = ys.filter((y) => y >= from && y <= to), peak = inside.reduce((a, y) => ((o[y] || 0) > (o[a] || 0) ? y : a), inside[0]);
    return h("div", { class: "mini", role: "img", "aria-label": inside.map((y) => `${y}: ${ha(o[y] || 0, l)}`).join(", ") }, ys.map((y) => {
      const v = o[y] || 0;
      return h("i", { class: y < from || y > to ? "off" : null, style: `--c:${yearColor(y)};height:${(100 * v) / top}%`, "data-tip": `${y}\n${ha(v, l)}` }, y === peak && v >= 0.5 && h("b", {}, num(v, l)));
    }));
  }
  const ends = () => h("div", { class: "ends", "aria-hidden": "true" }, h("span", {}, "2014"), h("span", {}, "2025"));

  const CARDS = {
    years: (c, l) => Object.values(c.byYear).some((v) => v >= 0.5) && [h("h3", {}, say(l, "Permanent loss by year, hectares", "Yıllara göre kalıcı kayıp, hektar")), yearBars(c.byYear, c.from, c.to, l), ends()],
    area: (c, l) => { const years = CARDS.years(c, l), to = CARDS.to({ to: c.stands || {} }, l); return (years || to) && [...(years || []), to && h("div", { class: "next" }, to)]; },
    rank: (c, l) => {
      const top = Math.max(...c.rows.map((r) => r.value)), f = (v) => (c.unit === "%" ? pc(v, l) : ha(v, l));
      return h("ol", { class: "rows" }, c.rows.map((r) => h("li", {}, h("button", { type: "button", onclick: () => openPlace(r.district ? D.places.find((p) => p.kind === "district" && p.name === r.district) : { ...D.hotspots.features[r.hotspot - 1].properties, kind: "hotspot" }) },
        h("span", { class: "t" }, h("b", {}, names(r.name, l)), h("small", { class: "num" }, r.noteUnit === "%" ? say(l, `${pc(r.note, l, c.land ? 0 : 1)} of its ${c.land ? "land" : "trees"}`, `${c.land ? "yüzölçümünün" : "ormanının"} ${pcs(r.note, c.land ? 0 : 1)}`) : r.noteUnit === "ha" ? ha(r.note, l) : r.note.split(", ").sort().join(", "))),
        h("span", { class: "v num" }, f(r.value)), h("span", { class: "track" }, h("i", { style: `width:${(100 * r.value) / top}%` }))))));
    },
    pair: (c, l) => {
      const max = Math.max(1, ...c.rows.flatMap((r) => Object.values(r.byYear)));
      return [...c.rows.map((r) => h("div", { class: "pair" }, h("h3", {}, h("span", {}, names(r.name, l)), h("span", {}, ha(r.value, l))), yearBars(r.byYear, c.from, c.to, l, max))), ends()];
    },
    to: (c, l) => {
      const rows = Object.entries(c.to).filter(([, v]) => v >= 0.5).sort((a, b) => b[1] - a[1]), sum = rows.reduce((s, r) => s + r[1], 0);
      return sum && [h("h3", {}, say(l, "Lost area in summer 2026", "Kayıp alanlarının 2026'daki durumu")), h("div", { class: "stack", "aria-hidden": "true" }, rows.map(([k, v]) => h("i", { style: `${swatch(classIndex(k))};flex:${v} 1 0` }))),
        h("div", { class: "leg num" }, rows.flatMap(([k, v]) => [h("i", { style: swatch(classIndex(k)) }), h("span", {}, classIndex(k) ? SHORT[l][classIndex(k)] : say(l, "Thinned forest", "Seyrelen orman")), h("span", { class: "v" }, ha(v, l)), h("span", { class: "p" }, pc((100 * v) / sum, l, 0))])),
        c.to[D.meta.classes[0]] >= 0.5 && h("p", { class: "foot" }, say(l, "Thinned forest: small or narrow clearings that the class map still draws as tree cover.", "Seyrelen orman: sınıf haritasında hâlâ ormanlık görünen küçük ya da dar açıklıklar."))];
    },
    regrowth: (c, l) => {
      const rows = [["var(--accent)", say(l, "Tree cover again in 2026", "2026'da yeniden ormanlık"), c.regrown], ["var(--ink-3)", say(l, "Still open in 2026", "2026'da hâlâ ağaçsız"), c.disturbed - c.regrown]];
      return c.disturbed >= 0.5 && [h("h3", {}, say(l, "Cleared at least once", "En az bir kez ağaçsız kalan alan")), h("div", { class: "stack", "aria-hidden": "true" }, rows.map(([k, , v]) => h("i", { style: `--c:${k};flex:${v} 1 0` }))),
        h("div", { class: "leg num" }, rows.flatMap(([k, n, v]) => [h("i", { style: `--c:${k}` }), h("span", {}, n), h("span", { class: "v" }, ha(v, l)), h("span", { class: "p" }, pc((100 * v) / c.disturbed, l, 0))]))];
    },
    classes: (c, l) => h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, h("th", {}, say(l, "Hectares", "Hektar")), h("th", {}, c.from), h("th", {}, c.to), h("th", {}, say(l, "Change", "Değişim")))),
      h("tbody", {}, c.a.map((a, k) => { const d = a >= 1 ? (100 * (c.b[k] - a)) / a : null;
        return h("tr", { class: c.on < 0 ? null : c.on === k ? "on" : "dim" }, h("td", {}, h("i", { style: swatch(k) }), SHORT[l][k]), h("td", {}, num(a, l)), h("td", {}, num(c.b[k], l)), h("td", {}, d == null ? "" : (d >= 0 ? "+" : "-") + pc(Math.abs(d), l, 0))); }))),
    accuracy: (c, l) => { const { cnn, rf } = D.annual.accuracy;
      return h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, h("th", {}, say(l, "F1 score by class", "Sınıflara göre F1")), h("th", {}, "CNN"), h("th", {}, "RF"))),
        h("tbody", {}, D.meta.classes.map((k, i) => h("tr", {}, h("td", {}, h("i", { style: swatch(i) }), SHORT[l][i]), h("td", {}, num(cnn.F1[k], l, 3)), h("td", {}, num(rf.F1[k], l, 3)))))); },
    point: (c, l) => [h("h3", {}, say(l, "Class in each summer", "Yıllara göre arazi sınıfı")),
      h("div", { class: "strip", role: "img", "aria-label": c.classes.map((k, i) => `${2013 + i}: ${k == null ? say(l, "no data", "veri yok") : CLASS[l][k]}`).join(", ") }, c.classes.map((k, i) => h("i", { style: k == null ? "--c:var(--raised-2)" : swatch(k), "data-tip": `${2013 + i}\n${k == null ? say(l, "no data", "veri yok") : cap(CLASS[l][k], l)}` }))),
      h("div", { class: "ends", "aria-hidden": "true" }, h("span", {}, "2013"), h("span", {}, "2026")), c.nbr && nbr(c, l)],
  };
  function card(c, l) {
    const body = CARDS[c.type](c, l);
    if (!body) return null;
    return c.type === "rank" ? body : h("div", { class: "card" }, body);
  }

  /* NBR of a cleared pixel against undisturbed forest: the evidence behind the loss year */
  function nbr(c, l) {
    const v = c.nbr, ok = v.filter((x) => x != null), hi = Math.max(0.08, ...ok) + 0.04, lo = Math.min(-0.34, ...ok) - 0.04, W = 304, x = (i) => 8 + (i * (W - 16)) / 13, y = (n) => 14 + ((hi - n) / (hi - lo)) * 78;
    let d = "", pen = "M";
    v.forEach((n, i) => { if (n == null) { pen = "M"; return; } d += `${pen}${x(i).toFixed(1)} ${y(n).toFixed(1)}`; pen = "L"; });
    const at = c.cleared - 2013, NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    const s = (tag, a, text) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text) e.textContent = text; svg.append(e); };
    svg.setAttribute("viewBox", `0 0 ${W} 96`); svg.setAttribute("class", "nbr"); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", say(l, `NBR relative to undisturbed forest: ${v.map((n, i) => `${2013 + i} ${n == null ? "no data" : num(n, l, 2)}`).join(", ")}`, `Bozulmamış ormana göre NBR: ${v.map((n, i) => `${2013 + i} ${n == null ? "veri yok" : num(n, l, 2)}`).join(", ")}`));
    s("rect", { x: x(at) - 9, y: 4, width: 18, height: 92, rx: 5, fill: "var(--raised-2)", stroke: "none" });
    s("path", { d: `M0 4H${W}V${y(D.annual.nbr_limit[13]).toFixed(1)}${D.annual.nbr_limit.map((n, i) => `L${x(i).toFixed(1)} ${y(n).toFixed(1)}`).reverse().join("")}L0 ${y(D.annual.nbr_limit[0]).toFixed(1)}Z`, fill: "var(--accent)", "fill-opacity": 0.13, stroke: "none" });
    s("path", { d, stroke: "var(--ink)", "stroke-width": 2 });
    v.forEach((n, i) => { if (n != null) s("circle", { cx: x(i), cy: y(n), r: i === at ? 4.5 : 2.5, fill: i === at ? yearColor(c.cleared) : "var(--ink)", stroke: "var(--raised)", "stroke-width": i === at ? 2 : 0 }); });
    const right = at < 7;
    s("text", { x: right ? W - 6 : 6, y: 17, "text-anchor": right ? "end" : "start" }, say(l, "range of undisturbed forest", "bozulmamış orman"));
    return h("div", {}, h("h3", { style: "margin-top:14px" }, say(l, `NBR, clearing in ${c.cleared}`, `NBR, ${c.cleared} yılındaki kayıp`)), svg);
  }

  /* ---------------------------------------------------------------- start */
  function wire() {
    $("#ask").addEventListener("submit", (e) => {
      e.preventDefault();
      const q = $("#q"), text = q.value.trim();
      if (!text || busy || !D) return;
      q.value = "";
      $("#ask").classList.remove("full");
      if (phone.matches) q.blur();
      send(text);
    });
    $("#q").addEventListener("focus", () => sheet(true));
    $("#q").addEventListener("input", (e) => {
      const full = !!e.target.value.trim();
      $("#ask").classList.toggle("full", full);
      if (talk && full) mute(); else if (talk) heed(); // who types does not speak
    });
    $("#q").addEventListener("click", () => { if (!talk || !reading) return; hush(); if (phone.matches) $("#q").blur(); });
    $("#mic").hidden = false;
    $("#mic").addEventListener("click", listen);
    voices();
    addEventListener("pagehide", () => { if (talk) part("stop"); hush(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden && talk) part("stop"); });
    $("#sheet-x").addEventListener("click", () => sheet(false));
    $("#lang").addEventListener("click", () => speak(lang === "tr" ? "en" : "tr", true));
    $("#theme").addEventListener("click", () => theme(root.dataset.theme === "night" ? "day" : "night"));
    addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (picking) { pick(false); $("#area").focus(); } else if (talk) part("stop"); else if (reading) hush(); else if (site && site.beside) { const held = $("#sight").contains(document.activeElement); away(); if (held) geo.map.getCanvas().focus({ preventScroll: true }); } else sheet(false); });

    // the sheet follows the finger; a short flick is enough to close it
    const grab = $("#grab");
    let from = null;
    grab.addEventListener("pointerdown", (e) => { if (e.target.closest("button") || from) return; from = { y: e.clientY, t: e.timeStamp }; grab.setPointerCapture(e.pointerId); sheetBox.classList.add("drag"); });
    grab.addEventListener("pointermove", (e) => { if (from) sheetBox.style.transform = `translateY(${Math.max(0, e.clientY - from.y)}px)`; });
    const drop = (e) => {
      if (!from) return;
      const d = e.clientY - from.y, v = d / Math.max(1, e.timeStamp - from.t);
      from = null;
      sheetBox.classList.remove("drag");
      sheetBox.style.transform = "";
      if (e.type === "pointerup" && (d > 90 || v > 0.4)) sheet(false);
    };
    grab.addEventListener("pointerup", drop);
    grab.addEventListener("pointercancel", drop);

    // iOS keeps the layout viewport when the keyboard opens, and may move the page afterwards
    if (window.visualViewport) for (const e of ["resize", "scroll"]) visualViewport.addEventListener(e, () => {
      const k = innerHeight - visualViewport.height - visualViewport.offsetTop;
      root.style.setProperty("--kb", (k > 80 ? Math.round(k) : 0) + "px");
    });

    const tip = $("#tip"), hide = () => { tip.hidden = true; };
    document.addEventListener("pointerover", (e) => {
      const s = e.pointerType === "mouse" && e.target.closest && e.target.closest("[data-tip]");
      if (!s) return hide();
      tip.textContent = s.dataset.tip;
      tip.hidden = false;
      const r = s.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight, up = r.top - hh - 8;
      tip.style.transform = `translate(${Math.round(Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2)))}px, ${Math.round(up < 8 ? r.bottom + 8 : up)}px)`;
    });
    document.addEventListener("pointerdown", hide);
    root.addEventListener("pointerleave", hide);
  }

  function wireMap() {
    const { map } = geo, canvas = map.getCanvas();
    geo.onChange(sync);
    $("#layers").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { before = null; geo.setLayer(b.dataset.layer); } });
    $("#z-in").addEventListener("click", () => { geo.forget(); map.zoomIn(); });
    $("#z-out").addEventListener("click", () => { geo.forget(); map.zoomOut(); });
    $("#z-all").addEventListener("click", () => geo.fit(PROVINCE));
    wireTimeline();
    wireArea();
    const read = ({ lng, lat }) => readPoint(lng, lat).catch((e) => { console.error(e); add(h("div", { class: "msg" }, h("p", { class: "err" }, t("failed")))); });
    map.on("click", (e) => read(e.lngLat));
    canvas.setAttribute("aria-label", t("map"));
    canvas.addEventListener("keydown", (e) => { if (e.key === "Enter") read(map.getCenter()); });
    map.on("movestart", (e) => { if (e.originalEvent) geo.forget(); });
    // pictures are drawn for the size they have on the screen
    let wait = 0;
    const again = () => { clearTimeout(wait); wait = setTimeout(() => { measure(true); tagArea(); if (site) { site.drawn = ""; shoot(); } }, 160); };
    const watch = new ResizeObserver(again);
    watch.observe($("#map"));
    watch.observe(sheetBox);
    wide.addEventListener("change", away);
    tight.addEventListener("change", sync);
  }

  async function start() {
    let saved = null;
    try { saved = localStorage.getItem("lang"); } catch { /* private window */ }
    document.body.classList.toggle("open", phone.matches);
    const asked = query.get("lang"), q0 = (query.get("q") || "").trim().slice(0, 200), at = (query.get("yer") || "").split(",").map(Number), y0 = +query.get("yil"), part = (query.get("alan") || "").split(",").map(Number);
    chosen = !!saved;
    speak(asked || saved || "en", !!asked);
    if (location.search) history.replaceState(null, "", location.pathname);
    wire();
    try { D = await GeoCore.loadData(); } catch (e) {
      console.error(e);
      thread.replaceChildren(h("div", { class: "msg" }, h("p", { class: "err" }, t("nodata"))));
      document.querySelectorAll("#ask :is(input, button), .plate button").forEach((e) => { e.disabled = true; });
      document.querySelector(".timeline").hidden = true;
      return;
    }
    by = Object.fromEntries(D.annual.years.map((y) => [y.year, y]));
    try {
      geo = await GeoCore.create({ still: true, container: $("#map"), frame: $("#frame"), scale: $("#scale"), night: root.dataset.theme === "night", year: y0 >= 2013 && y0 <= 2026 ? y0 : 2026, layer: "loss", splitLabel: (a, b) => t("split")(a, b) });
    } catch (e) { console.error(e); }
    speak(lang);
    if (geo) {
      wireMap();
      measure();
      geo.fit(PROVINCE, 0);
    } else { $("#area").hidden = true; thread.append(h("div", { class: "msg" }, h("p", { class: "err" }, t("nomap")))); }
    GeoBot.loadIntents().catch(console.error);
    voices();
    // a link of the site can open a place or an area, or ask a question
    if (at.length === 2 && at.every(Number.isFinite) && at[0] >= PROVINCE[0] && at[0] <= PROVINCE[2] && at[1] >= PROVINCE[1] && at[1] <= PROVINCE[3]) {
      const near = D.hotspots.features.find(({ properties: p }) => Math.hypot((p.lon - at[0]) * 84, (p.lat - at[1]) * 111) < 0.3);
      if (near) await openPlace({ ...near.properties, kind: "hotspot" });
      else if (geo) { geo.fit(GeoCore.ringBox(...at, 4), 0); await readPoint(...at); }
    }
    const cut = part.map((v, i) => (i < 2 ? Math.max(v, PROVINCE[i]) : Math.min(v, PROVINCE[i]))); // what lies in the province
    if (geo && part.length === 4 && cut.every(Number.isFinite) && cut[0] < cut[2] && cut[1] < cut[3]) await analyse(cut);
    if (q0) send(q0);
  }
  start();
})();
