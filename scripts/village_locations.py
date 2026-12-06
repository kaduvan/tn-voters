"""Index the full Tamil Nadu LGD directory and add supplementary village locations."""
import argparse
import csv
import json
import unicodedata
from collections import defaultdict
from pathlib import Path

import pyarrow.parquet as pq
from shapely import from_wkb
from shapely.geometry import shape, mapping

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory_csv")
parser.add_argument("survey_polygons")
parser.add_argument("survey_points")
args = parser.parse_args()
maps = Path("maps")
out = maps / "locations"
out.mkdir(exist_ok=True)
district_shapes = json.loads((maps / "overview/districts.geojson").read_text())["features"]
districts = {str(f["properties"]["lgd"]): f["properties"]["district"] for f in district_shapes}
outlines = {f["properties"]["district"]: shape(f["geometry"]) for f in district_shapes}
roll = json.loads((maps / "local/villages.json").read_text())
directory = {}
names = defaultdict(set)
features = defaultdict(list)
located = {}
methods = {}


def normal(name):
    return "".join(c for c in unicodedata.normalize("NFKD", name or "").casefold() if c.isalnum())


with open(args.directory_csv, encoding="utf-8-sig", newline="") as source:
    for r in csv.DictReader(source):
        if r["State Code"] != "33":
            continue
        code = r["Village Code"]
        district = districts[r["District Code"]]
        directory[code] = {"name": r["Village Name (In English)"], "local": r["Village Name (In Local)"],
                           "district": district, "subdistrict": r["Sub-District Name (In English)"]}
        names[r["District Code"], r["Sub-District Code"], normal(directory[code]["name"])].add(code)
directory_ids = set(directory)

for path in sorted(maps.glob("*.geojson")):
    for f in json.loads(path.read_text())["features"]:
        p = f["properties"]
        code = p["lgd"]
        if code:
            directory.setdefault(code, {"name": p["village"], "district": p["district"]})
            located.setdefault(code, p["district"])
            methods[code] = "LGD boundary"
primary = set(located)


def add(code, district, geom, method):
    record = roll.get(code)
    props = {"lgd": code, "village": directory[code]["name"], "district": district, "method": method,
             "linked_sections": record["sections"] if record else None,
             "linked_section_voters": record["voters"] if record else None,
             "booth_count": sum(map(len, record["links"].values())) if record else None}
    features[district].append({"type": "Feature", "properties": props, "geometry": mapping(geom)})
    located.setdefault(code, district)
    methods[code] = method


rows = pq.read_table(args.survey_polygons, columns=["State_LGD", "Vill_LGD", "Dist_LGD", "VILLAGE_C", "geometry"],
                     filters=[("State_LGD", "=", "33")])
for r in rows.to_pylist():
    code = (r["Vill_LGD"] or "").strip()
    district = districts.get((r["Dist_LGD"] or "").lstrip("0"))
    if not code.isdecimal() or int(code) == 0 or code in primary:
        continue
    geom = from_wkb(r["geometry"])
    if code in directory_ids:
        district = directory[code]["district"]
        if not outlines[district].covers(geom.representative_point()):
            continue
        if normal(directory[code]["name"]) != normal(r["VILLAGE_C"]):
            continue
    elif not district or not outlines[district].covers(geom.representative_point()):
        continue
    if geom.is_empty or geom.geom_type not in {"Polygon", "MultiPolygon"}:
        continue
    directory.setdefault(code, {"name": r["VILLAGE_C"] or code, "district": district})
    add(code, district, geom.simplify(.0002, preserve_topology=True), "Survey boundary · exact LGD")

points = defaultdict(set)
rows = pq.read_table(args.survey_points, columns=["lgd_district_code", "lgd_sub_dist_code", "vill_name_c", "geometry"],
                     filters=[("lgd_state_code", "=", 33)])
for r in rows.to_pylist():
    key = (str(r["lgd_district_code"]), str(r["lgd_sub_dist_code"]), normal(r["vill_name_c"]))
    if len(names.get(key, ())) == 1:
        points[key].add(r["geometry"])
for key, values in points.items():
    code = next(iter(names[key]))
    if code in located or len(values) != 1 or not key[2]:
        continue
    district = districts[key[0]]
    geom = from_wkb(next(iter(values)))
    if geom.geom_type == "Point" and outlines[district].covers(geom):
        add(code, district, geom, "Survey point · unique village name within LGD subdistrict")

for code, v in roll.items():
    directory.setdefault(code, {"name": v["name"], "local": v["local"], "district": v["district"]})
for code, row in directory.items():
    if code in located:
        row.update(mapDistrict=located[code], method=methods[code])
    row["inDirectory"] = code in directory_ids
for district in districts.values():
    filename = district.lower().replace(" ", "-") + ".json"
    (out / filename).write_text(json.dumps(features[district], separators=(",", ":"), ensure_ascii=False))
(out / "directory.json").write_text(json.dumps(directory, separators=(",", ":"), ensure_ascii=False))
for title, codes in [("Current LGD directory", directory_ids), ("Roll lookup", set(roll)), ("All sources", set(directory))]:
    print(title, len(codes), "mapped", len(codes & located.keys()), "survey polygons",
          sum(methods.get(c, "").startswith("Survey boundary") for c in codes), "points",
          sum(methods.get(c, "").startswith("Survey point") for c in codes))
