"""Index mapped village features that overlap each supplied assembly boundary."""
import json
from pathlib import Path

from shapely import STRtree, make_valid
from shapely.geometry import shape

maps = Path("maps")
assembly = json.loads((maps / "assembly/coverage.geojson").read_text())["features"]
shapes = [make_valid(shape(feature["geometry"])) for feature in assembly]
tree = STRtree(shapes)
seats = [str(feature["properties"]["ac"]) for feature in assembly]
overlaps = {ac: {} for ac in seats}
districts = json.loads((maps / "index.json").read_text())["districts"]
for district, filename in districts.items():
    features = json.loads((maps / filename).read_text())["features"]
    extra = maps / "locations" / Path(filename).with_suffix(".json")
    features.extend(json.loads(extra.read_text()))
    # Positions follow districtFeatures() in the viewer, including uncoded polygons.
    for position, feature in enumerate(features):
        geometry = make_valid(shape(feature["geometry"]))
        for seat in tree.query(geometry, predicate="intersects"):
            if geometry.geom_type != "Point" and not geometry.relate_pattern(shapes[seat], "2********"):
                continue
            overlaps[seats[seat]].setdefault(district, []).append(position)

(maps / "local/constituency-villages.json").write_text(json.dumps(overlaps, separators=(",", ":")))
