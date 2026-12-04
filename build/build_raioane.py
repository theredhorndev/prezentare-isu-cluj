"""Genereaza ../date-raioane.js (geometria raioanelor de interventie ISU Cluj).

Rulare (din folderul build/; necesita shapely + xlrd, ex. cu uv):
  uv run --no-project --with shapely --with xlrd python build_raioane.py <LAU_RG_01M_2021_4326.geojson> [RAIOANE.xls]
LAU: https://gisco-services.ec.europa.eu/distribution/v2/lau/geojson/LAU_RG_01M_2021_4326.geojson (~120 MB)

Surse:
- XLS-ul ISU (foaia COMUNE): raionul fiecarei comune / al fiecarui sat (coloana RAION/SECTOR).
- Eurostat GISCO LAU 2021 (limitele UAT, LAU_ID = SIRUTA).
- localitati_cj.json (GeoNames, localitatile din CJ) pentru satele din comunele impartite intre doua raioane:
  comuna se imparte in celule Voronoi in jurul satelor.
- Cluj-Napoca: linia de delimitare Cluj-Napoca / Colina (2016), trasata aproximativ dupa strazile
  din documentul de delimitare (Taietura Turcului, Eremia Grigorescu, Pod Napoca, G. Cosbuc,
  Marginasa, Pajistei, Ceahlau, Meteor, cartierul Europa, Fagetului).
"""
import json
import sys
import unicodedata
from pathlib import Path

import xlrd
from shapely.geometry import LineString, MultiPoint, Point, Polygon, mapping, shape
from shapely.ops import unary_union, voronoi_diagram

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "date-raioane.js"

# cod raion din XLS -> cheie subunitate
CODES = {1: "cluj", 2: "turda", 3: "dej", 4: "huedin", 5: "colina", 6: "gilau",
         7: "aghiresu", 8: "baisoara", 9: "mociu", 10: "floresti", 11: "gherla", 12: "jucu"}

# comune din judetele vecine in raion (interventie in urgenta I, situatii enumerate in XLS)
EXTRA = [("Almaşu", "huedin"), ("Fildu de Jos", "huedin"), ("Cuzăplac", "aghiresu"),
         ("Ocoliş", "turda"), ("Poşaga", "turda")]

# comune impartite cu o zona rotunjita in jurul satelor unui raion (nu pe celule Voronoi):
# Iara - Garda Baisoara are satul Iara si satele din jur, Turda banda de sud si estul (harta oficiala)
HULL = {"IARA": ("baisoara", 0.022)}

# sate lipsa din GeoNames: pozitie aproximativa (lon, lat), dupa harta oficiala
MISSING = {"VALEA VADULUI": (23.405, 46.553), "LUNGESTI": (23.575, 46.522)}

# linia Cluj-Napoca (est) / Colina (vest), (lat, lon): din nord-vest pe calea ferata, pe strazile din
# delimitarea 2016 pana in cartierul Europa, apoi spre vest pe la sudul cartierelor (Faget - Sf. Ion
# ramane la Dt. 1, ca pe harta oficiala a zonei de competenta). Poligonul Colina = orasul la vest/sud de linie.
CITY_LINE = [
    (46.800, 23.430), (46.788, 23.520), (46.7833, 23.5590), (46.7775, 23.5612),
    (46.7768, 23.5725), (46.7738, 23.5768), (46.7713, 23.5792), (46.7690, 23.5768),
    (46.7655, 23.5762), (46.7630, 23.5785), (46.7588, 23.5815), (46.7585, 23.5880),
    (46.7560, 23.5915), (46.7530, 23.5935), (46.7480, 23.5945), (46.7420, 23.5960),
    (46.7370, 23.5935), (46.7290, 23.5900), (46.7290, 23.5750), (46.7360, 23.5560),
    (46.7420, 23.5300), (46.7450, 23.4300),
]


def norm(s):
    s = s.upper().replace("Ş", "S").replace("Ţ", "T")
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return s.replace("*", "").strip()


def codes_of(v):
    if isinstance(v, float):
        return [int(v)]
    return [int(x) for x in str(v).replace(" ", "").split(",") if x]


def read_xls(path):
    sh = xlrd.open_workbook(path).sheet_by_name("COMUNE")
    uats, villages = {}, {}
    for r in range(1, sh.nrows):
        row = sh.row_values(r)
        if row[0] != "CLUJ":
            continue
        sup = str(int(float(row[2])))
        sir = row[3]
        if sir in (0, 0.0, "0.0", "0"):
            uats[sup] = {"name": row[4], "codes": codes_of(row[6])}
        else:
            villages.setdefault(sup, []).append((row[5], codes_of(row[6])[0]))
    return uats, villages


def clean(g, min_area=5e-5):
    """Scoate fasiile si golurile minuscule ramase din taieturi (< ~0,4 km2)."""
    polys = [p for p in getattr(g, "geoms", [g]) if p.area >= min_area]
    polys = [Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area >= min_area]) for p in polys]
    return unary_union(polys)


def r4(geom):
    def fix(c):
        if isinstance(c, (list, tuple)) and c and isinstance(c[0], (int, float)):
            return [round(c[0], 4), round(c[1], 4)]
        return [fix(x) for x in c]
    m = mapping(geom)
    return {"type": m["type"], "coordinates": fix(m["coordinates"])}


def main(lau_path, xls_path=HERE / "RAIOANE 27.04.2024.xls"):
    uats, villages = read_xls(xls_path)
    lau = json.load(open(lau_path))
    ro = [f for f in lau["features"] if f["properties"]["CNTR_CODE"] == "RO"]
    by_id = {f["properties"]["LAU_ID"]: f for f in ro}

    places = json.load(open(HERE / "localitati_cj.json"))
    cj_places = {}
    for p in places:
        if p[1] == "CJ":
            cj_places.setdefault(norm(p[0]), []).append(Point(p[3], p[2]))

    parts = {k: [] for k in CODES.values()}
    communes = []
    for sir, u in uats.items():
        f = by_id[sir]
        g = shape(f["geometry"]).buffer(0)
        pop = f["properties"]["POP_2021"]
        name = u["name"].title().replace("Municipiul ", "Mun. ").replace("Oraș ", "Oraș ")
        codes = u["codes"]
        if len(codes) == 1:
            parts[CODES[codes[0]]].append(g)
        elif sir == "54975":  # Cluj-Napoca
            line = [(lon, lat) for lat, lon in CITY_LINE]
            west = Polygon(line + [(23.30, 46.745), (23.30, 46.80)]).buffer(0)
            parts["colina"].append(g.intersection(west))
            parts["cluj"].append(g.difference(west))
        else:
            pts, owners = [], []
            for vname, code in villages[sir]:
                cand = [p for p in cj_places.get(norm(vname), []) if g.buffer(0.01).contains(p)]
                if not cand and norm(vname) in MISSING:
                    cand = [Point(*MISSING[norm(vname)])]
                if cand:
                    pts.append(cand[0])
                    owners.append(CODES[code])
                else:
                    print("  sat fara coordonate:", u["name"], vname, file=sys.stderr)
            if norm(u["name"]) in HULL:
                # ca pe harta oficiala: zona rotunjita in jurul satelor unui raion, restul comunei celuilalt
                inner_key, radius = HULL[norm(u["name"])]
                inner_pts = [p for p, o in zip(pts, owners) if o == inner_key]
                inner = MultiPoint(inner_pts).convex_hull.buffer(radius, quad_segs=24).intersection(g)
                parts[inner_key].append(inner)
                other = next(o for o in owners if o != inner_key)
                parts[other].append(g.difference(inner))
                c = g.representative_point()
                communes.append({"n": name, "r": [CODES[x] for x in codes], "pop": pop,
                                 "c": [round(c.x, 4), round(c.y, 4)]})
                continue
            cells = voronoi_diagram(MultiPoint(pts), envelope=g.buffer(0.2))
            for cell in cells.geoms:
                for p, o in zip(pts, owners):
                    if cell.contains(p):
                        parts[o].append(cell.intersection(g))
        c = g.representative_point()
        communes.append({"n": name, "r": [CODES[x] for x in codes], "pop": pop,
                         "c": [round(c.x, 4), round(c.y, 4)]})

    county = unary_union([shape(by_id[s]["geometry"]).buffer(0) for s in uats])

    extra = []
    for name, key in EXTRA:
        cands = [f for f in ro if norm(f["properties"]["LAU_NAME"]) == norm(name)]
        cands = [f for f in cands if shape(f["geometry"]).distance(county) < 0.01]
        if len(cands) != 1:
            print("  comuna extrajudeteana negasita/ambigua:", name, len(cands), file=sys.stderr)
            continue
        g = shape(cands[0]["geometry"]).buffer(0).difference(county)
        extra.append({"n": cands[0]["properties"]["LAU_NAME"], "r": key,
                      "g": r4(g.simplify(0.002))})

    raioane = {}
    for key, gs in parts.items():
        g = clean(unary_union(gs).buffer(0.0005).buffer(-0.0005))
        raioane[key] = {"g": r4(g.simplify(0.0015)),
                        "area": None,
                        "label": [round(g.representative_point().x, 4),
                                  round(g.representative_point().y, 4)]}

    comm_lines = unary_union([shape(by_id[s]["geometry"]).boundary for s in uats])
    data = {
        "raioane": raioane,
        "extra": extra,
        "county": r4(county.simplify(0.0015)),
        "communeLines": r4(comm_lines.simplify(0.0015)),
        "communes": communes,
        "cityLine": [[lon, lat] for lat, lon in CITY_LINE],
    }
    OUT.write_text("// generat de build/build_raioane.py - nu se editeaza manual\n"
                   "window.RAIOANE = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
                   encoding="utf-8")
    print("scris", OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main(*sys.argv[1:3])
