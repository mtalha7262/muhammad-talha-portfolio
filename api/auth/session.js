/* GET /api/auth/session — reports whether the caller has a valid admin session. */

import { handleError, sendJson } from "../../lib/http.js";
import { getSession, isAuthConfigured } from "../../lib/auth.js";
import { storageMode } from "../../lib/storage.js";

export default async function handler(req, res) {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    const session = getSession(req);
    sendJson(res, 200, {
      authenticated: Boolean(session),
      configured: isAuthConfigured(),
      storage: storageMode(),
      expiresAt: session ? new Date(session.exp * 1000).toISOString() : null
    });
  } catch (error) {
    handleError(res, error);
  }
}
