// Write a ready-made MapLibre style.json for apps that use MapLibre without the package.
// The style comes from the package's own builder (src/style.js), so both always match.
//
// Run: node scripts/build-map-style.mjs style.json --base=URL [--theme=light|dark|gray] [--lang=fr|ht|en] [--show=full|minimal|boundaries]
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { createStyle } from "../src/style.js";

const args = process.argv.slice(2);
const flag = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const output = args.find((arg) => !arg.startsWith("--"));
const base = flag("base");
if (!output || !base)
  throw new Error("Usage: node scripts/build-map-style.mjs style.json --base=URL [--theme=] [--lang=] [--show=]");

const style = createStyle({
  baseUrl: base,
  theme: flag("theme") ?? "light",
  lang: flag("lang") ?? "fr",
  show: flag("show") ?? "full",
});
await mkdir(path.dirname(path.resolve(output)), { recursive: true });
await writeFile(output, JSON.stringify(style, null, 2) + "\n");
console.log(JSON.stringify({ output, base, theme: style.metadata["haiti-map:theme"], layers: style.layers.length }));
