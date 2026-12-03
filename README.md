# haiti-map

A free vector map of Haiti (and the Dominican Republic) that any web, desktop or mobile app can use: **no API key, no billing account, and it works offline.**

It packages OpenStreetMap data as ready-to-use [MapLibre](https://maplibre.org/) tiles, a style with French labels, the label fonts, and a local place-search index. Local developers get a real alternative to Google Maps.

> **Status:** early (0.1.0, not yet published to npm). **Live demo: https://volcygithub.github.io/haiti-map/** — the same address hosts the map files for free, so apps need no setup. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Use it

```powershell
npm install haiti-map maplibre-gl
```

```js
import "maplibre-gl/dist/maplibre-gl.css";
import { createHaitiMap } from "haiti-map";

const haiti = createHaitiMap("map", { lang: "ht" }); // "fr" (default), "ht" or "en"

const [place] = await haiti.search("okap"); // offline, ignores accents; "18.54, -72.33" works too
haiti.showPlace(place);                     // fly there and mark it
haiti.setLanguage("fr");
haiti.map;                                  // the MapLibre map, for everything else
```

The map files load from the free public copy on GitHub Pages. To host your own copy (more traffic, or fully offline), pass `baseUrl`; see [docs/HOSTING.md](docs/HOSTING.md). Any other option (`center`, `zoom`, `hash`, `maxBounds`, ...) goes straight to MapLibre. The package is about 14 kB; it holds the code and the style, not the map data.

| Export | What |
|---|---|
| `createHaitiMap(container, { lang, baseUrl?, ...mapOptions })` | Map with `search`, `showPlace`, `clearPlace`, `setLanguage`, `loadSearch`, `remove`, `map`. |
| `createStyle({ lang, baseUrl? })` | Just the MapLibre style, for your own map setup. Call `registerPmtilesProtocol()` first. |
| `createSearch({ baseUrl? })` | Search without a map: works in Node, workers and servers (`haiti-map/search`). |
| `searchIndex`, `prepareIndex`, `parseCoordinates`, `foldText` | The search building blocks. |
| `HAITI_BOUNDS`, `LANGUAGES`, `labelExpression(lang)`, `setMapLanguage(map, lang)` | Helpers. |

TypeScript types are included (`src/index.d.ts`).

## What's here

| Path | Contents |
|---|---|
| `scripts/mbtiles-to-pmtiles.mjs` | Converts the tiles into one `haiti.pmtiles` file that any static host can serve. |
| `scripts/build-map-style.mjs` | Builds a MapLibre `style.json` from the tiles. |
| `scripts/build-place-index.mjs` | Builds `search.sqlite`, an offline place/road name index that ignores accents. |
| `scripts/build-search-json.mjs` | Exports that index as `search.json` so a browser can search with no backend. |
| `scripts/verify-map.mjs`, `scripts/verify-pmtiles.mjs` | Check the style is valid, and that every PMTiles tile matches the original. |
| `scripts/serve.mjs` | Small local server with the range requests PMTiles needs. |
| `src/` | The npm package: `createHaitiMap`, style, offline search, types. |
| `test/` | Unit tests (`npm test`). |
| `demo/` | Demo page built on the package: map, offline search, coordinate search, language switch. |
| `tools/planetiler/` | The converter profile that turns an OSM extract into tiles, and the pinned Planetiler version. |
| `assets/glyphs/` | Label fonts (Noto Sans), served next to the tiles. |
| `data/` | *(not in git)* `haiti.mbtiles` tiles, the source OSM extract and Natural Earth land. |
| `schemas/` | Field formats for data you collect later: addresses and roads. |
| `docs/` | Use cases, roadmap, and [architecture](docs/ARCHITECTURE.md) (how routing and address search will plug in). |

## Quick start (local)

Requires Node 22.5 or later.

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npm run verify
```

```powershell
npm test
```

```powershell
npm start
```

Then open http://localhost:8080/demo/. Everything loads from this machine; no internet is needed.

`npm run build` writes to `dist/`:

| File | Size | What |
|---|---|---|
| `haiti.pmtiles` | ~74 MB | All map tiles, zoom 0–14. The browser only downloads the parts on screen. |
| `style.json` | 11 KB | MapLibre style. |
| `glyphs/` | ~0.5 MB | Label fonts. |
| `search.json` | 7.4 MB (1.7 MB gzipped) | 109,000 place, road and point-of-interest names. |
| `search.sqlite` | 19 MB | Same index for servers and desktop apps (SQLite full-text search). |

## Hosting

Copy `dist/` to any static host that supports HTTP range requests (GitHub Pages, Cloudflare R2, S3, Netlify, nginx). Build the style for that address:

```powershell
node scripts/build-map-style.mjs data/haiti.mbtiles dist/style.json --base=https://example.org/haiti-map --pmtiles=haiti.pmtiles
```

Then pass that address as `baseUrl` to `createHaitiMap`. The style inside the package is generated from the same tiles (`npm run build:template`), so rebuild and publish a new package version when the tile schema changes.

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
