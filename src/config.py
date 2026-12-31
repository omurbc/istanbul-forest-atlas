"""Shared settings: study area, target grid, scenes, classes."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = ROOT / "results"
FIG = OUT / "figures"
TAB = OUT / "tables"

# Whole Istanbul province (both sides of the Bosphorus), boundary from geoBoundaries ADM1.
# Landsat WRS-2 path 180 row 031 covers the entire province, row 032 fills its south edge.
PROVINCE = DATA / "istanbul_province.geojson"
BBOX_LL = (27.96, 40.78, 29.97, 41.60)  # lon_min, lat_min, lon_max, lat_max
CRS = "EPSG:32635"  # UTM 35N, native CRS of Landsat path 180
RES = 30.0

# Landsat 8/9 Collection 2 Level-2 (Microsoft Planetary Computer, landsat-c2-l2),
# WRS path 180, one composite of the best clear pixels per summer
YEARS = list(range(2013, 2027))  # every summer; 2021 is the training year
WINDOW = ("06-15", "08-31")
BANDS = ["blue", "green", "red", "nir08", "swir16", "swir22"]

# ESA WorldCover 2021 v200 codes -> 6 study classes
CLASSES = ["Tree cover", "Shrub/grass", "Cropland", "Built-up", "Bare/mine", "Water"]
WC_TO_CLASS = {10: 0, 20: 1, 30: 1, 40: 2, 50: 3, 60: 4, 80: 5, 90: 1}
NODATA_CLASS = 255
