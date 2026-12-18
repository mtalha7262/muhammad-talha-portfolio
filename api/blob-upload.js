/* POST /api/blob-upload — Vercel Blob browser-upload handshake (admin only).
   The admin dashboard uploads large files (videos, PDFs) straight from the
   browser to the Blob store. This route only authorises them:

     POST /api/blob-upload?plan=1
       body { type: "blob.generate-client-token"|"blob.generate-presigned-url",
              payload: { pathname, clientPayload: "{\"contentType\":…}", multipart } }
       -> { pathname, contentType, maxBytes, mode: "blob"|"presigned" }
       The admin asks this before uploading so it knows where the file will
       live (the pathname is assigned here, never by the browser).

     POST /api/blob-upload
       body { type: "blob.generate-client-token", … }   (BLOB_READ_WRITE_TOKEN)
         -> { type, clientToken }          classic client token (read-write token)
       body { type: "blob.generate-presigned-url", … }  (OIDC, the default)
         -> { type, presignedUrlPayload }  signed PUT / multipart URL material

     POST /api/blob-upload  { type: "blob.upload-completed", … }
       Vercel Blob's "upload completed" webhook. It is signed by Vercel (not by
       our cookie) and carries no authority — the admin applies the returned
       URL itself when the project is saved — so it is acknowledged with 200.

   401 is returned for an unauthenticated token request. Whichever credential
   the project has decides the flavour: OIDC (BLOB_STORE_ID + VERCEL_OIDC_TOKEN,
   injected automatically by Vercel when the store is connected — the default)
   or an optional BLOB_READ_WRITE_TOKEN. */

import { handleUpload, handleUploadPresigned } from "@vercel/blob/client";
import { issueSignedToken } from "@vercel/blob";
import { HttpError, assertSameOrigin, handleError, readJsonBody, sendJson } from "../lib/http.js";
import { getSession } from "../lib/auth.js";
import { hasBlobStorage, hasBlobToken, hasBlobUploads, oidcToken } from "../lib/storage.js";

/* Vercel serverless functions accept request bodies up to 4.5 MB, and the
   upload-completed callback carries the blob metadata, so keep this small. */
const MAX_BODY_BYTES = 64 * 1024;

const MEDIA_RULES = {
  "video/mp4": { ext: "mp4", maxBytes: 1024 * 1024 * 1024 }, // 1 GB
  "video/webm": { ext: "webm", maxBytes: 1024 * 1024 * 1024 },
  "application/pdf": { ext: "pdf", maxBytes: 50 * 1024 * 1024 } // 50 MB
};

/* How long a signed upload URL stays valid once issued (the browser starts the
   upload immediately after receiving it). */
const UPLOAD_URL_TTL_MS = 60 * 60 * 1000;

/**
 * Turns the pathname the browser asked for into a safe one under uploads/.
 * The client only sends a filename; the folder, timestamp and random suffix
 * are decided here so a token can never point anywhere else in the store.
 * Returns { pathname, contentType, rule } or throws an HttpError.
 */
function resolveUpload(pathname, clientPayload) {
  const name = String(pathname || "").split("/").pop() || "";
  const dot = name.lastIndexOf(".");
  const ext = dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
  const rule = Object.values(MEDIA_RULES).find((item) => item.ext === ext);
  if (!rule) throw new HttpError(415, "Only MP4, WebM, and PDF files can be uploaded.");

  // The browser tells us the real MIME type; the token only allows that one.
  let contentType = "";
  try {
    const payload = JSON.parse(clientPayload || "{}");
    contentType = String(payload?.contentType || "").toLowerCase();
  } catch {
    contentType = "";
  }
  if (!MEDIA_RULES[contentType] || MEDIA_RULES[contentType].ext !== ext) {
    throw new HttpError(415, "The file type does not match the allowed formats.");
  }

  const base =
    name
      .slice(0, dot)
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "file";
  const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return { pathname: `uploads/${base}-${unique}.${ext}`, contentType, rule };
}

function isUploadCompleted(body) {
  return body?.type === "blob.upload-completed";
}

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    const body = await readJsonBody(req, MAX_BODY_BYTES);

    // Blob's "upload completed" webhook (signed by Vercel). We do not need it:
    // the admin applies the returned URL itself when the project is saved, and
    // answering 200 keeps the callback from being reported as failed.
    // (No session/cookie here on purpose: browsers strip the session cookie
    // from cross-site POSTs, so a CSRF check on this callback would only ever
    // fail; it carries no authority.)
    if (isUploadCompleted(body)) {
      return sendJson(res, 200, { type: "blob.upload-completed", response: "ok" });
    }

    // Token requests come from the admin dashboard, so they need the session.
    assertSameOrigin(req);
    const session = getSession(req);
    if (!session) {
      return sendJson(res, 401, {
        error: "Your session has expired. Please sign in again.",
        code: "unauthenticated"
      });
    }
    if (!hasBlobStorage(req)) {
      return sendJson(res, 503, {
        error: "Vercel Blob is not connected. Connect a Blob store to this Vercel project to enable large uploads.",
        code: "blob-unconfigured"
      });
    }

    // Without a read-write token the handshake is the OIDC presigned flow,
    // which also needs the store's webhook public key (BLOB_WEBHOOK_PUBLIC_KEY,
    // injected together with BLOB_STORE_ID).
    const presigned = !hasBlobToken();
    if (presigned && !hasBlobUploads(req)) {
      return sendJson(res, 503, {
        error: "Vercel Blob is connected, but the upload signing key (BLOB_WEBHOOK_PUBLIC_KEY) is missing. Redeploy the project from the Vercel dashboard so it picks up the current environment variables.",
        code: "blob-unconfigured"
      });
    }

    // The admin asks where a file will be stored before uploading, because the
    // client must pass the exact pathname the token allows.
    const requestUrl = new URL(req.url, "http://localhost");
    if (requestUrl.searchParams.get("plan") === "1") {
      const payload = body?.payload || {};
      const plan = resolveUpload(payload.pathname, payload.clientPayload);
      return sendJson(res, 200, {
        pathname: plan.pathname,
        contentType: plan.contentType,
        maxBytes: plan.rule.maxBytes,
        mode: presigned ? "presigned" : "blob"
      });
    }

    if (presigned) {
      /* OIDC / presigned uploads: ask the Blob API for a short-lived signed
         delegation scoped to this one pathname, content type and size, then
         let handleUploadPresigned hand the browser a presigned PUT URL (or
         multipart POST when it asked for multipart). */
      const result = await handleUploadPresigned({
        request: req,
        body,
        getSignedToken: async (pathname, clientPayload) => {
          const { contentType, rule } = resolveUpload(pathname, clientPayload);
          const token = await issueSignedToken({
            pathname,
            operations: ["put"],
            allowedContentTypes: [contentType],
            maximumSizeInBytes: rule.maxBytes,
            validUntil: Date.now() + UPLOAD_URL_TTL_MS,
            // Pass the OIDC token explicitly: Vercel sends it either in the
            // function environment or as a request header, and the SDK cannot
            // read the header on its own.
            oidcToken: oidcToken(req) || undefined,
            storeId: process.env.BLOB_STORE_ID || undefined
          });
          return {
            token,
            urlOptions: {
              allowedContentTypes: [contentType],
              maximumSizeInBytes: rule.maxBytes,
              addRandomSuffix: false,
              allowOverwrite: false,
              cacheControlMaxAge: 60 * 60 * 24 * 30
            }
          };
        }
      });
      return sendJson(res, 200, result);
    }

    const result = await handleUpload({
      request: req,
      body,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        // Validates the filename, the claimed MIME type and picks the size cap.
        // Re-running it here makes sure the token matches the plan the client
        // fetched from POST /api/blob-upload?plan=1 before calling upload().
        const { contentType, rule } = resolveUpload(pathname, clientPayload);
        return {
          allowedContentTypes: [contentType],
          maximumSizeInBytes: rule.maxBytes,
          addRandomSuffix: false,
          allowOverwrite: false,
          cacheControlMaxAge: 60 * 60 * 24 * 30
        };
      }
    });

    return sendJson(res, 200, result);
  } catch (error) {
    if (error?.name === "BlobError") {
      return sendJson(res, 400, { error: error.message || "The upload could not be authorised." });
    }
    handleError(res, error);
  }
}
