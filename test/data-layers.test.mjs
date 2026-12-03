import test from "node:test";
import assert from "node:assert/strict";
import { colorScale, formatNumber, rowToHtml, DISPLAY_TYPES } from "../src/data-layers.js";
import { CATEGORY_COLORS } from "../src/data.js";

test("colorScale: numbers get classes whose legend labels do not overlap", () => {
  const scale = colorScale([1, 2, 2, 3, 10, 40, "7"], { classes: 3, format: String });
  assert.deepEqual(scale.items.map((i) => i.label), ["1 – 2", "3 – 7", "8 – 40"]);
  assert.equal(scale.colorFor(40), scale.items.at(-1).color);
  assert.equal(scale.colorFor("2"), scale.items[0].color, "numbers given as text");
  const decimals = colorScale([0.5, 1.5, 2.5], { classes: 2, method: "equal", format: String });
  assert.deepEqual(decimals.items.map((i) => i.label), ["0.5 – 1.5", "1.5 – 2.5"], "decimals keep shared limits");
});

test("colorScale: text gets distinct colors, most common first, the rest grouped", () => {
  const scale = colorScale(["clinic", "hospital", "clinic", null, ""]);
  assert.deepEqual(scale.items, [{ color: CATEGORY_COLORS[0], label: "clinic" }, { color: CATEGORY_COLORS[1], label: "hospital" }]);
  assert.equal(scale.colorFor(null), null);
  const fixed = colorScale(["open", "closed", "unknown"], { colors: { open: "#0a0", closed: "#a00" } });
  assert.equal(fixed.colorFor("open"), "#0a0");
  assert.equal(fixed.colorFor("unknown"), "#9aa0a6", "values without a color share the 'other' color");
  const many = colorScale(Array.from({ length: 14 }, (_, i) => `type ${i}`));
  assert.equal(many.items.length, 11, "10 colors and one '…' entry");
});

test("formatNumber follows the label language", () => {
  assert.equal(formatNumber(1234, "en"), "1,234");
  assert.equal(formatNumber(1234, "fr").replace(/\s/g, " "), "1 234");
  assert.equal(formatNumber(2.345, "en"), "2.35");
});

test("default popup escapes data and skips internal fields", () => {
  const html = rowToHtml({ name: "<b>Clinique</b>", beds: 4, _row: 3, notes: null, meta: { a: 1 } });
  assert.match(html, /<strong>&lt;b&gt;Clinique&lt;\/b&gt;<\/strong>/);
  assert.match(html, /<th scope="row">beds<\/th><td>4<\/td>/);
  assert.match(html, /\{&quot;a&quot;:1\}/);
  assert.doesNotMatch(html, /_row|notes/);
  assert.deepEqual(DISPLAY_TYPES, ["auto", "points", "clusters", "heatmap", "range", "lines", "areas"]);
});
