/* ==========================================================================
   Local development server.
   Serves the static site and routes /api/* to the same handlers that run on
   Vercel. Run with:  npm run dev   (http://127.0.0.1:4173)
   ========================================================================== */

import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/* --------------------------------------------------------------------------
   .env loader (no dependency)
   -------------------------------------------------------------------------- */
async function loadEnvFile() {
  try {
    const text = await fsp.readFile(path.join(ROOT, ".env"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const index = trimmed.indexOf("=");
      if (index === -1) continue;
      const key = trimmed.slice(0, index).trim();
      let value = trimmed.slice(index + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    /* no .env file — fine */
  }
}

/* --------------------------------------------------------------------------
   API routes
   -------------------------------------------------------------------------- */
const API_ROUTES = {
  "/api/auth/login": "./api/auth/login.js",
  "/api/auth/logout": "./api/auth/logout.js",
  "/api/auth/session": "./api/auth/session.js",
  "/api/content": "./api/content.js",
  "/api/upload": "./api/upload.js",
  "/api/blob-upload": "./api/blob-upload.js"
};

const handlers = new Map();

async function getHandler(pathname) {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const modulePath = API_ROUTES[normalized];
  if (!modulePath) return null;
  if (!handlers.has(normalized)) {
    const mod = await import(modulePath);
    handlers.set(normalized, mod.default);
  }
  return handlers.get(normalized);
}

/* --------------------------------------------------------------------------
   Static files
   -------------------------------------------------------------------------- */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8"
};

const BLOCKED_SEGMENTS = new Set([
  "node_modules",
  "lib",
  "api",
  "scripts",
  "server.js",
  "package.json",
  "package-lock.json",
  "vercel.json"
]);

function isBlocked(relativePath) {
  const segments = relativePath.split("/").filter(Boolean);
  if (!segments.length) return false;
  if (segments.some((segment) => segment.startsWith("."))) return true;
  if (BLOCKED_SEGMENTS.has(segments[0])) return true;
  return false;
}

function safeResolve(relativePath) {
  const target = path.resolve(ROOT, relativePath);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) return null;
  return target;
}

async function statFile(filePath) {
  try {
    const stats = await fsp.stat(filePath);
    return stats.isFile() ? stats : null;
  } catch {
    return null;
  }
}

async function resolveStatic(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;

  let relative = decoded.replace(/^\/+/, "");
  if (relative === "") relative = "index.html";
  if (isBlocked(relative)) return null;

  let target = safeResolve(relative);
  if (!target) return null;

  let stats = await statFile(target);
  if (!stats && !path.extname(relative)) {
    target = safeResolve(`${relative}.html`);
    if (target && !isBlocked(`${relative}.html`)) stats = await statFile(target);
  }
  if (!stats && relative.endsWith("/")) {
    target = safeResolve(`${relative}index.html`);
    if (target) stats = await statFile(target);
  }
  if (!stats) return null;
  return { filePath: target, stats, relative };
}

function sendNotFound(res) {
  res.statusCode = 404;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Page not found</title>
<body style="font-family:system-ui,sans-serif;padding:48px;line-height:1.6">
<h1 style="font-size:1.5rem">404 — Page not found</h1>
<p>That page doesn't exist. <a href="/">Go back home</a>.</p></body></html>`);
}

async function serveStatic(req, res, pathname) {
  const resolved = await resolveStatic(pathname);
  if (!resolved) return sendNotFound(res);

  const { filePath, stats, relative } = resolved;
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || "application/octet-stream";
  const isDevFresh = [".html", ".css", ".js", ".mjs", ".json", ".txt", ".xml"].includes(ext);

  res.setHeader("Content-Type", mime);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", isDevFresh ? "no-store" : "public, max-age=60");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (relative === "admin-m" || relative === "admin-m.html" || relative.startsWith("admin-m/")) {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
  }
  if (ext === ".pdf") {
    res.setHeader("Content-Disposition", "inline");
  }

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (match) {
      let start = match[1] ? Number.parseInt(match[1], 10) : null;
      let end = match[2] ? Number.parseInt(match[2], 10) : null;
      if (start === null && end !== null) {
        start = Math.max(0, stats.size - end);
        end = stats.size - 1;
      } else {
        if (start === null) start = 0;
        if (end === null || end >= stats.size) end = stats.size - 1;
      }

      if (start > end || start >= stats.size) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${stats.size}`);
        return res.end();
      }

      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${stats.size}`);
      res.setHeader("Content-Length", String(end - start + 1));
      if (req.method === "HEAD") return res.end();
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
  }

  res.statusCode = 200;
  res.setHeader("Content-Length", String(stats.size));
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(filePath).pipe(res);
}

/* --------------------------------------------------------------------------
   Server
   -------------------------------------------------------------------------- */
const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, "http://127.0.0.1");
    const pathname = requestUrl.pathname;

    if (pathname.startsWith("/api/")) {
      const handler = await getHandler(pathname);
      if (!handler) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: "Unknown API endpoint." }));
        return;
      }
      await handler(req, res);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.setHeader("Allow", "GET, HEAD");
      res.end("Method not allowed");
      return;
    }

    await serveStatic(req, res, pathname);
  } catch (error) {
    console.error("[dev-server]", error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Internal server error");
    } else {
      res.end();
    }
  }
});

await loadEnvFile();

const port = Number.parseInt(process.env.PORT || "4173", 10);
server.listen(port, "127.0.0.1", () => {
  console.log(`Portfolio dev server running at http://127.0.0.1:${port}`);
  console.log(`Admin dashboard:              http://127.0.0.1:${port}/admin-m`);
});
