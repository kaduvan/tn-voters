"""Roll up booth figures when every supplied locality row identifies one village."""
import json
from collections import defaultdict
from pathlib import Path

local = Path("maps/local")
schemas = json.loads((local / "catalog.json").read_text())["schemas"]
fields = ["electors", "additions", "deletions", "notices"]
booth_schema = schemas["electors_by_booth"]
section_schema = schemas["booth_to_village"]
part_index = section_schema.index("part")
code_index = section_schema.index("lgd_village_code")
roll_part = booth_schema.index("part")
metrics = [booth_schema.index(field) for field in fields]


def empty():
    return {"booths": 0, "sums": [0] * len(fields), "reported": [0] * len(fields)}


villages = defaultdict(empty)
state = empty()
for path in sorted(local.glob("ac-*.json")):
    tables = json.loads(path.read_text())
    links = defaultdict(set)
    for row in tables.get("booth_to_village", []):
        links[row[part_index]].add(row[code_index])
    for row in tables["electors_by_booth"]:
        codes = links[row[roll_part]]
        if len(codes) != 1 or "" in codes:
            continue
        for total in (villages[next(iter(codes))], state):
            total["booths"] += 1
            for i, column in enumerate(metrics):
                if row[column] != "":
                    total["sums"][i] += int(row[column])
                    total["reported"][i] += 1

(local / "village-rolls.json").write_text(json.dumps(
    {"fields": fields, "villages": villages, "state": state}, separators=(",", ":")))
