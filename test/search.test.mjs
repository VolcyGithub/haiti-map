import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { foldText, parseCoordinates, prepareIndex, searchIndex, createSearch } from "../src/search.js";

const fixture = {
  schema_version: 2,
  fields: ["name", "alt", "kind", "source", "lon", "lat", "zoom"],
  rows: [
    ["Pétionville", "Petyonvil", "city", "osm", -72.286, 18.5132, 12],
    ["Hôtel de Ville de Pétionville", "", "town hall", "osm", -72.2861, 18.5098, 15],
    ["Cap-Haïtien", "Okap|Cap Haitien", "city", "osm", -72.2, 19.76, 12],
    ["Rue Capois", "", "Street / road", "osm", -72.336, 18.54, 16],
    ["Rue Capois", "", "Street / road", "osm", -72.6, 18.2, 16],
  ],
};
const index = prepareIndex(fixture);

test("foldText removes accents, case and punctuation", () => {
  assert.equal(foldText("Pétion-Ville"), "petion ville");
  assert.equal(foldText("  Cap-Haïtien! "), "cap haitien");
  assert.equal(foldText("Kreyòl"), "kreyol");
});

test("parseCoordinates reads lat, lon and rejects nonsense", () => {
  assert.deepEqual(parseCoordinates("18.5392, -72.3388"), { lat: 18.5392, lon: -72.3388 });
  assert.deepEqual(parseCoordinates("18.5 -72.3"), { lat: 18.5, lon: -72.3 });
  assert.equal(parseCoordinates("95, 10"), null);
  assert.equal(parseCoordinates("Delmas 33"), null);
});

test("search ignores accents and ranks the exact place first", () => {
  const results = searchIndex(index, "petionville");
  assert.equal(results[0].name, "Pétionville");
  assert.equal(results[1].name, "Hôtel de Ville de Pétionville");
  assert.ok(!("_words" in results[0]), "internal fields are not exposed");
});

test("search matches word prefixes and other names", () => {
  assert.equal(searchIndex(index, "petion")[0].name, "Pétionville");
  assert.equal(searchIndex(index, "okap")[0].name, "Cap-Haïtien");
  assert.equal(searchIndex(index, "petyonvil")[0].name, "Pétionville");
  assert.deepEqual(searchIndex(index, "ville cap"), [], "all words must match");
  assert.deepEqual(searchIndex(index, "   "), []);
});

test("near, limit and kinds options", () => {
  const near = searchIndex(index, "rue capois", { near: [-72.6, 18.2] });
  assert.equal(near[0].lon, -72.6, "nearer duplicate wins");
  assert.equal(searchIndex(index, "capois", { limit: 1 }).length, 1);
  assert.deepEqual(searchIndex(index, "petionville", { kinds: ["town hall"] }).map((p) => p.kind), ["town hall"]);
});

test("a newer index format is refused with an explanation", () => {
  assert.throws(() => prepareIndex({ ...fixture, schema_version: 3 }), /newer than this library supports/);
  assert.throws(() => prepareIndex({}), /Not a haiti-map search index/);
});

test("createSearch loads once, answers coordinates without loading, and can retry", async () => {
  let calls = 0;
  let fail = true;
  const fakeFetch = async (url) => {
    calls++;
    assert.equal(url, "https://maps.example/search.json");
    if (fail) return { ok: false, status: 503 };
    return { ok: true, json: async () => fixture };
  };
  const searcher = createSearch({ baseUrl: "https://maps.example/", fetch: fakeFetch });
  assert.equal((await searcher.search("18.5, -72.3"))[0].kind, "coordinates");
  assert.equal(calls, 0);
  await assert.rejects(searcher.search("okap"), /503/);
  fail = false;
  assert.equal((await searcher.search("okap"))[0].name, "Cap-Haïtien");
  await searcher.search("petion");
  assert.equal(calls, 2, "one failed and one successful download");
  assert.equal(searcher.ready, true);
});

const built = new URL("../dist/search.json", import.meta.url);
test("real index finds well-known places", { skip: !existsSync(built) && "run npm run build first" }, () => {
  const real = prepareIndex(JSON.parse(readFileSync(built, "utf8")));
  const portAuPrince = [-72.3388, 18.5392];
  assert.match(searchIndex(real, "jacmel", { near: portAuPrince })[0].name, /jacmel/i);
  assert.match(searchIndex(real, "cap haitien")[0].name, /Cap-Haïtien/);
  assert.match(searchIndex(real, "petionville", { near: portAuPrince })[0].name, /Pétion-?ville/i);
});

test("createSearch defaults to the public search.json", async () => {
  let requested;
  const searcher = createSearch({ fetch: async (url) => ((requested = url), { ok: true, json: async () => fixture }) });
  await searcher.load();
  assert.equal(requested, "https://volcygithub.github.io/haiti-map/search.json");
});
