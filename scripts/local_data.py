"""Index all supplied CSV tables at their published geographic levels."""
import argparse
import csv
import io
import json
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path)
args = parser.parse_args()
out = Path("maps/local")
out.mkdir(exist_ok=True)
schemas = {}
seats = defaultdict(dict)
villages = {}
panchayats = {}
districts = {}
seat_names = {}


def save(path, data):
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))


with ZipFile(args.archive) as z:
    for filename in sorted(z.namelist()):
        if not filename.endswith(".csv"):
            continue
        name = Path(filename).stem
        with io.TextIOWrapper(z.open(filename), encoding="utf-8-sig") as stream:
            reader = csv.DictReader(stream)
            schemas[name] = reader.fieldnames
            for row in reader:
                values = list(row.values())
                if name == "electors_by_panchayat":
                    code = row["gram_panchayat_code"]
                    if code in panchayats:
                        raise ValueError(f"Repeated panchayat {code}")
                    panchayats[code] = values
                    continue
                if name == "electors_by_district":
                    districts[row["district"]] = values
                    continue
                ac = row["ac"]
                seats[ac].setdefault(name, []).append(values)
                if name == "electors_by_constituency":
                    seat_names[ac] = row["constituency"]
                if name != "booth_to_village" or not row["lgd_village_code"]:
                    continue
                code = row["lgd_village_code"]
                village = villages.setdefault(code, {
                    "name": row["village_name"], "local": row["village_name_local"],
                    "district": row["district"], "links": defaultdict(set),
                    "sections": 0, "voters": 0, "missing": 0, "gps": set()})
                village["links"][ac].add(row["part"])
                village["sections"] += 1
                if row["voters"]:
                    village["voters"] += int(row["voters"])
                else:
                    village["missing"] += 1
                if row["gram_panchayat_code"]:
                    village["gps"].add(row["gram_panchayat_code"])

for village in villages.values():
    village["links"] = {ac: sorted(parts, key=int) for ac, parts in village["links"].items()}
    village["gps"] = sorted(village["gps"])
    if village["missing"]:
        village["voters"] = None

boundary_districts = {}
for path in sorted(Path("maps").glob("*.geojson")):
    collection = json.loads(path.read_text())
    for feature in collection["features"]:
        props = feature["properties"]
        code = props["lgd"]
        if code:
            boundary_districts.setdefault(code, props["district"])
        village = villages.get(code)
        props["linked_sections"] = village["sections"] if village else None
        props["linked_section_voters"] = village["voters"] if village else None
    save(path, collection)

for ac, tables in seats.items():
    save(out / f"ac-{ac}.json", tables)
save(out / "villages.json", villages)
save(out / "panchayats.json", panchayats)
save(out / "districts.json", districts)
save(out / "catalog.json", {"schemas": schemas, "seats": seat_names, "boundary_districts": boundary_districts})
print(f"{len(seats)} constituencies, {len(villages)} coded villages, {len(panchayats)} panchayats")
