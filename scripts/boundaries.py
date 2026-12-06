"""Extract display GeoJSON from the LGD/BharatMaps villages GeoParquet release."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

import pyarrow.parquet as pq
import shapely


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("parquet", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    columns = ["vil_lgd", "dtname", "vilname11", "vilnam_soi", "geometry"]
    table = pq.read_table(args.parquet, columns=columns, filters=[("state_lgd", "=", 33)])
    districts = defaultdict(list)
    for row in table.to_pylist():
        geom = shapely.from_wkb(row["geometry"])
        simplified = geom.simplify(0.0002, preserve_topology=True)
        village = (row["vilname11"] or "").strip() or (row["vilnam_soi"] or "").strip()
        code = row["vil_lgd"]
        properties = {"lgd": str(code) if code and code > 0 else None,
                      "village": village, "district": row["dtname"]}
        districts[row["dtname"]].append({"type": "Feature", "properties": properties,
                                         "geometry": json.loads(shapely.to_geojson(simplified))})
    if not districts:
        raise ValueError("No Tamil Nadu boundaries in input")
    args.output.mkdir(parents=True, exist_ok=True)
    for district, features in districts.items():
        path = args.output / (district.lower().replace(" ", "-") + ".geojson")
        with path.open("w", encoding="utf-8") as out:
            json.dump({"type": "FeatureCollection", "features": features}, out,
                      ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
