import test from "node:test";
import assert from "node:assert/strict";
import {
  toFeatureCollection, loadData, loadRows, parseCsv, parseGpx, parseKml, rowsToFeatures, sniffFormat,
  circlePolygon, distance, featureBounds, pointInGeometry, classify, escapeHtml, SCALES,
} from "../src/data.js";

const coords = (collection) => collection.features.map((f) => f.geometry.coordinates);

test("plain rows from an API: lat/lon field names are detected", () => {
  for (const [latKey, lonKey] of [["lat", "lon"], ["latitude", "longitude"], ["Lat", "Lng"], ["LATITUDE", "LONG"], ["y", "x"]]) {
    const result = toFeatureCollection([{ name: "Jacmel", [latKey]: 18.2342, [lonKey]: -72.5347 }]);
    assert.deepEqual(coords(result), [[-72.5347, 18.2342]], `${latKey}/${lonKey}`);
    assert.equal(result.features[0].properties.name, "Jacmel", "row kept as properties");
  }
});

test("coordinates as strings, nested objects, arrays and text", () => {
  assert.deepEqual(coords(toFeatureCollection([{ lat: "18.54", lon: "-72.33" }])), [[-72.33, 18.54]]);
  assert.deepEqual(coords(toFeatureCollection([{ location: { lat: 18.54, lng: -72.33 } }])), [[-72.33, 18.54]]);
  assert.deepEqual(coords(toFeatureCollection([{ coordinates: [-72.33, 18.54] }])), [[-72.33, 18.54]], "GeoJSON order");
  assert.deepEqual(coords(toFeatureCollection([{ position: "18.54, -72.33" }])), [[-72.33, 18.54]], "typed by a person");
  assert.deepEqual(coords(toFeatureCollection([{ geometry: { type: "Point", coordinates: [-72.33, 18.54] } }])), [[-72.33, 18.54]]);
  assert.deepEqual(coords(toFeatureCollection([{ a: 18.54, b: -72.33 }], { lat: "a", lon: "b" })), [[-72.33, 18.54]], "named fields");
});

test("bad rows are skipped and counted; swapped Haiti coordinates are fixed", () => {
  const result = toFeatureCollection([
    { lat: 18.5, lon: -72.3 },
    { lat: "", lon: -72.3 },
    { lat: "n/a", lon: "n/a" },
    { lat: -72.5, lon: 18.2 }, // swapped
    null,
  ]);
  assert.equal(result.features.length, 2);
  assert.equal(result.skipped, 3);
  assert.equal(result.swapped, 1);
  assert.deepEqual(result.features[1].geometry.coordinates, [-72.5, 18.2]);
  assert.throws(() => toFeatureCollection([{ name: "x", town: "y" }]), /No coordinates found.*Fields seen: name, town/);
});

test("API responses that wrap the list are unwrapped", () => {
  assert.equal(toFeatureCollection({ count: 1, results: [{ lat: 18.5, lon: -72.3 }] }).features.length, 1);
  assert.equal(toFeatureCollection({ data: { items: [{ lat: 18.5, lon: -72.3 }] } }, { path: "data.items" }).features.length, 1);
  assert.throws(() => toFeatureCollection({ a: [{ lat: 1, lon: 1 }], b: [{ lat: 1, lon: 1 }] }), /Pass \{ path/);
});

test("GeoJSON in all its shapes passes through", () => {
  const point = { type: "Point", coordinates: [-72.3, 18.5] };
  const feature = { type: "Feature", properties: { a: 1 }, geometry: point };
  assert.equal(toFeatureCollection(point).features.length, 1);
  assert.equal(toFeatureCollection(feature).features[0].properties.a, 1);
  assert.equal(toFeatureCollection({ type: "FeatureCollection", features: [feature, feature] }).features.length, 2);
  assert.equal(toFeatureCollection([feature]).features.length, 1, "array of features");
  assert.equal(toFeatureCollection(JSON.stringify(feature)).features.length, 1, "as text");
});

test("CSV: separators, quotes, decimal commas, types", () => {
  const rows = parseCsv('name,lat,lon,code\n"Hôpital ""Saint"", Jacmel",18.23,-72.53,007\nDelmas,18.55,-72.30,12\n');
  assert.deepEqual(rows[0], { name: 'Hôpital "Saint", Jacmel', lat: 18.23, lon: -72.53, code: "007" });
  assert.equal(rows[1].code, 12);
  const semicolons = toFeatureCollection("nom;latitude;longitude\r\nJacmel;18,2342;-72,5347\r\n", { format: "csv" });
  assert.deepEqual(coords(semicolons), [[-72.5347, 18.2342]]);
  assert.equal(parseCsv("a\tb\n1\t2")[0].b, 2, "tabs");
  assert.equal(parseCsv('a,b\n"line one\nline two",2')[0].a, "line one\nline two", "newline inside quotes");
  assert.equal(parseCsv("﻿a,b\n1,2")[0].a, 1, "byte order mark from Excel");
});

test("GPX: waypoints, tracks with segments, routes", () => {
  const gpx = `<?xml version="1.0"?><gpx version="1.1"><wpt lat="18.54" lon="-72.33"><name>Départ &amp; arrivée</name><ele>40</ele></wpt>
    <trk><name>Convoi</name><trkseg><trkpt lat="18.54" lon="-72.33"/><trkpt lat="18.50" lon="-72.30"></trkpt></trkseg>
    <trkseg><trkpt lat="18.40" lon="-72.20"/><trkpt lat="18.30" lon="-72.10"/></trkseg></trk>
    <rte><rtept lat='18.2' lon='-72.5'/><rtept lat='18.3' lon='-72.6'/></rte></gpx>`;
  assert.equal(sniffFormat(gpx), "gpx");
  const result = toFeatureCollection(gpx);
  const [waypoint, track, route] = result.features;
  assert.equal(waypoint.properties.name, "Départ & arrivée");
  assert.equal(waypoint.properties.ele, 40);
  assert.equal(track.geometry.type, "MultiLineString");
  assert.equal(track.properties.name, "Convoi");
  assert.equal(route.geometry.type, "LineString");
  assert.deepEqual(parseGpx("<gpx></gpx>").features, []);
});

test("KML: placemarks with data, points, lines, polygons, multi-geometry", () => {
  const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
    <Placemark><name><![CDATA[Clinique <A>]]></name><ExtendedData><Data name="beds"><value>12</value></Data></ExtendedData>
      <Point><coordinates>-72.33,18.54,0</coordinates></Point></Placemark>
    <Placemark><name>Route</name><LineString><coordinates>-72.3,18.5 -72.2,18.4</coordinates></LineString></Placemark>
    <Placemark><name>Zone</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
      -72.4,18.5 -72.3,18.5 -72.3,18.6 -72.4,18.5</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    <Placemark><name>Two</name><MultiGeometry><Point><coordinates>-72,18</coordinates></Point><Point><coordinates>-73,19</coordinates></Point></MultiGeometry></Placemark>
  </Document></kml>`;
  const result = toFeatureCollection(kml);
  assert.deepEqual(result.features.map((f) => f.geometry.type), ["Point", "LineString", "Polygon", "Point", "Point"]);
  assert.equal(result.features[0].properties.name, "Clinique <A>");
  assert.equal(result.features[0].properties.beds, 12);
  assert.equal(result.features[4].properties.name, "Two");
  assert.deepEqual(parseKml("<kml/>").features, []);
});

test("loadData: URLs (format from extension or content), functions, promises; errors are clear", async () => {
  const served = {
    "https://api.example/clinics": JSON.stringify({ data: [{ lat: 18.5, lon: -72.3 }] }),
    "https://api.example/sites.csv": "lat,lon\n18.5,-72.3\n18.6,-72.4",
    "https://api.example/trip": '<gpx><wpt lat="18" lon="-72"/></gpx>',
  };
  const fetch = async (url) =>
    served[url] ? { ok: true, text: async () => served[url] } : { ok: false, status: 404 };
  assert.equal((await loadData("https://api.example/clinics", { fetch })).features.length, 1);
  assert.equal((await loadData("https://api.example/sites.csv", { fetch })).features.length, 2);
  assert.equal((await loadData(new URL("https://api.example/trip"), { fetch })).features.length, 1);
  assert.equal((await loadData(async () => [{ lat: 18.5, lon: -72.3 }])).features.length, 1);
  assert.equal((await loadData(Promise.resolve({ type: "Point", coordinates: [-72, 18] }))).features.length, 1);
  await assert.rejects(loadData("https://api.example/missing", { fetch }), /404/);
  assert.equal((await loadData("lat,lon\n18.5,-72.3")).features.length, 1, "CSV text is not mistaken for a URL");
});

test("loadRows: tables without coordinates, for coloring areas", async () => {
  assert.deepEqual(await loadRows({ Jacmel: 12, Delmas: 40 }), [{ name: "Jacmel", value: 12 }, { name: "Delmas", value: 40 }]);
  assert.deepEqual(await loadRows("commune;cases\nJacmel;3"), [{ commune: "Jacmel", cases: 3 }]);
  assert.deepEqual(await loadRows({ results: [{ commune: "Hinche", n: 1 }] }), [{ commune: "Hinche", n: 1 }]);
  assert.deepEqual(await loadRows(async () => '[{"a":1}]'), [{ a: 1 }]);
  const fetch = async () => ({ ok: true, text: async () => "commune,n\nLimbé,4" });
  assert.deepEqual(await loadRows("https://api.example/data.csv", { fetch }), [{ commune: "Limbé", n: 4 }]);
  const geo = { type: "FeatureCollection", features: [{ type: "Feature", properties: { k: 1 }, geometry: null }] };
  assert.deepEqual(await loadRows(geo), [{ k: 1 }]);
});

test("circles are measured in real meters", () => {
  const center = [-72.3388, 18.5392];
  const circle = circlePolygon(center, 5000);
  assert.equal(circle.coordinates[0].length, 65);
  assert.deepEqual(circle.coordinates[0][0], circle.coordinates[0].at(-1), "closed ring");
  for (const point of circle.coordinates[0]) assert.ok(Math.abs(distance(center, point) - 5000) < 2, "each edge point is 5 km away");
  assert.ok(Math.abs(distance([-72.3388, 18.5392], [-72.5347, 18.2342]) - 39600) < 800, "Port-au-Prince to Jacmel ≈ 40 km");
});

test("bounds and point-in-polygon", () => {
  const square = { type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]], [[0.5, 0.5], [1, 0.5], [1, 1], [0.5, 1], [0.5, 0.5]]] };
  assert.equal(pointInGeometry([1.5, 1.5], square), true);
  assert.equal(pointInGeometry([0.7, 0.7], square), false, "inside the hole");
  assert.equal(pointInGeometry([3, 3], square), false);
  assert.deepEqual(featureBounds({ features: [{ geometry: square }, { geometry: { type: "Point", coordinates: [-1, 5] } }] }), [[-1, 0], [2, 5]]);
  assert.equal(featureBounds({ features: [] }), null);
});

test("classify: quantile and equal classes, palettes, edge cases", () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const quantile = classify(values, { classes: 5 });
  assert.deepEqual(quantile.breaks, [2, 4, 6, 8, 10]);
  assert.equal(quantile.colorFor(1), quantile.colors[0]);
  assert.equal(quantile.colorFor(10), quantile.colors[4]);
  assert.equal(quantile.colors.at(-1), SCALES.orange.at(-1), "darkest color for the top class");
  assert.deepEqual(classify(values, { classes: 2, method: "equal" }).breaks, [5.5, 10]);
  assert.equal(classify([5, 5, 5]).breaks.length, 1, "no empty classes when values repeat");
  assert.deepEqual(classify([]).breaks, []);
  assert.equal(classify(values, { colors: ["#000", "#fff"] }).colors.length, 2, "own colors");
  assert.throws(() => classify(values, { colors: "rainbow" }), /Unknown color scale/);
  assert.throws(() => classify(values, { method: "jenks" }), /Unknown classification method/);
});

test("escapeHtml makes data safe for popups", () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
});
