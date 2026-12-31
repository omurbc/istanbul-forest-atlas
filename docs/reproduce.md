# Reproducing the results

There are three ways, the quickest first: count the published numbers from the files in this repository, run the notebook, or run the scripts.

## 1. Check the numbers from the stored files

No download is needed, only Python with numpy, pandas and rasterio. Run this in the main folder:

```python
import json
import numpy as np, pandas as pd, rasterio

loss = rasterio.open("results/maps/lossyear_cnn.tif").read(1)
print(f"permanent loss: {(loss > 0).sum() * 0.09:,.0f} ha")

d = "results/reference/accuracy_sample/"
labels = pd.read_csv(d + "final_labels.csv")
ha = {k: v["ha"] for k, v in json.load(open(d + "strata.json")).items()}
lost = (labels.cover_2013 == "tree") & (labels.cover_2026 == "other")
p, n = lost.groupby(labels.stratum).mean(), labels.stratum.value_counts()
total = sum(ha[k] * p[k] for k in ha)
se = np.sqrt(sum(ha[k] ** 2 * p[k] * (1 - p[k]) / (n[k] - 1) for k in ha))
print(f"confirmed loss pixels: {p['A']:.0%}")
print(f"error-adjusted loss: {total:,.0f} +/- {1.96 * se:,.0f} ha")
```

It prints 12,358 ha, 82% and 19,136 +/- 5,600 ha.

With Node.js 21 or later, `node src/16_bot_eval.mjs` puts the 176 questions of the first test to the assistant in `site/assets`. It takes about a second and gives 147 of 152 single questions and 21 of 24 follow-up questions.

## 2. Run the notebook

[istanbul_forest_atlas.ipynb](../istanbul_forest_atlas.ipynb) runs on Google Colab with a T4 GPU in about 25 minutes. No file has to be uploaded. It downloads the images, trains both classifiers, maps the 14 summers, applies the loss rule and compares the result with Hansen GFC.

It leaves out the reference sample, the comparison with the Impact Observatory maps and the files of the site. Its last cells ask the assistant of the live site.

The stored outputs come from a complete run on Colab. Afterwards several text cells and two comments were reworded, and the word in brackets behind the printed figures was changed to "published", in the code and in the output. The computing code and the figures were not touched. The cells from step 9 on have their outputs but no run number.

## 3. Run the scripts

### Folders

| Folder | Role |
|---|---|
| `data/` | downloaded and rebuilt, about 4.3 GB; git keeps only the borders, the motorway, the place names and `data/bot` |
| `results/` | written by the scripts; the published files are here |
| `site/data/`, `site/assets/intents.json` | written by the scripts for the web map |

The scripts write over the published files. Work on a copy of the folder to compare a new run with them.

### Setup

```
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd src
python 01_download.py
```

Run every script from inside `src/`, because three of them load the network from `04_cnn.py` in the current folder. The versions in `requirements.txt` belong to Python 3.9. The network uses the graphics unit of an Apple computer if there is one, otherwise the processor (`dev` in `04_cnn.py`).

### Analysis, in this order

| Script | Needs | Writes |
|---|---|---|
| `01_download.py` | network access | Landsat composites of 14 summers, WorldCover, Hansen GFC in `data/` |
| `02_prepare.py` | 01 | labels, features of 2021, 3 km blocks, masks in `data/`; `label_counts.json` |
| `03_rf.py` | 02 | `data/rf.joblib`, `accuracy_rf_raw.json`, `importance_rf.json` |
| `04_cnn.py` | 02 | `data/cnn.pt`, `data/cnn_norm.npy`, `accuracy_cnn_raw.json`, `cnn_history.json` |
| `12_evaluate.py` | 03, 04 | `data/class_prior.npy`, `accuracy_rf.json`, `accuracy_cnn.json` |
| `09_annual.py` | 12 | 28 land-cover maps, loss, disturbance and regrowth maps, `annual_*`; `--skip-predict` keeps the land-cover maps |
| `05_change.py`, `06_figures.py`, `08_webdata.py`, `11_annual_figs.py` | 09 | tables `t1` to `t8`, `change_*`, `mcnemar.json`, figures in `results/figures/` |
| `07_io_check.py`, `17_io_loss_check.py` | 09, network access | comparison with Impact Observatory |
| `18_band_importance.py`, `21_extra_checks.py` | 09 | `importance_bands.json`, `extra_checks.json` |
| `22_reference_result.py 2` | 09, the readings in `results/reference/accuracy_sample` | `final_labels.csv`, `result.json` |

`03` and `04` report the accuracy before the correction for class shares (files with `_raw`), `12` after it.

`19_reference_sample.py` draws the pixels of the reference sample and makes the image sheets. Leave it out if you want to use the stored readings: it draws from the current loss map, and with a retrained network it picks other pixels, which then have to be read again. `22_reference_result.py 1` repeats the result of the development sample.

### Files of the site

`10_webdata_annual.py` comes first and needs `results/reference/accuracy_sample/result.json`. Then:

| Script | Writes in `site/data/` | Extra input |
|---|---|---|
| `23_site_images.py` | province pictures, `example.json` | |
| `24_hero_data.py` | ground, trees and air pictures of the opening | terrain tiles and Hansen GFC masks in a folder; addresses in the script |
| `28_district_blocks.py`, `31_demo_data.py`, `33_province.py` | district model, small demonstration map, frame of the map | |
| `32_loss_shapes.py` with `loss`, `hansen`, `forest`, `places` | outlines of the losses, forest of 2013; `places` redraws the ten outlines in `hotspots.geojson` that `11_annual_figs.py` writes | |
| `38_wood_2013.py`, `39_relief.py` | forest and relief pictures | terrain tiles |
| `29_cover_pictures.py`, `30_check_wall.py` | before and after pictures, checked points | downloads scenes into a folder |
| `26_airport_model.py` | airport of the opening | Overpass export; query in the script |
| `25_hero_trees.py`, `27_logs.py` | trees and logs | Blender 5.3 |

Four files have no script here: `districts.geojson` (borders with display names), `hero/demo_day.webp` and `hero/demo_night.webp` (still pictures of the demonstration) and `og.jpg` (preview picture for links).

### Assistant

`14_bot_intents.py` trains the question classifier from `data/bot`, `bot_rules_cv.mjs` scores it with the rules of the page on held-out questions, and `16_bot_eval.mjs` runs a test set. They read the site from its folder, no server is needed. `node` has to be on the path. `results/chatbot/test_2_blind.json` was used once, on a frozen version; please do not tune anything on it.

## What was run in this layout

The scripts were moved here from the working folder of the project. File paths and some column names changed on the way. These parts were run again after the move, on the stored images and models:

- `02_prepare.py` and `12_evaluate.py`: labels, features, blocks and accuracy files are identical to the originals.
- The first step of `09_annual.py`: all 28 land-cover maps are identical to the originals. The loss rule that follows in the same script was not run again.
- The tables of `11_annual_figs.py`: `t4` to `t8` are identical to the published files. Its two figures were not drawn again.
- `22_reference_result.py 2`: the settled labels and the result of the reference sample are identical to the published files.
- `bot_mask.mjs`, `bot_rules_cv.mjs` and `16_bot_eval.mjs`.

For the other scripts only syntax, file paths and column names were checked. The whole chain, starting with the download, has not been run again in this layout.

## Numbers that move

The network starts from random weights. The seed is fixed, but the arithmetic differs between graphics cards, so a new training ends in a slightly different network. Four trainings gave these values:

| | Published | Colab, first run | Colab, run stored in the notebook | Notebook on a Mac |
|---|---|---|---|---|
| Tree cover in 2013 (ha) | 274,454 | 275,667 | 276,080 | 274,646 |
| Permanent loss (ha) | 12,358 | 12,362 | 12,319 | 12,334 |
| Disturbance (ha) | 20,690 | 20,762 | 20,709 | 20,693 |
| Permanent loss that is also loss in Hansen GFC | 76% | 75% | 75% | 76% |
| Correlation of yearly disturbance with Hansen GFC | 0.82 | 0.82 | 0.82 | 0.82 |
| Network, overall accuracy | 96.0% | 95.9% | 95.9% | 95.8% |
| Random forest, overall accuracy | 93.4% | 93.4% | 93.4% | 93.4% |

The permanent loss stays within 0.4% of the published value. The labels, the test pixels and the random forest do not change. The composites were compared in the first Colab run: the number of empty pixels and the mean of every band were the same as in the published version for all 14 summers.
