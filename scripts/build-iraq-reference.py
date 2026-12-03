"""Build the DARB geography reference and migration from the pinned Iraq COD archive."""

import hashlib
import json
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE_SHA256 = "1477e728e4bd2dc0afd9bb8fbffaa25847d92a480364bf7022baa7e2adbb02f0"
COD = "https://data.humdata.org/dataset/cod-ab-irq"
GAZETTE = "https://moj.gov.iq/view.9251/"
archive = Path(sys.argv[1])
if hashlib.sha256(archive.read_bytes()).hexdigest() != ARCHIVE_SHA256:
    raise SystemExit("Source archive differs from the reviewed release")

with zipfile.ZipFile(archive) as dataset:
    level1 = json.loads(dataset.read("irq_admin1.geojson"))["features"]
    level2 = json.loads(dataset.read("irq_admin2.geojson"))["features"]

governorates = [
    {"id": row["adm1_pcode"], "name_ar": row["adm1_name1"], "name_en": row["adm1_name"], "source_uri": COD}
    for row in (feature["properties"] for feature in level1)
]
governorates.append({"id": "darb-halabja", "name_ar": "حلبجة", "name_en": "Halabja", "source_uri": GAZETTE})
districts = [
    {"code": row["adm2_pcode"], "governorate_id": row["adm1_pcode"], "name_ar": row["adm2_name1"], "name_en": row["adm2_name"]}
    for row in (feature["properties"] for feature in level2)
]
governorates.sort(key=lambda row: row["id"])
districts.sort(key=lambda row: row["code"])
assert len({row["id"] for row in governorates}) == len(governorates) == 19
assert len({row["code"] for row in districts}) == len(districts) == 101
assert all(row["name_ar"] and row["name_en"] for row in governorates + districts)
assert all(row["governorate_id"] in {item["id"] for item in governorates} for row in districts)

snapshot = {"source": COD, "license": "https://creativecommons.org/licenses/by/3.0/igo/",
            "validOn": "2019-06-03", "coverage": "historical", "districts": districts}
(ROOT / "apps/api/src/iraq-district-reference.json").write_text(
    json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

def literal(value):
    return "'" + value.replace("'", "''") + "'"

values = ",\n".join(
    "  (" + ", ".join(literal(row[column]) for column in ("id", "name_ar", "name_en", "source_uri"))
    + ", '2026-12-02T00:00:00Z')" for row in governorates
)
destination = ROOT / "packages/database/prisma/migrations/202612020004_iraq_reference/migration.sql"
destination.parent.mkdir(parents=True, exist_ok=True)
destination.write_text(
    "-- Iraq Central Statistics Office via UN OCHA HDX. Halabja uses the Iraqi Gazette.\n"
    "-- See docs/government/iraq-geography.md for attribution and temporal coverage.\n"
    "BEGIN;\nINSERT INTO governorates (id, name_ar, name_en, source_uri, verified_at) VALUES\n"
    + values + "\nON CONFLICT (id) DO NOTHING;\nCOMMIT;\n", encoding="utf-8", newline="\n"
)
