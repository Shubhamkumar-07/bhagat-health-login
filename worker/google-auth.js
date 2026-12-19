const keysUrl = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const decoder = new TextDecoder();
const encoder = new TextEncoder();
let keyCache;

export function firebaseProject(env) {
  return /^[a-z0-9][a-z0-9-]{4,29}$/.test(env.FIREBASE_PROJECT_ID ?? "") && env.FIREBASE_API_KEY
    ? env.FIREBASE_PROJECT_ID : null;
}

export function isAppOrigin(origin, url, env) {
  return Boolean(origin && (origin === url.origin ||
    (origin.startsWith("https://") && (env.BHAGAT_WEB_ORIGINS ?? "").split(",").map((item) => item.trim()).includes(origin))));
}

export function gmailAddress(email) {
  return typeof email === "string" && /^[^@\s]+@gmail\.com$/.test(email);
}

export function googleAdminBinding(env) {
  const email = env.FIREBASE_GOOGLE_ADMIN_EMAIL?.trim().toLowerCase();
  const uid = env.FIREBASE_GOOGLE_ADMIN_UID?.trim();
  return email && (gmailAddress(email) || uid) ? JSON.stringify([email, uid || ""]) : null;
}

export function isGoogleAdmin(identity, env) {
  return googleAdminBinding(env) && identity.email === env.FIREBASE_GOOGLE_ADMIN_EMAIL.trim().toLowerCase()
    && (!env.FIREBASE_GOOGLE_ADMIN_UID?.trim() || identity.uid === env.FIREBASE_GOOGLE_ADMIN_UID.trim());
}

function decode(part) {
  return Uint8Array.from(atob(part.replaceAll("-", "+").replaceAll("_", "/")), (character) => character.charCodeAt(0));
}

async function firebaseKeys() {
  if (keyCache?.expires > Date.now()) return keyCache.keys;
  const response = await fetch(keysUrl, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Firebase signing keys are unavailable.");
  const { keys } = await response.json();
  const maxAge = Number(response.headers.get("Cache-Control")?.match(/\bmax-age=(\d+)/)?.[1] ?? 60);
  keyCache = { keys, expires: Date.now() + maxAge * 1000 };
  return keys;
}

export async function verifiedFirebaseIdentity(token, project, now, provider) {
  if (typeof token !== "string" || token.length > 16384 ||
    !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const [headerPart, payloadPart, signaturePart] = token.split(".");
  let header;
  let payload;
  let signature;
  try {
    header = JSON.parse(decoder.decode(decode(headerPart)));
    payload = JSON.parse(decoder.decode(decode(payloadPart)));
    signature = decode(signaturePart);
  } catch {
    return null;
  }
  if (header?.alg !== "RS256" || typeof header.kid !== "string" ||
    payload?.aud !== project || payload.iss !== `https://securetoken.google.com/${project}` ||
    !Number.isInteger(payload.exp) || payload.exp <= now ||
    !Number.isInteger(payload.iat) || payload.iat > now + 60 ||
    !Number.isInteger(payload.auth_time) || payload.auth_time > now + 60 || payload.auth_time < now - 600 ||
    typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128 ||
    typeof payload.email !== "string" || !payload.email.trim() || payload.email.length > 320 ||
    payload.email_verified !== true || payload.firebase?.sign_in_provider !== provider) return null;

  const jwk = (await firebaseKeys()).find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) return null;
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
  const verified = await crypto.subtle.verify(algorithm.name, key, signature, encoder.encode(`${headerPart}.${payloadPart}`));
  return verified ? { email: payload.email.trim().toLowerCase(), uid: payload.sub } : null;
}
