/* ==========================================================================
   Authentication: password verification (scrypt), signed session cookies,
   and a best-effort login rate limiter.
   ========================================================================== */

import crypto from "node:crypto";
import { promisify } from "node:util";
import { HttpError, getClientIp, getRequestHost, isHttps, parseCookies } from "./http.js";

const scrypt = promisify(crypto.scrypt);

export const SESSION_COOKIE = "mt_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours
const SCRYPT_KEYLEN = 64;

/* --------------------------------------------------------------------------
   Password hashing
   -------------------------------------------------------------------------- */

export async function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const derived = await scrypt(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

function safeEqualBuffers(a, b) {
  const bufA = Buffer.isBuffer(a) ? a : Buffer.from(String(a));
  const bufB = Buffer.isBuffer(b) ? b : Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function verifyAgainstHash(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !/^[0-9a-f]+$/i.test(expectedHex)) return false;

  const expected = Buffer.from(expectedHex, "hex");
  if (!expected.length) return false;

  const derived = await scrypt(password, salt, expected.length);
  return safeEqualBuffers(derived, expected);
}

function verifyAgainstPlain(password, plain) {
  const a = crypto.createHash("sha256").update(String(password)).digest();
  const b = crypto.createHash("sha256").update(String(plain)).digest();
  return crypto.timingSafeEqual(a, b);
}

/** Returns true when the password matches the configured admin credentials. */
export async function verifyAdminPassword(password) {
  if (typeof password !== "string" || !password || password.length > 512) return false;

  const hash = (process.env.ADMIN_PASSWORD_HASH || "").trim();
  if (hash && !hash.startsWith("scrypt$REPLACE")) {
    return verifyAgainstHash(password, hash);
  }

  const plain = process.env.ADMIN_PASSWORD || "";
  if (plain) return verifyAgainstPlain(password, plain);

  return false;
}

/** True when at least one credential source is configured. */
export function isAuthConfigured() {
  const hash = (process.env.ADMIN_PASSWORD_HASH || "").trim();
  const plain = (process.env.ADMIN_PASSWORD || "").trim();
  return (Boolean(hash) && !hash.startsWith("scrypt$REPLACE")) || Boolean(plain);
}

/* --------------------------------------------------------------------------
   Session tokens: base64url(payload).base64url(HMAC-SHA256)
   -------------------------------------------------------------------------- */

function getSessionSecret() {
  const secret = (process.env.SESSION_SECRET || "").trim();
  if (secret && secret.length >= 32) return Buffer.from(secret, "utf8");

  // Production must always provide a strong secret; fail closed.
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new HttpError(
      500,
      "Server is not configured: SESSION_SECRET must be set (at least 32 characters).",
      "config"
    );
  }

  // Local development fallback: deterministic per machine/credentials.
  const seed = `${process.env.ADMIN_PASSWORD_HASH || ""}|${process.env.ADMIN_PASSWORD || ""}|local-dev`;
  return crypto.createHash("sha256").update(seed).digest();
}

function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

function signPayload(payloadB64, secret) {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function createSessionToken() {
  const secret = getSessionSecret();
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "admin",
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    jti: crypto.randomBytes(8).toString("hex")
  };
  const payloadB64 = base64url(JSON.stringify(payload));
  const signature = signPayload(payloadB64, secret);
  return { token: `${payloadB64}.${signature}`, maxAge: SESSION_TTL_SECONDS, payload };
}

export function verifySessionToken(token) {
  if (typeof token !== "string" || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, signature] = parts;
  let secret;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const expected = signPayload(payloadB64, secret);
  if (!safeEqualBuffers(Buffer.from(signature), Buffer.from(expected))) return null;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (!payload || payload.sub !== "admin") return null;
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

/* --------------------------------------------------------------------------
   Cookies
   -------------------------------------------------------------------------- */

function serializeCookie(name, value, { maxAge, req }) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`
  ];
  if (isHttps(req) || process.env.VERCEL) parts.push("Secure");
  return parts.join("; ");
}

export function sessionCookie(req, token) {
  return serializeCookie(SESSION_COOKIE, token, { maxAge: SESSION_TTL_SECONDS, req });
}

export function clearSessionCookie(req) {
  return serializeCookie(SESSION_COOKIE, "", { maxAge: 0, req });
}

export function getSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  return verifySessionToken(token);
}

/** Sends 401 and returns null when the request is not authenticated. */
export function requireAuth(req, res, sendJson) {
  const session = getSession(req);
  if (!session) {
    sendJson(res, 401, { error: "Your session has expired. Please sign in again.", code: "unauthenticated" });
    return null;
  }
  return session;
}

/* --------------------------------------------------------------------------
   Login rate limiting (per instance, best effort)
   -------------------------------------------------------------------------- */

const MAX_ATTEMPTS = 6;
const WINDOW_MS = 10 * 60 * 1000;
const attempts = new Map();

function prune(now) {
  if (attempts.size < 500) return;
  for (const [key, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
}

export function getLoginBlock(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  prune(now);
  const entry = attempts.get(ip);
  if (!entry) return { blocked: false, remaining: MAX_ATTEMPTS, retryAfter: 0 };
  if (entry.resetAt <= now) {
    attempts.delete(ip);
    return { blocked: false, remaining: MAX_ATTEMPTS, retryAfter: 0 };
  }
  return {
    blocked: entry.count >= MAX_ATTEMPTS,
    remaining: Math.max(0, MAX_ATTEMPTS - entry.count),
    retryAfter: Math.ceil((entry.resetAt - now) / 1000)
  };
}

export function recordLoginFailure(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(req) {
  attempts.delete(getClientIp(req));
}

/** Small artificial delay to slow down guessing. */
export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Re-exported for handlers that only need the host check. */
export function sameHost(req, originUrl) {
  try {
    return new URL(originUrl).host.toLowerCase() === getRequestHost(req);
  } catch {
    return false;
  }
}
