/* ==========================================================================
   Storage layer.
   - Production: Vercel Blob (public store) when BLOB_READ_WRITE_TOKEN is set.
   - Local development: .data/content.json and ./uploads.
   ========================================================================== */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const CONTENT_PATHNAME = "site/content.json";
const ROOT = process.cwd();
const LOCAL_DATA_DIR = path.join(ROOT, ".data");
const LOCAL_CONTENT_FILE = path.join(LOCAL_DATA_DIR, "content.json");
const LOCAL_UPLOAD_DIR = path.join(ROOT, "uploads");

const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif"]);
const ALLOWED_MEDIA_EXTENSIONS = new Map([
  ["pdf", "application/pdf"],
  ["mp4", "video/mp4"],
  ["mov", "video/quicktime"],
  ["webm", "video/webm"]
]);

export function hasBlobToken() {
  return Boolean((process.env.BLOB_READ_WRITE_TOKEN || "").trim());
}

export function storageMode() {
  return hasBlobToken() ? "blob" : "local";
}

async function blobSdk() {
  return import("@vercel/blob");
}

/* --------------------------------------------------------------------------
   Content document
   -------------------------------------------------------------------------- */

export async function readStoredContent() {
  if (hasBlobToken()) {
    const { get, head } = await blobSdk();

    try {
      const result = await get(CONTENT_PATHNAME, { access: "public", useCache: false });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      const text = await new Response(result.stream).text();
      return JSON.parse(text);
    } catch (error) {
      if (error?.name === "BlobNotFoundError") return null;

      // Fallback: resolve the blob URL and bypass the CDN with a cache-buster.
      try {
        const meta = await head(CONTENT_PATHNAME);
        const response = await fetch(`${meta.url}?t=${Date.now()}`, { cache: "no-store" });
        if (!response.ok) return null;
        return await response.json();
      } catch (fallbackError) {
        if (fallbackError?.name === "BlobNotFoundError") return null;
        throw error;
      }
    }
  }

  try {
    const text = await fs.readFile(LOCAL_CONTENT_FILE, "utf8");
    return JSON.parse(text);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export async function writeStoredContent(doc) {
  const serialized = JSON.stringify(doc, null, 2);

  if (hasBlobToken()) {
    const { put } = await blobSdk();
    const result = await put(CONTENT_PATHNAME, serialized, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60
    });
    return { mode: "blob", url: result.url };
  }

  await fs.mkdir(LOCAL_DATA_DIR, { recursive: true });
  const tmpFile = `${LOCAL_CONTENT_FILE}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tmpFile, serialized, "utf8");
  await fs.rename(tmpFile, LOCAL_CONTENT_FILE);
  return { mode: "local", url: "/api/content" };
}

/* --------------------------------------------------------------------------
   Uploaded files (small uploads through POST /api/upload: images, short
   clips, small PDFs; the browser uploads large media straight to Blob)
   -------------------------------------------------------------------------- */

export function normalizeImageExtension(value) {
  const ext = String(value || "").toLowerCase().replace(/^\./, "").replace(/[^a-z0-9]/g, "");
  if (ext === "jpeg") return "jpg";
  return ALLOWED_IMAGE_EXTENSIONS.has(ext) ? ext : "";
}

/** Small server-side uploads (≤ 4 MB): images, short clips and small PDFs. */
export async function saveUploadedImage(buffer, ext, contentType) {
  const rawExt = String(ext || "").toLowerCase().replace(/^\./, "").replace(/[^a-z0-9]/g, "");
  const imageExt = normalizeImageExtension(rawExt);
  const mime = imageExt ? (imageExt === "jpg" ? "image/jpeg" : `image/${imageExt}`) : ALLOWED_MEDIA_EXTENSIONS.get(rawExt);
  const normalizedExt = imageExt || (mime ? rawExt : "");
  if (!normalizedExt) throw new Error("Unsupported file type.");

  const filename = `${Date.now().toString(36)}-${crypto.randomBytes(8).toString("hex")}.${normalizedExt}`;
  const pathname = `uploads/${filename}`;

  if (hasBlobToken()) {
    const { put } = await blobSdk();
    const result = await put(pathname, buffer, {
      access: "public",
      addRandomSuffix: false,
      contentType,
      cacheControlMaxAge: 60 * 60 * 24 * 30
    });
    return { url: result.url, pathname, mode: "blob" };
  }

  await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_UPLOAD_DIR, filename), buffer);
  return { url: `/uploads/${filename}`, pathname, mode: "local" };
}

/** Removes a previously uploaded file. Only touches our own storage. */
export async function deleteUploadedFile(url) {
  if (typeof url !== "string" || !url) return false;

  if (url.startsWith("/uploads/")) {
    const name = path.basename(url);
    if (!/^[a-z0-9-]+\.(jpg|jpeg|png|webp|gif|avif|pdf|mp4|webm)$/i.test(name)) return false;
    try {
      await fs.unlink(path.join(LOCAL_UPLOAD_DIR, name));
      return true;
    } catch {
      return false;
    }
  }

  if (hasBlobToken()) {
    try {
      const parsed = new URL(url);
      if (!parsed.hostname.endsWith(".blob.vercel-storage.com")) return false;
      if (!parsed.pathname.startsWith("/uploads/")) return false;
      const { del } = await blobSdk();
      await del(url);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
