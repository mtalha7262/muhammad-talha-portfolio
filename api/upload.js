/* POST /api/upload — uploads an image (admin only).
   Body: raw image bytes. Headers: Content-Type: application/octet-stream,
   X-File-Type: image/<type>, X-File-Name: <url-encoded original name>.
   DELETE /api/upload?url=... — removes a previously uploaded image. */

import { HttpError, assertSameOrigin, getHeader, handleError, readRawBody, sendJson } from "../lib/http.js";
import { requireAuth } from "../lib/auth.js";
import { deleteUploadedImage, normalizeImageExtension, saveUploadedImage } from "../lib/storage.js";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (Vercel request body limit is 4.5 MB)

/** Detects the real image type from magic bytes. */
function detectImage(buffer) {
  if (buffer.length < 12) return null;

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
      const deleted = await deleteUploadedImage(target);
      return sendJson(res, 200, { deleted });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "POST, DELETE");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    const buffer = await readRawBody(req, MAX_UPLOAD_BYTES);
    if (!buffer.length) throw new HttpError(400, "No image data was received.");

    const detected = detectImage(buffer);
    if (!detected) {
      throw new HttpError(415, "Only JPG, PNG, WebP, GIF, or AVIF images are supported.");
    }

    const claimedType = getHeader(req, "x-file-type").toLowerCase();
    const claimedExt = normalizeImageExtension(claimedType.split("/")[1] || "");
    if (claimedType && claimedExt && claimedExt !== detected.ext && !(claimedExt === "jpg" && detected.ext === "jpg")) {
      throw new HttpError(415, "The file content does not match its declared type.");
    }

    const saved = await saveUploadedImage(buffer, detected.ext, detected.mime);
    return sendJson(res, 201, { url: saved.url, pathname: saved.pathname, mode: saved.mode, bytes: buffer.length });
  } catch (error) {
    handleError(res, error);
  }
}
