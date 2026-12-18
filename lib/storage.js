/* ==========================================================================
   Storage layer.
   - Production / connected: Vercel Blob (public store). A Blob store attached
     to the Vercel project is reached either with OIDC (BLOB_STORE_ID +
     VERCEL_OIDC_TOKEN, which Vercel injects and rotates automatically — the
     default since Vercel Blob switched to OIDC) or with a read-write token
     (BLOB_READ_WRITE_TOKEN).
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

const readEnv = (name) => {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
};

/** Read-write token ("vercel_blob_rw_…") — the classic, optional way in. */
export function hasBlobToken() {
  return Boolean(readEnv("BLOB_READ_WRITE_TOKEN"));
}

/** OIDC — the default when a Blob store is connected to the Vercel project.
    The OIDC token is injected by Vercel: either as VERCEL_OIDC_TOKEN in the
    function environment or as the x-vercel-oidc-token request header. */
export function hasBlobOidc(req = null) {
  if (!readEnv("BLOB_STORE_ID")) return false;
  if (readEnv("VERCEL_OIDC_TOKEN")) return true;
  return Boolean(oidcTokenFromRequest(req));
}

/** The OIDC token for this request, if Vercel sent one. */
export function oidcTokenFromRequest(req = null) {
  const header = req?.headers?.["x-vercel-oidc-token"];
  if (typeof header === "string" && header.trim()) return header.trim();
  return "";
}

/** The OIDC token to authenticate Blob control-plane calls with: the one Vercel
    attached to this request, otherwise the one in the environment. */
export function oidcToken(req = null) {
  return oidcTokenFromRequest(req) || readEnv("VERCEL_OIDC_TOKEN");
}

/** Content may be written to Blob. */
export function hasBlobStorage(req = null) {
  return hasBlobToken() || hasBlobOidc(req);
}

/** Browser uploads may be authorised: a read-write token or OIDC can both issue
    signed tokens, but the presigned handshake also needs the webhook key. */
export function hasBlobUploads(req = null) {
  if (hasBlobToken()) return true;
  return hasBlobOidc(req) && Boolean(readEnv("BLOB_WEBHOOK_PUBLIC_KEY"));
}

export function storageMode(req = null) {
  return hasBlobStorage(req) ? "blob" : "local";
}

async function blobSdk() {
  return import("@vercel/blob");
}

/* Authentication options for the Blob SDK: a read-write token is picked up
   from the environment automatically, OIDC is not — pass the token and store
   id explicitly so calls work whether Vercel sent the token in the function
   environment or as a request header. */
function blobAuth(req = null) {
  if (hasBlobToken()) return {};
  const token = oidcToken(req);
  if (!token) return {};
  return { oidcToken: token, storeId: readEnv("BLOB_STORE_ID") || undefined };
}

/* --------------------------------------------------------------------------
   Content document
   -------------------------------------------------------------------------- */

export async function readStoredContent(req = null) {
  if (hasBlobStorage(req)) {
    const { get, head } = await blobSdk();
    const auth = blobAuth(req);

    try {
      const result = await get(CONTENT_PATHNAME, { access: "public", useCache: false, ...auth });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      const text = await new Response(result.stream).text();
      return JSON.parse(text);
    } catch (error) {
      if (error?.name === "BlobNotFoundError") return null;

      // Fallback: resolve the blob URL and bypass the CDN with a cache-buster.
      try {
        const meta = await head(CONTENT_PATHNAME, auth);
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

export async function writeStoredContent(doc, req = null) {
  const serialized = JSON.stringify(doc, null, 2);

  if (hasBlobStorage(req)) {
    const { put } = await blobSdk();
    const result = await put(CONTENT_PATHNAME, serialized, {
      ...blobAuth(req),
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
export async function saveUploadedImage(buffer, ext, contentType, req = null) {
  const rawExt = String(ext || "").toLowerCase().replace(/^\./, "").replace(/[^a-z0-9]/g, "");
  const imageExt = normalizeImageExtension(rawExt);
  const mime = imageExt ? (imageExt === "jpg" ? "image/jpeg" : `image/${imageExt}`) : ALLOWED_MEDIA_EXTENSIONS.get(rawExt);
  const normalizedExt = imageExt || (mime ? rawExt : "");
  if (!normalizedExt) throw new Error("Unsupported file type.");

  const filename = `${Date.now().toString(36)}-${crypto.randomBytes(8).toString("hex")}.${normalizedExt}`;
  const pathname = `uploads/${filename}`;

  if (hasBlobStorage(req)) {
    const { put } = await blobSdk();
    const result = await put(pathname, buffer, {
      ...blobAuth(req),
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
export async function deleteUploadedFile(url, req = null) {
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

  if (hasBlobStorage(req)) {
    try {
      const parsed = new URL(url);
      if (!parsed.hostname.endsWith(".blob.vercel-storage.com")) return false;
      if (!parsed.pathname.startsWith("/uploads/")) return false;
      const { del } = await blobSdk();
      await del(url, blobAuth(req));
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
