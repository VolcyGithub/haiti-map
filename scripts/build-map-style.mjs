import { DatabaseSync } from "node:sqlite";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

// Usage: node scripts/build-map-style.mjs archive.mbtiles style.json [--base=URL] [--pmtiles=FILE]
//   --base     where the map files are hosted (default http://localhost:8080).
//              Glyphs load from {base}/glyphs/..., tiles from {base}/tiles/{z}/{x}/{y}.pbf
//   --pmtiles  name of a PMTiles file under --base; tiles then load from it via the
//              pmtiles:// protocol instead of a tile server.
//   --module   write a JavaScript module (export default {...}) instead of JSON; used
//              for the style template bundled in the npm package (src/style-template.js).
const args = process.argv.slice(2);
const flags = Object.fromEntries(
  args
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.slice(2).split("=");
      return [key, value.join("=")];
    }),
);
const [archive, output, positionalBase] = args.filter((arg) => !arg.startsWith("--"));
const base = (flags.base || positionalBase || "http://localhost:8080").replace(/\/$/, "");
const pmtiles = flags.pmtiles;
if (!archive || !output)
  throw new Error(
    "Usage: node scripts/build-map-style.mjs archive.mbtiles style.json [--base=URL] [--pmtiles=FILE]",
  );
const database = new DatabaseSync(path.resolve(archive), { readOnly: true });
const metadata = Object.fromEntries(
  database
    .prepare("SELECT name,value FROM metadata")
    .all()
    .map((row) => [row.name, row.value]),
);
const bounds = metadata.bounds?.split(",").map(Number);
if (!bounds || bounds.length !== 4 || !bounds.every(Number.isFinite))
  throw new Error("Archive has no valid bounds.");
const minimum = Number(metadata.minzoom),
  maximum = Number(metadata.maxzoom);
const schema = JSON.parse(metadata.json);
const layerIds = new Set(schema.vector_layers.map((layer) => layer.id));
for (const required of [
  "land",
  "water",
  "transportation",
  "building",
  "place",
]) {
  if (!layerIds.has(required))
    throw new Error(`Expected map layer is missing: ${required}`);
}
const source = { source: "offline", "source-layer": "" };
const font = ["Klokantech Noto Sans Regular"];
const named = [
  "coalesce",
  ["get", "name:fr"],
  ["get", "name:latin"],
  ["get", "name"],
];
const roadWidth = (a, b, c, d) => [
  "interpolate",
  ["linear"],
  ["zoom"],
  a,
  b,
  c,
  d,
];
const layer = (id, type, sourceLayer, paint, extra = {}) => ({
  id,
  type,
  ...source,
  "source-layer": sourceLayer,
  paint,
  ...extra,
});
const style = {
  version: 8,
  name: "Haiti Map · Hispaniola",
  metadata: {
    "haiti-map:bounds": bounds,
    "haiti-map:dataset": path.basename(archive),
    "haiti-map:source-date": metadata["planetiler:osm:osmosisreplicationtime"],
    // Apps can swap this prefix to host the files elsewhere without rebuilding.
    "haiti-map:base": base,
    "haiti-map:coastline":
      "Natural Earth 1:10m land geometry; OSM roads and buildings",
  },
  center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
  zoom: 7,
  glyphs: `${base}/glyphs/{fontstack}/{range}.pbf`,
  sources: {
    offline: pmtiles
      ? {
          type: "vector",
          url: `pmtiles://${base}/${pmtiles}`,
          attribution: metadata.attribution + " · Natural Earth (public domain)",
        }
      : {
          type: "vector",
          tiles: [`${base}/tiles/{z}/{x}/{y}.pbf`],
          bounds,
          minzoom: minimum,
          maxzoom: maximum,
          attribution: metadata.attribution + " · Natural Earth (public domain)",
        },
  },
  light: {
    anchor: "viewport",
    color: "#fff6dd",
    intensity: 0.45,
    position: [1.15, 210, 40],
  },
  layers: [
    {
      id: "ocean",
      type: "background",
      paint: { "background-color": "#172a35" },
    },
    layer("land", "fill", "land", { "fill-color": "#283134" }),
    layer("landcover", "fill", "landcover", {
      "fill-color": [
        "match",
        ["get", "class"],
        "wood",
        "#293c33",
        "grass",
        "#303b32",
        "farmland",
        "#3b3c30",
        "#2c3734",
      ],
      "fill-opacity": 0.65,
    }),
    layer(
      "landuse",
      "fill",
      "landuse",
      {
        "fill-color": [
          "match",
          ["get", "class"],
          "residential",
          "#303638",
          "industrial",
          "#38373a",
          "commercial",
          "#36383a",
          "#303a33",
        ],
        "fill-opacity": 0.65,
      },
      { minzoom: 9 },
    ),
    layer("water", "fill", "water", { "fill-color": "#172a35" }),
    layer("waterways", "line", "waterway", {
      "line-color": "#244b5d",
      "line-width": roadWidth(8, 0.5, 15, 2.5),
    }),
    layer(
      "country-boundary",
      "line",
      "boundary",
      {
        "line-color": "#b39d70",
        "line-width": roadWidth(5, 0.7, 12, 1.8),
        "line-dasharray": [5, 3],
        "line-opacity": 0.7,
      },
      {
        filter: [
          "all",
          ["<=", ["to-number", ["get", "admin_level"], 10], 2],
          ["!=", ["to-number", ["get", "maritime"], 0], 1],
        ],
      },
    ),
    layer(
      "road-casing",
      "line",
      "transportation",
      { "line-color": "#1b2226", "line-width": roadWidth(5, 1.2, 16, 8) },
      {
        minzoom: 5,
        filter: [
          "in",
          ["get", "class"],
          [
            "literal",
            ["motorway", "trunk", "primary", "secondary", "tertiary"],
          ],
        ],
        layout: { "line-cap": "round", "line-join": "round" },
      },
    ),
    layer(
      "minor-roads",
      "line",
      "transportation",
      {
        "line-color": "#626968",
        "line-width": roadWidth(11, 0.6, 17, 4.5),
        "line-opacity": 0.8,
      },
      {
        minzoom: 11,
        filter: [
          "in",
          ["get", "class"],
          ["literal", ["minor", "service", "track"]],
        ],
        layout: { "line-cap": "round", "line-join": "round" },
      },
    ),
    layer(
      "paths",
      "line",
      "transportation",
      {
        "line-color": "#788276",
        "line-width": roadWidth(13, 0.5, 17, 1.6),
        "line-dasharray": [2, 2],
      },
      { minzoom: 13, filter: ["==", ["get", "class"], "path"] },
    ),
    layer(
      "major-roads",
      "line",
      "transportation",
      {
        "line-color": [
          "match",
          ["get", "class"],
          "motorway",
          "#c2ad79",
          "trunk",
          "#bca778",
          "primary",
          "#ac9e7a",
          "secondary",
          "#95917d",
          "#838b86",
        ],
        "line-width": roadWidth(5, 0.7, 16, 5.5),
      },
      {
        minzoom: 5,
        filter: [
          "in",
          ["get", "class"],
          [
            "literal",
            ["motorway", "trunk", "primary", "secondary", "tertiary"],
          ],
        ],
        layout: { "line-cap": "round", "line-join": "round" },
      },
    ),
    layer(
      "rail",
      "line",
      "transportation",
      { "line-color": "#8d8e86", "line-width": 1, "line-dasharray": [3, 2] },
      { minzoom: 11, filter: ["==", ["get", "class"], "rail"] },
    ),
    layer(
      "buildings",
      "fill-extrusion",
      "building",
      {
        "fill-extrusion-color": "#53615f",
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 3],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.75,
      },
      { minzoom: 13 },
    ),
    layer(
      "road-names",
      "symbol",
      "transportation_name",
      {
        "text-color": "#c8c7b9",
        "text-halo-color": "#242c30",
        "text-halo-width": 1.5,
      },
      {
        minzoom: 13,
        layout: {
          "symbol-placement": "line",
          "text-field": named,
          "text-font": font,
          "text-size": 11,
          "text-max-angle": 30,
          "symbol-spacing": 350,
        },
      },
    ),
    layer(
      "city-labels",
      "symbol",
      "place",
      {
        "text-color": "#e4dbc2",
        "text-halo-color": "#1c272b",
        "text-halo-width": 1.5,
      },
      {
        minzoom: 5,
        filter: ["in", ["get", "class"], ["literal", ["country", "city"]]],
        layout: {
          "text-field": named,
          "text-font": font,
          "text-size": roadWidth(5, 12, 12, 18),
          "text-max-width": 9,
          "symbol-sort-key": ["to-number", ["get", "rank"], 100],
        },
      },
    ),
    layer(
      "town-labels",
      "symbol",
      "place",
      {
        "text-color": "#bdc6c4",
        "text-halo-color": "#242d31",
        "text-halo-width": 1.3,
      },
      {
        minzoom: 9,
        filter: [
          "in",
          ["get", "class"],
          ["literal", ["town", "village", "suburb"]],
        ],
        layout: {
          "text-field": named,
          "text-font": font,
          "text-size": roadWidth(9, 10, 15, 14),
          "text-max-width": 9,
          "symbol-sort-key": ["to-number", ["get", "rank"], 100],
        },
      },
    ),
  ],
};
database.close();
await mkdir(path.dirname(path.resolve(output)), { recursive: true });
const text = JSON.stringify(style, null, 2);
await writeFile(
  output,
  "module" in flags
    ? `// Generated by scripts/build-map-style.mjs from ${path.basename(archive)}. Do not edit.\nexport default ${text};\n`
    : text + "\n",
);
console.log(
  JSON.stringify({
    bounds,
    minzoom: minimum,
    maxzoom: maximum,
    layers: [...layerIds],
  }),
);
