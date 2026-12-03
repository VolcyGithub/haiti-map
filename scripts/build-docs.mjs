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

const translations = JSON.parse(readFileSync(path.join(source, "code-i18n.json"), "utf8"));

/** The code of examples/<name>.html, with comments and messages in the page's language. */
function exampleCode(name, lang) {
  const file = path.join(source, "examples", `${name}.html`);
  if (!existsSync(file)) throw new Error(`docs: no example "${name}" (${file})`);
  const match = /<script type="module" data-example>([\s\S]*?)<\/script>/.exec(readFileSync(file, "utf8"));
  if (!match) throw new Error(`docs: examples/${name}.html has no <script type="module" data-example>`);
  let code = dedent(match[1]);
  const table = translations[lang];
  if (!table) return code;
  for (const [, comment] of code.matchAll(/\/\/ (.*)/g)) {
    if (!Object.hasOwn(table, comment.trim())) throw new Error(`docs: no ${lang} translation in code-i18n.json for the comment "${comment.trim()}" (examples/${name}.html)`);
  }
  for (const [english, translated] of Object.entries(table)) code = code.split(english).join(translated);
  return code;
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true, filter: (file) => !file.endsWith("code-i18n.json") });

// One page per language: docs/web/index.html (French), ht/index.html (Kreyòl), en/index.html (English).
const pages = ["index.html", "ht/index.html", "en/index.html"].filter((page) => existsSync(path.join(source, page)));
const report = {};
for (const page of pages) {
  let html = readFileSync(path.join(source, page), "utf8");
  const lang = /<html lang="(\w+)"/.exec(html)?.[1] ?? "en";
  let examples = 0;
  html = html.replace(/<pre data-example="([\w-]+)"><\/pre>/g, (_, name) => {
    examples++;
    return `<pre class="code"><code class="language-js">${highlight(exampleCode(name, lang))}</code></pre>`;
  });
  html = html.replace(/<code class="language-js">([\s\S]*?)<\/code>/g, (whole, inner) =>
    inner.includes('<span class="t-') ? whole : `<code class="language-js">${highlight(unescapeHtml(inner))}</code>`,
  );
  // Every screenshot and example the page links to must exist.
  const folder = path.dirname(path.join(target, page));
  for (const [, link] of html.matchAll(/(?:src|href)="((?:\.\.\/)?(?:img|examples)\/[^"#]+)"/g)) {
    if (!existsSync(path.join(folder, link))) throw new Error(`docs: ${page} links to missing ${link}; run npm run docs:screenshots`);
  }
  // Every #anchor must exist on the page.
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  for (const [, anchor] of html.matchAll(/href="#([^"]+)"/g)) {
    if (!ids.has(anchor)) throw new Error(`docs: ${page} links to #${anchor}, which does not exist`);
  }
  writeFileSync(path.join(target, page), html);
  report[page] = { lang, examples };
}
const shots = existsSync(path.join(target, "img")) ? readdirSync(path.join(target, "img")).length : 0;
console.log(JSON.stringify({ docs: target, pages: report, screenshots: shots }));
