"""Aggregate published booth counts and constituency deletion codes for the two map views."""
import json
from collections import defaultdict
from pathlib import Path

local = Path("maps/local")
schemas = json.loads((local / "catalog.json").read_text())["schemas"]
booth_fields = ["electors", "deletions"]
draft_fields = ["left_off", "absent", "shifted", "dead", "duplicate"]
reason_fields = schemas["final_roll_deletions_by_code"][5:]


def empty():
    return {"booths": 0, "seats": 0, "metrics": {}}


def add(group, field, raw):
    if raw != "":
        pair = group["metrics"].setdefault(field, [0, 0])
        pair[0] += int(raw)
        pair[1] += 1


state = empty()
districts = defaultdict(empty)
seats = defaultdict(empty)
villages = defaultdict(empty)
for path in sorted(local.glob("ac-*.json")):
    tables = json.loads(path.read_text())

    def rows(table):
        return (dict(zip(schemas[table], r, strict=True)) for r in tables.get(table, []))

    ac = path.stem[3:]
    district = next(rows("electors_by_constituency"))["district"]
    parents = [state, districts[district], seats[ac]]
    by_part = {}
    for r in rows("left_off_by_booth"):
        part = r["roll_part"]
        if part:
            if part in by_part:
                raise ValueError(f"Duplicate roll crosswalk in AC {ac}, part {part}")
            by_part[part] = r
    links = defaultdict(set)
    for r in rows("booth_to_village"):
        links[r["part"]].add(r["lgd_village_code"])
    seen = set()
    for r in rows("electors_by_booth"):
        part = r["part"]
        if part in seen:
            raise ValueError(f"Duplicate booth {ac}/{part}")
        seen.add(part)
        groups = parents
        codes = links[part]
        if len(codes) == 1 and "" not in codes:
            groups = [*parents, villages[next(iter(codes))]]
        draft = by_part.get(part, {})
        for group in groups:
            group["booths"] += 1
            for field in booth_fields:
                add(group, field, r[field])
            for field in draft_fields:
                add(group, field, draft.get(field, ""))
    if by_part.keys() - seen:
        raise ValueError(f"Unrecognised roll part in AC {ac}")
    reason, = rows("final_roll_deletions_by_code")
    for group in parents:
        group["seats"] += 1
        for field in reason_fields:
            add(group, field, reason[field])

out = {"state": state, "districts": districts, "seats": seats}
(local / "heatmaps.json").write_text(json.dumps(out, separators=(",", ":")))
(local / "village-heatmaps.json").write_text(json.dumps(villages, separators=(",", ":")))
