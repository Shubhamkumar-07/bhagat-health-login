const account = "admin@bhagathealth.example";
const sections = new Set(["staff", "referrals", "vendors", "appointments", "other-services",
  "clinic", "registration", "discharge-print", "lab-print", "billing", "bill-print",
  "pharmacy", "pharmacy-print", "lab", "departments", "payers"]);
const encoder = new TextEncoder();
const lifetime = 8 * 60 * 60;
const sessionCookie = "__Host-bhagat_session";
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; form-action 'self'; base-uri 'none'",
};

function json(data, status = 200, extra = {}) {
  return Response.json(data, { status, headers: { ...headers, ...extra } });
}

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function digest(token) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));
}

async function verify(password, env) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const candidate = hex(await crypto.subtle.deriveBits({
    name: "PBKDF2", salt: encoder.encode(env.ADMIN_PASSWORD_SALT), iterations: 100000, hash: "SHA-256",
  }, key, 256));
  let mismatch = 0;
  for (let i = 0; i < 64; i++) mismatch |= candidate.charCodeAt(i) ^ env.ADMIN_PASSWORD_HASH.charCodeAt(i);
  return mismatch === 0;
}

function cookie(value, maxAge) {
  return `${sessionCookie}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

async function getSession(request, db, now) {
  const found = request.headers.get("Cookie")?.match(/(?:^|;\s*)__Host-bhagat_session=([a-f0-9]{64})(?:;|$)/);
  if (!found) return null;
  const hash = await digest(found[1]);
  const session = await db.prepare("SELECT token_hash FROM workspace_sessions WHERE token_hash=? AND expires>?")
    .bind(hash, now).first();
  return session?.token_hash ?? null;
}

async function login(request, env, now) {
  const { email, password } = await request.json();
  if (typeof email !== "string" || typeof password !== "string" || !password || password.length > 256) {
    return json({ error: "Enter a valid email address and password." }, 400);
  }
  if (!/^[a-f0-9]{64}$/.test(env.ADMIN_PASSWORD_HASH ?? "") || !env.ADMIN_PASSWORD_SALT) {
    return json({ error: "Sign-in is temporarily unavailable." }, 503);
  }

  const bucket = Math.floor(now / 300);
  const db = env.DB;
  const limit = await db.prepare(`INSERT INTO login_limits(bucket, attempts) VALUES (?, 1)
    ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<12 RETURNING attempts`).bind(bucket).first();
  if (!limit) return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  const correctPassword = await verify(password, env);
  if (!correctPassword || email.trim().toLowerCase() !== account) {
    return json({ error: "Email address or password is incorrect." }, 401);
  }

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const previous = await getSession(request, db, now);
  await db.batch([
    db.prepare("DELETE FROM login_limits WHERE bucket<=?").bind(bucket),
    db.prepare("DELETE FROM workspace_sessions WHERE expires<=? OR token_hash=?").bind(now, previous ?? ""),
    db.prepare("INSERT INTO workspace_sessions(token_hash, expires) VALUES (?, ?)").bind(await digest(token), now + lifetime),
  ]);
  return json({ email: account }, 200, { "Set-Cookie": cookie(token, lifetime) });
}

async function readSection(db, section) {
  const row = await db.prepare("SELECT content, revision FROM workspace_sections WHERE section=?").bind(section).first();
  return row ? { value: JSON.parse(row.content), revision: row.revision } : { value: null, revision: 0 };
}

async function writeSection(request, db, section) {
  const body = await request.text();
  if (body.length > 1_600_000) return json({ error: "Settings exceed the upload limit." }, 413);
  const { value, revision } = JSON.parse(body);
  if (!value || typeof value !== "object" || !Number.isSafeInteger(revision) || revision < 0) {
    return json({ error: "Invalid settings." }, 400);
  }

  const content = JSON.stringify(value);
  const result = revision === 0
    ? await db.prepare("INSERT INTO workspace_sections(section, content, revision) VALUES (?, ?, 1) ON CONFLICT DO NOTHING")
      .bind(section, content).run()
    : await db.prepare("UPDATE workspace_sections SET content=?, revision=revision+1 WHERE section=? AND revision=?")
      .bind(content, section, revision).run();
  if (!result.meta.changes) return json({ error: "Someone saved this section first. Reload to get the latest version." }, 409);
  return json({ revision: revision + 1 });
}

function asset(path, method) {
  const file = assets[path];
  if (!file) return new Response("Not found", { status: 404, headers });
  return new Response(method === "HEAD" ? null : Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0)), {
    headers: { ...headers, "Content-Type": file.type },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const now = Math.floor(Date.now() / 1000);

    try {
      if (method !== "GET" && method !== "HEAD" && request.headers.get("Origin") !== url.origin) {
        return json({ error: "Request origin is invalid." }, 403);
      }

      if (path === "/api/login" && method === "POST") return await login(request, env, now);
      if (path === "/" || path === "/index.html" || path === "/login.js" || path === "/styles.css" || path.startsWith("/assets/")) {
        return ["GET", "HEAD"].includes(method) ? asset(path === "/" ? "/index.html" : path, method) : json({ error: "Method not allowed." }, 405);
      }

      const token = await getSession(request, env.DB, now);
      if (path === "/workspace" && !token) {
        return new Response(null, { status: 303, headers: { ...headers, Location: "/" } });
      }
      if (!token) return json({ error: "Sign in to continue." }, 401);
      if (path === "/api/session" && method === "GET") return json({ email: account });
      if (path === "/api/logout" && method === "POST") {
        await env.DB.prepare("DELETE FROM workspace_sessions WHERE token_hash=?").bind(token).run();
        return json({}, 200, { "Set-Cookie": cookie("", 0) });
      }

      if (path.startsWith("/api/sections/")) {
        const section = path.slice("/api/sections/".length);
        if (!sections.has(section)) return json({ error: "Section not found." }, 404);
        if (method === "GET") return json(await readSection(env.DB, section));
        if (method === "PUT") return await writeSection(request, env.DB, section);
      }

      if (method === "GET" || method === "HEAD") return asset(path === "/workspace" ? "/workspace.html" : path, method);
      return json({ error: "Method not allowed." }, 405);
    } catch (error) {
      if (error instanceof SyntaxError) return json({ error: "Invalid request." }, 400);
      console.error("Workspace request failed", error.message);
      return json({ error: "The workspace could not complete this request. Try again." }, 500);
    }
  },
};
