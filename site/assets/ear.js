/* Ear of the GeoChatBot: the speech recognition of the browser turns speech into text, no server of this site takes
   part. GeoEar.hear() listens to one question. A recogniser ends when it likes and writes what it likes, so this file
   keeps the words when it ends early, waits for the end of the sentence and, of several readings of the same sound,
   takes the one with the places and years that the GeoChatBot knows. */
(function () {
  "use strict";
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition, Phrase = window.SpeechRecognitionPhrase, synth = window.speechSynthesis;
  const fold = GeoCore.fold, agent = navigator.userAgent, TAG = { tr: "tr-TR", en: "en-US" };
  const ios = /iP(hone|ad|od)/.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1), phone = ios || /Android/.test(agent);
  const QUIET = 45000; // the microphone does not stay open when nobody speaks
  const SHORT = 1000, MIDDLE = 1700, LONG = 2500;

  /* --------------------------------------------------- end of the question
     Read from the last words, with places and years as xplace and xyear. A Turkish sentence ends with its verb, so
     one that stops at a noun, a case ending or a linking word goes on; an English one stops nearly anywhere, but not
     after an article or a preposition. */
  const MORE = {
    tr: /(^| )(x(place|year|city) (d[ea]|t[ea]|d[ea]n|t[ea]n|n[iu]n|[iu]n|ile|y?l[ea]|y?[ea]|y?[iu]|ki)|ile|ve|veya|ya|ama|ancak|yani|icin|gibi|gore|beri|yana|sonra|once|boyunca|bu|su|o|bir|iki|uc|en|daha|cok|az|her|hangi|hem|mesela|simdi|bana|sen|ben|peki|acaba|toplam|yuzde|son|ilk|ayni|baska|butun|yeni|eski|geri|yeniden|kadari|olan|giden|neye|onu|agac|agaclik|orman|ormani|ormanlik|kayip|kaybi|arazi|alan|ortusu|hansen|e+|i+|h?m+|sey|hani|\w+(lar|ler|l[ae]rin|n[iu]n|[dt][ea]ki|[ns][dt][ea]n?|[iu]n[dt][ea]n?|yil[dt]a|[iu]l[ae]n|[iu]n[iu]))$/,
    en: /(^| )(the|an?|in|of|on|at|for|to|from|by|with|near|around|about|between|and|or|but|than|as|is|are|was|were|be|been|do|does|did|has|have|had|can|could|will|would|should|what|whats|which|who|how|much|many|why|when|where|i|m|d|you|we|they|my|your|its|our|their|these|those|tell|show|give|let|compare|so|because|if|like|just|very|since|until|during|into|over|under|after|before|any|some|more|each|every|per|also|not|whole|total|new|two|tree|land|same|last|s|u+m+|u+h+|e+r+|h+m+)$/,
  };
  const DONE = {
    tr: /(^| )((kayip|kaybi|olan|eden) hangi \w+|en (cok|az|fazla) .+ (ilce|yil|yer)(ler|lar)?|(kayip|kaybi|alani|miktari|orani) (ne kadar|kac( hektar)?)|ne kadar dogru|var|yok|ne|nere(si|de)|nerde|hangi(si|leri)|kim|nasil|neden|niye|lutfen|ac|goster|anlat|soyle|getir|git|gec|don|bak|yap|ver|al|incele|ozetle|acikla|listele|sirala|hesapla|karsilastir|kiyasla|lazim|olsun|gelsin|gorunsun|istiyorum|isterim|olur|eder|neymis|neydi|kadarmis|tesekkurler|tesekkur ederim|sag ?ol|m[iu](s[iu]n(iz)?|y[iu][mz]|yd[iu]|ym[iu]s)?|\w{2,}([dt][iu]|m[iu]s|[dt][iu]r|[iu]yor|[ae]c[ae]k|sene|sana|[ae]lim|[ae]yim)(m|n|k|l[ae]r|d[iu]r)?)$/,
    en: /(^| )(x(place|year|city)|please|here|there|today|now|again|too|back|percent|satellite|happened|recovered|thanks|you|worst|most|least|(lost|most) (trees|forest|loss)|share|by area|side by side|made|the map|layer|nbr|mean)$/,
  };
  const PAIR = /\b(karsilastir\w*|kiyasla\w*|compar\w+|versus|vs|between)\b/;
  // sounds between two sentences, and the state that a screen reader has just read aloud
  const NOTHING = /^((tamam|anladim|evet|hayir|super|guzel|harika|okey|peki|acaba|yani|sey|hani|dinliyor|ok|okay|yes|yeah|no|well|so|right|great|nice|listening|a+h+|o+h*|e+|i+|h[iu]|h?m+|u+[mh]+|e+r+) ?)*$/;
  const AGAIN = /^((lutfen|pardon|sorry|please|can you|could you) )*((bir (kez )?daha|tekrar) (soyle|oku|anlat|et|eder|soyler|okur|anlatir)\w*( misin(iz)?)?|tekrarla\w*( misin(iz)?)?|bir (kez )?daha|(seni |tam )?(duyamadim|duymadim|anlamadim)|ne dedin(iz)?|repeat( it| that| the answer)?|say (it|that) again|once more|one more time|pardon|what did you say)( lutfen| please)?$/;
  const BYE = /^((tamam|peki|ok|okay|no|great|well|cok|sag ?ol(un)?|eyvallah|tesekkur(ler)?( ederim| ederiz)?|thanks|thank you|thank you very much) )*((benden )?bu kadar( yeter(li)?)?|yeter(li)?|(sohbeti |mikrofonu |konusmayi )?(kapat|bitir)(abilirsin|alim|ir misin)?|baska (bir )?(sorum|soru|sey) yok|gorusuruz|gorusmek uzere|hosca ?kal(in)?|that s (all|it)|that is (all|it)|that (will|ll) be all|nothing else|i m done|we re done|stop( listening)?|(close|end|stop) (it|the (chat|voice chat|conversation|microphone))|good ?bye|bye( bye)?|see you( later)?)( (tesekkur(ler)?( ederim)?|sag ?ol|thanks|thank you|for now|then))*$/;

  const sure = (know, or) => { try { return know(); } catch { return or; } }; // places and classifier may still be on their way
  /* How long a silence ends the question, in ms */
  const pause = (text, lang, ctx) => sure(() => {
    const q = GeoBot.parse(text, ctx), l = GeoBot.linkPlaces(text), m = l.masked.trim();
    // "compare it with Beykoz" has its other place in the question before, "compare Beykoz" still waits for one
    const two = lang === "tr" || /\b(with|to|and|vs|versus)\b/.test(m) ? q : { places: l.places, years: GeoBot.readYears(text).list };
    if (PAIR.test(m) && two.places.length < 2 && two.years.length < 2 && !/hansen/.test(m)) return LONG;
    return q.p >= 0.5 && DONE[lang].test(m) ? SHORT : MORE[lang].test(m) ? LONG : MIDDLE;
  }, MIDDLE);

  /* ------------------------------------------------- choice of the words */
  // Chrome on Android writes the words so far again in the next result, the others go on after them
  const join = (parts) => parts.reduce((a, b) => (fold(b).startsWith(fold(a)) ? b : `${a} ${b}`), "").replace(/\s+/g, " ").trim();

  /* How well a reading fits this map: places and years it knows, then a clear kind of question. Small quarters count
     little, many of them are also ordinary words. */
  const WEIGHT = { side: 0.6, district: 0.6, site: 0.6, corridor: 0.6, hotspot: 0.6, town: 0.6, village: 0.25 };
  const fit = (text, ctx) => sure(() => {
    const { places, fuzzy } = GeoBot.linkPlaces(text), y = GeoBot.readYears(text);
    return GeoBot.parse(text, ctx).p + places.reduce((a, p) => a + (WEIGHT[p.kind] || 0.1), 0) - 0.3 * fuzzy.length + 0.3 * (y.list.length - y.outside.length);
  }, 0);

  /* parts: for every piece of the sentence its readings, the recogniser's favourite first */
  function choose(parts, ctx) {
    const at = parts.map((p) => p[0]);
    parts.forEach((p, i) => {
      if (p.length < 2) return;
      const worth = p.map((x, k) => fit(join(at.with(i, x)), ctx) - 0.15 * k);
      at[i] = p[worth.indexOf(Math.max(...worth))];
    });
    return join(at);
  }

  /* Names that the recogniser has taken apart ("bey koz", "arnavut köyde") or taken for a more famous one. "Sarı yer"
     stays: it can also be a yellow place on the map. Sounds of thinking go. */
  function mend(text) {
    const w = text.replace(/(?<!\p{L})(ı{2,}|e{2,}|h+m+|u+[mh]+)(?!\p{L})\s*/giu, "").replace(/(?<!\p{L})(şili|chile|sheila)(?!\p{L})/giu, "Şile").split(" "), known = (x) => sure(() => { const l = GeoBot.linkPlaces(x); return l.places.length && !l.fuzzy.length; }, false);
    for (let i = 0; i < w.length - 1; i++) for (const n of [3, 2]) {
      const some = w.slice(i, i + n), one = some.join("").toLocaleLowerCase("tr");
      if (some.length === n && !/\d|^sarıyer/.test(one) && !/['’]/.test(some.slice(0, -1).join("")) && !some.some(known) && known(one)) w.splice(i, n, one.charAt(0).toLocaleUpperCase("tr") + one.slice(1));
    }
    return w.join(" ");
  }

  /* Chrome also takes names to listen for, but only where it recognises on the computer itself; with its server it
     answers them with an error. So they are used where the language is already installed, nothing is downloaded. */
  const names = {};
  async function prepare(lang) {
    await Promise.all([GeoBot.ready(), GeoBot.loadIntents()]);
    if (lang in names || !Phrase || !Recognition.available) return;
    names[lang] = null;
    if ((await Recognition.available({ langs: [TAG[lang]], processLocally: true })) !== "available") return;
    const { places } = await GeoCore.loadData();
    names[lang] = places.filter((p) => /^(district|site|hotspot)$/.test(p.kind)).map((p) => new Phrase(GeoBot.names(p.name, lang), 3));
  }

  /* ------------------------------------------------------------ listening */
  /* Safari on iOS 27 is deaf from the second session on, unless the device has spoken just before and no session was
     cut short (WebKit bug 321436). So there a silent word comes first and a session ends by itself. */
  const prime = () => new Promise((go) => {
    const u = new SpeechSynthesisUtterance("a"), late = setTimeout(() => { u.onend = null; synth.cancel(); go(); }, 1200);
    u.volume = 0;
    u.onend = u.onerror = () => { clearTimeout(late); go(); };
    synth.speak(u);
  });

  let last = Promise.resolve(), begun = false, opened = false;
  const off = () => last; // resolves when the recogniser has let go of the microphone

  /* Listens until a question is complete. on = { open(), heard(text), said(text), fail(reason) }: open whenever a
     session has begun, heard with the words so far, then said or fail once and nothing more.
     Reasons: quiet, or the name of an error of SpeechRecognition. */
  function hear(lang, ctx, on) {
    let rec = null, kept = "", text = "", final = true, over = false, asked = false, tries = 0, timer = 0, quiet = 0, beat = 0, free;
    const before = last;
    last = new Promise((f) => { free = f; });
    prepare(lang).catch(console.warn);

    function end(tell, own) {
      if (over) return;
      over = true;
      clearTimeout(timer);
      clearTimeout(quiet);
      const r = rec, cut = () => { if (rec) r.abort(); setTimeout(free, 800); }; // some recognisers never report their end
      if (!r) free(); else if (own && ios) setTimeout(cut, 2500); else cut();
      tell();
    }
    const awake = () => { clearTimeout(quiet); quiet = setTimeout(() => end(() => on.fail("quiet")), QUIET); };
    const finish = () => end(() => on.said(mend(text).slice(0, 200)), true);
    const rest = () => { clearTimeout(timer); timer = setTimeout(settle, pause(text, lang, ctx)); };
    /* The silence was long enough. Words that are still a guess get their last reading, with the alternatives, when
       the recogniser is stopped; a known place or year needs no second look. */
    function settle() {
      if (final || !rec || fit(text, ctx) > 1.2) return finish();
      asked = true;
      if (!ios) rec.stop();
      timer = setTimeout(finish, 700);
    }

    function session() {
      if (over) return;
      const r = rec = new Recognition(), local = names[lang], since = performance.now();
      let fault = "";
      r.lang = TAG[lang];
      r.interimResults = true;
      r.maxAlternatives = 5;
      r.continuous = !phone; // Chrome on Android repeats itself in this mode, Safari on iOS loses its hearing
      if (local) { r.processLocally = true; r.phrases = local; }
      r.onstart = () => {
        opened = true;
        if (over) return;
        if (text && phone) rest(); // the pause between two sessions was not one of the speaker
        on.open();
      };
      r.onspeechstart = () => { beat = performance.now(); };
      r.onresult = (e) => {
        beat = performance.now();
        if (over) return;
        tries = 0;
        const list = Array.from(e.results), parts = list.map((x) => Array.from(x, (a) => a.transcript.trim()).filter(Boolean)).filter((x) => x.length);
        const now = choose(kept ? [[kept], ...parts] : parts, ctx), same = fold(now) === fold(text), idle = NOTHING.test(fold(now));
        text = now;
        final = !list.length || list[list.length - 1].isFinal;
        on.heard(idle ? "" : text);
        if (asked && final && !idle) return finish();
        if (same) return;
        awake();
        asked = asked && !ios;
        if (idle) clearTimeout(timer); else if (text.length > 200) finish(); else if (!asked) rest();
      };
      r.onerror = (e) => { fault = e.error; };
      r.onend = () => {
        rec = null;
        if (over) return free();
        if (asked) return finish();
        if (NOTHING.test(fold(text))) text = "";
        kept = text;
        final = true;
        if (local && /^(phrases|language)-not-supported$/.test(fault)) { names[lang] = null; fault = ""; }
        // silence is no failure, also where Safari calls it "aborted". A busy microphone or a lost line gets two more tries
        const failed = /^(not-allowed|service-not-allowed|audio-capture|network|language-not-supported)$/.test(fault);
        if (failed && (tries >= 2 || !(/^(audio-capture|network)$/.test(fault) || (fault === "not-allowed" && opened)))) return text ? finish() : end(() => on.fail(fault));
        if (text && phone && pause(text, lang, ctx) < LONG) return finish(); // a phone ends a session after a silence of its own
        tries = failed || performance.now() - since < 800 ? tries + 1 : 0;
        setTimeout(session, Math.min(3000, 120 * 2 ** tries));
      };
      const go = () => { if (over) { rec = null; return free(); } r.start(); };
      if (ios && begun) prime().then(go); else {
        if (ios) synth.speak(new SpeechSynthesisUtterance("")); // inside the tap, so that the silent words may follow without one
        go();
      }
      begun = true;
    }

    awake();
    if (begun) before.then(session); else session(); // the first one has to begin inside the tap
    return {
      stop: () => end(() => {}),
      get text() { return NOTHING.test(fold(text)) ? "" : text; },
      /* A recogniser tells no loudness and a second line to the microphone would silence it on Android and be muted on
         iOS, so the level follows its events: it jumps with every new word and falls in between */
      get level() { return over ? 0 : 0.0006 + 0.1 * Math.exp((beat - performance.now()) / 260); },
    };
  }

  window.GeoEar = { able: !!Recognition, hear, off, bye: (text) => BYE.test(fold(text)), again: (text) => AGAIN.test(fold(text)), pause, choose, mend };
})();
