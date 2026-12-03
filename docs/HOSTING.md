# Hosting the map files

Apps using the package load the map data from `baseUrl`: `haiti.pmtiles` (~70 MB), `glyphs/`, `search.json` (only when searching), `areas.json` (only when areas are used). Any static host works if it supports **HTTP range requests** (PMTiles reads small parts of the big file) and **CORS** (other sites must be allowed to load the files).

## GitHub Pages (default, free)

Build the site, then publish it to the `gh-pages` branch:

```powershell
npm run build
```

```powershell
npm run build:site
```

```powershell
node scripts/deploy-pages.mjs --repo=VolcyGithub/haiti-map --email=<id>+VolcyGithub@users.noreply.github.com
```

The first time only, turn on Pages for the `gh-pages` branch (repository Settings → Pages, or `gh api -X POST repos/VolcyGithub/haiti-map/pages -f "source[branch]=gh-pages" -f "source[path]=/"`).

The site then serves:

| Address | What |
|---|---|
| `https://volcygithub.github.io/haiti-map/` | Demo page |
| `.../haiti.pmtiles`, `.../glyphs/`, `.../search.json`, `.../areas.json` | Map files for `baseUrl` |
| `.../style.json`, `style-dark.json`, `style-gray.json` | Ready-made MapLibre styles for apps that don't use the package |
| `.../version.json` | Package version and OSM data date of what is published |

`build-site.mjs` refuses to build if any file is 100 MB or more (GitHub's limit). `deploy-pages.mjs` replaces the branch with a single commit each time, so the repository does not grow with each data update.

**Limits:** GitHub Pages has a soft limit of about 100 GB of traffic a month. That is roughly 1,000–5,000 people browsing the map a month, depending on how much they zoom around. Fine to start; if an app grows past that, it should host its own copy, or the project moves to Cloudflare R2 (below).

## Cloudflare R2 (when traffic grows)

Free tier: 10 GB storage, no charge for downloads. Upload the contents of `site/` to a public bucket, add a CORS rule allowing `GET` and `HEAD` from any origin with the `Range` header, and use the bucket's public address as `baseUrl`.

## Your own server or an offline device

Copy `site/` anywhere and serve it with any web server that supports range requests (nginx, Caddy, Apache, or `node scripts/serve.mjs` from this repo). On a laptop or a local network with no internet, this is the whole map.
