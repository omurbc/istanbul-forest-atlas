"""Labels from WorldCover 2021, feature stacks for each year, spatial block split.

Outputs (data/):
  labels_30m.tif   class 0-5 where all nine 10 m WorldCover pixels agree, else 255
  feat_2021.npy    (10, H, W) float32: 6 bands + NDVI, NDBI, MNDWI, NBR (other years computed on the fly)
  study.npy        (H, W) bool: inside Istanbul province and not sea
  blocks.npy       (H, W) int8: 0 train, 1 validation, 2 test (3 km blocks)
  sea.npy          (H, W) bool: Black Sea + Bosphorus, excluded from training, testing and maps
"""
import json

import numpy as np
import rasterio
from scipy import ndimage

from config import CLASSES, CRS, DATA, NODATA_CLASS, PROVINCE, TAB, WC_TO_CLASS

BLOCK = 100  # pixels, 3 km
SPLIT = (0.7, 0.1, 0.2)
SEED = 42
FEATURES = ["blue", "green", "red", "nir08", "swir16", "swir22", "NDVI", "NDBI", "MNDWI", "NBR"]


def nd(a, b):
    """Normalized difference; 0 where both bands are near zero (deep water)."""
    with np.errstate(divide="ignore", invalid="ignore"):
        r = (a - b) / (a + b)
    return np.where(a + b < 0.01, 0.0, r)


def features(year, save=False):
    with rasterio.open(DATA / f"landsat_{year}.tif") as src:
        b = np.clip(src.read(), 0, 1)  # small negative SR over dark water -> 0
    blue, green, red, nir, sw1, sw2 = b
    f = np.concatenate([b, np.stack([nd(nir, red), nd(sw1, nir), nd(green, sw1), nd(nir, sw2)])]).astype(np.float32)
    if save:
        np.save(DATA / f"feat_{year}.npy", f)
    return f


def study_mask(sea):
    """Inside the Istanbul province polygon and not sea."""
    import geopandas as gpd
    from rasterio import features as rfeat
    with rasterio.open(DATA / "landsat_2021.tif") as ref:
        t, shp = ref.transform, (ref.height, ref.width)
    g = gpd.read_file(PROVINCE).to_crs(CRS)
    prov = rfeat.rasterize([(x, 1) for x in g.geometry], out_shape=shp, transform=t, fill=0,
                           dtype="uint8").astype(bool)
    st = prov & ~sea
    np.save(DATA / "study.npy", st)
    return st


def labels():
    with rasterio.open(DATA / "wc2021_10m.tif") as src:
        wc, prof = src.read(1), src.profile
    lut = np.full(256, NODATA_CLASS, np.uint8)
    for code, c in WC_TO_CLASS.items():
        lut[code] = c
    cls = lut[wc]
    h, w = cls.shape[0] // 3, cls.shape[1] // 3
    sub = cls[: h * 3, : w * 3].reshape(h, 3, w, 3).transpose(0, 2, 1, 3).reshape(h, w, 9)
    pure = (sub == sub[..., :1]).all(-1) & (sub[..., 0] != NODATA_CLASS)
    lab = np.where(pure, sub[..., 0], NODATA_CLASS).astype(np.uint8)
    with rasterio.open(DATA / "landsat_2021.tif") as ref:
        p = ref.profile
    p.update(count=1, dtype="uint8", nodata=NODATA_CLASS)
    with rasterio.open(DATA / "labels_30m.tif", "w", **p) as dst:
        dst.write(lab, 1)
    return lab


def sea_mask():
    """Largest connected permanent-water body in the Hansen data mask: the Black Sea
    and the Bosphorus. Lakes and reservoirs (Terkos, Alibeykoy, ...) are kept."""
    with rasterio.open(DATA / "hansen.tif") as src:
        water = src.read(3) == 2
    lab, n = ndimage.label(water)
    sizes = ndimage.sum(water, lab, range(1, n + 1))
    sea = lab == (int(np.argmax(sizes)) + 1)
    np.save(DATA / "sea.npy", sea)
    return sea


def blocks(shape):
    rng = np.random.default_rng(SEED)
    nby, nbx = -(-shape[0] // BLOCK), -(-shape[1] // BLOCK)
    assign = rng.choice(3, size=(nby, nbx), p=SPLIT).astype(np.int8)
    bl = np.kron(assign, np.ones((BLOCK, BLOCK), np.int8))[: shape[0], : shape[1]]
    np.save(DATA / "blocks.npy", bl)
    return bl


if __name__ == "__main__":
    lab = labels()
    sea = sea_mask()
    study = study_mask(sea)
    lab[~study] = NODATA_CLASS
    with rasterio.open(DATA / "labels_30m.tif", "r+") as dst:
        dst.write(lab, 1)
    print("sea share", sea.mean().round(4), "study share", study.mean().round(4))
    f21 = features(2021, save=True)
    bl = blocks(lab.shape)
    valid = ~np.isnan(f21).any(0)
    rows = []
    for c, name in enumerate(CLASSES):
        m = (lab == c) & valid
        rows.append({"class": name, **{s: int((m & (bl == i)).sum())
                                       for i, s in enumerate(["train", "val", "test"])}})
    TAB.mkdir(parents=True, exist_ok=True)
    (TAB / "label_counts.json").write_text(json.dumps(rows, indent=1))
    print("pure share of study pixels:", ((lab != NODATA_CLASS) & study).sum() / study.sum())
    for r in rows:
        print(r)
