"""Embed district outlines in the landing page so first paint needs no data fetch."""
import json
import math
from html import escape
from pathlib import Path
from collections import defaultdict

from shapely.geometry import shape

path = Path("index.html")
html = path.read_text()
source = json.loads(Path("maps/overview/districts.geojson").read_text())
directory = json.loads(Path("maps/locations/directory.json").read_text())
villages = json.loads(Path("maps/local/villages.json").read_text())
by_district = defaultdict(list)
for code, village in directory.items():
    if village["inDirectory"]:
        by_district[village["district"]].append(code)


def coverage(codes):
    linked = [villages[code] for code in codes if code in villages]
    booths = {(ac, part) for v in linked for ac, parts in v["links"].items() for part in parts}
    return {"village_count": len(codes), "linked_villages": len(linked),
            "linked_booths": len(booths), "linked_rows": sum(v["sections"] for v in linked)}


sx = math.cos(math.radians(11))
paths = []
extent = []
for feature in source["features"]:
    props = feature["properties"]
    props.update(coverage(by_district[props["district"]]))
    geom = shape(feature["geometry"]).simplify(.002, preserve_topology=True)
    polygons = [geom] if geom.geom_type == "Polygon" else geom.geoms
    extent.append(geom.bounds)
    rings = []
    for polygon in polygons:
        for ring in [polygon.exterior, *polygon.interiors]:
            coords = " ".join(f"{x*sx:.4f},{-y:.4f}" for x, y in ring.coords)
            rings.append(f"M{coords}Z")
    share = 100 * props["linked_villages"] / props["village_count"] if props["village_count"] else 0
    group = sum(share >= cut for cut in [20, 40, 60, 80])
    color = ["#d9e4c3", "#a6c298", "#76a785", "#417f6b", "#215b51"][group]
    data = escape(json.dumps(props, separators=(",", ":")), quote=True)
    name = escape(props["district"], quote=True)
    paths.append(f'<path data-properties="{data}" data-name="{name}" fill="{color}" fill-rule="evenodd" d="{"".join(rings)}"><title>{name}</title></path>')
west = min(b[0] for b in extent) * sx
east = max(b[2] for b in extent) * sx
north = -max(b[3] for b in extent)
south = -min(b[1] for b in extent)
pad = max(east-west, south-north) * .05
view = f"{west-pad:.5f} {north-pad:.5f} {east-west+2*pad:.5f} {south-north+2*pad:.5f}"
svg = f'<svg id="chart" role="img" aria-label="Tamil Nadu districts" viewBox="{view}">\n' + "\n".join(paths) + "\n</svg>"
config = json.loads(Path("maps/index.json").read_text())
config["villageCoverage"] = coverage([code for codes in by_district.values() for code in codes])
rolls = json.loads(Path("maps/local/village-rolls.json").read_text())
config["villageRollFields"] = rolls["fields"]
config["villageRoll"] = rolls["state"]
config = json.dumps(config, ensure_ascii=False, indent=2).replace("<", "\\u003c")
start = html.index('<svg id="chart"')
end = html.index('<div id="tip"', start)
path.write_text(html[:start] + svg + '\n<script type="application/json" id="map-config">' + config + '</script>\n' + html[end:])
