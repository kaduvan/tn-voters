"""Build constituency choropleths from the supplied Tamil Nadu release."""
import argparse
import csv
import io
import json
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path)
args = parser.parse_args()
root = Path("maps")
village_files = sorted(root.glob("*.geojson"))
mapped = set()
districts = {}
for path in village_files:
    features = json.loads(path.read_text())["features"]
    districts[features[0]["properties"]["district"]] = path.name
    mapped.update(f["properties"]["lgd"] for f in features if f["properties"]["booth_count"])

with ZipFile(args.archive) as archive:
    def rows(name):
        with archive.open(f"tamil-nadu/{name}.csv") as raw:
            yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"))

    total, matched = Counter(), Counter()
    for row in rows("booth_to_village"):
        ac = row["ac"]
        total[ac] += 1
        if row["lgd_village_code"] in mapped and row["part"].strip():
            matched[ac] += 1
    roll = {row["ac"]: row for row in rows("electors_by_constituency")}
    collection = json.loads(archive.read("tamil-nadu/constituency_boundaries.geojson"))

features = collection["features"]
keys = [str(f["properties"]["ac"]) for f in features]
if len(set(keys)) != len(keys) or set(keys) != roll.keys() or not total.keys() <= set(keys):
    raise ValueError("Constituency keys differ between geometries, sections and roll data")
report = json.loads((root / "join-report.json").read_text())
if sum(matched.values()) != report["matched_rows"] or sum(total.values()) != report["csv_rows"]:
    raise ValueError("Statewide and constituency join totals disagree")

for feature, ac in zip(features, keys):
    props = feature["properties"]
    row = roll[ac]
    props.update(district=row["district"], sections=total[ac], mapped_sections=matched[ac],
                 coverage=round(100 * matched[ac] / total[ac], 2) if total[ac] else None,
                 left_off=float(row["pct_left_off"]) if row["pct_left_off"] else None,
                 deletions=int(row["deletions"]) if row["deletions"] else None)

colors = ["#e0f0e9", "#a8d7c6", "#69b69e", "#298770", "#075a49"]
layers = [
    ("coverage", "Sections mapped to villages", "%", [20, 40, 60, 80]),
    ("left_off", "Electors left off the draft roll", "%", [5, 10, 15, 20]),
    ("deletions", "Final-roll deletions", "", [500, 1000, 2000, 4000]),
]
directory = root / "assembly"
directory.mkdir(exist_ok=True)
for key, label, unit, cuts in layers:
    for f in features:
        props = f["properties"]
        value = props[key]
        props["fill"] = "#d8dadd" if value is None else colors[sum(value >= c for c in cuts)]
        props["fill-opacity"] = 0.85
    (directory / f"{key}.geojson").write_text(json.dumps(collection, separators=(",", ":")))
(root / "index.json").write_text(json.dumps({"districts": districts, "colors": colors,
    "layers": [{"key": k, "label": l, "unit": u, "cuts": c} for k,l,u,c in layers]}, indent=2))
