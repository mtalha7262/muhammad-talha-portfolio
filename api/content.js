/* GET /api/content — public site content.
   PUT /api/content — replaces the content document (admin only). */

import { assertSameOrigin, handleError, readJsonBody, sendJson } from "../lib/http.js";
import { requireAuth } from "../lib/auth.js";
import { MAX_CONTENT_BYTES, getContent, saveContent } from "../lib/content.js";

export default async function handler(req, res) {
  try {
    if (req.method === "GET" || req.method === "HEAD") {
      const content = await getContent(req);
      return sendJson(res, 200, { content });
    }

    if (req.method === "PUT") {
      assertSameOrigin(req);
      const session = requireAuth(req, res, sendJson);
      if (!session) return;

      const body = await readJsonBody(req, MAX_CONTENT_BYTES + 32 * 1024);
      const payload = body && typeof body === "object" && body.content ? body.content : body;
      const result = await saveContent(payload, req);

      return sendJson(res, 200, {
        content: result.content,
        storage: result.storage,
        savedAt: result.content.meta.updatedAt
      });
    }

    res.setHeader("Allow", "GET, PUT");
    return sendJson(res, 405, { error: "Method not allowed." });
  } catch (error) {
    handleError(res, error);
  }
}
