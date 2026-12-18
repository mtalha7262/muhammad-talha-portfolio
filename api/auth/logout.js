/* POST /api/auth/logout — clears the admin session cookie. */

import { assertSameOrigin, handleError, sendJson } from "../../lib/http.js";
import { clearSessionCookie } from "../../lib/auth.js";

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    assertSameOrigin(req);

    sendJson(res, 200, { authenticated: false }, { "Set-Cookie": clearSessionCookie(req) });
  } catch (error) {
    handleError(res, error);
  }
}
