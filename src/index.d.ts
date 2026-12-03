import type { Map as MapLibreMap, MapOptions, StyleSpecification, ExpressionSpecification } from "maplibre-gl";

export type Language = "fr" | "ht" | "en";
export type Bounds = [[number, number], [number, number]];

/** A search result. */
export interface Place {
  /** Main name (French where OSM has it). */
  name: string;
  /** Other spellings and languages. */
  alt: string[];
  /** OSM class, e.g. "city", "town", "hospital", "school", "Street / road"; "coordinates" for typed coordinates. */
  kind: string;
  /** "osm", "custom" for your own imported data, or "input" for typed coordinates. */
  source: string;
  lon: number;
  lat: number;
  /** Suggested zoom level to show it. */
  zoom: number;
}

export interface SearchOptions {
  /** [lon, lat]; nearer places rank higher. */
  near?: [number, number];
  /** Maximum results (default 10). */
  limit?: number;
  /** Only these kinds. */
  kinds?: string[];
}

export interface Searcher {
  load(): Promise<number>;
  readonly ready: boolean;
  search(query: string, options?: SearchOptions): Promise<Place[]>;
}

export interface SearchIndexFile {
  schema_version: number;
  fields: string[];
  rows: unknown[][];
}

export interface PreparedPlace extends Place {
  _folded: string;
  _words: string;
}

export interface HaitiMapOptions extends Omit<MapOptions, "container" | "style"> {
  /** Where haiti.pmtiles, glyphs/ and search.json are hosted. Relative URLs are allowed in a browser.
   * Defaults to the free public copy, DEFAULT_BASE_URL. */
  baseUrl?: string;
  /** Label language (default "fr"). */
  lang?: Language;
}

export interface HaitiMap {
  /** The MapLibre map, for anything this wrapper does not cover. */
  readonly map: MapLibreMap;
  readonly language: Language;
  setLanguage(lang: Language): void;
  /** Offline search; results near the current view rank higher. */
  search(query: string, options?: SearchOptions): Promise<Place[]>;
  /** Download the search index now instead of on the first search. */
  loadSearch(): Promise<number>;
  showPlace(place: Pick<Place, "lon" | "lat"> & Partial<Place>, options?: { zoom?: number; animate?: boolean }): void;
  clearPlace(): void;
  remove(): void;
}

export function createHaitiMap(container: string | HTMLElement, options?: HaitiMapOptions): HaitiMap;
export const DEFAULT_BASE_URL: string;
export function registerPmtilesProtocol(): void;

export const HAITI_BOUNDS: Bounds;
export const ARCHIVE_BOUNDS: [number, number, number, number];
export const LANGUAGES: Record<Language, string[]>;
export function labelExpression(lang?: Language): ExpressionSpecification;
export function resolveBaseUrl(baseUrl?: string): string;
export function createStyle(options?: { baseUrl?: string; lang?: Language }): StyleSpecification;
export function applyLanguage(style: StyleSpecification, lang: Language): StyleSpecification;
export function setMapLanguage(map: MapLibreMap, lang: Language): void;

export function foldText(text: string): string;
export function parseCoordinates(text: string): { lat: number; lon: number } | null;
export function prepareIndex(data: SearchIndexFile): PreparedPlace[];
export function searchIndex(index: PreparedPlace[], query: string, options?: SearchOptions): Place[];
export function createSearch(options?: { baseUrl?: string; url?: string; fetch?: typeof fetch }): Searcher;
