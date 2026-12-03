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
  AREA_DATA_OPACITY,
} from "./style.js";
import { createSearch, foldText } from "./search.js";
import { SearchControl } from "./search-control.js";
import { loadRows, pointInGeometry, featureBounds } from "./data.js";
import { createDataLayers, colorScale, formatNumber } from "./data-layers.js";

export * from "./style.js";
export * from "./search.js";
export * from "./data.js";
export { SearchControl } from "./search-control.js";
export { createDataLayers, colorScale, formatNumber, LegendControl, rowToHtml, DISPLAY_TYPES } from "./data-layers.js";

let protocolRegistered = false;

/** Kinds of search places that count as towns and villages, biggest first. */
const SETTLEMENT_KINDS = ["city", "town", "village", "suburb", "quarter", "neighbourhood", "hamlet", "locality"];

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
  // "style.load" is used rather than "load": "load" waits for a first frame, which a tab in the
  // background never draws, so data added there would wait until the tab is shown.
  let styleLoaded = false;
  const waiting = [];
  const markLoaded = () => {
    if (styleLoaded) return;
    styleLoaded = true;
    for (const callback of waiting.splice(0)) callback();
  };
  map.once("style.load", markLoaded);
  map.once("load", markLoaded);
  function whenStyleReady(callback) {
    if (styleLoaded || map.isStyleLoaded()) callback();
    else waiting.push(callback);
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

  const data = createDataLayers(map, {
    ready: () => new Promise((resolve) => whenStyleReady(resolve)),
    colors: () => resolveColors(state.theme, state.colors),
    theme: () => state.theme,
    lang: () => state.lang,
  });

  function restyle() {
    whenStyleReady(() => {
      applyStyleOptions(map, state);
      if (map.getLayer(MARKER)) map.setPaintProperty(MARKER, "circle-color", accent());
      data.retheme();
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
  const areaValues = new Map(); // area id -> value from colorAreasBy
  const areaBounds = new WeakMap();
  function areaAt(level, point) {
    return areas.find((f) => {
      if (f.properties.level !== level) return false;
      let bounds = areaBounds.get(f);
      if (!bounds) areaBounds.set(f, (bounds = featureBounds({ features: [f] })));
      const [[w, s], [e, n]] = bounds;
      return point[0] >= w && point[0] <= e && point[1] >= s && point[1] <= n && pointInGeometry(point, f.geometry);
    });
  }
  function matcher(level) {
    const index = new Map();
    for (const f of areas) {
      if (f.properties.level !== level) continue;
      index.set(f.properties.id, f);
      index.set(foldText(f.properties.name), f);
    }
    return (value) => {
      if (value === null || value === undefined || typeof value === "object") return undefined;
      const text = String(value);
      return index.get(text) ?? index.get(foldText(text)) ?? index.get(foldText(text.replace(/^(commune|arrondissement|d[ée]partement)( de| du| des)?\s+/i, "")));
    };
  }

  /**
   * Find towns and villages by exact name (accents, case and dashes ignored) and the area of
   * `level` each lies in. Returns name -> { place, area } or, when places with that name lie in
   * different areas and none stands out, name -> { areas: [area names] }.
   */
  async function resolvePlaces(names, level) {
    const out = new Map();
    for (const name of names) {
      const wanted = foldText(name);
      if (!wanted) continue;
      const results = await searcher.search(name, { kinds: SETTLEMENT_KINDS, limit: 50 });
      const located = results
        .filter((p) => foldText(p.name) === wanted || p.alt.some((a) => foldText(a) === wanted))
        .map((place) => ({ place, area: areaAt(level, [place.lon, place.lat]) }))
        .filter((c) => c.area);
      if (!located.length) continue;
      const rank = (c) => SETTLEMENT_KINDS.indexOf(c.place.kind);
      if (new Set(located.map((c) => c.area.properties.id)).size === 1) {
        out.set(name, located.sort((a, b) => rank(a) - rank(b))[0]);
        continue;
      }
      // Same name in several areas: one city or town wins over villages and hamlets.
      const big = located.filter((c) => rank(c) <= 1);
      out.set(name, big.length === 1 ? big[0] : { areas: [...new Set(located.map((c) => c.area.properties.name))] });
    }
    return out;
  }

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
      const match = matcher(level);
      for (const [key, color] of Object.entries(colorsByArea)) {
        const feature = match(key);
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
    /** Remove colors set with setAreaColors or colorAreasBy (one level, or all), and their legend. */
    clearAreaColors(level) {
      for (const [lvl, ids] of colored) {
        if (level && lvl !== level) continue;
        for (const id of ids) {
          map.setFeatureState({ source: AREAS, id }, { color: null });
          areaValues.delete(id);
        }
        colored.delete(lvl);
        data.legend.delete(`areas:${lvl}`);
      }
    },
    /**
     * Color areas by your data (a choropleth): rows with an area name and a value, { name: value },
     * CSV, JSON, a URL, a Promise or a function. Fields are detected; several rows per area are
     * added up (or counted when there is no number). Shows a legend.
     * @returns {Promise<{matched, unknown, key, value, values, breaks, colors}>}
     */
    async colorAreasBy(level, input, options = {}) {
      checkLevel(level);
      const { key, value, aggregate, legend = true, format, path, fetch: fetchImpl, fetchOptions } = options;
      const [rows] = await Promise.all([loadRows(input, { format, path, fetch: fetchImpl, fetchOptions }), loadAreas()]);
      if (!rows.length) throw new Error("No rows to color by.");
      const match = matcher(level);
      const fields = [...new Set(rows.slice(0, 50).flatMap((row) => Object.keys(row)))];
      let keyField = key;
      if (!keyField) {
        let best = 0;
        for (const field of fields) {
          const hits = rows.slice(0, 200).filter((row) => match(row[field])).length;
          if (hits > best) [best, keyField] = [hits, field];
        }
        if (!keyField) {
          const examples = areas.filter((f) => f.properties.level === level).slice(0, 3).map((f) => f.properties.name);
          throw new Error(`No field holds ${level} names or ids (like ${examples.join(", ")}). Fields seen: ${fields.join(", ")}. Pass { key: "..." }.`);
        }
      }
      const isNumber = (v) => v !== null && v !== "" && v !== undefined && Number.isFinite(Number(v)) && typeof v !== "boolean";
      let valueField = value;
      if (valueField === undefined) {
        // Coordinates, ids and codes are numbers too, but not values to color by.
        const notValue = /^(lat|latitude|lon|lng|long|longitude|x|y|id|fid|gid|objectid|zoom|.*[_ ]?(id|code|zip))$/i;
        valueField = fields.find(
          (f) => f !== keyField && !notValue.test(f) && rows.filter((r) => isNumber(r[f])).length >= rows.length * 0.8,
        ) ?? null;
      }
      const read = (row) => (typeof valueField === "function" ? valueField(row) : valueField ? row[valueField] : 1);
      const groups = new Map();
      const unknown = new Set();
      const notAreas = new Map(); // name -> rows whose name is not an area
      const add = (feature, row) => {
        const list = groups.get(feature.properties.id) ?? [];
        list.push(read(row));
        groups.set(feature.properties.id, list);
      };
      for (const row of rows) {
        const feature = match(row[keyField]);
        if (feature) add(feature, row);
        else if (row[keyField] !== undefined && row[keyField] !== null && row[keyField] !== "") {
          const name = String(row[keyField]);
          notAreas.set(name, [...(notAreas.get(name) ?? []), row]);
        }
      }
      // A town or village name ("Fond des Blancs") counts in the area that contains it.
      const places = {};
      const ambiguous = {};
      const found = notAreas.size && options.places !== false
        ? await resolvePlaces([...notAreas.keys()], level).catch((error) => {
            console.warn(`haiti-map: could not look up place names (${error.message})`);
            return new Map();
          })
        : new Map();
      for (const [name, list] of notAreas) {
        const result = found.get(name);
        if (result?.area) {
          const { place, area } = result;
          places[name] = { place: place.name, kind: place.kind, lon: place.lon, lat: place.lat, area: area.properties.name, id: area.properties.id };
          for (const row of list) add(area, row);
        } else {
          if (result?.areas) ambiguous[name] = result.areas;
          unknown.add(name);
        }
      }
      const numeric = [...groups.values()].flat().every((v) => v === null || v === undefined || v === "" || isNumber(v));
      const how = aggregate ?? (!valueField ? "count" : numeric ? "sum" : "first");
      const combine = {
        count: (list) => list.length,
        sum: (list) => list.reduce((a, v) => a + (isNumber(v) ? Number(v) : 0), 0),
        mean: (list) => { const n = list.filter(isNumber).map(Number); return n.length ? n.reduce((a, v) => a + v, 0) / n.length : null; },
        min: (list) => Math.min(...list.filter(isNumber).map(Number)),
        max: (list) => Math.max(...list.filter(isNumber).map(Number)),
        first: (list) => list.find((v) => v !== null && v !== undefined && v !== ""),
      }[how];
      if (!combine) throw new Error(`Unknown aggregate "${how}". Use sum, count, mean, min, max or first.`);
      const values = Object.fromEntries([...groups].map(([id, list]) => [id, combine(list)]));
      const scale = colorScale(Object.values(values), {
        classes: options.classes, method: options.method, colors: options.colors,
        format: options.formatValue ?? ((v) => formatNumber(v, state.lang)),
      });
      const colorsById = {};
      for (const [id, v] of Object.entries(values)) {
        const color = scale.colorFor(v);
        if (color) colorsById[id] = color;
      }
      await api.setAreaColors(level, colorsById);
      for (const [id, v] of Object.entries(values)) areaValues.set(id, v);
      if (legend) {
        const settings = typeof legend === "object" ? legend : {};
        const name = typeof valueField === "string" ? valueField : how === "count" ? "count" : "value";
        data.legend.set(`areas:${level}`, {
          title: settings.title ?? name,
          items: scale.items,
          opacity: AREA_DATA_OPACITY, // same look as the colored areas
          note: settings.note ?? `${Object.keys(colorsById).length} / ${areas.filter((f) => f.properties.level === level).length} ${level}s`,
        }, settings.position);
      } else data.legend.delete(`areas:${level}`);
      return {
        matched: Object.keys(colorsById).length,
        unknown: [...unknown],
        places,
        ambiguous,
        key: keyField,
        value: typeof valueField === "string" ? valueField : null,
        aggregate: how,
        values,
        breaks: scale.breaks ?? null,
        colors: scale.colors,
      };
    },
    /** The area of a level containing a point, or null (off the coast, outside Haiti). */
    async getAreaAt(level, lon, lat) {
      checkLevel(level);
      if (Array.isArray(lon)) [lon, lat] = lon;
      await loadAreas();
      const feature = areaAt(level, [Number(lon), Number(lat)]);
      return feature ? describe(feature) : null;
    },

    /**
     * Put your data on the map: GeoJSON, rows from an API, CSV, GPX, KML, a URL, a Promise or a function.
     * as: "auto" | "points" | "clusters" | "heatmap" | "range" | "lines" | "areas". Same id replaces.
     * @returns {Promise<{id, display, count, skipped, swapped, bounds, rows, update, remove}>}
     */
    addData: (id, input, options) => data.add(id, input, options),
    /** Reload a data set (from its URL or function), or replace its data. */
    updateData: (id, input) => data.update(id, input),
    /** Remove a data set and its layers and legend. */
    removeData: (id) => data.remove(id),
    /** A data set added earlier, or null. */
    getData: (id) => data.get(id),
    /** Call back with the original row when someone clicks a feature of this data set. */
    onDataClick: (id, callback) => data.onClick(id, callback),
    /**
     * Call back when someone clicks a shown area (the finest level shown).
     * Returns a function that stops listening.
     */
    onAreaClick(callback) {
      const layers = AREA_LEVELS.map((level) => `area-fill-${level}`);
      const click = (event) => {
        const feature = map.queryRenderedFeatures(event.point, { layers })[0];
        if (!feature) return;
        const area = { ...feature.properties };
        if (areaValues.has(area.id)) area.value = areaValues.get(area.id);
        callback(area, event);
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
    remove: () => {
      data.removeAll();
      map.remove();
    },
  };
  if (searchControl) api.addSearchControl(searchControl === true ? {} : searchControl);
  return api;
}
