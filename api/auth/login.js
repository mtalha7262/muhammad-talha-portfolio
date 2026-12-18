/* POST /api/auth/login — verifies the admin password and sets a signed session cookie. */

import { HttpError, assertSameOrigin, handleError, readJsonBody, sendJson } from "../../lib/http.js";
import {
  clearLoginFailures,
  createSessionToken,
  delay,
  getLoginBlock,
  isAuthConfigured,
  recordLoginFailure,
  sessionCookie,
  verifyAdminPassword
} from "../../lib/auth.js";

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return sendJson(res, 405, { error: "Method not allowed." });
    }

    assertSameOrigin(req);

    if (!isAuthConfigured()) {
      return sendJson(res, 503, {
        error:
          "Admin login is not configured yet. Add ADMIN_PASSWORD_HASH (or ADMIN_PASSWORD) to your environment variables and redeploy.",
        code: "not_configured"
      });
    }

    const block = getLoginBlock(req);
    if (block.blocked) {
      res.setHeader("Retry-After", String(block.retryAfter));
      return sendJson(res, 429, {
        error: `Too many sign-in attempts. Please try again in ${Math.max(1, Math.ceil(block.retryAfter / 60))} minute(s).`,
        code: "rate_limited"
      });
    }

    const body = await readJsonBody(req, 4 * 1024);
    const password = typeof body?.password === "string" ? body.password : "";

    if (!password) {
      throw new HttpError(400, "Please enter your password.");
    }

    const valid = await verifyAdminPassword(password);
    if (!valid) {
      recordLoginFailure(req);
      await delay(400);
      return sendJson(res, 401, { error: "Incorrect password. Please try again.", code: "invalid_credentials" });
    }

    clearLoginFailures(req);
    const { token, payload } = createSessionToken();

    sendJson(
      res,
      200,
      {
        authenticated: true,
        expiresAt: new Date(payload.exp * 1000).toISOString()
      },
      { "Set-Cookie": sessionCookie(req, token) }
    );
  } catch (error) {
    handleError(res, error);
  }
}
