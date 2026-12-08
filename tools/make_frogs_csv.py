"""Trim species-library/frogs/data/checklist.csv into docs/data/frogs.csv (about 420 species).
Adds derived numeric columns so the tank has things to map: languages, genusSize, familySize, nameLength.
Run: py -3.14 tools/make_frogs_csv.py <path to checklist.csv>"""
import csv, random, sys, collections
src = sys.argv[1]
rows = list(csv.DictReader(open(src, encoding="utf-8")))
fam = collections.Counter(r["family"] for r in rows)
gen = collections.Counter(r["genus"] for r in rows)
rng = random.Random(7)
top = [f for f, _ in fam.most_common(8)]
pool = [r for r in rows if r["family"] != "Unknown" and (r["en"] or r["iucnStatus"])]
pick = []
for f in top:  # 40 per big family keeps every school visible
    c = [r for r in pool if r["family"] == f]
    pick += rng.sample(c, min(40, len(c)))
rest = [r for r in pool if r["family"] not in top]
pick += rng.sample(rest, 100)
# make sure the famously well-named frogs are in the tank
for r in pool:
    if int(r["nameLanguages"]) >= 40 and r not in pick:
        pick.append(r)
rng.shuffle(pick)
with open("docs/data/frogs.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(["species", "commonName", "family", "genus", "iucnStatus", "languages", "genusSize", "familySize", "nameLength", "gbifKey", "wikidata"])
    for r in pick:
        w.writerow([r["scientificName"], r["en"], r["family"], r["genus"], r["iucnStatus"] or "unknown", r["nameLanguages"], gen[r["genus"]], fam[r["family"]], len(r["scientificName"]), r["gbif"], r["wikidata"]])
print(len(pick), "rows")
