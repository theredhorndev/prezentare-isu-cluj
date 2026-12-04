# Prezentare ISU Cluj – raioane de intervenție

Pagină statică (fără server, fără internet) pentru prezentarea activității ISU „Avram Iancu” Cluj:
harta județului împărțită pe raioanele de intervenție ale gărzilor și punctelor de lucru, cu statistici
pe subunități, detașamente și tipuri de intervenție (2023–2025).

## Utilizare

Deschide `index.html` în browser (dublu-click). Folderul trebuie copiat întreg.

| Tastă | Acțiune |
|---|---|
| → ↓ PageDown Space | pasul următor (județ → detașament → gărzi / puncte de lucru) |
| ← ↑ PageUp | pasul anterior |
| Home / Esc | tot județul |
| S | detaliile (cardul cu statistici) |
| F | ecran complet |

Pagina are o margine neagră de siguranță de 3% (proiector / monitor care taie marginile);
se modifică din `--safe` în `style.css`.

## Fișiere

| Fișier | Rol |
|---|---|
| `index.html`, `style.css`, `app.js` | pagina (SVG, fără dependințe) |
| `date-statistici.js` | statisticile și culorile subunităților — se editează de mână |
| `date-raioane.js` | geometria raioanelor, generată de `build/build_raioane.py` |
| `build/localitati_cj.json` | coordonatele localităților din CJ (GeoNames, CC-BY) |

## Regenerarea hărții

Necesită fișierul XLS cu raioanele (nu e inclus) și limitele UAT Eurostat GISCO LAU 2021:

```bash
cd build
uv run --no-project --with shapely --with xlrd python build_raioane.py LAU_RG_01M_2021_4326.geojson "RAIOANE 27.04.2024.xls"
```

LAU: https://gisco-services.ec.europa.eu/distribution/v2/lau/geojson/LAU_RG_01M_2021_4326.geojson (~120 MB).

## Surse

Evaluarea activității ISU Cluj 2025; raioanele de intervenție (27.04.2024) și harta zonei de competență ISU Cluj;
limite UAT © EuroGeographics / Eurostat GISCO; localități GeoNames (CC-BY 4.0).
Limita Cluj-Napoca / Colina este orientativă (delimitarea din 2016).
