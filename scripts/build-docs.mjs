// Build the documentation website into <site>/docs from docs/web:
//  - copies the docs page, runnable examples, example data and screenshots
//  - fills each <pre data-example="name"></pre> with the code of examples/name.html,
//    so the code shown is exactly the code that made the screenshot
//  - highlights JavaScript code blocks at build time (the page needs no script to read)
// Usage: node scripts/build-docs.mjs [site]   (build-site.mjs runs it)
import { readFileSync, writeFileSync, cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.resolve(process.argv[2] ?? path.join(root, "site"));
const source = path.join(root, "docs", "web");
const target = path.join(site, "docs");

const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const unescapeHtml = (text) =>
  text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[name]);

const KEYWORDS = new Set("import from export const let var await async function return if else for of in new true false null undefined typeof".split(" "));
/** Minimal JavaScript highlighter: comments, strings, numbers, keywords, function calls. */
export function highlight(code) {
  const token = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)/g;
  let html = "";
  let last = 0;
  for (const match of code.matchAll(token)) {
    html += escapeHtml(code.slice(last, match.index));
    const [text, comment, string, number, call, word] = match;
    const kind = comment ? "c" : string ? "s" : number ? "n" : call ? (KEYWORDS.has(call) ? "k" : "f") : KEYWORDS.has(word) ? "k" : null;
    html += kind ? `<span class="t-${kind}">${escapeHtml(text)}</span>` : escapeHtml(text);
    last = match.index + text.length;
  }
  return html + escapeHtml(code.slice(last));
}

function dedent(text) {
  const lines = text.replace(/^\n+|\s+$/g, "").split("\n");
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.match(/^ */)[0].length));
  return lines.map((line) => line.slice(indent)).join("\n");
}

function exampleCode(name) {
  const file = path.join(source, "examples", `${name}.html`);
  if (!existsSync(file)) throw new Error(`docs: no example "${name}" (${file})`);
  const match = /<script type="module" data-example>([\s\S]*?)<\/script>/.exec(readFileSync(file, "utf8"));
  if (!match) throw new Error(`docs: examples/${name}.html has no <script type="module" data-example>`);
  return dedent(match[1]);
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });

let page = readFileSync(path.join(source, "index.html"), "utf8");
let examples = 0;
page = page.replace(/<pre data-example="([\w-]+)"><\/pre>/g, (_, name) => {
  examples++;
  return `<pre class="code"><code class="language-js">${highlight(exampleCode(name))}</code></pre>`;
});
page = page.replace(/<code class="language-js">([\s\S]*?)<\/code>/g, (whole, inner) =>
  inner.includes('<span class="t-') ? whole : `<code class="language-js">${highlight(unescapeHtml(inner))}</code>`,
);
// Every screenshot the page shows must exist.
for (const [, src] of page.matchAll(/<img[^>]+src="([^"]+)"/g)) {
  if (!/^https?:/.test(src) && !existsSync(path.join(target, src))) throw new Error(`docs: missing image ${src}; run npm run docs:screenshots`);
}
writeFileSync(path.join(target, "index.html"), page);
const shots = existsSync(path.join(target, "img")) ? readdirSync(path.join(target, "img")).length : 0;
console.log(JSON.stringify({ docs: target, examples, screenshots: shots }));
