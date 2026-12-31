// Cross-validated accuracy of the whole local reader (classifier plus the page's rules): single questions
// without conversation, and whole conversations in which the reader keeps its own memory of the turns.
// Usage: node bot_rules_cv.mjs (after 14_bot_intents.py)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const web = new URL("../site/", import.meta.url), dir = new URL("../results/chatbot/folds/", import.meta.url);
const real = globalThis.fetch; // the page's requests for its own files are answered from the folder site/
globalThis.GEO_DATA_BASE = "data/";
globalThis.fetch = async (u) => (String(u).startsWith("data:") ? real(u) : new Response(readFileSync(new URL(u, web))));
for (const f of ["core", "bot"]) (0, eval)(readFileSync(new URL(`assets/${f}.js`, web), "utf8"));
await GeoBot.ready();
const same = (a, b) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
const single = [], turns = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(new URL(file, dir), "utf8")), convs = {};
  await GeoBot.loadIntents("data:application/json," + encodeURIComponent(JSON.stringify(d.model)));
  for (const r of d.rows) {
    if (r.conv != null) { (convs[r.conv] ||= []).push(r); continue; }
    const q = GeoBot.parse(r.q, {});
    single.push({ ...r, got: { intent: q.intent }, model: q.ranked[0][0] === r.intent, i: q.intent === r.intent, l: GeoBot.detectLang(r.q, r.lang === "tr" ? "en" : "tr") === r.lang, top: q.ranked.slice(0, 3) });
  }
  for (const c of Object.values(convs)) {
    const ctx = { ui: "en", point: null, turns: [], last: null };
    for (const t of c.sort((a, b) => a.turn - b.turn)) {
      const { query: q } = await GeoBot.ask(t.q, ctx), got = { intent: q.intent, places: q.places.map((p) => p.name), years: q.years };
      turns.push({ ...t, prev: t.turn ? c[t.turn - 1].intent : null, got, model: q.ranked[0][0] === t.intent, i: got.intent === t.intent, p: same(got.places, t.want.places), y: same(got.years, t.want.years), top: q.ranked.slice(0, 3) });
    }
  }
}
const pc = (l, f) => ((100 * l.filter(f).length) / l.length).toFixed(1), by = (l, f) => `${pc(l, f)} (tr ${pc(l.filter((o) => o.lang === "tr"), f)}, en ${pc(l.filter((o) => o.lang === "en"), f)})`, ok = (o) => o.i && o.p && o.y;
const F = turns.filter((o) => o.turn), A = turns.filter((o) => !o.turn);
console.log(single.length, "single questions | classifier", by(single, (o) => o.model), "| with rules", by(single, (o) => o.i), "| language", pc(single, (o) => o.l));
console.log(A.length, "first turns | intent", by(A, (o) => o.i), "| all", by(A, ok));
console.log(F.length, "follow-ups | classifier", by(F, (o) => o.model), "| intent", by(F, (o) => o.i), "| places", by(F, (o) => o.p), "| years", by(F, (o) => o.y), "| all", by(F, ok));
const line = (o) => `${o.intent} -> ${o.got.intent} | ${o.prev ? `[${o.prev}] ` : ""}${o.q} | ${o.want ? `want ${o.want.places.join("+") || "-"} ${o.want.years.join(",") || "-"} got ${o.got.places.join("+") || "-"} ${o.got.years.join(",") || "-"}` : ""} | ${o.top.map(([l, p]) => `${l} ${p.toFixed(2)}`).join(", ")}`;
writeFileSync(new URL("wrong.txt", dir), single.filter((o) => !o.i).map(line).sort().join("\n"));
writeFileSync(new URL("wrong_turns.txt", dir), F.filter((o) => !ok(o)).map((o) => `${o.i ? "." : "I"}${o.p ? "." : "P"}${o.y ? "." : "Y"} ${line(o)}`).sort().join("\n"));
