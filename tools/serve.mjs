#!/usr/bin/env node
/**
 * Tiny static file server for local development (no dependencies).
 *
 *     npm start            # http://localhost:8000
 *     PORT=3000 npm start
 *
 * The planner loads its data with fetch() and its code as ES modules, so it
 * has to be served over HTTP instead of opened from disk.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 8000;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
};

createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    if (pathname.split("/").some((seg) => seg.startsWith("."))) throw Object.assign(new Error("forbidden"), { code: "EACCES" });
    const file = path.join(ROOT, pathname);
    if (!file.startsWith(ROOT + path.sep)) throw Object.assign(new Error("forbidden"), { code: "EACCES" });
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  } catch (e) {
    res.writeHead(e.code === "EACCES" ? 403 : 404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(e.code === "EACCES" ? "Forbidden" : "Not found");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Planner running at http://localhost:${PORT}  (Ctrl+C to stop)`));
