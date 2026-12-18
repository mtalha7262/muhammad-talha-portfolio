/* POST /api/upload — uploads an image, a short video clip or a PDF (admin only).
   Body: raw file bytes. Headers: Content-Type: application/octet-stream,
   X-File-Type: <mime>, X-File-Name: <url-encoded original name>.
   DELETE /api/upload?url=... — removes a previously uploaded file.
   Files above 4 MB (Vercel's request body limit) go straight to Vercel Blob
   through POST /api/blob-upload instead; see js/admin.js. */

import { HttpError, assertSameOrigin, getHeader, handleError, readRawBody, sendJson } from "../lib/http.js";
import { requireAuth } from "../lib/auth.js";
import { deleteUploadedFile, normalizeImageExtension, saveUploadedImage } from "../lib/storage.js";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (Vercel request body limit is 4.5 MB)

/** Detects the real file type from magic bytes. */
function detectFile(buffer) {
  if (buffer.length < 5) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  const head = buffer.subarray(0, 12).toString("ascii");
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) {
    return { ext: "gif", mime: "image/gif" };
  }
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") {
    return { ext: "webp", mime: "image/webp" };
  }
  if (head.slice(4, 8) === "ftyp" && (head.slice(8, 12) === "avif" || head.slice(8, 12) === "avis")) {
    return { ext: "avif", mime: "image/avif" };
  }
  // ISO base media file: bytes 4-7 are "ftyp", then the major brand.
  if (head.slice(4, 8) === "ftyp") {
    const brand = head.slice(8, 12);
    if (brand === "qt  ") return { ext: "mov", mime: "video/quicktime" };
    return { ext: "mp4", mime: "video/mp4" };
  }
  if (buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { ext: "webm", mime: "video/webm" };
  }
  if (head.startsWith("%PDF-")) {
    return { ext: "pdf", mime: "application/pdf" };
  }
  return null;
}

export default async function handler(req, res) {
  try {
    assertSameOrigin(req);
    const session = requireAuth(req, res, sendJson);
    if (!session) return;

    if (req.method === "DELETE") {
      const requestUrl = new URL(req.url, "http://localhost");
      const target = requestUrl.searchParams.get("url") || "";
      const deleted = await deleteUploadedFile(target, req);
      return sendJson(res, 200, { deleted });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "POST, DELETE");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    const buffer = await readRawBody(req, MAX_UPLOAD_BYTES);
    if (!buffer.length) throw new HttpError(400, "No file data was received.");

    const detected = detectFile(buffer);
    if (!detected) {
      throw new HttpError(415, "Only JPG, PNG, WebP, GIF, AVIF images, MP4, WebM, MOV videos, or PDF files are supported.");
    }

    const claimedType = getHeader(req, "x-file-type").split(";")[0].trim().toLowerCase();
    const isMediaClaim = /^(video|application)\//.test(claimedType);
    if (claimedType && !isMediaClaim) {
      const claimedExt = normalizeImageExtension(claimedType.split("/")[1] || "");
      if (claimedExt && claimedExt !== detected.ext) {
        throw new HttpError(415, "The file content does not match its declared type.");
      }
    }
    if (isMediaClaim && claimedType !== detected.mime && !(claimedType === "video/mp4" && detected.ext === "mov")) {
      throw new HttpError(415, "The file content does not match its declared type.");
    }

    const saved = await saveUploadedImage(buffer, detected.ext, detected.mime, req);
    return sendJson(res, 201, { url: saved.url, pathname: saved.pathname, mode: saved.mode, bytes: buffer.length });
  } catch (error) {
    handleError(res, error);
  }
}
