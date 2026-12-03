# Roadmap

1. ✅ **PMTiles.** Convert `haiti.mbtiles` to a single `haiti.pmtiles` file so it can be hosted on any static host (GitHub Pages, Cloudflare R2, S3) with no tile server.
2. ✅ **npm package.** `createHaitiMap(container, { baseUrl, lang })`, plus `createStyle` and `createSearch` on their own. Not yet published to npm.
3. ✅ **Search in the browser.** `search.json` (1.7 MB gzipped), searched in the page. Next: split it by area or use SQLite-WASM so phones download less.
4. ✅ **Languages.** `fr`, `ht` (Kreyòl, from OSM `name:ht`) and `en`, switchable at runtime in the demo. Missing Kreyòl names fall back to French; add them in OSM.
5. **Boundaries.** Departments, arrondissements and communes as an optional layer.
6. ✅ **Demo page.** One HTML page showing the map, search and language switch.
7. ✅ **Public hosting** (GitHub Pages, default `baseUrl`). Still to do: **publish to npm**. Host `dist/` (PMTiles, glyphs, search.json) somewhere free and public, use it as the default `baseUrl`, and publish the package to npm. Also offer the files as a downloadable offline bundle.
8. **Automatic rebuilds.** A monthly GitHub Action that downloads a fresh OSM extract and publishes new tiles.
9. **Light theme.** The current style is dark; add a light one for public-facing apps.

## Later: needs fresh field data

See [ARCHITECTURE.md](ARCHITECTURE.md) for how these plug in.

10. **Street-address search.** Import surveyed addresses (`schemas/address.schema.json`) into the existing search index as `kind = "address"`.
11. **Turn-by-turn routing.** Build a routing graph from the OSM extract plus surveyed roads (`schemas/road.schema.json`) with `car`, `moto` and `foot` profiles.
