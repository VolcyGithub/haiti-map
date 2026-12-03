import test from "node:test";
import assert from "node:assert/strict";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import {
  createStyle, createLayers, applyLanguage, labelExpression, resolveBaseUrl, resolveShow, resolveColors,
  HAITI_BOUNDS, ARCHIVE_BOUNDS, DEFAULT_BASE_URL, THEMES, SHOW_PRESETS, POI_CATEGORIES,
} from "../src/style.js";

const byId = (style) => Object.fromEntries(style.layers.map((layer) => [layer.id, layer]));
const isVisible = (layer) => layer.layout?.visibility !== "none";
const labelLayers = (style) =>
  style.layers.filter((l) => l.type === "symbol" && l.source === "openmaptiles");

test("every theme and preset produces a valid MapLibre style", () => {
  for (const theme of Object.keys(THEMES))
    for (const show of [...Object.keys(SHOW_PRESETS), { areas: true, buildings: "3d", pois: ["health", "other"] }]) {
      const style = createStyle({ baseUrl: "https://x.example", theme, show, lang: "ht" });
      assert.deepEqual(validateStyleMin(style).map((e) => e.message), [], `${theme} ${JSON.stringify(show)}`);
    }
});

test("resources point at the base URL, with attribution", () => {
  const style = createStyle({ baseUrl: "https://maps.example.org/haiti/" });
  assert.equal(style.glyphs, "https://maps.example.org/haiti/glyphs/{fontstack}/{range}.pbf");
  assert.equal(style.sources.openmaptiles.url, "pmtiles://https://maps.example.org/haiti/haiti.pmtiles");
  assert.match(style.sources.openmaptiles.attribution, /OpenStreetMap contributors/);
  assert.match(style.sources["haiti-areas"].attribution, /geoBoundaries/);
});

test("without baseUrl the public copy is used", () => {
  assert.equal(DEFAULT_BASE_URL, "https://volcygithub.github.io/haiti-map");
  assert.equal(createStyle().sources.openmaptiles.url, `pmtiles://${DEFAULT_BASE_URL}/haiti.pmtiles`);
});

test("areas.json is only requested when areas are shown", () => {
  assert.equal(createStyle().sources["haiti-areas"].data.type, "FeatureCollection");
  assert.equal(createStyle({ baseUrl: "https://x.example", show: { areas: ["commune"] } }).sources["haiti-areas"].data,
    "https://x.example/areas.json");
});

test("layer ids stay the same whatever the options, so a live map can be updated", () => {
  const ids = (options) => createLayers(options).map((layer) => layer.id).join();
  const reference = ids({});
  assert.equal(ids({ theme: "dark", show: "boundaries", lang: "en" }), reference);
  assert.equal(ids({ theme: "gray", show: { buildings: "3d", areas: true, pois: false } }), reference);
  assert.equal(new Set(reference.split(",")).size, reference.split(",").length, "ids are unique");
});

test("themes and color overrides", () => {
  assert.equal(byId(createStyle({ theme: "dark" })).background.paint["background-color"], THEMES.dark.water);
  const style = byId(createStyle({ colors: { water: "#0000ff", roads: "#ff0000" } }));
  assert.equal(style.background.paint["background-color"], "#0000ff");
  assert.ok(JSON.stringify(style["road-major"].paint["line-color"]).includes("#ff0000"));
  assert.equal(resolveColors("light", { roads: "#123456" }).roadMotorway, "#123456");
  assert.throws(() => resolveColors("neon"), /Unknown theme "neon"/);
  assert.throws(() => resolveColors("light", { sky: "#fff" }), /Unknown color "sky"/);
  for (const theme of Object.values(THEMES))
    assert.deepEqual(Object.keys(theme).sort(), Object.keys(THEMES.light).sort(), "themes define the same tokens");
});

test("show presets and choices", () => {
  const boundaries = byId(createStyle({ show: "boundaries" }));
  assert.equal(isVisible(boundaries["road-major"]), false);
  assert.equal(isVisible(boundaries["place-city"]), false);
  assert.equal(isVisible(boundaries["area-fill-department"]), true);
  assert.equal(isVisible(boundaries["area-label-department"]), true);

  const communes = byId(createStyle({ show: { preset: "boundaries", areas: ["department", "commune"] } }));
  assert.equal(isVisible(communes["area-fill-commune"]), true, "finest level is filled");
  assert.equal(isVisible(communes["area-fill-department"]), false, "coarser level is not filled twice");
  assert.equal(isVisible(communes["area-line-department"]), true);
  assert.equal(communes["area-label-department"].maxzoom, 9, "department names give way to commune names");

  const full = byId(createStyle());
  assert.equal(isVisible(full.buildings), true);
  assert.equal(isVisible(full["buildings-3d"]), false);
  assert.equal(isVisible(full["boundary-commune"]), true);
  assert.equal(isVisible(full["boundary-section"]), false);
  assert.equal(isVisible(byId(createStyle({ show: { buildings: "3d" } }))["buildings-3d"]), true);
  assert.equal(isVisible(byId(createStyle({ show: { pois: false } }))["poi-dot"]), false);
});

test("point-of-interest categories filter the classes", () => {
  const filter = JSON.stringify(byId(createStyle({ show: { pois: ["health"] } }))["poi-dot"].filter);
  assert.ok(filter.includes('"hospital"') && filter.includes('"pharmacy"'));
  assert.ok(!filter.includes('"restaurant"'));
  const other = JSON.stringify(byId(createStyle({ show: { pois: ["other"] } }))["poi-dot"].filter);
  assert.ok(other.includes('"!"'), "other = everything not in a named category");
  assert.ok(Object.keys(POI_CATEGORIES).includes("other"));
});

test("bad show options give clear errors", () => {
  assert.throws(() => resolveShow("satellite"), /Unknown show preset "satellite"/);
  assert.throws(() => resolveShow({ trains: true }), /Unknown show option "trains"/);
  assert.throws(() => resolveShow({ areas: ["region"] }), /Unknown show.areas value "region"/);
  assert.throws(() => resolveShow({ buildings: "4d" }), /show.buildings/);
  assert.deepEqual(resolveShow({ areas: true }).areas, ["department", "arrondissement", "commune"]);
});

test("languages fall back in the right order and skip area names", () => {
  assert.deepEqual(labelExpression("ht"), [
    "coalesce", ["get", "name:ht"], ["get", "name:fr"], ["get", "name:latin"], ["get", "name"],
  ]);
  const style = applyLanguage(createStyle(), "en");
  assert.ok(labelLayers(style).length >= 8);
  for (const layer of labelLayers(style)) assert.deepEqual(layer.layout["text-field"], labelExpression("en"));
  assert.deepEqual(byId(style)["area-label-commune"].layout["text-field"], ["get", "name"]);
  assert.throws(() => createStyle({ lang: "es" }), /Unknown language "es"/);
});

test("bounds cover Haiti", () => {
  const [[west, south], [east, north]] = HAITI_BOUNDS;
  for (const [lon, lat] of [[-72.3388, 18.5392], [-72.2, 19.76], [-74.12, 18.65]])
    assert.ok(lon > west && lon < east && lat > south && lat < north);
  assert.equal(ARCHIVE_BOUNDS.length, 4);
  assert.throws(() => resolveBaseUrl("relative/path"), TypeError);
});
