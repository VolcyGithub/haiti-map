import { Map as MapLibreMap, addProtocol } from "maplibre-gl";
import { Protocol } from "pmtiles";
import {
  createStyle,
  applyStyleOptions,
  resolveBaseUrl,
  resolveColors,
  resolveShow,
  HAITI_BOUNDS,
  ARCHIVE_BOUNDS,
  AREA_LEVELS,
  LANGUAGES,
} from "./style.js";
import { createSearch, foldText } from "./search.js";
import { SearchControl } from "./search-control.js";

export * from "./style.js";
export * from "./search.js";
export { SearchControl } from "./search-control.js";

let protocolRegistered = false;

/** Let MapLibre read pmtiles:// sources. Safe to call more than once. */
export function registerPmtilesProtocol() {
  if (protocolRegistered) return;
  addProtocol("pmtiles", new Protocol().tile);
  protocolRegistered = true;
}

const MARKER = "haiti-map-place";
const AREAS = "haiti-areas";
const EMPTY = { type: "FeatureCollection", features: [] };

function boundsOf(geometry) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  const visit = (value) => {
    if (typeof value[0] === "number") {
      west = Math.min(west, value[0]); east = Math.max(east, value[0]);
      south = Math.min(south, value[1]); north = Math.max(north, value[1]);
    } else value.forEach(visit);
  };
  visit(geometry.coordinates);
  return [[west, south], [east, north]];
}

/**
 * Create a map of Haiti.
 *
 * @param {string | HTMLElement} container  element or element id
 * @param {object} [options]
 * @param {string} [options.baseUrl]  where the map files are hosted; defaults to the free public copy
 * @param {"fr"|"ht"|"en"} [options.lang="fr"]  label language
 * @param {"light"|"dark"|"gray"} [options.theme="light"]
 * @param {object} [options.colors]  override theme colors, e.g. { water: "#9cc8e0", roads: "#fff" }
 * @param {string|object} [options.show]  "full" | "minimal" | "boundaries", or layer choices
 * @param {boolean|object} [options.searchControl=false]  add a ready-made search box
 * Any other option is passed to the MapLibre Map (center, zoom, hash, maxBounds, ...).
 */
export function createHaitiMap(
  container,
  { baseUrl, lang = "fr", theme = "light", colors = {}, show, searchControl = false, ...mapOptions } = {},
) {
  registerPmtilesProtocol();
  const base = resolveBaseUrl(baseUrl);
  if (!Object.hasOwn(LANGUAGES, lang)) throw new Error(`Unknown language "${lang}".`);
  const state = { theme, colors, show: resolveShow(show), lang, highlight: false };
  resolveColors(theme, colors); // fail early on a bad theme or color name

  const style = createStyle({ baseUrl: base, ...state });
  style.sources[AREAS].data = EMPTY; // loaded once by loadAreas(), shared with getAreas()
  const viewSet = "center" in mapOptions || "bounds" in mapOptions;
  const map = new MapLibreMap({
    container,
    style,
    ...(viewSet ? {} : { bounds: HAITI_BOUNDS }),
    maxBounds: [
      [ARCHIVE_BOUNDS[0] - 1.5, ARCHIVE_BOUNDS[1] - 0.5],
      [ARCHIVE_BOUNDS[2] + 1.5, ARCHIVE_BOUNDS[3] + 1],
    ],
    ...mapOptions,
  });
  const searcher = createSearch({ baseUrl: base });

  // Run after the first style load. (isStyleLoaded() turns false again while sources reload,
  // and "load" fires only once, so it cannot be used to wait later on.)
  let styleLoaded = false;
  map.once("load", () => (styleLoaded = true));
  function whenStyleReady(callback) {
    if (styleLoaded || map.isStyleLoaded()) callback();
    else map.once("load", callback);
  }
  const accent = () => resolveColors(state.theme, state.colors).accent;

  whenStyleReady(() => {
    if (map.getSource(MARKER)) return;
    map.addSource(MARKER, { type: "geojson", data: EMPTY });
    map.addLayer({
      id: MARKER,
      type: "circle",
      source: MARKER,
      paint: { "circle-radius": 8, "circle-color": accent(), "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 },
    });
  });

  function restyle() {
    whenStyleReady(() => {
      applyStyleOptions(map, state);
      if (map.getLayer(MARKER)) map.setPaintProperty(MARKER, "circle-color", accent());
      if (state.show.areas.length) loadAreas().catch(() => {});
    });
  }

  // ---- areas ----
  let areas = null;
  let areasLoading = null;
  function loadAreas() {
    areasLoading ??= (async () => {
      const response = await fetch(`${base}/areas.json`);
      if (!response.ok) throw new Error(`Could not load areas (${response.status}) from ${base}/areas.json`);
      const data = await response.json();
      areas = data.features.filter((feature) => !feature.properties.label);
      whenStyleReady(() => map.getSource(AREAS).setData(data));
      return areas;
    })().catch((error) => {
      areasLoading = null;
      throw error;
    });
    return areasLoading;
  }
  if (state.show.areas.length) loadAreas().catch((error) => console.error(error));

  const describe = (feature) => ({ ...feature.properties, bounds: boundsOf(feature.geometry) });
  function checkLevel(level) {
    if (!AREA_LEVELS.includes(level)) throw new Error(`Unknown area level "${level}". Use: ${AREA_LEVELS.join(", ")}.`);
  }
  async function findArea(level, nameOrId) {
    checkLevel(level);
    await loadAreas();
    const wanted = foldText(nameOrId);
    const feature = areas.find(
      (f) => f.properties.level === level && (f.properties.id === nameOrId || foldText(f.properties.name) === wanted),
    );
    if (!feature) throw new Error(`No ${level} named "${nameOrId}". See getAreas("${level}").`);
    return feature;
  }
  let highlightedId = null;
  const colored = new Map(); // level -> ids with a color

  function showLevel(level) {
    if (!state.show.areas.includes(level)) {
      state.show = { ...state.show, areas: AREA_LEVELS.filter((l) => l === level || state.show.areas.includes(l)) };
      restyle();
    }
  }

  let control = null;
  const api = {
    /** The MapLibre map, for anything this wrapper does not cover. */
    map,
    /** Current label language. */
    get language() {
      return state.lang;
    },
    /** Current theme name. */
    get theme() {
      return state.theme;
    },
    /** Current layer choices (normalized). */
    get show() {
      return structuredClone(state.show);
    },
    /** Change the label language: "fr", "ht" or "en". */
    setLanguage(next) {
      if (!Object.hasOwn(LANGUAGES, next)) throw new Error(`Unknown language "${next}".`);
      state.lang = next;
      restyle();
    },
    /** Change theme, optionally with color overrides (replacing previous overrides). */
    setTheme(next, colors = {}) {
      resolveColors(next, colors);
      state.theme = next;
      state.colors = colors;
      restyle();
      control?.setTheme(next);
    },
    /** Replace the color overrides on the current theme. */
    setColors(colors = {}) {
      resolveColors(state.theme, colors);
      state.colors = colors;
      restyle();
    },
    /** Change what is shown: a preset name or layer choices (see README). */
    setShow(next) {
      state.show = resolveShow(next);
      restyle();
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
        map.getSource(MARKER)?.setData({
          type: "Feature",
          geometry: { type: "Point", coordinates: [place.lon, place.lat] },
          properties: { name: place.name ?? "" },
        }),
      );
    },
    /** Remove the mark left by showPlace. */
    clearPlace() {
      whenStyleReady(() => map.getSource(MARKER)?.setData(EMPTY));
    },

    /** Download department, arrondissement and commune areas now. */
    loadAreas: () => loadAreas().then((list) => list.length),
    /** All areas of a level: [{ id, level, name, department, arrondissement, bounds }]. */
    async getAreas(level) {
      checkLevel(level);
      await loadAreas();
      return areas.filter((f) => f.properties.level === level).map(describe);
    },
    /** One area by name (accents and case ignored) or id. */
    async getArea(level, nameOrId) {
      return describe(await findArea(level, nameOrId));
    },
    /** Outline an area and zoom to it. Returns the area. */
    async highlightArea(level, nameOrId, { fit = true, padding = 40 } = {}) {
      const feature = await findArea(level, nameOrId);
      await new Promise((resolve) => whenStyleReady(resolve));
      if (highlightedId) map.setFeatureState({ source: AREAS, id: highlightedId }, { highlight: false });
      highlightedId = feature.properties.id;
      map.setFeatureState({ source: AREAS, id: highlightedId }, { highlight: true });
      if (!state.highlight) {
        state.highlight = true;
        restyle();
      }
      const area = describe(feature);
      if (fit) map.fitBounds(area.bounds, { padding });
      return area;
    },
    /** Remove the highlight. */
    clearHighlight() {
      if (highlightedId) map.setFeatureState({ source: AREAS, id: highlightedId }, { highlight: false });
      highlightedId = null;
      if (state.highlight) {
        state.highlight = false;
        restyle();
      }
    },
    /**
     * Fill areas with your own colors, e.g. by data: { "Jacmel": "#c0392b", "commune:delmas": "#2980b9" }.
     * Replaces earlier colors for that level, and shows that level's areas.
     */
    async setAreaColors(level, colorsByArea) {
      checkLevel(level);
      await loadAreas();
      const ids = [];
      const unknown = [];
      for (const [key, color] of Object.entries(colorsByArea)) {
        const wanted = foldText(key);
        const feature = areas.find(
          (f) => f.properties.level === level && (f.properties.id === key || foldText(f.properties.name) === wanted),
        );
        if (feature) ids.push([feature.properties.id, color]);
        else unknown.push(key);
      }
      await new Promise((resolve) => whenStyleReady(resolve));
      for (const id of colored.get(level) ?? []) map.setFeatureState({ source: AREAS, id }, { color: null });
      for (const [id, color] of ids) map.setFeatureState({ source: AREAS, id }, { color });
      colored.set(level, ids.map(([id]) => id));
      showLevel(level);
      return { colored: ids.length, unknown };
    },
    /** Remove colors set with setAreaColors (one level, or all). */
    clearAreaColors(level) {
      for (const [lvl, ids] of colored) {
        if (level && lvl !== level) continue;
        for (const id of ids) map.setFeatureState({ source: AREAS, id }, { color: null });
        colored.delete(lvl);
      }
    },
    /**
     * Call back when someone clicks a shown area (the finest level shown).
     * Returns a function that stops listening.
     */
    onAreaClick(callback) {
      const layers = AREA_LEVELS.map((level) => `area-fill-${level}`);
      const click = (event) => {
        const feature = map.queryRenderedFeatures(event.point, { layers })[0];
        if (feature) callback({ ...feature.properties }, event);
      };
      const move = (event) => {
        map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, { layers }).length ? "pointer" : "";
      };
      map.on("click", click);
      map.on("mousemove", move);
      return () => {
        map.off("click", click);
        map.off("mousemove", move);
        map.getCanvas().style.cursor = "";
      };
    },

    /** Add the ready-made search box (if not added at creation). Returns the control. */
    addSearchControl(options = {}) {
      if (control) return control;
      control = new SearchControl(api, { theme: state.theme, ...options });
      map.addControl(control, options.position ?? "top-left");
      return control;
    },
    /** Remove the search box. */
    removeSearchControl() {
      if (control) map.removeControl(control);
      control = null;
    },
    /** Remove the map and free its resources. */
    remove: () => map.remove(),
  };
  if (searchControl) api.addSearchControl(searchControl === true ? {} : searchControl);
  return api;
}
