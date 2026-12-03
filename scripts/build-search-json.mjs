// Export the place index to a compact JSON file that a browser can search with no backend.
// Run: node scripts/build-search-json.mjs dist/search.sqlite dist/search.json
//
// Format (schema_version 2, same as search.sqlite):
// { schema_version, fields: ["name","alt","kind","source","lon","lat","zoom"], rows: [[...], ...] }
// `alt` holds other spellings and languages separated by "|", or "" when there are none.
import { DatabaseSync } from "node:sqlite";
import { writeFileSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

const [input, outputArg] = process.argv.slice(2);
if (!input || !outputArg)
  throw new Error("Usage: node scripts/build-search-json.mjs search.sqlite search.json");
const output = path.resolve(outputArg);
const database = new DatabaseSync(path.resolve(input), { readOnly: true });
const schemaVersion = Number(
  database.prepare("SELECT value FROM metadata WHERE key='schema_version'").get()?.value ?? 1,
);
const rows = [];
for (const row of database
  .prepare("SELECT name, aliases, kind, source, longitude, latitude, zoom FROM places")
  .iterate()) {
  rows.push([
    row.name,
    alternativeNames(row.name, row.aliases),
    row.kind,
    row.source ?? "osm",
    Math.round(row.longitude * 1e5) / 1e5,
    Math.round(row.latitude * 1e5) / 1e5,
    row.zoom,
  ]);
}
database.close();

// Aliases are every name:* value separated by " | "; keep the ones that differ from the main name.
function alternativeNames(name, aliases) {
  if (!aliases) return "";
  return String(aliases)
    .split(" | ")
    .filter((value) => value && value !== name)
    .join("|");
}

mkdirSync(path.dirname(output), { recursive: true });
const json = JSON.stringify({
  schema_version: schemaVersion,
  fields: ["name", "alt", "kind", "source", "lon", "lat", "zoom"],
  rows,
});
writeFileSync(output, json);
console.log(
  JSON.stringify({
    output,
    places: rows.length,
    bytes: Buffer.byteLength(json),
    gzipBytes: gzipSync(json).length,
  }),
);
