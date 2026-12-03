// Turn the data developers actually have into GeoJSON: GeoJSON itself, plain JSON arrays
// from an API, CSV, GPX and KML, from a value, a URL, a Promise or a function.
// No map or DOM needed, so it also works in Node and workers.

const EARTH_RADIUS = 6371008.8; // meters

// ---------------------------------------------------------------------------------------
// Coordinates in plain rows

const LAT_KEYS = ["lat", "latitude", "y", "lat_dd", "latitud"];
const LON_KEYS = ["lon", "lng", "long", "longitude", "x", "lon_dd", "longitud"];
const NESTED_KEYS = ["location", "position", "coords", "coordinates", "point", "geo", "latlng", "geometry"];

const number = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/^(-?\d+),(\d+)$/, "$1.$2"); // "18,54" from ; separated files
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
};

function findKey(row, candidates, wanted) {
  if (wanted) return Object.hasOwn(row, wanted) ? wanted : null;
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const key = keys.find((k) => k.toLowerCase() === candidate);
    if (key) return key;
  }
  return null;
}

/** Work out which fields hold the coordinates, from the first rows. */
export function detectCoordinateFields(rows, { lat, lon } = {}) {
  for (const row of rows.slice(0, 20)) {
    if (!row || typeof row !== "object") continue;
    const latKey = findKey(row, LAT_KEYS, lat);
    const lonKey = findKey(row, LON_KEYS, lon);
    if (latKey && lonKey) return { lat: latKey, lon: lonKey };
    if (!lat && !lon) {
      const nested = findKey(row, NESTED_KEYS);
      if (nested) return { nested };
    }
  }
  return null;
}

function pointFrom(row, fields) {
  if (fields.nested) {
    const value = row[fields.nested];
    if (Array.isArray(value)) return [number(value[0]), number(value[1])]; // GeoJSON order
    if (value && typeof value === "object") {
      if (value.type && value.coordinates) return { geometry: value };
      const lat = number(value[findKey(value, LAT_KEYS)]);
      const lon = number(value[findKey(value, LON_KEYS)]);
      return [lon, lat];
    }
    if (typeof value === "string") {
      const parts = value.split(/[\s,;]+/).map(number); // "18.54, -72.33" as typed by people
      return [parts[1], parts[0]];
    }
    return [null, null];
  }
  return [number(row[fields.lon]), number(row[fields.lat])];
}

/**
 * Plain rows ([{ name, lat, lon }, ...]) to GeoJSON points.
 * Coordinates that look swapped for Haiti (lat around -72, lon around 18) are fixed and counted.
 */
export function rowsToFeatures(rows, { lat, lon } = {}) {
  const result = { type: "FeatureCollection", features: [], skipped: 0, swapped: 0 };
  if (!rows.length) return result;
  const fields = detectCoordinateFields(rows, { lat, lon });
  if (!fields)
    throw new Error(
      `No coordinates found. Name the fields with { lat: "...", lon: "..." }. Fields seen: ${Object.keys(rows[0] ?? {}).join(", ")}`,
    );
  for (const row of rows) {
    if (!row || typeof row !== "object") {
      result.skipped++;
      continue;
    }
    const point = pointFrom(row, fields);
    if (point?.geometry) {
      result.features.push({ type: "Feature", properties: { ...row }, geometry: point.geometry });
      continue;
    }
    let [x, y] = point;
    if (x == null || y == null) {
      result.skipped++;
      continue;
    }
    if (Math.abs(y) > 90 || (y >= -75 && y <= -68 && x >= 17 && x <= 21)) {
      [x, y] = [y, x];
      result.swapped++;
    }
    if (Math.abs(y) > 90 || Math.abs(x) > 180) {
      result.skipped++;
      continue;
    }
    result.features.push({ type: "Feature", properties: { ...row }, geometry: { type: "Point", coordinates: [x, y] } });
  }
  return result;
}

// ---------------------------------------------------------------------------------------
// CSV

const typed = (value) => {
  if (value === "") return value;
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(value)) return Number(value); // keep "007" and ids as text
  if (value === "true" || value === "false") return value === "true";
  return value;
};

/** Parse CSV (comma, semicolon, tab or pipe; quoted fields) into objects keyed by the header. */
export function parseCsv(text) {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.slice(0, clean.search(/\r?\n|$/));
  const delimiter = [",", ";", "\t", "|"]
    .map((d) => [d, firstLine.split(d).length])
    .sort((a, b) => b[1] - a[1])[0][0];
  const records = [];
  let record = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) { record.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && clean[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || record.length) { record.push(field); records.push(record); }
  const [header, ...body] = records.filter((r) => r.some((value) => value.trim() !== ""));
  if (!header) return [];
  const names = header.map((name) => name.trim());
  return body.map((values) => Object.fromEntries(names.map((name, i) => [name, typed((values[i] ?? "").trim())])));
}

// ---------------------------------------------------------------------------------------
// GPX and KML (small, tolerant readers; no XML library needed)

const decode = (text = "") =>
  text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .trim();
const tag = (xml, name) => xml.match(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, "i"))?.[1];
const blocks = (xml, name) =>
  [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, "gi"))].map(
    (m) => ({ attributes: m[1], body: m[2] ?? "" }),
  );
const attribute = (attributes, name) => attributes.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"))?.[1];
const gpxPoint = ({ attributes }) => [Number(attribute(attributes, "lon")), Number(attribute(attributes, "lat"))];
const validPoint = ([x, y]) => Number.isFinite(x) && Number.isFinite(y);

/** GPX: waypoints become points, tracks and routes become lines. */
export function parseGpx(xml) {
  const features = [];
  for (const wpt of blocks(xml, "wpt")) {
    const coordinates = gpxPoint(wpt);
    if (!validPoint(coordinates)) continue;
    const properties = { kind: "waypoint" };
    for (const field of ["name", "desc", "type", "ele", "time"]) {
      const value = tag(wpt.body, field);
      if (value != null) properties[field] = typed(decode(value));
    }
    features.push({ type: "Feature", properties, geometry: { type: "Point", coordinates } });
  }
  for (const [kind, segmentTag, pointTag] of [["track", "trkseg", "trkpt"], ["route", null, "rtept"]]) {
    for (const block of blocks(xml, kind === "track" ? "trk" : "rte")) {
      const segments = (segmentTag ? blocks(block.body, segmentTag) : [block])
        .map((segment) => blocks(segment.body, pointTag).map(gpxPoint).filter(validPoint))
        .filter((line) => line.length >= 2);
      if (!segments.length) continue;
      const name = tag(block.body.replace(new RegExp(`<${pointTag}[\\s\\S]*`, "i"), ""), "name");
      features.push({
        type: "Feature",
        properties: { kind, ...(name != null && { name: decode(name) }) },
        geometry: segments.length === 1 ? { type: "LineString", coordinates: segments[0] } : { type: "MultiLineString", coordinates: segments },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

const kmlCoordinates = (text = "") =>
  text.trim().split(/\s+/).map((tuple) => tuple.split(",").slice(0, 2).map(Number)).filter(validPoint);

/** KML (Google Earth, My Maps): placemarks with points, lines and polygons, and their data. */
export function parseKml(xml) {
  const features = [];
  for (const { body } of blocks(xml, "Placemark")) {
    const properties = {};
    const name = tag(body, "name");
    if (name != null) properties.name = decode(name);
    const description = tag(body, "description");
    if (description != null) properties.description = decode(description);
    for (const data of blocks(body, "Data")) properties[attribute(data.attributes, "name")] = typed(decode(tag(data.body, "value")));
    for (const data of blocks(body, "SimpleData")) properties[attribute(data.attributes, "name")] = typed(decode(data.body));
    const geometries = [];
    for (const point of blocks(body, "Point")) {
      const [coordinates] = kmlCoordinates(tag(point.body, "coordinates"));
      if (coordinates) geometries.push({ type: "Point", coordinates });
    }
    for (const line of blocks(body, "LineString")) {
      const coordinates = kmlCoordinates(tag(line.body, "coordinates"));
      if (coordinates.length >= 2) geometries.push({ type: "LineString", coordinates });
    }
    for (const polygon of blocks(body, "Polygon")) {
      const outer = kmlCoordinates(tag(tag(polygon.body, "outerBoundaryIs") ?? "", "coordinates"));
      const inner = blocks(polygon.body, "innerBoundaryIs").map((b) => kmlCoordinates(tag(b.body, "coordinates")));
      if (outer.length >= 4) geometries.push({ type: "Polygon", coordinates: [outer, ...inner.filter((r) => r.length >= 4)] });
    }
    // A MultiGeometry becomes one feature per part, each with the placemark's data.
    for (const geometry of geometries) features.push({ type: "Feature", properties: { ...properties }, geometry });
  }
  return { type: "FeatureCollection", features };
}

// ---------------------------------------------------------------------------------------
// Any input -> FeatureCollection

const isGeoJson = (value) =>
  value && typeof value === "object" && !Array.isArray(value) &&
  ["FeatureCollection", "Feature", "Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon", "GeometryCollection"].includes(value.type);

function geoJsonToCollection(value) {
  if (value.type === "FeatureCollection") return { type: "FeatureCollection", features: value.features.filter(Boolean) };
  if (value.type === "Feature") return { type: "FeatureCollection", features: [value] };
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: value }] };
}

const getPath = (value, path) => path.split(".").reduce((current, key) => current?.[key], value);

/** API responses often wrap the list: { data: [...] }, { results: [...] }. Find it. */
function unwrapRows(value, path) {
  if (path) {
    const found = getPath(value, path);
    if (!Array.isArray(found) && !isGeoJson(found)) throw new Error(`Nothing usable at path "${path}".`);
    return found;
  }
  if (Array.isArray(value) || isGeoJson(value)) return value;
  const arrays = Object.entries(value).filter(([, v]) => Array.isArray(v) && v.some((item) => item && typeof item === "object"));
  if (arrays.length === 1) return arrays[0][1];
  throw new Error(
    `Could not find the list of rows in this object. Pass { path: "..." }; arrays found: ${arrays.map(([k]) => k).join(", ") || "none"}.`,
  );
}

/** Guess the format of a text: "geojson"/"json", "csv", "gpx" or "kml". */
export function sniffFormat(text) {
  const start = text.trimStart().slice(0, 500).toLowerCase();
  if (start.startsWith("{") || start.startsWith("[")) return "json";
  if (start.startsWith("<")) {
    if (start.includes("<gpx")) return "gpx";
    if (start.includes("<kml")) return "kml";
    return text.includes("<gpx") ? "gpx" : text.includes("<kml") ? "kml" : "xml";
  }
  return "csv";
}

/**
 * Convert data already in hand to GeoJSON.
 * @param {*} input  GeoJSON, array of rows, object wrapping rows, or text (JSON, CSV, GPX, KML)
 * @param {{format?: string, lat?: string, lon?: string, path?: string}} [options]
 * @returns {{type: "FeatureCollection", features: object[], skipped: number, swapped: number}}
 */
export function toFeatureCollection(input, { format, lat, lon, path } = {}) {
  let value = input;
  if (typeof value === "string") {
    const kind = format ?? sniffFormat(value);
    if (kind === "csv") value = parseCsv(value);
    else if (kind === "gpx") return { ...parseGpx(value), skipped: 0, swapped: 0 };
    else if (kind === "kml") return { ...parseKml(value), skipped: 0, swapped: 0 };
    else if (kind === "json" || kind === "geojson") value = JSON.parse(value);
    else throw new Error(`Unknown data format "${kind}". Use geojson, json, csv, gpx or kml.`);
  }
  if (value == null || typeof value !== "object") throw new Error("Data must be GeoJSON, a list of rows, CSV, GPX or KML.");
  value = unwrapRows(value, path);
  if (isGeoJson(value)) return { ...geoJsonToCollection(value), skipped: 0, swapped: 0 };
  if (value.length && isGeoJson(value[0])) return { type: "FeatureCollection", features: value, skipped: 0, swapped: 0 };
  return rowsToFeatures(value, { lat, lon });
}

const looksLikeUrl = (text) =>
  !/[\n\r]/.test(text) && (/^(https?:)?\/\//i.test(text) || /^\.{0,2}\/[^\s]*$/.test(text) || /^[\w./-]+\.(geo)?json(\?.*)?$|^[\w./-]+\.(csv|gpx|kml)(\?.*)?$/i.test(text));

/**
 * Load data from anything: a value, a URL, a Promise, or a (async) function returning one of those.
 * @param {*} input
 * @param {{format?: string, lat?: string, lon?: string, path?: string, fetch?: typeof fetch, fetchOptions?: object}} [options]
 */
export async function loadData(input, options = {}) {
  let value = input;
  if (typeof value === "function") value = await value();
  value = await value;
  if (value instanceof URL || (typeof value === "string" && looksLikeUrl(value))) {
    const fetchImpl = options.fetch ?? globalThis.fetch;
    const url = String(value);
    const response = await fetchImpl(url, options.fetchOptions);
    if (!response.ok) throw new Error(`Could not load data (${response.status}) from ${url}`);
    const text = await response.text();
    const extension = url.split("?")[0].split(".").pop().toLowerCase();
    const format = options.format ?? (["csv", "gpx", "kml"].includes(extension) ? extension : sniffFormat(text));
    return toFeatureCollection(text, { ...options, format });
  }
  return toFeatureCollection(value, options);
}

/**
 * Load a table of rows without coordinates (for colorAreasBy): rows, { name: value } objects,
 * CSV or JSON text, GeoJSON (its properties), a URL, a Promise or a function.
 * @returns {Promise<object[]>}
 */
export async function loadRows(input, { format, path, fetch: fetchImpl = globalThis.fetch, fetchOptions } = {}) {
  let value = input;
  if (typeof value === "function") value = await value();
  value = await value;
  if (value instanceof URL || (typeof value === "string" && looksLikeUrl(value))) {
    const url = String(value);
    const response = await fetchImpl(url, fetchOptions);
    if (!response.ok) throw new Error(`Could not load data (${response.status}) from ${url}`);
    value = await response.text();
    if (!format && url.split("?")[0].toLowerCase().endsWith(".csv")) format = "csv";
  }
  if (typeof value === "string") {
    const kind = format ?? sniffFormat(value);
    if (kind === "csv") return parseCsv(value);
    if (kind !== "json" && kind !== "geojson") throw new Error(`Use CSV or JSON for a table of values, not ${kind}.`);
    value = JSON.parse(value);
  }
  if (value == null || typeof value !== "object") throw new Error("Data must be a list of rows, an object, CSV or JSON.");
  if (!path && !Array.isArray(value) && !isGeoJson(value)) {
    const entries = Object.entries(value);
    // { "Jacmel": 12, "Delmas": 40 } — one value per area
    if (entries.length && entries.every(([, v]) => v === null || typeof v !== "object")) {
      return entries.map(([name, v]) => ({ name, value: v }));
    }
  }
  const rows = unwrapRows(value, path);
  if (isGeoJson(rows)) return geoJsonToCollection(rows).features.map((f) => ({ ...f.properties }));
  return rows.map((row) => (row?.type === "Feature" ? { ...row.properties } : row)).filter((row) => row && typeof row === "object");
}

// ---------------------------------------------------------------------------------------
// Geometry helpers

/** A circle of `radius` meters around [lon, lat], as a polygon (true distance on the ground). */
export function circlePolygon([lon, lat], radius, steps = 64) {
  const angular = radius / EARTH_RADIUS;
  const φ1 = (lat * Math.PI) / 180;
  const λ1 = (lon * Math.PI) / 180;
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (2 * Math.PI * (i % steps)) / steps;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(angular) + Math.cos(φ1) * Math.sin(angular) * Math.cos(bearing));
    const λ2 = λ1 + Math.atan2(Math.sin(bearing) * Math.sin(angular) * Math.cos(φ1), Math.cos(angular) - Math.sin(φ1) * Math.sin(φ2));
    ring.push([Math.round(((λ2 * 180) / Math.PI) * 1e6) / 1e6, Math.round(((φ2 * 180) / Math.PI) * 1e6) / 1e6]);
  }
  return { type: "Polygon", coordinates: [ring] };
}

/** Distance in meters between two [lon, lat] points. */
export function distance([lon1, lat1], [lon2, lat2]) {
  const toRad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * toRad) / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(((lon2 - lon1) * toRad) / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(a));
}

/** [[west, south], [east, north]] of a FeatureCollection, or null when empty. */
export function featureBounds(collection) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  const visit = (value) => {
    if (typeof value[0] === "number") {
      west = Math.min(west, value[0]); east = Math.max(east, value[0]);
      south = Math.min(south, value[1]); north = Math.max(north, value[1]);
    } else value.forEach(visit);
  };
  const visitGeometry = (g) => (g.type === "GeometryCollection" ? g.geometries.forEach(visitGeometry) : visit(g.coordinates));
  for (const feature of collection.features) if (feature.geometry) visitGeometry(feature.geometry);
  return Number.isFinite(west) ? [[west, south], [east, north]] : null;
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

/** True when [lon, lat] lies inside a Polygon or MultiPolygon. */
export function pointInGeometry(point, geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.some((polygon) => inRing(point, polygon[0]) && !polygon.slice(1).some((hole) => inRing(point, hole)));
}

// ---------------------------------------------------------------------------------------
// Color scales

/** Sequential palettes (light to dark), colorblind-safe, from ColorBrewer. */
export const SCALES = {
  orange: ["#fff5eb", "#fee6ce", "#fdd0a2", "#fdae6b", "#fd8d3c", "#e6550d", "#a63603"],
  red: ["#ffffb2", "#fed976", "#feb24c", "#fd8d3c", "#fc4e2a", "#e31a1c", "#b10026"],
  blue: ["#eff3ff", "#c6dbef", "#9ecae1", "#6baed6", "#4292c6", "#2171b5", "#084594"],
  green: ["#edf8e9", "#c7e9c0", "#a1d99b", "#74c476", "#41ab5d", "#238b45", "#005a32"],
  purple: ["#f2f0f7", "#dadaeb", "#bcbddc", "#9e9ac8", "#807dba", "#6a51a3", "#4a1486"],
};

/** Categorical colors for colorBy (distinct, readable on light and dark maps). */
export const CATEGORY_COLORS = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7", "#9c755f", "#bab0ac"];

function sample(palette, count) {
  if (count >= palette.length) return [...palette];
  return Array.from({ length: count }, (_, i) => palette[Math.round(((palette.length - 1) * (i + 1)) / count)]);
}

/**
 * Split numbers into classes and give each a color.
 * @param {number[]} values
 * @param {{classes?: number, method?: "quantile"|"equal", colors?: string[]|string}} [options]
 *   colors: a palette name (orange, red, blue, green, purple) or your own list, light to dark
 * @returns {{breaks: number[], colors: string[], colorFor(value:number): string|null}}
 *   breaks[i] is the upper limit of class i (the last is the maximum)
 */
export function classify(values, { classes = 5, method = "quantile", colors = "orange" } = {}) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return { breaks: [], colors: [], colorFor: () => null };
  const palette = Array.isArray(colors) ? colors : SCALES[colors];
  if (!palette) throw new Error(`Unknown color scale "${colors}". Use: ${Object.keys(SCALES).join(", ")}, or a list of colors.`);
  const count = Math.max(1, Math.min(classes, new Set(sorted).size, Array.isArray(colors) ? colors.length : 7));
  let breaks;
  if (method === "equal") {
    const [min, max] = [sorted[0], sorted.at(-1)];
    breaks = Array.from({ length: count }, (_, i) => (i === count - 1 ? max : min + ((max - min) * (i + 1)) / count));
  } else if (method === "quantile") {
    breaks = Array.from({ length: count }, (_, i) => sorted[Math.min(sorted.length - 1, Math.ceil(((i + 1) * sorted.length) / count) - 1)]);
  } else throw new Error(`Unknown classification method "${method}". Use quantile or equal.`);
  breaks = [...new Set(breaks)];
  const classColors = Array.isArray(colors) && colors.length === breaks.length ? [...colors] : sample(palette, breaks.length);
  return {
    breaks,
    colors: classColors,
    colorFor(value) {
      if (!Number.isFinite(value)) return null;
      const index = breaks.findIndex((limit) => value <= limit);
      return classColors[index === -1 ? breaks.length - 1 : index];
    },
  };
}

/** Escape text for safe use inside popup HTML. */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
