import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const built = new URL("../dist/areas.json", import.meta.url);

test("areas.json has every level with clean names and parents", { skip: !existsSync(built) && "run npm run build first" }, () => {
  const data = JSON.parse(readFileSync(built, "utf8"));
  assert.equal(data.haiti_map.schema_version, 1);
  const areas = data.features.filter((f) => !f.properties.label);
  const labels = data.features.filter((f) => f.properties.label);
  const count = (level) => areas.filter((f) => f.properties.level === level).length;
  assert.equal(count("department"), 10);
  assert.equal(count("arrondissement"), 42);
  assert.equal(count("commune"), 140);
  assert.equal(labels.length, areas.length, "one label point per area");

  const names = (level) => areas.filter((f) => f.properties.level === level).map((f) => f.properties.name);
  assert.deepEqual(names("department").sort(), ["Artibonite", "Centre", "Grand'Anse", "Nippes", "Nord", "Nord-Est", "Nord-Ouest", "Ouest", "Sud", "Sud-Est"]);
  for (const name of ["Cap-Haïtien", "Jérémie", "Gonaïves", "Anse-à-Veau", "Pétionville", "Delmas"])
    assert.ok(names("commune").includes(name), `commune ${name}`);
  assert.ok(!names("arrondissement").some((n) => /^arrondissement/i.test(n)), "prefix removed");

  const jacmel = areas.find((f) => f.properties.id === "commune:jacmel").properties;
  assert.equal(jacmel.department, "Sud-Est");
  assert.equal(jacmel.arrondissement, "Jacmel");
  for (const f of areas.filter((f) => f.properties.level === "commune"))
    assert.ok(f.properties.department && f.properties.arrondissement, `${f.properties.name} has parents`);
  assert.equal(new Set(areas.map((f) => f.properties.id)).size, areas.length, "ids are unique");
});
