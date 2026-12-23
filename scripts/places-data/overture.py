"""Builds public/places-overture.json – Jewish places worldwide from the Overture Maps places theme
(CDLA-Permissive-2.0; sources include Meta and Microsoft), in the same packed format as places-data.json.
Run by .github/workflows/places-data.yml. Prints category statistics first (for checking the taxonomy).
Usage: python scripts/places-data/overture.py [--explore]
"""
import json, re, sys, datetime
import duckdb
from overturemaps.core import get_latest_release  # newest public release id, e.g. "2026-10-21.0"

rel = get_latest_release()
SRC = f"s3://overturemaps-us-west-2/release/{rel}/theme=places/type=place/*"
print("release", rel, flush=True)
con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'; SET s3_access_key_id=''; SET s3_secret_access_key=''; SET threads=8;")
cols = {r[0]: r[1] for r in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{SRC}', hive_partitioning=1) LIMIT 1").fetchall()}
print("columns:", {k: v[:120] for k, v in cols.items()}, flush=True)

# category expression: taxonomy.primary (newer releases) or categories.primary (older)
cat = "taxonomy.primary" if "taxonomy" in cols else "categories.primary"
alt = "list_concat(coalesce(taxonomy.alternates, []), coalesce(taxonomy.hierarchy, []))" if "taxonomy" in cols else "categories.alternate"
basic = "basic_category" if "basic_category" in cols else "NULL"
NAME_RX = r"(?i)(kosher|כשר|synagog|בית ה?כנסת|beit knesset|chabad|habad|lubavitch|חב.?ד|mikv|mikw|מקוו?ה|shul\b|jewish|יהוד)"
CAT_RX = r"(kosher|synagog|jewish|mikv|judai)"

where = f"(regexp_matches(names.primary, '{NAME_RX}') OR regexp_matches(coalesce({cat},''), '{CAT_RX}') OR regexp_matches(array_to_string(coalesce({alt}, []), ','), '{CAT_RX}'))"
q = f"""SELECT id, names.primary AS name, {cat} AS cat, array_to_string(coalesce({alt}, []), ',') AS alt, {basic} AS basic,
  confidence, bbox.xmin AS lon, bbox.ymin AS lat,
  addresses[1].freeform AS street, addresses[1].locality AS city, addresses[1].country AS country,
  phones[1] AS phone, websites[1] AS website
FROM read_parquet('{SRC}', hive_partitioning=1) WHERE {where}{" AND coalesce(operating_status,'open') <> 'permanently_closed'" if "operating_status" in cols else ""}"""
rows = con.execute(q).fetchall()
names = ["id", "name", "cat", "alt", "basic", "confidence", "lon", "lat", "street", "city", "country", "phone", "website"]
rows = [dict(zip(names, r)) for r in rows]
print("candidates", len(rows), flush=True)
from collections import Counter
print("top categories:", Counter(r["cat"] for r in rows).most_common(40), flush=True)
print("alt categories with kosher/synagog/jewish/mikv:", Counter(a for r in rows for a in (r["alt"] or "").split(",") if re.search(CAT_RX, a)).most_common(20), flush=True)
if "--explore" in sys.argv:
    sys.exit(0)

KOSHER = re.compile(r"kosher|כשר", re.I)
NOT_KOSHER = re.compile(r"kosher[- ]style|not kosher|non[- ]kosher|לא כשר", re.I)
SYN = re.compile(r"synagog|בית ה?כנסת|beit knesset|\bshul\b|congregation", re.I)
CHABAD = re.compile(r"\b(chabad|habad|jabad|lubavitch)\b|(^|[^א-ת])חב.?ד($|[^א-ת])", re.I)
NOT_CHABAD_CAT = re.compile(r"bank|atm|financial|real_estate|hotel|hospital|health|insurance|lawyer|legal|auto|car_|dentist|doctor|pharmacy", re.I)
MIKVEH = re.compile(r"mikv|mikw|miqv|מקוו?ה", re.I)
KELIM = re.compile(r"כלים|kelim|keilim|vessel|dishes", re.I)
FOOD = re.compile(r"restaurant|cafe|coffee|bakery|deli|pizza|butcher|grocery|supermarket|food|bistro|grill|burger|sushi|catering|ice_cream|dessert|wine|meat|market|eatery|diner|sandwich|bagel", re.I)
BITS = {"synagogue": 1, "mikveh": 2, "kelim": 4, "chabad": 8, "kosher": 16}

out, kinds_count = [], Counter()
for r in rows:
    if (r["confidence"] or 0) < 0.4 or r["lat"] is None: continue
    n, c, a = r["name"] or "", r["cat"] or "", r["alt"] or ""
    cats = f"{c},{a}"
    mask = 0
    if ("kosher" in cats or KOSHER.search(n)) and not NOT_KOSHER.search(n) and (FOOD.search(cats) or "kosher" in cats): mask |= BITS["kosher"]
    if "synagog" in cats or "jewish_place_of_worship" in c or SYN.search(n): mask |= BITS["synagogue"]
    if CHABAD.search(n) and not NOT_CHABAD_CAT.search(c): mask |= BITS["chabad"]
    if "mikv" in cats or MIKVEH.search(n): mask |= BITS["kelim"] if KELIM.search(n) else BITS["mikveh"]
    if not mask: continue
    for k, b in BITS.items():
        if mask & b: kinds_count[k] += 1
    addr = ", ".join(x for x in [r["street"], r["city"]] if x)
    row = [r["id"], mask, round(r["lat"] * 1e5), round(r["lon"] * 1e5), n, addr, r["phone"] or "", r["website"] or "", "", "", "", "", c]
    while len(row) > 5 and row[-1] == "": row.pop()
    out.append(row)
print("kept", len(out), dict(kinds_count), flush=True)
if kinds_count["synagogue"] < 1000 or kinds_count["kosher"] < 300:
    sys.exit("too few results – taxonomy changed? not writing")
ds = {"v": 2, "generated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "source": f"overture {rel}", "p": out}
s = json.dumps(ds, ensure_ascii=False, separators=(",", ":"))
open("public/places-overture.json", "w").write(s)
open("places-overture-summary.txt", "w").write(f"release {rel}\nkept {len(out)} {dict(kinds_count)}\nsize {len(s.encode())}\n")
