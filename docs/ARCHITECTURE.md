# Architecture and extension points

The project is a set of independent **pipelines** that all start from the same raw inputs. Today two exist (tiles + style, place search). Routing and street-address search are planned as two more, so adding them later should not mean changing what already ships.

```
data/source/*.osm.pbf ─┬─► tiles     (Planetiler)      ─► haiti.mbtiles / .pmtiles
data/custom/**         ├─► style     (build-map-style)  ─► style.json
                       ├─► search    (build-place-index)─► search.sqlite   kind = place | road | poi | address*
                       ├─► routing*  (OSRM / Valhalla)  ─► routing graph
                       └─► addresses*(importer)         ─► rows in search.sqlite
                                                                * = planned
```

## Rule 1: build from the raw data, never from the display tiles

Display tiles drop and simplify data at lower zooms and cut roads at tile edges. Routing needs exact road connections, one-way rules and access tags; addresses need every house number. So both future pipelines read `data/source/*.osm.pbf` (and `data/custom/`), not `haiti.mbtiles`. Keep the original extract every time you rebuild.

## Rule 2: your own collected data lives apart from OSM

```
data/
  source/     OSM extracts as downloaded, unchanged
  custom/
    roads/      *.geojson, properties follow schemas/road.schema.json
    addresses/  *.geojson, properties follow schemas/address.schema.json
```

Keeping it apart means you can rebuild from a fresh OSM extract without losing your survey work, and you can decide per dataset whether to contribute it to OSM.

## Search: ready for addresses

`search.sqlite` already has what address search needs:

- a `kind` column (`address` is reserved for address rows),
- a `source` column (`osm` today, `custom` for your data),
- `schema_version` in its `metadata` table (currently `2`), so apps can tell which features an index supports.

An address importer only has to add rows; apps that search the index keep working.

Haitian addresses are often given by neighbourhood and landmark rather than street and number, so the address schema has `locality` and `landmark` fields as well as `street` and `housenumber`, and optional plus codes for places with no address.

## Routing: planned shape

- **Engine:** build a graph from the OSM extract plus `data/custom/roads/` with an open-source router. [OSRM](https://project-osrm.org/) is fastest; [Valhalla](https://github.com/valhalla/valhalla) handles custom costs and offline packages better; [GraphHopper](https://github.com/graphhopper/graphhopper) is in between. Pick when the work starts.
- **Profiles:** `car`, `moto`, `foot`. Moto matters in Haiti: many roads pass a moto but not a car, which is why the road schema has separate `access.moto`.
- **Road condition:** `condition` and `seasonal` fields let routing avoid roads that are impassable or flood in the rainy season.
- **Client API (future):** `route(from, to, { profile })` returning GeoJSON plus steps, with the engine behind a small adapter so it can run on a server or, later, offline on the device.

## Safety and licensing of collected data

- **Personal data:** never store residents' names, phone numbers or who lives where. A house number on a street is fine; "Marie lives here" is not. The address schema rejects extra fields for this reason.
- **Sensitive places:** think before publishing locations that could put people at risk (shelters for vulnerable people, private security sites).
- **Consent:** when surveying, collect from public view or with the occupant's agreement.
- **License:** anything you merge with OSM and share becomes ODbL (share-alike). Data you keep separate and never merge can stay under your own terms. The schemas default `license` to `ODbL-1.0` so it can be combined with OSM.
- **Freshness:** every collected feature has `collected_at` and `source`, so old surveys can be found and re-checked after storms or earthquakes.
