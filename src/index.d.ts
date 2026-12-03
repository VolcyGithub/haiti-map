import type {
  Map as MapLibreMap,
  MapOptions,
  MapMouseEvent,
  MapGeoJSONFeature,
  ControlPosition,
  FitBoundsOptions,
  StyleSpecification,
  LayerSpecification,
  ExpressionSpecification,
  IControl,
} from "maplibre-gl";

export type Language = "fr" | "ht" | "en";
export type ThemeName = "light" | "dark" | "gray";
export type Bounds = [[number, number], [number, number]];
export type AreaLevel = "department" | "arrondissement" | "commune";
export type BoundaryLevel = "country" | "department" | "arrondissement" | "commune" | "section";
export type PoiCategory =
  | "health" | "education" | "food" | "shop" | "transport" | "worship"
  | "government" | "money" | "leisure" | "tourism" | "other";
export type ShowPreset = "full" | "minimal" | "boundaries";

/** Every color token a theme defines. */
export interface ThemeColors {
  water: string; waterLine: string; waterLabel: string;
  land: string; wood: string; grass: string; farmland: string; wetland: string; sand: string; park: string;
  residential: string; industrial: string; institutional: string; cemetery: string; aeroway: string;
  building: string; buildingOutline: string;
  roadCasing: string; roadMotorway: string; roadTrunk: string; roadPrimary: string; roadSecondary: string;
  roadTertiary: string; roadMinor: string; roadPath: string; rail: string; ferry: string;
  boundaryCountry: string; boundaryDepartment: string; boundaryArrondissement: string;
  boundaryCommune: string; boundarySection: string;
  label: string; labelMinor: string; labelHalo: string; roadLabel: string;
  areaFill: string; areaLine: string; areaLabel: string; highlight: string; accent: string;
  poiHealth: string; poiEducation: string; poiFood: string; poiShop: string; poiTransport: string;
  poiWorship: string; poiGovernment: string; poiMoney: string; poiLeisure: string; poiTourism: string; poiOther: string;
}

/** Overrides: any token, or a shorthand that sets a group of tokens. */
export type ColorOverrides = Partial<ThemeColors> & {
  roads?: string; labels?: string; boundaries?: string; pois?: string; landcover?: string;
};

export interface ShowOptions {
  /** Start from a preset, then apply the other choices. Default "full". */
  preset?: ShowPreset;
  landcover?: boolean;
  water?: boolean;
  roads?: boolean;
  roadLabels?: boolean;
  /** true or "2d": flat buildings; "3d": extruded; false: none. */
  buildings?: boolean | "2d" | "3d";
  /** Town, village and neighbourhood names. */
  places?: boolean;
  /** true: all categories; or a list of categories. */
  pois?: boolean | PoiCategory[];
  /** Boundary lines from the map tiles (no names). Default country, department, commune. */
  boundaries?: boolean | BoundaryLevel[];
  /** Named, fillable, clickable areas. Default none. */
  areas?: boolean | AreaLevel[];
  areaLabels?: boolean;
}

export interface ResolvedShow {
  landcover: boolean; water: boolean; roads: boolean; roadLabels: boolean;
  buildings: false | "2d" | "3d"; places: boolean;
  pois: PoiCategory[]; boundaries: BoundaryLevel[]; areas: AreaLevel[]; areaLabels: boolean;
}

export interface StyleOptions {
  /** Where haiti.pmtiles, glyphs/ and areas.json are hosted. Defaults to DEFAULT_BASE_URL. */
  baseUrl?: string;
  lang?: Language;
  theme?: ThemeName;
  colors?: ColorOverrides;
  show?: ShowPreset | ShowOptions;
}

/** A search result. */
export interface Place {
  name: string;
  alt: string[];
  /** OSM class, e.g. "city", "hospital", "Street / road"; "coordinates" for typed coordinates. */
  kind: string;
  /** "osm", "custom", or "input" for typed coordinates. */
  source: string;
  lon: number;
  lat: number;
  zoom: number;
}

export interface Area {
  /** Stable id, e.g. "commune:jacmel". */
  id: string;
  level: AreaLevel;
  name: string;
  department?: string | null;
  arrondissement?: string | null;
  bounds: Bounds;
}

export interface SearchOptions {
  near?: [number, number];
  limit?: number;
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

export interface SearchControlOptions {
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  placeholder?: string;
  limit?: number;
  onSelect?(place: Place): void;
}

export class SearchControl implements IControl {
  constructor(haiti: HaitiMap, options?: SearchControlOptions & { theme?: ThemeName });
  onAdd(map: MapLibreMap): HTMLElement;
  onRemove(map: MapLibreMap): void;
  setTheme(theme: ThemeName): void;
}

export interface HaitiMapOptions extends Omit<MapOptions, "container" | "style">, StyleOptions {
  /** Add the ready-made search box. Off by default. */
  searchControl?: boolean | SearchControlOptions;
}

// ---- Your data ----

export type DisplayType = "auto" | "points" | "clusters" | "heatmap" | "range" | "lines" | "areas";
export type DataFormat = "geojson" | "json" | "csv" | "gpx" | "kml";
export type Row = Record<string, any>;
export type FeatureCollection = { type: "FeatureCollection"; features: any[] };
/**
 * Anything addData can read: GeoJSON, rows from an API (lat/lon fields found automatically),
 * an object wrapping rows ({ data: [...] }), CSV / GPX / KML / JSON text, a URL,
 * a Promise of any of these, or a (async) function returning one (called again on refresh).
 */
export type DataInput = object | any[] | string | URL | Promise<any> | (() => any);
/** A field name, or a function of the row. */
export type RowValue<T> = string | ((row: Row) => T);
/** A color scale name (light to dark) or your own list of colors. */
export type ScaleName = "orange" | "red" | "blue" | "green" | "purple";

export interface LoadOptions {
  /** Force a format instead of detecting it. */
  format?: DataFormat;
  /** Field names for coordinates when they are not detected. */
  lat?: string;
  lon?: string;
  /** Where the list of rows is in an API response, e.g. "data.items". */
  path?: string;
  fetch?: typeof fetch;
  /** Passed to fetch for URLs: headers, credentials, ... */
  fetchOptions?: RequestInit;
}

export interface LegendOptions {
  title?: string;
  note?: string;
  position?: ControlPosition;
}

export interface AddDataOptions extends LoadOptions {
  /** How to draw it. "auto": points (clusters above 2,000), lines or areas from the geometry. */
  as?: DisplayType;
  /** One color, or a color per row. Default: the theme's accent (follows setTheme). */
  color?: string | ((row: Row) => string | null | undefined);
  /** Color by a field: numbers get classes on a scale, text gets distinct colors. Adds a legend. */
  colorBy?: RowValue<any>;
  /** For colorBy: a scale name or list (numbers), or a list / { value: color } map (categories). */
  colors?: ScaleName | string[] | Record<string, string>;
  classes?: number;
  method?: "quantile" | "equal";
  /** Show a legend (default: true with colorBy). */
  legend?: boolean | LegendOptions;
  /** Point radius in pixels (default 6). */
  size?: number;
  /** Size points by a number field, between sizeRange pixels (default [4, 18]). */
  sizeBy?: RowValue<number>;
  sizeRange?: [number, number];
  /** Range: radius in meters (real distance), as a number, field or function. Default 1000. */
  radius?: number | RowValue<number>;
  /** Heatmap: weight each point by a number field. */
  weight?: RowValue<number>;
  /** Heatmap: strength (default 0.15) and radius in pixels at zoom 6 and 14 (default [5, 28]). */
  intensity?: number;
  heatRadius?: [number, number];
  /** Line width in pixels (default 3). */
  width?: number;
  opacity?: number;
  /** Text next to each point: a field or function. */
  label?: RowValue<string | number>;
  /** Popup on click: true for a table of the row's fields (escaped), or your own HTML / element. */
  popup?: boolean | ((row: Row, feature: MapGeoJSONFeature) => string | HTMLElement | null | false);
  /** Reload every N seconds (paused while the page is hidden). */
  refresh?: number;
  onRefresh?: (data: DataHandle) => void;
  onError?: (error: Error) => void;
  /** Zoom to the data once loaded. */
  fit?: boolean | FitBoundsOptions;
  clusterRadius?: number;
  /** Credit for your data, shown with the map's attribution. */
  attribution?: string;
}

export interface DataHandle {
  readonly id: string;
  readonly display: DisplayType;
  /** Rows drawn. */
  readonly count: number;
  /** Rows without usable coordinates. */
  readonly skipped: number;
  /** Rows whose lat/lon were swapped and fixed. */
  readonly swapped: number;
  readonly bounds: Bounds | null;
  /** The original rows, in order. */
  readonly rows: Row[];
  /** Reload (from the URL or function), or replace the data. */
  update(input?: DataInput): Promise<DataHandle>;
  remove(): boolean;
}

export interface ColorAreasOptions extends Omit<LoadOptions, "lat" | "lon"> {
  /** Field with the area's name or id. Detected if left out. */
  key?: string;
  /** Field (or function) with the value. Detected if left out; with none, rows are counted. */
  value?: RowValue<any> | null;
  /** How rows of the same area combine. Default: sum for numbers, count without a value, first for text. */
  aggregate?: "sum" | "count" | "mean" | "min" | "max" | "first";
  classes?: number;
  method?: "quantile" | "equal";
  colors?: ScaleName | string[] | Record<string, string>;
  legend?: boolean | LegendOptions;
  /** Number format in the legend. */
  formatValue?: (value: number) => string;
  /**
   * Names that are not areas but towns or villages ("Fond des Blancs", "Montrouis") count in the
   * area that contains them, found with the offline place index. Default true; false turns it off.
   */
  places?: boolean;
}

export interface ColorAreasResult {
  /** Areas colored. */
  matched: number;
  /** Names in your data that match no area and no town or village. */
  unknown: string[];
  /** Names found as a town or village, and the area they were counted in. */
  places: Record<string, { place: string; kind: string; lon: number; lat: number; area: string; id: string }>;
  /** Names of places found in several areas, so not counted: name -> those areas. Add the area to your data. */
  ambiguous: Record<string, string[]>;
  key: string;
  value: string | null;
  aggregate: string;
  /** Value per area id. */
  values: Record<string, any>;
  /** Upper limit of each class (numbers), or null for categories. */
  breaks: number[] | null;
  colors: string[];
}

export interface HaitiMap {
  /** The MapLibre map, for anything this wrapper does not cover. */
  readonly map: MapLibreMap;
  readonly language: Language;
  readonly theme: ThemeName;
  readonly show: ResolvedShow;
  setLanguage(lang: Language): void;
  /** Change theme; `colors` replaces earlier overrides. */
  setTheme(theme: ThemeName, colors?: ColorOverrides): void;
  setColors(colors: ColorOverrides): void;
  setShow(show: ShowPreset | ShowOptions): void;

  search(query: string, options?: SearchOptions): Promise<Place[]>;
  loadSearch(): Promise<number>;
  showPlace(place: Pick<Place, "lon" | "lat"> & Partial<Place>, options?: { zoom?: number; animate?: boolean }): void;
  clearPlace(): void;

  /** Download the areas now. Resolves to the number of areas. */
  loadAreas(): Promise<number>;
  getAreas(level: AreaLevel): Promise<Area[]>;
  /** By name (accents and case ignored) or id. Rejects if there is no such area. */
  getArea(level: AreaLevel, nameOrId: string): Promise<Area>;
  highlightArea(level: AreaLevel, nameOrId: string, options?: { fit?: boolean; padding?: number }): Promise<Area>;
  clearHighlight(): void;
  /** Fill areas with colors by name or id; shows that level. Returns how many matched and the names that did not. */
  setAreaColors(level: AreaLevel, colorsByArea: Record<string, string>): Promise<{ colored: number; unknown: string[] }>;
  clearAreaColors(level?: AreaLevel): void;
  /** Called with the clicked area (with `value` after colorAreasBy). Returns a function that stops listening. */
  onAreaClick(callback: (area: Omit<Area, "bounds"> & { value?: any }, event: MapMouseEvent) => void): () => void;
  /** Color areas by your data (choropleth), with a legend. */
  colorAreasBy(level: AreaLevel, input: DataInput, options?: ColorAreasOptions): Promise<ColorAreasResult>;
  /** The area containing a point, or null. */
  getAreaAt(level: AreaLevel, lon: number, lat: number): Promise<Area | null>;
  getAreaAt(level: AreaLevel, point: [number, number]): Promise<Area | null>;

  /** Put your data on the map. The same id replaces earlier data. */
  addData(id: string, input: DataInput, options?: AddDataOptions): Promise<DataHandle>;
  updateData(id: string, input?: DataInput): Promise<DataHandle>;
  removeData(id: string): boolean;
  getData(id: string): DataHandle | null;
  /** Called with the original row when a feature of this data set is clicked. Returns a function that stops listening. */
  onDataClick(id: string, callback: (row: Row, event: MapMouseEvent, feature: MapGeoJSONFeature) => void): () => void;

  addSearchControl(options?: SearchControlOptions): SearchControl;
  removeSearchControl(): void;
  remove(): void;
}

export function createHaitiMap(container: string | HTMLElement, options?: HaitiMapOptions): HaitiMap;
export function registerPmtilesProtocol(): void;

export const DEFAULT_BASE_URL: string;
/** Opacity of areas colored by data. */
export const AREA_DATA_OPACITY: number;
export const HAITI_BOUNDS: Bounds;
export const ARCHIVE_BOUNDS: [number, number, number, number];
export const LANGUAGES: Record<Language, string[]>;
export const THEMES: Record<ThemeName, ThemeColors>;
export const COLOR_SHORTHANDS: string[];
export const BOUNDARY_LEVELS: Record<BoundaryLevel, number>;
export const AREA_LEVELS: AreaLevel[];
export const POI_CATEGORIES: Record<PoiCategory, string[]>;
export const SHOW_PRESETS: Record<ShowPreset, ShowOptions>;

export function resolveColors(theme?: ThemeName, colors?: ColorOverrides): ThemeColors;
export function resolveShow(show?: ShowPreset | ShowOptions): ResolvedShow;
export function labelExpression(lang?: Language): ExpressionSpecification;
export function resolveBaseUrl(baseUrl?: string): string;
export function createStyle(options?: StyleOptions): StyleSpecification;
export function createLayers(options?: Omit<StyleOptions, "baseUrl">): LayerSpecification[];
export function applyStyleOptions(map: MapLibreMap, options: Omit<StyleOptions, "baseUrl">): void;
export function applyLanguage(style: StyleSpecification, lang: Language): StyleSpecification;
export function setMapLanguage(map: MapLibreMap, lang: Language): void;

export function foldText(text: string): string;
export function parseCoordinates(text: string): { lat: number; lon: number } | null;
export function prepareIndex(data: SearchIndexFile): PreparedPlace[];
export function searchIndex(index: PreparedPlace[], query: string, options?: SearchOptions): Place[];
export function createSearch(options?: { baseUrl?: string; url?: string; fetch?: typeof fetch }): Searcher;

// ---- Data helpers (also work without a map: Node, workers) ----

export const DISPLAY_TYPES: DisplayType[];
export const SCALES: Record<ScaleName, string[]>;
export const CATEGORY_COLORS: string[];
export function loadData(input: DataInput, options?: LoadOptions): Promise<FeatureCollection & { skipped: number; swapped: number }>;
export function toFeatureCollection(input: any, options?: Omit<LoadOptions, "fetch" | "fetchOptions">): FeatureCollection & { skipped: number; swapped: number };
export function loadRows(input: DataInput, options?: Omit<LoadOptions, "lat" | "lon">): Promise<Row[]>;
export function rowsToFeatures(rows: Row[], options?: { lat?: string; lon?: string }): FeatureCollection & { skipped: number; swapped: number };
export function detectCoordinateFields(rows: Row[], options?: { lat?: string; lon?: string }): any;
export function parseCsv(text: string): Row[];
export function parseGpx(xml: string): FeatureCollection;
export function parseKml(xml: string): FeatureCollection;
export function sniffFormat(text: string): DataFormat | string;
/** A circle of `radius` meters (real distance) as a GeoJSON Polygon. */
export function circlePolygon(center: [number, number], radius: number, steps?: number): { type: "Polygon"; coordinates: number[][][] };
/** Meters between two [lon, lat] points. */
export function distance(a: [number, number], b: [number, number]): number;
export function featureBounds(collection: { features: any[] }): Bounds | null;
export function pointInGeometry(point: [number, number], geometry: any): boolean;
export function classify(values: number[], options?: { classes?: number; method?: "quantile" | "equal"; colors?: ScaleName | string[] }): {
  breaks: number[]; colors: string[]; colorFor(value: number): string | null;
};
export function colorScale(values: any[], options?: { classes?: number; method?: "quantile" | "equal"; colors?: ScaleName | string[] | Record<string, string>; format?: (n: number) => string }): {
  colorFor(value: any): string | null; items: { color: string; label: string }[]; breaks?: number[]; colors: string[];
};
export function formatNumber(value: number, lang?: Language): string;
export function escapeHtml(value: unknown): string;
export function rowToHtml(row: Row): string;
export class LegendControl implements IControl {
  constructor(options?: { theme?: ThemeName });
  onAdd(): HTMLElement;
  onRemove(): void;
  setTheme(theme: ThemeName): void;
  set(key: string, section: { title?: string; items: { color: string; label: string }[]; shape?: "square" | "circle"; note?: string; opacity?: number }): void;
  delete(key: string): void;
  readonly size: number;
}
export function createDataLayers(map: MapLibreMap, context: {
  ready(): Promise<void>; colors(): ThemeColors; theme(): ThemeName; lang(): Language;
}): any;
