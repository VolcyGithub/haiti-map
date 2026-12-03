// Minimal static server for local development and offline use. Supports HTTP Range
// requests, which PMTiles needs. No dependencies.
// Run: node scripts/serve.mjs [port]   then open http://localhost:8080/demo/
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = await realpath(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
const port = Number(process.argv[2] || process.env.PORT || 8080);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".pbf": "application/x-protobuf",
  ".pmtiles": "application/octet-stream",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
// Only these top-level folders are served.
const allowed = new Set(["demo", "dist", "site", "src", "node_modules"]);

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    let relative = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (relative === "") {
      response.writeHead(302, { Location: "/demo/" });
      return response.end();
    }
    if (relative.endsWith("/") || relative === "demo") relative = path.join(relative, "index.html");
    // Resolve "..", then symlinks, and only then check the file is inside an allowed folder.
    const real = await realpath(path.resolve(root, relative)).catch(() => null);
    const inside = real && path.relative(root, real);
    if (
      !inside ||
      inside.startsWith("..") ||
      path.isAbsolute(inside) ||
      !allowed.has(inside.split(path.sep)[0])
    )
      return send(response, 404, "Not found");
    const info = await stat(real);
    if (!info.isFile()) return send(response, 404, "Not found");

    const headers = {
      "Content-Type": types[path.extname(real).toLowerCase()] || "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Range",
      "Access-Control-Expose-Headers": "Content-Length, Content-Range, ETag",
      "Cache-Control": "no-cache",
      ETag: `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`,
    };
    if (request.method === "OPTIONS") {
      response.writeHead(204, headers);
      return response.end();
    }
    const range = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
    if (range) {
      let start = range[1] === "" ? info.size - Number(range[2]) : Number(range[1]);
      let end = range[1] === "" || range[2] === "" ? info.size - 1 : Number(range[2]);
      end = Math.min(end, info.size - 1);
      if (start < 0 || start > end) {
        response.writeHead(416, { ...headers, "Content-Range": `bytes */${info.size}` });
        return response.end();
      }
      response.writeHead(206, {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${info.size}`,
        "Content-Length": end - start + 1,
      });
      if (request.method === "HEAD") return response.end();
      return createReadStream(real, { start, end }).pipe(response);
    }
    response.writeHead(200, { ...headers, "Content-Length": info.size });
    if (request.method === "HEAD") return response.end();
    createReadStream(real).pipe(response);
  } catch (error) {
    send(response, 500, String(error.message || error));
  }
});

function send(response, status, text) {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(text);
}

server.listen(port, "127.0.0.1", () => {
  console.log(`haiti-map: http://localhost:${port}/demo/`);
});
