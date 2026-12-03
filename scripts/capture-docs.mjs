// Screenshots for the documentation: opens each docs/web/examples/*.html page in headless
// Chrome and saves docs/web/img/<name>.webp once the map has finished loading.
// Needs: npm run build:site, the local server (npm start), and Chrome or Edge.
// Usage: node scripts/capture-docs.mjs [--only=clusters,heatmap] [--server=http://localhost:8080]
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const flag = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const server = flag("server") ?? "http://localhost:8080";
const only = flag("only")?.split(",");
const [width, height] = [1200, 720];
const port = 9333;

const browsers = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const executable = browsers.find((file) => existsSync(file));
if (!executable) throw new Error("No Chrome or Edge found; set CHROME_PATH.");

const names = readdirSync(path.join(root, "docs/web/examples"))
  .filter((file) => file.endsWith(".html"))
  .map((file) => file.slice(0, -5))
  .filter((name) => !only || only.includes(name));
const output = path.join(root, "docs/web/img");
mkdirSync(output, { recursive: true });

const profile = mkdtempSync(path.join(os.tmpdir(), "haiti-map-capture-"));
const chrome = spawn(executable, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--hide-scrollbars", "--no-first-run", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
  `--window-size=${width},${height}`, "about:blank",
], { stdio: "ignore" });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
      if (response.ok) return (await response.json()).webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error("Chrome did not start.");
}

try {
  const socket = new WebSocket(await connect());
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let nextId = 0;
  const pending = new Map();
  const listeners = new Set();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    } else for (const listener of listeners) listener(message);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  await send("Page.enable");
  await send("Network.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

  const results = [];
  for (const name of names) {
    // Wait until the network has been quiet for a while: tiles, fonts, data, search index.
    // (Some requests never report finishing, so quiet time counts, not open requests;
    // data arriving on a long download counts as activity.)
    let lastActivity = Date.now();
    const errors = [];
    const listener = ({ method, params }) => {
      if (method.startsWith("Network.")) {
        if (method === "Network.loadingFailed" && !params.canceled) errors.push(`request failed: ${params.errorText}`);
      } else if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      else return;
      lastActivity = Date.now();
    };
    listeners.add(listener);
    const started = Date.now();
    await send("Page.navigate", { url: `${server}/site/docs/examples/${name}.html` });
    while (Date.now() - started < 60000) {
      await sleep(250);
      if (Date.now() - started > 3000 && Date.now() - lastActivity > 2500) break;
    }
    await sleep(800); // last frame, fades and camera moves
    listeners.delete(listener);
    if (errors.length) throw new Error(`${name}: ${errors.join("; ")}`);
    const { data } = await send("Page.captureScreenshot", { format: "webp", quality: 82 });
    const file = path.join(output, `${name}.webp`);
    writeFileSync(file, Buffer.from(data, "base64"));
    results.push({ name, kb: Math.round(Buffer.from(data, "base64").length / 1024), seconds: Math.round((Date.now() - started) / 1000) });
    console.log(JSON.stringify(results.at(-1)));
  }
  socket.close();
} finally {
  chrome.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
