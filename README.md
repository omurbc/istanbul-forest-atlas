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

