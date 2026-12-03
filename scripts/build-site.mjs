// Build site/: everything a static host needs, with no node_modules at run time.
//   - the map files apps load through `baseUrl`: haiti.pmtiles, glyphs/, search.json, style.json
//   - the demo page (index.html) with MapLibre, PMTiles and the haiti-map package copied in
// Run after `npm run build`:
//   node scripts/build-site.mjs --url=https://<user>.github.io/haiti-map
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const flag = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const publicUrl = flag("url")?.replace(/\/+$/, "");
if (!publicUrl || !/^https:\/\//.test(publicUrl))
  throw new Error("Usage: node scripts/build-site.mjs --url=https://<user>.github.io/haiti-map");

const at = (...parts) => path.join(root, ...parts);
const site = at("site");
const dist = at("dist");
for (const file of ["haiti.pmtiles", "search.json", "areas.json", "glyphs"])
  statSync(path.join(dist, file)); // fails clearly if `npm run build` has not run

rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });

// Map files, at the root of the site so baseUrl is simply the site address.
cpSync(path.join(dist, "haiti.pmtiles"), path.join(site, "haiti.pmtiles"));
cpSync(path.join(dist, "search.json"), path.join(site, "search.json"));
cpSync(path.join(dist, "areas.json"), path.join(site, "areas.json"));
cpSync(path.join(dist, "glyphs"), path.join(site, "glyphs"), { recursive: true });
// Ready-made styles for apps that use MapLibre without the package.
for (const theme of ["light", "dark", "gray"])
  execFileSync(process.execPath, [
    at("scripts", "build-map-style.mjs"),
    path.join(site, theme === "light" ? "style.json" : `style-${theme}.json`),
    `--base=${publicUrl}`,
    `--theme=${theme}`,
  ]);

// Licenses and attribution travel with the data.
cpSync(at("DATA-LICENSES.md"), path.join(site, "DATA-LICENSES.md"));
cpSync(at("licenses"), path.join(site, "licenses"), { recursive: true });

// Libraries for the demo page.
const vendor = path.join(site, "vendor");
mkdirSync(path.join(vendor, "maplibre-gl"), { recursive: true });
for (const file of ["maplibre-gl.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"])
  cpSync(at("node_modules", "maplibre-gl", "dist", file), path.join(vendor, "maplibre-gl", file));
cpSync(at("node_modules", "maplibre-gl", "LICENSE.txt"), path.join(vendor, "maplibre-gl", "LICENSE.txt"));
cpSync(at("node_modules", "pmtiles", "dist", "esm", "index.js"), path.join(vendor, "pmtiles.js"));
cpSync(at("node_modules", "fflate", "esm", "browser.js"), path.join(vendor, "fflate.js"));
mkdirSync(path.join(site, "lib"));
for (const file of readdirSync(at("src")).filter((name) => name.endsWith(".js")))
  cpSync(at("src", file), path.join(site, "lib", file));

// Demo page, pointed at the copies above and at the site itself for map files.
let page = readFileSync(at("demo", "index.html"), "utf8");
const replacements = [
  ["../node_modules/maplibre-gl/dist/maplibre-gl.css", "./vendor/maplibre-gl/maplibre-gl.css"],
  ["../node_modules/maplibre-gl/dist/maplibre-gl.mjs", "./vendor/maplibre-gl/maplibre-gl.mjs"],
  ["../node_modules/pmtiles/dist/esm/index.js", "./vendor/pmtiles.js"],
  ["../node_modules/fflate/esm/browser.js", "./vendor/fflate.js"],
  ["../src/index.js", "./lib/index.js"],
  ['const MAP_FILES = "../dist"', 'const MAP_FILES = "."'],
];
for (const [from, to] of replacements) {
  if (!page.includes(from)) throw new Error(`Demo page no longer contains ${from}; update build-site.mjs.`);
  page = page.split(from).join(to);
}
writeFileSync(path.join(site, "index.html"), page);

// GitHub Pages: serve files as they are (no Jekyll processing).
writeFileSync(path.join(site, ".nojekyll"), "");
const { DatabaseSync } = await import("node:sqlite");
const archive = new DatabaseSync(at("data", "haiti.mbtiles"), { readOnly: true });
const osmDate = archive.prepare("SELECT value FROM metadata WHERE name='planetiler:osm:osmosisreplicationtime'").get()?.value;
archive.close();
writeFileSync(
  path.join(site, "version.json"),
  JSON.stringify(
    {
      package: JSON.parse(readFileSync(at("package.json"), "utf8")).version,
      osmDataDate: osmDate,
      builtAt: new Date().toISOString(),
      baseUrl: publicUrl,
    },
    null,
    2,
  ) + "\n",
);

// Documentation website (docs/web) at /docs.
execFileSync(process.execPath, [at("scripts", "build-docs.mjs"), site], { stdio: "inherit" });

const sizes = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => statSync(path.join(entry.parentPath, entry.name)).size);
const all = sizes(site);
const largest = Math.max(...all);
if (largest >= 100 * 1024 * 1024) throw new Error("A file is 100 MB or more; GitHub rejects it.");
console.log(
  JSON.stringify({
    site,
    publicUrl,
    files: all.length,
    totalMB: +(all.reduce((a, b) => a + b, 0) / 1048576).toFixed(1),
    largestMB: +(largest / 1048576).toFixed(1),
  }),
);
