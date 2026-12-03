# Data and font licenses

The MIT license in `LICENSE` covers this project's code only. The map data and fonts keep their own licenses.

| What | Source | License | What you must do |
|---|---|---|---|
| Roads, buildings, places, land use, water | OpenStreetMap, extract `haiti-and-domrep-261109.osm.pbf` (replication time 2026-11-09T21:22:17Z) | [Open Database License (ODbL)](https://www.openstreetmap.org/copyright) | Show "© OpenStreetMap contributors" on every map. If you share a modified copy of the database, share it under ODbL. |
| Tile schema | [OpenMapTiles](https://openmaptiles.org/) 3.16.0, built with [Planetiler](https://github.com/onthegomap/planetiler) 0.10.2 | Schema: CC-BY 4.0 | Show "© OpenMapTiles". |
| Coastlines / land outline | [Natural Earth](https://www.naturalearthdata.com/) 1:10m land | Public domain | Nothing required. See `licenses/NATURAL-EARTH-LICENSE.md`. |
| Departments and arrondissements (`areas.json`) | [geoBoundaries](https://www.geoboundaries.org/) HTI ADM1 / ADM2, from OpenStreetMap (Wambacher), 2017 | ODbL 1.0 | Same as OpenStreetMap above. |
| Communes (`areas.json`) | [geoBoundaries](https://www.geoboundaries.org/) HTI ADM3, from FEWS NET, 2018 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Credit "geoBoundaries / FEWS NET". The map does this when areas are shown. Names were cleaned up (accents, prefixes) and parents added. |
| Label font | Klokantech Noto Sans Regular glyphs from [openmaptiles/fonts](https://github.com/openmaptiles/fonts) | SIL Open Font License 1.1 | Keep `licenses/FONT-LICENSE.txt` with the glyphs. |

The style carries the required attribution in its sources, and MapLibre shows it in the map corner (area credits appear only when areas are shown). Do not hide it.
