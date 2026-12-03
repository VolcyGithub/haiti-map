// Build a local gazetteer from the names already present in an OpenMapTiles archive.
// Run: node scripts/build-place-index.mjs data/haiti.mbtiles dist/search.sqlite
import { DatabaseSync } from "node:sqlite";
import { statSync, renameSync, mkdirSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

if (!process.argv[2] || !process.argv[3])
  throw new Error(
    "Usage: node scripts/build-place-index.mjs archive.mbtiles search.sqlite",
  );
const archive = path.resolve(process.argv[2]);
const destination = path.resolve(process.argv[3]);
mkdirSync(path.dirname(destination), { recursive: true });
const source = new DatabaseSync(archive, { readOnly: true });
const temporary = `${destination}.${process.pid}.tmp`;
const output = new DatabaseSync(temporary);
const info = statSync(archive);
output.exec(`CREATE VIRTUAL TABLE places USING fts5(name, aliases, kind UNINDEXED, source UNINDEXED, longitude UNINDEXED, latitude UNINDEXED, zoom UNINDEXED, tokenize='unicode61 remove_diacritics 2');
  CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT); BEGIN;`);
const insert = output.prepare(
  "INSERT INTO places(name,aliases,kind,source,longitude,latitude,zoom) VALUES (?,?,?,?,?,?,?)",
);
const seen = new Set();
let count = 0,
  tiles = 0;
try {
  for (const row of source
    .prepare(
      "SELECT zoom_level z,tile_column x,tile_row tms,tile_data FROM tiles ORDER BY zoom_level DESC",
    )
    .iterate()) {
    let bytes = Buffer.from(row.tile_data);
    if (bytes[0] === 0x1f && bytes[1] === 0x8b)
      bytes = gunzipSync(bytes, { maxOutputLength: 16 * 1024 * 1024 });
    const tile = new VectorTile(new PbfReader(bytes));
    const y = 2 ** row.z - 1 - row.tms;
    for (const layerName of [
      "place",
      "poi",
      "transportation_name",
      "water_name",
    ]) {
      const layer = tile.layers[layerName];
      if (!layer) continue;
      for (let index = 0; index < layer.length; index++) {
        const feature = layer.feature(index),
          properties = feature.properties;
        const name = String(
          properties["name:fr"] ||
            properties.name ||
            properties["name:en"] ||
            "",
        ).trim();
        if (!name) continue;
        const geometry = feature.toGeoJSON(row.x, y, row.z).geometry;
        const coordinates =
          geometry.type === "Point"
            ? geometry.coordinates
            : geometry.type === "LineString"
              ? geometry.coordinates[
                  Math.floor(geometry.coordinates.length / 2)
                ]
              : null;
        if (
          !coordinates ||
          !coordinates.every(Number.isFinite) ||
          Math.abs(coordinates[1]) > 90
        )
          continue;
        const kind =
          layerName === "transportation_name"
            ? "Street / road"
            : String(properties.class || layerName).replaceAll("_", " ");
        // A road may have multiple results along its length. Coalesce tile duplicates locally.
        const key = `${name.toLowerCase()}|${kind}|${coordinates[0].toFixed(3)}|${coordinates[1].toFixed(3)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const aliases = Object.entries(properties)
          .filter(
            ([key, value]) =>
              (key === "name" || key.startsWith("name:")) &&
              typeof value === "string",
          )
          .map(([, value]) => value.trim())
          .filter((value, at, all) => value && all.indexOf(value) === at)
          .join(" | ");
        const zoom = ["country", "state"].includes(properties.class)
          ? 7
          : ["city", "town"].includes(properties.class)
            ? 12
            : layerName === "transportation_name"
              ? 16
              : 15;
        insert.run(
          name.slice(0, 500),
          aliases.slice(0, 2000),
          kind,
          "osm",
          coordinates[0],
          coordinates[1],
          zoom,
        );
        count++;
      }
    }
    tiles++;
  }
  const metadata = output.prepare("INSERT INTO metadata VALUES (?,?)");
  // schema_version 2 added the `source` column ("osm" now; "custom" for imported
  // data later). Address rows will use kind "address". See docs/ARCHITECTURE.md.
  metadata.run("schema_version", "2");
  metadata.run("source", "OpenStreetMap names from local OpenMapTiles archive");
  metadata.run("archive_size", String(info.size));
  metadata.run("archive_mtime", String(info.mtimeMs));
  metadata.run("created_at", new Date().toISOString());
  output.exec("COMMIT; INSERT INTO places(places) VALUES ('optimize');");
} finally {
  source.close();
  output.close();
}
// Replacement is atomic; close any program using the index before rebuilding it on Windows.
renameSync(temporary, destination);
console.log(
  `Indexed ${count} named locations from ${tiles} offline tiles into ${destination}`,
);
