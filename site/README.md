# Site

A copy of the web map at [istanbul-tree-cover.vercel.app](https://istanbul-tree-cover.vercel.app). It is plain HTML, CSS and JavaScript: no build step, no server code, no keys.

## Run it locally

```
cd site
python3 -c "from http.server import *; ThreadingHTTPServer.request_queue_size = 64; ThreadingHTTPServer(('127.0.0.1', 8000), SimpleHTTPRequestHandler).serve_forever()"
```

Open `http://localhost:8000`. The page needs an internet connection for the map library, the font, the base map and the satellite mosaics (see below). Opening `index.html` as a file does not work, because browsers block the data requests of such pages.

`index.html` presents the findings, `analiz.html` is the analysis page with the map and the assistant. Both are in English and Turkish.

## Differences from the live site

- The recorded voice is not included (31 MB). The live site reads its answers aloud from these recordings; here the listen button stays hidden and the answers are only written. The switch is the line with `RECORDED` in `assets/voice.js`.
- Links to the second page end in `.html`, so that any static server can serve them.

The microphone button uses the speech recognition of the browser, as on the live site.

## Code

| File in `assets/` | Role |
|---|---|
| `core.js` | loads the data, computes areas, draws the map |
| `bot.js`, `intents.json` | the assistant: question classifier, place names, spatial tools, answers |
| `analiz.js`, `sight.js` | analysis page; satellite pictures of a chosen place |
| `ear.js`, `voice.js` | speech recognition of the browser; playback of recorded answers |
| `site.js`, `pages.js` | home page: header, sections, texts, charts |
| `hero.js`, `airport.js` | model of the province in the opening, with the airport (WebGL 2) |
| `blocks.js` | district model (WebGL 2; a flat map where that is missing) |
| `cover.js`, `evidence.js`, `demo.js`, `logs.js`, `dots.js`, `forest.js` | before and after pictures, checked points, small demonstration, log piles, dotted numbers, trees at the end of the page |

`../docs/reproduce.md` says which script writes which file in `data/`, and `../docs/data.md` where the data come from.

## Third-party services

Nothing from these services is stored in this folder.

| Service | Used for | License |
|---|---|---|
| [MapLibre GL JS](https://maplibre.org) 5.6.0, from unpkg.com | map | BSD-3-Clause |
| [Geist](https://github.com/vercel/geist-font), from Google Fonts | typeface | SIL Open Font License 1.1 |
| [OpenFreeMap](https://openfreemap.org) | base map and its labels | data (c) OpenStreetMap contributors, ODbL 1.0; schema by OpenMapTiles |
| [Sentinel-2 cloudless](https://cloudless.eox.at) by EOX IT Services GmbH | satellite pictures from 2016 on | CC BY-NC-SA 4.0, not for commercial use |
| speech recognition of the browser | spoken questions, only after a click on the microphone | service of the browser maker, which may receive the sound |
