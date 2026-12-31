<p align="center">
  <img src="assets/logo.png" width="112" height="112" alt="Logo: a square miniature of forest with the Bosphorus running through it">
</p>

<h1 align="center">Istanbul Forest Atlas</h1>

<p align="center"><b>Where and when Istanbul lost tree cover.</b></p>

<p align="center">
A map of the tree cover that Istanbul lost between 2014 and 2025 and had not regained by 2026, read from 14 summers of Landsat images at 30 m, with a chatbot that counts its answers from the map.
</p>

<p align="center">
  <img alt="Status: finished" src="https://img.shields.io/badge/status-finished-1f5d3a">
  <img alt="Imagery: Landsat 8/9" src="https://img.shields.io/badge/imagery-Landsat%208%2F9-3b5b7a">
  <img alt="Python 3.9" src="https://img.shields.io/badge/python-3.9-363636">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2f6f4f">
</p>

<p align="center">
  <a href="https://istanbul-tree-cover.vercel.app">Live atlas</a> ·
  <a href="https://colab.research.google.com/github/omurbc/istanbul-forest-atlas/blob/main/istanbul_forest_atlas.ipynb">Notebook in Colab</a> ·
  <a href="docs/method.md">Method</a> ·
  <a href="docs/accuracy.md">Accuracy</a>
</p>

<p align="center">
  <img src="assets/screens/atlas.jpg" width="880" alt="Opening of the atlas: a 3D model of Istanbul in summer 2013, dense forest along the Black Sea coast and the Bosphorus on the right. The text says that Istanbul has permanently lost 12,358 hectares of trees since 2013.">
</p>
<p align="center"><sub>The opening of the atlas shows the province in summer 2013, with one tree for every 10 ha of tree cover. As the reader scrolls, each tree falls in the year the map gives for its loss.</sub></p>

---

Istanbul Forest Atlas is a remote sensing project from Istanbul Technical University, Geomatics Engineering. It follows every 30 m pixel of the province through 14 summers and marks the pixels where trees stood in 2013, disappeared later and had not returned by 2026. The result is a single map with a year in every lost pixel, 12,358 ha in all. The charts, the 3D scenes and GeoChatBot, which takes questions in English and Turkish, all read from that map.

## The problem

Since 2013 the forests north of Istanbul have made room for a third Bosphorus bridge, a motorway and a new airport. Work on the bridge started in May 2013, and traffic crossed it from August 2016 ([Aysev 2022](https://doi.org/10.4305/METU.JFA.2022.1.7)). The airport was planned on some 7,650 ha, of which 5,230 ha were legally forest ([ESIA 2015](https://www.igairport.aero/media/gdodoims/chapter-7_6_1-afforestation-plan.pdf)).

How much forest did this cost? The published figures do not add up to one answer, because every study has its own borders, years and definition of loss:

| Study | Area | Years | Loss |
|---|---|---|---|
| [Göksel et al. 2018](https://doi.org/10.30897/ijegeo.410943) | Beykoz and Sarıyer | 2009 to 2016 | 1,850 ha of forest |
| [Akyürek et al. 2018](https://doi.org/10.5194/isprs-archives-XLII-3-W4-17-2018) | Airport site | 2013 to 2017 | 1,694 ha from dense vegetation to construction |
| [Doğru et al. 2020](https://doi.org/10.1007/s12665-020-08996-3) | Northern forest area | 2009 to 2016 | about 15,000 ha of forest |
| [Çankaya et al. 2025](https://doi.org/10.57165/artgrid.1709260) | Six provinces of the regional forest directorate | 2019 to 2023 | 15,250 ha of forest |

There is a second difficulty. In a satellite image, a stand that was cut and will grow back looks like a building site in the year of the cut. A comparison of two dates counts both when the cut happened shortly before the second one. On the map of this project, 20,690 ha of the tree cover of 2013 was cleared at some point, and 36% of it shows trees again in 2026. Only a picture for every summer can tell the two kinds apart.

<p align="center">
  <img src="assets/screens/airport-2016.jpg" width="880" alt="The same 3D model in summer 2016, seen over the airport site: bare ground with cranes and the first runway, orange trees where forest was lost that year, green forest around it.">
</p>
<p align="center"><sub>The airport site in the same model, summer 2016. Orange trees are the loss of that year. The years 2014 to 2017 account for almost half of the loss (49%).</sub></p>

## How it works

For each summer, the clearest Landsat 8 and 9 scenes are merged into one picture of the province. A random forest and a small convolutional network then label every pixel as tree cover, shrub and grass, cropland, built-up, bare land and mines, or water. Their maps decide where trees stood in 2013.

The loss itself is read from the Normalized Burn Ratio (NBR), an infrared index that drops when a canopy disappears. Each pixel is compared with undisturbed forest in the same summer, so that a dry year or a hazy scene does not look like a clearing. A pixel gets a year of loss when its index falls out of the range of that forest for two summers in a row and is still outside it in 2026. [docs/method.md](docs/method.md) gives the complete rule with all thresholds, and the versions that were tried and dropped.

The finished map was tested on 250 random points. Two vision-language models looked at satellite pictures of each point from eight summers without knowing what the map says there. [docs/accuracy.md](docs/accuracy.md) has the outcome, including what the map misses.

**A walkthrough.** Deniz (a fictional reporter) is writing about Arnavutköy, the district of the new airport, and opens GeoChatBot.

1. Deniz types "How much forest did Arnavutköy lose in 2015?" A small classifier in the browser reads the question as `loss_amount`, the list of place names finds the district, and the map data give the number: 1,331 ha, against a yearly average of 335 ha. The map moves to Arnavutköy and shows the pixels of 2015.
2. "And in 2019?" keeps the district and changes the year: 239 ha.
3. "What stands there now?" asks for something else, the land cover of 2026 on the 4,023 ha lost since 2014. The largest parts are shrub and grass (1,506 ha) and built-up land (1,436 ha).
4. "Was it burnt?" gets no yes or no. GeoChatBot replies that the map cannot tell a fire from cutting, and lists what the map does know about the district.

<p align="center">
  <img src="assets/screens/geochatbot.jpg" width="880" alt="Analysis page: on the left GeoChatBot answers that Arnavutköy permanently lost 1,331 ha of tree cover in 2015, with a chart by year; on the right the map shows the loss of 2015 in orange around the airport site; below, the yearly loss of the province as piles of logs.">
</p>
<p align="center"><sub>The first question on the <a href="https://istanbul-tree-cover.vercel.app/analiz">analysis page</a>. The four answers above are the ones the live site gave on 31 December 2026.</sub></p>

## Architecture

**Golden rule: every figure is counted from the maps by code. The language side of GeoChatBot only decides what to count.**

```mermaid
flowchart TB
    subgraph P["Python, run once"]
        LS["Landsat 8/9<br/>summers 2013 to 2026"] --> CO["14 summer composites<br/>30 m, clouds masked"]
        WC["ESA WorldCover 2021<br/>labels"] --> CL["Random forest and CNN"]
        CO --> CL
        CL --> LC["Land cover<br/>of every summer"]
        CO --> NB["NBR relative to<br/>undisturbed forest"]
        LC --> RU["Loss rule"]
        NB --> RU
        RU --> LM["Loss map<br/>one year per lost pixel"]
        LM --> CH["Checks<br/>250 random points, Hansen GFC"]
        LM --> FI["Map files<br/>rasters, outlines, tables"]
    end
    subgraph B["JavaScript, in the browser"]
        FI --> SI["Atlas<br/>map, charts, 3D scenes"]
        QU["Question<br/>typed, spoken or a click"] --> IN["Intent classifier,<br/>place names, years"]
        IN --> TO["Tool that counts"]
        FI --> TO
        TO --> AN["Answer<br/>sentence, chart, map view"]
    end
```

The life of one pixel between 2013 and 2026:

```mermaid
stateDiagram-v2
    [*] --> Forest: tree cover in 2013 for both classifiers
    [*] --> LeftOut: other land, or fewer than 11 clear summers
    Forest --> Low: NBR below the range of undisturbed forest
    Low --> Forest: back in range one summer later
    Low --> Disturbed: low for two summers, fall of at least 0.10
    Disturbed --> Lost: low in 2026 and in at least 75% of the summers since
    Disturbed --> Regrown: tree cover again in 2026
    Disturbed --> Unclear: neither of the two
    Forest --> Kept: still forest in 2026
    Lost --> [*]: year = first low summer
    Regrown --> [*]
    Unclear --> [*]
    Kept --> [*]
    LeftOut --> [*]
```

## Results

| Measure | Result |
|---|---|
| Permanent loss | 12,358 ha from 2014 to 2025, or 4.5% of what stood in 2013 (274,454 ha) |
| Years | 49% of it from 2014 to 2017, with the peak in 2015 (2,079 ha). From 2018 on, 582 to 1,000 ha a year |
| Places | Arnavutköy lost 4,023 ha, 21.5% of its tree cover. The largest patch is Istanbul Airport with 3,019 ha, 24% of all loss. Within 500 m of the Northern Marmara Motorway 1,760 ha are gone, 18% of what stood there |
| Loss map, random check | 74 of 90 loss points confirmed (82 ± 8%). Corrected for the losses it misses, the area is 19,100 ± 5,600 ha |
| Land-cover maps, test blocks | The CNN agrees with WorldCover 2021 on 96.0% of 1,040,102 held-out pixels, the random forest on 93.4% |
| Hansen Global Forest Change | 76% of the lost pixels lie on or next to a Hansen loss. Where both maps have a loss, 72% carry the same year and 93% differ by one year at most |
| GeoChatBot, blind test | 74 of 76 single questions and 51 of 60 follow-up questions read correctly by the version frozen for the test. Some rules were changed afterwards |

<p align="center">
  <img src="assets/screens/loss-map.jpg" width="880" alt="Loss map of the province in the atlas: remaining forest in green, lost pixels from yellow (2014) to dark red (2025). The airport is the largest patch.">
</p>
<p align="center"><sub>Every lost pixel in the color of its year. The large orange patch near the Black Sea is the airport, the thin line east and west of it the motorway.</sub></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screens/loss-by-year-dark.jpg">
    <img src="assets/screens/loss-by-year-light.jpg" width="880" alt="Permanent loss per year in hectares, drawn as piles of logs: 2014 1,138; 2015 2,079; 2016 1,754; 2017 1,127; 2018 582; 2019 711; 2020 709; 2021 787; 2022 682; 2023 822; 2024 967; 2025 1,000.">
  </picture>
</p>
<p align="center"><sub>Permanent loss per year in hectares. One log stands for 100 ha.</sub></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screens/districts-dark.jpg">
    <img src="assets/screens/districts-light.jpg" width="880" alt="The province cut into its 39 districts, each raised by its loss: Arnavutköy 4,023 ha stands far above Şile 1,523, Eyüpsultan 1,401, Silivri 1,256 and Çatalca 1,086 ha.">
  </picture>
</p>
<p align="center"><sub>The 39 districts as blocks. The height of a block is the area it lost.</sub></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screens/lost-land-2026-dark.jpg">
    <img src="assets/screens/lost-land-2026-light.jpg" width="880" alt="Lost land in summer 2026, one satellite picture per class with its share: 31% shrub and grass, 29% thinned forest, 21% built-up, 13% bare land and mines, 4% cropland, 1% water.">
  </picture>
</p>
<p align="center"><sub>What the lost land was in summer 2026, with a real example for each class. "Thinned forest" means small or narrow clearings that the class map still draws as tree cover.</sub></p>

## What was built, and how to check it

| Deliverable | How to verify |
|---|---|
| Loss map, 30 m, with the year of loss | Open [`results/maps/lossyear_cnn.tif`](results/maps/lossyear_cnn.tif) in a GIS: 137,311 pixels carry a year, and at 0.09 ha each they make 12,358 ha |
| Land-cover maps of 14 summers | `results/maps/cnn_2013.tif` to `cnn_2026.tif`, accuracy per class in [`results/tables/t2_accuracy.md`](results/tables/t2_accuracy.md) |
| Accuracy check on 250 random points | Coordinates and every reading are in [`results/reference/accuracy_sample`](results/reference/accuracy_sample), so any point can be looked up in other satellite images |
| GeoChatBot | Ask the four questions of the walkthrough on the [analysis page](https://istanbul-tree-cover.vercel.app/analiz). Test questions and outcomes are in [`results/chatbot`](results/chatbot) |
| The analysis in one notebook | [Open it in Colab](https://colab.research.google.com/github/omurbc/istanbul-forest-atlas/blob/main/istanbul_forest_atlas.ipynb) and choose *Run all*. It needs no uploads and takes about 25 minutes on a T4 GPU |
| The atlas | [istanbul-tree-cover.vercel.app](https://istanbul-tree-cover.vercel.app), source in [`site/`](site) |

## Tech stack

| Layer | Tools |
|---|---|
| Imagery and labels | Landsat 8/9 Collection 2 Level-2 and Sentinel-2 Level-2A from the STAC API of the Planetary Computer, ESA WorldCover 2021, Hansen Global Forest Change v1.13 |
| Analysis | Python 3.9, PyTorch 2.8, scikit-learn 1.6, rasterio, GeoPandas |
| Atlas | Plain HTML, CSS and JavaScript, MapLibre GL JS 5.6, scenes written in WebGL 2, OpenFreeMap base map |
| GeoChatBot | Logistic regression with 8-bit weights and a place-name index, both running in the browser |
| 3D trees and logs | Modeled by script and rendered in Blender |
| Hosting | Vercel, static files |

## Documentation

| Document | Content |
|---|---|
| [docs/method.md](docs/method.md) | Summer composites, labels and test blocks, the two classifiers, the loss rule and its alternatives, the comparison with Hansen |
| [docs/accuracy.md](docs/accuracy.md) | Land-cover accuracy, the random sample behind the 82%, the error-adjusted area, what the map misses |
| [docs/geochatbot.md](docs/geochatbot.md) | How a question becomes a computation, training data, blind tests, what it declines |
| [docs/data.md](docs/data.md) | Every dataset with its source and license |
| [docs/reproduce.md](docs/reproduce.md) | Running the scripts and the site |

## Repository layout

| Path | Content |
|---|---|
| `istanbul_forest_atlas.ipynb` | The analysis in 13 steps, with its outputs |
| `src/` | The same analysis as numbered scripts, followed by the checks, the training of the chatbot and the pictures of the site |
| `results/` | `maps/` (GeoTIFF), `tables/`, `reference/` (both random samples with every reading), `chatbot/` (test questions and outcomes) |
| `data/` | Small inputs: borders, motorway, place names, training questions of the chatbot |
| `site/` | Source and map files of the live atlas |
| `docs/`, `assets/` | This documentation and its pictures |

## Status and limits

Finished in December 2026. The atlas is a research map and has no official standing as a forest inventory.

- The map is cautious and misses about as much loss as it finds. Its producer's accuracy is 53 ± 15%. The usual gaps are clearings that soon turned green again, and roads, corridors or forest edges narrower than a pixel.
- The 250 points were not checked on the ground. All readings come from vision-language models, which saw pictures of 10 to 30 m.
- The map does not know causes. A fire, a clear-cut and a construction site look the same to the rule.
- A clearing of 2024 or 2025 has had little time to grow back, so part of the loss of these two years may turn out to be temporary. Loss first seen in 2026 is not counted.
- Tree cover is what a satellite sees. It differs from the legal term forest, so these areas cannot be set against the official forest statistics.
- The tree-cover area of a single summer varies with image date and cloud (coefficient of variation 3.1%). The atlas therefore reports losses and makes no claim about the net balance.

## Contact

Ömür Altunbey · [omuraltunbey.com](https://omuraltunbey.com) · [LinkedIn](https://www.linkedin.com/in/omuraltunbey)

## License

Code: [MIT](LICENSE). The datasets keep their own licenses, listed in [docs/data.md](docs/data.md).

The pictures on this page contain Landsat data (U.S. Geological Survey), modified Copernicus Sentinel data 2026, elevation from Terrain Tiles, and data © OpenStreetMap contributors (airport model and base map, with OpenMapTiles and OpenFreeMap).
