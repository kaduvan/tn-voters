"""Embed district outlines in the landing page so first paint needs no data fetch."""
import json
import math
from html import escape
from pathlib import Path

from shapely.geometry import shape

path = Path("index.html")
html = path.read_text()
source = json.loads(Path("maps/overview/districts.geojson").read_text())
heat = json.loads(Path("maps/local/heatmaps.json").read_text())
district_names = {"Kanchipuram": "Kancheepuram", "Tuticorin": "Thoothukudi", "Villupuram": "Viluppuram"}
positive = sorted(r["metrics"]["electors"][0] for r in heat["districts"].values() if r["metrics"].get("electors", [0])[0])
cuts = sorted({positive[i * len(positive) // 4] for i in range(1, 4)} - {positive[0]})
sx = math.cos(math.radians(11))
paths = []
extent = []
for feature in source["features"]:
    props = feature["properties"]
    geom = shape(feature["geometry"]).simplify(.002, preserve_topology=True)
    polygons = [geom] if geom.geom_type == "Polygon" else geom.geoms
    extent.append(geom.bounds)
    rings = []
    for polygon in polygons:
        for ring in [polygon.exterior, *polygon.interiors]:
            coords = " ".join(f"{x*sx:.4f},{-y:.4f}" for x, y in ring.coords)
            rings.append(f"M{coords}Z")
    district = props["district"]
    pair = heat["districts"][district_names.get(district, district)]["metrics"].get("electors")
    color = "#c8ced0" if pair is None else ["#d4eadf", "#93c9b4", "#468f7e", "#19594f"][sum(pair[0] >= cut for cut in cuts)]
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
config["heat"] = heat
rolls = json.loads(Path("maps/local/village-rolls.json").read_text())
config["villageRollFields"] = rolls["fields"]
config = json.dumps(config, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
start = html.index('<svg id="chart"')
end = html.index('<div id="tip"', start)
path.write_text(html[:start] + svg + '\n<script type="application/json" id="map-config">' + config + '</script>\n' + html[end:])
