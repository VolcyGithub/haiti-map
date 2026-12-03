# Roadmap

1. **PMTiles.** Convert `haiti.mbtiles` to a single `haiti.pmtiles` file so it can be hosted on any static host (GitHub Pages, Cloudflare R2, S3) with no tile server.
2. **npm package.** `createHaitiMap(container, { lang })` built on MapLibre, bundling the style and fonts.
3. **Search in the browser.** Ship the place index as compact JSON or SQLite-WASM so apps get search with no backend.
4. **Languages.** `fr`, `ht` (Kreyòl, from OSM `name:ht`) and `en` label options.
5. **Boundaries.** Departments, arrondissements and communes as an optional layer.
6. **Demo page.** One HTML page showing the map, search and language switch.
7. **Two ways to use it.** Load from a CDN, or download an offline bundle.
8. **Automatic rebuilds.** A monthly GitHub Action that downloads a fresh OSM extract and publishes new tiles.
9. **Light theme.** The current style is dark; add a light one for public-facing apps.

## Later: needs fresh field data

See [ARCHITECTURE.md](ARCHITECTURE.md) for how these plug in.

10. **Street-address search.** Import surveyed addresses (`schemas/address.schema.json`) into the existing search index as `kind = "address"`.
11. **Turn-by-turn routing.** Build a routing graph from the OSM extract plus surveyed roads (`schemas/road.schema.json`) with `car`, `moto` and `foot` profiles.
