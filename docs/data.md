# Data

All sources are open and need no account. The scripts download the large ones into `data/`. Git ignores that folder, except for the small inputs marked below.

## Sources

| Source | Version and access | License | What it does here |
|---|---|---|---|
| [Landsat 8 and 9, Collection 2 Level-2](https://doi.org/10.5066/P9OGBGM6) | surface reflectance, 30 m; path 180, rows 31 and 32; 15 June to 31 August of every year from 2013 to 2026; 164 scenes from the [Planetary Computer](https://planetarycomputer.microsoft.com/dataset/landsat-c2-l2) | public domain (USGS) | one composite for each summer: input of both classifiers, NBR series, loss years, most pictures on the site |
| [ESA WorldCover](https://doi.org/10.5281/zenodo.7254221) | 2021, v200, 10 m; public bucket of the project | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | labels for training and testing |
| [Hansen Global Forest Change](https://storage.googleapis.com/earthenginepartners-hansen/GFC-2025-v1.13/download.html) | v1.13, loss 2001 to 2025, 30 m; Google Cloud | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | comparison with the loss map; sea mask; one of the hints used to draw the reference sample |
| [Impact Observatory land cover](https://planetarycomputer.microsoft.com/dataset/io-lulc-annual-v02) | v02, 2017 to 2023, 10 m; Planetary Computer | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | comparison with the loss map; hint for the reference sample |
| [Sentinel-2 Level-2A](https://doi.org/10.5270/S2_-znk9xsj) | 10 m; Planetary Computer | Copernicus terms, free and open | images from which the reference sample was read; pictures of single places on the site |
| [Landsat 8, Collection 1 Level-1](https://cloud.google.com/storage/docs/public-datasets/landsat) | scenes of 2013 and 2014; Google Cloud | public domain (USGS) | pictures of 2013 and 2014 on the site, sharpened with the 15 m panchromatic band |
| [geoBoundaries](https://www.geoboundaries.org) | gbOpen, TUR ADM1 and ADM2, simplified geometry; the borders come from OpenStreetMap, 2021 | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | study area, 39 districts |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Overpass API, December 2026 | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | place names, Northern Marmara Motorway (O-7), outlines of Istanbul Airport |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | public bucket on AWS, zoom 8 and 10 | open, with the credits below | relief on the site; no role in the analysis |
| [Sentinel-2 cloudless by EOX](https://cloudless.eox.at) | yearly mosaics, 2016 to 2025 | CC BY-NC-SA 4.0 | satellite picture of a place that a visitor opens; streamed from EOX |
| [OpenFreeMap](https://openfreemap.org) | vector tiles, OpenMapTiles schema | data ODbL 1.0 | base map of the analysis page; streamed |

One Landsat file on the Planetary Computer is damaged (band SR_B7 of `LC08_L2SP_180031_20220723_02_T1`). Its scene is skipped and the gap is filled from the next dates.

The province border is simplified. With the full geometry of the same source the permanent loss is 12,354 ha in place of 12,358 ha.

The site stores no EOX tile. The license of those mosaics excludes commercial use, so anyone who runs the site commercially has to replace that layer or ask EOX.

## Files in this repository and their origin

| Files | Made from |
|---|---|
| `results/maps` | Landsat; the network was trained on WorldCover labels; sea mask from Hansen GFC; border from geoBoundaries |
| `results/tables` | the maps, compared with WorldCover, Hansen GFC and Impact Observatory; districts from geoBoundaries, motorway and place names from OpenStreetMap |
| `results/reference` | random pixels of the maps, read on Landsat and Sentinel-2 images; the images themselves are not included |
| `results/chatbot`, `data/bot` | questions written and labeled by language models in separate sessions; none comes from a real user |
| `data/istanbul_province.geojson`, `data/istanbul_districts.geojson` | geoBoundaries |
| `data/osm_motorway_o7.geojson`, `data/places_osm.json` | OpenStreetMap |
| `site/data`: `districts.geojson`, `province.json`, `hero/blocks.*` | geoBoundaries |
| `site/data`: `motorway.geojson`, `places.json`, `hero/airport*` | OpenStreetMap; in `places.json` also the figures of this map |
| `site/data`: `rgb_*`, `province*.webp`, `airport_*`, `place_*`, `hero/s13*`, `hero/s26*`, `hero/air_*` | Landsat composites |
| `site/data`: `lc_*`, `traj.bin.gz`, `nbr.bin.gz`, `annual.json`, `loss_shapes.json`, `hotspots.geojson`, `province_loss.png`, `forest_2013.webp`, `hero/trees.bin`, `hero/demo*`, `hero/wood*` | `results/maps` and `results/tables` |
| `site/data/hansen_shapes.json` | Hansen GFC |
| `site/data/cover`, `site/data/check` | Landsat 8 and Sentinel-2 scenes; `land_classes.webp` from `results/maps` |
| `site/data`: `relief.webp`, `forest_relief.webp`, `forest_far.webp`, `hero/ground.png`, `hero/far.png`, `hero/blocks_relief.webp` | Terrain Tiles; land mask of `hero/ground.png` and `hero/far.png` from Hansen GFC |
| `site/data`: `logs.webp`, `hero/tree_views*`, `hero/blocks_soil.webp` | drawn or rendered for this project |
| `assets/screens`, `assets/fig` | pictures of the site and charts of the results; map labels from OpenStreetMap; no EOX image |

## Licenses

The [MIT license](../LICENSE) covers the code: `src/`, the code cells of the notebook and the HTML, CSS and JavaScript of `site/`.

It does not cover the data. The files with geoBoundaries or OpenStreetMap geometry stay under the ODbL. Whatever is made from WorldCover, Hansen GFC or Impact Observatory needs the credit that CC BY 4.0 asks for.

Credits to give when the maps, tables or pictures are used:

- Landsat 8 and 9 courtesy of the U.S. Geological Survey.
- (c) ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium.
- Hansen/UMD/Google/USGS/NASA.
- Impact Observatory, Microsoft and Esri.
- Contains modified Copernicus Sentinel data 2015-2026.
- geoBoundaries (Runfola et al. 2020); (c) OpenStreetMap contributors.
- Terrain Tiles (Mapzen): produced using Copernicus data and information funded by the European Union (EU-DEM layers); ETOPO1, NOAA; GMTED2010 and SRTM, U.S. Geological Survey.
