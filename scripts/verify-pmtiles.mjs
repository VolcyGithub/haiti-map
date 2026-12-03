// Read every tile back from a PMTiles file with the official reader and compare it
// byte-for-byte with the MBTiles original.
// Run: node scripts/verify-pmtiles.mjs data/haiti.mbtiles dist/haiti.pmtiles
import { DatabaseSync } from "node:sqlite";
import { openSync, readSync, closeSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { PMTiles } from "pmtiles";

const [mbtilesPath, pmtilesPath] = process.argv.slice(2);
if (!mbtilesPath || !pmtilesPath)
  throw new Error("Usage: node scripts/verify-pmtiles.mjs archive.mbtiles archive.pmtiles");

const descriptor = openSync(pmtilesPath, "r");
const source = {
  getKey: () => pmtilesPath,
  async getBytes(offset, length) {
    const buffer = Buffer.alloc(length);
    const read = readSync(descriptor, buffer, 0, length, offset);
    const bytes = buffer.subarray(0, read);
    return { data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
  },
};
const archive = new PMTiles(source);
const database = new DatabaseSync(mbtilesPath, { readOnly: true });
try {
  const header = await archive.getHeader();
  const metadata = await archive.getMetadata();
  assert.equal(header.specVersion, 3);
  assert.ok(metadata.vector_layers?.length, "metadata lists vector layers");
  let checked = 0;
  for (const row of database
    .prepare("SELECT zoom_level z, tile_column x, tile_row tms, tile_data data FROM tiles")
    .iterate()) {
    const y = 2 ** row.z - 1 - row.tms;
    const result = await archive.getZxy(row.z, row.x, y);
    assert.ok(result, `tile ${row.z}/${row.x}/${y} exists`);
    let expected = Buffer.from(row.data);
    if (expected[0] === 0x1f && expected[1] === 0x8b) expected = gunzipSync(expected);
    assert.ok(
      expected.equals(Buffer.from(result.data)),
      `tile ${row.z}/${row.x}/${y} matches`,
    );
    checked++;
  }
  assert.equal(await archive.getZxy(14, 0, 0), undefined, "tiles outside Haiti are absent");
  console.log(
    JSON.stringify({
      checked,
      minZoom: header.minZoom,
      maxZoom: header.maxZoom,
      bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat],
      layers: metadata.vector_layers.map((layer) => layer.id),
    }),
  );
} finally {
  database.close();
  closeSync(descriptor);
}
