/* GeoChatBot: a classifier trained for this map reads the question and calls spatial tools; the tools compute
   every number from the map's own data. The question does not leave the browser. */
(function (global) {
  "use strict";
  const NAME = "GeoChatBot"; // what the assistant is called, one word; set here and nowhere else (GeoBot.NAME, also sent to the voice)
  const G = global.GeoCore, fold = G.fold;
  const FIRST = 2014, LAST = 2025; // years with a countable loss
  let D = null, index = null, intents = null;

  /* ---------------------------------------------------------------- words */
  const NAME_TR = {
    "Istanbul Airport": "İstanbul Havalimanı", "Belgrad Forest": "Belgrad Ormanı", "Terkos Lake": "Terkos Gölü",
    "Yavuz Sultan Selim Bridge": "Yavuz Sultan Selim Köprüsü", "Northern Marmara Motorway": "Kuzey Marmara Otoyolu",
    "Ağaçlı mining area": "Ağaçlı maden sahası", "Ömerli Reservoir": "Ömerli Barajı",
    "Sabiha Gökçen Airport": "Sabiha Gökçen Havalimanı", "Atatürk Airport": "Atatürk Havalimanı", "Aydos Forest": "Aydos Ormanı",
    "Sazlıdere Reservoir": "Sazlıdere Barajı", "Atatürk Arboretum": "Atatürk Arboretumu",
    "European side": "Avrupa Yakası", "Asian side": "Anadolu Yakası", "Selected area": "Seçilen alan", "Istanbul": "İstanbul",
  };
  const PROVINCE = { kind: "province", name: "Istanbul" };
  const CLASS = {
    en: ["tree cover", "shrub and grass", "cropland", "built-up land", "bare ground or mines", "water"],
    tr: ["ormanlık alan", "çalı ve çayır", "tarım alanı", "yapılaşmış alan", "çıplak arazi veya maden ocağı", "su"],
  };
  const SHORT = {
    en: ["Tree cover", "Shrub, grass", "Cropland", "Built-up", "Bare, mines", "Water"],
    tr: ["Ormanlık alan", "Çalı, çayır", "Tarım", "Yapılaşmış", "Çıplak, maden", "Su"],
  };
  const ASIAN = ["Adalar", "Ataşehir", "Beykoz", "Çekmeköy", "Kadıköy", "Kartal", "Maltepe", "Pendik", "Sancaktepe",
    "Sultanbeyli", "Şile", "Tuzla", "Ümraniye", "Üsküdar"];
  // extra spellings people use; everything is compared after folding
  const ALIAS = { "Eyüpsultan": ["eyup"], "Gaziosmanpaşa": ["gop"], "Adalar": ["princes islands", "prince islands"],
    "Istanbul Airport": ["ist airport", "yeni havalimani", "third airport", "3rd airport", "uc havalimani"],
    "Terkos Lake": ["lake terkos", "durusu golu"], "Yavuz Sultan Selim Bridge": ["yavuz sultan selim koprusu", "ucuncu bogaz koprusu", "3rd bridge", "yss koprusu"],
    "Northern Marmara Motorway": ["kuzey marmara otoyolu", "northern marmara", "north marmara motorway", "north marmara highway"],
    "Ömerli Reservoir": ["omerli golu", "omerli dam"], "Belgrad Forest": ["belgrade forest", "belgrat ormani", "belgrat"], "Rumelifeneri": ["rumeli feneri"] };
  // place names in the gazetteer that are ordinary words; taken as places only with "mahallesi" or "köyü"
  const ORDINARY = new Set(("buyuk dogu bati yeni orta site yaka egitim kultur sanayi merkez maden havuz cami emek guven ornek baris birlik cennet kalem meclis "
    + "yali yayla yazlik yukari zafer huzur golet cesme cukur cinar bostan bulbul ferah fetih fener pinar yildiz ulus vatan vefa telsiz tunel mescit moda kemer koza sifa "
    + "selale gazi hilal hicret mercan malta tuna pasa rami safa nizam atalar adil germe celep koltu litros cakil cakmak camlik canta cavus celebi celtik cigdem karaca kalfa "
    + "akat atabey basak baglar elmali kurna kumca haci halli merve sumer teke tomtom yunus omur goksu gokalp hurriyet cumhuriyet istiklal ataturk inonu mevlana barbaros "
    + "sinir liman park bahce orman sahil kale dere koy tepe ada ova bogaz harita veri kuzey guney ic dis alt ust son ilk ana suni universite parseller hastane sakarya gol goller deniz kara sari kizil yesil mavi ak").split(" "));
  const SUFFIX = ["dekiler", "dakiler", "tekiler", "takiler", "ninki", "nunki", "inki", "unki", "ndaki", "ndeki", "daki", "deki", "taki", "teki", "lerin", "larin", "ndan", "nden", "dan", "den", "tan", "ten", "nda", "nde", "nin", "nun",
    "yla", "yle", "da", "de", "ta", "te", "ya", "ye", "yi", "yu", "in", "un", "na", "ne", "ni", "nu", "la", "le", "li", "lu", "ki", "a", "e", "i", "u", "s"];
  const EDGE = { 0: "de", 1: "de", 2: "de", 3: "te", 4: "te", 5: "te", 6: "da", 7: "de", 8: "de", 9: "da" };
  const inYearTr = (y) => `${y}'${EDGE[y % 10]}`;

  const TR_WORDS = new Set(("ne kac kadar nerede nerde nereler nerelerde goster hangi mi mu nasil neden niye niçin nicin ve ile icin en cok az var yok bu su o peki ya orman ormani agac agaclar kayip kaybi "
    + "kayboldu yil yili yilinda ilce ilcede ilcesi yerine once sonra arasi arasinda oldu olmus gitti gitmis kesildi kesilen alan alani harita haritada hektar yuzde oran oldugu simdi bugun ac kapat gec git "
    + "dogru dogruluk guvenilir merhaba selam tesekkurler sagol yardim nedir kim kimin nokta burasi burada buraya orasi orada fark farki karsilastir kiyasla toplam ilde il istanbulda kayiplar yani hic daha gibi "
    + "uyum uyumu uydu goruntu goruntusu katman katmani veri veriler model tarim su yapilasma cali maden ekim yeniden geri tekrar buyudu artti azaldi degisti degisim").split(" ").map(fold));
  const EN_WORDS = new Set(("how much many what which where when why who is are was were did does do has have can could in at of and or the a an to from for on near around about show me go take zoom open switch "
    + "loss losses lost lose tree trees forest forests cover year years map compare between versus vs most least area hectares percent share since until before after during district districts hello hi hey thanks "
    + "thank help there here this that point spot it back grow grew grown regrow regrown replaced replace today now then summer layer satellite imagery image accurate accuracy reliable model data made built water "
    + "crop cropland urban shrub grass bare mine mines cause caused reason happened biggest largest worst smallest highest lowest side by with than more less any all total overall").split(" "));

  const V = global.document && document.currentScript ? new URL(document.currentScript.src).search : ""; // see core.js
  /* "Kuzey, Şile'de ne oldu?": the name in front only addresses the assistant. Without a comma it stays when the
     next word makes it a direction ("kuzey ormanları"). */
  function unname(raw) {
    const w = raw.trim().split(/\s+/), i = w.length > 1 && /^(hey|hi|hello|ok|okay|merhaba|selam)$/.test(fold(w[0]).trim()) ? 1 : 0;
    if (fold(w[i]).trim() !== fold(NAME) || (!/[,:;.!?]$/.test(w[i]) && /^(marmara|orman|taraf|kesim|kisim|bolge|kiyi|sahil|yaka|yon|istanbul|ve|ile)/.test(fold(w[i + 1] || "")))) return raw;
    return w.slice(i + 1).join(" ");
  }

  function detectLang(raw, ui) {
    raw = unname(raw);
    const link = linkPlaces(raw), words = link.masked.replace(/global forest (change|watch)/, "").split(" ");
    const L = intents && intents.lang;
    let tr = 0, en = 0;
    for (const w of words) { if (TR_WORDS.has(w) || (L && L.tr.has(w))) tr++; if (EN_WORDS.has(w) || (L && L.en.has(w))) en++; }
    if (/['’](d[ea]|t[ea]|d[ea]n|t[ea]n|d[ea]ki|t[ea]ki|n[ıiuü]n|[ıiuü]n|y?[ıiuü]|n?[ea]|y[ea]|y?l[ea])(?!\p{L})/iu.test(raw)) tr++;
    if (/[ğışçöüİ]/i.test(link.rest.replace(/i/gi, ""))) tr += 2;
    return tr === en ? ui || "en" : tr > en ? "tr" : "en";
  }

  const num = (n, l, d = 0) => Number(n).toLocaleString(l === "tr" ? "tr-TR" : "en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
  const ha = (n, l) => `${num(Math.round(n), l)}\u00a0ha`;
  const pc = (n, l, d = 1) => (l === "tr" ? `%${num(n, l, d)}` : `${num(n, l, d)}%`);
  /* "%49'u", "%4,5'i": the Turkish possessive follows the number as it is read */
  const pcs = (n, d = 1) => {
    const v = num(n, "tr", d), k = +v.slice(-1), tens = Math.round(n) % 100;
    const end = v.includes(",") || k ? ["ı", "i", "si", "ü", "ü", "i", "sı", "si", "i", "u"][k] : { 0: n ? "ü" : "ı", 10: "u", 20: "si", 30: "u", 40: "ı", 50: "si", 60: "ı", 70: "i", 80: "i", 90: "ı" }[tens];
    return `%${v}'${end}`;
  };
  const pcsin = (n, d) => { const x = pcs(n, d); return x + (/[ıu]$/.test(x) ? "nda" : "nde"); }; // "%96'sında"
  const has = (n) => `${num(Math.round(n), "tr")}\u00a0hektarı`;
  const km2 = (n, l) => `${num(n, l, n < 1 ? 2 : n < 100 ? 1 : 0)}\u00a0km²`;
  const listOf = (a, l) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} ${l === "tr" ? "ve" : "and"} ${a.at(-1)}` : a.join(""));
  const the = (name) => (/(Motorway|Bridge|Reservoir|Arboretum|mining area|side)$/.test(name) ? `the ${name}` : name);
  const nm = (name, l) => (l === "tr" && NAME_TR[name]) || name;
  const cap = (s, l) => s.charAt(0).toLocaleUpperCase(l === "tr" ? "tr" : "en") + s.slice(1);
  const period = (a, b, l) => (a === b ? (l === "tr" ? `${a} yılında` : `in ${a}`) : l === "tr" ? `${a}-${b} arasında` : `between ${a} and ${b}`);

  /* ------------------------------------------------------ places and years */
  async function ready() {
    if (index) return;
    D = await G.loadData();
    const at = new Map(), rank = { side: 0, district: 1, site: 2, corridor: 2, hotspot: 3, town: 4 };
    const add = (k, p) => { k = fold(k); if (k.length < 3) return; (at.get(k) || at.set(k, []).get(k)).push(p); };
    const sides = [["European side", (n) => !ASIAN.includes(n), ["european side", "avrupa yakasi", "avrupa tarafi", "europe side", "european", "avrupa"]],
      ["Asian side", (n) => ASIAN.includes(n), ["asian side", "anatolian side", "anadolu yakasi", "asya yakasi", "anadolu tarafi", "asian", "anadolu", "asya"]]];
    for (const [name, has, keys] of sides) {
      const p = { name, kind: "side", members: D.annual.districts.filter((d) => has(d.district)) };
      keys.forEach((k) => add(k, p));
    }
    for (const p of D.places) {
      const keys = new Set([p.name, ...(p.aliases || []), ...(ALIAS[p.name] || []), ...(NAME_TR[p.name] ? [NAME_TR[p.name]] : [])].map(fold));
      const short = fold(p.name).replace(/ (merkez|koyu|mahallesi)$/, "");
      if (short.length >= 4) keys.add(short);
      keys.forEach((k) => add(k, p));
    }
    for (const list of at.values()) list.sort((a, b) => (rank[a.kind] ?? 5) - (rank[b.kind] ?? 5));
    // misspellings: two slips for long names of districts and sites, one otherwise; villages only when capitalised
    const near = [...at.keys()].filter((k) => k.length >= 5 && !k.includes(" ") && !ORDINARY.has(k)).map((k) => { const main = ["district", "site", "corridor"].includes(at.get(k)[0].kind); return { k, main, max: main && k.length >= 9 ? 2 : 1 }; });
    index = { at, near, longest: Math.max(...[...at.keys()].map((k) => k.split(" ").length)) };
  }

  /* Damerau-Levenshtein distance, given up above max */
  function editDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) {
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
      }
      p2 = p; p = c;
    }
    return p[b.length];
  }

  const stems = (w) => [w, ...SUFFIX.filter((s) => w.endsWith(s) && w.length - s.length >= 4).map((s) => w.slice(0, -s.length))];

  /* Years a follow-up points at without naming them: [kind, direction, words] */
  const NUMBER = { a: 1, an: 1, one: 1, bir: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
  const numberOf = (w) => +w || NUMBER[w] || (/^on [a-z]+$/.test(w) ? 10 + NUMBER[w.slice(3)] : 0);
  const NW = `(\\d{1,2}|on (?:bir|iki|uc)|${Object.keys(NUMBER).join("|")})`, UW = "(?:years?|summers?|yil\\w*|yaz\\w*|sene\\w*)";
  const YEAR_REF = [
    ["range", 1, `\\b(?:the|those) ${NW} ${UW} (?:after|later|that followed)\\b(?: that\\b)?|\\b(?:next|following|sonraki) ${NW} ${UW}`],
    ["range", -1, `\\b(?:the|those) ${NW} ${UW} (?:before|earlier|prior)\\b(?: that\\b)?|\\b(?:previous|preceding|onceki) ${NW} ${UW}`],
    ["step", 1, `\\b${NW} (?:more )?${UW} (?:later|on|after\\w*|further|ahead|forward|sonra\\w*|ileri\\w*)\\b|\\b(?:ahead|forward) (?:by )?${NW} ${UW}`],
    ["step", -1, `\\b${NW} (?:more )?${UW} (?:earlier|before|back|prior|once\\w*|geri\\w*)\\b|\\bback (?:by )?${NW} ${UW}`],
    ["step", 1, "\\b(?:year|summer) after\\b|\\b(?:next|following) (?:year|summer)\\b|\\b(?:bir )?(?:sonraki|ertesi) (?:yil|sene|yaz)\\w*"],
    ["step", -1, "\\b(?:year|summer) before\\b|\\b(?:previous|preceding) (?:year|summer)\\b|\\b(?:bir )?onceki (?:yil|sene|yaz)\\w*"],
    ["many", 0, `\\b(?:those|these|same) (?:[a-z]+ )?(?:summers|years)\\b|\\b(?:o|bu|ayni) ${NW} (?:yaz|yil|sene)\\w*|\\b(?:o|bu|ayni) (?:yaz|yil|sene)lar\\w*|\\b(?:that|same) (?:period|span)\\b|\\b(?:o|ayni) (?:donem|sure|aralik)\\w*|\\bin between\\b|\\bbetween (?:the two|them)\\b|\\barada\\b|\\bone (?:summer|year) to the (?:other|next)\\b`],
    ["one", 0, "\\b(?:that|same) (?:summer|year|season)\\b|\\b(?:o|ayni) (?:yaz|yil|sene)\\w*"],
    ["all", 0, "\\b(?:all|every) (?:of )?(?:the |those |these )?(?:years?|summers?)\\b|\\b(?:butun|tum) (?:yil|sene|yaz|donem)\\w*|\\b(?:altogether|in all|overall|total|toplam\\w*|whole period)\\b|\\bsince the (?:start|beginning)\\b|\\bbas(?:tan|indan) beri\\b"],
  ].map(([kind, dir, re]) => [kind, dir, new RegExp(re)]);
  function yearRef(f) {
    for (const [kind, dir, re] of YEAR_REF) { const m = f.match(re); if (m) return { kind, dir, n: numberOf(m.slice(1).find(Boolean) || "one"), text: m[0] }; }
    return null;
  }

  /* Finds gazetteer names in a question. Returns the places in order, the folded question with
     places and years replaced by placeholders, and the raw text without the place words. */
  function linkPlaces(raw) {
    const w = [], up = [], out = [], found = [], words = raw.split(/\s+/);
    for (const piece of raw.split(/[^\p{L}\p{N}\p{M}.%]+/u)) for (const x of fold(piece).split(" ")) if (x) { w.push(x); up.push(/^\p{Lu}/u.test(piece)); }
    let i = 0;
    const city = /^istanbul(da|daki|un|dan|u|a)?$/;
    while (i < w.length) {
      if (w[i] === "agacli" && ((!up[i] && /^(en|daha|kadar|cok|az)$/.test(w[i - 1] || "")) || /^(bir$|ilce)/.test(w[i + 1] || ""))) { out.push(w[i++]); continue; } // "en ağaçlı ilçe": wooded, not the village
      let hit = null;
      for (let n = Math.min(index.longest, w.length - i); n >= 1 && !hit; n--) {
        const head = w.slice(i, i + n - 1);
        for (const s of stems(w[i + n - 1])) {
          const key = [...head, s].join(" "), list = index.at.get(key);
          if (!list) continue;
          const next = w[i + n] || "";
          if (n === 1 && ORDINARY.has(key) && !/^(mahalle|mah$|koyu)/.test(next)) continue;
          if (n === 1 && list[0].kind === "side" && /^(uzay|space|birligi|union|ajansi|uni|hisar|kavag)/.test(next)) continue; // European Space Agency
          if (n === 1 && list[0].kind !== "district" && (TR_WORDS.has(w[i]) || EN_WORDS.has(w[i]))) continue;
          hit = { list, n };
          break;
        }
      }
      if (!hit && city.test(w[i])) { out.push("xcity"); i++; continue; }
      if (!hit && w[i].length >= 5 && !/\d/.test(w[i]) && !TR_WORDS.has(w[i]) && !EN_WORDS.has(w[i]) && !(intents && intents.words.has(w[i]))) {
        let best = null;
        for (const s of stems(w[i])) for (const { k, main, max } of index.near) {
          if ((!main && !up[i]) || (s[0] !== k[0] && s[1] !== k[0] && !(s[0] === "c" && k[0] === "k"))) continue;
          const d = editDistance(s, k, max);
          if (d <= max && (!best || d < best.d)) best = { d, k };
        }
        if (best) hit = { list: index.at.get(best.k), n: 1, fuzzy: `${w[i]}>${best.k}` };
      }
      if (hit) { found.push(hit); out.push("xplace"); i += hit.n; } else { out.push(/^(20(1[3-9]|2[0-6]))([a-z]{0,4})$/.test(w[i]) ? "xyear" : w[i]); i++; }
    }
    // a village named next to its district: take the village that lies in that district
    const districts = found.filter((h) => h.list[0].kind === "district").map((h) => h.list[0].name);
    let places = found.map((h) => (h.list[0].kind !== "district" && h.list.find((p) => p.lat && districts.includes(G.districtOf(p.lon, p.lat)))) || h.list[0]);
    places = places.filter((p, k) => places.findIndex((q) => q.name === p.name) === k);
    let masked = out.join(" ");
    const ref = /xyear/.test(masked) ? null : yearRef(masked);
    if (ref && ref.kind !== "all") masked = masked.replace(ref.text, ref.kind === "many" || ref.kind === "range" ? "xyear xyear" : "xyear"); // "that summer" counts as a named year
    const skip = new Set(found.flatMap((h) => h.list.flatMap((p) => fold(p.name).split(" "))));
    return { places, fuzzy: found.map((h) => h.fuzzy).filter(Boolean), ref, masked, rest: words.filter((x) => !fold(x).split(" ").some((y) => skip.has(y) || stems(y).some((s) => skip.has(s)))).join(" ") };
  }

  const COUNT = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
  /* Years of a question: list as written, and the span they mean for a loss question */
  function readYears(raw) {
    const f = fold(raw), all = [...f.matchAll(/(?<!\d)(19\d\d|20\d\d)(?!\d)/g)].map((m) => +m[1]);
    for (const m of raw.matchAll(/['’](1[3-9]|2[0-6])(?!\d)/g)) all.push(2000 + +m[1]);
    const list = [...new Set(all.filter((y) => y >= 2013 && y <= 2026))], outside = all.filter((y) => y < 2013 || y > 2026);
    const lim = (a, b) => ({ list, outside, from: Math.max(FIRST, Math.min(a, b)), to: Math.min(2026, Math.max(a, b)) });
    if (list.length >= 2) return lim(Math.min(...list), Math.max(...list));
    if (list.length === 1) {
      const y = list[0];
      if (new RegExp(`${y} ?(den|dan|ten|tan)? ?(beri|bu yana|itibaren)|since ${y}|from ${y} (on|to now|until now)`).test(f)) return lim(y, LAST);
      if (new RegExp(`${y} ?(den|dan|ten|tan)? ?sonra|after ${y}`).test(f)) return lim(y + 1, LAST);
      if (new RegExp(`${y} ?(den|dan|ten|tan)? ?once|before ${y}`).test(f)) return lim(FIRST, y - 1);
      if (new RegExp(`${y} ?(e|a|ye|ya) kadar|(until|up to|by) ${y}`).test(f)) return lim(FIRST, y);
      return lim(y, y);
    }
    const n = f.match(/\b(?:son|last|past) (\d+|[a-z]+) (?:yil|years?)/), k = n && (+n[1] || COUNT[n[1]]);
    if (k) return lim(LAST - k + 1, LAST);
    if (/\b(?<!(sakin|kotu|iyi|yogun|kurak) )(gecen yil|gecen sene|last year)\b/.test(f)) return { ...lim(LAST, LAST), list: [LAST] };
    if (/\b(bu yil|bu sene|bu yaz|this year|this summer)\b/.test(f)) return { list: [2026], outside, from: 2026, to: 2026 };
    return { list, outside, from: null, to: null };
  }

  /* --------------------------------------------------- statistics of a place */
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const box = (list) => [Math.min(...list.map((b) => b[0])), Math.min(...list.map((b) => b[1])), Math.max(...list.map((b) => b[2])), Math.max(...list.map((b) => b[3]))];
  const districtPlace = (n) => D.places.find((p) => p.kind === "district" && p.name === n);
  const districtBox = (n) => D.districts.features.find((f) => f.properties.name === n).bbox;

  /* The districts under a box, the largest part first; empty when there are more than three */
  function districtsIn([w, s, e, n]) {
    const at = {}, k = 20;
    for (let i = 0; i < k * k; i++) { const d = G.districtOf(w + ((e - w) * ((i % k) + 0.5)) / k, s + ((n - s) * (Math.floor(i / k) + 0.5)) / k); if (d) at[d] = (at[d] || 0) + 1; }
    const list = Object.entries(at).sort((a, b) => b[1] - a[1]), all = sum(at), main = list.filter(([, c]) => c >= 0.03 * all).map(([d]) => d);
    return main.length > 3 ? [] : main;
  }

  const SMALL = 0.04; // km2, about 11 pixels of the grid: less is a matter for a click

  async function statsOf(place) {
    const A = D.annual;
    if (place && place.kind === "area") { // a box drawn on the map
      const r = place.km2 < SMALL ? { land: 0 } : await G.lossIn(place.box), all = await statsOf(), view = { fit: place.box, select: { kind: "area", id: place.box } };
      if (!r.land) return null;
      if (r.land > 0.995 * sum(all.first)) return { ...all, km2: place.km2, view }; // all of the province: its exact totals
      return { kind: "area", name: place.name, km2: place.km2, rim: place.rim, land: r.land / 100, districts: districtsIn(place.box), loss: r.total, byYear: r.byYear, hansen: r.hansen, to: r.to, first: r.first, now: r.now, disturbed: r.disturbed, regrown: r.regrown, view };
    }
    if (!place || place.kind === "province") {
      const by = (k) => Object.fromEntries(A.years.filter((y) => y.year >= FIRST && y.year <= LAST).map((y) => [y.year, y[k]]));
      const at = (i) => Object.values(A.years.at(i).classes);
      return { kind: "province", name: "Istanbul", loss: A.loss_total_ha, byYear: by("loss_ha"), hansenBy: by("hansen_ha"), hansen: A.hansen.total_2014_2025_ha,
        first: at(0), now: at(-1), to: A.loss_to, disturbed: A.disturbed_ha, regrown: A.regrown_ha, view: { fit: [27.97, 40.79, 29.96, 41.59], select: null } };
    }
    if (["side", "district", "corridor"].includes(place.kind)) {
      const ds = place.kind === "side" ? place.members : [place.stats], add = (f) => ds.reduce((a, d) => a + f(d), 0);
      const byYear = {}, to = {};
      for (const d of ds) { for (const y in d.by_year) byYear[y] = (byYear[y] || 0) + d.by_year[y]; for (const c in d.loss_to) to[c] = (to[c] || 0) + d.loss_to[c]; }
      return { kind: place.kind, name: place.name, width: place.stats && place.stats.width_m, loss: add((d) => d.loss_ha), byYear, hansen: add((d) => d.hansen_ha), to,
        share: place.kind === "district" ? place.stats.loss_pct_of_2013_tree : null, first: ds[0].classes_2013.map((_, i) => add((d) => d.classes_2013[i])), now: ds[0].classes_2026.map((_, i) => add((d) => d.classes_2026[i])),
        disturbed: add((d) => d.disturbed_ha), regrown: add((d) => d.regrown_ha),
        view: place.kind === "corridor" ? { fit: place.stats.bbox, select: { kind: "corridor", id: "motorway.geojson" } } : { fit: box(ds.map((d) => districtBox(d.district))), select: { kind: "district", id: ds.map((d) => d.district) } } };
    }
    const patch = D.hotspots.features.find((f) => (place.kind === "hotspot" ? f.properties.rank === place.rank : f.properties.name === place.name));
    const km = patch && patch.properties.area_ha > 1000 ? 5 : 2, c = patch ? patch.properties : place;
    const r = await G.lossAround(c.lon, c.lat, km);
    if (!r || !r.land) return null;
    const s = { kind: "circle", km, name: place.name, district: G.districtOf(c.lon, c.lat), loss: r.total, byYear: r.byYear, hansen: r.hansen, to: r.to, first: r.first, now: r.now,
      disturbed: r.disturbed, regrown: r.regrown, view: { fit: G.ringBox(c.lon, c.lat, km * 1.15), probe: { lon: c.lon, lat: c.lat, km, name: c.name }, select: null } };
    if (patch) {
      const p = patch.properties, b = patch.bbox, m = 0.25 * Math.max(b[2] - b[0], b[3] - b[1]);
      Object.assign(s, { patch: p, patchView: { fit: [b[0] - m, b[1] - m, b[2] + m, b[3] + m], select: { kind: "hotspot", id: p.rank } } });
    }
    return s;
  }
  const within = (o, a, b) => Object.fromEntries(Object.entries(o).filter(([y]) => +y >= a && +y <= b));
  const topYears = (o) => Object.entries(o).map(([y, v]) => [+y, v]).sort((a, b) => b[1] - a[1]);

  /* ---------------------------------------------------------------- tools
     Every tool returns { data, say(lang), card, view, chips(lang) }. say() is the answer in words, aloud(lang) a
     shorter one for the voice, a row of pieces with "|" between them: "Şile ilçesinde|1.523 hektar ormanlık alan|kalıcı
     olarak kaybedildi;|en çok da 2024'te.". Every piece is a recording that voice.js plays; the recordings are on the
     live site only. A piece ends with "." or ";" where the voice falls; a number never stands at such a place. */
  const chain = (...list) => list.flat(9).filter(Boolean).join("|");
  const haRow = (v, l) => `${num(Math.round(v), l)} ${l === "tr" ? "hektar ormanlık alan" : Math.round(v) === 1 ? "hectare of tree cover" : "hectares of tree cover"}`;
  /* A percentage as it stands on the screen; own: with the Turkish possessive */
  const pcRow = (n, l, d, own) => { const x = num(n, "en", d).endsWith(".0") ? 0 : d; return l === "en" ? `${num(n, l, x)} percent` : `yüzde ${own ? pcs(x ? n : Math.round(n), x).slice(1) : num(n, l, x)}`; };
  const yearsRow = (a, b, l) => (a === b ? (l === "tr" ? `${a} yılında` : `in ${a},`) : l === "tr" ? [`${a} ile`, `${b} arasında`] : [`between ${a}`, `and ${b},`]);
  /* Where: "Şile ilçesinde", "Riva|çevresindeki 2 kilometre yarıçaplı dairede". ise: "in Beykoz, on the other hand"; about: a number counted on the web map follows */
  function where(s, l, { ise, about } = {}) {
    const n = s.name, again = s.kind === "circle" && s.district && s.district !== n && D.places.filter((p) => p.name === n).length > 1; // several places have this name: the district goes first
    if (l !== "tr") return [again && `in ${s.district},`, s.kind === "circle" ? [`within ${s.km} kilometers of`, `${the(n)},`] : { province: "in Istanbul province,", district: `in ${n},`, side: `on the ${n},`, corridor: `within ${num(s.width, l)} meters of ${the(n)},`, area: "in the selected area," }[s.kind], about && around(s) && "about"];
    const at = { province: "İstanbul genelinde", district: `${n} ilçesinde`, side: `${nm(n, l)}'nda`, corridor: `${nm(n, l)}'nun iki yanındaki ${s.width} metrelik şeritte`, area: "seçilen alanda", circle: `çevresindeki ${s.km} kilometre yarıçaplı dairede` }[s.kind];
    return [again && `${s.district} ilçesinde`, s.kind === "circle" && nm(n, l), at + (ise ? " ise" : "") + (about && around(s) ? " yaklaşık" : "")];
  }
  const noPlace = (name) => ({ data: { error: `No place called "${name}" in the gazetteer of Istanbul province.` },
    say: (l) => (l === "tr" ? `"${name}" adında bir yer bulunamadı. İlçe, köy veya bilinen bir yerin adı yazılabilir.` : `No place called "${name}" was found. Try a district, a village or a well-known site.`),
    aloud: (l) => (l === "tr" ? "Bu adda bir yer bulunamadı. İlçe, köy veya bilinen bir yerin adı yazılabilir." : "No place with this name was found. Try a district, a village or a well-known site.") });
  const noData = (p) => ({ data: { error: `${p.name} lies outside the mapped land.` },
    ...(p.kind !== "area" ? { aloud: (l) => chain(nm(p.name, l), l === "tr" ? "haritalanan alanın dışında kalıyor." : "lies outside the mapped land.") } : {}),
    say: (l) => (p.kind !== "area" ? (l === "tr" ? `${nm(p.name, l)} haritalanan alanın dışında kalıyor.` : `${p.name} lies outside the mapped land.`)
      : p.km2 < SMALL ? (l === "tr" ? "Seçilen alan çok küçük. En az 4 hektarlık bir alan seçmek gerekiyor; tek bir nokta için haritaya tıklamak yeterli." : "The selected area is too small. Select at least 4 ha, or click the map for a single point.")
      : l === "tr" ? "Seçilen alan denizde ya da İstanbul sınırlarının dışında." : "The selected area lies at sea or outside Istanbul province.") });
  const pick = (name) => (name && !/^(istanbul|the province|province|il|istanbul province)$/i.test(name.trim()) ? linkPlaces(name).places[0] || null : undefined);

  const around = (s) => ["circle", "corridor", "area"].includes(s.kind); // no administrative unit: the text says "within"
  const near = (s, l) => (around(s) ? (l === "tr" ? "yaklaşık " : "about ") : ""); // counted on the 60 m pixels of the web map
  function subject(s, l) {
    if (s.kind === "province") return l === "tr" ? "İstanbul genelinde" : "Istanbul province";
    if (s.kind === "district") return l === "tr" ? `${s.name} ilçesinde` : s.name;
    if (s.kind === "area") return l === "tr" ? "Seçilen alanda" : "In the selected area,";
    if (s.kind === "side") return l === "tr" ? `${nm(s.name, l)}'nda` : `The ${s.name}`;
    if (s.kind === "corridor") return l === "tr" ? `${nm(s.name, l)}'nun iki yanındaki ${s.width} m'lik şeritte` : `Within ${s.width} m of ${the(s.name)},`;
    const near = s.district && s.district !== s.name && !/Airport/.test(s.name) ? ` (${s.district})` : "";
    return l === "tr" ? `${nm(s.name, l)}${near} çevresindeki ${s.km} km yarıçaplı dairede` : `Within ${s.km} km of ${the(s.name)}${near},`;
  }
  const inside = (s, stop = ",") => (around(s) ? subject(s, "en") : `${s.kind === "side" ? `On the ${s.name}` : `In ${s.kind === "province" ? "Istanbul province" : s.name}`}${stop}`);
  const none = (s, a, b, l) => (l === "tr" ? `${subject(s, l)} ${period(a, b, l)} kalıcı bir orman kaybı saptanmadı.` : `No permanent tree loss was found ${inside(s, "").replace(/^[WIO]/, (c) => c.toLowerCase()).replace(/,$/, "")} ${period(a, b, l)}.`);
  const lostHere = (s, v, a, b, l) => (l === "tr"
    ? `${subject(s, l)} ${period(a, b, l)} ${near(s, l)}${ha(v, l)} kalıcı orman kaybı saptandı`
    : around(s) ? `${subject(s, l)} ${near(s, l)}${ha(v, l)} of tree cover was permanently lost ${period(a, b, l)}` : `${subject(s, l)} permanently lost ${ha(v, l)} of tree cover ${period(a, b, l)}`);

  // lost pixels that the class map of 2026 still draws as trees: their NBR is far below undisturbed forest, but the
  // 9 x 9 pixel window of the network blurs them into the forest around
  const OPEN = { en: "small openings and forest edges", tr: "küçük açıklık ve orman kenarı" };
  const nowIs = (c, l) => (c === D.meta.classes[0] ? OPEN[l] : CLASS[l][D.meta.classes.indexOf(c)]);
  const whatStands = (to, l) => {
    const t = sum(to) || 1, top = Object.entries(to).map(([c, v]) => [nowIs(c, l), v]).filter(([, v]) => v >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const list = top.map(([c, v]) => `${ha(v, l)} ${c} (${pc((100 * v) / t, l, 0)})`);
    return l === "tr" ? listOf(list, l) : list.join(", ");
  };
  const AIRPORT = {
    en: "Place and timing match the construction of Istanbul Airport, which opened in 2018.",
    tr: "Kaybın yeri ve zamanı, 2018'de açılan İstanbul Havalimanı'nın inşaatıyla örtüşüyor.",
  };

  const BASE = { en: "2013 is the baseline summer; losses are counted from 2014.", tr: "2013 yazı başlangıç olarak alındığı için kayıplar 2014'ten itibaren sayılıyor." };
  const onlyBase = (from, to) => to === 2013 || (from === 2013 && !to);
  const ENDS = { en: "For a single place the class areas are kept for the summers of 2013 and 2026 only.", tr: "Tek tek yerlerin sınıf alanları yalnızca 2013 ve 2026 yazları için hesaplandı." };
  const between = (y) => y > 2013 && y < 2026;
  /* The years of a loss question: 2014 to 2025, and the whole period when only the baseline summer is named */
  const lossYears = (from, to) => { if (onlyBase(from, to)) return [FIRST, LAST]; const a = Math.min(LAST, Math.max(FIRST, from || FIRST)); return [a, Math.max(a, Math.min(LAST, to || from || LAST))]; };

  /* Where one district stands in a ranking of all districts, counted from the highest value */
  const ORDINAL = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
  function standing(place, pool, f) {
    if (!place || place.kind !== "district") return null;
    return { d: D.annual.districts.find((d) => d.district === place.name), rank: pool.slice().sort((x, y) => f(y) - f(x)).findIndex((d) => d.district === place.name) + 1, of: pool.length };
  }
  const standingText = (own, place, show, what, l, most) => (!own || (own.rank === 1 && most) ? "" : own.rank
    ? l === "tr" ? `${place.name}, ${what.tr} ${own.of} ilçe arasında ${own.rank}. sırada (${show(own.d, l)}). ` : `${place.name} ranks ${ORDINAL(own.rank)} of ${own.of} districts ${what.en} (${show(own.d, l)}). `
    : l === "tr" ? `${place.name} sıralamada yok, çünkü 2013'te çok az ormanlık alanı vardı. ` : `${place.name} is not ranked, because it had very little tree cover in 2013. `);

  const standingRow = (own, place, what, l) => (l === "tr" ? chain(`${place.name},`, own.rank ? [what.tr, `${own.of} ilçe arasında`, `${own.rank}. sırada.`] : "sıralamada yok, çünkü 2013'te çok az ormanlık alanı vardı.")
    : chain(place.name, own.rank ? [`ranks ${ORDINAL(own.rank)}`, `of ${own.of} districts`, `${what.en}.`] : "is not ranked, because it had very little tree cover in 2013."));
  const nextRow = ([, y, z], l) => (l === "tr" ? [`ardından ${y.district}`, `ve ${z.district} geliyor.`] : [`followed by ${y.district}`, `and ${z.district}.`]);

  const tools = {
    /* Loss, timing, what replaced it, regrowth and tree cover of one place or the whole province */
    async tree_loss({ place, from_year, to_year, focus, land_class }) {
      const p = typeof place === "string" ? pick(place) : place;
      if (p === null) return noPlace(place);
      const s = await statsOf(p);
      if (!s) return noData(p);
      const late = from_year === 2026, base = onlyBase(from_year, to_year), [a, b] = lossYears(from_year, to_year);
      const part = a > FIRST || b < LAST, by = within(s.byYear, a, b), v = part ? sum(by) : s.loss, tree = s.first[0];
      const top = topYears(by), low = Array.from({ length: b - a + 1 }, (_, i) => [a + i, by[a + i] || 0]).sort((x, y) => x[1] - y[1])[0];
      const share = tree < 100 ? null : !part && s.share != null ? s.share : (100 * v) / tree, amount = !focus || focus === "amount";
      const whole = !part && !late && !base, full = whole && focus === "analysis", short = whole && amount && s.km2, k = !part && amount && s.patch; // k: the answer is about the patch itself, not about the circle around it
      const data = { place: s.kind === "area" ? `selected area of ${num(s.km2, "en", 2)} km2` : s.kind === "corridor" ? `strip of ${s.width} m on each side of the ${s.name}` : s.kind === "circle" ? `circle of ${s.km} km around ${s.name}${s.district ? `, ${s.district} district` : ""}` : s.kind === "province" ? "Istanbul province" : s.name,
        years: `${a}-${b}`, permanent_loss_ha: Math.round(v), share_of_2013_tree_cover_pct: share == null ? null : +share.toFixed(1),
        loss_by_year_ha: Object.fromEntries(Object.entries(by).map(([y, x]) => [y, Math.round(x)])), peak_year: top[0] && top[0][0], lowest_year: low[0],
        land_there_in_2026_ha: Object.fromEntries(Object.entries(s.to).map(([c, x]) => [c === D.meta.classes[0] ? OPEN.en : c, Math.round(x)])),
        cleared_at_least_once_2014_2025_ha: Math.round(s.disturbed), of_which_tree_cover_again_in_2026_ha: Math.round(s.regrown), regrown_pct: s.disturbed ? Math.round((100 * s.regrown) / s.disturbed) : null,
        tree_cover_2013_ha: Math.round(tree), tree_cover_2026_ha: Math.round(s.now[0]), hansen_loss_2014_2025_ha: Math.round(s.hansen) };
      if (k) data.largest_patch_here = { area_ha: k.area_ha, rank_in_province: k.rank, main_loss_years: k.loss_years, land_in_2026_ha: Object.fromEntries(Object.entries(k.loss_to).map(([c, x]) => [c === D.meta.classes[0] ? OPEN.en : c, x])), also_in_hansen_pct: k.hansen_pct };
      if (late) data.note = "Losses that show up only in summer 2026 are not counted yet: a loss needs two summers in a row.";
      if (base) data.note = BASE.en;
      if (/Airport/.test(s.name)) data.context = AIRPORT.en;

      const say = (l) => {
        const tr = l === "tr", out = [];
        if (late) out.push(tr ? "İlk kez 2026 yazında görülen kayıplar henüz sayılmıyor, çünkü bir kaybın art arda iki yaz görülmesi gerekiyor." : "Losses first seen in summer 2026 are not counted yet, because a loss has to show in two summers in a row.");
        if (base) out.push(BASE[l]);
        const when = () => top.length && top[0][1] >= 0.5 && a !== b && out.push(tr
          ? `En çok kayıp ${inYearTr(top[0][0])} (${ha(top[0][1], l)})${top[1] && top[1][1] >= 0.5 ? `, ardından ${inYearTr(top[1][0])} (${ha(top[1][1], l)})` : ""} yaşandı.`
          : `The peak was ${top[0][0]} (${ha(top[0][1], l)})${top[1] && top[1][1] >= 0.5 ? `, followed by ${top[1][0]} (${ha(top[1][1], l)})` : ""}.`);
        const stands = () => sum(s.to) >= 0.5 && out.push(tr ? `Kayıp alanlarında 2026 yazında ${whatStands(k ? k.loss_to : s.to, l)} bulunuyor.` : `In 2026 the lost land is ${whatStands(k ? k.loss_to : s.to, l)}.`);
        if (short) { // the card draws the years and what stands there now
          const pct = (100 * Math.min(v, tree)) / (tree || 1), all = (100 * v) / D.annual.loss_total_ha, d = (x) => (x < 10 ? 1 : 0), own = s.kind === "area", size = km2(s.km2, l), H = (x) => near(s, l) + ha(x, l);
          const S = own ? (tr ? `Seçilen alanda (${size})` : `In the selected area (${size}),`) : tr ? "Seçilen alan ilin tamamını kapsıyor. İstanbul genelinde" : "The selected area covers the whole province. In Istanbul,", prov = own && all >= 0.05;
          if (tree < 0.5) out.push(tr ? `${S} 2013 yazında ormanlık alan yoktu; bu yüzden sayılacak bir orman kaybı da yok.` : `${S} there was no tree cover in summer 2013, so there is no loss to count.`);
          else if (v < 0.5) out.push(tr ? `${S} 2013 yazında ${H(tree)} ormanlık alan vardı; 2014-2025 arasında kalıcı bir orman kaybı saptanmadı.` : `${S} ${H(tree)} was tree cover in summer 2013, and no permanent loss was found between 2014 and 2025.`);
          else out.push(tr ? `${S} 2014-2025 arasında ${H(v)} kalıcı orman kaybı saptandı; bu, 2013'teki ormanlık alanın ${pcs(pct, d(pct))}${prov ? `, il genelindeki kaybın ${pcs(all, d(all))}` : ""}.${top[0][1] >= 1 ? ` En çok kayıp ${inYearTr(top[0][0])} (${ha(top[0][1], l)}) yaşandı.` : ""}`
            : `${S} ${H(v)} of tree cover was permanently lost between 2014 and 2025: ${pc(pct, l, d(pct))} of its 2013 tree cover${prov ? ` and ${pc(all, l, d(all))} of the loss in the province` : ""}.${top[0][1] >= 1 ? ` The peak year was ${top[0][0]} (${ha(top[0][1], l)}).` : ""}`);
        } else if (full) {
          const own = s.kind === "area", H = (x) => near(s, l) + ha(x, l), S = own ? "Burada" : subject(s, l), In = own ? "" : `${inside(s)} `, it = own ? " of it" : "";
          const pct = (100 * Math.min(v, tree)) / (tree || 1), all = (100 * v) / D.annual.loss_total_ha, back = (100 * s.regrown) / (s.disturbed || 1), d = (x) => (x < 10 ? 1 : 0);
          if (own) {
            const D3 = s.districts, some = s.land + s.rim < 0.97 * s.km2;
            out.push(tr ? `Seçilen alan ${km2(s.km2, l)}${D3.length ? `, ${listOf(D3, l)} ${D3.length > 1 ? "ilçelerinde" : "ilçesinde"}` : ""}${some ? `; bunun ${km2(s.land, l)}'si haritalanan kara, kalanı deniz ya da il dışı` : ""}.`
              : `The selected area covers ${km2(s.km2, l)}${D3.length ? ` in ${listOf(D3, l)}` : ""}${some ? `; ${km2(s.land, l)} of it is mapped land, the rest sea or outside the province` : ""}.`);
          } else if (s.km2) out.push(tr ? "Seçilen alan İstanbul ilinin tamamını kapsıyor." : "The selected area covers the whole of Istanbul province.");
          if (tree < 0.5) out.push(tr ? `${S} 2013 yazında ormanlık alan yoktu; bu yüzden sayılacak bir orman kaybı da yok.` : cap(`${In}there was no tree cover in summer 2013, so there is no loss to count.`, l));
          else if (v < 0.5) out.push(tr ? `${S} 2013 yazında ${H(tree)} ormanlık alan vardı; 2014-2025 arasında kalıcı bir orman kaybı saptanmadı.` : cap(`${In}${H(tree)}${it} was tree cover in summer 2013, and no permanent loss was found between 2014 and 2025.`, l));
          else {
            out.push(tr ? `${S} 2013 yazında ${H(tree)} ormanlık alan vardı; 2014-2025 arasında bunun ${near(s, l)}${has(v)} (${pc(pct, l, d(pct))}) kalıcı olarak kaybedildi.` : cap(`${In}${H(tree)}${it} was tree cover in summer 2013, and ${H(v)} of that (${pc(pct, l, d(pct))}) was permanently lost between 2014 and 2025.`, l));
            if (s.kind !== "province" && all >= 0.05) out.push(tr ? `Bu, il genelindeki kaybın ${pcs(all, d(all))}.` : `That is ${pc(all, l, d(all))} of the loss in the whole province.`);
            when();
            if (v >= 5) stands();
            if (s.disturbed >= 5) out.push(tr ? (back < 0.5 ? "En az bir kez ağaçsız kalan yerlerin neredeyse tamamı 2026'da hâlâ ağaçsız." : `En az bir kez ağaçsız kalan alanın ${pcs(back, 0)} 2026'da yeniden ormanlık.`)
              : back < 0.5 ? "Almost none of the land cleared at least once is tree cover again in 2026." : `Of the land cleared at least once, ${pc(back, l, 0)} is tree cover again in 2026.`);
          }
        } else if (v < 0.5 && focus !== "tree_area" && focus !== "regrowth") out.push(none(s, a, b, l));
        else if (focus === "tree_area") {
          if (s.kind !== "province" && (between(from_year) || between(to_year))) out.push(ENDS[l]);
          out.push(tr ? `${subject(s, l)}ki ormanlık alan 2013 yazında ${near(s, l)}${ha(tree, l)}, 2026 yazında ${near(s, l)}${ha(s.now[0], l)} olarak ölçüldü.` : around(s)
            ? `${subject(s, l)} the map classifies ${near(s, l)}${ha(tree, l)} as tree cover in summer 2013 and ${near(s, l)}${ha(s.now[0], l)} in summer 2026.` : `${subject(s, l)} had ${ha(tree, l)} of tree cover in summer 2013 and ${ha(s.now[0], l)} in summer 2026.`);
          out.push(tr ? `Tek bir yazın değeri, görüntü tarihine ve bulutlara bağlı olarak %10 kadar değişebilir; bu yüzden aradaki fark tek başına artış ya da azalış anlamına gelmez. Aynı dönemdeki kalıcı orman kaybı ${ha(s.loss, l)}.`
            : `The area of a single summer differs by up to about 10% with image date and cloud, so the difference is not proof of growth. Permanent loss in the same period is ${ha(s.loss, l)}.`);
        } else if (focus === "regrowth") {
          out.push(tr ? `${subject(s, l)} 2014-2025 arasında ${near(s, l)}${ha(s.disturbed, l)} alan en az bir kez ağaçsız kaldı; bunun ${has(s.regrown)} (${pc((100 * s.regrown) / (s.disturbed || 1), l, 0)}) 2026'da yeniden ormanlık.`
            : `${inside(s, "")} ${near(s, l)}${ha(s.disturbed, l)} was cleared at least once between 2014 and 2025, and ${ha(s.regrown, l)} of it (${pc((100 * s.regrown) / (s.disturbed || 1), l, 0)}) is tree cover again in 2026.`);
          out.push(tr ? `Kalıcı kayıp sayılan alan ${ha(s.loss, l)}.` : `Permanent loss counts ${ha(s.loss, l)}.`);
        } else if (focus === "cause") {
          out.push(tr ? "Harita neyin ne zaman değiştiğini gösterir, nedenini göstermez." : "The map shows what changed and when, not why.");
          if (sum(s.to) >= 0.5) out.push(tr ? `${subject(s, l)} ${period(FIRST, LAST, l)} kaybedilen ${ha(s.loss, l)} ormanlık alanın yerinde 2026 yazında ${whatStands(s.to, l)} bulunuyor.` : `${inside(s, "")} ${ha(s.loss, l)} was lost ${period(FIRST, LAST, l)}; in 2026 that land is ${whatStands(s.to, l)}.`);
          when();
          if (/Airport/.test(s.name) || s.kind === "province") out.push(s.kind === "province" ? (tr ? "Tek parça hâlindeki en büyük kayıp alanı İstanbul Havalimanı'nda (2.860 ha)." : "The largest single patch is at Istanbul Airport (2,860 ha).").replace(/2[.,]860/, num(D.hotspots.features[0].properties.area_ha, l)) : AIRPORT[l]);
        } else if (focus === "to") {
          out.push(`${lostHere(s, s.loss, FIRST, LAST, l)}.`);
          const to = s.to, x = land_class && to[land_class];
          if (x != null) out.push(tr ? `Bunun ${has(x)} (${pc((100 * x) / (sum(to) || 1), l, 0)}) 2026'da ${nowIs(land_class, l)}.` : `Of that, ${ha(x, l)} (${pc((100 * x) / (sum(to) || 1), l, 0)}) is ${nowIs(land_class, l)} in 2026.`);
          else stands();
        } else if (focus === "when" && a !== b) {
          when();
          if (!out.length) out.push(tr ? `Toplam ${ha(v, l)} kayıp yıllara dağılıyor; hiçbir yılda 1 hektara ulaşmıyor.` : `The ${ha(v, l)} of loss is spread over the years and never reaches 1 ha in one of them.`);
          out[0] = tr ? `${subject(s, l)} ${out[0].charAt(0).toLocaleLowerCase("tr")}${out[0].slice(1)}` : `${inside(s)} ${out[0].charAt(0).toLowerCase()}${out[0].slice(1)}`;
          if (b - a >= 3 && low[1] >= 0.5) out.push(tr ? `En az kayıp ${inYearTr(low[0])} görüldü (${ha(low[1], l)}).` : `The quietest year was ${low[0]} (${ha(low[1], l)}).`);
        } else if (k && !part) {
          out.push(tr ? `${nm(s.name, l)} çevresinde tek parça hâlinde ${ha(k.area_ha, l)} orman kaybı saptandı${k.rank === 1 ? "; bu, ildeki en büyük kayıp alanı" : ""}. Kaybın çoğu ${k.loss_years.split(", ").sort().join(" ve ")} yıllarında gerçekleşti.`
            : `The continuous cleared patch at ${s.name} covers ${ha(k.area_ha, l)}${k.rank === 1 ? ", the largest in the province" : ""}. Most of it was lost in ${k.loss_years.split(", ").sort().join(" and ")}.`);
          stands();
        } else {
          out.push(`${lostHere(s, v, a, b, l)}${share != null && !part && !around(s) ? (tr ? `; bu, 2013'teki ormanlık alanın ${pcs(share)}` : `, ${pc(share, l)} of its 2013 tree cover`) : ""}.`);
          if (part && a === b && !around(s)) out.push(tr ? `2014-2025 arasındaki yıllık ortalama ${ha(s.loss / (LAST - FIRST + 1), l)}.` : `The yearly average for 2014 to 2025 is ${ha(s.loss / (LAST - FIRST + 1), l)}.`);
          when();
          if (!part) out.push(tr ? `Hansen haritası aynı dönem için ${ha(s.hansen, l)} kayıp gösteriyor.` : `Hansen maps ${ha(s.hansen, l)} for the same years.`);
        }
        return out.join(" ");
      };
      const aloud = (l) => {
        const tr = l === "tr", S = where(s, l), H = (x) => [where(s, l, { about: true }), haRow(x, l)], years = part && yearsRow(a, b, l), best = top.length && top[0][1] >= (short ? 1 : 0.5) && a !== b ? top[0][0] : null;
        const now = Object.entries(s.to).filter(([, x]) => x >= 0.5).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([c]) => nowIs(c, l)), gone = tr ? "kalıcı olarak kaybedildi" : "was permanently lost";
        const end = best ? [gone + ";", tr ? `en çok da ${inYearTr(best)}.` : `the worst year was ${best}.`] : gone + ".", back = (100 * s.regrown) / (s.disturbed || 1);
        const stands = now.length && (tr ? ["kayıp alanlarında şimdi en çok", now.length > 1 ? [now[0] + ",", "ardından", now[1]] : now[0], "var."] : ["the lost land is now mostly", now.length > 1 ? [now[0] + ",", `then ${now[1]}.`] : now[0] + "."]);
        if (late || base || k) return brief(say(l));
        if (focus === "tree_area") return tr ? chain("2026 yazında", H(s.now[0]), "var.") : chain(H(s.now[0]), "was mapped in summer 2026.");
        if (focus === "regrowth") return s.disturbed < 0.5 ? chain(S, tr ? "ağaçsız kalan bir yer saptanmadı." : "no cleared land was found.")
          : chain(H(s.disturbed), tr ? "en az bir kez ağaçsız kaldı;" : "was cleared at least once;", back < 0.5 ? (tr ? "bu yerlerin neredeyse tamamı hâlâ ağaçsız." : "almost none of it is tree cover again.") : tr ? ["bunun", pcRow(back, l, 0, true), "yeniden ormanlık."] : [pcRow(back, l, 0), "of it is tree cover again."]);
        if (tree < 0.5 && (full || short)) return chain(S, tr ? "2013 yazında ormanlık alan yoktu; bu yüzden sayılacak bir orman kaybı da yok." : "there was no tree cover in summer 2013, so there is no loss to count.");
        if (v < 0.5) return chain(years, S, tr ? "kalıcı bir orman kaybı saptanmadı." : "no permanent tree loss was found.");
        if (focus === "to" && now.length) {
          const x = land_class && s.to[land_class], q = (100 * x) / (sum(s.to) || 1);
          return x != null && q >= 0.5 ? chain(tr ? ["kayıp alanlarının", pcRow(q, l, 0, true), "şimdi"] : [pcRow(q, l, 0), "of the lost land is now"], nowIs(land_class, l) + ".") : chain(stands);
        }
        if (focus === "cause") return chain(tr ? "Harita kaybın nedenini göstermiyor." : "The map does not show why.", stands, /Airport/.test(s.name) && AIRPORT[l]);
        if (focus === "when" && best) return tr ? chain(years, S, `en çok kayıp ${inYearTr(best)} yaşandı;`, "o yıl", haRow(top[0][1], l), "kaybedildi.", top[1] && top[1][1] >= 0.5 && `ardından ${top[1][0]} geliyor.`)
          : chain(years, S, `the worst year was ${best}.`, "that year,", haRow(top[0][1], l), "was lost.", top[1] && top[1][1] >= 0.5 && `next comes ${top[1][0]}.`);
        if (full || short) { const p = (100 * Math.min(v, tree)) / tree, x = pcRow(p, l, p < 10 ? 1 : 0, true); return chain(H(v), tr ? ["yani 2013'teki ormanlık alanın", x] : ["that is", x, "of the 2013 tree cover,"], end); }
        return chain(years, H(v), end);
      };
      const card = v < 0.5 && focus !== "regrowth" ? null : full || short ? { type: "area", byYear: s.byYear, from: a, to: b, stands: s.to, disturbed: s.disturbed, regrown: s.regrown }
        : focus === "to" || focus === "cause" ? { type: "to", to: s.to }
        : focus === "regrowth" ? { type: "regrowth", disturbed: s.disturbed, regrown: s.regrown }
        : focus === "tree_area" ? null : { type: "years", byYear: k ? k.by_year : s.byYear, from: a, to: b };
      return { data, say, aloud, card, view: { ...(k ? s.patchView : s.view), layer: "loss", year: part ? b : 2026 }, place: p,
        chips: (l) => full || short ? (l === "tr" ? [s.kind !== "province" && v >= 0.5 ? "Burayı il geneliyle karşılaştır" : "Arazi örtüsü nasıl değişti?", "2013 ile 2026'yı yan yana göster"] : [s.kind !== "province" && v >= 0.5 ? "Compare it with the whole province" : "How did the land cover change?", "Show 2013 and 2026 side by side"]) : (l === "tr"
          ? [focus !== "when" && "En çok kayıp hangi yıl oldu?", focus !== "to" && focus !== "cause" && "Yerinde şimdi ne var?", focus !== "regrowth" && "Ağaçlar yeniden büyüdü mü?"]
          : [focus !== "when" && "Which year was the worst?", focus !== "to" && focus !== "cause" && "What stands there now?", focus !== "regrowth" && "Did the trees grow back?"]).filter(Boolean).slice(0, 2)
          .concat(p ? [] : [l === "tr" ? "En çok orman kaybeden ilçeler" : "Districts that lost the most"]) };
    },

    /* Districts or single patches, by area or by share of their 2013 tree cover */
    async rank_loss({ what = "districts", by = "area", order = "most", place, from_year, to_year, count = 5 }) {
      const side = typeof place === "string" ? pick(place) : place, half = side && side.kind === "side" ? side : null;
      const [a, b] = lossYears(from_year, to_year), n = Math.min(10, Math.max(3, count));
      if (what === "patches" && a === FIRST && b === LAST) {
        const rows = D.hotspots.features.slice(0, n).map((f) => f.properties);
        return { data: { ranking: "largest continuous loss patches, 2014-2025", rows: rows.map((p) => ({ rank: p.rank, name: p.name, district: p.district, area_ha: p.area_ha, main_loss_years: p.loss_years })) },
          say: (l) => (l === "tr" ? `Tek parça hâlindeki en büyük kayıp alanı ${nm(rows[0].name, l)} çevresinde: ${ha(rows[0].area_ha, l)}. Onu ${nm(rows[1].name, l)} (${ha(rows[1].area_ha, l)}) ve ${nm(rows[2].name, l)} (${ha(rows[2].area_ha, l)}) izliyor.`
            : `The largest continuous patch is at ${rows[0].name}: ${ha(rows[0].area_ha, l)}. Next come ${rows[1].name} (${ha(rows[1].area_ha, l)}) and ${rows[2].name} (${ha(rows[2].area_ha, l)}).`),
          card: { type: "rank", unit: "ha", rows: rows.map((p) => ({ name: p.name, note: p.loss_years, value: p.area_ha, hotspot: p.rank })) },
          view: { fit: [27.97, 40.79, 29.96, 41.59], select: null, layer: "loss", year: 2026 }, place: { ...rows[0], kind: "hotspot" }, chips: (l) => (l === "tr" ? ["En çok orman kaybeden ilçeler", "Havalimanında ormanın yerine ne geldi?"] : ["Districts that lost the most", "What replaced the forest at the airport?"]) };
      }
      const MIN = 500, part = a > FIRST || b < LAST, val = (d) => (part ? sum(within(d.by_year, a, b)) : d.loss_ha), share = (d) => (part ? (100 * val(d)) / d.tree_2013_ha : d.loss_pct_of_2013_tree);
      const pool = (half ? half.members : D.annual.districts).filter((d) => (by === "share" || order === "least" ? d.tree_2013_ha >= MIN : true));
      const f = by === "share" ? share : val, rows = pool.slice().sort((x, y) => (order === "least" ? f(x) - f(y) : f(y) - f(x))).slice(0, n), own = standing(side, pool, f);
      const limited = by === "share" || order === "least", show = (d, l) => (by === "share" ? pc(share(d), l) : ha(val(d), l));
      return { data: { ranking: `districts${half ? ` on the ${half.name}` : ""} with the ${order} permanent loss by ${by === "share" ? "share of their 2013 tree cover" : "area"}, ${a}-${b}`, ...(limited ? { only_districts_with_at_least_ha_of_tree_cover_in_2013: MIN } : {}),
          ...(own ? { asked_district: { district: side.name, rank_from_the_highest: own.rank || "not ranked, too little tree cover in 2013", of: pool.length, loss_ha: Math.round(val(own.d)), share_pct: +share(own.d).toFixed(1) } } : {}),
          rows: rows.map((d, i) => ({ rank: i + 1, district: d.district, loss_ha: Math.round(val(d)), share_pct: +share(d).toFixed(1) })) },
        say: (l) => {
          const [x, y, z] = rows, tr = l === "tr", least = order === "least";
          const head = tr ? `${half ? `${nm(half.name, l)}'nda ` : ""}${by === "share" ? "2013'teki ormanlık alana oranla " : ""}${period(a, b, l)} ${least ? "en az" : "en çok"} kayıp ${x.district} ilçesinde (${show(x, l)}); ardından ${y.district} (${show(y, l)}) ve ${z.district} (${show(z, l)}) geliyor.`
            : `${half ? `On the ${half.name}, ` : ""}${x.district} lost the ${least ? "least" : "most"} ${by === "share" ? "relative to its 2013 tree cover " : ""}${period(a, b, l)} (${show(x, l)}), followed by ${y.district} (${show(y, l)}) and ${z.district} (${show(z, l)}).`;
          return standingText(own, side, show, by === "share" ? { tr: "kaybın 2013'teki ormanlık alana oranına göre", en: "by the share of its 2013 tree cover lost" } : { tr: "kaybedilen alana göre", en: "by area lost" }, l, !least) + cap(head.replace(/ {2,}/g, " "), l) + (limited ? (tr ? ` Yalnızca 2013'te en az ${MIN} ha ormanlık alanı olan ${pool.length} ilçe karşılaştırıldı.` : ` Only the ${pool.length} districts with at least ${MIN} ha of tree cover in 2013 are compared.`) : "");
        },
        aloud: (l) => {
          const tr = l === "tr", least = order === "least", x = rows[0], amount = by === "share" ? [tr ? "burada 2013'teki ormanlık alanın" : "where", pcRow(share(x), l, 1, true), !tr && "of the 2013 tree cover"] : [tr ? "burada" : "where", haRow(val(x), l)];
          return own && (own.rank !== 1 || least) ? standingRow(own, side, by === "share" ? { tr: "kaybın 2013'teki ormanlık alana oranına göre", en: "by the share of its 2013 tree cover lost" } : { tr: "kaybedilen alana göre", en: "by area lost" }, l)
            : chain(part && yearsRow(a, b, l), half && where({ kind: "side", name: half.name }, l), by === "share" && (tr ? "oran olarak" : "by share,"), tr ? `en ${least ? "az" : "çok"} kayıp` : `the ${least ? "smallest" : "largest"} loss is in`, tr ? `${x.district} ilçesinde,` : `${x.district},`, amount, tr ? "kalıcı olarak kaybedildi;" : "was permanently lost;", nextRow(rows, l));
        },
        card: { type: "rank", unit: by === "share" ? "%" : "ha", rows: rows.map((d) => ({ name: d.district, note: by === "share" ? Math.round(val(d)) : +share(d).toFixed(1), noteUnit: by === "share" ? "ha" : "%", value: f(d), district: d.district })) },
        view: { fit: box([...rows, ...(own ? [own.d] : [])].map((d) => districtBox(d.district))), select: { kind: "district", id: [...new Set([...rows, ...(own ? [own.d] : [])].map((d) => d.district))] }, layer: "loss", year: part ? b : 2026 }, place: own ? side : districtPlace(rows[0].district),
        chips: (l) => (l === "tr" ? [by === "share" ? "Alan olarak en çok hangi ilçeler kaybetti?" : "Oran olarak en çok hangi ilçeler kaybetti?", `${rows[0].district} ilçesinde en çok kayıp hangi yıl oldu?`]
          : [by === "share" ? "Which districts lost the most by area?" : "Which districts lost the largest share?", `Which year was the worst in ${rows[0].district}?`]) };
    },

    /* Districts by the tree cover they have in 2026 */
    async rank_tree_cover({ by = "area", order = "most", place, count = 5 }) {
      const side = typeof place === "string" ? pick(place) : place, half = side && side.kind === "side" ? side : null, n = Math.min(10, Math.max(3, count));
      const tree = (d) => d.classes_2026[0], share = (d) => (100 * tree(d)) / sum(d.classes_2026), f = by === "share" ? share : tree;
      const pool = half ? half.members : D.annual.districts, rows = pool.slice().sort((x, y) => (order === "least" ? f(x) - f(y) : f(y) - f(x))).slice(0, n), own = standing(side, pool, f);
      return { data: { ranking: `districts${half ? ` on the ${half.name}` : ""} with the ${order} tree cover in summer 2026 by ${by === "share" ? "share of their land" : "area"}`, ...(own ? { asked_district: { district: side.name, rank_from_the_highest: own.rank, of: pool.length, tree_cover_2026_ha: Math.round(tree(own.d)), share_of_district_pct: +share(own.d).toFixed(1) } } : {}), rows: rows.map((d, i) => ({ rank: i + 1, district: d.district, tree_cover_2026_ha: Math.round(tree(d)), share_of_district_pct: +share(d).toFixed(1) })) },
        say: (l) => {
          const show = (d) => `${ha(tree(d), l)}, ${pc(share(d), l, 0)}`, [x, y, z] = rows, least = order === "least";
          return standingText(own, side, show, by === "share" ? { tr: "ormanlık alanın yüzölçümüne oranına göre", en: "by tree cover for its size" } : { tr: "ormanlık alan büyüklüğüne göre", en: "by area of tree cover" }, l, !least) + cap(l === "tr" ? `${half ? `${nm(half.name, l)}'nda ` : ""}2026 yazında ${by === "share" ? "yüzölçümüne oranla " : ""}en ${least ? "az" : "çok"} ormanlık alan ${x.district} ilçesinde (${show(x)}); ardından ${y.district} (${show(y)}) ve ${z.district} (${show(z)}) geliyor.`
            : `${half ? `on the ${half.name}, ` : ""}${x.district} has the ${least ? "least" : "most"} tree cover ${by === "share" ? "for its size " : ""}in summer 2026 (${show(x)}), followed by ${y.district} (${show(y)}) and ${z.district} (${show(z)}).`, l);
        },
        aloud: (l) => {
          const tr = l === "tr", least = order === "least", x = rows[0];
          return own && (own.rank !== 1 || least) ? standingRow(own, side, by === "share" ? { tr: "ormanlık alanın yüzölçümüne oranına göre", en: "by tree cover for its size" } : { tr: "ormanlık alan büyüklüğüne göre", en: "by area of tree cover" }, l)
            : chain(half && where({ kind: "side", name: half.name }, l), by === "share" && (tr ? "yüzölçümüne oranla" : "for its size,"), tr ? `en ${least ? "az" : "çok"} ormanlık alan` : `the ${least ? "least" : "most"} tree cover is in`, tr ? `${x.district} ilçesinde,` : `${x.district},`,
              by === "share" ? [tr ? "burada ilçenin" : "where", pcRow(share(x), l, 0, true), tr ? "ormanlık alan;" : "of the district is tree cover;"] : [tr ? "burada" : "where", haRow(tree(x), l), tr ? "var;" : "was mapped in summer 2026;"], nextRow(rows, l));
        },
        card: { type: "rank", land: true, unit: by === "share" ? "%" : "ha", rows: rows.map((d) => ({ name: d.district, note: by === "share" ? Math.round(tree(d)) : +share(d).toFixed(0), noteUnit: by === "share" ? "ha" : "%", value: f(d), district: d.district })) },
        view: { fit: box(rows.map((d) => districtBox(d.district))), select: { kind: "district", id: rows.map((d) => d.district) }, layer: "landcover", year: 2026 }, place: districtPlace(rows[0].district),
        chips: (l) => (l === "tr" ? ["En çok orman kaybeden ilçeler", "Ağaçlar yeniden büyüdü mü?"] : ["Districts that lost the most", "Did the trees grow back?"]) };
    },

    /* Two to four places */
    async compare_places({ places, from_year, to_year, focus }) {
      const ps = (places || []).slice(0, 4).map((x) => { const p = typeof x === "string" ? pick(x) : x; return p === undefined ? PROVINCE : p; }), miss = ps.findIndex((p) => !p);
      if (miss >= 0 || ps.length < 2) return noPlace(miss >= 0 ? places[miss] : "");
      const S = await Promise.all(ps.map(statsOf)), out = S.findIndex((x) => !x);
      if (out >= 0) return noData(ps[out]);
      const [a, b] = lossYears(from_year, to_year), part = a > FIRST || b < LAST;
      const v = S.map((s) => (part ? sum(within(s.byYear, a, b)) : s.loss)), sh = S.map((s, i) => (!part && s.share != null ? s.share : s.first[0] >= 1 ? (100 * v[i]) / s.first[0] : 0)), rank = v.map((_, i) => i).sort((x, y) => v[y] - v[x]);
      const [hi, lo] = rank, ratio = v[lo] >= 0.5 ? v[hi] / v[lo] : null, own = S.filter((s) => s.kind !== "province");
      const label = (s, l) => (s.kind === "area" ? (l === "tr" ? "seçilen alan" : "the selected area") : s.kind === "province" ? (l === "tr" ? "il geneli" : "the whole province") : l === "tr" ? nm(s.name, l) : the(s.name)) + (s.kind === "circle" ? (l === "tr" ? ` (${s.km} km çevresi)` : ` (${s.km} km around)`) : s.kind === "corridor" ? (l === "tr" ? ` (iki yanda ${s.width} m)` : ` (${s.width} m on each side)`) : "");
      return { data: { years: `${a}-${b}`, places: S.map((s, i) => ({ place: label(s, "en"), permanent_loss_ha: Math.round(v[i]), share_of_2013_tree_cover_pct: +sh[i].toFixed(1), peak_year: (topYears(within(s.byYear, a, b))[0] || [])[0],
          cleared_at_least_once_ha: Math.round(s.disturbed), regrown_pct: s.disturbed ? Math.round((100 * s.regrown) / s.disturbed) : null })), ...(S.length === 2 && ratio ? { ratio: +ratio.toFixed(1) } : {}) },
        say: (l) => {
          if (focus === "regrowth" || focus === "tree_area") {
            const back = focus === "regrowth", w = S.map((s) => (back ? (s.disturbed ? (100 * s.regrown) / s.disturbed : 0) : s.now[0])), list = rank.slice().sort((x, y) => w[y] - w[x]).map((i) => `${label(S[i], l)} ${back ? `${pc(w[i], l, 0)} (${ha(S[i].regrown, l)})` : ha(w[i], l)}`).join(", ");
            return l === "tr" ? (back ? `2014-2025 arasında en az bir kez ağaçsız kalan alanın 2026'da yeniden ormanlık olan bölümü: ${list}.` : `2026 yazındaki ormanlık alan: ${list}.`) : back ? `Share of the area cleared at least once between 2014 and 2025 that is tree cover again in 2026: ${list}.` : `Tree cover in summer 2026: ${list}.`;
          }
          const tr = l === "tr", kind = (i) => `${near(S[i], l)}${ha(v[i], l)} (${pc(sh[i], l)})`, more = S.length === 2 && ratio && ratio >= 1.05, all = S.length === 2 ? S.findIndex((s) => s.kind === "province") : -1;
          if (all >= 0) { // one place against the province: only shares can be compared
            const o = 1 - all, s = S[o], q = (100 * v[o]) / (v[all] || 1), d = (x) => (x < 10 ? 1 : 0), best = (i) => (topYears(within(S[i].byYear, a, b))[0] || [])[0];
            if (v[o] < 0.5) return `${none(s, a, b, l)} ${tr ? `İl genelinde bu dönemde 2013'teki ormanlık alanın ${pcs(sh[all])} kaybedildi.` : `In the whole province ${pc(sh[all], l)} of the 2013 tree cover was lost in that time.`}`;
            return tr ? `${subject(s, l)} ${period(a, b, l)} 2013'teki ormanlık alanın ${pcs(sh[o])} kalıcı olarak kaybedildi; il genelinde bu oran ${pc(sh[all], l)}.${q >= 0.05 ? ` İl genelindeki kaybın ${pcs(q, d(q))} burada gerçekleşti.` : ""}${a !== b ? (best(o) === best(all) ? ` En çok kayıp ikisinde de ${inYearTr(best(o))} yaşandı.` : ` En çok kayıp burada ${inYearTr(best(o))}, il genelinde ${inYearTr(best(all))} yaşandı.`) : ""}`
              : `${inside(s)} ${pc(sh[o], l)} of the 2013 tree cover was permanently lost ${period(a, b, l)}; in the whole province it was ${pc(sh[all], l)}.${q >= 0.05 ? ` ${pc(q, l, d(q))} of the loss in the province lies here.` : ""}${a !== b ? (best(o) === best(all) ? ` The peak year was ${best(o)} in both.` : ` The peak year was ${best(o)} here and ${best(all)} in the province.`) : ""}`;
          }
          return tr ? `${period(a, b, l)}ki kalıcı kayıp: ${rank.map((i) => `${label(S[i], l)} ${kind(i)}`).join(", ")}. ${more ? `Alan olarak ilki ikincinin ${num(ratio, l, 1)} katı. ` : ""}Yüzdeler 2013'teki ormanlık alana oranı gösteriyor.`
            : `${S.length === 2 ? `${cap(label(S[hi], l), l)} permanently lost ${kind(hi)} ${period(a, b, l)}, ${label(S[lo], l)} ${kind(lo)}` : `Permanent loss ${period(a, b, l)}: ${rank.map((i) => `${label(S[i], l)} ${kind(i)}`).join(", ")}`}. ${more ? `By area that is ${num(ratio, l, 1)} times as much. ` : ""}Percentages are shares of the 2013 tree cover.`;
        },
        aloud: (l) => {
          const tr = l === "tr", years = part && yearsRow(a, b, l), all = S.length === 2 ? S.findIndex((s) => s.kind === "province") : -1, back = (s) => (s.disturbed ? (100 * s.regrown) / s.disturbed : 0), tree = (s) => s.now[0];
          const each = (f, list = rank) => list.map((i, k) => f(S[i], v[i], !k, k === list.length - 1)), by = (f) => rank.slice().sort((x, y) => f(S[y]) - f(S[x]));
          if (focus === "regrowth") return tr ? chain(each((s, _, first, last) => [where(s, l, { ise: last }), first && "ağaçsız kalan alanın", pcRow(back(s), l, 0, true)], by(back)), "yeniden ormanlık.") : chain(each((s, _, first, last) => [where(s, l), pcRow(back(s), l, 0), `of the cleared land is tree cover again${last ? "." : ";"}`], by(back)));
          if (focus === "tree_area") return tr ? chain("2026 yazında", each((s, _, first, last) => [where(s, l, { ise: last, about: true }), haRow(tree(s), l)], by(tree)), "var.") : chain(each((s, _, first, last) => [where(s, l, { about: true }), haRow(tree(s), l), `was mapped in summer 2026${last ? "." : ";"}`], by(tree)));
          if (all >= 0) { // against the province: shares
            const o = 1 - all, of = tr ? "2013'teki ormanlık alanın" : "of the 2013 tree cover", p = (i) => pcRow(sh[i], l, 1, true), here = where(S[o], l);
            if (v[o] < 0.5) return tr ? chain(years, here, "kalıcı bir orman kaybı saptanmadı;", "il genelinde ise", of, p(all), "kaybedildi.") : chain(years, here, "no permanent tree loss was found;", "in the whole province,", p(all), of, "was lost.");
            return tr ? chain(years, here, of, p(o), "kalıcı olarak kaybedildi;", "il genelinde ise", p(all), "kaybedildi.") : chain(years, here, p(o), of, "was permanently lost;", "in the whole province,", p(all), "was lost.");
          }
          return tr ? chain(years, each((s, x, first, last) => [where(s, l, { ise: last, about: true }), haRow(x, l)]), "kalıcı olarak kaybedildi.") : chain(years, each((s, x, first, last) => [where(s, l, { about: true }), haRow(x, l), `${first ? "was permanently lost" : "was lost"}${last ? "." : ";"}`]));
        },
        places: ps.filter((p) => p !== PROVINCE), card: own.length > 1 ? { type: "pair", rows: S.map((s, i) => ({ name: s.name, byYear: within(s.byYear, a, b), value: v[i], share: sh[i] })), from: a, to: b } : own.length && sum(own[0].byYear) >= 0.5 ? { type: "years", byYear: own[0].byYear, from: a, to: b } : null,
        view: { fit: box((own.length ? own : S).map((s) => s.view.fit)), select: own.length && own.every((s) => s.kind === "district") ? { kind: "district", id: own.map((s) => s.name) } : (own.find((s) => s.kind === "area") || { view: { select: null } }).view.select, layer: "loss", year: part ? b : 2026 },
        chips: (l) => (l === "tr" ? ["En çok orman kaybeden ilçeler", "Ağaçlar yeniden büyüdü mü?"] : ["Districts that lost the most", "Did the trees grow back?"]) };
    },

    /* Area of the land-cover classes in two summers */
    async land_cover({ place, land_class, from_year, to_year }) {
      const p = typeof place === "string" ? pick(place) : place;
      if (p === null) return noPlace(place);
      const s = await statsOf(p);
      if (!s) return noData(p);
      const wide = !p, y0 = wide && from_year ? Math.max(2013, Math.min(2026, from_year)) : 2013, y1 = wide && to_year && to_year !== y0 ? Math.max(2013, Math.min(2026, to_year)) : 2026;
      const at = (y) => (wide ? Object.values(D.annual.years.find((r) => r.year === y).classes) : y === 2013 ? s.first : s.now), A0 = at(y0), A1 = at(y1);
      const i = Math.max(-1, D.meta.classes.findIndex((c) => c === land_class)), row = (k) => ({ class: D.meta.classes[k], [`ha_${y0}`]: Math.round(A0[k]), [`ha_${y1}`]: Math.round(A1[k]), change_pct: A0[k] >= 1 ? +((100 * (A1[k] - A0[k])) / A0[k]).toFixed(1) : null });
      const one = (k, l) => { const d = k && A0[k] >= 1 ? (100 * (A1[k] - A0[k])) / A0[k] : null, sign = d == null ? "" : l === "tr" ? ` (${pc(Math.abs(d), l)} ${d >= 0 ? "artış" : "azalış"})` : ` (${d >= 0 ? "+" : "-"}${pc(Math.abs(d), l)})`; return l === "tr" ? `${CLASS.tr[k]} ${inYearTr(y0)} ${ha(A0[k], l)}, ${inYearTr(y1)} ${ha(A1[k], l)}${sign}` : `${CLASS.en[k]} ${k ? "covered" : "was"} ${ha(A0[k], l)} in ${y0} and ${ha(A1[k], l)} in ${y1}${sign}`; };
      return { data: { place: s.kind === "province" ? "Istanbul province" : s.kind === "corridor" ? `strip of ${s.width} m on each side of the ${s.name}` : s.kind === "circle" ? `circle of ${s.km} km around ${s.name}` : s.name, classes: (i < 0 ? A0.map((_, k) => k) : [i]).map(row), note: "Class areas of single summers differ with image date, crop stage and cloud: tree cover by up to about 10%, the other classes by far more. Only permanent loss is confirmed over two summers. Bare fields are often classified as bare/mine." },
        say: (l) => `${!wide && (between(from_year) || between(to_year)) ? `${ENDS[l]} ` : ""}${l === "tr" ? subject(s, l) : inside(s, "")} ${(i < 0 ? [3, 2, 1] : [i]).map((k) => one(k, l)).join(l === "tr" ? "; " : ", ")}. `
          + (l === "tr" ? "Tek bir yazın sınıf alanları görüntü tarihine, ekin dönemine ve bulutlara bağlı olarak değişebilir: ormanlık alanda %10 kadar, diğer sınıflarda çok daha fazla. Yalnızca kalıcı kayıp art arda iki yazın görüntüsüyle doğrulanıyor." : "Class areas of single summers differ with image date, crop stage and cloud: tree cover by up to about 10%, the other classes by far more. Only permanent loss is confirmed over two summers."),
        aloud: (l) => {
          const tr = l === "tr", k = i < 0 ? 3 : i, d = (100 * (A1[k] - A0[k])) / (A0[k] || 1), what = CLASS[l][k], span = tr ? [`${inYearTr(y0)}n`, `${y1}'${["ye", "e", "ye", "e", "e", "e", "ya", "ye", "e", "a"][y1 % 10]}`] : [`from ${y0}`, `to ${y1}.`];
          if (!k) return tr ? chain(`${y1} yazında`, where(s, l, { about: true }), haRow(A1[0], l), y1 < 2026 ? "vardı." : "var.") : chain(where(s, l, { about: true }), haRow(A1[0], l), `was mapped in summer ${y1}.`);
          if (A0[k] < 1) return chain(where(s, l), what, tr ? "2013'te yok denecek kadar azdı." : "was close to zero in 2013.");
          const [how, p] = Math.abs(d) < 0.05 ? [tr ? "neredeyse hiç değişmedi." : "hardly changed"] : d >= 100 ? [tr ? "en az iki katına çıktı." : "at least doubled"] : [tr ? (d > 0 ? "arttı." : "azaldı.") : d > 0 ? "grew by" : "shrank by", pcRow(Math.abs(d), l, 1)];
          return tr ? chain(where(s, l), what, span, p, how) : chain(where(s, l), what, how, p, span);
        },
        card: { type: "classes", from: y0, to: y1, a: A0, b: A1, on: i }, view: { ...s.view, layer: "landcover", year: y1 }, place: p,
        chips: (l) => (l === "tr" ? ["2013 ile 2026'yı yan yana göster", "Kayıp alanları neye dönüştü?"] : ["Show 2013 and 2026 side by side", "What replaced the lost trees?"]) };
    },

    async read_point({ lon, lat } = {}) {
      if (lon == null) return { data: { error: "No point clicked yet. Ask the user to click the map first." },
        say: (l) => (l === "tr" ? "Önce haritada bir noktaya tıklamak ya da bir alan seçmek gerekiyor; sonucu burada görünür." : "Click a point or select an area on the map first; the result then appears here.") };
      const p = await G.pointInfo(lon, lat), known = p && p.classes.filter((c) => c != null);
      if (!known || !known.length) return { data: { error: "That point is at sea or outside Istanbul province." }, say: (l) => (l === "tr" ? "Bu nokta denizde ya da İstanbul sınırlarının dışında." : "That point is at sea or outside Istanbul province."), view: { probe: { lon, lat } } };
      const a = known[0], b = known.at(-1), y = p.clearedYear, i = y ? y - 2013 : 0, mean = (v) => { v = v.filter((x) => x != null); return v.length ? v.reduce((q, r) => q + r, 0) / v.length : null; };
      const drop = p.nbr ? mean(p.nbr.slice(Math.max(0, i - 3), i)) - mean(p.nbr.slice(i, i + 2)) : null, back = y && !p.lossYear && b === 0, d = G.districtOf(lon, lat);
      // the loss follows the NBR; the class map can show trees again (or still) where it is far below undisturbed forest
      const still = p.lossYear && b === 0, low = still && p.nbr && p.nbr.at(-1) < 0 ? -p.nbr.at(-1) : null, again = still && p.classes.slice(p.lossYear - 2013).some((c) => c);
      return { data: { district: d, class_2013: D.meta.classes[a], class_2026: D.meta.classes[b], permanent_loss_year: p.lossYear, first_cleared_year: y, tree_cover_again_in_2026: !!back, nbr_drop_at_clearing: drop && +drop.toFixed(2), hansen_loss_year: p.hansenYear },
        say: (l) => {
          const tr = l === "tr", out = [];
          if (still && a === 0) out.push(tr ? `Bu nokta${d ? ` (${d})` : ""} 2013'te ormanlıktı; kalıcı orman kaybı ${p.lossYear} yılında başlıyor.` : `This point${d ? ` in ${d}` : ""} was tree cover in 2013; its permanent loss starts in ${p.lossYear}.`);
          else out.push(a === b ? (tr ? `Bu nokta${d ? ` (${d})` : ""} haritada 2013'te de 2026'da da ${CLASS.tr[a]} olarak görünüyor.` : `This point${d ? ` in ${d}` : ""} is ${CLASS.en[a]} in both 2013 and 2026.`)
            : tr ? `Bu nokta${d ? ` (${d})` : ""} haritada 2013'te ${CLASS.tr[a]}, 2026'da ${CLASS.tr[b]} olarak görünüyor.` : `This point${d ? ` in ${d}` : ""} was ${CLASS.en[a]} in 2013 and is ${CLASS.en[b]} in 2026.`);
          if (y && a !== 0) out.push(tr ? "Kayıp hesabında her piksel çevresindeki 3 × 3 pikselin çoğunluğuna göre değerlendiriliyor; buranın çevresi 2013'te ormanlıktı." : "For the loss every pixel is judged by the majority of the 3 × 3 pixels around it, and these were tree cover in 2013.");
          if (p.lossYear && !(still && a === 0)) out.push(tr ? `Kalıcı orman kaybı ${p.lossYear} yılında başlıyor.` : `Its permanent tree loss starts in ${p.lossYear}.`);
          if (still) out.push(tr ? `Sınıf haritası burayı 2026'da ${again ? "yeniden" : "hâlâ"} ormanlık gösteriyor, ancak NBR değeri bozulmamış ormanın ${low == null ? "aralığının" : num(low, l, 2)} altında; bu yüzden burası kayıp sayılıyor.`
            : `The class map ${again ? "draws it as tree cover again" : "still draws it as tree cover"} in 2026, but its NBR is ${low == null ? "" : `${num(low, l, 2)} `}below undisturbed forest, so it counts as lost.`);
          else if (back) out.push(tr ? `${y} yılında orman kaybı yaşanmış, ancak 2026'da burası yeniden ormanlık; bu yüzden kalıcı kayıp sayılmıyor.` : `It was cleared in ${y} and is tree cover again in 2026, so it does not count as permanent loss.`);
          else if (y && !p.lossYear) out.push(tr ? `${y} yılında orman kaybı yaşanmış, ancak bu değişim kalıcı kayıp ölçütlerinin tamamını karşılamıyor.` : `It was cleared in ${y} but does not meet every condition for permanent loss.`);
          else if (a === 0 && !p.lossYear) out.push(tr ? "Burada doğrulanmış bir orman kaybı yok." : "No confirmed tree loss here.");
          if (drop != null && !still) out.push(tr ? `O dönemde NBR değeri, bozulmamış ormana göre ${num(drop, l, 2)} düşmüş.` : `At that time its NBR fell by ${num(drop, l, 2)} against undisturbed forest.`);
          if (p.hansenYear) out.push(tr ? `Hansen haritası burada ${p.hansenYear} yılı için kayıp gösteriyor.` : `Hansen dates a loss here to ${p.hansenYear}.`);
          else if (y) out.push(tr ? "Hansen haritası burada kayıp göstermiyor." : "Hansen has no loss here.");
          return out.join(" ");
        },
        aloud: (l) => {
          const tr = l === "tr", loss = tr ? `kalıcı orman kaybı ${p.lossYear} yılında başlıyor.` : `its permanent tree loss starts in ${p.lossYear}.`;
          if (still && a === 0) return chain(tr ? "bu nokta 2013'te ormanlıktı;" : "this point was tree cover in 2013;", loss);
          return chain(a === b ? (tr ? ["bu nokta haritada 2013'te de 2026'da da", CLASS.tr[a], "olarak görünüyor."] : ["in both 2013 and 2026, this point is", `${CLASS.en[a]}.`]) : tr ? ["bu nokta haritada 2013'te", `${CLASS.tr[a]},`, "2026'da", CLASS.tr[b], "olarak görünüyor."] : ["in 2013, this point was", `${CLASS.en[a]};`, "in 2026, it is", `${CLASS.en[b]}.`],
            p.lossYear ? loss : y ? [tr ? `${y} yılında orman kaybı yaşanmış,` : `it was cleared in ${y},`, back ? (tr ? "ancak 2026'da burası yeniden ormanlık; bu yüzden kalıcı kayıp sayılmıyor." : "but it is tree cover again in 2026, so it does not count as permanent loss.") : tr ? "ancak bu değişim kalıcı kayıp ölçütlerinin tamamını karşılamıyor." : "but that does not meet every condition for permanent loss."] : a === 0 && (tr ? "Burada doğrulanmış bir orman kaybı yok." : "No confirmed tree loss here."));
        },
        card: { type: "point", classes: p.classes, nbr: p.nbr, cleared: y }, view: { probe: { lon, lat } } };
    },

    async show_on_map({ place, layer, year, compare_from, compare_to }) {
      const p = typeof place === "string" ? pick(place) : place;
      if (p === null) return noPlace(place);
      const s = p ? await statsOf(p) : null, lay = G.LAYERS.includes(layer) ? layer : undefined, ok = (y) => (y >= 2013 && y <= 2026 ? y : undefined);
      if (p && !s) return noData(p);
      let cmp = ok(compare_from) && ok(compare_to) && compare_from !== compare_to ? [Math.min(compare_from, compare_to), Math.max(compare_from, compare_to)] : null;
      const LAY = { en: { loss: "loss year", hansen: "Hansen", landcover: "land cover", imagery: "satellite image" }, tr: { loss: "kayıp yılı", hansen: "Hansen", landcover: "arazi örtüsü", imagery: "uydu görüntüsü" } };
      const useLayer = lay || (cmp || ok(year) ? undefined : p ? "loss" : undefined), plain = p && !cmp && !lay && !ok(year); // just a place: its loss as well
      return { data: { shown: { place: p ? p.name : undefined, layer: useLayer, year: ok(year), compare: cmp || undefined } },
        say: (l) => {
          const tr = l === "tr", bits = [];
          if (cmp) bits.push(tr ? `Solda ${cmp[0]}, sağda ${cmp[1]} yazı var; aradaki çizgi sürüklenerek ikisi karşılaştırılabilir.` : `Summer ${cmp[0]} is on the left and ${cmp[1]} on the right; drag the handle between them.`);
          if (p) bits.push(tr ? `Haritada şimdi ${p.kind === "area" ? "seçilen alan" : nm(p.name, l)} görünüyor.` : `The map is now at ${p.kind === "area" ? "the selected area" : the(p.name)}.`);
          if (plain) bits.push(s.loss < 0.5 ? none(s, FIRST, LAST, l) : `${lostHere(s, s.loss, FIRST, LAST, l)}.`);
          if (ok(year) && !cmp) bits.push(tr ? `${year} yazı gösteriliyor.` : `Showing summer ${year}.`);
          if (lay) bits.push(tr ? `Açık katman: ${LAY.tr[lay]}.` : `Layer: ${LAY.en[lay]}.`);
          return bits.join(" ") || (tr ? "Harita hazır." : "The map is ready.");
        },
        aloud: (l) => {
          const tr = l === "tr", y = ok(year);
          if (cmp) return tr ? chain(`solda ${cmp[0]},`, `sağda ${cmp[1]} yazı var;`, "aradaki çizgi sürüklenerek ikisi karşılaştırılabilir.") : chain(`summer ${cmp[0]} is on the left`, `and ${cmp[1]} on the right;`, "drag the handle between them.");
          if (p) return p.kind === "area" ? (tr ? "Haritada şimdi seçilen alan görünüyor." : "The map is now at the selected area.") : tr ? chain("haritada şimdi", nm(p.name, l), "görünüyor.") : chain(`${the(p.name)}`, "is now on the map.");
          return y ? (tr ? `${y} yazı gösteriliyor.` : `Showing summer ${y}.`) : lay ? (tr ? `Açık katman: ${LAY.tr[lay]}.` : `Layer: ${LAY.en[lay]}.`) : tr ? "Harita hazır." : "The map is ready.";
        },
        card: plain && s.loss >= 0.5 ? { type: "years", byYear: s.byYear, from: FIRST, to: LAST } : null,
        view: { ...(s ? s.view : {}), layer: useLayer || (cmp ? "imagery" : undefined), year: ok(year), compare: cmp || undefined }, place: p,
        chips: (l) => (p ? (l === "tr" ? ["Burada ne kadar orman kaybı var?", "2013 ile 2026'yı karşılaştır"] : ["How much was lost there?", "Compare 2013 and 2026"]) : l === "tr" ? ["En çok orman kaybeden ilçeler", "Havalimanında ne kadar orman kaybı var?"] : ["Districts that lost the most", "Loss at Istanbul Airport"]) };
    },

    /* The map itself, and everything it does not cover */
    async explain({ topic }) { return about(topic); },
  };

  /* ------------------------------------------------------- fixed answers */
  const SELF = NAME === "GeoChatBot" ? { en: "This is the assistant of the map.", tr: "Ben bu haritanın asistanıyım." } : { en: `I am ${NAME}, the GeoChatBot of this project.`, tr: `Ben ${NAME}, bu projenin GeoChatBot'uyum.` };
  function about(topic) {
    const A = D.annual, c = A.accuracy.cnn, r = A.accuracy.rf, H = A.hansen, C = A.loss_check;
    const T = {
      accuracy: {
        en: `On held-out test blocks the CNN agrees with ESA WorldCover 2021 on ${pc(c.OA * 100, "en")} of the pixels (macro-F1 ${c.macro_F1}), the random forest on ${pc(r.OA * 100, "en")} (${r.macro_F1}). The loss was checked on Landsat and Sentinel-2 images read by two language models: ${C.confirmed} of ${C.of} random pixels of permanent loss were confirmed (${C.pct} ± ${C.ci}%). The map is a low estimate, because low regrowth and narrow clearings are left out; by the same sample the full loss is about ${ha(C.full_ha, "en")}. Neither check was made in the field.`,
        tr: `Ayrılmış test bloklarında ESA WorldCover 2021 ile uyum CNN için ${pc(c.OA * 100, "tr")} (makro-F1 ${num(c.macro_F1, "tr", 3)}), rastgele orman için ${pc(r.OA * 100, "tr")} (${num(r.macro_F1, "tr", 3)}). Kayıplar, Landsat ve Sentinel-2 görüntüleri iki ayrı dil modeline okutularak sınandı: kalıcı kayıp gösteren ${C.of} rastgele pikselin ${C.confirmed} tanesi doğrulandı (%${C.pct} ± ${C.ci}). Harita kaybı olduğundan az gösteriyor, çünkü alçak bitkilerin yeniden kapladığı yerler ve dar açıklıklar sayılmıyor; aynı örneğe göre kaybın tamamı yaklaşık ${ha(C.full_ha, "tr")}. Bu kontrollerin hiçbiri arazide yapılmadı.` },
      method: {
        en: "Every summer from 2013 to 2026 has one cloud-free Landsat 8/9 composite at 30 m. A convolutional network trained on ESA WorldCover 2021 labels gives each pixel one of six land-cover classes. A loss is permanent when a pixel that was tree cover in 2013 leaves the NBR range of undisturbed forest: the value falls by at least 0.10 and is below that range in two summers in a row and still in 2026.",
        tr: "2013-2026 arasındaki her yaz için 30 m çözünürlüklü, bulutsuz bir Landsat 8/9 bileşik görüntüsü hazırlandı. ESA WorldCover 2021 etiketleriyle eğitilen evrişimli sinir ağı, her pikseli altı arazi örtüsü sınıfından birine atıyor. 2013'te ormanlık olan bir piksel bozulmamış ormanın NBR aralığından çıkarsa kayıp kalıcı sayılıyor: değerin en az 0,10 düşmesi, hem art arda iki yaz hem de 2026'da bu aralığın altında kalması gerekiyor." },
      hansen: {
        en: `Hansen Global Forest Change is a global map of forest loss, made separately from the same Landsat archive and used here for comparison. It has ${ha(H.total_2014_2025_ha, "en")} of loss in the province for 2014 to 2025. ${H.overlap_1px}% of the permanent loss on this map is also loss in Hansen, and where both see it the year agrees within one year in ${H.year_within_1}% of the pixels. Hansen also counts forestry cuts that grow back.`,
        tr: `Hansen Global Forest Change, aynı Landsat arşivinden ayrı olarak üretilmiş küresel bir orman kaybı haritası; burada karşılaştırma için kullanılıyor. İl genelinde 2014-2025 için ${ha(H.total_2014_2025_ha, "tr")} kayıp gösteriyor. Bu haritadaki kalıcı kaybın ${pcs(H.overlap_1px, 0)} Hansen'de de kayıp olarak görünüyor; ikisinin de kayıp gösterdiği piksellerin ${pcsin(H.year_within_1, 0)} yıllar arasındaki fark en çok bir yıl. Hansen, sonradan yeniden büyüyen ormancılık kesimlerini de sayıyor.` },
      data: {
        en: "The map is built from Landsat 8 and 9 surface-reflectance images at 30 m. Every summer from 2013 to 2026 has one composite, made of the cloud-free pixels between 15 June and 31 August. The training labels come from ESA WorldCover 2021, a 10 m land-cover map. Hansen Global Forest Change and the land cover of Impact Observatory serve for comparison, Sentinel-2 images for the check of a random sample. Districts come from geoBoundaries, place names from OpenStreetMap.",
        tr: "Harita, 30 m çözünürlüklü Landsat 8 ve 9 yüzey yansıması görüntülerinden üretildi. 2013-2026 arasındaki her yaz için, 15 Haziran ile 31 Ağustos arasındaki bulutsuz piksellerden tek bir bileşik görüntü hazırlandı. Eğitim etiketleri, 10 m çözünürlüklü ESA WorldCover 2021 haritasından alındı. Karşılaştırma için Hansen Global Forest Change ve Impact Observatory arazi örtüsü haritaları, rastgele örneğin kontrolü için Sentinel-2 görüntüleri kullanıldı. İlçe sınırları geoBoundaries'ten, yer adları OpenStreetMap'ten alındı." },
      models: {
        en: `Two models were trained for this map on 90,000 pixels of Istanbul, 15,000 for each class. The convolutional neural network looks at a window of 9 × 9 pixels (270 m) around a pixel, the random forest of 300 trees at the pixel alone; both read six Landsat bands and the indices NDVI, NDBI, MNDWI and NBR. On held-out test blocks the network agrees with ESA WorldCover on ${pc(c.OA * 100, "en")} of the pixels, the random forest on ${pc(r.OA * 100, "en")}.`,
        tr: `Bu harita için İstanbul'dan seçilen 90.000 pikselle (her sınıftan 15.000) iki model eğitildi. Evrişimli sinir ağı her pikseli çevresindeki 9 × 9 piksellik (270 m) pencereyle birlikte, 300 ağaçlı rastgele orman ise tek başına değerlendiriyor; ikisi de altı Landsat bandını ve NDVI, NDBI, MNDWI ve NBR indislerini kullanıyor. Ayrılmış test bloklarında ESA WorldCover ile uyum sinir ağında ${pc(c.OA * 100, "tr")}, rastgele ormanda ${pc(r.OA * 100, "tr")}.` },
      nbr: {
        en: "NBR compares near-infrared with shortwave-infrared light: (NIR - SWIR2) / (NIR + SWIR2). Leaves reflect the first and the water in them absorbs the second, so the value falls when trees are removed. A loss counts as permanent when a pixel that was tree cover in 2013 falls by at least 0.10 and stays below the range of undisturbed forest in two summers in a row and still in 2026.",
        tr: "NBR, yakın kızılötesi ile kısa dalga kızılötesi ışığın yansımasını karşılaştıran bir indistir: (NIR - SWIR2) / (NIR + SWIR2). Yapraklar yakın kızılötesini yansıtır, içlerindeki su kısa dalga kızılötesini soğurur; bu yüzden orman kaybı olan yerde değer düşer. 2013'te ormanlık olan bir pikselde değer en az 0,10 düşer, hem art arda iki yaz hem de 2026'da bozulmamış ormanın aralığının altında kalırsa kayıp kalıcı sayılır." },
      classes: {
        en: `Every summer is mapped in six classes: tree cover, shrub and grass, cropland, built-up land, bare land and mines, and water. The least certain one is bare land and mines (F1 ${c.F1["Bare/mine"]}), because bare fields look similar.`,
        tr: `Her yaz altı sınıfa ayrılarak haritalanıyor: ormanlık alan, çalı ve çayır, tarım alanı, yapılaşmış alan, çıplak arazi ve maden ocağı, su. En belirsiz sınıf çıplak arazi ve maden ocağı (F1 ${num(c.F1["Bare/mine"], "tr", 3)}), çünkü ekili olmayan tarlalar da benzer görünüyor.` },
      limits: {
        en: "The map shows what changed and when, not why or by whom. It measures area in 30 m pixels and does not count single trees. Narrow clearings and places where low plants have grown back are missed, so the loss is a low estimate. Losses first seen in summer 2026 are not counted yet.",
        tr: "Harita neyin ne zaman değiştiğini gösterir; nedenini ve sorumlusunu göstermez. Alanı 30 m'lik piksellerle ölçer, ağaçları tek tek saymaz. Dar açıklıklar ve alçak bitkilerin yeniden kapladığı yerler gözden kaçar; bu yüzden gerçek kayıp, haritada görünenden fazla olabilir. İlk kez 2026 yazında görülen kayıplar henüz sayılmıyor." },
      assistant: {
        en: SELF.en + " The maps and the numbers come from the models trained for Istanbul and from spatial tools that run in the browser; a classifier trained for this map reads the question.",
        tr: SELF.tr + " Haritalar ve sayılar, İstanbul için eğitilen modellerden ve tarayıcıda çalışan mekânsal araçlardan geliyor; soruyu da bu harita için eğitilmiş bir sınıflandırıcı yorumluyor." },
      project: {
        en: "The map is a project from Istanbul Technical University, Geomatics Engineering. The two models, the loss rule and the assistant were made for it; the satellite images and the training labels are open data.",
        tr: "Bu harita, İstanbul Teknik Üniversitesi Geomatik Mühendisliğinde hazırlanan bir projedir. İki model, kayıp ölçütü ve asistan bu proje için hazırlandı; uydu görüntüleri ve eğitim etiketleri ise açık veridir." },
      greeting: { en: "Hello. Which district or which year shall we look at?", tr: "Merhaba. Hangi ilçeye ya da hangi yıla bakalım?" },
      help: {
        en: "Ask where, when and how much tree cover Istanbul lost between 2013 and 2026: a district, a village, the airport, one year or a range. Two places or two summers can be compared, and a click on the map reads that point.",
        tr: "İstanbul'un 2013-2026 arasında nerede, ne zaman ve ne kadar orman kaybettiği sorulabilir: bir ilçe, bir köy, havalimanı, tek bir yıl ya da bir dönem. İki yer veya iki yaz karşılaştırılabilir; haritaya tıklayınca o noktanın geçmişi açılır." },
      thanks: { en: "You are welcome.", tr: "Rica ederim." },
      out_of_scope: {
        en: "That is outside the subject of this map. It covers tree cover and land cover in Istanbul province for the summers of 2013 to 2026.",
        tr: "Bu soru haritanın konusu dışında kalıyor. Harita, İstanbul'un 2013-2026 yazlarındaki ormanlık alanlarını ve arazi örtüsünü kapsıyor." },
      no_area: {
        en: "Select an area on the map first; then it can be analysed here.", tr: "Önce haritada bir alan seçmek gerekiyor; ardından o alan burada analiz edilebilir." },
      unclear: {
        en: "That question is not clear enough. One of these may be what you mean:", tr: "Soru tam anlaşılmadı. Şunlardan biri sorulmak istenmiş olabilir:" },
    };
    const next = {
      accuracy: { en: ["How does it compare with Hansen?", "How was the map made?"], tr: ["Hansen haritasıyla ne kadar uyuşuyor?", "Harita nasıl hazırlandı?"] },
      method: { en: ["How accurate is the map?", "What is the Hansen layer?"], tr: ["Harita ne kadar doğru?", "Hansen katmanı nedir?"] },
      hansen: { en: ["How accurate is the map?", "Did the trees grow back?"], tr: ["Harita ne kadar doğru?", "Ağaçlar yeniden büyüdü mü?"] },
      models: { en: ["How accurate is the map?", "What is NBR?"], tr: ["Harita ne kadar doğru?", "NBR nedir?"] },
      nbr: { en: ["How was the map made?", "What can the map not show?"], tr: ["Harita nasıl hazırlandı?", "Harita neyi gösteremez?"] },
    };
    next.data = next.classes = next.models;
    next.limits = next.accuracy;
    if (!T[topic]) topic = "unclear";
    const START = { en: ["Districts that lost the most", "Loss at Istanbul Airport", "Compare Şile and Beykoz"], tr: ["En çok orman kaybeden ilçeler", "Havalimanında ne kadar orman kaybı var?", "Şile ile Beykoz'u karşılaştır"] };
    const VOICE = {
      accuracy: { en: `The land-cover map agrees with ESA WorldCover on ${pc(c.OA * 100, "en", 0)} of the test pixels. In a random check of the loss, ${C.confirmed} of ${C.of} pixels were confirmed.`,
        tr: `Arazi örtüsü haritası, test piksellerinin ${pcsin(c.OA * 100, 0)} ESA WorldCover ile aynı sonucu veriyor. Kayıpların rastgele kontrolünde ${C.of} pikselin ${C.confirmed} tanesi doğrulandı.` },
      models: { en: "Two models were trained on 90,000 pixels of Istanbul: a convolutional neural network and a random forest. For every summer they say what each pixel is.", tr: "İstanbul'dan seçilen 90.000 pikselle iki model eğitildi: bir evrişimli sinir ağı ve bir rastgele orman modeli. İkisi de her yaz için her pikselin hangi sınıfa girdiğini belirliyor." },
      method: { en: "Every summer has one Landsat image, and a neural network trained for Istanbul maps it. A loss counts when the trees are gone in two summers in a row and still in 2026.", tr: "Her yaz için bir Landsat görüntüsü var; İstanbul için eğitilen bir sinir ağı bu görüntüyü sınıflandırıyor. Ağaçlar art arda iki yaz görünmüyorsa ve 2026'da da yoksa kayıp sayılıyor." },
      data: { en: "From the Landsat 8 and 9 satellites, at 30 metres. Every summer has one image, made of the cloud-free pixels.", tr: "Landsat 8 ve 9 uydularından, 30 metre çözünürlükte. Her yaz için bulutsuz piksellerden tek bir görüntü hazırlandı." },
      nbr: { en: "NBR is an index from the near-infrared and shortwave-infrared bands of the satellite. It falls when trees are removed, and the loss is read from that fall.", tr: "NBR, uydunun yakın kızılötesi ve kısa dalga kızılötesi bantlarından hesaplanan bir indis. Orman kaybı olan yerde değeri düşüyor; kayıp da bu düşüşten anlaşılıyor." },
      assistant: { en: SELF.en + " Ask where, when and how much tree cover Istanbul lost.", tr: SELF.tr + " İstanbul'un nerede, ne zaman ve ne kadar orman kaybettiğini sorabilirsin." },
      unclear: { en: "That was not clear. Could you say it again?", tr: "Bunu tam anlayamadım. Bir daha söyler misin?" },
    };
    return { data: { topic }, say: (l) => T[topic][l], aloud: (l) => (VOICE[topic] ? VOICE[topic][l] : brief(T[topic][l], ["limits", "hansen", "greeting"].includes(topic) ? 2 : 1)), card: topic === "accuracy" || topic === "models" ? { type: "accuracy" } : null, view: topic === "hansen" ? { layer: "hansen" } : null, chips: (l) => (next[topic] || START)[l] };
  }

  /* ---------------------------------------- reading a question without the model */
  /* Words of both languages that mean the same thing for this map share one concept, so that a
     question in one language helps to read a similar one in the other */
  const PROVINCES = "adana|adiyaman|afyon|agri|aksaray|amasya|ankara|antalya|ardahan|artvin|aydin|balikesir|bartin|batman|bayburt|bilecik|bingol|bitlis|bolu|burdur|bursa|canakkale|cankiri|corum|denizli|diyarbakir|duzce|edirne|elazig|erzincan|erzurum|eskisehir|gaziantep|giresun|gumushane|hakkari|hatay|igdir|isparta|izmir|kahramanmaras|karabuk|karaman|kars|kastamonu|kayseri|kilis|kirikkale|kirklareli|kirsehir|kocaeli|konya|kutahya|malatya|manisa|mardin|mersin|mugla|mus|nevsehir|nigde|ordu|osmaniye|rize|samsun|sanliurfa|siirt|sinop|sirnak|sivas|tekirdag|tokat|trabzon|tunceli|usak|yalova|yozgat|zonguldak";
  const CONCEPTS = [
    ["tree", /\b(tree|trees|forest|forests|wood|woods|woodland\w*|green\w*|canopy|vegetation|agac\w*|orman\w*|yesil\w*|koru\w*)\b/],
    ["loss", /\b(los[ste]\w*|lose|losing|cut|cuts|cutting|clear\w*|fell|felled|felling|vanish\w*|disappear\w*|gone|destroy\w*|remov\w*|deforest\w*|chop\w*|wiped|razed|damage\w*|kayip\w*|kayb\w*|kesil\w*|kesim\w*|kesti\w*|yok (ol|edil|et)\w*|yitir\w*|gitti\w*|gitmis|tahrib\w*|tahrip|acil(an|mis|di)\w*|azal\w*)\b/],
    ["why", /\b(why|how come|who (cut|kill|destroy|clear)\w*|motive\w*|factor\w*|trigger\w*|fire|fires|wildfire\w*|burn\w*|yangin\w*|yand\w*|yanan|faktor\w*|tetikle\w*|reason\w*|caus\w*|because|blame|responsible|behind|due to|driver\w*|driving|drove|led to|neden\w*|niye|nicin|sebe[pb]\w*|sorumlu\w*|yuzunden|etken\w*|kim (kes|yok et)\w*)\b/],
    ["when", /\b(when|what year|which year|which summer|year|date|dates|period|season|yili|yilini|yildi|senesi\w*|tarihi\w*|donem\w*|kacinci yil|what date|year by year|yearly|annual\w*|timeline|timing|first|latest|peak\w*|start\w*|began|begin|ne zaman\w*|hangi yil\w*|hangi yaz\w*|hangi sene\w*|kac yilinda|hangi tarih\w*|yillara gore|yil yil|zirve\w*|basla\w*)\b/],
    ["much", /\b(how much|how many|how big|how large|how bad|hectare\w*|hectar\w*|ha|area|size|amount|total|extent|figure\w*|number\w*|percent\w*|share|square|km2|ne kadar\w*|kac|hektar\w*|alan\w*|toplam\w*|miktar\w*|yuzde\w*|oran\w*|donum\w*|buyuklug\w*)\b/],
    ["where", /\b(where|which (district|part|area|place|neighbo\w*|side|town|village)s?|what (district|part|area|place)s?|nere\w*|hangi (ilce|bolge|semt|mahalle|yer|taraf|koy|yaka)\w*)\b/],
    ["district", /\b(district|districts|municipalit\w*|borough\w*|ilce\w*|semt\w*|belediye\w*)\b/],
    ["most", /\b(most|worst|biggest|largest|highest|greatest|top|heaviest|hardest|extreme|maximum|rank\w*|leading|en (cok|fazla|buyuk|kotu|yuksek|yogun|agir)|sirala\w*|ilk (uc|bes|on)|basi ceken|rekor)\b/],
    ["least", /\b(least|smallest|lowest|fewest|minimum|quietest|best preserved|en (az|dusuk|kucuk|iyi korunan))\b/],
    ["compare", /\b(compar\w*|versus|vs|against|differ\w*|than|side by side|before and after|before after|then and now|old and new|next to each other|karsilastir\w*|kiyas\w*|fark\w*|yan yana|mukayese\w*|hangisi\w*|oncesi\w* (ve )?sonrasi\w*|once sonra|eski yeni|dunu bugunu|xplace mi xplace|xplace (ile|ve) xplace|xyear (ile|ve) xyear)\b/],
    ["show", /\b(show|display|open|switch|turn on|bring up|let me see|view|see|put|load|change to|activate|goster\w*|ac|acar|acalim|acsana|gec|getir\w*|gorelim|gormek|goreyim|goruntule\w*|yansit\w*)\b/],
    ["go", /\b(go to|take me|zoom\w*|fly|move|centre|center|find|locate|jump|navigate|git|gidelim|gidebilir\w*|gotur\w*|yaklas\w*|yakinlas\w*|odakla\w*|bul|konum\w*)\b/],
    ["image", /\b(satellite|photo\w*|image\w*|picture\w*|true colou?r|natural colou?r|landsat|uydu\w*|goruntu\w*|foto\w*|resim\w*|resmi\w*|gercek renk\w*)\b/],
    ["layer", /\b(layer\w*|map|legend|overlay|katman\w*|harita\w*|lejant\w*)\b/],
    ["now", /\b(now|today|current\w*|nowadays|these days|simdi\w*|bugun\w*|gunumuz\w*|halihazirda|su an\w*)\b/],
    ["become", /\b(replac\w*|instead|turned? into|became|becom\w*|convert\w*|took the place|end(ed)? up|made way|what (is|s|stands) there|yerin\w*|donus\w*|ne oldu\w*|ne var|ne yapil\w*|cevril\w*)\b/],
    ["regrow", /\b(re ?gr[eo]w\w*|gr[eo]w\w* back|grown? again|recover\w*|return\w*|c[ao]me back|coming back|restor\w*|re ?plant\w*|re ?forest\w*|afforest\w*|sapling\w*|heal\w*|new forest|gain\w*|geri gel\w*|geri don\w*|yetis\w*|yenileri|young trees|yeniden (buyu|agac|orman|yesil|dik)\w*|tekrar (buyu|agac|orman|yesil)\w*|toparlan\w*|iyiles\w*|fidan\w*|agaclandir\w*|kendini yenile\w*|kazan(im|c)\w*)\b/],
    ["built", /\b(yapi|yapilar\w*|built\w*|building\w*|concrete|house\w*|housing|urban\w*|construct\w*|asphalt|settlement\w*|yapilas\w*|bina\w*|beton\w*|konut\w*|kentles\w*|sehirles\w*|insaat\w*|yerlesim\w*|imar\w*)\b/],
    ["crop", /\b(crop\w*|arable|farm\w*|field\w*|agricultur\w*|tarim\w*|tarla\w*|ekili\w*|ekin\w*)\b/],
    ["water", /\b(water\w*|lake\w*|reservoir\w*|dam|dams|su|sular\w*|suyu\w*|gol\w*|baraj\w*)\b/],
    ["bare", /\b(bare|pits?|mine|mines|mining|quarr\w*|soil|maden\w*|ciplak\w*|ocak\w*|ocag\w*|toprak\w*)\b/],
    ["grass", /\b(shrub\w*|grass\w*|meadow\w*|scrub\w*|cali\w*|cayir\w*|otlak\w*|mera\w*|funda\w*)\b/],
    ["class", /\b(land ?cover|land ?use|class|classes|categor\w*|arazi (ortu|kullanim|sinif)\w*|ortusu dagilim\w*|sinif\w*)\b/],
    ["accurate", /\b(accura\w*|reliab\w*|trust\w*|error\w*|wrong|sure|confiden\w*|f1|kappa|iou|precision|recall|correct\w*|false|validat\w*|mistake\w*|uncertain\w*|certain|believe|exact|how good|dogrulu[kg]\w*|dogru\w*|precise\w*|solid|right|double check\w*|guven\w*|hata\w*|yanlis\w*|yanil\w*|isabet\w*|dependable|rely|good enough|any good|scores?|skor\w*|karistir\w*|kacir\w*|emin\w*|basari\w*|kesin\w*|sapma\w*|inan\w*)\b/],
    ["hansen", /\b(hansen\w*|gfc|global forest\w*|umd|maryland|kuresel orman\w*)\b/],
    ["method", /\b(method\w*|algorithm\w*|network\w*|cnn|neural|random forest|train\w*|model\w*|ai|machine learning|deep learning|resolution|dataset\w*|data ?set\w*|data|source\w*|sensor\w*|definition\w*|defin\w*|calculat\w*|comput\w*|how (was|were|did|do|does|is) (this|it|the map|you|they) \w*|made|author\w*|project|pixel size|threshold\w*|nbr|criteri\w*|yontem\w*|algoritma\w*|sinir ag\w*|egit\w*|yapay zeka\w*|cozunurluk\w*|veri\w*|kaynak\w*|kaynag\w*|tanim\w*|hesapla\w*|ne demek|as in|terim\w*|what do you mean|meaning|bands?|bant\w*|indices|adim\w*|steps|nasil (yap|uret|hazirla|olustur|belirle|hesapla|sapta|tespit)\w*|kim (yap|hazirla)\w*|olcut\w*|esik\w*|proje\w*)\b/],
    ["point", /\b(here|this (point|spot|place|pixel|location|patch|bit|area|plot|parcel|land|one)|clicked|click|selected|pin|marker|burasi\w*|buranin|burada\w*|bura|bu (nokta|yer|piksel|alan|parsel|konum|bolge|leke)\w*|tikla\w*|isaretle\w*|sectigim)\b/],
    ["help", /\b(hi|hello|hey|help|thanks|thank|thx|thnx|ty|cheers|saol|sagol\w*|eyvallah|what can|can you do|able to|how (do|can) i (use|start|ask)|good (morning|evening|day)|options|menu|commands|bye|ok|merhaba\w*|selam\w*|yardim\w*|tesekkur\w*|sag ?ol\w*|neler (yap|sor|bil)\w*|ne (yapabil|sorabil|ise yara)\w*|nasil (kullan|sor)\w*|gunaydin|iyi (gunler|aksamlar)|kolay gelsin|naber|nasilsin|buttons?|slider|dugme\w*|tus\w*|guide|manual|kilavuz\w*|nasil (sec|don)\w*)\b/],
    ["you", /\b(you|your|sen|senin|sana|siz\w*|botsun|misin|musun)\b/],
    ["other", /\b(weather|rain\w*|temperature|traffic|restaurant\w*|hotel\w*|price\w*|rent|election\w*|football|match|news|recipe\w*|joke\w*|poem|song|movie|bitcoin|earthquake\w*|population|mayor|president|air quality|amazon|brazil|ankara|izmir|antalya|bursa|animal\w*|bird\w*|mushroom\w*|picnic|hiking|hava durumu|hava kalite\w*|yagmur\w*|sicaklik\w*|trafik\w*|restoran\w*|otel\w*|fiyat\w*|kira\w*|secim\w*|futbol|mac|haber\w*|tarif\w*|fikra\w*|siir\w*|sarki\w*|film\w*|deprem\w*|nufus\w*|baskan\w*|dolar|amazon\w*|brezilya|hayvan\w*|kus\w*|mantar\w*|piknik|yuruyus\w*|odev\w*|pizza|metro|bus|jobs?|salary|phone\w*|laptop|teams?|ticket\w*|parking|visit|opening hours|hospital|pharmacy|eczane\w*|randevu\w*|hastane\w*|maas\w*|ceza\w*|ucret\w*|bilet\w*|otobus\w*|telefon\w*|takim\w*|doluluk\w*|taxi|taksi\w*|electric\w*|elektrik\w*|inflation|enflasyon\w*|owns?|owner\w*|insurance|school\w*|okul\w*|university|recipe|python|e ?mail|camping|kamp|namaz|diyet|people|residents|inhabitants|live there|lives there|species|oak|pine|birds?|fish\w*|company|companies|firm|contractor\w*|politic\w*|party|legal\w*|law|laws|court|protest\w*|flight\w*|passenger\w*|ferry|villa\w*|firma\w*|sirket\w*|muteahhit\w*|tur(u|leri)|cam mi|mese\w*|balik\w*|vapur\w*|ucus\w*|yolcu\w*|dava\w*|yasa\w*|yasal\w*|protesto\w*|parti\w*|kac kisi|kisi\w*|yasiyor\w*|tasin\w*|kaca (gid|sat)\w*)\b/],
    ["future", /\b(will|future|predict\w*|forecast\w*|projection\w*|gelecek\w*|ileride|tahmin\w*|ne (olur|olacak)\w*|kalir mi|kalacak\w*|biter|bitecek\w*|20(2[7-9]|[3-9]\d))\b/],
    ["elsewhere", new RegExp(`\\b(turkey|turkiye|world|dunya|europe|avrupa birligi|black sea|karadeniz|akdeniz|ege|aegean|mediterranean|germany|france|greece|bulgaria|indonesia|canada|africa|asia|london|paris|berlin|new york|almanya|fransa|yunanistan|bulgaristan|endonezya|kanada|afrika|${PROVINCES})(da|de|ta|te|daki|deki|taki|teki|nin|nun|in|un|yi|yu|ya|ye|a|e|i|u|dan|den|tan|ten)?\\b`)],
  ];
  const active = (masked) => {
    const n = (x) => masked.split(" ").filter((y) => y === x).length, on = CONCEPTS.filter(([, re]) => re.test(masked)).map(([c]) => c);
    if (n("xplace")) on.push("place");
    if (n("xyear")) on.push(n("xyear") > 1 ? "years" : "year");
    return on;
  };
  /* before = what the turn before asked for; a short follow-up means little without it */
  function features(masked, before) {
    const w = masked.split(" ").filter(Boolean), f = {}, add = (k) => { f[k] = (f[k] || 0) + 1; }, count = (x) => Math.min(2, w.filter((y) => y === x).length);
    for (const x of w) { const p = `<${x}>`; for (let n = 2; n <= 5; n++) for (let i = 0; i + n <= p.length; i++) add(p.slice(i, i + n)); }
    for (let i = 0; i < w.length; i++) { add("_" + w[i]); if (i) add(`_${w[i - 1]} ${w[i]}`); if (i > 1) add(`_${w[i - 2]} * ${w[i]}`); }
    if (!w.length) return f;
    add("^" + w[0]); add("$" + w[w.length - 1]); add("#n" + Math.min(6, Math.floor(w.length / 3))); add("#p" + count("xplace")); add("#y" + count("xyear"));
    const on = active(masked);
    on.forEach((c, i) => { f["@" + c] = 3; for (const d of on.slice(i + 1)) f[`@${c}+${d}`] = 3; }); // concepts count three times
    if (before) {
      const k = "P:" + before, content = w.filter((x) => x !== "xplace" && x !== "xyear" && !FILL.has(x));
      f[k] = 3; f[`${k}#${Math.min(3, content.length)}`] = 3;
      on.forEach((c) => { f[`${k}@${c}`] = 3; });
      if (content.length < 3) content.forEach((x) => { f[`${k}_${x}`] = 2; });
    }
    return f;
  }
  async function loadIntents(url) {
    if (intents && !url) return intents;
    const m = await fetch(url || "assets/intents.json" + V).then((r) => { if (!r.ok) throw new Error("intents " + r.status); return r.json(); });
    const bytes = Uint8Array.from(atob(m.weights), (c) => c.charCodeAt(0));
    intents = { labels: m.labels, id: new Map(m.vocab.map((v, i) => [v, i])), idf: m.idf, w: new Int8Array(bytes.buffer), scale: m.scale, bias: m.bias, words: new Set(m.words),
      lang: m.lang && { tr: new Set(m.lang.tr.split(" ")), en: new Set(m.lang.en.split(" ")) } };
    return intents;
  }
  function classify(masked, before) {
    const m = intents, V = m.idf.length, x = [];
    let norm = 0;
    for (const [k, c] of Object.entries(features(masked, before))) { const i = m.id.get(k); if (i == null) continue; const v = (1 + Math.log(c)) * m.idf[i]; x.push([i, v]); norm += v * v; }
    norm = Math.sqrt(norm) || 1;
    const z = m.labels.map((_, c) => m.bias[c] + x.reduce((s, [i, v]) => s + (m.w[c * V + i] * m.scale[c] * v) / norm, 0));
    const top = Math.max(...z), e = z.map((v) => Math.exp(v - top)), t = e.reduce((a, b) => a + b, 0);
    return m.labels.map((l, i) => [l, e[i] / t]).sort((a, b) => b[1] - a[1]);
  }

  const LEAST = /\b(en az|en dusuk|en kucuk|least|fewest|smallest|lowest|minimum|az kayip)\b/, SHARE = /\b(oran\w*|yuzde\w*|percent\w*|share|proportion\w*|relative|nispet\w*|gore)\b|%/;
  const CLASS_RE = [["Built-up", /yapilas|kentles|kentsel|sehirles|\bbina|beton|built|urban|building|city land|settlement|yerlesim/], ["Cropland", /tarim|\btarla|ekili|ekin|crop|farm|agricult|field/], ["Water", /\bsu\b|\bsuyu?n?\b|\bsular|su yuzey|baraj|gol alan|water|lake|reservoir/],
    ["Bare/mine", /ciplak|maden|(tas|kum) oca[kg]|bare|mine|mining|quarr/], ["Shrub/grass", /cali|cayir|\bot\b|otlak|mera|shrub|grass|meadow|scrub/], ["Tree cover", /agac|orman|tree|forest|wood/]];
  const LAYER_RE = [["hansen", /hansen|gfc|global forest/], ["landcover", /arazi ortu|arazi sinif|sinif|land ?cover|class/], ["imagery", /uydu|goruntu|gercek renk|landsat|satellite|imagery|image|photo|foto|true colou?r/], ["loss", /kayip|kaybi|loss|degisim|change/]];
  const first = (list, f) => (list.find(([, re]) => re.test(f)) || [])[0];
  const FILL = new Set("kac to alone all tum ilde ilin tek basina make yap yapsana yapalim sormustum sordum soruyorum asking asked this that these those it den dan ten tan un nin in a e i u yi yu ye la le ile sonra once beri kadar arasi arasinda sonrasi oncesi since after before until between much many hectares hektar peki ya ve ama o onu orada orasi orda oranin oradaki bu da de ta te ki mi mu icin ilce ilcesi ilcesinde ilcesinin koyu yazi yazinda yilinda yili yil ne nasil durum what about how and in for the then there same okay ok so with at of year summer district now also xcity just only sadece yalniz yalnizca question soru sorusu ayni ayniysa olsun olan diyecektim demek demistim istedim pardon sorry meant mean im instead yerine rather no yok hayir evet yes actually aslinda one onun bunun burasi bura burda burada oraya simdi show me tell daki deki taki teki dakiler dekiler dakilerin dekilerin takilerin tekilerin ninki nunki inki unki icinde fakat asil kastim kastettim look bi bir too please lutfen hani".split(" "));
  const PCT = /^(by|as|percentage|percent|percentages|share|proportion|yuzde\w*|oran\w*|olarak|gore|relative|its|their|size)$/;
  // a question made of these words only asks which district has the most or fewest trees
  const TREES = /^(which|what|where|has|have|had|is|are|the|there|hangi|hangisi\w*|nere\w*|en|cok|fazla|most|least|az|fewest|olan|bulunan|sahip|var|ilce\w*|district\w*|cover\w*|ortu\w*|area|land|now|today|currently|bugun|simdi|still|hala|of|in|for|its|size|x\w+|side|on|with|by|a|percentage|share|oran\w*|yuzde\w*|tree\w*|forest\w*|green\w*|wood\w*|agac\w*|orman\w*|yesil\w*|alan\w*|da|de|ta|te)$/;
  const HOW_MUCH = /^(ne|kadar\w*|kac|hektar\w*|toplam\w*|daki|deki|taki|teki|nin|nun|mevcut)$/; // with TREES: "burada ne kadar ağaçlık alan var?"
  const LATEST = /\b(latest|most recent|newest|current|son yazi?|en son|en yeni|guncel)\b/;
  const REF = /^(other|others|opposite|side|sides|karsi|yaka\w*|taraf\w*|diger\w*|obur\w*|oteki\w*|next|previous|first|go|back|geri|don|donelim|doner|onceki\w*|sonraki\w*|ilki\w*|siradaki\w*|that|summer|year|yaz\w*|look|like|looked|did|gorun\w*|goster\w*|goruntu\w*)$/; // words of such a reference
  const WHO = /\b(kimsin|nesin|(adin|ismin) ne(dir)?|who are you|what are you( exactly)?$|your name)\b/;
  // what stands on the lost land
  const INSTEAD = /\byer(in|lerin)(e|de)\b.{0,24}\bne(ler)?\b(?! (kadar|zaman))|\bneye (donus|cevril)\w*|\bwhat (has )?(replaced|took (its|their|the) place|(is|s) there now|stands (there|here|on)|was built (there|here|instead))\b|\bwhat (did|has|have) (\w+ ){1,3}(turn(ed)? into|become)\b/;
  // "which is greener?", "hangisinde daha çok ağaç var?": the trees two places have, not their loss
  const HAS_TREES = /\b(green(er|est)?|yesil\w*|agacli|agaclik\w*|tree cover|(more|most|fewer|less) trees|(cok|fazla|az) agac\w* var)\b/;
  // what stood there before: 2013 next to 2026
  const EARLIER = /\b(once(den|ki|leri)?|eskiden|evvel\w*)\b.{0,30}\bne(ler)? vardi\b|\bne(ler)? vardi (once|eskiden|evvel)\w*|\bwhat (was|stood|used to be) (there|here)\b.{0,30}\bbefore\b/;
  const PLACED = new Set(["loss_amount", "loss_when", "loss_to", "loss_cause", "regrowth", "tree_area", "landcover", "show_place"]);
  const YEARLY = new Set(["loss_amount", "loss_rank", "loss_cause", "compare_places", "compare_years", "show_year"]); // answers that can be given for single years
  const META = new Set(["accuracy", "method", "hansen", "help", "out_of_scope", "no_area"]); // about the map itself: the place talked about stays

  const SCOPE = /xcity|\b(il|sehir|kent) (gene|ortala)\w*|\b(sehrin|ilin|kentin) (tam\w*|tum\w*|butun\w*|gene\w*)|\b(tum|butun) (il|sehir|kent)\w*|\b(city|province) ?wide\b|\b(whole|entire) (city|province|region|area)\b|\bprovince\b|\beverywhere\b/;
  const FIRST_ONE = /(?<!in the )\b(first|initial) (one|place|district|area|site)\b|\bilk(i|ine|inde|ini|inin|inden|indeki)\b|\bilk (sor|soyle|bak|bahset|de|yaz|konus)[a-z]*g[iu]m\w*|\bilk (ilce|yer|bolge)\w*/, SECOND_ONE = /\bsecond (one|place|district)\b|\bikinci(si|sine|sinde|sini|sinin)?\b/;
  const LAST_TWO = /\blast two\b|\bson iki(si)?\b/, OTHER_ONE = /\b(the )?other( one| side| place| district)?\b|\bopposite side\b|\b(digeri|oburu|otekisi|otekin|oburku)\w*|\b(diger|obur|oteki|karsi) (yaka|taraf|ilce|yer|bolge)\w*|\bacross the (bosphorus|bosporus|strait|water)\b/, GO_BACK = /\b(go )?back\b|\bprevious (one|place|district)\b|\b(geri don|donelim|onceki(ne|nde|sine|sinde|ni|nin)?\b)\w*/;
  const DROP = /\b(cikar\w*|remove|drop|without|haric|leave out|instead of|yerine)\b/, ADD = /\b(ekle\w*|kat|dahil|add|include|throw in|too|as well|also|plus)\b/;
  const THREE = /\b(three|uc|ucu\w*)\b/, HERE = /\b(burasi\w*|burada\w*|burda\w*|here|this (place|area|district))\b/;

  /* Questions about the project itself: where it was made and by whom */
  const PROJECT = /\b(proje(nin)? (adi|konusu|amaci)\w*|(bu|bunu|haritayi|siteyi|sayfayi|projeyi) (kim|kimler) (yapti|hazirladi)\w*|who (made|built|created|prepared) (this|it|the (map|site|page|project)))\b/;

  /* A box drawn on the map is read like the name of a place. After a click on the map "here" means the point, and only
     the first group of words means the box */
  const BOX = "(?:(?:the|my|this) )?(?:selected|chosen|marked|drawn|highlighted) (?:area|region|zone|box|rectangle)|(?:sec(?:ilen|ili|tigim)|cizdigim|cizilen|isaretledigim|isaretli) (?:alan|bolge|dikdortgen|kutu)\\w*";
  const BOXED = new RegExp(`\\b(?:${BOX})\\b`), HERE_ALL = new RegExp(`\\b(?:${BOX}|(?:the|this|my) (?:selection|rectangle)|bu (?:dikdortgen|secim)\\w*|here|this (?:area|region|place|part|zone)|(?:the )?selected (?:place|part)|bura(?:si|da|dan|yi|ya|nin)\\w*|burda\\w*|bu (?:alan|bolge|yer|kisim)\\w*|sectigim (?:yer|kisim)\\w*)\\b`);
  function withBox(link, ctx) {
    const m = ctx && ctx.area && link.masked.match(ctx.point ? BOXED : HERE_ALL);
    if (m) {
      link.places.splice(link.masked.slice(0, m.index).split(" ").filter((w) => w === "xplace").length, 0, ctx.area);
      link.masked = link.masked.replace(m[0], (m[0] === "here" ? "in " : "") + "xplace");
    }
    return link;
  }
  /* A whole picture of a place instead of one number: "analyse Şile", "bu alanı analiz et" */
  const ANALYSE = /\b(analiz (et|yap|eder|edebilir|cikar|sun|ver)\w*|analizi(ni)?|analiz|ozetle\w*|analy[sz]e|analy[sz]ing|(an?|full|quick|short|detailed|complete) (analysis|summary)|(analysis|summary) (of|for)|summari[sz]e)\b/, ANALYSE_PLACE = /\b(incele(r misin|yelim|sene)?|degerlendir(ir misin|sene)?|genel (durum|bilgi|bakis)\w*|hakkinda bilgi\w*|overview|tell me (all |everything |more )?about|describe|anlat(ir misin|sana)?)\b/;
  const ABOUT_MAP = /\b(nasil|how|yontem\w*|metodoloji\w*|method\w*|kim\w*|who|model\w*|veri\w*|data|harita\w*|map|site\w*|page|proje\w*|project|asistan\w*|assistant|nbr|hansen\w*|dogru\w*|accura\w*|dahil)\b/;

  /* A place that the map does not know: "How much was lost in Gebze?", "Gebze'de ne kadar orman yok oldu?". Without this
     the answer would be about the place before it or about the whole province. Only a written name counts: a capital
     letter with a Turkish ending or after in/at/near, or a town around Istanbul in any spelling. */
  const AROUND = /^(gebze|darica|cayirova|dilovasi|izmit|kocaeli|kandira|golcuk|karamursel|kartepe|yalova|bursa|gemlik|sakarya|adapazari|sapanca|tekirdag|corlu|cerkezkoy|kapakli|kirklareli|luleburgaz|edirne|bolu|duzce|ankara|izmir|antalya|trabzon|canakkale|balikesir)$/;
  const PROPER = /^(istan\w*|istam\w*|turk\w*|europe\w*|avrupa\w*|asia\w*|asya|anadolu|google|landsat|sentinel\w*|worldcover|hansen\w*|nasa|usgs|esa|gfc|nbr|cnn|geo\w*|english|gol\w*|koy\w*|orman\w*|baraj\w*|hava\w*|kopru\w*|ilce\w*|mahalle\w*|sahil\w*|vadi\w*|tepe\w*|yol\w*|january|february|march|april|may|june|july|august|september|october|november|december|ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)$/;
  function stranger(raw, q) {
    const { places, rest } = linkPlaces(raw), two = /\b(compar\w*|versus|vs|karsilas\w*|kiyas\w*)\b/.test(q.f);
    if (!(PLACED.has(q.intent) || q.intent === "loss_rank" || (two && !META.has(q.intent))) || places.length > (two ? 1 : 0)) return null;
    const known = (w) => w.length < 3 || PROPER.test(w) || TR_WORDS.has(w) || EN_WORDS.has(w) || intents.id.has("_" + w) || index.at.has(w);
    for (const m of rest.matchAll(/(?<![\p{L}\p{N}'’-])(\p{L}{3,})(?:['’](\p{L}+))?(?![\p{L}\p{N}-])/gu)) {
      const [, name, end = ""] = m, all = stems(fold(name)), town = all.find((w) => AROUND.test(w));
      if (town) return name[0].toLocaleUpperCase("tr") + name.slice(1, town.length);
      if (/^\p{Lu}/u.test(name) && !all.some(known) && (/^([dt][ae](ki\w*|n)?|[yn]?[aeiu]|n?[iu]n|y?l[ae])$/.test(fold(end)) || (!end && /\b(in|at|near|around|did|does|with|and|versus|vs) (the )?$/i.test(rest.slice(0, m.index))))) return name;
    }
    return null;
  }

  /* What the question asks: { intent, places, from, to, years, ... }. The intent comes from the classifier,
     which knows the intent of the turn before; the place and the years come from the words, from a reference
     to earlier turns ("the first one", "two years later") or from the turn before when the keep models say so. */
  function parse(raw, ctx) {
    raw = unname(raw) || "hello";
    const f = fold(raw), link = withBox(linkPlaces(raw), ctx), Y = readYears(raw), prev = ctx && ctx.last, before = (ctx && ctx.before) || undefined, ref = link.ref, recent = (ctx && ctx.recent) || [];
    const says = (c) => CONCEPTS.find(([n]) => n === c)[1].test(link.masked);
    let ranked = classify(link.masked, before), intent = ranked[0][0], p = ranked[0][1];
    if (BOXED.test(link.masked) && !(ctx && ctx.point)) return { intent: "no_area", p: 1, ranked, masked: link.masked, places: [], years: [], from: null, to: null, outside: [], f, bare: false, share: false, rank: false };
    if (PROJECT.test(f)) return { intent: "method", p: 1, ranked, masked: link.masked, places: [], years: [], from: null, to: null, outside: [], f, bare: false, share: false, rank: false };
    const content = link.masked.split(" ").filter((w) => w && w !== "xplace" && w !== "xyear" && !FILL.has(w)), rest = content.filter((w) => !REF.test(w) && !PCT.test(w));
    let places = link.places.filter((p) => !(["district", "side"].includes(p.kind) && !says("compare") && link.places.some((q) => q !== p && q.lat && q.kind !== "district" && (p.kind === "district" ? [p.name] : p.members.map((d) => d.district)).includes(G.districtOf(q.lon, q.lat))))), years = Y.list, from = Y.from, to = Y.to, rank = false, share = false, follows = false;
    if (content.length && !places.length && !years.length && !content.some((w) => intents.id.has("_" + w)) && !CONCEPTS.some(([, re]) => re.test(link.masked))) p = 0; // no known word at all
    if (!places.length && /\b((two|both) sides|iki yaka\w*)\b/.test(f)) places = ["european side", "asian side"].map((k) => index.at.get(k)[0]);
    const span = (list) => { years = [...new Set(list)].sort(); from = Math.max(FIRST, years[0]); to = Math.min(2026, years.at(-1)); }, drop = () => { years = []; from = to = null; };
    const named = places.length > 0, scoped = SCOPE.test(link.masked);
    let dated = years.length > 0 || from != null, placed = named || scoped;
    if (WHO.test(f) && !named) return { intent: "help", p: 1, ranked, masked: link.masked, places: [], years: [], from: null, to: null, outside: [], f, bare: false, share, rank: false };
    // "analyse Şile", "bu alanı analiz et"
    if (((ANALYSE.test(f) && (named || scoped || prev || content.length < 4)) || (named && ANALYSE_PLACE.test(f))) && places.length < 2 && !ABOUT_MAP.test(f) && !["much", "when", "why", "where", "become", "regrow", "compare", "image"].some(says))
      return { intent: "loss_amount", analysis: true, p: 1, ranked, masked: link.masked, places: named || scoped || !prev ? places : prev.places, years, from, to, outside: Y.outside, f, bare: false, share, rank };

    if (prev) {
      // years: "2026 instead of 2020", "two years later", "that summer", "those years", "in total"
      const swap = f.match(/\b(20\d\d|[12]\d)\w* (?:yerine|degil(?: de)?) (20\d\d|[12]\d)\b/) || f.match(/\bnot (20\d\d|[12]\d)(?: but)? (20\d\d|[12]\d)\b/), back = f.match(/\b(20\d\d) instead of (20\d\d)/), full = (y) => (+y < 100 ? 2000 + +y : +y);
      const [out, into] = swap ? [full(swap[1]), full(swap[2])] : back ? [+back[2], +back[1]] : [];
      const at = prev.years.length ? prev.years : prev.peak ? [prev.peak] : [], seen = ctx.years || [];
      if (out && into >= 2013 && into <= 2026) { span(prev.years.includes(out) ? prev.years.map((y) => (y === out ? into : y)) : [into]); follows = prev.years.includes(out); dated = true; }
      else if (dated && years.length === 1 && Y.list.length === 1 && (prev.intent === "compare_years" ? !content.length || intent === "compare_years" : intent === "compare_years" && prev.years.length === 1)) {
        const b = prev.years.length > 1 ? prev.years : prev.intent === "compare_years" ? [2013, 2026] : prev.years, y = years[0];
        if (b.length === 1) span([b[0], y]); else span(y > Math.min(...b) ? [Math.min(...b), y] : [y, Math.max(...b)]);
      } else if (!dated && ref && at.length && ["step", "range"].includes(ref.kind)) {
        const base = ref.dir > 0 ? Math.max(...at) : Math.min(...at), list = (ref.kind === "step" ? [ref.n] : [1, ref.n]).map((k) => base + ref.dir * k), ok = list.filter((y) => y >= 2013 && y <= 2026);
        if (ok.length) span(ok); else Y.outside.push(...list);
        dated = true;
      } else if (!dated && !ref && prev.intent === "show_year" && !rest.length && prev.years.length) {
        const k = /\b(next|sonraki\w*|siradaki\w*|further|forward|ileri)\b/.test(f) ? 1 : /\b(previous|onceki\w*|earlier|geri)\b/.test(f) ? -1 : 0, y = prev.years.at(-1) + k; // "next one"
        if (k && y >= 2013 && y <= 2026) { span([y]); follows = dated = true; }
      }
      if (!dated && ref) {
        if (ref.kind === "one" && at.length) { span([prev.years.length === 1 ? prev.years[0] : prev.peak || prev.years.at(-1)]); dated = true; }
        if (ref.kind === "many") { const b = prev.years.length > 1 ? prev.years : seen.length > 1 ? seen.slice(-2) : prev.years; if (b.length) span(b); dated = true; }
        if (ref.kind === "all") { dated = true; const own = new Set(ref.text.split(" ")); if (!rest.some((w) => !own.has(w)) && !/\b(how (much|many)|kac|ne kadar)\b/.test(f)) follows = true; } // the whole period
      }
      if (intent === "compare_years" && !years.length && !(ref && ref.kind === "all")) { const b = prev.years.length > 1 ? prev.years : seen.length > 1 ? seen.slice(-2) : []; if (b.length) { span(b); dated = true; } }

      // places: "the other side", "the first one", "back to the last one", "which of the three?"
      const both = THREE.test(f) && Math.max(prev.places.length, recent.length) > 2 ? (prev.places.length > 2 ? prev.places : recent.slice(-3)) : prev.places.length > 1 ? prev.places : recent.slice(-2), others = recent.filter((x) => !prev.places.includes(x)), all = ctx.all || [];
      if (!placed) {
        const pair = prev.places.length > 1 ? prev.places : all.length > 1 ? all : null, one = prev.places.length === 1 && prev.places[0];
        let hit = null;
        if (all.length > 1 && /\b(asked|mentioned|said|started|sor\w*|soyle\w*|yaz\w*|bahset\w*)\b/.test(f) && FIRST_ONE.test(f)) hit = [all[0]]; else if (pair && FIRST_ONE.test(f)) hit = [pair[0]]; else if (pair && SECOND_ONE.test(f)) hit = [pair[1]]; else if (pair && LAST_TWO.test(f)) hit = pair.slice(-2);
        else if (one && OTHER_ONE.test(f)) hit = one.kind === "side" ? ["european side", "asian side"].map((k) => index.at.get(k)[0]).filter((x) => x.name !== one.name) : others.slice(-1);
        else if (!dated && !rest.length && others.length && GO_BACK.test(f)) hit = others.slice(-1);
        if (hit && hit.length) { places = hit; placed = true; follows = follows || !rest.length; }
      }
      if (content.length && content.every((w) => PCT.test(w))) { share = true; follows = true; } // "and by percentage?"
      if (!placed && !Y.list.length && prev.places.length && both.length > 1 && content.length <= 6 && (content.length < 3 || ["tree", "loss", "most", "least", "regrow", "compare"].some(says) || /\b(more|less|better|worse|bigger|smaller|higher|lower|daha)\b/.test(f)) && /\b(which( one)?|who|hangisi\w*)\b/.test(f) && !says("district") && !/\b(year|yil\w*|sene\w*|when|zaman|summer|yaz\w*|class\w*|sinif\w*)\b/.test(f))
        return { intent: "compare_places", focus: intent === "regrowth" ? "regrowth" : intent === "tree_area" || prev.intent === "tree_area" ? "tree_area" : undefined, p: 1, ranked, places: both, years: dated ? years : prev.years, from: dated ? from : prev.from, to: dated ? to : prev.to, outside: Y.outside, f, bare: false, share, rank };
      if (intent === "compare_places" && prev.places.length > 1 && named && places.length === 1 && content.length && !says("compare") && !ADD.test(f) && !DROP.test(f)) { // "what stands at the airport now?" is no longer about the two
        const alone = classify(link.masked)[0];
        if (alone[1] >= 0.6 && !["compare_places", "show_place"].includes(alone[0])) [intent, p] = alone;
      }
      if (intent === "compare_places" && prev.places.length > 1 && named) { // "add Pendik", "leave Tuzla out"
        const less = DROP.test(f) ? places.filter((x) => prev.places.includes(x)) : [];
        if (less.length || places.length === 1 || ADD.test(f)) places = [...prev.places.filter((x) => !less.includes(x)), ...places.filter((x) => !prev.places.includes(x))].slice(-4);
      } else if (says("compare") && named && places.length === 1 && prev.places.length === 1 && /\b(it|them|onu|bunu|onunla|bununla)\b/.test(f)) { intent = "compare_places"; p = 1; } // "compare it with Riva"
      else if (!placed && both.length > 1 && (intent === "compare_places" ? p >= 0.4 || says("compare") : says("compare") && /\b(ikisi\w*|both|the two|bunlar\w*|onlar\w*|them)\b/.test(f))) { intent = "compare_places"; places = both; placed = true; }
      if (intent === "compare_places" && !places.length) [intent, p] = ranked[1];
    }

    // "compare it with the whole province"
    if (scoped && years.length < (named ? 2 : 1) && (named ? places.length === 1 : prev && prev.places.length === 1 && /\b(than|with|to|against|versus|vs|average|ile|la|le|gore|geneliyle|geneline|ortalama\w*)\b/.test(f))
      && (says("compare") || /\b(geneline|ortalamasina|ortalamaya) gore\b|\baverage\b/.test(f)) && !/\b(before|after|then|oncesi\w*|sonrasi\w*|eski|dunu)\b/.test(f))
      return { intent: "compare_places", p: 1, ranked, masked: link.masked, places: [(named ? places : prev.places)[0], PROVINCE], years, from, to, outside: Y.outside, f, bare: false, share, rank };

    const most = /\b(most|least|fewest|greenest|en (cok|az|fazla|yesil|agac\w*))\b/.test(f);
    if (prev && !named && most && ["loss_rank", "tree_area"].includes(prev.intent) && content.length <= 4 && !says("when") && ["loss_rank", "tree_area", "loss_amount"].includes(intent)) { // "and the least?", "en az yeşil olan?"
      intent = says("loss") ? "loss_rank" : says("tree") ? "tree_area" : prev.intent; if (intent === "tree_area") rank = true;
      if (!placed) { places = prev.places.filter((x) => x.kind === "side"); placed = true; }
    }
    const asks = says("show") && !rank && ["show_place", "show_year", "compare_years"].includes(intent) && p >= 0.5 && (named || years.length > 0); // "now show Şile"
    const bare = !asks && (follows || (!content.length && !says("compare")));
    if (bare && prev) {
      // "Peki Şile?", "and in 2016?", "this one?": the same question for a new place or year
      const keep = [...PLACED, "show_year", "show_layer", "compare_years", "compare_places", "loss_rank", "point_info"];
      if (keep.includes(prev.intent)) intent = prev.intent; else if (places.length || years.length) intent = places.length ? "loss_amount" : "show_year";
      if (intent === "compare_places" && places.length === 1) intent = "loss_amount";
      if (intent === "loss_rank" && places.length && places[0].kind !== "side") intent = "loss_amount";
      if (intent === "point_info" && places.length) intent = "show_place";
      if (intent === "show_year" && !years.length && places.length) { span(prev.years.length ? prev.years.slice(-1) : [2026]); dated = true; }
      if (years.length && dated && ["loss_when", "loss_to", "loss_cause", "regrowth"].includes(intent)) intent = "loss_amount";
      p = 1;
      if (!placed) places = intent === "loss_rank" || prev.rank ? prev.places.filter((x) => x.kind === "side") : prev.places;
      if (!dated && intent !== "show_year") { years = prev.years; from = prev.from; to = prev.to; }
    } else if (bare && (places.length || years.length) && /\b(ne kadar|kac|how (much|many))\b/.test(f)) { intent = "loss_amount"; p = 1; }
    else if (bare && places.length) { intent = places.length > 1 ? "compare_places" : years.length > 1 ? "compare_years" : years.length ? "show_year" : "show_place"; p = 1; }
    else if (bare && years.length) { intent = years.length > 1 ? "compare_years" : "show_year"; p = 1; }
    else if (prev) {
      const here = !ctx.point && HERE.test(f), deictic = here || /\b(orada\w*|orda\w*|orasi\w*|oraya|oranin|onu|onun|there|its?|that (place|area|district)|o (ilce|bolge|yer)\w*|bu (ilce|bolge)\w*|same place)\b/.test(f);
      if (deictic && !placed && !Y.list.length && prev.places.length && !first(LAYER_RE, f) && (says("show") || says("go")) && ["show_layer", "show_place", "show_year", "help", "out_of_scope", "point_info"].includes(intent)) { intent = "show_place"; p = 1; } // "show it on the map"
      if (deictic && !placed && prev.places.length && intent === "point_info" && (here || !says("point"))) { places = prev.places.slice(0, 1); placed = true; if (here) [intent, p] = ranked.find(([k]) => PLACED.has(k) && k !== "show_place"); } // no point was clicked: "here" is the place on the map
      if (content.length <= 2 && prev.intent === "landcover" && first(CLASS_RE.slice(0, -1), f)) { intent = "landcover"; p = 1; }
      if (!META.has(intent) && intent !== "point_info") {
        if (!placed && (intent !== "show_layer" || deictic || /\bfor (it|that|the same)\b/.test(f)) && (!prev.implied || (deictic && PLACED.has(intent)))) places = intent === "loss_rank" && !deictic && !/\b(rank(s|ed)?|among|kacinci|kac sirada)\b/.test(f) ? prev.places.filter((x) => x.kind === "side") : prev.places;
        if (!dated && (YEARLY.has(intent) || (intent === "landcover" && prev.intent === "landcover") || (intent === "loss_when" && prev.years.length > 1))) { years = prev.years; from = prev.from; to = prev.to; }
      }
    }
    // what the words say must fit what they name
    if (EARLIER.test(f) && places.length && !years.length) { intent = "compare_years"; p = Math.max(p, 0.95); }
    else if (INSTEAD.test(f) && !says("elsewhere") && !(intent === "out_of_scope" && p >= 0.5) && !(intent === "landcover" && says("class")) && !(intent === "point_info" && !places.length)) { intent = "loss_to"; p = Math.max(p, 0.95); }
    if (["loss_rank", "tree_area", "show_place"].includes(intent) && says("tree") && most && (says("district") || says("where")) && link.masked.split(" ").every((w) => TREES.test(w))) { intent = "tree_area"; rank = true; p = Math.max(p, 0.95); }
    if (["loss_amount", "tree_area"].includes(intent) && !rank && says("tree") && /\b(ne kadar|kac)\b/.test(f) && /\b(alan\w*|ortu\w*|var|mevcut)\b/.test(f) && link.masked.split(" ").every((w) => TREES.test(w) || HOW_MUCH.test(w))) { intent = "tree_area"; p = Math.max(p, 0.95); }
    if (["loss_rank", "loss_amount"].includes(intent) && (places.length || !says("district")) && (most || says("loss")) && /\b(hangi (yil|sene|yaz)|(which|what) (year|summer))\b/.test(f)) { intent = "loss_when"; p = Math.max(p, 0.9); }
    if (intent === "tree_area" && places.length === 1 && places[0].kind === "district" && /\b(greenest|en yesil\w*|rank\w*|kacinci|kac sirada)\b/.test(f)) rank = true; // "is Şile the greenest?"
    if (intent === "tree_area" && !named && !rank && most && /\b(which|hangi\w*|district\w*|ilce\w*)\b/.test(f)) { rank = true; places = places.filter((x) => x.kind === "side"); }
    if (intent === "compare_years" && places.length > 1 && !years.length && !/\b(before|after|then|old|once|sonra\w*|eski|dunu|2013)\b/.test(f)) intent = "compare_places";
    if (intent === "hansen" && says("show") && !/\b(what|how|why|does|did|who|same|agree\w*|nedir|ne|nasil|neden|niye|kim\w*)\b/.test(f)) intent = "show_layer";
    if (intent === "show_layer" && years.length && !first(LAYER_RE, f)) intent = "show_year"; // the open layer stays
    if (intent === "show_layer" && says("hansen") && /\b(nedir|ne demek|ne ise yarar|what (is|are|does)|whats)\b/.test(f)) intent = "hansen";
    if (/\b(largest|biggest|main) (\w+ ){0,2}(patch\w*|clearings?|spots?)\b|\ben (buyuk|genis) (\w+ ){0,2}(leke\w*|alan\w*|parca\w*|kesim\w*)\b/.test(f) && !places.length && !says("tree")) { intent = "loss_rank"; p = 1; }
    if (intent === "compare_years" && !years.length && LATEST.test(f)) intent = "show_year";
    if (intent === "loss_cause" && !says("why") && /\b(var mi|any)\b/.test(f)) intent = "loss_amount";
    const happened = /\b(happen\w*|ne(ler)? oldu\w*|what (has )?chang\w*|ne(ler)? degis\w*)\b/.test(f);
    if (places.length && (intent === "show_place" || (intent === "point_info" && !says("point"))) && (happened || (says("loss") && !says("show") && !says("go")))) intent = "loss_amount";
    if (intent === "show_year" && says("loss") && !["show", "image", "layer"].some(says)) intent = "loss_amount";
    const focus = ["regrowth", "tree_area"].includes(intent) ? intent : intent === "compare_places" && HAS_TREES.test(link.masked) && !says("loss") ? "tree_area" : undefined;
    if (places.length === 2 && places.every((x) => x.kind === "side") && ["loss_amount", "loss_rank", "tree_area", "regrowth"].includes(intent)) intent = "compare_places";
    if (places.length >= 2 && ["loss_amount", "loss_rank", "show_place"].includes(intent) && p < 0.95 && /xplace (nin |nun |da |de |daki |deki )?(ve|ile|la|le|and|or|vs|versus|mi|mu|veya|with) .{0,12}?xplace/.test(link.masked)) intent = "compare_places";
    if (intent === "compare_places" && places.length < 2) { if (places.length === 1 && prev && prev.places && prev.places.length === 1 && prev.places[0].name !== places[0].name) places = [prev.places[0], places[0]]; else intent = years.length >= 2 ? "compare_years" : places.length ? "loss_amount" : "loss_rank"; }
    if (intent === "show_place" && !places.length) intent = years.length ? "show_year" : "help";
    if (intent === "show_year" && !years.length) { if (LATEST.test(f)) years = [2026]; else intent = "compare_years"; }
    return { intent, focus: intent === "compare_places" ? focus : undefined, p, ranked, masked: link.masked, places, years, from, to, outside: Y.outside, f, bare, share, rank: rank || (bare && !!prev && prev.rank && intent === "tree_area" && !places.length) };
  }

  /* Finer topics inside one intent, for the questions about the map itself */
  const TOPICS = [
    ["help", "thanks", /\b(thanks?|tesekkur\w*|sag ?ol\w*)\b/],
    ["help", "greeting", /^(merhaba\w*|selam\w*|gunaydin|iyi (gunler|aksamlar)|hello|hi|hey|good (morning|evening))\b.{0,12}$/],
    ...["help", "out_of_scope", "unclear"].map((of) => [of, "greeting", /\b(duyuyor|duyabiliyor|duydun) mu(sun(uz)?)?\b|\bses(im|imi)? (geliyor|aliyor) mu(sun(uz)?)?\b|\b(can|do|did) you hear me\b/]),
    ["help", "assistant", WHO],
    ["help", "limits", /\b(goster(emez|emiyor|miyor|mez)\w*|goremez\w*|sinirl\w*|limit\w*|not show\w*|cannot|can ?t)\b/],
    ["method", "nbr", /\b(nbr|burn ratio)\b/],
    ["method", "models", /\b(model\w*|egit\w*|train\w*|sinir agi\w*|cnn|neural\w*|random forest|rastgele orman\w*|geoai|yapay zeka\w*|ai|algoritma\w*|algorithm\w*)\b/],
    ["method", "project", PROJECT],
    ["method", "data", /\b(data\w*|veri\w*|landsat|uydu\w*|satellite\w*|sentinel|cozunurluk\w*|resolution|goruntu\w*|images?|worldcover)\b/],
  ];
  const remember = (ctx, list) => { if (list.length) ctx.area = list.find((p) => p.kind === "area") || null; ctx.recent = [...(ctx.recent || []).filter((p) => !list.includes(p)), ...list].slice(-3); ctx.all = [...new Set([...(ctx.all || []), ...list])]; };
  /* The page has taken the box off the map */
  function forget(ctx) {
    const rest = (list) => (list || []).filter((p) => p.kind !== "area");
    if (!ctx.area && ctx.last && ctx.last.places.some((p) => p.kind === "area")) { ctx.last.places = rest(ctx.last.places); ctx.recent = rest(ctx.recent); ctx.all = rest(ctx.all); }
  }
  const rememberYears = (ctx, list) => { ctx.years = [...(ctx.years || []).filter((y) => !list.includes(y)), ...list].slice(-4); };
  async function answerLocally(raw, ctx) {
    const q = parse(raw, ctx), P = q.places[0], N = q.f.match(/\b(?:ilk|top|first) (\d+|[a-z]+)\b|\b(\d|10|[a-z]+) (?:ilce|district|yer|place|spot|patch)/), count = N ? +(N[1] || N[2]) || COUNT[N[1] || N[2]] || undefined : undefined;
    const kept = q.bare && ctx.last, order = LEAST.test(q.f) ? "least" : (kept && ctx.last.order) || "most", by = q.share || SHARE.test(q.f) ? "share" : (kept && ctx.last.by) || "area", span = { from_year: q.from || undefined, to_year: q.to || undefined };
    const loss = (focus) => tools.tree_loss({ place: P, ...span, focus });
    const lost = stranger(raw, q);
    let r;
    if (lost) r = noPlace(lost);
    else if (q.p < 0.28 && !q.places.length && !q.years.length) r = about("unclear");
    else switch (q.intent) {
      case "loss_amount": r = await loss(q.analysis ? "analysis" : undefined); break;
      case "loss_when": r = await loss("when"); break;
      case "loss_to": r = await tools.tree_loss({ place: P, ...span, focus: "to", land_class: first(CLASS_RE.slice(0, -1), q.f) }); break;
      case "loss_cause": r = await loss("cause"); break;
      case "regrowth": r = q.places.length > 1 ? await tools.compare_places({ places: q.places, focus: "regrowth" }) : await loss("regrowth"); break;
      case "tree_area": r = q.rank ? await tools.rank_tree_cover({ by: /greenest|en yesil/.test(q.f) ? "share" : by, order, place: P, count }) : q.places.length > 1 ? await tools.compare_places({ places: q.places, focus: "tree_area" }) : P || q.years.length !== 1 ? await loss("tree_area") : await tools.land_cover({ land_class: "Tree cover", from_year: 2013, to_year: q.years[0] === 2013 ? 2026 : q.years[0] }); break;
      case "loss_rank": r = await tools.rank_loss({ what: /ilce|district/.test(q.f) || !/\b(yer|yerler|leke\w*|alan|alanlar|nokta\w*|kesimler|spots?|patch\w*|places?|site\w*|location\w*|clearings?|where|nere\w*)\b/.test(q.f) ? "districts" : "patches", by, order, place: P, count, ...span }); break;
      case "landcover": r = await tools.land_cover({ place: P, land_class: first(CLASS_RE, q.f) || (q.bare && ctx.last ? ctx.last.cls : undefined), from_year: q.years.length > 1 ? Math.min(...q.years) : undefined, to_year: q.years.length ? Math.max(...q.years) : undefined }); break;
      case "compare_places": r = await tools.compare_places({ places: q.places, ...span, focus: q.focus }); break;
      case "compare_years": { const a = q.years.length ? Math.min(...q.years) : 2013, b = q.years.length > 1 ? Math.max(...q.years) : a === 2026 ? 2013 : 2026; r = await tools.show_on_map({ place: P, compare_from: a, compare_to: b, layer: /\b(loss|kayip|arazi|land cover|hansen)\b/.test(q.f) ? first(LAYER_RE, q.f) : "imagery" }); break; }
      case "show_place": r = await tools.show_on_map({ place: P, year: q.years[0] }); break;
      case "show_year": r = await tools.show_on_map({ place: P, year: q.years[0], layer: first(LAYER_RE.slice(0, 3), q.f) }); break;
      case "show_layer": r = await tools.show_on_map({ place: P, layer: first(LAYER_RE, q.f) || "loss", year: q.years[0] }); break;
      case "point_info": r = await tools.read_point(ctx.point || {}); break;
      default: r = about(TOPICS.reduce((t, [of, to, re]) => (t === of && re.test(q.f) ? to : t), q.intent));
    }
    if (q.outside.length && !q.years.length) r = { ...about("out_of_scope"), chips: r.chips };
    if (!r.data || r.data.topic !== "unclear") ctx.before = q.intent;
    if (!META.has(q.intent) && r.data && r.data.topic !== "unclear") {
      const topic = q.places.length ? q.places : r.place ? [r.place] : [];
      ctx.last = { intent: q.intent, places: topic, years: q.years, from: q.from, to: q.to, cls: first(CLASS_RE, q.f) || (q.bare && ctx.last ? ctx.last.cls : undefined), order, by, rank: q.rank, peak: r.data.peak_year, implied: !q.places.length && !!r.place };
      remember(ctx, topic);
      rememberYears(ctx, q.years);
    } else if (q.places.length) { ctx.last = { ...(ctx.last || { intent: null, years: [], from: null, to: null }), places: q.places, implied: false }; remember(ctx, q.places); } // "Is it less accurate in Adalar?"
    return { ...r, intent: q.intent, query: q };
  }

  /* ------------------------------------------------------------ the answer */
  /* The answer in words. Several results give their first sentences only. */
  const LEAD = [
    [/\bkac (tane |adet )?agac\w*|\bagac sayisi|\bhow many trees\b|\bnumber of trees\b/, { en: "The map measures area, it does not count single trees.", tr: "Harita ağaçları tek tek saymıyor, alanı ölçüyor." }],
    [/\byan(gin\w*|di|mis|an|mak\w*)\b|\b(wild)?fires?\b|\bburn\w*\b/, { en: "The map cannot tell a fire from cutting.", tr: "Harita yangınla kesimi birbirinden ayıramıyor." }],
  ];
  function phrases(x) { return x.split(/(?<=[.!?]) (?=["A-ZÇĞİÖŞÜ0-9])/); }
  function words(used, l, raw) {
    const text = used.length === 1 ? used[0].say(l) : [...new Set(used.map((u) => phrases(u.say(l))[0]))].join(" ");
    const lead = used.some((u) => /_loss$|^compare_places$/.test(u.name)) && LEAD.find(([re]) => re.test(fold(raw)));
    return lead ? `${lead[1][l]} ${text}` : text;
  }

  /* What the voice may say; the rest is on the screen */
  function brief(text, n = 1) { return phrases(text).slice(0, n).join(" "); }
  const voice = (used, l, raw) => { const lead = LEAD.find(([re]) => re.test(fold(raw)) && used.some((u) => /_loss$/.test(u.name))); return chain(lead && lead[1][l], used.map((u) => (u.aloud ? u.aloud(l) : brief(u.say(l))))); };

  const LOSS = new Set(["loss_amount", "loss_when", "loss_to", "loss_cause", "loss_rank", "compare_places"]);

  const offer = (ctx, r, l) => (ctx.offered = r.chips ? r.chips(l) : []);

  /* ctx = { ui, point, turns, last } lives as long as the conversation */
  async function ask(raw, ctx) {
    await ready();
    ctx.turns = ctx.turns || [];
    await loadIntents(ctx.intentsUrl);
    const l = ctx.lang = detectLang(raw, ctx.lang || ctx.ui); // "2021?" stays in the language of the question before it
    forget(ctx);
    const r = await answerLocally(raw, ctx), used = [{ ...r, name: LOSS.has(r.intent) ? "tree_loss" : "" }], text = words(used, l, raw);
    ctx.turns.push({ role: "user", text: raw }, { role: "model", text });
    return { lang: l, text, aloud: voice(used, l, raw), card: r.card, view: r.view, chips: offer(ctx, r, l), intent: r.intent, query: r.query };
  }

  /* A place picked from a list or the map: the same tool, without reading a sentence */
  async function place(p, ctx, l) {
    await ready();
    const r = await tools.tree_loss({ place: p }), text = r.say(l);
    ctx.last = { intent: "loss_amount", places: [p], years: [], from: null, to: null };
    ctx.before = "loss_amount";
    remember(ctx, [p]);
    ctx.turns.push({ role: "user", text: nm(p.name, l) }, { role: "model", text });
    return { lang: l, text, aloud: voice([r], l, ""), card: r.card, view: r.view, chips: offer(ctx, r, l) };
  }

  /* A box drawn on the map, [west, south, east, north]: from now on "here" and "this area" mean it */
  async function area(b, ctx, l) {
    const [w, s, e, n] = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])], rad = Math.PI / 180;
    const wide = 6378.137 * (e - w) * rad, high = Math.sin(n * rad) - Math.sin(s * rad);
    // rim: the 60 m pixels along the border are in or out as a whole
    ctx.area = { kind: "area", name: "Selected area", box: [w, s, e, n], km2: 6378.137 * wide * high, rim: 0.06 * (wide * Math.cos(n * rad) + 6378.137 * (n - s) * rad) };
    ctx.point = null;
    return place(ctx.area, ctx, l);
  }

  async function readPoint(lon, lat, l) {
    await ready();
    const r = await tools.read_point({ lon, lat });
    return { lang: l, text: r.say(l), aloud: voice([r], l, ""), card: r.card, view: r.view, chips: [] };
  }

  global.GeoBot = { NAME, words, voice: (...x) => voice(...x).replace(/\|/g, " "), ask, place, area, readPoint, ready, loadIntents, linkPlaces, readYears, yearRef, parse, features, classify, tools, detectLang, names: nm, CLASS, SHORT, num, ha, pc, pcs };
})(typeof window === "undefined" ? globalThis : window);
