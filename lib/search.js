// Offline place search. No map or DOM needed: works in browsers, workers and Node.
import { DEFAULT_BASE_URL } from "./style.js";

const SUPPORTED_SCHEMA = 2;

/** Lower-case, strip accents and punctuation: "Pétion-Ville" -> "petion ville". */
export function foldText(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const COORDINATES = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

/**
 * Read "latitude, longitude" typed by a person, e.g. "18.54, -72.33".
 * @returns {{lat:number, lon:number} | null}
 */
export function parseCoordinates(text) {
  const match = String(text).match(COORDINATES);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/** Turn the rows of search.json into searchable places. */
export function prepareIndex(data) {
  if (!data || !Array.isArray(data.fields) || !Array.isArray(data.rows))
    throw new Error("Not a haiti-map search index.");
  if (data.schema_version > SUPPORTED_SCHEMA)
    throw new Error(
      `Search index schema ${data.schema_version} is newer than this library supports (${SUPPORTED_SCHEMA}). Update haiti-map.`,
    );
  const at = Object.fromEntries(data.fields.map((field, i) => [field, i]));
  return data.rows.map((row) => {
    const name = row[at.name];
    const alt = at.alt === undefined ? "" : row[at.alt] || "";
    return {
      name,
      alt: alt ? alt.split("|") : [],
      kind: row[at.kind],
      source: at.source === undefined ? "osm" : row[at.source],
      lon: row[at.lon],
      lat: row[at.lat],
      zoom: row[at.zoom],
      _folded: foldText(name),
      _words: ` ${foldText(`${name} ${alt.replaceAll("|", " ")}`)}`,
    };
  });
}

/**
 * Search a prepared index. Every word typed must start a word of the name (or another
 * spelling of it). Exact and prefix matches rank first, then bigger places, then nearer ones.
 * @param {ReturnType<typeof prepareIndex>} index
 * @param {string} query
 * @param {{near?: [number, number], limit?: number, kinds?: string[]}} [options]
 */
export function searchIndex(index, query, { near, limit = 10, kinds } = {}) {
  const folded = foldText(query);
  if (!folded) return [];
  const tokens = folded.split(" ");
  const allowed = kinds ? new Set(kinds) : null;
  const matches = [];
  for (const place of index) {
    if (allowed && !allowed.has(place.kind)) continue;
    if (!tokens.every((token) => place._words.includes(` ${token}`))) continue;
    const rank = place._folded === folded ? 0 : place._folded.startsWith(folded) ? 1 : 2;
    const distance = near ? Math.hypot(place.lon - near[0], place.lat - near[1]) : 0;
    matches.push({ place, score: rank * 100 + place.zoom + distance });
  }
  matches.sort((a, b) => a.score - b.score);
  return matches.slice(0, limit).map(({ place }) => publicPlace(place));
}

function publicPlace({ _folded, _words, ...place }) {
  return place;
}

/**
 * Create a searcher that downloads search.json the first time it is needed.
 * @param {{baseUrl?: string, url?: string, fetch?: typeof fetch}} [options]
 *   `url` is the full address of search.json; otherwise `${baseUrl}/search.json`, with
 *   baseUrl defaulting to the free public copy.
 */
export function createSearch({ baseUrl = DEFAULT_BASE_URL, url, fetch: fetchImpl = globalThis.fetch } = {}) {
  const address = url ?? `${baseUrl.replace(/\/+$/, "")}/search.json`;
  let index = null;
  let loading = null;

  function load() {
    loading ??= (async () => {
      const response = await fetchImpl(address);
      if (!response.ok) throw new Error(`Could not load the search index (${response.status}) from ${address}`);
      index = prepareIndex(await response.json());
      return index.length;
    })().catch((error) => {
      loading = null; // allow a retry, e.g. after the connection comes back
      throw error;
    });
    return loading;
  }

  return {
    /** Download and prepare the index now. Resolves to the number of places. */
    load,
    /** True once the index is ready. */
    get ready() {
      return index !== null;
    },
    /**
     * Search places. Coordinates ("18.54, -72.33") return one result of kind "coordinates"
     * without loading the index.
     */
    async search(query, options = {}) {
      const point = parseCoordinates(query);
      if (point) return [{ name: `${point.lat}, ${point.lon}`, alt: [], kind: "coordinates", source: "input", ...point, zoom: 15 }];
      await load();
      return searchIndex(index, query, options);
    },
  };
}
