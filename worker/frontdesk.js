import { clinicDateTime, nextVisitActions, worklistSummary } from "./visits.js";

const visitColumns = "id, label, date, time, service, doctor, source, visit, lab, ipd, pharmacy";
const legacyMarker = "clinic-visits-imported";
const visitRoles = new Set(["admin", "frontdesk", "doctor", "lab", "ipd", "pharmacy"]);
const visitId = /^BH-V-[A-F0-9]{32}$/;

const validDate = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const validTime = (time) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);

async function importLegacyVisits(db) {
  if (await db.prepare("SELECT 1 FROM workspace_sections WHERE section=?").bind(legacyMarker).first()) return;

  // Older deployments saved the worklist as a single section. Import it once, atomically with the marker.
  await db.batch([
    db.prepare(`INSERT INTO clinic_visits (${visitColumns})
      SELECT json_extract(item.value, '$.id'), json_extract(item.value, '$.label'),
        json_extract(item.value, '$.date'), json_extract(item.value, '$.time'),
        json_extract(item.value, '$.service'), json_extract(item.value, '$.doctor'),
        'appointment', json_extract(item.value, '$.visit'), json_extract(item.value, '$.lab'),
        json_extract(item.value, '$.ipd'), json_extract(item.value, '$.pharmacy')
      FROM workspace_sections AS section, json_each(section.content) AS item
      WHERE section.section='clinic-worklist' AND NOT EXISTS (SELECT 1 FROM workspace_sections WHERE section=?)
      ON CONFLICT(id) DO NOTHING`).bind(legacyMarker),
    db.prepare("INSERT INTO workspace_sections(section, content, revision) VALUES (?, 'true', 1) ON CONFLICT DO NOTHING").bind(legacyMarker),
  ]);
}

function formatVisit(row, role) {
  if (role === "admin" || role === "doctor") return row;
  const { lab, ipd, pharmacy, ...visit } = row;
  if (role === "lab") visit.lab = lab;
  if (role === "ipd") visit.ipd = ipd;
  if (role === "pharmacy") visit.pharmacy = pharmacy;
  return visit;
}

async function listVisits(db, url, role, json) {
  const date = url.searchParams.get("date");
  if (date !== null && !validDate(date)) return json({ error: "Choose a valid queue date." }, 400);
  const department = ["lab", "ipd", "pharmacy"].includes(role) ? role : null;
  const conditions = [date !== null ? "date=?" : "", department ? `${department}<>''` : ""].filter(Boolean);
  const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
  let statement = db.prepare(`SELECT ${visitColumns} FROM clinic_visits${where} ORDER BY date DESC, time DESC, id`);
  if (date !== null) statement = statement.bind(date);
  const { results } = await statement.all();
  return json({ visits: results.map((row) => formatVisit(row, role)), ...clinicDateTime() });
}

async function createVisit(request, db, now, lookups, json) {
  const body = await request.json();
  const { id, label, source, service, doctor = "" } = body ?? {};
  if (typeof id !== "string" || !visitId.test(id) || typeof label !== "string" || !label.trim() || label.trim().length > 120 ||
      !["walk-in", "appointment"].includes(source) || typeof service !== "string" || typeof doctor !== "string") {
    return json({ error: "Enter a patient name and choose an appointment service." }, 400);
  }
  const walkIn = source === "walk-in";
  const slot = walkIn ? clinicDateTime(new Date(now * 1000)) : body;
  if (!validDate(slot.date) || !validTime(slot.time)) return json({ error: "Enter a valid visit date and time." }, 400);

  const existing = await db.prepare(`SELECT ${visitColumns} FROM clinic_visits WHERE id=?`).bind(id).first();
  if (existing) return sameVisit(existing, { source, label, service, doctor, slot }, json);

  const options = await lookups();
  if (!options.services.some((item) => item.id === service) || (doctor && !options.doctors.some((item) => item.id === doctor))) {
    return json({ error: "Choose a service and doctor from the current list." }, 400);
  }
  const selected = await db.prepare(`INSERT INTO clinic_visits (id, label, date, time, service, doctor, source, visit)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING ${visitColumns}`)
    .bind(id, label.trim(), slot.date, slot.time, service, doctor, source, walkIn ? "Arrived" : "Booked").first();
  if (selected) return json({ visit: formatVisit(selected, "frontdesk") }, 201);
  const concurrent = await db.prepare(`SELECT ${visitColumns} FROM clinic_visits WHERE id=?`).bind(id).first();
  return sameVisit(concurrent, { source, label, service, doctor, slot }, json);
}

function sameVisit(row, { source, label, service, doctor, slot }, json) {
  if (row.source === source && row.label === label.trim() && row.service === service && row.doctor === doctor &&
      (source === "walk-in" || (row.date === slot.date && row.time === slot.time))) {
    return json({ visit: formatVisit(row, "frontdesk") });
  }
  return json({ error: "That visit ID is already in use." }, 409);
}

async function moveVisit(request, db, id, role, json) {
  const { field, status } = await request.json() ?? {};
  const row = await db.prepare(`SELECT ${visitColumns} FROM clinic_visits WHERE id=?`).bind(id).first();
  if (!row || (["lab", "ipd", "pharmacy"].includes(role) && !row[role])) {
    return json({ error: "Visit not found." }, 404);
  }
  const action = nextVisitActions(role, row).find(([key, next]) => key === field && next === status);
  if (!action) return json({ error: "That action is unavailable for your role or the visit has already changed." }, 409);

  const updated = await db.prepare(`UPDATE clinic_visits SET ${action[0]}=? WHERE id=? AND ${action[0]}=? AND visit=? RETURNING ${visitColumns}`)
    .bind(status, id, row[field], row.visit).first();
  if (!updated) return json({ error: "The visit changed. Refresh the queue and try again." }, 409);
  return json({ visit: formatVisit(updated, role) });
}

export async function handleVisitRequest(request, url, { db, role, now, lookups, json }) {
  const path = url.pathname;
  const allowed = path === "/api/visits/summary" ? ["admin", "reports"].includes(role) : visitRoles.has(role);
  if (!allowed) return json({ error: "Your role does not have access to this queue." }, 403);
  if (path === "/api/visits/lookups" && request.method === "GET") return json(await lookups());
  if (path === "/api/visits" && request.method === "POST" && !["admin", "frontdesk"].includes(role)) {
    return json({ error: "Your role cannot register visits." }, 403);
  }
  await importLegacyVisits(db);
  if (path === "/api/visits/summary" && request.method === "GET") {
    const { results } = await db.prepare("SELECT visit, lab, ipd, pharmacy FROM clinic_visits").all();
    return json({ summary: worklistSummary(results) });
  }
  if (path === "/api/visits" && request.method === "GET") return listVisits(db, url, role, json);
  if (path === "/api/visits" && request.method === "POST") return createVisit(request, db, now, lookups, json);
  if (request.method === "PATCH" && /^\/api\/visits\/[A-Za-z0-9-]{1,64}$/.test(path)) {
    return moveVisit(request, db, path.slice("/api/visits/".length), role, json);
  }
  return json({ error: "Queue action not found." }, 404);
}
