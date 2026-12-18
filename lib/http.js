/* ==========================================================================
   Small HTTP helpers shared by the API handlers (Vercel + local server).
   ========================================================================== */

export class HttpError extends Error {
  constructor(status, message, code = "") {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export function sendJson(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.end(body);
}

export function sendNoContent(res, status = 204, headers = {}) {
  res.statusCode = status;
  res.setHeader("Cache-Control", "no-store");
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.end();
}

export function handleError(res, error) {
  if (res.headersSent) {
    try {
      res.end();
    } catch {
      /* ignore */
    }
    return;
  }

  if (error instanceof HttpError) {
    sendJson(res, error.status, {
      error: error.message,
      ...(error.code ? { code: error.code } : {})
    });
    return;
  }

  console.error("[api] unexpected error:", error);
  sendJson(res, 500, { error: "Something went wrong on the server. Please try again." });
}

export function getHeader(req, name) {
  const value = req.headers?.[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] || "";
  return typeof value === "string" ? value : "";
}

/** Reads the raw request body as a Buffer, enforcing a byte limit. */
export async function readRawBody(req, limitBytes) {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > limitBytes) throw new HttpError(413, "Request body is too large.");
    return req.body;
  }

  if (typeof req.body === "string") {
    const buf = Buffer.from(req.body, "utf8");
    if (buf.length > limitBytes) throw new HttpError(413, "Request body is too large.");
    return buf;
  }

  if (req.body && typeof req.body === "object") {
    const buf = Buffer.from(JSON.stringify(req.body), "utf8");
    if (buf.length > limitBytes) throw new HttpError(413, "Request body is too large.");
    return buf;
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        fail(new HttpError(413, "Request body is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", (error) => fail(new HttpError(400, "Could not read the request body.")));
  });
}

/** Reads and parses a JSON request body with a byte limit. */
export async function readJsonBody(req, limitBytes) {
  if (
    req.body &&
    typeof req.body === "object" &&
    !Buffer.isBuffer(req.body) &&
    typeof req.body.pipe !== "function"
  ) {
    const serialized = JSON.stringify(req.body);
    if (Buffer.byteLength(serialized, "utf8") > limitBytes) {
      throw new HttpError(413, "Request body is too large.");
    }
    return req.body;
  }

  const raw = await readRawBody(req, limitBytes);
  if (!raw.length) throw new HttpError(400, "Request body is empty.");

  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

export function getClientIp(req) {
  const forwarded = getHeader(req, "x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  const real = getHeader(req, "x-real-ip");
  if (real) return real.trim();
  return req.socket?.remoteAddress || "unknown";
}

export function getRequestHost(req) {
  return (getHeader(req, "x-forwarded-host") || getHeader(req, "host") || "").toLowerCase();
}

export function isHttps(req) {
  if (getHeader(req, "x-forwarded-proto") === "https") return true;
  return Boolean(req.socket?.encrypted);
}

/** Parses a Cookie header into a plain object. */
export function parseCookies(req) {
  const header = getHeader(req, "cookie");
  const cookies = {};
  if (!header) return cookies;
  header.split(";").forEach((part) => {
    const index = part.indexOf("=");
    if (index === -1) return;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) return;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  });
  return cookies;
}

/** Allows only same-origin state-changing requests (defence against CSRF). */
export function assertSameOrigin(req) {
  const origin = getHeader(req, "origin");
  const host = getRequestHost(req);

  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (host && originHost !== host) {
        throw new HttpError(403, "Cross-origin request blocked.", "csrf");
      }
      return;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(403, "Invalid origin header.", "csrf");
    }
  }

  const fetchSite = getHeader(req, "sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    throw new HttpError(403, "Cross-site request blocked.", "csrf");
  }
}
