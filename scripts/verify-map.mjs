// Check a built map: the style is valid MapLibre and tiles decode with the expected layers.
// Run: node scripts/verify-map.mjs data/haiti.mbtiles dist/style.json
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";

const [archive, stylePath] = process.argv.slice(2);
if (!archive || !stylePath)
  throw new Error("Usage: node scripts/verify-map.mjs archive.mbtiles style.json");
const style = JSON.parse(await readFile(stylePath, "utf8"));
assert.deepEqual(validateStyleMin(style).map((e) => e.message), [], "MapLibre style validates");

const database = new DatabaseSync(archive, { readOnly: true });
try {
  assert.equal(database.prepare("PRAGMA quick_check").get().quick_check, "ok");
  const metadata = Object.fromEntries(
    database.prepare("SELECT name,value FROM metadata").all().map((r) => [r.name, r.value]),
  );
  const count = database.prepare("SELECT COUNT(*) AS count FROM tiles").get().count;
  const layerNames = new Set();
  for (const zoom of [6, 10, 14]) {
    const rows = database
      .prepare("SELECT tile_data FROM tiles WHERE zoom_level=? ORDER BY length(tile_data) DESC LIMIT 3")
      .all(zoom);
    assert.ok(rows.length, `Tiles are available at zoom ${zoom}`);
    for (const row of rows) {
      let bytes = Buffer.from(row.tile_data);
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
      const tile = new VectorTile(new PbfReader(bytes));
      for (const name of Object.keys(tile.layers)) layerNames.add(name);
    }
  }
  for (const layer of ["land", "building", "transportation", "place"])
    assert.ok(layerNames.has(layer), `${layer} data decoded`);
  console.log(JSON.stringify({
    tiles: count, bounds: metadata.bounds, minzoom: metadata.minzoom,
    maxzoom: metadata.maxzoom, decodedLayers: [...layerNames],
  }, null, 2));
} finally {
  database.close();
}
