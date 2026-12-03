import test from "node:test";
import assert from "node:assert/strict";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { createStyle, applyLanguage, labelExpression, resolveBaseUrl, HAITI_BOUNDS, ARCHIVE_BOUNDS, DEFAULT_BASE_URL } from "../src/style.js";

const labelLayers = (style) => style.layers.filter((l) => l.type === "symbol" && l.layout?.["text-field"]);

test("createStyle points every resource at the base URL", () => {
  const style = createStyle({ baseUrl: "https://maps.example.org/haiti/" });
  const text = JSON.stringify(style);
  assert.ok(!text.includes("{{base}}"), "no placeholder left");
  assert.equal(style.glyphs, "https://maps.example.org/haiti/glyphs/{fontstack}/{range}.pbf");
  assert.equal(style.sources.offline.url, "pmtiles://https://maps.example.org/haiti/haiti.pmtiles");
  assert.match(style.sources.offline.attribution, /OpenStreetMap contributors/);
  assert.deepEqual(validateStyleMin(style).map((e) => e.message), []);
});

test("createStyle does not share state between calls", () => {
  const a = createStyle({ baseUrl: "https://a.example", lang: "ht" });
  const b = createStyle({ baseUrl: "https://b.example" });
  assert.notEqual(a.glyphs, b.glyphs);
  assert.deepEqual(labelLayers(b)[0].layout["text-field"], labelExpression("fr"));
});

test("languages fall back in the right order", () => {
  assert.deepEqual(labelExpression("ht"), [
    "coalesce", ["get", "name:ht"], ["get", "name:fr"], ["get", "name:latin"], ["get", "name"],
  ]);
  const style = applyLanguage(createStyle({ baseUrl: "https://x.example" }), "en");
  assert.ok(labelLayers(style).length >= 3);
  for (const layer of labelLayers(style))
    assert.deepEqual(layer.layout["text-field"], labelExpression("en"));
});

test("bad input gives clear errors", () => {
  assert.throws(() => createStyle({ baseUrl: "https://x.example", lang: "es" }), /Unknown language "es"/);
  assert.throws(() => resolveBaseUrl("relative/path"), TypeError, "relative URL needs a browser page");
});

test("bounds cover Haiti", () => {
  const [[west, south], [east, north]] = HAITI_BOUNDS;
  for (const [lon, lat] of [[-72.3388, 18.5392], [-72.2, 19.76], [-74.12, 18.65]]) // Port-au-Prince, Cap-Haïtien, Jérémie
    assert.ok(lon > west && lon < east && lat > south && lat < north);
  assert.equal(ARCHIVE_BOUNDS.length, 4);
});

test("without baseUrl the public copy is used", () => {
  assert.equal(DEFAULT_BASE_URL, "https://volcygithub.github.io/haiti-map");
  assert.equal(createStyle().sources.offline.url, `pmtiles://${DEFAULT_BASE_URL}/haiti.pmtiles`);
});
