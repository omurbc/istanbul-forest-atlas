# Method

This page follows a pixel from the satellite image to its year of loss, with every threshold on the way. The shared constants are in [`src/config.py`](../src/config.py), the loss rule in [`src/09_annual.py`](../src/09_annual.py).

## Study area and grid

<p align="center">
  <img src="../assets/fig/study-area.jpg" width="820" alt="Istanbul province in the Landsat composite of 2026 with district borders, the Northern Marmara Motorway in yellow, Istanbul Airport and the Yavuz Sultan Selim Bridge.">
</p>
<p align="center"><sub>Istanbul province in the Landsat composite of 2026. Yellow: Northern Marmara Motorway. White: district borders.</sub></p>

The study area is the whole province, European and Asian side alike. It has 39 districts and 545,151 ha of land. All layers share one 30 m grid in UTM zone 35N (EPSG:32635), which makes a pixel 0.09 ha. The province outline comes from geoBoundaries. The sea is cut out with the data mask of Hansen Global Forest Change, while lakes and reservoirs stay in as water.

## One picture per summer

Every year from 2013 to 2026 is represented by one summer picture of Landsat 8 and 9 (Collection 2, Level-2 surface reflectance, path 180, rows 31 and 32). The script [`01_download.py`](../src/01_download.py) looked at 164 scenes taken between 15 June and 31 August with less than 60% cloud and gave each date a score:

```
score = share of the province in clear view - 0.004 * |days from 24 July|
```

A date 25 days away from 24 July thus needs 10 percentage points more clear land to win. The best date becomes the base of the picture. Where it has clouds, the next best dates step in one after the other. The quality band of the images decides what is clear: fill, dilated cloud, cirrus, cloud and cloud shadow are masked (bits 0 to 4 of `QA_PIXEL`).

In four summers some land never came into clear view: 10.7% of the province in 2018, 7.8% in 2015, 7.4% in 2019 and 4.7% in 2014. In the other ten the gap is 0.1% or less. The base dates run from 1 July (2014) to 13 August (2018 and 2024).

<p align="center">
  <img src="../assets/screens/composites.jpg" width="880" alt="The site of Istanbul Airport in the 14 summer composites from 2013 to 2026: forest and lakes until 2014, clearing in 2015, bare ground in 2016 and 2017, the finished airport from 2019. Gray patches had no clear view, most of them in 2018.">
</p>
<p align="center"><sub>The airport site in all 14 composites. Gray parts had no clear view in that summer.</sub></p>

Six bands are kept (blue, green, red, near infrared, two shortwave infrared), and four normalized differences are added to them:

| Index | Bands | Reacts to |
|---|---|---|
| NDVI | (NIR - red) / (NIR + red) | green vegetation |
| NDBI | (SWIR1 - NIR) / (SWIR1 + NIR) | built-up and dry surfaces |
| MNDWI | (green - SWIR1) / (green + SWIR1) | open water |
| NBR | (NIR - SWIR2) / (NIR + SWIR2) | loss of canopy and moisture |

## Labels, and a test set that is not next door

The classifiers learn from ESA WorldCover 2021, a 10 m land-cover map. Its classes are merged into six:

| Class here | WorldCover classes |
|---|---|
| Tree cover | tree cover (10) |
| Shrub/grass | shrubland (20), grassland (30), wetland (90) |
| Cropland | cropland (40) |
| Built-up | built-up (50) |
| Bare/mine | bare and sparse vegetation (60) |
| Water | permanent water (80) |

Nine WorldCover pixels fit into one Landsat pixel. Only where all nine agree does the Landsat pixel get a label, which holds for 79% of the land. Mixed pixels are left without one.

Pixels that touch each other look alike. If they were dealt at random, the test set would be full of near-copies of the training data, and the accuracy would come out too high ([Ploton et al. 2020](https://doi.org/10.1038/s41467-020-18321-y)). The province is therefore cut into blocks of 3 km, and whole blocks go to training (70%), validation (10%) or test (20%).

From the training blocks each class contributes 15,000 pixels, 90,000 in total. Only the summer of 2021 is used, the year of the labels. The two trained models are then applied to the other 13 summers without any change.

## Two classifiers

The random forest ([`03_rf.py`](../src/03_rf.py)) has 300 trees and sees the ten values of a single pixel.

The convolutional network ([`04_cnn.py`](../src/04_cnn.py)) sees the pixel with its surroundings, a window of 9 x 9 pixels or 270 m. Four convolutions of 3 x 3 pixels without padding shrink that window to a single position. They have 32, 64, 64 and 128 filters, and a 1 x 1 layer turns the last 128 values into six class scores. Batch normalization and ReLU follow each convolution, dropout is 0.3, and the network has 133,542 weights. Because nothing is padded inside the network, it can run over a complete image in one pass. Training ran for 40 epochs with the AdamW optimizer (learning rate 0.001 with cosine decay, weight decay 0.0001, batches of 512) on windows that were flipped and rotated at random. The epoch with the best macro-F1 on the validation blocks was kept.

Both models get the same training pixels, so their difference shows what the surroundings of a pixel are worth. [accuracy.md](accuracy.md) has the comparison.

### Correction for class sizes

Equal shares in training make rare classes seem common. Bare land is 0.9% of the labeled land but one sixth of the training set. The class probabilities are therefore multiplied by the ratio of the true share to the training share, and the class with the largest product is chosen ([Saerens et al. 2002](https://doi.org/10.1162/089976602753284446)). This raises the overall accuracy of the CNN from 94.8% to 96.0% and that of the random forest from 90.9% to 93.4%.

### Clean-up

A 3 x 3 majority filter removes single stray pixels from each yearly map. A pixel under cloud keeps the class of the summer before, or takes that of the next summer if there is none. A pixel needs a clear view in 11 or more of the 14 summers. On 0.1% of the land this fails, and those pixels are left out.

## The loss rule

Class maps alone date a loss poorly. At the edge of a forest a pixel can jump between "tree cover" and "shrub/grass" from one summer to the next because of haze, drought or the date of the image. The class maps are therefore asked one question only, where trees stood in 2013. The year of the loss comes from a continuous index.

A pixel is a candidate when both classifiers call it tree cover in 2013. That gives 264,724 ha.

The reference is undisturbed forest: the 222,239 ha that the CNN calls tree cover in every one of the 14 summers. Their median NBR is subtracted from every pixel of the same summer. What remains, `d(t)`, no longer contains the difference between a dry and a wet year or between two image dates. The lower limit `L(t)` is the 5th percentile of `d(t)` among undisturbed forest. It is recomputed for every summer and lies between -0.313 (2013) and -0.235 (2014).

A candidate is lost in summer `t` when all of this holds:

1. It was inside the range before: the mean of `d - L` over up to three summers before `t` is not negative.
2. It is below the range in two summers in a row: `d(t) < L(t)` and `d(t+1) < L(t+1)`.
3. The fall is real: the mean of `d` over up to three summers before `t`, minus the mean of `d(t)` and `d(t+1)`, is at least 0.10.
4. It stays open: `d < L` in 2026 and in at least 75% of the summers from `t` on.
5. It belongs to a patch of at least 5 connected pixels (0.45 ha), diagonal neighbors included.

The year of loss is the first `t` that meets the conditions. In a summer without a clear view a pixel keeps its state, below the range or inside it, from the summer before. The value 0.10 is the first step of the burn-severity scale of Key and Benson (Landscape Assessment, USDA Forest Service, RMRS-GTR-164-CD, 2006). In undisturbed forest a fall that large occurs in 2.0% of the cases.

Without condition 4 the same rule gives the *disturbance* map: everything that was cleared at some point, whether it grew back or not. That is 20,690 ha, against 12,358 ha of permanent loss. Of the disturbed area 7,481 ha (36%) is tree cover again in 2026.

<p align="center">
  <img src="../assets/screens/loss-rule.jpg" width="880" alt="NBR of one pixel at Istanbul Airport from 2013 to 2026, each summer shown as a small satellite picture. Until 2014 the pixel lies in the green band of undisturbed forest, in 2015 at its lower edge, in 2016 it falls far below and stays there until 2026.">
</p>
<p align="center"><sub>The rule at work on one pixel under the terminal of Istanbul Airport. Green band: range of undisturbed forest. The index leaves the band in 2016 and never comes back.</sub></p>

## What was tried and dropped

Two simpler rules came first. Both read the loss from the class maps.

| Rule | Permanent loss (ha) | Of it near a Hansen loss | Disturbance (ha) | Yearly r with Hansen |
|---|---:|---:|---:|---:|
| Class maps only: no tree cover in `t`, `t+1`, 2026 and 75% of the summers since | 13,273 | 60% | 24,888 | 0.56 |
| Class maps and an NBR fall of 0.10 | 11,189 | 67% | 17,116 | 0.72 |
| Final rule | 12,358 | 76% | 20,690 | 0.82 |
| Final rule, random forest maps in place of the CNN maps | 12,621 | 75% | 20,979 | 0.82 |

"Near" means within one pixel. The last column correlates the yearly disturbance with the yearly loss of Hansen.

The second rule was tested on a first random sample of 240 points, and it failed. Of its 100 loss points only 60 were confirmed, and 39 of the other 40 had no trees in 2013: the remarks speak of crop fields, tracks, clearings and strips along roads, which the network had drawn as tree cover in 2013. The final rule therefore asks for two things at the start. Both classifiers have to see trees in 2013, and the index has to lie inside the range of undisturbed forest. A new sample was then drawn for the accuracy figures, see [accuracy.md](accuracy.md).

The result depends moderately on the two thresholds:

| Change to the final rule | Permanent loss (ha) | Of it near a Hansen loss |
|---|---:|---:|
| Lower limit at the 2.5th percentile | 10,803 | 77% |
| Lower limit at the 10th percentile | 13,339 | 76% |
| Fall of at least 0.05 | 13,395 | 71% |
| Fall of at least 0.15 | 11,365 | 80% |

The published map rests on the class maps of the network, which have the higher test accuracy. With those of the random forest the loss changes by 2%.

## Why two dates are not enough

Subtracting the class map of 2013 from the class map of 2026 yields 15,652 ha lost and 42,725 ha gained. The yearly series confirms only a third of this gain. On 14,584 ha without trees in 2013 the maps show tree cover in each of the last three summers. The remainder rests on one or two images and changes with their date, their haze and the noise at class borders. For the same reasons the total of tree cover moves from summer to summer, with a coefficient of variation of 3.1%, and the atlas gives no net balance.

## What the year means

A clearing made after the summer picture of one year appears in the picture of the next, so "2015" stands for the time between the summer of 2014 and the summer of 2015. Where the summer before was under cloud, the clearing may be older by another year. This concerns 307 ha (43%) of the loss of 2019, 444 ha (25%) of 2016 and 99 ha (14%) of 2020. In the other years it is 3% or less.

Loss that shows up for the first time in 2026 cannot be confirmed by a second summer and is left out. The clearings of 2024 and 2025 have had only one or two summers in which to turn green, so some of them may still leave the list.

## Comparison with Hansen Global Forest Change

[Hansen Global Forest Change](https://doi.org/10.1126/science.1244693) (version 1.13) maps yearly forest loss for the whole world, also from Landsat. It has no condition about the present: a stand cut in 2015 and closed again today remains on that map. Its fair partner is therefore the disturbance map. Hansen loss is counted where its tree cover of the year 2000 is at least 30%.

<p align="center">
  <img src="../assets/fig/yearly-loss-hansen.png" width="700" alt="Yearly bars of permanent loss and of disturbance in this project, 2014 to 2025, with the yearly loss of Hansen as a line. The line follows the disturbance bars more closely.">
</p>
<p align="center"><sub>In 2025 the permanent loss is larger than the disturbance. Each map counts a pixel once: a stand cleared in 2015, grown back and cleared again in 2025 is a disturbance of 2015 and a permanent loss of 2025.</sub></p>

| Comparison, 2014 to 2025 | This project, total | Hansen, total | Correlation of the 12 yearly values |
|---|---:|---:|---|
| Disturbance | 20,690 ha | 16,257 ha | r = 0.82 (95% interval 0.46 to 0.95) |
| Permanent loss | 12,358 ha | 16,257 ha | r = 0.48 (-0.13 to 0.83), not distinguishable from zero with 12 years |
| Permanent loss in the northern zone, 28.55 to 29.15 E and 41.10 to 41.36 N | 6,344 ha | 6,274 ha | r = 0.91 (0.71 to 0.98) |

Pixel by pixel, 84% of the Hansen loss lies within one pixel of a disturbance mapped here, and 76% of the permanent loss lies within one pixel of a Hansen loss. Where both have a year, it is the same for 72% and at most one year off for 93%.

[reproduce.md](reproduce.md) lists all scripts in the order in which they run.

Pictures on this page: Landsat courtesy of the U.S. Geological Survey; contains modified Copernicus Sentinel data 2015-2026; borders and motorway (c) OpenStreetMap contributors. All credits are in [data.md](data.md).
