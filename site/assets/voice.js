/* Sound of the GeoChatBot. GeoVoice.read() speaks one written answer. The sound comes from recordings that belong to
   this site, no server takes part. */
(function () {
  "use strict";
  const here = document.currentScript.src;
  let ac = null;

  /* Browsers allow sound only after a tap, so this runs inside one */
  function wake() {
    if (!window.AudioContext) return null;
    ac = ac || new AudioContext();
    if (ac.state !== "running") ac.resume().catch(() => {});
    return ac;
  }

  /* An answer read aloud from the recordings (data/voice, on the live site only).
     The text is a row of pieces, "Şile ilçesinde|1.523 hektar ormanlık alan|kalıcı olarak kaybedildi;|en çok da 2024'te.":
     every piece is a recording. */
  const HOME = here.replace(/assets\/voice\.js.*/, "data/voice/");
  const PAUSE = { ",": 0.12, ";": 0.24, ":": 0.2, ".": 0.36, "?": 0.36 }; // seconds after a piece, by its last mark
  const packs = new Map();
  let index = null;
  const list = () => (index = index || fetch(HOME + "index.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("voice " + r.status); return r.json(); }).catch((e) => { index = null; throw e; }));

  /* One bundle of recordings, named by its content. Decoders cut different amounts off the start, so every bundle has a pulse at 50 ms. */
  function pack(name) {
    if (!packs.has(name)) packs.set(name, fetch(`${HOME}${name}.m4a`).then((r) => { if (!r.ok) throw new Error("voice " + r.status); return r.arrayBuffer(); }).then((b) => ac.decodeAudioData(b)).then((buf) => {
      const x = buf.getChannelData(0), end = Math.min(x.length, buf.sampleRate * 0.25);
      let at = 0;
      for (let i = 1; i < end; i++) if (Math.abs(x[i]) > Math.abs(x[at])) at = i;
      return { buf, shift: at / buf.sampleRate - 0.05 };
    }).catch((e) => { packs.delete(name); index = null; throw e; })); // perhaps the recordings are newer than this index
    return packs.get(name);
  }

  /* A piece is known by its text without capitals and marks; a "." at its end: the voice falls there */
  const key = (p) => p.replace(/[,;:.?]$/, "").toLowerCase() + (/[;.?]$/.test(p) ? "." : "");
  /* The parts of a number: "1.523 hektar ..." = "1 bin" + "523 hektar ...", this = "5 yüz" + "23 hektar ...", "yüzde 12,5'i" = "yüzde 12" + "virgül 5'i" */
  function split(p, tr) {
    let m = p.match(/^(\d+)[.,](\d{3}) (.+)$/);
    if (m) return [`${m[1]} ${tr ? "bin" : "thousand"}`, +m[2] ? `${+m[2]} ${m[3]}` : m[3]];
    if ((m = p.match(/^(\d)(\d\d) (.+)$/))) return [`${m[1]} ${tr ? "yüz" : +m[2] ? "hundred and" : "hundred"}`, m[2] + m[3] === "01bin" ? "01 bin" : +m[2] ? `${+m[2]} ${m[3]}` : m[3]]; // 301 bin: "üç yüz bir bin"
    if ((m = p.match(/^(yüzde \d+),(\d.*)$/))) return [m[1], "virgül " + m[2]];
    return (m = p.match(/^(\d+)\.(\d percent)$/)) && [m[1], "point " + m[2]];
  }
  /* The keys a piece is spoken with: its own, or those of its parts when a number has no recording of its own */
  const keys = (p, tr, has) => { const k = key(p), s = !has(k) && split(p, tr); return s ? s.flatMap((x) => keys(x, tr, has)) : [k]; };

  /* The recordings a text needs, [bundle, start, length, pause after it]. A place without a recording is "burası", "this
     place"; a sentence with any other piece missing is left out. */
  function row(text, lang, all) {
    const tr = lang === "tr", find = (k) => all[lang][k] || all.tr[k];
    return text.split(/(?<=[.?])\|/).flatMap((sentence) => {
      const P = sentence.split("|"), out = P.flatMap((p, i) => keys(p, tr, find).map((k, j, l) => {
        const r = find(k) || (/^\p{Lu}.*[^.;?]$/u.test(p) && !/ (ilçesinde|genelinde)$/.test(p) && find(tr ? (/^çevresindeki/.test(P[i + 1]) ? "buranın" : "burası") : "this place"));
        if (!r) console.warn("no recording:", k);
        return r && [r[0], r[1] / 1000, r[2] / 1000, j < l.length - 1 ? 0 : PAUSE[p.at(-1)] || 0.05];
      }));
      return out.every(Boolean) ? out : [];
    });
  }

  /* { done, stop(), level }: done resolves when the last sound has left the loudspeaker, or on stop() */
  function read(text, lang) {
    wake();
    const ear = ac.createAnalyser(), wave = new Float32Array(512), on = new Set();
    ear.fftSize = 512;
    ear.connect(ac.destination);
    let over = false, finish;
    const end = new Promise((f) => { finish = f; });
    const play = async (again) => {
      const all = await list(), parts = row(text, lang, all);
      let t = 0, last = null;
      parts.forEach((p) => pack(all.files[p[0]]).catch(() => {})); // all at once, played in order
      for (const [n, from, long, pause] of parts) {
        const got = await pack(all.files[n]).catch((e) => { if (again || t) throw e; });
        if (over) return;
        if (!got) return play(true); // once more with a new index
        const { buf, shift } = got;
        const s = ac.createBufferSource();
        s.buffer = buf;
        s.connect(ear);
        t = Math.max(t, ac.currentTime + 0.03);
        s.start(t, from + shift, long);
        t += long + pause;
        on.add(s);
        last = new Promise((f) => { s.onended = () => { on.delete(s); f(); }; });
      }
      await last;
      await new Promise((f) => setTimeout(f, 1000 * (ac.outputLatency || ac.baseLatency || 0)));
    };
    return {
      done: Promise.race([play(), end]),
      stop() { over = true; for (const s of on) { s.onended = null; s.stop(); } on.clear(); finish(); },
      get level() { ear.getFloatTimeDomainData(wave); return Math.sqrt(wave.reduce((a, v) => a + v * v, 0) / wave.length); },
    };
  }

  const RECORDED = []; // languages with recordings: ["tr", "en"] on the live site, none in this copy, so nothing is read aloud
  window.GeoVoice = { wake, read, key, keys, row, can: (lang) => !!window.AudioContext && RECORDED.includes(lang) };
})();
