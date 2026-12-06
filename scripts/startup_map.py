"""Embed district outlines in the landing page so first paint needs no data fetch."""
import json
import math
from html import escape
from pathlib import Path

from shapely.geometry import shape

path = Path("index.html")
html = path.read_text()
source = json.loads(Path("maps/overview/districts.geojson").read_text())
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
    group = sum(props["electors"] >= cut for cut in [500000, 1000000, 1500000, 2500000])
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
config = Path("maps/index.json").read_text().replace("<", "\\u003c")
start = html.index('<svg id="chart"')
end = html.index('<div id="tip"', start)
path.write_text(html[:start] + svg + '\n<script type="application/json" id="map-config">' + config + '</script>\n' + html[end:])
