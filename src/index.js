import { Map as MapLibreMap, addProtocol } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { createStyle, resolveBaseUrl, setMapLanguage, HAITI_BOUNDS, ARCHIVE_BOUNDS, LANGUAGES } from "./style.js";
import { createSearch } from "./search.js";

export * from "./style.js";
export * from "./search.js";

let protocolRegistered = false;

/** Let MapLibre read pmtiles:// sources. Safe to call more than once. */
export function registerPmtilesProtocol() {
  if (protocolRegistered) return;
  addProtocol("pmtiles", new Protocol().tile);
  protocolRegistered = true;
}

const HIGHLIGHT = "haiti-map-highlight";

/**
 * Create a map of Haiti.
 *
 * @param {string | HTMLElement} container  element or element id
 * @param {object} options
 * @param {string} [options.baseUrl]  where haiti.pmtiles, glyphs/ and search.json are hosted;
 *   defaults to the free public copy (DEFAULT_BASE_URL)
 * @param {"fr"|"ht"|"en"} [options.lang="fr"]  label language
 * Any other option is passed to the MapLibre Map (center, zoom, hash, maxBounds, ...).
 */
export function createHaitiMap(container, { baseUrl, lang = "fr", ...mapOptions } = {}) {
  registerPmtilesProtocol();
  const base = resolveBaseUrl(baseUrl);
  const viewSet = "center" in mapOptions || "bounds" in mapOptions;
  const map = new MapLibreMap({
    container,
    style: createStyle({ baseUrl: base, lang }),
    ...(viewSet ? {} : { bounds: HAITI_BOUNDS }),
    maxBounds: [
      [ARCHIVE_BOUNDS[0] - 1.5, ARCHIVE_BOUNDS[1] - 0.5],
      [ARCHIVE_BOUNDS[2] + 1.5, ARCHIVE_BOUNDS[3] + 1],
    ],
    ...mapOptions,
  });
  const searcher = createSearch({ baseUrl: base });
  let language = lang;

  function whenStyleReady(callback) {
    if (map.isStyleLoaded()) callback();
    else map.once("load", callback);
  }

  whenStyleReady(() => {
    if (map.getSource(HIGHLIGHT)) return;
    map.addSource(HIGHLIGHT, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({
      id: HIGHLIGHT,
      type: "circle",
      source: HIGHLIGHT,
      paint: {
        "circle-radius": 8,
        "circle-color": "#f2b544",
        "circle-stroke-color": "#1c262b",
        "circle-stroke-width": 3,
      },
    });
  });

  return {
    /** The MapLibre map, for anything this wrapper does not cover. */
    map,
    /** Current label language. */
    get language() {
      return language;
    },
    /** Change the label language: "fr", "ht" or "en". */
    setLanguage(next) {
      if (!Object.hasOwn(LANGUAGES, next)) throw new Error(`Unknown language "${next}".`);
      language = next;
      whenStyleReady(() => setMapLanguage(map, next));
    },
    /** Search places offline. Results near the current view rank higher. */
    search(query, options = {}) {
      const center = map.getCenter();
      return searcher.search(query, { near: [center.lng, center.lat], ...options });
    },
    /** Download the search index now instead of on the first search. */
    loadSearch: () => searcher.load(),
    /** Fly to a search result (or any {lon, lat, zoom?}) and mark it. */
    showPlace(place, { zoom, animate = true } = {}) {
      const target = { center: [place.lon, place.lat], zoom: zoom ?? Math.max(place.zoom ?? 14, 12) };
      animate ? map.flyTo(target) : map.jumpTo(target);
      whenStyleReady(() =>
        map.getSource(HIGHLIGHT)?.setData({
          type: "Feature",
          geometry: { type: "Point", coordinates: [place.lon, place.lat] },
          properties: { name: place.name ?? "" },
        }),
      );
    },
    /** Remove the mark left by showPlace. */
    clearPlace() {
      whenStyleReady(() =>
        map.getSource(HIGHLIGHT)?.setData({ type: "FeatureCollection", features: [] }),
      );
    },
    /** Remove the map and free its resources. */
    remove: () => map.remove(),
  };
}
