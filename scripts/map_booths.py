"""Join booth-to-village assignments to district GeoJSON by village LGD code."""
import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--lgd", required=True, help="CSV column containing one village LGD code")
    parser.add_argument("--booth", action="append", required=True,
                        help="Booth identifier column. Repeat for a composite key, e.g. AC and part.")
    parser.add_argument("--boundaries", type=Path, default=Path("boundaries"))
    parser.add_argument("--output", type=Path, default=Path("maps"))
    args = parser.parse_args()
    files = sorted(args.boundaries.glob("*.geojson"))
    if not files or args.output.resolve() == args.boundaries.resolve():
        parser.error("Provide district GeoJSON inputs and a separate output directory")
    booths = defaultdict(set)
    counts = Counter()
    rows = invalid_lgd = missing_booth = 0
    with args.csv.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if set([args.lgd, *args.booth]).difference(reader.fieldnames or []):
            parser.error("Selected columns missing from CSV header")
        for row in reader:
            rows += 1
            code = (row[args.lgd] or "").strip()
            if not re.fullmatch(r"[1-9][0-9]*", code):
                invalid_lgd += 1
                continue
            key = tuple((row[c] or "").strip() for c in args.booth)
            if not all(key):
                missing_booth += 1
                continue
            booths[code].add(key)
            counts[code] += 1
    args.output.mkdir(exist_ok=True, parents=True)
    matched = set()
    for path in files:
        district = json.loads(path.read_text())
        for feature in district["features"]:
            props = feature["properties"]
            code = props["lgd"]
            count = len(booths[code]) if code in booths else None
            if count:
                matched.add(code)
            props["booth_count"] = count
            props["fill"] = "#d8dadd" if count is None else (
                "#9dd7bd" if count == 1 else "#3c9f83" if count <= 5 else "#00614e")
            props["fill-opacity"] = 0.8
        (args.output / path.name).write_text(json.dumps(district, separators=(",", ":"), ensure_ascii=False))
    unmatched = sorted(booths.keys() - matched)
    report = {"csv_rows": rows, "invalid_or_missing_lgd_rows": invalid_lgd,
              "missing_booth_key_rows_with_valid_lgd": missing_booth,
              "matched_rows": sum(counts[c] for c in matched),
              "unmatched_rows": sum(counts[c] for c in unmatched),
              "matched_lgd_codes": len(matched), "unmatched_lgd_codes": unmatched,
              "matched_distinct_booth_village_pairs": sum(len(booths[c]) for c in matched)}
    (args.output / "join-report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"Matched {len(matched)} village codes from {rows} CSV rows")
    if not matched:
        raise SystemExit("No matches. Check the CSV columns before publishing.")


if __name__ == "__main__":
    main()
