"""Index booths at the panchayat level using roll sections and the dated LGD crosswalk."""
import argparse
import csv
import io
import json
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("crosswalk", type=Path)
parser.add_argument("electoral_archive", type=Path)
args = parser.parse_args()
village_gps = defaultdict(set)
names = {}
gp_booths = defaultdict(set)
coded_booths = defaultdict(set)
district_seats = defaultdict(dict)
with args.crosswalk.open(encoding="utf-8-sig", newline="") as f:
    for row in csv.DictReader(f):
        gp, village = row["Local Body Code"], row["Village Code"]
        if row["State Code"] == "33" and gp.isdecimal() and int(gp) and village.isdecimal() and int(village):
            village_gps[village].add(gp)
            names[gp] = row["Local Body Name (In English)"]
with ZipFile(args.electoral_archive) as archive:
    with io.TextIOWrapper(archive.open("tamil-nadu/electors_by_constituency.csv"), encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            district_seats[row["district"]][row["ac"]] = int(row["booths"])
    with io.TextIOWrapper(archive.open("tamil-nadu/booth_to_village.csv"), encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            if row["lgd_village_code"]:
                coded_booths[row["ac"]].add(row["part"])
            gp = row["gram_panchayat_code"]
            if gp and row["ac"] and row["part"]:
                names.setdefault(gp, row["gram_panchayat_name"])
                gp_booths[gp].add((row["ac"], row["part"]))

payload = {"seats": district_seats, "codedBooths": {ac: len(parts) for ac, parts in coded_booths.items()},"villageGps": {code: sorted(gps) for code, gps in village_gps.items()},
           "names": names,
           "booths": {gp: sorted(keys, key=lambda key: (int(key[0]), int(key[1]))) for gp, keys in gp_booths.items()}}
Path("maps/local/panchayat-booths.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
