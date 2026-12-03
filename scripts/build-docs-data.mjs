// Small real data files for the documentation examples, taken from the map's own
// OpenStreetMap place index (dist/search.json) and areas (dist/areas.json):
// named hospitals & clinics and schools in Haiti, each with its commune and department.
// Usage: node scripts/build-docs-data.mjs [dist] [docs/web/examples/data]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pointInGeometry, featureBounds } from "../src/data.js";

const dist = process.argv[2] ?? "dist";
const out = process.argv[3] ?? "docs/web/examples/data";
mkdirSync(out, { recursive: true });

const { fields, rows } = JSON.parse(readFileSync(path.join(dist, "search.json"), "utf8"));
const communes = JSON.parse(readFileSync(path.join(dist, "areas.json"), "utf8")).features
  .filter((f) => f.properties.level === "commune" && !f.properties.label)
  .map((f) => ({ ...f.properties, geometry: f.geometry, bounds: featureBounds({ features: [f] }) }));

const at = Object.fromEntries(fields.map((name, i) => [name, i]));
function places(kind) {
  const list = [];
  for (const row of rows) {
    if (row[at.kind] !== kind) continue;
    const point = [row[at.lon], row[at.lat]];
    const commune = communes.find(({ bounds: [[w, s], [e, n]], geometry }) =>
      point[0] >= w && point[0] <= e && point[1] >= s && point[1] <= n && pointInGeometry(point, geometry));
    if (!commune) continue; // outside Haiti (the index also covers the Dominican Republic)
    list.push({ name: row[at.name], lat: row[at.lat], lon: row[at.lon], commune: commune.name, department: commune.department });
  }
  return list.sort((a, b) => a.department.localeCompare(b.department) || a.commune.localeCompare(b.commune) || a.name.localeCompare(b.name));
}

const note = "Source: OpenStreetMap contributors (ODbL), via haiti-map. Named places only.";
const hospitals = places("hospital");
const schools = places("school");
writeFileSync(path.join(out, "hospitals.json"), JSON.stringify(hospitals));
writeFileSync(path.join(out, "schools.json"), JSON.stringify(schools));
const csv = (value) => (/[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : value);
const sudEst = hospitals.filter((h) => h.department === "Sud-Est");
writeFileSync(
  path.join(out, "hospitals-sud-est.csv"),
  ["name,lat,lon,commune", ...sudEst.map((h) => [h.name, h.lat, h.lon, h.commune].map(csv).join(","))].join("\n") + "\n",
);
writeFileSync(path.join(out, "README.md"), `# Example data\n\n${note}\n\n- hospitals.json: ${hospitals.length} hospitals and clinics\n- schools.json: ${schools.length} schools\n- hospitals-sud-est.csv: the ${sudEst.length} in Sud-Est\n`);
console.log(JSON.stringify({ hospitals: hospitals.length, schools: schools.length, sudEst: sudEst.length }));
