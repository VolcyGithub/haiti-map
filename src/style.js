import template from "./style-template.js";

/** Haiti's extent, [[west, south], [east, north]]. Use it as the initial `bounds`. */
export const HAITI_BOUNDS = [
  [-74.5, 17.95],
  [-71.6, 20.1],
];

/** The whole archive (Haiti and the Dominican Republic). */
export const ARCHIVE_BOUNDS = template.metadata["haiti-map:bounds"];

/** Label languages. Each falls back through the list when a place has no name in it. */
export const LANGUAGES = {
  fr: ["name:fr", "name:latin", "name"],
  ht: ["name:ht", "name:fr", "name:latin", "name"],
  en: ["name:en", "name_en", "name:latin", "name"],
};

const PLACEHOLDER = "{{base}}";

/** The free public copy of the map files (GitHub Pages). Used when no baseUrl is given. */
export const DEFAULT_BASE_URL = "https://volcygithub.github.io/haiti-map";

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

/**
 * Build a MapLibre style object.
 * @param {object} options
 * @param {string} [options.baseUrl]  where haiti.pmtiles and glyphs/ are hosted (relative URLs allowed
 *   in a browser). Defaults to the free public copy, DEFAULT_BASE_URL.
 * @param {"fr"|"ht"|"en"} [options.lang="fr"]
 */
export function createStyle({ baseUrl = DEFAULT_BASE_URL, lang = "fr" } = {}) {
  checkLanguage(lang);
  const base = resolveBaseUrl(baseUrl);
  const style = JSON.parse(JSON.stringify(template).split(PLACEHOLDER).join(base));
  return applyLanguage(style, lang);
}

/** Set every label layer of a style object to a language. Returns the same object. */
export function applyLanguage(style, lang) {
  const expression = labelExpression(lang);
  for (const layer of style.layers) {
    if (layer.type === "symbol" && layer.layout?.["text-field"])
      layer.layout["text-field"] = structuredClone(expression);
  }
  return style;
}

/** Switch the labels of a live MapLibre map. */
export function setMapLanguage(map, lang) {
  const expression = labelExpression(lang);
  for (const layer of map.getStyle().layers) {
    if (layer.type === "symbol" && layer.layout?.["text-field"])
      map.setLayoutProperty(layer.id, "text-field", structuredClone(expression));
  }
}
