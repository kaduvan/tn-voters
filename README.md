# Tamil Nadu electoral roll atlas

**[Open the full-page electoral atlas](https://kaduvan.github.io/tn-voters/)**. Choose **Final voters** or **Deleted voters**. Click a district, open a constituency and select a numbered booth tile. Each tile represents one roll part. The booth grid is arranged by number because the supplied files contain no booth boundaries or station coordinates. Search and **Browse places** also lead to villages, panchayats and printed localities.

**Final voters** starts with the 75,032 unique constituency/part records in `electors_by_booth.csv`. The 75,022 published elector counts sum to 56,704,998. District, constituency and statewide figures sum those booth records. Each subtotal reports its coverage. Grey means no published value and zero has its own colour. Heatmap bins use quartiles of positive subtotals at each geographic level. Booth tiles use quartiles within the selected constituency.

**Deleted voters** has one measure selector with three source groups.

- **Final roll, booth records.** The deletion column has 22,483 published counts totalling 225,783. The separate published constituency total is 423,136. The booth view retains the available subtotal and its reporting denominator.
- **Final roll, constituency codes.** The archive’s `final_roll_deletions_by_code.csv` supplies the published total and counts for expired, shifted, repeated, missing, disqualified and unread codes. The map colours constituencies or aggregates them by district. Reasons remain at constituency level when exploring villages and booths.
- **Left off the draft roll.** `left_off_by_booth.csv` lists absent, shifted, dead and duplicate entries in an earlier revision stage. Of 75,026 list parts, 74,659 join to the base on constituency and `roll_part`. The other 367 remain separately accessible. Draft heatmaps sum matched rows only. The 13,067 rows in `left_off_by_age_sex_reason.csv` break down draft omissions by age band and sex at constituency level. Select a constituency and a draft reason to inspect its breakdown.

The uploaded `constituency_boundaries.geojson` contains 234 assembly polygons or multipolygons joined by constituency number. All four uploaded files match their namesakes in the supplied Tamil Nadu archive byte for byte. The map builds from the indexed copies of these source rows.

Village-level roll subtotals use only booths where every supplied locality row carries one and the same village code. This yields 7,059 booths across 4,482 villages. Elector counts are published for 7,054 of those booths, totalling 4,901,689. The popup shows the number of booths reporting each figure. Village colours show the reported subtotal from qualifying booths. The village record lists its reporting denominator.

All 162,287 roll locality records with a village code join to a current LGD village ID. Of the 75,032 roll booths, 33,656 link to one village, 7,633 link to several and 33,743 have no village ID in their sections. In Karur, 113 of 204 current villages have a direct roll link. Those villages lead to 515 distinct booths. The district's constituency roll also contains 596 booths without a village code, available from the LGD village explorer’s district popup.

Solid brown lines trace districts, dashed blue lines trace assembly constituencies and thin lines trace mapped villages. A village appears in the constituency explorer if its polygon overlaps the assembly polygon, its survey point falls inside or on the boundary, or its LGD ID appears in that constituency’s roll. The picker distinguishes roll links from geographic overlaps. Outlines from different sources can cross, and a village can appear in more than one constituency. The source supplies no booth catchment polygons or polling-station coordinates. A copper outline marks each linked village when a booth is selected. Shading follows the active measure.

- **Booth:** read the published locality entries first, including entries without a village ID. Each row keeps its section number, printed wording and voter count when supplied. A repeated section number can carry different localities and overlapping counts. The booth's final electorate comes from the booth roll. Expand the full records for LGD fields, notices or draft omissions.
- **Village:** choose **Explore villages** in a district or search by village name or LGD code. Select a village for its linked booths, locality sections and voters in those sections. The active voter measure colours qualifying single-village booths. Constituency-only reason maps show the constituency polygons behind the village outlines.
- **Panchayat:** the supplied panchayat totals and per-1,000 rates. Select a linked village for its sections and booths.
- **Constituency and district:** open the constituency from the booth finder for roll totals, age/sex/reason tables, deletion codes, last election results, flagged booths and numbering checks.

All 581,834 rows from the 11 supplied CSV tables are indexed in the atlas. Of the 75,032 roll booths, 71,884 have a printed locality and 41,289 have a section carrying a village LGD ID. Draft omission counts join to roll booths only on the supplied roll-part crosswalk within a constituency. The 367 ASDD list parts without a roll link remain available as separate entries in the booth finder. Blanks remain unpublished or missing; zero is displayed as zero. Search covers the full LGD directory, all village IDs in the roll lookup, and additional IDs present in the boundary sources.

### Find a booth and its villages

The village popup ranks booths by the number of locality records linked to that village. Raw section voter counts remain available in the locality records. Repeated section numbers can count the same people more than once. Select a bar to open the booth’s locality records for the village. Open the whole booth for its remaining sections and final-roll changes. For numbered coverage markers, enable **Browse places → Show booth coverage markers** in a district, then tap a marker to choose among its linked booths. Numbers count distinct constituency/part pairs across the grouped villages. Markers are placed at representative village locations. To go directly to a known booth, choose **Find a booth**, select the assembly constituency, then select its roll booth number. Opening a booth automatically highlights its linked villages wherever a mapped location exists. The village picker in the booth record also includes linked LGD codes with no mapped location. The record also lists the linked LGD IDs and the number of source rows. Gummidipoondi (AC 1), Booth 22 links to Egumadurai, Sanaputhur and Annappa Naickankuppam. The coverage overlay represents village locations. The supplied tables contain no polling-station coordinates.

### Village locations

The 5 December 2026 LGD directory lists **18,681** Tamil Nadu village IDs. The map locates **16,393**: 15,745 have primary LGD/BharatMaps boundaries, 463 have supplementary Survey of India boundaries and 185 have survey points. For the **2,288** without a supported location, selecting a search result opens the record on its district map. These records have no village marker.

Supplementary polygons carry an exact village LGD ID. For current directory villages the build also checks the village name and checks that a representative point falls in the current district. Copper dots are Survey of India village points. They are linked through a unique normalized village name within the same LGD district and subdistrict, and checked against the district outline. Point matches are inferred; the in-map record identifies the method. Existing electoral metrics remain at their source geography.

Of the 10,540 village IDs in the electoral lookup, **9,909** now have a polygon or point. Together they represent **146,152** of the 408,736 section rows. The constituency coverage layer below retains the primary-boundary measure for comparability.

### Maps on GitHub

| Map | What the colour measures |
| --- | --- |
| [Village match coverage](maps/assembly/coverage.geojson) | Percentage of supplied locality sections whose LGD village code has a boundary. Eight constituencies have no section rows and appear grey. |
| [Electors left off the draft roll](maps/assembly/left_off.geojson) | Source-reported percentage: people on the Absent, Shifted, Dead or Duplicate lists divided by those people plus draft electors. |
| [Final-roll deletions](maps/assembly/deletions.geojson) | Count of deletions in the later final-roll stage. Constituencies differ in electorate size. |
| [Booths linked to villages, by district](maps/) | Distinct assembly constituency and polling-part pairs with at least one section linked to a village. Colours distinguish 1, 2–5 and 6+ booths. Purple shows panchayat-level booth evidence. Grey indicates unknown village coverage. |

### How much of the section lookup maps?

With the primary boundary source alone, of **408,736** section records, **143,035 (35.0%)** matched a polygon by exact LGD village code. **246,449** had no usable code, and **19,252** carried one of **829** codes absent from the Tamil Nadu boundary extract. The matched records cover **9,711 distinct LGD codes** across the dataset. [Full join report](maps/join-report.json)

The source inferred village assignments from roll localities using methods including names, context and fuzzy matching. An exact code join preserves that upstream uncertainty. An urban section may have no village assignment. A polygon shows the area of the linked village, not a polling-station coordinate or booth catchment. A booth can serve several villages. Where multiple polygons share a code they display the same count. Summing polygon counts would double-count booths.

Constituency measures join by assembly constituency number. Draft omissions and final deletions refer to different stages. Blank source measures stay missing. The supplied counts were machine-read from published documents. Check the original list when citing a figure.

### Sources and credit

- Electoral rolls and ASDD lists: **Election Commission of India; compiled by Diagram Chasing**. Supplied Tamil Nadu download, built 5 December 2026. Atlas adaptations include section aggregation and geographic joins. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Assembly boundaries: **DataMeet India**, simplified in the supplied archive. The atlas adds constituency measures and styling. [CC BY 2.5 India](https://creativecommons.org/licenses/by/2.5/in/)
- Village boundaries: **LGD/BharatMaps**, distributed by ramSeraph / Indian Open Maps, with credit to DataMeet. The atlas filters state LGD 33 and simplifies polygons for display with a 0.0002-degree tolerance. [Village boundary release and source terms](https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/villages)

District outlines come from the LGD/BharatMaps district release. The atlas joins the 38 outlines to the supplied district roll summaries, accounting for the names Kancheepuram/Kanchipuram, Viluppuram/Villupuram and Thoothukudi/Tuticorin. [District boundary release](https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/districts)

Village directory: [5 December 2026 LGD extract](https://github.com/ramSeraph/opendata/releases/tag/lgd-latest). Supplementary boundaries and village locations: [Survey of India datasets distributed by Indian Open Maps](https://github.com/ramSeraph/indian_admin_boundaries/releases/tag/villages).

### Rebuild

From the repository root with Python 3, obtain the supplied electoral archive as `tamil-nadu.zip`. Install `pyarrow` and `shapely` in a virtual environment for the boundary extraction.

```sh
curl -fL https://github.com/ramSeraph/indian_admin_boundaries/releases/download/villages/LGD_Villages.parquet -o /tmp/LGD_Villages.parquet
echo 'a63d22fb5de46e9e08b60fa4270072352550b9ca1fe2a63a283ef0f362edcaa4  /tmp/LGD_Villages.parquet' | sha256sum -c -
python3 scripts/boundaries.py /tmp/LGD_Villages.parquet boundaries
unzip -p tamil-nadu.zip tamil-nadu/booth_to_village.csv > /tmp/booth_to_village.csv
python3 scripts/map_booths.py /tmp/booth_to_village.csv --lgd lgd_village_code --booth ac --booth part
python3 scripts/constituencies.py tamil-nadu.zip
python3 scripts/local_data.py tamil-nadu.zip
curl -fL https://github.com/ramSeraph/indian_admin_boundaries/releases/download/districts/LGD_Districts.parquet -o /tmp/LGD_Districts.parquet
echo '3482b2d53e42a62b80fa36b156995ddee8a33e6c73c8c2b2764084234967571a  /tmp/LGD_Districts.parquet' | sha256sum -c -
python3 scripts/district_overview.py /tmp/LGD_Districts.parquet
curl -fL https://github.com/ramSeraph/opendata/releases/download/lgd-latest/villages.05Dec2026.csv.7z -o /tmp/villages.7z
echo 'f04150fbb36bdb654fc6c53dadaeacf00b0e9dd5f0fdfeb952ed02858feda23c  /tmp/villages.7z' | sha256sum -c -
7z x -so /tmp/villages.7z > /tmp/directory.csv
for name in SOI_villages SOI_VILLAGE_POINT; do
  curl -fL "https://github.com/ramSeraph/indian_admin_boundaries/releases/download/villages/$name.parquet" -o "/tmp/$name.parquet"
done
echo '581900545a64f744d6208120e162992a7427071bd54e2b18d7d31c084e095de3  /tmp/SOI_villages.parquet' | sha256sum -c -
echo '7faf2357ed5ec129b2d162ff8797b0dbf4827f16bd583a383cee9cf824def65a  /tmp/SOI_VILLAGE_POINT.parquet' | sha256sum -c -
python3 scripts/village_locations.py /tmp/directory.csv /tmp/SOI_villages.parquet /tmp/SOI_VILLAGE_POINT.parquet
curl -fL https://github.com/ramSeraph/opendata/releases/download/lgd-latest/gp_mapping.05Dec2026.csv.7z -o /tmp/gp_mapping.7z
echo '78e82474de11dd5f244adec688864c3e27dd2e617d176b6bca06a03b6907fb00  /tmp/gp_mapping.7z' | sha256sum -c -
7z x -so /tmp/gp_mapping.7z > /tmp/gp_mapping.csv
python3 scripts/panchayat_booths.py /tmp/gp_mapping.csv tamil-nadu.zip
python3 scripts/booth_markers.py
python3 scripts/constituency_villages.py
python3 scripts/village_rolls.py
python3 scripts/booth_heatmaps.py
python3 scripts/startup_map.py
python3 scripts/offline.py
```

Open `tamil-nadu-atlas.html`, or serve the repository root with `python3 -m http.server` for the smaller, on-demand `index.html` viewer.

### When a village has no direct booth link

The section lookup includes rows for 72,471 of the 75,032 roll booths. At least one section carries a village LGD ID for 41,289 booths; 37,033 booths link to at least one mapped village. The original ZIP contains 20,459 sections with a panchayat code and a blank village ID. The atlas preserves their printed localities and groups their booths at the panchayat level.

In the linked-booths map, purple polygons have booth evidence at panchayat level only. Grey polygons have unknown village coverage. For a village with unknown booth coverage, open its panchayat to inspect the distinct constituency/part pairs carrying that panchayat code. Village-to-panchayat memberships come from the LGD extract dated 5 December 2026 and the memberships recorded on roll sections. Panchayat-level evidence is excluded from village voter charts. From a district or a village with unknown coverage, **Find a booth by printed locality or ward** searches section text in that district’s assembly constituencies, including urban and unmatched rows. A text search result shows the locality as published.

In Karur district, all 1,111 roll booths have a printed locality and 515 have a coded village section. In Karur Assembly Constituency (AC 135), this is 60 of 283. The source classifies 1,040 of the constituency’s 1,714 sections as urban. A village ID can be absent even where a booth and its street or ward are recorded.
