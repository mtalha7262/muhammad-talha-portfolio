/* GET /api/auth/session — reports whether the caller has a valid admin session. */

import { handleError, sendJson } from "../../lib/http.js";
import { getSession, isAuthConfigured } from "../../lib/auth.js";
import { storageMode, hasBlobUploads } from "../../lib/storage.js";

// Mirrors api/blob-upload.js and api/upload.js so the admin can explain limits
// before a file is picked.
const MAX_VIDEO_BYTES = 1024 * 1024 * 1024; // 1 GB
const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_SMALL_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel request body limit is 4.5 MB

export default async function handler(req, res) {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    const session = getSession(req);
    const storage = storageMode(req);
    // Blob is connected (OIDC or a read-write token) → large uploads go
    // straight to Blob. The webhook key is needed to sign them, so without it
    // the admin falls back to the 4 MB endpoint and says why.
    const blobUploads = storage === "blob" && hasBlobUploads(req);
    sendJson(res, 200, {
      authenticated: Boolean(session),
      configured: isAuthConfigured(),
      storage,
      // Images: up to 4 MB through /api/upload. Video/PDF: straight to Vercel
      // Blob when connected, otherwise the same 4 MB endpoint.
      uploads: {
        images: { mode: "server", maxBytes: MAX_SMALL_UPLOAD_BYTES },
        video: blobUploads ? { mode: "blob", maxBytes: MAX_VIDEO_BYTES } : { mode: "server", maxBytes: MAX_SMALL_UPLOAD_BYTES },
        pdf: blobUploads ? { mode: "blob", maxBytes: MAX_PDF_BYTES } : { mode: "server", maxBytes: MAX_SMALL_UPLOAD_BYTES }
      },
      expiresAt: session ? new Date(session.exp * 1000).toISOString() : null
    });
  } catch (error) {
    handleError(res, error);
  }
}
