"""Pick one display point within each mapped village linked to a roll booth."""
import json
from pathlib import Path

from shapely.geometry import shape

root = Path("maps")
districts = json.loads((root / "index.json").read_text())["districts"]
anchors = {}
for district, filename in districts.items():
    base = json.loads((root / filename).read_text())["features"]
    extra = json.loads((root / "locations" / filename.replace(".geojson", ".json")).read_text())
    largest = {}
    for feature in base + extra:
        p = feature["properties"]
        if not p["booth_count"]:
            continue
        geom = shape(feature["geometry"])
        if geom.geom_type == "MultiPolygon":
            geom = max(geom.geoms, key=lambda g: g.area)
        code = p["lgd"]
        if code not in largest or largest[code].area < geom.area:
            largest[code] = geom
    anchors[district] = {code: list(geom.representative_point().coords[0]) for code, geom in largest.items()}
(root / "local" / "booth-anchors.json").write_text(json.dumps(anchors, separators=(",", ":")))
