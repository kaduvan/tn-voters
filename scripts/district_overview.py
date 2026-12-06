"""Build the state navigation layer from LGD district outlines and supplied roll totals."""
import argparse
import json
from pathlib import Path

import pyarrow.parquet as pq
import shapely

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("parquet")
args = parser.parse_args()
maps = Path("maps")
schemas = json.loads((maps / "local/catalog.json").read_text())["schemas"]
roll = json.loads((maps / "local/districts.json").read_text())
names = {"Kanchipuram": "Kancheepuram", "Tuticorin": "Thoothukudi", "Villupuram": "Viluppuram"}
features = []
rows = pq.read_table(args.parquet, columns=["dtname", "dist_lgd", "geometry"],
                     filters=[("state_lgd", "=", 33)]).to_pylist()
for row in rows:
    name = row["dtname"]
    data = dict(zip(schemas["electors_by_district"], roll[names.get(name, name)], strict=True))
    shape = shapely.from_wkb(row["geometry"]).simplify(0.001, preserve_topology=True)
    label = shape.representative_point()
    props = {"district": name, "label": [label.x, label.y], "lgd": row["dist_lgd"]}
    for key in ["electors", "booths", "constituencies", "additions", "deletions"]:
        props[key] = int(data[key]) if data[key] else None
    features.append({"type": "Feature", "properties": props, "geometry": json.loads(shapely.to_geojson(shape))})
expected = json.loads((maps / "index.json").read_text())["districts"]
assert len(features) == len(expected) and {f["properties"]["district"] for f in features} == expected.keys()
out = maps / "overview"
out.mkdir(exist_ok=True)
(out / "districts.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")))
