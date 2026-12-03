// Optional ready-made search box (a MapLibre control). Off by default: turn it on with
// createHaitiMap("map", { searchControl: true }) or haiti.addSearchControl({...}).
// Restyle it with CSS variables on .haiti-map-search: --hm-bg, --hm-text, --hm-muted,
// --hm-border, --hm-hover, --hm-accent, --hm-radius, --hm-width, --hm-font.

const CSS = `
.haiti-map-search{--hm-bg:#fff;--hm-text:#1f2a30;--hm-muted:#66737b;--hm-border:#d5dadd;--hm-hover:#f0f3f5;--hm-accent:#e4572e;--hm-radius:8px;--hm-width:300px;--hm-font:inherit;
 width:min(var(--hm-width),calc(100vw - 80px));font:14px/1.35 var(--hm-font);color:var(--hm-text);background:var(--hm-bg);border-radius:var(--hm-radius);box-shadow:0 1px 4px rgb(0 0 0/.18)}
.haiti-map-search[data-theme=dark]{--hm-bg:#222e33;--hm-text:#e4ebe9;--hm-muted:#9aa8a5;--hm-border:#36444a;--hm-hover:#2c3a40;--hm-accent:#f2b544}
.haiti-map-search input{box-sizing:border-box;width:100%;border:1px solid var(--hm-border);border-radius:var(--hm-radius);padding:9px 12px;font:inherit;color:inherit;background:transparent}
.haiti-map-search input:focus{outline:2px solid var(--hm-accent);outline-offset:-1px}
.haiti-map-search ul{list-style:none;margin:0;padding:4px 0;max-height:50vh;overflow:auto;border-top:1px solid var(--hm-border)}
.haiti-map-search ul:empty{display:none}
.haiti-map-search li{padding:7px 12px;cursor:pointer}
.haiti-map-search li[aria-selected=true],.haiti-map-search li:hover{background:var(--hm-hover)}
.haiti-map-search .hm-meta{display:block;font-size:12px;color:var(--hm-muted)}
.haiti-map-search .hm-status{padding:6px 12px;font-size:12px;color:var(--hm-muted)}
.haiti-map-search .hm-status:empty{display:none}`;

let cssAdded = false;
let instances = 0;

const TEXT = {
  fr: { placeholder: "Rechercher un lieu, ou lat, lon", loading: "Chargement de l'index…", none: "Aucun résultat." },
  ht: { placeholder: "Chèche yon kote, oswa lat, lon", loading: "N ap chaje endèks la…", none: "Pa jwenn anyen." },
  en: { placeholder: "Search a place, or lat, lon", loading: "Loading place index…", none: "No match." },
};

export class SearchControl {
  /**
   * @param {object} haiti  the object returned by createHaitiMap
   * @param {object} [options]
   * @param {"light"|"dark"|"gray"} [options.theme]
   * @param {string} [options.placeholder]
   * @param {number} [options.limit=8]
   * @param {(place) => void} [options.onSelect]  called after the map shows the place
   */
  constructor(haiti, { theme = "light", placeholder, limit = 8, onSelect } = {}) {
    this.haiti = haiti;
    this.theme = theme;
    this.placeholder = placeholder;
    this.limit = limit;
    this.onSelect = onSelect;
    this.id = `haiti-map-search-${++instances}`;
  }

  onAdd() {
    if (!cssAdded && typeof document !== "undefined") {
      const style = document.createElement("style");
      style.id = "haiti-map-search-css";
      style.textContent = CSS;
      document.head.prepend(style); // first, so app styles win
      cssAdded = true;
    }
    const text = TEXT[this.haiti.language] ?? TEXT.en;
    const root = (this.root = document.createElement("div"));
    root.className = "maplibregl-ctrl haiti-map-search";
    root.dataset.theme = this.theme === "dark" ? "dark" : "light";
    root.setAttribute("role", "search");
    const input = (this.input = document.createElement("input"));
    input.type = "search";
    input.autocomplete = "off";
    input.placeholder = this.placeholder ?? text.placeholder;
    input.setAttribute("aria-label", input.placeholder);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", `${this.id}-list`);
    const list = (this.list = document.createElement("ul"));
    list.id = `${this.id}-list`;
    list.setAttribute("role", "listbox");
    const status = (this.status = document.createElement("div"));
    status.className = "hm-status";
    status.setAttribute("role", "status");
    root.append(input, list, status);

    this.results = [];
    this.active = -1;
    let latest = 0;
    let loaded = false;
    input.addEventListener("focus", async () => {
      if (loaded) return;
      loaded = true;
      status.textContent = text.loading;
      try {
        await this.haiti.loadSearch();
        status.textContent = "";
      } catch (error) {
        loaded = false;
        status.textContent = error.message;
      }
    });
    input.addEventListener("input", async () => {
      const request = ++latest;
      try {
        const places = await this.haiti.search(input.value, { limit: this.limit });
        if (request !== latest) return;
        this.render(places);
        status.textContent = input.value.trim() && !places.length ? text.none : "";
      } catch (error) {
        status.textContent = error.message;
      }
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") { event.preventDefault(); this.move(1); }
      else if (event.key === "ArrowUp") { event.preventDefault(); this.move(-1); }
      else if (event.key === "Enter" && this.results[this.active]) { event.preventDefault(); this.choose(this.results[this.active]); latest++; }
      else if (event.key === "Escape") this.render([]);
    });
    return root;
  }

  onRemove() {
    this.root?.remove();
    this.root = null;
  }

  /** Follow the map theme ("dark" uses the dark palette, others the light one). */
  setTheme(theme) {
    this.theme = theme;
    if (this.root) this.root.dataset.theme = theme === "dark" ? "dark" : "light";
  }

  render(places) {
    this.results = places;
    this.active = places.length ? 0 : -1;
    this.list.replaceChildren(
      ...places.map((place, i) => {
        const item = document.createElement("li");
        item.id = `${this.id}-${i}`;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(i === this.active));
        item.textContent = place.name;
        const meta = document.createElement("span");
        meta.className = "hm-meta";
        meta.textContent = place.kind;
        item.append(meta);
        item.addEventListener("click", () => this.choose(place));
        return item;
      }),
    );
    this.input.setAttribute("aria-expanded", String(places.length > 0));
    if (this.active >= 0) this.input.setAttribute("aria-activedescendant", `${this.id}-0`);
    else this.input.removeAttribute("aria-activedescendant");
  }

  move(step) {
    if (!this.results.length) return;
    this.active = (this.active + step + this.results.length) % this.results.length;
    [...this.list.children].forEach((item, i) => item.setAttribute("aria-selected", String(i === this.active)));
    this.list.children[this.active].scrollIntoView({ block: "nearest" });
    this.input.setAttribute("aria-activedescendant", `${this.id}-${this.active}`);
  }

  choose(place) {
    this.haiti.showPlace(place);
    this.input.value = place.name;
    this.render([]);
    this.status.textContent = "";
    this.onSelect?.(place);
  }
}
