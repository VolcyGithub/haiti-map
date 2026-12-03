# haiti-map

A free vector map of Haiti that any web, desktop or mobile app can use: **no API key, no billing account, and it works offline.**

OpenStreetMap data packaged for [MapLibre](https://maplibre.org/), with light, dark and gray themes you can recolor, departments / arrondissements / communes you can fill, click and highlight, your own data as points, clusters, heatmaps, ranges or colored communes, labels in French, Kreyòl or English, and offline place search. Local developers get a real alternative to Google Maps.

> **Status:** early (0.1.1, [on npm](https://www.npmjs.com/package/haiti-map)). **Live demo: https://volcygithub.github.io/haiti-map/** · **Documentation & API, with screenshots and runnable examples — in French (https://volcygithub.github.io/haiti-map/docs/), Kreyòl (…/docs/ht/) and English (…/docs/en/)** — the same address hosts the map files for free, so apps need no setup. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Use it

```powershell
npm install maplibre-gl haiti-map
```

```js
import "maplibre-gl/dist/maplibre-gl.css";
import { createHaitiMap } from "haiti-map";

const haiti = createHaitiMap("map"); // that's all: light theme, French labels
```

You get **only the map**. The search box, buttons and panels in the demo are not added to your page unless you ask (`searchControl: true`, below). The same goes for legends: one appears only when you color by data.

### Themes and your own colors

```js
createHaitiMap("map", { theme: "dark" });   // "light" (default) | "dark" | "gray"

// Match your app's palette: override any color token, or a whole group at once.
createHaitiMap("map", {
  theme: "light",
  colors: { water: "#1d3557", land: "#f1faee", roads: "#e63946", labels: "#1d3557" },
});

haiti.setTheme("gray");                      // switch live; your own layers stay
haiti.setColors({ accent: "#ff6600" });
```

`gray` is a quiet, nearly colorless map for apps that draw their own data on top. Shorthands: `roads`, `labels`, `boundaries`, `pois`, `landcover`. All tokens: `THEMES.light` (water, land, wood, park, building, roadMotorway … roadMinor, boundaryDepartment, label, areaFill, highlight, accent, poiHealth, poiEducation, …).

### Choose what is shown

```js
createHaitiMap("map", { show: "minimal" });      // "full" (default) | "minimal" | "boundaries"

createHaitiMap("map", {
  show: {
    preset: "minimal",                // start from a preset, then adjust
    roads: true,
    buildings: "3d",                  // true / "2d", "3d" or false
    pois: ["health", "education"],    // or true / false
    boundaries: ["department", "commune"], // lines: country, department, arrondissement, commune, section
    areas: ["commune"],               // named areas: department, arrondissement, commune
  },
});

haiti.setShow({ preset: "boundaries", areas: ["department", "commune"] });
```

| Option | Values |
|---|---|
| `landcover`, `water`, `roads`, `roadLabels`, `places`, `areaLabels` | `true` / `false` |
| `buildings` | `true` or `"2d"`, `"3d"`, `false` |
| `pois` | `true`, `false`, or categories: `health`, `education`, `food`, `shop`, `transport`, `worship`, `government`, `money`, `leisure`, `tourism`, `other` |
| `boundaries` | Lines from the map tiles. `country`, `department` (all zooms); `arrondissement`, `commune` (zoom 10+); `section` (zoom 12+) |
| `areas` | Named areas: `department` (10), `arrondissement` (42), `commune` (140). Filled, labelled, clickable. Loaded only when used (175 KB). |

### Departments, arrondissements and communes

```js
const haiti = createHaitiMap("map", { show: { preset: "boundaries", areas: ["department", "commune"] } });

await haiti.highlightArea("commune", "Jacmel");          // outline it and zoom to it
const communes = await haiti.getAreas("commune");          // [{ id, name, arrondissement, department, bounds }]
const area = await haiti.getArea("department", "grand anse"); // accents and case ignored

haiti.onAreaClick((area) => console.log(area.name, area.department));

// Fill areas with your own colors, e.g. from your data:
await haiti.setAreaColors("commune", { "Jacmel": "#c0392b", "Delmas": "#2980b9", "commune:hinche": "#27ae60" });
haiti.clearAreaColors();
```

Each area has a stable `id` like `commune:cap-haitien`, its `name` with accents (Cap-Haïtien, Jérémie, Anse-à-Veau), and for communes its `arrondissement` and `department`. The layer ids are `area-fill-<level>`, `area-line-<level>`, `area-label-<level>` if you want to style them further with MapLibre.

### Put your data on the map

Give `addData` what you have; it finds the coordinates and draws it.

```js
// Rows straight from your API: lat/lon fields are found (lat, latitude, lng, location: {lat, lng}, "18.5, -72.3", …)
await haiti.addData("clinics", "https://api.example.org/clinics", { as: "clusters", popup: true });

// A function or Promise works too; with refresh it is called again every 30 s (paused while the tab is hidden)
await haiti.addData("trucks", () => fetch("/api/trucks").then((r) => r.json()), { refresh: 30, label: "plate" });

// CSV (commas or semicolons, decimal commas), GPX tracks, KML from Google Earth, GeoJSON: text, file contents or URL
await haiti.addData("route", gpxText, { color: "#2563eb", width: 4, fit: true });

// Real distances: a 5 km circle around each point (or a radius per row: { radius: "range_m" })
await haiti.addData("coverage", clinics, { as: "range", radius: 5000 });

// Density of thousands of points
await haiti.addData("schools", schools, { as: "heatmap", weight: "students" });

// Color by a field: numbers get a color scale, text gets distinct colors; a legend is added
await haiti.addData("sites", sites, { colorBy: "status", sizeBy: "beds", popup: (row) => `<b>${escapeHtml(row.name)}</b>` });
```

| `as` | For |
|---|---|
| `"auto"` (default) | Points, lines or areas from the geometry; clusters above 2,000 points. |
| `"points"` | Dots: `color`, `colorBy`, `size`, `sizeBy`, `label`. |
| `"clusters"` | Many points grouped with counts; click a group to zoom in. |
| `"heatmap"` | Density; turns into points from zoom 13. `weight`, `colors`. |
| `"range"` | A circle of `radius` meters (real distance on the ground) around each point. |
| `"lines"`, `"areas"` | Routes, tracks, zones (GeoJSON, GPX, KML). |

Data sets follow the theme (`setTheme` recolors them), sit under the place names, and stay when you change `show`. You get back a handle: `count`, `skipped` (rows without coordinates), `swapped` (lat/lon given the wrong way round, fixed), `bounds`, `rows`, `update(newData?)`, `remove()`. Also `haiti.updateData(id, data?)`, `haiti.removeData(id)`, and:

```js
haiti.onDataClick("clinics", (row) => openDetails(row.id)); // your original row, nested fields included
```

Wrapped API answers like `{ data: [...] }` or `{ results: [...] }` are unwrapped; otherwise say where the list is: `{ path: "data.items" }`. Coordinates under other names: `{ lat: "y_coord", lon: "x_coord" }`. Headers or credentials for a URL: `{ fetchOptions: { headers } }`. Popups made with `popup: true` escape the data; with your own function, escape it yourself (`escapeHtml` is exported).

### Color communes by your data

```js
// Rows with a commune name and a number: added up per commune, colored on a scale, with a legend
const result = await haiti.colorAreasBy("commune", "https://api.example.org/cases.csv");
// { matched: 131, unknown: ["Jacmel-Nord"], key: "commune", value: "cases", breaks: [...], colors: [...] }
// Town and village names count in their commune: "Fond des Blancs" -> Aquin, "Montrouis" -> Arcahaie
// (result.places). A name shared by villages in several communes is not guessed: result.ambiguous.

await haiti.colorAreasBy("department", { "Ouest": 120, "Nord": 45, "Sud": 30 }, { colors: "blue", legend: { title: "Cases" } });

// One row per event? Without a number field, rows are counted per area.
await haiti.colorAreasBy("commune", visits, { key: "commune" });

haiti.onAreaClick((area) => console.log(area.name, area.value));
haiti.clearAreaColors();
```

Names are matched without accents or case, and "Commune de …" prefixes are ignored. Options: `key`, `value`, `aggregate` (`sum`, `count`, `mean`, `min`, `max`, `first`), `classes`, `method` (`quantile`, `equal`), `colors` (`orange`, `red`, `blue`, `green`, `purple`, or your own list), `legend`.

Which commune is a point in? `await haiti.getAreaAt("commune", lon, lat)` gives the area (with its arrondissement and department) or `null`.

The data helpers also work without a map, in Node or a worker: `loadData`, `loadRows`, `parseCsv`, `parseGpx`, `parseKml`, `circlePolygon`, `distance`, `pointInGeometry`, `classify`.

### Search

```js
const [place] = await haiti.search("okap");  // offline, ignores accents, other spellings; "18.54, -72.33" works too
haiti.showPlace(place);                      // fly there and mark it

// Or a ready-made search box (off by default), restyled with CSS variables (--hm-bg, --hm-accent, …):
createHaitiMap("map", { searchControl: true });
haiti.addSearchControl({ position: "top-right", placeholder: "Find a clinic", onSelect: (p) => {} });
```

### Labels

```js
createHaitiMap("map", { lang: "ht" });       // "fr" (default), "ht" (Kreyòl), "en"
haiti.setLanguage("en");
```

Names missing in a language fall back to French, then the local name. Add Kreyòl names in OpenStreetMap (`name:ht`) and they appear after the next rebuild.

### Everything else

`haiti.map` is the MapLibre map: add your own layers, markers, popups, events. Any other option (`center`, `zoom`, `hash`, `maxBounds`, …) goes straight to MapLibre. The map files load from the free public copy; to host your own (more traffic, or fully offline), pass `baseUrl` — see [docs/HOSTING.md](docs/HOSTING.md).

| Export | What |
|---|---|
| `createHaitiMap(container, options)` | The map, with everything above. |
| `createStyle({ theme, colors, show, lang, baseUrl })` | Just the MapLibre style, for your own setup. Call `registerPmtilesProtocol()` first. |
| `createSearch({ baseUrl })` | Search without a map: Node, workers, servers (`haiti-map/search`). |
| `SearchControl`, `LegendControl` | The search box and legend as MapLibre controls. |
| `loadData`, `loadRows`, `toFeatureCollection`, `parseCsv`, `parseGpx`, `parseKml` | Read data from anything into GeoJSON or rows; no map needed. |
| `circlePolygon`, `distance`, `featureBounds`, `pointInGeometry`, `classify`, `colorScale`, `escapeHtml` | Geometry, color and safety helpers. |
| `THEMES`, `SHOW_PRESETS`, `POI_CATEGORIES`, `AREA_LEVELS`, `BOUNDARY_LEVELS`, `HAITI_BOUNDS`, `DISPLAY_TYPES`, `SCALES`, `CATEGORY_COLORS` | Constants. |
| `resolveColors`, `resolveShow`, `createLayers`, `applyStyleOptions`, `labelExpression`, `searchIndex`, `parseCoordinates`, `foldText` | Building blocks. |

TypeScript types are included (`src/index.d.ts`). Ready-made styles for apps not using the package: `https://volcygithub.github.io/haiti-map/style.json` (also `style-dark.json`, `style-gray.json`).

## What's here

| Path | Contents |
|---|---|
| `src/` | The npm package: map, style builder and themes, areas, your data (`data.js` loading, `data-layers.js` drawing), search, search box, types. |
| `scripts/mbtiles-to-pmtiles.mjs` | Converts the tiles into one `haiti.pmtiles` file that any static host can serve. |
| `scripts/build-place-index.mjs`, `scripts/build-search-json.mjs` | Offline place index (`search.sqlite`) and its browser version (`search.json`). |
| `scripts/build-areas.mjs` | Named departments, arrondissements and communes (`areas.json`) with clean names, parents and label points. |
| `scripts/build-map-style.mjs` | Ready-made `style.json` files, from the package's own style builder. |
| `scripts/build-site.mjs`, `scripts/deploy-pages.mjs` | Static site for hosting, and publishing it to GitHub Pages. |
| `scripts/verify-map.mjs`, `scripts/verify-pmtiles.mjs` | Check the style is valid, and that every PMTiles tile matches the original. |
| `scripts/serve.mjs` | Small local server with the range requests PMTiles needs. |
| `test/` | Unit tests (`npm test`). |
| `demo/` | Demo page built on the package. |
| `docs/web/` | Documentation website: one page per language (`index.html` French, `ht/` Kreyòl, `en/` English; code comments translated from `code-i18n.json`), runnable examples, their screenshots and example data (real OSM places). |
| `scripts/build-docs.mjs`, `scripts/capture-docs.mjs`, `scripts/build-docs-data.mjs` | Build the docs into the site; retake the screenshots (`npm run docs:screenshots`, needs Chrome or Edge and `npm start`); rebuild the example data. |
| `tools/planetiler/` | The converter profile that turns an OSM extract into tiles, and the pinned Planetiler version. |
| `assets/glyphs/` | Label fonts (Noto Sans), served next to the tiles. |
| `data/` | *(not in git)* `haiti.mbtiles`, the source OSM extract, Natural Earth land, `boundaries/` from geoBoundaries. |
| `schemas/` | Field formats for data you collect later: addresses and roads. |
| `docs/` | Use cases, roadmap, hosting, and [architecture](docs/ARCHITECTURE.md) (how routing and address search will plug in). |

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
| `glyphs/` | ~0.5 MB | Label fonts. |
| `search.json` | 7.4 MB (1.7 MB gzipped) | 109,000 place, road and point-of-interest names. |
| `search.sqlite` | 19 MB | Same index for servers and desktop apps (SQLite full-text search). |
| `areas.json` | 680 KB (175 KB gzipped) | 10 departments, 42 arrondissements, 140 communes. |
| `style.json` | ~30 KB | Ready-made light style for `http://localhost:8080/dist`. |

## Rebuilding the data

**Tiles**, from a new OSM extract:

1. Download a fresh Haiti / Hispaniola `.osm.pbf` (for example from [Geofabrik](https://download.geofabrik.de/central-america/haiti-and-domrep.html)) into `data/source/`.
2. Download the Planetiler jar listed in `tools/planetiler/release.json` and check its SHA-256.
3. Run the profile with Java 21+:

```powershell
java -cp tools/planetiler/planetiler.jar tools/planetiler/HaitiBasemap.java --osm_path=data/source/haiti-and-domrep-261109.osm.pbf --output=data/haiti.mbtiles --force
```

**Areas**: the geoBoundaries API (`https://www.geoboundaries.org/api/current/gbOpen/HTI/ADM1/`, `ADM2/`, `ADM3/`) gives each level's `simplifiedGeometryGeoJSON` link. Save them as `data/boundaries/HTI-ADM1.geojson`, `HTI-ADM2.geojson`, `HTI-ADM3.geojson`.

Then `npm run build`, `npm run verify` and `npm test`.

## What it does not include

- Turn-by-turn routing or street-address search yet (OSM address coverage in Haiti is thin). The project is set up to add both once fresh data is collected; see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Satellite imagery or terrain elevation.
- Excel files and shapefiles for `addData`: save them as CSV or GeoJSON first (QGIS, Excel "Save as CSV", mapshaper.org).
- Live updates: the map is as current as the last rebuild.
- Coastlines are simplified (Natural Earth 1:10m), and the area outlines come from other sources than the map tiles, so lines can differ slightly at the coast and between levels. The communes are FEWS NET's 2018 set (140); later changes to commune boundaries are not in it.

## Licenses

Code: MIT ([LICENSE](LICENSE)). Map data and fonts keep their own licenses, and the map shows the required attribution automatically. Don't hide it. See [DATA-LICENSES.md](DATA-LICENSES.md).

Improve the map itself by editing [OpenStreetMap](https://www.openstreetmap.org/); the next rebuild picks it up.
