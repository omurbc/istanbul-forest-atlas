// Runs the page's own place linking and feature extraction over the training questions and conversations, so
// that training and browser see the same input. Usage: node bot_mask.mjs out.json file.jsonl ...
// train_*.jsonl: one question per line; conv_*.jsonl: one conversation per line.
import { readFileSync, writeFileSync } from "node:fs";
const web = new URL("../site/", import.meta.url);
const real = globalThis.fetch; // the page's requests for its own files are answered from the folder site/
globalThis.GEO_DATA_BASE = "data/";
globalThis.fetch = async (u) => (String(u).startsWith("data:") ? real(u) : new Response(readFileSync(new URL(u, web))));
for (const f of ["core", "bot"]) (0, eval)(readFileSync(new URL(`assets/${f}.js`, web), "utf8"));
const rows = [];
let conv = 0;
for (const file of process.argv.slice(3)) for (const line of readFileSync(file, "utf8").trim().split("\n")) {
  const d = JSON.parse(line), lang = file.slice(-8, -6);
  if (!d.turns) { rows.push({ ...d, lang }); continue; }
  d.turns.forEach((t, i) => rows.push({ ...t, lang, conv, turn: i, before: i ? d.turns[i - 1].intent : undefined }));
  conv++;
}
const known = (words) => GeoBot.loadIntents("data:application/json," + encodeURIComponent(JSON.stringify({ labels: [], vocab: [], idf: [], scale: [], bias: [], weights: "", words })));
await GeoBot.ready();
// ordinary words that look like a misspelled place name; the page then leaves them alone
await known([]);
const words = [...new Set(rows.flatMap((r) => { const meant = (r.places || []).map(GeoCore.fold); return GeoBot.linkPlaces(r.q).fuzzy.map((x) => x.split(">")).filter(([, k]) => !meant.some((n) => n.includes(k))).map(([w]) => w); }))];
await known(words);
const out = rows.map((r) => {
  const { masked } = GeoBot.linkPlaces(r.q);
  return { q: r.q, intent: r.intent, lang: r.lang, conv: r.conv, turn: r.turn, want: r.turn == null ? undefined : { places: r.places, years: r.years }, masked, f: GeoBot.features(masked, r.before) };
});
writeFileSync(process.argv[2], JSON.stringify({ words, rows: out }));
console.log(rows.filter((r) => r.conv == null).length, "single questions,", conv, "conversations with", rows.filter((r) => r.conv != null).length, "turns");
console.log("ordinary words kept apart from places:", words.join(" "));
