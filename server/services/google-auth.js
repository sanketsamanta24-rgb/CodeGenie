import {
  createHash,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify,
} from "node:crypto";
import {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_FRONTEND_URL,
  GOOGLE_REDIRECT_URI,
} from "../config/env.js";
import { authGoogle } from "./auth.js";

const states = new Map(),
  exchangeCodes = new Map();
const cookieName = "code_genie_google_state";
let jwksCache = { keys: [], expires: 0 };

function configured() {
  return Boolean(
    GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && GOOGLE_REDIRECT_URI,
  );
}
function cookieValue(req, name) {
  const header = req.headers.cookie || "";
  for (const item of header.split(";")) {
    const [key, ...value] = item.trim().split("=");
    if (key === name) return value.join("=");
  }
  return "";
}
function sameValue(a, b) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return (
    left.length === right.length &&
    left.length > 0 &&
    timingSafeEqual(left, right)
  );
}
function frontendRedirect(res, params, headers = {}) {
  const target = new URL(GOOGLE_FRONTEND_URL);
  for (const [key, value] of Object.entries(params))
    target.searchParams.set(key, value);
  res.writeHead(302, {
    ...headers,
    Location: target.toString(),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end();
}
function cleanCookie() {
  return `${cookieName}=; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=0${GOOGLE_REDIRECT_URI.startsWith("https:") ? "; Secure" : ""}`;
}
function sweep(map) {
  const now = Date.now();
  for (const [key, value] of map) if (value.expires <= now) map.delete(key);
}

export function startGoogleAuth(req, res, url) {
  if (!configured())
    return frontendRedirect(res, { google_error: "not_configured" });
  sweep(states);
  const state = randomBytes(32).toString("base64url"),
    nonce = randomBytes(32).toString("base64url"),
    verifier = randomBytes(32).toString("base64url");
  const returnPage =
    url.searchParams.get("return_page") === "codelab" ? "codelab" : "home";
  states.set(state, {
    nonce,
    verifier,
    returnPage,
    expires: Date.now() + 10 * 60 * 1000,
  });
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorization.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  res.writeHead(302, {
    Location: authorization.toString(),
    "Set-Cookie": `${cookieName}=${state}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600${GOOGLE_REDIRECT_URI.startsWith("https:") ? "; Secure" : ""}`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end();
}

async function googleKeys(forceRefresh = false) {
  if (!forceRefresh && jwksCache.expires > Date.now()) return jwksCache.keys;
  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs", {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new Error("Google signing keys could not be fetched.");
  const result = await response.json();
  if (!Array.isArray(result.keys))
    throw new Error("Google signing keys were invalid.");
  jwksCache = { keys: result.keys, expires: Date.now() + 3600 * 1000 };
  return jwksCache.keys;
}

async function verifyIdentityToken(token, expectedNonce) {
  const parts = token.split(".");
  if (parts.length !== 3)
    throw new Error("Google returned an invalid identity token.");
  let header, payload;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  } catch {
    throw new Error("Google returned an invalid identity token.");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string")
    throw new Error("Google returned an unsupported identity token.");
  let keys = await googleKeys(),
    jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) {
    keys = await googleKeys(true);
    jwk = keys.find((key) => key.kid === header.kid);
  }
  if (
    !jwk ||
    !verify(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      createPublicKey({ key: jwk, format: "jwk" }),
      Buffer.from(parts[2], "base64url"),
    )
  )
    throw new Error("Google identity token signature is invalid.");
  const now = Math.floor(Date.now() / 1000);
  const issuer = [
    "https://accounts.google.com",
    "accounts.google.com",
  ].includes(payload.iss);
  const audience =
    payload.aud === GOOGLE_CLIENT_ID ||
    (Array.isArray(payload.aud) && payload.aud.includes(GOOGLE_CLIENT_ID));
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (
    !issuer ||
    !audience ||
    (payload.azp && payload.azp !== GOOGLE_CLIENT_ID) ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= now ||
    !sameValue(String(payload.nonce || ""), expectedNonce) ||
    (payload.email_verified !== true && payload.email_verified !== "true") ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  )
    throw new Error("Google identity could not be verified.");
  return {
    sub: payload.sub,
    email,
    name: String(payload.name || email)
      .trim()
      .slice(0, 100),
    picture: payload.picture || "",
  };
}

export async function completeGoogleAuth(req, res, url) {
  const state = url.searchParams.get("state") || "",
    cookie = cookieValue(req, cookieName),
    transaction = states.get(state);
  if (
    !transaction ||
    transaction.expires <= Date.now() ||
    !sameValue(state, cookie)
  ) {
    if (transaction) states.delete(state);
    return frontendRedirect(
      res,
      { google_error: "invalid_state" },
      { "Set-Cookie": cleanCookie() },
    );
  }
  states.delete(state);
  if (url.searchParams.has("error"))
    return frontendRedirect(
      res,
      { google_error: "cancelled" },
      { "Set-Cookie": cleanCookie() },
    );
  try {
    const code = url.searchParams.get("code");
    if (!code) throw new Error("Google authorization code was missing.");
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
        code_verifier: transaction.verifier,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new Error("Google authorization could not be exchanged.");
    const tokens = await response.json();
    if (typeof tokens.id_token !== "string")
      throw new Error("Google did not return an identity token.");
    const identity = await verifyIdentityToken(
      tokens.id_token,
      transaction.nonce,
    );
    const result = await authGoogle(identity);

    result.user = {
      ...result.user,
      picture: identity.picture || "",
    };

    const exchangeCode = randomBytes(32).toString("base64url");
    sweep(exchangeCodes);
    exchangeCodes.set(exchangeCode, {
      result,
      expires: Date.now() + 2 * 60 * 1000,
    });
    const target = new URL(GOOGLE_FRONTEND_URL);
    target.searchParams.set("google_code", exchangeCode);
    target.searchParams.set("google_return", transaction.returnPage);
    res.writeHead(302, {
      Location: target.toString(),
      "Set-Cookie": cleanCookie(),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end();
  } catch (error) {
    console.error("Google sign-in failed:", error);
    frontendRedirect(
      res,
      { google_error: "sign_in_failed" },
      { "Set-Cookie": cleanCookie() },
    );
  }
}

export function exchangeGoogleCode(body) {
  sweep(exchangeCodes);
  const code = typeof body.code === "string" ? body.code : "",
    entry = exchangeCodes.get(code);
  if (!entry)
    throw Object.assign(
      new Error("Google sign-in code is invalid or expired. Please try again."),
      { status: 401 },
    );
  exchangeCodes.delete(code);
  return entry.result;
}
