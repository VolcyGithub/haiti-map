// Convert an MBTiles archive into a single PMTiles v3 file that any static host can serve.
// Run: node scripts/mbtiles-to-pmtiles.mjs data/haiti.mbtiles dist/haiti.pmtiles
// Format: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { mkdirSync, openSync, writeSync, closeSync, renameSync } from "node:fs";
import path from "node:path";
import { zxyToTileId } from "pmtiles";

const [input, outputArg] = process.argv.slice(2);
if (!input || !outputArg)
  throw new Error(
    "Usage: node scripts/mbtiles-to-pmtiles.mjs archive.mbtiles output.pmtiles",
  );
const output = path.resolve(outputArg);
const HEADER_SIZE = 127;
const ROOT_LIMIT = 16384 - HEADER_SIZE; // header + root directory must fit in the first 16 KiB

const database = new DatabaseSync(path.resolve(input), { readOnly: true });
const metadata = Object.fromEntries(
  database
    .prepare("SELECT name,value FROM metadata")
    .all()
    .map((row) => [row.name, row.value]),
);
if (metadata.format !== "pbf")
  throw new Error(`Only vector (pbf) archives are supported, got ${metadata.format}`);

// Read every tile, give it its PMTiles id (Hilbert order), and sort.
const tiles = [];
for (const row of database
  .prepare("SELECT zoom_level z, tile_column x, tile_row tms, tile_data data FROM tiles")
  .iterate()) {
  const y = 2 ** row.z - 1 - row.tms; // MBTiles rows count from the bottom
  let data = Buffer.from(row.data);
  if (!(data[0] === 0x1f && data[1] === 0x8b)) data = gzipSync(data);
  tiles.push({ id: zxyToTileId(row.z, row.x, y), data });
}
database.close();
tiles.sort((a, b) => a.id - b.id);

// Lay out tile data: identical tiles (open ocean, empty land) are stored once,
// and runs of identical consecutive tiles become a single directory entry.
const entries = [];
const chunks = [];
const offsetsByHash = new Map();
let dataLength = 0;
for (const tile of tiles) {
  const hash = createHash("sha256").update(tile.data).digest("hex");
  let offset = offsetsByHash.get(hash);
  const last = entries.at(-1);
  if (offset !== undefined && last && last.offset === offset && last.id + last.runLength === tile.id) {
    last.runLength++;
    continue;
  }
  if (offset === undefined) {
    offset = dataLength;
    offsetsByHash.set(hash, offset);
    chunks.push(tile.data);
    dataLength += tile.data.length;
  }
  entries.push({ id: tile.id, offset, length: tile.data.length, runLength: 1 });
}

function varint(out, value) {
  while (value >= 0x80) {
    out.push((value % 0x80) | 0x80);
    value = Math.floor(value / 0x80);
  }
  out.push(value);
}

function serializeDirectory(list) {
  const out = [];
  varint(out, list.length);
  let previousId = 0;
  for (const entry of list) {
    varint(out, entry.id - previousId);
    previousId = entry.id;
  }
  for (const entry of list) varint(out, entry.runLength);
  for (const entry of list) varint(out, entry.length);
  list.forEach((entry, index) => {
    const previous = list[index - 1];
    if (index > 0 && entry.offset === previous.offset + previous.length) varint(out, 0);
    else varint(out, entry.offset + 1);
  });
  return gzipSync(Buffer.from(out), { level: 9 });
}

// Put everything in the root directory if it fits; otherwise split into leaf directories.
let root = serializeDirectory(entries);
let leaves = Buffer.alloc(0);
if (root.length > ROOT_LIMIT) {
  for (let leafSize = 4096; ; leafSize = Math.ceil(leafSize * 1.2)) {
    const rootEntries = [];
    const leafBuffers = [];
    let leafOffset = 0;
    for (let start = 0; start < entries.length; start += leafSize) {
      const leaf = serializeDirectory(entries.slice(start, start + leafSize));
      rootEntries.push({ id: entries[start].id, offset: leafOffset, length: leaf.length, runLength: 0 });
      leafBuffers.push(leaf);
      leafOffset += leaf.length;
    }
    root = serializeDirectory(rootEntries);
    if (root.length <= ROOT_LIMIT) {
      leaves = Buffer.concat(leafBuffers);
      break;
    }
  }
}

const json = metadata.json ? JSON.parse(metadata.json) : {};
const metadataBytes = gzipSync(
  Buffer.from(
    JSON.stringify({
      name: metadata.name,
      description: metadata.description,
      attribution: metadata.attribution,
      version: metadata.version,
      type: metadata.type,
      vector_layers: json.vector_layers,
      "planetiler:osm:osmosisreplicationtime": metadata["planetiler:osm:osmosisreplicationtime"],
    }),
  ),
  { level: 9 },
);

const [minLon, minLat, maxLon, maxLat] = metadata.bounds.split(",").map(Number);
const [centerLon, centerLat, centerZoom] = (metadata.center || "").split(",").map(Number);
const rootOffset = HEADER_SIZE;
const metadataOffset = rootOffset + root.length;
const leavesOffset = metadataOffset + metadataBytes.length;
const dataOffset = leavesOffset + leaves.length;

const header = Buffer.alloc(HEADER_SIZE);
header.write("PMTiles", 0, "ascii");
header.writeUInt8(3, 7);
const u64 = (value, at) => header.writeBigUInt64LE(BigInt(value), at);
u64(rootOffset, 8);
u64(root.length, 16);
u64(metadataOffset, 24);
u64(metadataBytes.length, 32);
u64(leavesOffset, 40);
u64(leaves.length, 48);
u64(dataOffset, 56);
u64(dataLength, 64);
u64(tiles.length, 72); // addressed tiles
u64(entries.length, 80); // tile entries
u64(chunks.length, 88); // unique tile contents
header.writeUInt8(1, 96); // clustered
header.writeUInt8(2, 97); // internal compression: gzip
header.writeUInt8(2, 98); // tile compression: gzip
header.writeUInt8(1, 99); // tile type: MVT
header.writeUInt8(Number(metadata.minzoom), 100);
header.writeUInt8(Number(metadata.maxzoom), 101);
const e7 = (value, at) => header.writeInt32LE(Math.round(value * 1e7), at);
e7(minLon, 102);
e7(minLat, 106);
e7(maxLon, 110);
e7(maxLat, 114);
header.writeUInt8(Number.isFinite(centerZoom) ? centerZoom : Number(metadata.minzoom), 118);
e7(Number.isFinite(centerLon) ? centerLon : (minLon + maxLon) / 2, 119);
e7(Number.isFinite(centerLat) ? centerLat : (minLat + maxLat) / 2, 123);

mkdirSync(path.dirname(output), { recursive: true });
const temporary = `${output}.${process.pid}.tmp`;
const file = openSync(temporary, "w");
try {
  for (const part of [header, root, metadataBytes, leaves, ...chunks]) writeSync(file, part);
} finally {
  closeSync(file);
}
renameSync(temporary, output);
console.log(
  JSON.stringify({
    output,
    bytes: dataOffset + dataLength,
    addressedTiles: tiles.length,
    entries: entries.length,
    uniqueTiles: chunks.length,
    leafDirectories: leaves.length > 0,
  }),
);
