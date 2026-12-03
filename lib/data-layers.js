// Your data on the map: addData() turns points, lines and areas from any source (see data.js)
// into MapLibre layers — points, clusters, heatmap, real-distance ranges, lines, areas —
// with colors that follow the theme, clicks, popups, live refresh and a legend.

import { Popup } from "maplibre-gl";
import { loadData, circlePolygon, featureBounds, classify, escapeHtml, CATEGORY_COLORS, SCALES } from "./data.js";

export const DISPLAY_TYPES = ["auto", "points", "clusters", "heatmap", "range", "lines", "areas"];
const UNDER_LABELS = "water-name-point"; // first label layer of the base map
const FONT = ["Klokantech Noto Sans Regular"];
const AUTO_CLUSTER_ABOVE = 2000;
const POLYGON = ["in", ["geometry-type"], ["literal", ["Polygon", "MultiPolygon"]]];
const LINE = ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]];
const POINT = ["in", ["geometry-type"], ["literal", ["Point", "MultiPoint"]]];

const asNumber = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
};
/** The same color, fully transparent (fading from transparent black would gray the edges). */
const transparent = (color) => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return "rgba(255,255,255,0)";
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  return `rgba(${[0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).join(",")},0)`;
};
const pick = (row, field) => (typeof field === "function" ? field(row) : row?.[field]);

/** Format a number for a legend: 1234.5 → "1 234,5" in French, "1,234.5" in English. */
export function formatNumber(value, lang = "fr") {
  return new Intl.NumberFormat(lang === "ht" ? "fr" : lang, { maximumFractionDigits: Math.abs(value) < 10 ? 2 : 0 }).format(value);
}

/**
 * Colors for a field: numbers get classes on a color scale, text gets distinct colors.
 * @returns {{colorFor(value): string|null, items: {color: string, label: string}[], breaks?: number[], colors: string[]}}
 */
export function colorScale(values, { classes = 5, method = "quantile", colors, format = formatNumber, other = "#9aa0a6" } = {}) {
  const present = values.filter((v) => v !== null && v !== undefined && v !== "");
  const numbers = present.map(asNumber).filter((v) => v !== null);
  if (numbers.length && numbers.length >= present.length * 0.8) {
    const scale = classify(numbers, { classes, method, colors: colors ?? "orange" });
    const min = Math.min(...numbers);
    const whole = numbers.every(Number.isInteger); // counts: "1 – 2", "3 – 4" rather than "2 – 4"
    const items = scale.breaks.map((limit, i) => {
      const from = i === 0 ? min : scale.breaks[i - 1] + (whole ? 1 : 0);
      return { color: scale.colors[i], label: from === limit ? format(limit) : `${format(from)} – ${format(limit)}` };
    });
    return { colorFor: (v) => scale.colorFor(asNumber(v)), items, breaks: scale.breaks, colors: scale.colors };
  }
  // Categories, most common first.
  const counts = new Map();
  for (const v of present) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
  const ordered = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  const fixed = colors && !Array.isArray(colors) && typeof colors === "object" ? colors : null;
  const palette = Array.isArray(colors) ? colors : CATEGORY_COLORS;
  const map = new Map();
  // With your own { value: color } map, values you left out are grouped as "other".
  ordered.forEach((v, i) => map.set(v, fixed ? fixed[v] ?? null : palette[i] ?? null));
  const items = ordered.filter((v) => map.get(v)).map((v) => ({ color: map.get(v), label: v }));
  if (ordered.some((v) => !map.get(v))) items.push({ color: other, label: "…" });
  return { colorFor: (v) => (v == null || v === "" ? null : map.get(String(v)) ?? other), items, colors: items.map((i) => i.color) };
}

// ---------------------------------------------------------------------------------------
// Legend

const LEGEND_CSS = `
.haiti-map-legend{--hm-bg:#fff;--hm-text:#1f2a30;--hm-muted:#66737b;--hm-radius:8px;--hm-font:inherit;
 font:12px/1.4 var(--hm-font);color:var(--hm-text);background:var(--hm-bg);border-radius:var(--hm-radius);box-shadow:0 1px 4px rgb(0 0 0/.18);padding:8px 10px;max-width:220px;max-height:45vh;overflow:auto}
.haiti-map-legend[data-theme=dark]{--hm-bg:#222e33;--hm-text:#e4ebe9;--hm-muted:#9aa8a5}
.haiti-map-legend:empty{display:none}
.haiti-map-legend section+section{margin-top:8px}
.haiti-map-legend h3{font-size:12px;margin:0 0 4px;font-weight:600}
.haiti-map-legend ul{list-style:none;margin:0;padding:0}
.haiti-map-legend li{display:flex;align-items:center;gap:6px}
.haiti-map-legend i{flex:none;width:12px;height:12px;border-radius:3px;border:1px solid rgb(0 0 0/.15)}
.haiti-map-legend i.hm-circle{border-radius:50%}
.haiti-map-legend p{margin:4px 0 0;color:var(--hm-muted)}`;
let legendCss = false;

/** A legend box (MapLibre control). Sections are keyed so each data set or area coloring owns one. */
export class LegendControl {
  constructor({ theme = "light" } = {}) {
    this.theme = theme;
    this.sections = new Map();
  }
  onAdd() {
    if (!legendCss && typeof document !== "undefined") {
      const style = document.createElement("style");
      style.id = "haiti-map-legend-css";
      style.textContent = LEGEND_CSS;
      document.head.prepend(style);
      legendCss = true;
    }
    this.root = document.createElement("div");
    this.root.className = "maplibregl-ctrl haiti-map-legend";
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "Legend");
    this.setTheme(this.theme);
    this.render();
    return this.root;
  }
  onRemove() {
    this.root?.remove();
    this.root = null;
  }
  setTheme(theme) {
    this.theme = theme;
    if (this.root) this.root.dataset.theme = theme === "dark" ? "dark" : "light";
  }
  /** @param {{title?: string, items: {color: string, label: string}[], shape?: "square"|"circle", note?: string, opacity?: number}} section */
  set(key, section) {
    this.sections.set(key, section);
    this.render();
  }
  delete(key) {
    this.sections.delete(key);
    this.render();
  }
  get size() {
    return this.sections.size;
  }
  render() {
    if (!this.root) return;
    this.root.innerHTML = [...this.sections.values()]
      .map(({ title, items, shape, note, opacity }) => {
        const fade = opacity < 1 ? `;opacity:${Number(opacity)}` : "";
        const rows = items
          .map((item) => `<li><i class="hm-${shape ?? "square"}" style="background:${escapeHtml(item.color)}${fade}"></i>${escapeHtml(item.label)}</li>`)
          .join("");
        return `<section>${title ? `<h3>${escapeHtml(title)}</h3>` : ""}<ul>${rows}</ul>${note ? `<p>${escapeHtml(note)}</p>` : ""}</section>`;
      })
      .join("");
  }
}

// ---------------------------------------------------------------------------------------
// Popups

/** The default popup: the row's fields as a table, safely escaped. */
export function rowToHtml(row) {
  const title = row.name ?? row.nom ?? row.title ?? row.titre;
  const cells = Object.entries(row)
    .filter(([key, value]) => !key.startsWith("_") && value !== null && value !== undefined && value !== "" && value !== title)
    .slice(0, 20)
    .map(([key, value]) => {
      const text = typeof value === "object" ? JSON.stringify(value) : value;
      return `<tr><th scope="row">${escapeHtml(key)}</th><td>${escapeHtml(text)}</td></tr>`;
    })
    .join("");
  return `<div class="haiti-map-popup">${title ? `<strong>${escapeHtml(title)}</strong>` : ""}<table>${cells}</table></div>`;
}
const POPUP_CSS = `.haiti-map-popup{font:12px/1.4 system-ui,sans-serif;max-height:40vh;overflow:auto}
.haiti-map-popup strong{display:block;font-size:13px;margin:0 16px 4px 0}
.haiti-map-popup table{border-collapse:collapse}.haiti-map-popup th{text-align:left;font-weight:500;color:#66737b;padding:1px 8px 1px 0;vertical-align:top}
.haiti-map-popup td{padding:1px 0;word-break:break-word}`;
let popupCss = false;

// ---------------------------------------------------------------------------------------
// Data sets

/**
 * Manage data layers on one map. Used by createHaitiMap; exported for custom setups.
 * @param {import("maplibre-gl").Map} map
 * @param {{ready: () => Promise<void>, colors: () => object, theme: () => string, lang: () => string}} context
 */
export function createDataLayers(map, context) {
  const sets = new Map();
  let legend = null;
  let popup = null;
  let listening = false;

  function getLegend(position = "bottom-left") {
    if (!legend) {
      legend = new LegendControl({ theme: context.theme() });
      map.addControl(legend, position);
    }
    return legend;
  }
  function dropLegend(key) {
    if (!legend) return;
    legend.delete(key);
    if (!legend.size) {
      map.removeControl(legend);
      legend = null;
    }
  }

  function chooseDisplay(options, collection) {
    const as = options.as ?? "auto";
    if (!DISPLAY_TYPES.includes(as)) throw new Error(`Unknown display "${as}". Use: ${DISPLAY_TYPES.join(", ")}.`);
    if (as !== "auto") return as;
    const types = new Set(collection.features.map((f) => f.geometry?.type));
    const points = collection.features.filter((f) => /Point/.test(f.geometry?.type ?? "")).length;
    if (types.size === 1 && types.has("Point") && points > AUTO_CLUSTER_ABOVE) return "clusters";
    if ([...types].every((t) => /Polygon/.test(t ?? ""))) return "areas";
    if ([...types].every((t) => /LineString/.test(t ?? ""))) return "lines";
    return "points";
  }

  /** Copy features, keep each original row, and precompute colors, sizes, labels and ranges. */
  function prepare(set, collection) {
    const o = set.options;
    const rows = [];
    const features = [];
    for (const feature of collection.features) {
      if (feature?.geometry) rows.push(feature.properties ?? {});
    }
    let scale = null;
    if (o.colorBy) {
      scale = colorScale(rows.map((row) => pick(row, o.colorBy)), {
        classes: o.classes, method: o.method, colors: o.colors, format: (v) => formatNumber(v, context.lang()),
      });
    }
    let sizeRange = null;
    if (o.sizeBy) {
      const values = rows.map((row) => asNumber(pick(row, o.sizeBy))).filter((v) => v !== null);
      sizeRange = values.length ? [Math.min(...values), Math.max(...values)] : null;
    }
    const [minSize, maxSize] = o.sizeRange ?? [4, 18];
    let weightMax = null;
    if (o.weight) weightMax = Math.max(0, ...rows.map((row) => asNumber(pick(row, o.weight)) ?? 0)) || 1;

    let index = 0;
    for (const feature of collection.features) {
      if (!feature?.geometry) continue;
      const row = rows[index];
      const extra = { _row: index++ };
      if (typeof o.color === "function") extra._color = o.color(row) ?? undefined;
      else if (scale) extra._color = scale.colorFor(pick(row, o.colorBy)) ?? undefined;
      if (sizeRange) {
        const v = asNumber(pick(row, o.sizeBy));
        const t = v === null || sizeRange[1] === sizeRange[0] ? 0.5 : (v - sizeRange[0]) / (sizeRange[1] - sizeRange[0]);
        extra._size = minSize + Math.sqrt(t) * (maxSize - minSize); // area grows with the value
      }
      if (weightMax) extra._weight = Math.max(0, asNumber(pick(row, o.weight)) ?? 0) / weightMax;
      if (o.label) {
        const text = pick(row, o.label);
        if (text !== undefined && text !== null && text !== "") extra._label = String(text);
      }
      const properties = { ...row, ...extra };
      if (set.display === "range" && feature.geometry.type === "Point") {
        const meters = typeof o.radius === "number" ? o.radius : asNumber(pick(row, o.radius ?? 1000));
        if (meters > 0) {
          features.push({ type: "Feature", properties: { ...properties, _range: meters }, geometry: circlePolygon(feature.geometry.coordinates, meters) });
        }
      }
      features.push({ type: "Feature", properties, geometry: feature.geometry });
    }
    set.rows = rows;
    set.count = rows.length;
    set.skipped = collection.skipped ?? 0;
    set.swapped = collection.swapped ?? 0;
    set.bounds = featureBounds(collection);
    set.scale = scale;
    return { type: "FeatureCollection", features };
  }

  function layersFor(set) {
    const o = set.options;
    const t = context.colors();
    const p = `data:${set.id}`;
    const color = typeof o.color === "string" ? o.color : ["coalesce", ["get", "_color"], t.accent];
    const size = ["coalesce", ["get", "_size"], o.size ?? 6];
    const opacity = o.opacity;
    const stroke = { "circle-stroke-color": t.labelHalo, "circle-stroke-width": 1.5 };
    const layers = [];
    const under = (layer) => layers.push({ ...layer, under: true });
    const notCluster = ["!", ["has", "point_count"]];

    if (set.display === "heatmap") {
      const palette = Array.isArray(o.colors) ? o.colors : SCALES[o.colors ?? "red"] ?? SCALES.red;
      const ramp = [0.15, 0.35, 0.55, 0.75, 1].flatMap((stop, i) => [stop, palette[Math.round(((palette.length - 1) * (i + 2)) / 6)]]);
      under({
        id: `${p}:heat`, type: "heatmap", source: p, maxzoom: 15, filter: POINT,
        paint: {
          "heatmap-weight": ["coalesce", ["get", "_weight"], 1],
          // Dense data (thousands of points) would saturate at country zoom: start low.
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 6, o.intensity ?? 0.15, 10, (o.intensity ?? 0.15) * 4, 14, (o.intensity ?? 0.15) * 10],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 6, o.heatRadius?.[0] ?? 5, 10, 12, 14, o.heatRadius?.[1] ?? 28],
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, transparent(palette[0]), ...ramp],
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 12, opacity ?? 0.8, 14.5, 0],
        },
      });
    }
    under({
      id: `${p}:fill`, type: "fill", source: p, filter: POLYGON,
      paint: { "fill-color": color, "fill-opacity": opacity ?? (set.display === "range" ? 0.14 : 0.35) },
    });
    under({
      id: `${p}:line`, type: "line", source: p, filter: ["any", LINE, POLYGON],
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": color,
        "line-width": ["case", POLYGON, set.display === "range" ? 1.5 : 1.2, o.width ?? 3],
        "line-opacity": set.display === "range" ? 0.7 : 0.95,
      },
    });
    if (set.display === "clusters") {
      layers.push({
        id: `${p}:cluster`, type: "circle", source: p, filter: ["has", "point_count"],
        paint: {
          "circle-color": typeof o.color === "string" ? o.color : t.accent,
          "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 100, 24, 1000, 30],
          "circle-opacity": 0.9,
          ...stroke, "circle-stroke-width": 3, "circle-stroke-opacity": 0.6,
        },
      });
      layers.push({
        id: `${p}:count`, type: "symbol", source: p, filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": FONT, "text-size": 12, "text-allow-overlap": true },
        paint: { "text-color": t.labelHalo },
      });
    }
    layers.push({
      id: `${p}:circle`, type: "circle", source: p, filter: ["all", POINT, notCluster],
      ...(set.display === "heatmap" ? { minzoom: 12 } : {}),
      paint: {
        "circle-color": color,
        "circle-radius": set.display === "range" ? Math.min(o.size ?? 4, 6) : size,
        "circle-opacity": set.display === "heatmap" ? ["interpolate", ["linear"], ["zoom"], 12, 0, 14, 0.9] : (opacity ?? 0.9),
        ...stroke,
        ...(set.display === "heatmap" ? { "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0, 14, 1] } : {}),
      },
    });
    if (o.label) {
      layers.push({
        id: `${p}:label`, type: "symbol", source: p, filter: ["all", ["has", "_label"], notCluster, ["!", ["has", "_range"]]],
        layout: {
          "text-field": ["get", "_label"], "text-font": FONT, "text-size": 12, "text-optional": true,
          "text-variable-anchor": ["top", "bottom", "left", "right"], "text-radial-offset": 0.9, "text-max-width": 10,
        },
        paint: { "text-color": t.label, "text-halo-color": t.labelHalo, "text-halo-width": 1.4 },
      });
    }
    return layers;
  }

  const clickableLayers = () =>
    [...sets.values()].flatMap((set) =>
      set.layerIds.filter((id) => /:(fill|line|circle|cluster)$/.test(id) && map.getLayer(id)),
    );

  function listen() {
    if (listening) return;
    listening = true;
    map.on("click", async (event) => {
      const layers = clickableLayers();
      if (!layers.length) return;
      const [feature] = map.queryRenderedFeatures(event.point, { layers });
      if (!feature) return;
      const set = sets.get(feature.layer.id.slice(5, feature.layer.id.lastIndexOf(":")));
      if (!set) return;
      if (feature.properties.cluster) {
        const zoom = await map.getSource(`data:${set.id}`).getClusterExpansionZoom(feature.properties.cluster_id);
        map.easeTo({ center: feature.geometry.coordinates, zoom: Math.min(zoom, 18) });
        return;
      }
      const row = set.rows[feature.properties._row];
      for (const callback of set.callbacks) callback(row, event, feature);
      const { popup: content } = set.options;
      if (!content) return;
      if (!popupCss && typeof document !== "undefined") {
        const style = document.createElement("style");
        style.textContent = POPUP_CSS;
        document.head.prepend(style);
        popupCss = true;
      }
      const html = content === true ? rowToHtml(row) : content(row, feature);
      if (html == null || html === false) return;
      popup?.remove();
      popup = new Popup({ maxWidth: "300px" }).setLngLat(event.lngLat);
      typeof html === "string" ? popup.setHTML(html) : popup.setDOMContent(html);
      popup.addTo(map);
    });
    map.on("mousemove", (event) => {
      const layers = clickableLayers().filter((id) => {
        const set = sets.get(id.slice(5, id.lastIndexOf(":")));
        return set && (set.options.popup || set.callbacks.size || id.endsWith(":cluster"));
      });
      const hit = layers.length && map.queryRenderedFeatures(event.point, { layers }).length;
      map.getCanvas().style.cursor = hit ? "pointer" : "";
    });
  }

  function setLegend(set) {
    const key = `data:${set.id}`;
    const wanted = set.options.legend ?? Boolean(set.options.colorBy);
    if (!wanted || !set.scale) return dropLegend(key);
    const settings = typeof wanted === "object" ? wanted : {};
    getLegend(settings.position).set(key, {
      title: settings.title ?? (typeof set.options.colorBy === "string" ? set.options.colorBy : set.id),
      items: set.scale.items,
      shape: ["points", "clusters", "range", "heatmap"].includes(set.display) ? "circle" : "square",
    });
  }

  function draw(set, collection) {
    const data = prepare(set, collection);
    const source = map.getSource(`data:${set.id}`);
    if (source) source.setData(data);
    else {
      map.addSource(`data:${set.id}`, {
        type: "geojson", data,
        ...(set.display === "clusters" ? { cluster: true, clusterRadius: set.options.clusterRadius ?? 50, clusterMaxZoom: 14 } : {}),
        ...(set.options.attribution ? { attribution: set.options.attribution } : {}),
      });
      const before = map.getLayer(UNDER_LABELS) ? UNDER_LABELS : undefined;
      for (const { under, ...layer } of layersFor(set)) map.addLayer(layer, under ? before : undefined);
      set.layerIds = layersFor(set).map((layer) => layer.id);
    }
    setLegend(set);
    listen();
  }

  function remove(id) {
    const set = sets.get(id);
    if (!set) return false;
    clearInterval(set.timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", set.onVisible);
    sets.delete(id);
    for (const layerId of set.layerIds) if (map.getLayer(layerId)) map.removeLayer(layerId);
    if (map.getSource(`data:${id}`)) map.removeSource(`data:${id}`);
    dropLegend(`data:${id}`);
    popup?.remove();
    return true;
  }

  function handle(set) {
    return {
      id: set.id,
      get display() { return set.display; },
      get count() { return set.count; },
      get skipped() { return set.skipped; },
      get swapped() { return set.swapped; },
      get bounds() { return set.bounds; },
      get rows() { return set.rows; },
      update: (input) => update(set.id, input),
      remove: () => remove(set.id),
    };
  }

  async function update(id, input) {
    const set = sets.get(id);
    if (!set) throw new Error(`No data set "${id}". Add it with addData first.`);
    if (input !== undefined) set.input = input;
    const collection = await loadData(set.input, set.options);
    await context.ready();
    if (sets.get(id) !== set) return handle(set); // removed meanwhile
    draw(set, collection);
    return handle(set);
  }

  async function add(id, input, options = {}) {
    if (typeof id !== "string" || !id || id.includes(":")) throw new Error('addData needs an id like "clinics" (no ":").');
    remove(id);
    const set = { id, input, options, rows: [], count: 0, layerIds: [], callbacks: new Set(), timer: null, onVisible: null };
    sets.set(id, set);
    let collection;
    try {
      collection = await loadData(input, options);
      set.display = chooseDisplay(options, collection);
      await context.ready();
    } catch (error) {
      if (sets.get(id) === set) sets.delete(id);
      throw error;
    }
    if (sets.get(id) !== set) return handle(set);
    draw(set, collection);
    if (options.fit && set.bounds) {
      const [[w, s], [e, n]] = set.bounds;
      map.fitBounds([[w, s], [e, n]], { padding: 40, maxZoom: 15, ...(typeof options.fit === "object" ? options.fit : {}) });
    }
    if (options.refresh > 0) {
      let busy = false;
      const reload = async () => {
        if (busy || (typeof document !== "undefined" && document.hidden)) return;
        busy = true;
        try {
          await update(id);
          options.onRefresh?.(handle(set));
        } catch (error) {
          (options.onError ?? console.warn)(error);
        } finally {
          busy = false;
        }
      };
      set.timer = setInterval(reload, options.refresh * 1000);
      // Catch up as soon as the page is visible again.
      set.onVisible = () => !document.hidden && reload();
      if (typeof document !== "undefined") document.addEventListener("visibilitychange", set.onVisible);
    }
    return handle(set);
  }

  return {
    add,
    update,
    remove,
    get: (id) => (sets.has(id) ? handle(sets.get(id)) : null),
    list: () => [...sets.keys()],
    onClick(id, callback) {
      const set = sets.get(id);
      if (!set) throw new Error(`No data set "${id}". Add it with addData first (and await it).`);
      set.callbacks.add(callback);
      listen();
      return () => set.callbacks.delete(callback);
    },
    /** Colors follow the theme: re-apply paints after setTheme / setColors. */
    retheme() {
      for (const set of sets.values()) {
        for (const layer of layersFor(set)) {
          if (!map.getLayer(layer.id)) continue;
          for (const [name, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, name, value);
        }
      }
      legend?.setTheme(context.theme());
    },
    legend: { set: (key, section, position) => getLegend(position).set(key, section), delete: dropLegend },
    removeAll() {
      for (const id of [...sets.keys()]) remove(id);
    },
  };
}
