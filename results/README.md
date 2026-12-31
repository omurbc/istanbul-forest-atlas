# Results

Files written by the scripts in `src/`. Areas are in hectares. One pixel is 30 m x 30 m, or 0.09 ha.

Two terms come back in most of the files:

- Permanent loss is tree cover of 2013 that left the NBR range of undisturbed forest in a certain summer and was still outside it in 2026. Published total: 12,358 ha for 2014 to 2025.
- Disturbance is the same event without the condition on 2026. It contains the permanent loss and also the places that grew back. Published total: 20,690 ha.

The full rule is in [docs/method.md](../docs/method.md).

## maps

GeoTIFF, EPSG:32635, 5689 x 3162 pixels, clipped to the land of Istanbul province.

| File | Values |
|---|---|
| `cnn_2013.tif` to `cnn_2026.tif` | land cover of each summer: 0 tree cover, 1 shrub or grass, 2 cropland, 3 built-up, 4 bare ground or mine, 5 water, 255 no data |
| `lossyear_cnn.tif` | year of the permanent loss, 2014 to 2025; 0 = none |
| `distyear_cnn.tif` | year of the disturbance, 2014 to 2025; 0 = none |
| `regrown_cnn.tif` | 1 = disturbed and mapped as tree cover again in 2026 |

Count the pixels above 0 in `lossyear_cnn.tif` and multiply by 0.09: the result is 12,358 ha. `distyear_cnn.tif` gives 20,690 ha, `regrown_cnn.tif` 7,481 ha (36% of the disturbance).

The land-cover files are the direct output of the network. The tables are counted after a 3 x 3 majority filter and after cloud gaps are filled from the neighboring summers, so their areas are a little different: 272,793 ha of tree cover for 2013 in the file, 274,454 ha in the tables.

The mapped tree cover moves between 273,763 and 302,544 ha from summer to summer. Part of this is classification noise. No net trend of tree cover was derived from these maps, and the loss years come from the NBR series.

## tables

| File | Content | Script |
|---|---|---|
| `accuracy_cnn.json`, `accuracy_rf.json` | accuracy of the network and the random forest on 1,040,102 test pixels, after the correction for class shares (published values) | 12 |
| `accuracy_cnn_raw.json`, `accuracy_rf_raw.json` | the same before the correction | 03, 04 |
| `annual_cnn.csv`, `annual_rf.csv` | one row per summer: tree cover, permanent loss, disturbance, all six classes, loss in Hansen GFC | 09 |
| `annual_hansen_cnn.json`, `annual_hansen_rf.json` | comparison with Hansen GFC: correlation, shared area, agreement of the years; also the two simpler loss rules that were tried first and the final rule with other thresholds | 09 |
| `change_*.json`, `hotspots_*.csv`, `hansen_yearly.csv` | first look with two dates only (class map of 2013 against 2026); the published loss does not use it | 05 |
| `mcnemar.json` | McNemar test of the two classifiers on the test pixels | 06 |
| `label_counts.json`, `cnn_history.json` | number of labeled pixels in each part of the block split; loss and validation score of the 40 training epochs | 02, 04 |
| `importance_rf.json`, `importance_bands.json` | fall of macro-F1 when one input is shuffled | 03, 18 |
| `io_lulc_trend.csv`, `io_loss_check.json` | comparison with the Impact Observatory land cover, 2017 to 2023 | 07, 17 |
| `extra_checks.json` | agreement of every summer's map with the labels of 2021, block bootstrap, intervals of the correlations, lost pixels that the map of 2026 still shows as tree cover, effect of cloud gaps on the loss year | 21 |
| `t1` to `t8` | summary tables: data, accuracy, area, annual result, comparison with Hansen GFC, largest patches, what covers the lost area in 2026, districts, motorway corridor (500 m on each side) | 06, 11 |

Names inside the files:

| Name | Meaning |
|---|---|
| `cnn`, `rf` | the convolutional network, the random forest |
| `OA`, `PA`, `UA` | overall, producer's and user's accuracy |
| `confusion` | rows are the labels, columns the map, both in the class order 0 to 5 |
| `tree_cover_ha` | tree cover on the map of that summer |
| `tree_cover_smoothed_ha` | the same after a majority over three summers |
| `tree_cover_3yr_mean_ha` | running mean of `tree_cover_ha` over three summers |
| `permanent_loss_ha`, `disturbance_ha` | area whose loss or disturbance falls in that year |
| `hansen_ha` | loss in Hansen GFC inside the same study area |
| `..._1px` | share with a tolerance of one pixel |
| `north_zone` | the window around the airport and the northern motorway |
| `nbr_check` | the lower limit of undisturbed forest for each summer, and all tested rules side by side |
| `loss_ha` in `t7` | permanent loss of the district |

## reference

`accuracy_sample` holds the 250 random pixels that measure the accuracy of the published loss map. `development_sample` holds 240 other pixels, drawn from the map of an earlier rule and used to improve that rule. Its score (60 of 100 losses confirmed) belongs to the earlier map.

| File | Content |
|---|---|
| `points.csv` | number, stratum, row and column on the 30 m grid, `x` and `y` in EPSG:32635, longitude and latitude |
| `strata.json` | area of each stratum (`ha`) and number of pixels drawn from it (`n`) |
| `reader_a.csv`, `reader_b.csv` | the readings of two vision-language models, made without the map |
| `final_labels.csv` | the label used for the result; `source` says if both readers agreed or if the pixel was settled |
| `result.json` | user's and producer's accuracy, error-adjusted area with its 95% interval, agreement of the readers |

Strata: A permanent loss, B disturbance that is not a permanent loss, C no loss on the map but a hint of one in another source, D the rest of the tree cover of 2013.

`cover_2013` and `cover_2026` are `tree`, `other` or `unsure`. `trees_gone_by` is the first image year without the trees, `never` if they are still there, and empty if there were none or the readers disagree on the date. `confidence` runs from 1 (low) to 3 (high). In `final_labels.csv` the settled pixels (34 of 250) carry the second reading of one of the two models, made on enlarged images before the strata were opened. Nobody visited the sites.

## chatbot

| File | Content |
|---|---|
| `test_1.json` | 152 single questions and 24 follow-up questions with the expected intent, places and years |
| `test_2_blind.json` | 76 single questions and 60 follow-up questions, used once |
| `test_1_first_run.csv`, `test_2_blind_run.csv` | what the assistant understood, question by question; the turns of a conversation are joined with `->` |
| `scores.json` | the counts from these runs, and a later run of test 1 |
| `cross_validation.txt` | five-fold cross-validation on the training questions, in percent |

All questions were written and labeled by language models in separate sessions; none comes from a real user. A question counts as correct only if intent, places and years are all right. The first run of test 1 showed the weakness with follow-up questions (8 of 24). The assistant was then trained again with conversations, frozen, and tested with test 2 (51 of 60). After that run some training conversations in `data/bot` were corrected and a few rules in `site/assets/bot.js` changed, so a new training does not give exactly the frozen version.
