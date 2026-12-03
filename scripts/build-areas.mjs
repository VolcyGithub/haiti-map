// Build dist/areas.json: named departments, arrondissements and communes as areas, with
// clean names, parent links and label points. Apps load it only when they show areas.
//
// Input (geoBoundaries, https://www.geoboundaries.org, simplified geometry):
//   data/boundaries/HTI-ADM1.geojson  departments      OpenStreetMap / Wambacher, ODbL
//   data/boundaries/HTI-ADM2.geojson  arrondissements  OpenStreetMap / Wambacher, ODbL
//   data/boundaries/HTI-ADM3.geojson  communes         FEWS NET 2018, CC BY 4.0
// Run: node scripts/build-areas.mjs data/boundaries dist/search.json dist/areas.json
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { foldText } from "../src/search.js";

const [inputDir, searchPath, outputArg] = process.argv.slice(2);
if (!inputDir || !searchPath || !outputArg)
  throw new Error("Usage: node scripts/build-areas.mjs data/boundaries dist/search.json dist/areas.json");
const read = (name) => JSON.parse(readFileSync(path.join(inputDir, name), "utf8"));

// The source mixes English and French department names; use the official French ones.
const DEPARTMENTS = {
  artibonite: "Artibonite",
  centre: "Centre",
  "grande anse": "Grand'Anse",
  "grand anse": "Grand'Anse",
  nippes: "Nippes",
  nord: "Nord",
  "nord est": "Nord-Est",
  "nord ouest": "Nord-Ouest",
  ouest: "Ouest",
  sud: "Sud",
  "sud est": "Sud-Est",
};
function departmentName(raw) {
  const key = foldText(raw)
    .replace(/^departement (de l |de la |du |des |de )?/, "")
    .replace(/ department$/, "");
  const name = DEPARTMENTS[key];
  if (!name) throw new Error(`Unknown department name in source: ${raw}`);
  return name;
}
const arrondissementName = (raw) =>
  raw.replace(/^Arrondissement\s+(de la |de l['’]|du |des |de |d['’])?/i, "").trim();

// ---- geometry helpers (lon/lat degrees are fine at this scale) ----
const polygonsOf = (geometry) =>
  geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
function ringArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    sum += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return sum / 2;
}
function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolygon = (point, polygon) =>
  inRing(point, polygon[0]) && !polygon.slice(1).some((hole) => inRing(point, hole));
const inGeometry = (point, geometry) => polygonsOf(geometry).some((polygon) => inPolygon(point, polygon));
function distanceToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function edgeDistance(point, polygon) {
  let best = Infinity;
  for (const ring of polygon)
    for (let i = 1; i < ring.length; i++) best = Math.min(best, distanceToSegment(point, ring[i - 1], ring[i]));
  return best;
}
// A point well inside the largest part (pole of inaccessibility by grid refinement), so
// labels never sit outside oddly shaped communes.
function labelPoint(geometry) {
  const polygon = polygonsOf(geometry).sort((a, b) => Math.abs(ringArea(b[0])) - Math.abs(ringArea(a[0])))[0];
  const xs = polygon[0].map((p) => p[0]);
  const ys = polygon[0].map((p) => p[1]);
  let [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best = { point: polygon[0][0], distance: -1 };
  for (let round = 0; round < 5; round++) {
    const steps = 24;
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps; j++) {
        const point = [minX + ((maxX - minX) * i) / steps, minY + ((maxY - minY) * j) / steps];
        if (!inPolygon(point, polygon)) continue;
        const distance = edgeDistance(point, polygon);
        if (distance > best.distance) best = { point, distance };
      }
    const w = (maxX - minX) / 6;
    const h = (maxY - minY) / 6;
    [minX, maxX, minY, maxY] = [best.point[0] - w, best.point[0] + w, best.point[1] - h, best.point[1] + h];
  }
  return best.point;
}
const round = (value) => Math.round(value * 1e5) / 1e5;
const roundGeometry = (geometry) => ({
  type: geometry.type,
  coordinates:
    geometry.type === "Polygon"
      ? geometry.coordinates.map((ring) => ring.map(([x, y]) => [round(x), round(y)]))
      : geometry.coordinates.map((poly) => poly.map((ring) => ring.map(([x, y]) => [round(x), round(y)]))),
});
const slug = (name) => foldText(name).replaceAll(" ", "-");

// OSM place names, to restore accents and hyphens the commune source lacks ("Cap Haitien").
const search = JSON.parse(readFileSync(searchPath, "utf8"));
const at = Object.fromEntries(search.fields.map((field, i) => [field, i]));
const osmPlaces = search.rows
  .filter((row) => ["city", "town", "village", "suburb"].includes(row[at.kind]))
  .map((row) => {
    const name = row[at.name];
    // "Les Gonaïves" should also match the commune "Gonaives"; keep the name without the article.
    const bare = name.replace(/^(les|le|la|l['’])\s*/i, "");
    return { name, bare, folded: foldText(name), foldedBare: foldText(bare), point: [row[at.lon], row[at.lat]] };
  });

function build(level, source, nameOf) {
  return source.features.map((feature) => {
    const name = nameOf(feature.properties.shapeName);
    return { level, name, sourceName: feature.properties.shapeName, geometry: feature.geometry, label: labelPoint(feature.geometry) };
  });
}
const departments = build("department", read("HTI-ADM1.geojson"), departmentName);
const arrondissements = build("arrondissement", read("HTI-ADM2.geojson"), arrondissementName);
const communes = build("commune", read("HTI-ADM3.geojson"), (name) => name.trim());

let accented = 0;
for (const area of [...arrondissements, ...communes]) {
  const folded = foldText(area.name);
  const exact = osmPlaces.find((place) => place.folded === folded && inGeometry(place.point, area.geometry));
  const bare = exact ? null : osmPlaces.find((place) => place.foldedBare === folded && inGeometry(place.point, area.geometry));
  const better = exact?.name ?? bare?.bare;
  if (better && better !== area.name) {
    area.name = better;
    accented++;
  }
}

// Official spellings the OSM match cannot recover (town point outside the simplified
// coastline, or no OSM place of that name). Keyed by the source spelling.
const SPELLING = {
  Jeremie: "Jérémie",
  "Ile a Vache": "Île-à-Vache",
  "Grand Gosier": "Grand-Gosier",
  "Cayes Jacmel": "Cayes-Jacmel",
  "Petite Riviere de Nippes": "Petite-Rivière-de-Nippes",
  "Cerca Carvajal": "Cerca-Carvajal",
  "Grand Boucan": "Grand-Boucan",
};
for (const area of communes) {
  if (SPELLING[area.sourceName] && area.name === area.sourceName) {
    area.name = SPELLING[area.sourceName];
    accented++;
  }
}

// Parents: where each area's label point falls.
const parentOf = (area, candidates) => candidates.find((c) => inGeometry(area.label, c.geometry))?.name ?? null;
for (const area of arrondissements) area.department = parentOf(area, departments);
for (const area of communes) {
  area.department = parentOf(area, departments);
  area.arrondissement = parentOf(area, arrondissements);
}

const features = [];
const ids = new Set();
for (const area of [...departments, ...arrondissements, ...communes]) {
  let id = `${area.level}:${slug(area.name)}`;
  if (ids.has(id)) id = `${id}-${slug(area.department ?? "x")}`;
  if (ids.has(id)) throw new Error(`Duplicate area id ${id}`);
  ids.add(id);
  const properties = {
    id,
    level: area.level,
    name: area.name,
    ...(area.department !== undefined && { department: area.department }),
    ...(area.arrondissement !== undefined && { arrondissement: area.arrondissement }),
  };
  features.push({ type: "Feature", properties, geometry: roundGeometry(area.geometry) });
  features.push({
    type: "Feature",
    properties: { ...properties, label: true },
    geometry: { type: "Point", coordinates: area.label.map(round) },
  });
}

const output = path.resolve(outputArg);
mkdirSync(path.dirname(output), { recursive: true });
const json = JSON.stringify({
  type: "FeatureCollection",
  // Read by the package for attribution and to check compatibility.
  haiti_map: {
    schema_version: 1,
    sources: {
      department: "geoBoundaries HTI ADM1 (OpenStreetMap / Wambacher, ODbL 1.0)",
      arrondissement: "geoBoundaries HTI ADM2 (OpenStreetMap / Wambacher, ODbL 1.0)",
      commune: "geoBoundaries HTI ADM3 (FEWS NET 2018, CC BY 4.0)",
    },
  },
  features,
});
writeFileSync(output, json);
const missingParent = communes.filter((c) => !c.department || !c.arrondissement).map((c) => c.name);
console.log(
  JSON.stringify({
    output,
    departments: departments.length,
    arrondissements: arrondissements.length,
    communes: communes.length,
    namesAccentedFromOsm: accented,
    communesWithoutParent: missingParent,
    kb: Math.round(json.length / 1024),
    gzipKb: Math.round(gzipSync(json).length / 1024),
  }),
);
