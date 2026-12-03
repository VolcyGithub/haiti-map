# haiti-map

A free vector map of Haiti (and the Dominican Republic) that any web, desktop or mobile app can use: **no API key, no billing account, and it works offline.**

It packages OpenStreetMap data as ready-to-use [MapLibre](https://maplibre.org/) tiles, a style with French labels, the label fonts, and a local place-search index. Local developers get a real alternative to Google Maps.

> **Status:** early. The data and build tools work; the browser package and hosted tiles are not built yet. See [docs/ROADMAP.md](docs/ROADMAP.md).

## What's here

| Path | Contents |
|---|---|
| `scripts/build-map-style.mjs` | Builds a MapLibre `style.json` from the tiles. |
| `scripts/build-place-index.mjs` | Builds `search.sqlite`, an offline place/road name index that ignores accents. |
| `scripts/verify-map.mjs` | Checks the style is valid and the tiles decode. |
| `tools/planetiler/` | The converter profile that turns an OSM extract into tiles, and the pinned Planetiler version. |
| `assets/glyphs/` | Label fonts (Noto Sans), served next to the tiles. |
| `data/` | *(not in git)* `haiti.mbtiles` tiles, the source OSM extract and Natural Earth land. |
| `schemas/` | Field formats for data you collect later: addresses and roads. |
| `docs/` | Use cases, roadmap, and [architecture](docs/ARCHITECTURE.md) (how routing and address search will plug in). |

## Quick start (local)

Requires Node 22.5 or later.

```powershell
npm install
npm run build:style
npm run build:search
npm run verify
```

`build:style` writes `dist/style.json` pointing at `http://localhost:8080`. Pass another base URL to point at where you host the tiles:

```powershell
node scripts/build-map-style.mjs data/haiti.mbtiles dist/style.json https://example.org/haiti-map
```

The style expects `{base}/tiles/{z}/{x}/{y}.pbf` and `{base}/glyphs/{fontstack}/{range}.pbf`.

## Rebuilding the tiles from a new OSM extract

1. Download a fresh Haiti / Hispaniola `.osm.pbf` (for example from [Geofabrik](https://download.geofabrik.de/central-america/haiti-and-domrep.html)) into `data/source/`.
2. Download the Planetiler jar listed in `tools/planetiler/release.json` and check its SHA-256.
3. Run the profile with Java 21+:

```powershell
java -cp tools/planetiler/planetiler.jar tools/planetiler/HaitiBasemap.java --osm_path=data/source/haiti-and-domrep-261109.osm.pbf --output=data/haiti.mbtiles --force
```

4. Rebuild the style and search index, then run `npm run verify`.

## What it does not include

- Turn-by-turn routing or street-address search yet (OSM address coverage in Haiti is thin). The project is set up to add both once fresh data is collected; see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Satellite imagery or terrain elevation.
- Live updates: the map is as current as the last rebuild.
- Coastlines are simplified (Natural Earth 1:10m), so they may not line up exactly with detailed shoreline features.

## Licenses

Code: MIT ([LICENSE](LICENSE)). Map data and fonts keep their own licenses. You must show "© OpenStreetMap contributors" on any map. See [DATA-LICENSES.md](DATA-LICENSES.md).

Improve the map itself by editing [OpenStreetMap](https://www.openstreetmap.org/); the next rebuild picks it up.
