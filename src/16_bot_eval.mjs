// Blind test of the GeoChatBot (classifier and rules). Usage: node 16_bot_eval.mjs [question file]
// A question counts when intent, places and years are all as labelled.
import { readFileSync, writeFileSync } from "node:fs";
const web = new URL("../site/", import.meta.url), file = process.argv[2] || new URL("../results/chatbot/test_1.json", import.meta.url);
const real = globalThis.fetch; // the page's requests for its own files are answered from the folder site/
globalThis.GEO_DATA_BASE = "data/";
globalThis.fetch = async (u) => (String(u).startsWith("data:") ? real(u) : new Response(readFileSync(new URL(u, web))));
for (const f of ["core", "bot"]) (0, eval)(readFileSync(new URL(`assets/${f}.js`, web), "utf8"));
await GeoBot.ready();

const same = (a, b) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
const T = JSON.parse(readFileSync(file, "utf8")), out = [];
for (const it of [...T.single, ...T.followups]) {
  const ctx = { ui: it.lang === "tr" ? "en" : "tr", point: null, turns: [], last: null };
  let r;
  for (const q of it.turns || [it.q]) r = await GeoBot.ask(q, ctx);
  const got = { intent: r.query.intent, places: r.query.places.map((p) => p.name), years: r.query.years };
  out.push({ ...it, got, answer: r.text, lang_ok: r.lang === it.lang, intent_ok: got.intent === it.intent, places_ok: same(got.places, it.places), years_ok: same(got.years, it.years) });
}
const S = out.filter((o) => o.q), F = out.filter((o) => o.turns), ok = (o) => o.intent_ok && o.places_ok && o.years_ok, n = (l, f) => `${l.filter(f).length}/${l.length}`;
for (const [name, l] of [["single", S], ["  tr", S.filter((o) => o.lang === "tr")], ["  en", S.filter((o) => o.lang === "en")], ["follow-ups", F]])
  console.log(name.padEnd(11), "all", n(l, ok), "| intent", n(l, (o) => o.intent_ok), "| places", n(l, (o) => o.places_ok), "| years", n(l, (o) => o.years_ok), "| language", n(l, (o) => o.lang_ok));
console.log(Object.entries(Object.groupBy(S, (o) => o.intent)).map(([k, l]) => `${k} ${n(l, ok)}`).join("  "));
writeFileSync(new URL("../results/chatbot/last_run.json", import.meta.url), JSON.stringify(out, null, 1));
