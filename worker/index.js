import { roleWorkspaces } from "./access.js";
import { handleVisitRequest } from "./frontdesk.js";
import { handleClinical } from "./clinical.js";

const account = "admin@bhagathealth.example";
const credentialSection = "admin-password";
const starterPasswordChangedOn = "2026-11-25";
const dayMillis = 86_400_000;
const clinicDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});
const sections = new Set(["staff", "referrals", "vendors", "appointments", "other-services",
  "clinic", "registration", "discharge-print", "lab-print", "billing", "bill-print",
  "pharmacy", "pharmacy-print", "lab", "departments", "payers",
  "form-templates", "eye-library", "branch-totals", "update-preferences"]);
const encoder = new TextEncoder();
const lifetime = 8 * 60 * 60;
const sessionCookie = "__Host-bhagat_session";
const demoAssets = new Set([
  "/workspace.css", "/other.css", "/modules.css", "/workspace.js", "/schema.js", "/forms.js",
  "/other.js", "/templates.js", "/launcher.js", "/account.js", "/modules.js", "/robin.js",
  "/robin-data.js", "/demo.js", "/access.js", "/visits.js", "/accounts.js",
  "/clinical.js", "/clinical.css", "/rx-language.js", "/clinical-demo.js",
]);
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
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

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({
    name: "PBKDF2", salt: encoder.encode(salt), iterations: 100000, hash: "SHA-256",
  }, key, 256));
}

async function verify(password, credential) {
  const candidate = await passwordHash(password, credential.salt);
  let mismatch = 0;
  for (let i = 0; i < 64; i++) mismatch |= candidate.charCodeAt(i) ^ credential.hash.charCodeAt(i);
  return mismatch === 0;
}

async function getCredential(env) {
  const { value, revision } = await readSection(env.DB, credentialSection);
  return { ...(value ?? { hash: env.ADMIN_PASSWORD_HASH, salt: env.ADMIN_PASSWORD_SALT, changedOn: starterPasswordChangedOn }),
    revision, role: "admin", email: account, name: "Administrator" };
}

function dayInClinic(now) {
  const parts = clinicDate.formatToParts(new Date(now * 1000));
  return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type).value).join("-");
}

function accountStatus(credential, now) {
  const [year, month, day] = credential.changedOn.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + 6, 0)).getUTCDate();
  const expires = new Date(Date.UTC(year, month + 5, Math.min(day, lastDay)));
  const daysRemaining = Math.round((expires.getTime() - Date.parse(dayInClinic(now))) / dayMillis);
  return { email: credential.email, name: credential.name, role: credential.role, changedOn: credential.changedOn,
    expiresOn: expires.toISOString().slice(0, 10), daysRemaining,
    firstSignIn: Boolean(credential.mustChange), mustChangePassword: Boolean(credential.mustChange) || daysRemaining <= 0 };
}

function cookie(value, maxAge) {
  return `${sessionCookie}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function sessionHash(token, credential) {
  // Honor existing cookies for the starter password. A rotation changes the session namespace.
  return digest(credential.revision ? `${token}:${credential.salt}` : token);
}

async function getSession(request, env, now) {
  const found = request.headers.get("Cookie")?.match(/(?:^|;\s*)__Host-bhagat_session=([a-f0-9]{64})(?:;|$)/);
  if (!found) return null;
  const db = env.DB;
  const token = await digest(found[1]);
  const staff = await db.prepare(`SELECT a.email, a.name, a.role, a.hash, a.salt, a.changed_on AS changedOn,
      a.must_change AS mustChange FROM workspace_sessions s JOIN workspace_accounts a ON a.email=s.user_email
      WHERE s.token_hash=? AND s.expires>? AND a.active=1 AND s.credential_salt=a.salt`).bind(token, now).first();
  if (staff) return { token, credential: staff };

  const credential = await getCredential(env);
  const adminToken = await sessionHash(found[1], credential);
  const admin = await db.prepare("SELECT token_hash FROM workspace_sessions WHERE token_hash=? AND expires>? AND user_email IS NULL")
    .bind(adminToken, now).first();
  return admin ? { token: adminToken, credential } : null;
}

function takePasswordAttempt(db, bucket) {
  return db.prepare(`INSERT INTO login_limits(bucket, attempts) VALUES (?, 1)
    ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<12 RETURNING attempts`).bind(bucket).first();
}

async function login(request, env, now) {
  const { email, password } = await request.json() ?? {};
  if (typeof email !== "string" || typeof password !== "string" || !password || password.length > 256) {
    return json({ error: "Enter a valid email address and password." }, 400);
  }
  const bucket = Math.floor(now / 300);
  const db = env.DB;
  if (!await takePasswordAttempt(db, bucket)) {
    return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  }
  const address = email.trim().toLowerCase();
  const admin = await getCredential(env);
  const staff = address === account ? null : await db.prepare(`SELECT email, name, role, hash, salt, changed_on AS changedOn,
    must_change AS mustChange FROM workspace_accounts WHERE email=? AND active=1`).bind(address).first();
  const credential = staff ?? admin;
  if (!/^[a-f0-9]{64}$/.test(credential.hash ?? "") || !credential.salt) {
    return json({ error: "Sign-in is temporarily unavailable." }, 503);
  }
  if (!await verify(password, credential) || address !== credential.email) {
    return json({ error: "Email address or password is incorrect." }, 401);
  }

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const previous = await getSession(request, env, now);
  await db.batch([
    db.prepare("DELETE FROM login_limits WHERE bucket<=?").bind(bucket),
    db.prepare("DELETE FROM workspace_sessions WHERE expires<=? OR token_hash=?").bind(now, previous?.token ?? ""),
    db.prepare("INSERT INTO workspace_sessions(token_hash, expires, user_email, credential_salt) VALUES (?, ?, ?, ?)")
      .bind(staff ? await digest(token) : await sessionHash(token, credential), now + lifetime, staff?.email ?? null, staff?.salt ?? null),
  ]);
  return json(accountStatus(credential, now), 200, { "Set-Cookie": cookie(token, lifetime) });
}

async function changePassword(request, db, credential, now) {
  const { currentPassword, newPassword } = await request.json() ?? {};
  if (typeof currentPassword !== "string" || !currentPassword.length || currentPassword.length > 256 ||
    typeof newPassword !== "string" || newPassword.length < 15 || newPassword.length > 256 || !newPassword.trim()) {
    return json({ error: "Enter your current password and a new password with 15 to 256 characters." }, 400);
  }
  if (!await takePasswordAttempt(db, Math.floor(now / 300))) {
    return json({ error: "Too many attempts. Try again in a few minutes." }, 429);
  }
  if (!await verify(currentPassword, credential)) {
    return json({ error: "The current password is incorrect." }, 400);
  }
  if (newPassword === currentPassword) return json({ error: "Choose a different password." }, 400);

  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const next = { hash: await passwordHash(newPassword, salt), salt, changedOn: dayInClinic(now) };
  const saved = credential.role === "admin" ? await persistSection(db, credentialSection, next, credential.revision)
    : await db.prepare(`UPDATE workspace_accounts SET hash=?, salt=?, changed_on=?, must_change=0
        WHERE email=? AND salt=? AND active=1 RETURNING email`)
      .bind(next.hash, next.salt, next.changedOn, credential.email, credential.salt).first();
  if (!saved) {
    return json({ error: "The password has changed in another session. Sign in again." }, 409);
  }
  return json(accountStatus({ ...credential, ...next, mustChange: false }, now), 200, { "Set-Cookie": cookie("", 0) });
}

async function manageAccounts(request, db, now) {
  if (request.method === "GET") {
    const { results } = await db.prepare("SELECT email, name, role, active FROM workspace_accounts ORDER BY name COLLATE NOCASE, email").all();
    return json({ accounts: results });
  }
  const { name, email, password, role, active } = await request.json() ?? {};
  const address = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254 || address === account) {
    return json({ error: "Enter a valid staff email address." }, 400);
  }
  if (request.method === "PATCH") {
    if (typeof active !== "boolean") return json({ error: "Choose an account status." }, 400);
    const [updated] = await db.batch([
      db.prepare("UPDATE workspace_accounts SET active=? WHERE email=?").bind(Number(active), address),
      db.prepare("DELETE FROM workspace_sessions WHERE user_email=? AND ?=0").bind(address, Number(active)),
    ]);
    return updated.meta.changes ? json({}) : json({ error: "Staff account not found." }, 404);
  }
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120 || !Object.hasOwn(roleWorkspaces, role) ||
    typeof password !== "string" || !password.trim() || password.length < 15 || password.length > 256) {
    return json({ error: "Enter a name, a workspace role and a temporary password with 15 to 256 characters." }, 400);
  }
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const inserted = await db.prepare(`INSERT INTO workspace_accounts(email, name, role, hash, salt, changed_on)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING email`)
    .bind(address, name.trim(), role, await passwordHash(password, salt), salt, dayInClinic(now)).first();
  return inserted ? json({}, 201) : json({ error: "That email already has a staff account." }, 409);
}

async function readSection(db, section) {
  const row = await db.prepare("SELECT content, revision FROM workspace_sections WHERE section=?").bind(section).first();
  return row ? { value: JSON.parse(row.content), revision: row.revision } : { value: null, revision: 0 };
}

const appointmentUpgrade = new Map(formerAppointmentCatalog.map((row, index) => [row.id, {
  previous: row, imported: appointmentCatalog[index],
}]));

function withAppointmentCatalogue(rows) {
  if (!Array.isArray(rows)) return appointmentCatalog;
  const reserved = new Set(rows.flatMap((row) => {
    const id = row?.serviceId || row?.id;
    return typeof id === "string" ? [id.toLowerCase()] : [];
  }));
  return rows.map((row) => {
    const match = appointmentUpgrade.get(row.id);
    if (!match || Object.hasOwn(row, "serviceId")) return row;
    const { previous, imported } = match;
    const updated = { ...row, serviceId: reserved.has(imported.serviceId) ? "" : imported.serviceId };
    for (const key of ["name", "owner"]) {
      if (row[key] === previous[key] || row[key] === undefined) updated[key] = imported[key];
    }
    return updated;
  });
}

async function visitLookups(db) {
  const [appointments, staff] = await Promise.all([readSection(db, "appointments"), readSection(db, "staff")]);
  const safeOption = ({ id, name }) => ({ id, name });
  return {
    services: withAppointmentCatalogue(appointments.value).map(safeOption),
    doctors: [...defaultDoctors.imported, ...(staff.value ?? defaultDoctors.staff).filter((row) => row.role === "Doctor")].map(safeOption),
  };
}

async function writeSection(request, db, section) {
  const body = await request.text();
  if (body.length > 1_600_000) return json({ error: "Settings exceed the upload limit." }, 413);
  const { value, revision } = JSON.parse(body);
  if (!value || typeof value !== "object" || !Number.isSafeInteger(revision) || revision < 0) {
    return json({ error: "Invalid settings." }, 400);
  }

  if (!validAdditionalSection(section, value)) return json({ error: "The section contains invalid records." }, 400);
  if (!await persistSection(db, section, value, revision)) {
    return json({ error: "Someone saved this section first. Reload to get the latest version." }, 409);
  }
  return json({ revision: revision + 1 });
}

async function persistSection(db, section, value, revision) {
  const content = JSON.stringify(value);
  const result = revision === 0
    ? await db.prepare("INSERT INTO workspace_sections(section, content, revision) VALUES (?, ?, 1) ON CONFLICT DO NOTHING")
      .bind(section, content).run()
    : await db.prepare("UPDATE workspace_sections SET content=?, revision=revision+1 WHERE section=? AND revision=?")
      .bind(content, section, revision).run();
  return Boolean(result.meta.changes);
}

function validCalendarDay(day) {
  return Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

function validAdditionalSection(section, value) {
  const str = (text, max) => typeof text === "string" && text.trim().length > 0 && text.length <= max;
  const validRows = (limit, validate) => Array.isArray(value) && value.length <= limit &&
    value.every((row) => row && str(row.id, 64) && validate(row)) &&
    new Set(value.map((row) => row.id)).size === value.length;
  if (section === "appointments") return validRows(10000, (row) => row.serviceId === undefined ||
    (typeof row.serviceId === "string" && (row.serviceId === "" || /^[0-9A-Za-z-]{1,40}$/.test(row.serviceId)))) &&
    new Set(value.map((row) => (row.serviceId || row.id).toLowerCase())).size === value.length;
  if (section === "form-templates") return validRows(200, (row) => str(row.name, 120) &&
    ["Doctor", "IPD", "Both"].includes(row.access) && str(row.html, 48_000));
  if (section === "eye-library") return validRows(500, (row) => str(row.label, 140) && str(row.category, 40));
  if (section === "branch-totals") return validRows(2500, (row) => str(row.branch, 120) &&
    typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
    validCalendarDay(row.date) &&
    [row.registrations, row.billedPatients, row.billed, row.collected]
      .every((number) => Number.isSafeInteger(number) && number >= 0 && number <= 1_000_000_000_000)) &&
    new Set(value.map((row) => JSON.stringify([row.branch.toLowerCase().trim(), row.date]))).size === value.length;
  if (section === "update-preferences") return !Array.isArray(value) && Object.keys(value).length <= 20 &&
    Object.values(value).every((item) => item && typeof item.saved === "boolean" &&
      ["helpful", "unhelpful", ""].includes(item.feedback));
  return true;
}

const mockPatients = [
  { id: "DEMO-1001", name: "Sample patient A", identity: 1 },
  { id: "DEMO-1002", name: "Sample patient A (duplicate)", identity: 1 },
  { id: "DEMO-1003", name: "Sample patient B", identity: 2 },
  { id: "DEMO-1004", name: "Sample patient B (duplicate)", identity: 2 },
];

async function patientMerges(request, db, now) {
  const section = "demo-patient-merge-history";
  const { value, revision } = await readSection(db, section);
  const history = value ?? [];
  if (request.method === "GET") {
    return json({
      patients: mockPatients.map(({ id, name }) => ({ id, name, mergedInto: history.find((row) => row.fromId === id)?.toId ?? "" })),
      history,
    });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const body = await request.json();
  const find = (input) => typeof input === "string" && mockPatients.find(({ id }) => id === input.trim().toUpperCase());
  const from = find(body?.from);
  const to = find(body?.to);
  if (!from || !to) return json({ error: "Choose two patient IDs from the sample directory." }, 400);
  if (from.id === to.id) return json({ error: "Choose a different ID for the record to keep." }, 400);
  if (from.identity !== to.identity) return json({ error: "These records belong to different sample patients." }, 409);
  const existing = history.find((row) => row.fromId === from.id);
  if (existing?.toId === to.id) return json({ merged: existing });
  if (existing || history.some((row) => row.fromId === to.id)) {
    return json({ error: "One of the records has already been merged. Choose two active records." }, 409);
  }

  const merged = { fromId: from.id, fromName: from.name, toId: to.id, toName: to.name,
    staff: "Administrator", time: new Date(now * 1000).toISOString() };
  if (!await persistSection(db, section, [merged, ...history], revision)) {
    return json({ error: "Merge history changed. Review the records and try again." }, 409);
  }
  return json({ merged });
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

      if (path === "/demo" || demoAssets.has(path)) {
        return ["GET", "HEAD"].includes(method) ? asset(path === "/demo" ? "/workspace.html" : path, method)
          : json({ error: "Method not allowed." }, 405);
      }

      const session = await getSession(request, env, now);
      if (path === "/workspace" && !session) {
        return new Response(null, { status: 303, headers: { ...headers, Location: "/" } });
      }
      if (!session) return json({ error: "Sign in to continue." }, 401);
      const { token, credential } = session;
      const status = accountStatus(credential, now);
      if (path === "/api/session" && method === "GET") return json(status);
      if (path === "/api/logout" && method === "POST") {
        await env.DB.prepare("DELETE FROM workspace_sessions WHERE token_hash=?").bind(token).run();
        return json({}, 200, { "Set-Cookie": cookie("", 0) });
      }

      if (path === "/api/change-password" && method === "POST") {
        return await changePassword(request, env.DB, credential, now);
      }
      if (path.startsWith("/api/") && status.mustChangePassword) {
        return json({ code: "password_expired", error: "Change your password to continue." }, 403);
      }

      if (path === "/api/visits" || path.startsWith("/api/visits/")) {
        return await handleVisitRequest(request, url, { db: env.DB, role: status.role, now, json, lookups: () => visitLookups(env.DB) });
      }
      if (path.startsWith("/api/clinical/")) return await handleClinical(request, url, { env, actor: credential, now, json });
      if (path.startsWith("/api/") && status.role !== "admin") {
        return json({ error: "Your role does not have access to this area." }, 403);
      }
      if (path === "/api/accounts") return await manageAccounts(request, env.DB, now);

      if (path === "/api/patient-merges") return await patientMerges(request, env.DB, now);

      if (path.startsWith("/api/sections/")) {
        const section = path.slice("/api/sections/".length);
        if (!sections.has(section)) return json({ error: "Section not found." }, 404);
        if (method === "GET") {
          const result = await readSection(env.DB, section);
          if (section === "appointments") result.value = withAppointmentCatalogue(result.value);
          return json(result);
        }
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
