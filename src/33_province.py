"""Frame of the web map: site/data/province.json, one polygon that covers everything around the province.

Its outer ring is a box far beyond the view, its holes are the province. The second feature is the province with the
Bosphorus and the bays closed, without land of the neighbours: names and bridges of the base map are shown inside it only.
"""
import json

import numpy as np
import rasterio
import shapely
from rasterio import features
from rasterio.warp import transform_geom
from scipy import ndimage
from shapely.geometry import mapping, shape

from config import DATA, OUT, ROOT

WEB = ROOT / "site" / "data"
land = shapely.union_all([shape(f["geometry"]).buffer(1e-5) for f in json.loads((WEB / "districts.geojson").read_text())["features"]])
rest = shapely.box(24, 38, 34, 44).difference(land)
hull = land.buffer(.035).buffer(-.03)
with rasterio.open(OUT / "maps" / "lossyear_cnn.tif") as s:
    T, crs, size = s.transform, s.crs, s.shape
part = lambda g: features.rasterize([transform_geom("EPSG:4326", crs, mapping(g))], out_shape=size, transform=T, dtype="uint8") > 0
foreign = ndimage.binary_opening(part(hull) & ~part(land) & ~np.load(DATA / "sea.npy"), iterations=8)  # strips under 500 m are the shore
hull = hull.difference(shapely.union_all([shape(transform_geom(crs, "EPSG:4326", g)) for g, v in features.shapes(foreign.astype("uint8"), foreign, transform=T)]).buffer(.002))
hull = shapely.simplify(hull, .002)
cut = lambda g: json.loads(json.dumps(mapping(shapely.set_precision(g, 1e-5))))
path = WEB / "province.json"
path.write_text(json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"part": n}, "geometry": cut(g)} for n, g in (("around", rest), ("inside", hull))]}, separators=(",", ":")))
print(path.name, path.stat().st_size // 1024, "KB", rest.geom_type, hull.geom_type, "holes", len(rest.interiors) if rest.geom_type == "Polygon" else [len(p.interiors) for p in rest.geoms])
