# Accuracy

Two maps were tested in two different ways.

| Question | Test | Result |
|---|---|---|
| Does the land-cover map give a pixel the right class? | 1,040,102 labeled pixels in blocks that no model saw in training | 96.0% agreement with ESA WorldCover 2021 |
| Did trees really go where the loss map says so, and which losses does it miss? | 250 random points, read from satellite images without the map | 82 ± 8% of the mapped loss confirmed, 53 ± 15% of all loss found |

The second row belongs to the 12,358 ha of the atlas. The first compares one map with another and says little about change.

## Land cover

Producer's accuracy (PA) is the share of the labeled pixels of a class that the map finds. User's accuracy (UA) is the share of the pixels mapped as a class that also carry its label. F1 combines the two.

| Class | Test pixels | CNN PA | CNN UA | CNN F1 | Random forest PA | Random forest UA | Random forest F1 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Tree cover | 622,462 | 0.987 | 0.984 | 0.985 | 0.982 | 0.973 | 0.978 |
| Shrub/grass | 92,853 | 0.806 | 0.825 | 0.816 | 0.665 | 0.752 | 0.706 |
| Cropland | 146,223 | 0.927 | 0.925 | 0.926 | 0.870 | 0.845 | 0.857 |
| Built-up | 160,756 | 0.978 | 0.976 | 0.977 | 0.971 | 0.957 | 0.964 |
| Bare/mine | 5,377 | 0.737 | 0.741 | 0.739 | 0.468 | 0.696 | 0.560 |
| Water | 12,431 | 0.984 | 0.989 | 0.986 | 0.979 | 0.986 | 0.982 |

| All classes, with 95% intervals | Overall accuracy | Kappa | Macro-F1 |
|---|---|---:|---|
| CNN | 96.0% (95.3 to 96.6) | 0.931 | 0.905 (0.884 to 0.920) |
| Random forest | 93.4% (92.3 to 94.4) | 0.887 | 0.841 (0.812 to 0.862) |

The intervals come from drawing the 158 test blocks again 2,000 times, because single pixels are too similar to their neighbors to count as independent. The network leads by 2.2 to 3.0 points of overall accuracy.

<p align="center">
  <img src="../assets/fig/class-accuracy.png" width="760" alt="Left: F1 score of both classifiers for the six classes, nearly equal for tree cover, built-up and water, with a clear lead of the CNN for shrub, cropland and bare land. Right: fall of macro-F1 when one Landsat band is shuffled, largest for the second shortwave infrared band in the CNN and for the first in the random forest.">
</p>
<p align="center"><sub>Left: F1 by class. Right: how much each model depends on a band, measured by the fall of macro-F1 when the values of that band are shuffled.</sub></p>

The lead comes from the surroundings. On 12,000 test pixels with equal class sizes the network reaches a macro-F1 of 0.936. When its window is filled with copies of the center pixel, the score drops to 0.836, below the 0.882 of the random forest.

Training used the summer of 2021 only. Against the same labels, the network maps of the other summers agree on 86.4% (2014) to 94.5% (2020) of the test pixels. Some of the difference is real change between the years, the rest comes from haze, cloud gaps and the date of the image.

WorldCover is a map as well. Its [validation report](https://pure.iiasa.ac.at/18981/1/WorldCover_PVR_V2.0.pdf) gives an overall accuracy of 76.7% worldwide and 77.9% for Europe. In addition, only pixels with a single class are tested here, and mixed pixels are harder. Accuracy on the ground will be lower than 96%.

The files behind this section: [`t2_accuracy.md`](../results/tables/t2_accuracy.md), `accuracy_cnn.json`, `accuracy_rf.json`, `extra_checks.json` and `importance_bands.json` in [`results/tables`](../results/tables).

## Loss map

### The sample

All land that both classifiers call tree cover in 2013 was divided into four groups, and points were drawn at random inside each of them.

| Group | Content | Area (ha) | Points |
|---|---|---:|---:|
| A | Permanent loss on the map | 12,358 | 90 |
| B | Disturbance on the map without permanent loss | 8,332 | 30 |
| C | No loss on the map, but a hint of one elsewhere: a loss in Hansen Global Forest Change, trees of 2017 that are gone in 2023 in the Impact Observatory land cover, or another class than tree cover in 2026 | 12,392 | 40 |
| D | All other tree cover of 2013 | 231,886 | 90 |

The areas add up to 244 ha more than the candidates in [method.md](method.md), because pixels with fewer than 11 clear summers were not removed before the draw.

Group C is there to catch misses. They are rare, and a plain random draw would hardly ever hit one.

### Reading the points

For each point a sheet shows the 450 x 450 m around it in eight summers: Landsat for 2013 and 2015, Sentinel-2 for 2017, 2019, 2021, 2023, 2025 and 2026. Every summer appears twice, in natural color and in a mix of near infrared, shortwave infrared and red, in which cleared land stands out. The sheets are in random order and carry a running number, without the group or any value of the map.

Two vision-language models read all 250 points separately. They noted whether trees stood there in 2013 and in 2026, the first picture without trees, how sure they were, and a short remark. On the question "loss or no loss" they agree for 91% of the points (kappa 0.81). At 34 points they named a different cover for 2013 or for 2026. One of the two models read these again on enlarged pictures, and its second reading was taken, before the groups were opened.

### The result

| Group | Read as loss | Share | Area of loss (ha) |
|---|---:|---:|---:|
| A | 74 of 90 | 82.2% | 10,161.0 |
| B | 13 of 30 | 43.3% | 3,610.6 |
| C | 9 of 40 | 22.5% | 2,788.1 |
| D | 1 of 90 | 1.1% | 2,576.5 |
| Sum | | | 19,136.2 |

The last column multiplies the area of a group by its share, the estimator that [Olofsson et al. (2014)](https://doi.org/10.1016/j.rse.2014.02.015) recommend for change maps. Three figures follow from the table:

- User's accuracy, 82 ± 8%. This share of the mapped loss is real.
- Error-adjusted area, 19,136 ± 5,600 ha. The interval is wide because a single point in group D stands for more than 2,500 ha.
- Producer's accuracy, 53 ± 15%. The map contains 10,161 of the 19,136 ha.

All intervals are 95%. The readings of each model alone would give 19,721 ha and 22,389 ha, with a user's accuracy of 84% and 81%.

<p align="center">
  <img src="../assets/screens/reference-points.jpg" width="820" alt="The 90 checked loss points of group A as small satellite pictures from summer 2026, 16 of them paler because the loss was not confirmed.">
</p>
<p align="center"><sub>The 90 points of group A as the atlas shows them, in summer 2026. The 16 paler ones were not confirmed.</sub></p>

### Where the map was wrong

Of the 16 points that were not confirmed, 10 had no tree cover in 2013. The remarks describe lake shores, gardens, road verges, small clearings, fields and quarry ground. At the other 6 trees still stood in 2026. In four of these a new road, a clearing or the edge of a quarry had taken only a part of the pixel.

### What the map misses

23 points outside group A were read as loss.

In group B there are 13 of them. The trees had gone and no closed stand had come back by 2026, but in 12 of the 13 cases the NBR was inside the range of undisturbed forest again. Low, dense regrowth looks like forest to this index, and the rule takes it for recovery.

The 10 points in groups C and D are mostly small: a power line corridor, a forest road, building plots, a cleared pad and narrow strips that fill part of a pixel. One is a clearing first visible in 2026, which the rule leaves out on purpose.

### Year of loss

For 65 of the 74 confirmed points in group A there is a first picture without trees: at 59 both readers name the same one, at 6 it comes from the second reading. The mapped year lies between that picture and the one before in 83% of the cases, and in 89% if one year of tolerance is allowed on each side.

### An earlier sample

A first sample of 240 points was drawn from the map of an earlier rule. It confirmed 60 of 100 losses and showed what had to change, see [method.md](method.md#what-was-tried-and-dropped). Since the rule was altered with these points in view, they are kept apart as a development sample and enter none of the figures above.

## Comparison with other maps

The Impact Observatory land cover is made from Sentinel-2 images at 10 m. Where this project maps a permanent loss between 2018 and 2023, 60.9% of the trees that Impact Observatory shows in 2017 are gone in 2023. In undisturbed forest it is 1.8%. The other way round, 48.8% of its tree loss between these two years lies in a disturbance mapped here.

The class map of 2026 disagrees with the loss map in one respect. On 3,596 ha of the lost land the network still sees tree cover. The atlas calls this part "thinned forest" or "small openings and forest edges". Of these pixels 68% are at most two pixels away from other land, against 11% in undisturbed forest, and their median NDVI is 0.52 against 0.86. They hold trees and open ground side by side, which is why the classes and the index disagree.

The comparison with Hansen Global Forest Change is in [method.md](method.md#comparison-with-hansen-global-forest-change).

## What these figures leave open

- The points were not visited, and all readings come from the models.
- For 2013 and 2015 there was only Landsat, in which a point is one pixel wide. "No trees in 2013" is therefore the least certain reading.
- The sample covers land that both classifiers call tree cover in 2013. Forest that either of them missed in that year is outside it.
- 250 points describe the province as a whole. They are too few for a single district or a single year.

## Check it yourself

[`points.csv`](../results/reference/accuracy_sample/points.csv) has the longitude and latitude of all 250 points, so each can be opened in any viewer with older satellite images. The readings are in `reader_a.csv` and `reader_b.csv`, the final labels in `final_labels.csv`, the figures of this page in `result.json`. A short script in [reproduce.md](reproduce.md#1-check-the-numbers-from-the-stored-files) computes the 82% and the 19,136 ha from these files without any download.

Pictures on this page: Landsat courtesy of the U.S. Geological Survey; contains modified Copernicus Sentinel data 2015-2026. All credits are in [data.md](data.md).
