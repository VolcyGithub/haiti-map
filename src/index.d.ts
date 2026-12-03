import type {
  Map as MapLibreMap,
  MapOptions,
  MapMouseEvent,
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
  /** Called with the clicked area. Returns a function that stops listening. */
  onAreaClick(callback: (area: Omit<Area, "bounds">, event: MapMouseEvent) => void): () => void;

  addSearchControl(options?: SearchControlOptions): SearchControl;
  removeSearchControl(): void;
  remove(): void;
}

export function createHaitiMap(container: string | HTMLElement, options?: HaitiMapOptions): HaitiMap;
export function registerPmtilesProtocol(): void;

export const DEFAULT_BASE_URL: string;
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
