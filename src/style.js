// Builds the MapLibre style from three choices: a color theme (plus your overrides), what to
// show, and the label language. The same builder updates a live map, so changing theme,
// layers or language never removes layers an app added itself.
import { resolveColors } from "./themes.js";

export { THEMES, resolveColors, COLOR_SHORTHANDS } from "./themes.js";

/** The free public copy of the map files (GitHub Pages). Used when no baseUrl is given. */
export const DEFAULT_BASE_URL = "https://volcygithub.github.io/haiti-map";

/** Haiti's extent, [[west, south], [east, north]]. Use it as the initial `bounds`. */
export const HAITI_BOUNDS = [
  [-74.5, 17.95],
  [-71.6, 20.1],
];

/** The whole tile archive (Haiti and the Dominican Republic): [west, south, east, north]. */
export const ARCHIVE_BOUNDS = [-74.82529, 16.99901, -68.05482, 21.45307];

/** Label languages. Each falls back through the list when a place has no name in it. */
export const LANGUAGES = {
  fr: ["name:fr", "name:latin", "name"],
  ht: ["name:ht", "name:fr", "name:latin", "name"],
  en: ["name:en", "name_en", "name:latin", "name"],
};

/** Boundary lines in the tiles, by OSM admin_level. Lines only: no names or areas. */
export const BOUNDARY_LEVELS = { country: 2, department: 4, arrondissement: 5, commune: 6, section: 8 };

/** Named areas from areas.json: filled, labelled, clickable, colorable. */
export const AREA_LEVELS = ["department", "arrondissement", "commune"];

/** Point-of-interest categories and the OSM classes in each. Everything else is "other". */
export const POI_CATEGORIES = {
  health: ["hospital", "pharmacy", "doctors", "dentist", "clinic", "veterinary"],
  education: ["school", "college", "university", "kindergarten", "library"],
  food: ["restaurant", "fast_food", "cafe", "bar", "bakery", "ice_cream", "beer", "pub"],
  shop: ["shop", "grocery", "clothing_store", "alcohol_shop", "butcher", "hairdresser", "hardware",
    "furniture", "mobile_phone", "electronics", "jewelry", "shoe", "books", "florist", "convenience",
    "supermarket", "marketplace", "laundry", "car_repair"],
  transport: ["bus", "fuel", "parking", "car", "railway", "ferry_terminal", "airport", "aerialway", "harbor", "bicycle"],
  worship: ["place_of_worship"],
  government: ["town_hall", "police", "post", "fire_station", "prison", "embassy", "office", "courthouse"],
  money: ["bank", "atm", "bureau_de_change"],
  leisure: ["park", "pitch", "sports_centre", "swimming_pool", "garden", "stadium", "playground", "golf"],
  tourism: ["lodging", "attraction", "museum", "art_gallery", "monument", "castle", "information"],
  other: [],
};
const POI_NOISE = ["gate", "lift_gate", "entrance"];

const DEFAULT_SHOW = {
  landcover: true,
  water: true,
  roads: true,
  roadLabels: true,
  buildings: "2d",
  places: true,
  pois: Object.keys(POI_CATEGORIES),
  boundaries: ["country", "department", "commune"],
  areas: [],
  areaLabels: true,
};

/** Ready-made `show` settings. Combine with your own: { preset: "minimal", pois: ["health"] }. */
export const SHOW_PRESETS = {
  full: {},
  // Base map for apps that draw their own data: no clutter.
  minimal: { landcover: false, buildings: false, pois: false, roadLabels: false, boundaries: ["country", "department"] },
  // Administrative map: named areas over a plain background.
  boundaries: {
    landcover: false, roads: false, roadLabels: false, buildings: false, pois: false, places: false,
    boundaries: ["country"], areas: ["department"],
  },
};

const list = (value, all, name) => {
  if (value === true) return [...all];
  if (value === false || value == null) return [];
  if (!Array.isArray(value)) throw new Error(`show.${name} must be true, false or a list.`);
  for (const item of value)
    if (!all.includes(item)) throw new Error(`Unknown show.${name} value "${item}". Use: ${all.join(", ")}.`);
  return [...value];
};

/** Normalize a `show` option (preset name, or object with an optional `preset`). */
export function resolveShow(show = {}) {
  const input = typeof show === "string" ? { preset: show } : { ...show };
  const preset = input.preset ?? "full";
  if (!Object.hasOwn(SHOW_PRESETS, preset))
    throw new Error(`Unknown show preset "${preset}". Use one of: ${Object.keys(SHOW_PRESETS).join(", ")}.`);
  delete input.preset;
  for (const key of Object.keys(input))
    if (!Object.hasOwn(DEFAULT_SHOW, key))
      throw new Error(`Unknown show option "${key}". Use: preset, ${Object.keys(DEFAULT_SHOW).join(", ")}.`);
  const merged = { ...DEFAULT_SHOW, ...SHOW_PRESETS[preset], ...input };
  const buildings = merged.buildings === true ? "2d" : merged.buildings || false;
  if (![false, "2d", "3d"].includes(buildings)) throw new Error('show.buildings must be true, false, "2d" or "3d".');
  return {
    landcover: Boolean(merged.landcover),
    water: Boolean(merged.water),
    roads: Boolean(merged.roads),
    roadLabels: Boolean(merged.roadLabels),
    buildings,
    places: Boolean(merged.places),
    pois: list(merged.pois, Object.keys(POI_CATEGORIES), "pois"),
    boundaries: list(merged.boundaries, Object.keys(BOUNDARY_LEVELS), "boundaries"),
    areas: list(merged.areas, AREA_LEVELS, "areas"),
    areaLabels: Boolean(merged.areaLabels),
  };
}

function checkLanguage(lang) {
  if (!Object.hasOwn(LANGUAGES, lang))
    throw new Error(`Unknown language "${lang}". Use one of: ${Object.keys(LANGUAGES).join(", ")}.`);
}

/** The MapLibre `text-field` expression for a language. */
export function labelExpression(lang = "fr") {
  checkLanguage(lang);
  return ["coalesce", ...LANGUAGES[lang].map((field) => ["get", field])];
}

/** Turn a relative or absolute address into an absolute one, without a trailing slash. */
export function resolveBaseUrl(baseUrl = DEFAULT_BASE_URL) {
  const absolute =
    typeof location !== "undefined" ? new URL(baseUrl, location.href).href : new URL(baseUrl).href;
  return absolute.replace(/\/+$/, "");
}

// ---------------------------------------------------------------------------------------
/** Opacity of areas colored with setAreaColors / colorAreasBy (legends use it too). */
export const AREA_DATA_OPACITY = 0.75;
const FONT = ["Klokantech Noto Sans Regular"];
const zoom = (...stops) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops];
const linear = (...stops) => ["interpolate", ["linear"], ["zoom"], ...stops];
const classIn = (classes) => ["in", ["get", "class"], ["literal", classes]];
const visible = (condition) => (condition ? "visible" : "none");
const MAJOR = ["motorway", "trunk", "primary", "secondary", "tertiary"];
const AREA_SOURCE = "haiti-areas";
const isArea = (level) => ["all", ["==", ["get", "level"], level], ["!", ["has", "label"]]];
const isAreaLabel = (level) => ["all", ["==", ["get", "level"], level], ["has", "label"]];
const highlighted = ["boolean", ["feature-state", "highlight"], false];

function poiFilter(categories) {
  const named = categories.filter((c) => c !== "other").flatMap((c) => POI_CATEGORIES[c]);
  const known = Object.values(POI_CATEGORIES).flat();
  const parts = [classIn(named)];
  if (categories.includes("other")) parts.push(["!", classIn([...known, ...POI_NOISE])]);
  return ["all", ["has", "name"], ["any", ...parts]];
}

function poiColor(c) {
  const match = ["match", ["get", "class"]];
  for (const [category, classes] of Object.entries(POI_CATEGORIES)) {
    if (!classes.length) continue;
    match.push(classes, c[`poi${category[0].toUpperCase()}${category.slice(1)}`]);
  }
  match.push(c.poiOther);
  return match;
}

/**
 * Every layer of the style for these options. Layers keep the same ids whatever the
 * options; what changes is their colors, filters and visibility.
 */
export function createLayers({ theme = "light", colors = {}, show, lang = "fr", highlight = false } = {}) {
  const c = resolveColors(theme, colors);
  const s = resolveShow(show);
  const text = labelExpression(lang);
  const finestArea = AREA_LEVELS.filter((level) => s.areas.includes(level)).at(-1);
  const deeperShown = (level) => AREA_LEVELS.slice(AREA_LEVELS.indexOf(level) + 1).some((l) => s.areas.includes(l));
  const tiles = (id, type, sourceLayer, show, paint, extra = {}) => ({
    id,
    type,
    source: "openmaptiles",
    "source-layer": sourceLayer,
    ...extra,
    layout: { ...extra.layout, visibility: visible(show) },
    paint,
  });
  const halo = { "text-color": c.label, "text-halo-color": c.labelHalo, "text-halo-width": 1.4 };

  const layers = [
    { id: "background", type: "background", paint: { "background-color": c.water } },
    tiles("land", "fill", "land", true, { "fill-color": c.land }),
    tiles("landcover", "fill", "landcover", s.landcover, {
      "fill-color": ["match", ["get", "class"], "wood", c.wood, "farmland", c.farmland, "wetland", c.wetland,
        ["sand", "rock"], c.sand, c.grass],
      "fill-opacity": linear(6, 0.6, 12, 0.9),
    }),
    tiles("landuse", "fill", "landuse", s.landcover, {
      "fill-color": ["match", ["get", "class"],
        ["industrial", "commercial", "retail", "quarry", "railway"], c.industrial,
        ["school", "university", "college", "hospital", "kindergarten", "library"], c.institutional,
        "cemetery", c.cemetery,
        ["pitch", "stadium", "playground", "track", "zoo", "theme_park"], c.park,
        c.residential],
      "fill-opacity": linear(9, 0, 10, 1),
    }, { minzoom: 9, filter: ["!", classIn(["neighbourhood", "suburb", "quarter"])] }),
    tiles("park", "fill", "park", s.landcover, { "fill-color": c.park, "fill-opacity": 0.45 }),
    tiles("water", "fill", "water", s.water, { "fill-color": c.water }),
    tiles("waterway", "line", "waterway", s.water, {
      "line-color": c.waterLine,
      "line-width": zoom(8, ["match", ["get", "class"], "river", 0.8, 0.3], 14, ["match", ["get", "class"], "river", 3, 1.2], 18, 6),
    }, { minzoom: 8, layout: { "line-cap": "round" } }),
    tiles("aeroway-area", "fill", "aeroway", s.roads, { "fill-color": c.aeroway, "fill-opacity": 0.8 },
      { minzoom: 11, filter: ["==", ["geometry-type"], "Polygon"] }),
    tiles("aeroway-line", "line", "aeroway", s.roads, { "line-color": c.aeroway, "line-width": zoom(11, 1, 15, 14, 18, 40) },
      { minzoom: 11, filter: ["all", ["==", ["geometry-type"], "LineString"], classIn(["runway", "taxiway"])] }),
  ];

  // Named area fills sit under roads: only the finest level shown is filled.
  for (const level of AREA_LEVELS)
    layers.push({
      id: `area-fill-${level}`,
      type: "fill",
      source: AREA_SOURCE,
      filter: isArea(level),
      layout: { visibility: visible(level === finestArea) },
      paint: {
        "fill-color": ["coalesce", ["feature-state", "color"], c.areaFill],
        "fill-opacity": ["case", ["to-boolean", ["feature-state", "color"]], AREA_DATA_OPACITY, 0.1],
      },
    });

  layers.push(
    tiles("buildings", "fill", "building", s.buildings === "2d", {
      "fill-color": c.building,
      "fill-outline-color": c.buildingOutline,
      "fill-opacity": linear(13, 0, 14, 1),
    }, { minzoom: 13 }),
    tiles("road-casing-minor", "line", "transportation", s.roads, {
      "line-color": c.roadCasing,
      "line-width": zoom(13, 2, 18, 18),
    }, { minzoom: 13, filter: classIn(["minor", "service"]), layout: { "line-cap": "round", "line-join": "round" } }),
    tiles("road-casing-major", "line", "transportation", s.roads, {
      "line-color": c.roadCasing,
      "line-width": zoom(6, 0.8, 10, 3, 14, 9, 18, 30),
    }, { minzoom: 6, filter: classIn(MAJOR), layout: { "line-cap": "round", "line-join": "round" } }),
    tiles("road-path", "line", "transportation", s.roads, {
      "line-color": c.roadPath,
      "line-width": zoom(13, 0.6, 18, 2.5),
      "line-dasharray": [2, 1.5],
    }, { minzoom: 13, filter: classIn(["path", "track"]) }),
    tiles("road-minor", "line", "transportation", s.roads, {
      "line-color": c.roadMinor,
      "line-width": zoom(12, 0.5, 13, 1, 18, 15),
    }, { minzoom: 12, filter: classIn(["minor", "service"]), layout: { "line-cap": "round", "line-join": "round" } }),
    tiles("road-major", "line", "transportation", s.roads, {
      "line-color": ["match", ["get", "class"], "motorway", c.roadMotorway, "trunk", c.roadTrunk, "primary", c.roadPrimary,
        "secondary", c.roadSecondary, c.roadTertiary],
      "line-width": zoom(6, 0.5, 10, 2, 14, 7, 18, 26),
    }, {
      minzoom: 6,
      filter: classIn(MAJOR),
      layout: {
        "line-cap": "round",
        "line-join": "round",
        "line-sort-key": ["match", ["get", "class"], "motorway", 5, "trunk", 4, "primary", 3, "secondary", 2, 1],
      },
    }),
    tiles("rail", "line", "transportation", s.roads, { "line-color": c.rail, "line-width": 1.2, "line-dasharray": [3, 2] },
      { minzoom: 11, filter: ["==", ["get", "class"], "rail"] }),
    tiles("ferry", "line", "transportation", s.roads, { "line-color": c.ferry, "line-width": 1, "line-dasharray": [4, 3] },
      { minzoom: 8, filter: ["==", ["get", "class"], "ferry"] }),
    tiles("buildings-3d", "fill-extrusion", "building", s.buildings === "3d", {
      "fill-extrusion-color": c.building,
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 3],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": 0.85,
    }, { minzoom: 14 }),
  );

  // Boundary lines from the tiles, finest first so coarser lines draw on top.
  const boundaryStyle = {
    section: [c.boundarySection, zoom(12, 0.5, 16, 1), [1, 2]],
    commune: [c.boundaryCommune, zoom(9, 0.5, 14, 1.4), [4, 2]],
    arrondissement: [c.boundaryArrondissement, zoom(8, 0.7, 14, 1.8), [6, 2]],
    department: [c.boundaryDepartment, zoom(5, 0.8, 12, 2.2), [8, 2, 2, 2]],
    country: [c.boundaryCountry, zoom(4, 1, 12, 3), [1]],
  };
  for (const [name, [color, width, dash]] of Object.entries(boundaryStyle))
    layers.push(tiles(`boundary-${name}`, "line", "boundary", s.boundaries.includes(name), {
      "line-color": color,
      "line-width": width,
      ...(dash.length > 1 && { "line-dasharray": dash }),
    }, {
      filter: ["all", ["==", ["to-number", ["get", "admin_level"]], BOUNDARY_LEVELS[name]], ["!=", ["to-number", ["get", "maritime"], 0], 1]],
      layout: { "line-join": "round" },
    }));

  // Named area outlines and the highlight used by highlightArea().
  for (const level of AREA_LEVELS)
    layers.push({
      id: `area-line-${level}`,
      type: "line",
      source: AREA_SOURCE,
      filter: isArea(level),
      layout: { visibility: visible(s.areas.includes(level)), "line-join": "round" },
      paint: {
        "line-color": c.areaLine,
        "line-width": { department: zoom(5, 1.2, 12, 3), arrondissement: zoom(7, 0.8, 12, 2), commune: zoom(8, 0.5, 13, 1.4) }[level],
        "line-opacity": 0.9,
      },
    });
  layers.push(
    {
      id: "area-highlight-fill",
      type: "fill",
      source: AREA_SOURCE,
      filter: ["!", ["has", "label"]],
      // Hidden until areas are shown or highlightArea() is used, so the areas source (and its
      // attribution) only counts as used when it is.
      layout: { visibility: visible(s.areas.length > 0 || highlight) },
      paint: { "fill-color": c.highlight, "fill-opacity": ["case", highlighted, 0.22, 0] },
    },
    {
      id: "area-highlight-line",
      type: "line",
      source: AREA_SOURCE,
      filter: ["!", ["has", "label"]],
      layout: { visibility: visible(s.areas.length > 0 || highlight), "line-join": "round" },
      paint: { "line-color": c.highlight, "line-width": 2.5, "line-opacity": ["case", highlighted, 1, 0] },
    },
  );

  // Labels.
  layers.push(
    ...["Point", "LineString"].map((geometry) =>
      tiles(`water-name-${geometry === "Point" ? "point" : "line"}`, "symbol", "water_name", s.water && s.places, {
        "text-color": c.waterLabel, "text-halo-color": c.labelHalo, "text-halo-width": 1,
      }, {
        filter: ["==", ["geometry-type"], geometry],
        layout: {
          "text-field": text, "text-font": FONT, "text-size": zoom(8, 10, 14, 13),
          "symbol-placement": geometry === "Point" ? "point" : "line",
          "text-letter-spacing": 0.1, "text-max-width": 7,
        },
      })),
    tiles("road-name", "symbol", "transportation_name", s.roadLabels, {
      "text-color": c.roadLabel, "text-halo-color": c.labelHalo, "text-halo-width": 1.5,
    }, {
      minzoom: 13,
      layout: { "symbol-placement": "line", "text-field": text, "text-font": FONT, "text-size": zoom(13, 10, 18, 14), "text-max-angle": 30, "symbol-spacing": 350 },
    }),
    tiles("poi-dot", "circle", "poi", s.pois.length > 0, {
      "circle-color": poiColor(c),
      "circle-radius": zoom(14, 3, 18, 6),
      "circle-stroke-color": c.labelHalo,
      "circle-stroke-width": 1.2,
    }, { minzoom: 14, filter: poiFilter(s.pois) }),
    tiles("poi-label", "symbol", "poi", s.pois.length > 0, {
      "text-color": poiColor(c), "text-halo-color": c.labelHalo, "text-halo-width": 1.4,
    }, {
      minzoom: 15,
      filter: poiFilter(s.pois),
      layout: {
        "text-field": text, "text-font": FONT, "text-size": 11, "text-anchor": "top",
        "text-offset": [0, 0.7], "text-max-width": 8, "text-optional": true,
        "symbol-sort-key": ["to-number", ["get", "rank"], 100],
      },
    }),
  );

  for (const level of AREA_LEVELS)
    layers.push({
      id: `area-label-${level}`,
      type: "symbol",
      source: AREA_SOURCE,
      filter: isAreaLabel(level),
      minzoom: { department: 0, arrondissement: 7.5, commune: 9 }[level],
      ...(deeperShown(level) && { maxzoom: { department: 9, arrondissement: 10.5, commune: 24 }[level] }),
      layout: {
        visibility: visible(s.areas.includes(level) && s.areaLabels),
        "text-field": ["get", "name"],
        "text-font": FONT,
        "text-size": { department: zoom(6, 11, 10, 16), arrondissement: zoom(8, 11, 12, 14), commune: zoom(9, 10, 13, 13) }[level],
        "text-transform": level === "department" ? "uppercase" : "none",
        "text-letter-spacing": level === "department" ? 0.12 : 0.02,
        "text-max-width": 8,
      },
      paint: { "text-color": c.areaLabel, "text-halo-color": c.labelHalo, "text-halo-width": 1.6 },
    });

  const place = (id, classes, minzoom, size, color) =>
    tiles(id, "symbol", "place", s.places, { ...halo, "text-color": color }, {
      minzoom,
      filter: classIn(classes),
      layout: {
        "text-field": text, "text-font": FONT, "text-size": size, "text-max-width": 8,
        "symbol-sort-key": ["to-number", ["get", "rank"], 100],
      },
    });
  layers.push(
    place("place-hamlet", ["hamlet", "neighbourhood", "quarter", "isolated_dwelling"], 13, zoom(13, 10, 17, 13), c.labelMinor),
    place("place-village", ["village", "suburb"], 11, zoom(11, 10, 15, 14), c.labelMinor),
    place("place-town", ["town"], 9, zoom(9, 11, 14, 16), c.label),
    place("place-city", ["city"], 5, zoom(5, 11, 9, 15, 13, 20), c.label),
    tiles("place-country", "symbol", "place", s.places, { ...halo, "text-color": c.labelMinor }, {
      maxzoom: 8,
      filter: ["==", ["get", "class"], "country"],
      layout: { "text-field": text, "text-font": FONT, "text-size": 14, "text-transform": "uppercase", "text-letter-spacing": 0.25 },
    }),
  );
  return layers;
}

const EMPTY = { type: "FeatureCollection", features: [] };

/**
 * Build a MapLibre style object.
 * @param {object} [options]
 * @param {string} [options.baseUrl]  where haiti.pmtiles, glyphs/ and areas.json are hosted
 *   (relative URLs allowed in a browser). Defaults to the free public copy, DEFAULT_BASE_URL.
 * @param {"fr"|"ht"|"en"} [options.lang="fr"]
 * @param {"light"|"dark"|"gray"} [options.theme="light"]
 * @param {object} [options.colors]  token or shorthand overrides, e.g. { water: "#9cc" }
 * @param {string|object} [options.show]  preset name or layer choices, see resolveShow
 */
export function createStyle({ baseUrl = DEFAULT_BASE_URL, lang = "fr", theme = "light", colors, show } = {}) {
  const base = resolveBaseUrl(baseUrl);
  const areasShown = resolveShow(show).areas.length > 0;
  return {
    version: 8,
    name: `Haiti Map · ${theme}`,
    metadata: { "haiti-map:base": base, "haiti-map:theme": theme },
    center: [-72.9, 18.95],
    zoom: 7,
    glyphs: `${base}/glyphs/{fontstack}/{range}.pbf`,
    sources: {
      openmaptiles: {
        type: "vector",
        url: `pmtiles://${base}/haiti.pmtiles`,
        attribution:
          '<a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap contributors</a> · Natural Earth',
      },
      [AREA_SOURCE]: {
        type: "geojson",
        data: areasShown ? `${base}/areas.json` : EMPTY,
        promoteId: "id",
        attribution:
          'Areas: <a href="https://www.geoboundaries.org/" target="_blank">geoBoundaries</a> (OSM, ODbL; communes FEWS NET, CC BY 4.0)',
      },
    },
    layers: createLayers({ theme, colors, show, lang }),
  };
}

/**
 * Apply theme, colors, show and language to a live map, keeping any layers the app added.
 * Pass the complete current options (not only what changed).
 */
export function applyStyleOptions(map, options) {
  for (const layer of createLayers(options)) {
    if (!map.getLayer(layer.id)) continue;
    for (const [key, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, key, value);
    if (layer.layout?.visibility) map.setLayoutProperty(layer.id, "visibility", layer.layout.visibility);
    if (layer.layout?.["text-field"]) map.setLayoutProperty(layer.id, "text-field", layer.layout["text-field"]);
    if (layer.filter) map.setFilter(layer.id, layer.filter);
    if (layer.type === "symbol" && layer.source === AREA_SOURCE)
      map.setLayerZoomRange(layer.id, layer.minzoom ?? 0, layer.maxzoom ?? 24);
  }
}

/** Set every label layer of a style object to a language. Returns the same object. */
export function applyLanguage(style, lang) {
  const expression = labelExpression(lang);
  for (const layer of style.layers)
    if (layer.type === "symbol" && layer.source !== AREA_SOURCE && layer.layout?.["text-field"])
      layer.layout["text-field"] = structuredClone(expression);
  return style;
}

/** Switch the labels of a live MapLibre map (map tiles only; area names are not translated). */
export function setMapLanguage(map, lang) {
  const expression = labelExpression(lang);
  for (const layer of map.getStyle().layers)
    if (layer.type === "symbol" && layer.source === "openmaptiles" && layer.layout?.["text-field"])
      map.setLayoutProperty(layer.id, "text-field", structuredClone(expression));
}
