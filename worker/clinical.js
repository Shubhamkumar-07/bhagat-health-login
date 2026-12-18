import { mealKeys, timingKeys, validLanguage } from "./rx-language.js";
import { connectionStatus, enqueueNotice, getEngagement, saveContact, sendNotice, startMaskedCall } from "./engagement.js";
import { prescriptionBundle } from "./rx-fhir.js";

const maxScan = 5 * 1024 * 1024;
const clinicalRoles = new Set(["admin", "doctor"]);
const field = (input, max, needed = false) => typeof input === "string" && input.length <= max && (!needed || Boolean(input.trim()));
const compact = (data, keys) => Object.fromEntries(keys.map((key) => [key, data[key].trim()]));
const drugFields = { generic: 140, brand: 140, strength: 70, form: 70 };

function drugDetails(input) {
  if (!input || !Object.entries(drugFields).every(([key, max]) => field(input[key], max, key === "generic"))) return null;
  return compact(input, Object.keys(drugFields));
}

function cleanRx(input, issue) {
  const limits = { registration: 80, designation: 100, clinic: 140, clinicAddress: 320, notes: 1800, patientId: 80 };
  if (input && input.patientId === undefined) input = { ...input, patientId: "" };
  if (!input || !validLanguage(input.language) || !Array.isArray(input.medicines) || !input.medicines.length || input.medicines.length > 30 ||
      !Object.entries(limits).every(([key, max]) => field(input[key], max, issue && !["notes", "patientId"].includes(key)))) return null;
  const medicines = [];
  for (const row of input.medicines) {
    const drug = drugDetails(row);
    if (!drug || !field(row.dose, 120, issue) || !field(row.duration, 120) || !field(row.instructions, 500) ||
        !mealKeys.includes(row.meal ?? "") ||
        !Array.isArray(row.timing) || row.timing.length > timingKeys.length || row.timing.some((key) => !timingKeys.includes(key)) ||
        (issue && !row.timing.length && !row.instructions.trim())) return null;
    medicines.push({ ...drug, ...compact(row, ["dose", "duration", "instructions"]), meal: row.meal ?? "",
      timing: timingKeys.filter((key) => row.timing.includes(key)) });
  }
  return { ...compact(input, Object.keys(limits)), language: input.language, medicines };
}

async function readRx(db, visitId) {
  const row = await db.prepare("SELECT body, revision, author, issued_at FROM clinical_prescriptions WHERE visit_id=?").bind(visitId).first();
  return row ? { ...row, body: JSON.parse(row.body) } : null;
}

async function prescriberDefaults(db, actor) {
  if (actor.role !== "doctor") return {};
  const row = await db.prepare(`SELECT json_extract(body,'$.registration') AS registration,
      json_extract(body,'$.designation') AS designation, json_extract(body,'$.clinic') AS clinic,
      json_extract(body,'$.clinicAddress') AS clinicAddress FROM clinical_prescriptions
    WHERE author=? AND issued_at IS NOT NULL ORDER BY issued_at DESC LIMIT 1`).bind(actor.email).first();
  return row ?? {};
}

async function saveRx(request, env, visit, actor, time, json) {
  const { body, revision, issue, notify } = await request.json() ?? {};
  if (!Number.isSafeInteger(revision) || revision < 0 || typeof issue !== "boolean" || typeof notify !== "boolean") {
    return json({ error: "Invalid prescription revision." }, 400);
  }
  const rx = cleanRx(body, issue);
  if (!rx) return json({ error: "Enter a generic name for every medicine. To issue, complete the prescriber details, dosage and timing or directions for each medicine." }, 400);
  if (issue && !["In consultation", "Reviewed"].includes(visit.visit)) {
    return json({ error: "Start the consultation before issuing a prescription." }, 409);
  }
  const current = await readRx(env.DB, visit.id);
  const noticeId = `rx:${visit.id}`;
  const snapshot = { ...rx, prescriber: actor.name, patient: visit.label, visitDate: visit.date,
    encounterStatus: visit.visit === "Reviewed" ? "finished" : "in-progress" };
  if (current?.issued_at && current.author === actor.email && issue && current.revision === revision + 1 &&
      JSON.stringify(current.body) === JSON.stringify({ ...snapshot, encounterStatus: current.body.encounterStatus })) {
    return json({ rx: current, engagement: await getEngagement(env.DB, visit.id) });
  }
  if (current && (current.issued_at || current.author !== actor.email)) {
    return json({ error: "This prescription is issued or belongs to another prescriber." }, 409);
  }

  const db = env.DB;
  const content = JSON.stringify(snapshot);
  const write = revision === 0 ? db.prepare(`INSERT INTO clinical_prescriptions(visit_id,author,body,revision,issued_at)
    VALUES (?,?,?,1,?) ON CONFLICT(visit_id) DO NOTHING`).bind(visit.id, actor.email, content, issue ? time : null)
    : db.prepare(`UPDATE clinical_prescriptions SET body=?, revision=revision+1, issued_at=?
      WHERE visit_id=? AND author=? AND revision=? AND issued_at IS NULL`).bind(content, issue ? time : null, visit.id, actor.email, revision);
  const shouldNotify = issue && notify;
  const [saved] = await db.batch([write, ...(shouldNotify ? [enqueueNotice(db, {
    id: noticeId, visitId: visit.id, event: "rx_ready", time, requirePreviousChange: true,
  })] : [])]);
  if (!saved.meta.changes) return json({ error: "The prescription changed in another session. Reopen it before saving." }, 409);
  if (shouldNotify) await sendNotice(env, visit.id, noticeId, time).catch(() => false);
  return json({ rx: await readRx(db, visit.id), engagement: await getEngagement(db, visit.id) });
}

async function boundedForm(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const parts = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxScan + 32768) { await reader.cancel(); return null; }
    parts.push(value);
  }
  return new Response(new Blob(parts), { headers: { "Content-Type": request.headers.get("Content-Type") ?? "" } }).formData();
}

async function scanMime(file) {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const signatures = [["application/pdf", [37,80,68,70,45]], ["image/jpeg", [255,216,255]], ["image/png", [137,80,78,71,13,10,26,10]]];
  return signatures.find(([, signature]) => signature.every((byte, i) => head[i] === byte))?.[0];
}

async function uploadScan(request, env, visitId, actor, time, json) {
  if (!env.BUCKET) return json({ error: "Private scan storage is awaiting setup." }, 503);
  const data = await boundedForm(request).catch(() => null);
  const file = data?.get("scan");
  const kind = data?.get("kind");
  const notify = kind === "lab" && data?.get("notify") === "yes";
  if (!(file instanceof File) || !["lab", "prescription"].includes(kind) || !file.size || file.size > maxScan) {
    return json({ error: "Choose a lab report or prescription file up to 5 MB." }, 400);
  }
  const mime = await scanMime(file);
  if (!mime) return json({ error: "Upload a PDF, JPEG or PNG scan." }, 400);
  const id = crypto.randomUUID();
  const objectKey = "clinical-scan/" + id;
  const name = file.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200) || "Scan";
  await env.BUCKET.put(objectKey, file, { httpMetadata: { contentType: mime } });
  try {
    const db = env.DB;
    const insert = db.prepare(`INSERT INTO clinical_scans(id,visit_id,kind,name,mime,size,uploader,uploaded_at) VALUES (?,?,?,?,?,?,?,?)`)
      .bind(id, visitId, kind, name, mime, file.size, actor.email, time);
    await db.batch([insert, ...(notify ? [enqueueNotice(db, { id, visitId, event: "lab_scan_ready", time })] : [])]);
  } catch (error) {
    if (!await env.DB.prepare("SELECT id FROM clinical_scans WHERE id=?").bind(id).first()) await env.BUCKET.delete(objectKey);
    throw error;
  }
  if (notify) await sendNotice(env, visitId, id, time).catch(() => false);
  return json({ scan: { id, name, kind, size: file.size, mime, uploaded_at: time }, engagement: await getEngagement(env.DB, visitId) }, 201);
}

async function downloadScan(env, visitId, id, json) {
  const scan = await env.DB.prepare("SELECT mime FROM clinical_scans WHERE visit_id=? AND id=?").bind(visitId, id).first();
  const object = scan && env.BUCKET ? await env.BUCKET.get("clinical-scan/" + id) : null;
  if (!object) return json({ error: "Scan is unavailable." }, 404);
  const extension = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" }[scan.mime];
  return new Response(object.body, { headers: { "Content-Type": scan.mime, "Content-Disposition": `attachment; filename="clinical-scan.${extension}"`,
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" } });
}

async function clinicalSettings(request, env, actor, time, json) {
  if (actor.role !== "admin") return json({ error: "Only administrators can manage clinical settings." }, 403);
  const db = env.DB;
  if (request.method === "GET") {
    const { results } = await db.prepare("SELECT milestone, status, evidence, updated_at FROM clinical_abdm_milestones ORDER BY milestone").all();
    return json({ milestones: results, connections: connectionStatus(env) });
  }
  if (request.method !== "PUT") return json({ error: "Method not allowed." }, 405);
  const { milestone, status, evidence } = await request.json() ?? {};
  if (!["M1", "M2", "M3"].includes(milestone) || !["not_started", "in_progress", "sandbox_tested"].includes(status) ||
      !field(evidence, 380, status === "sandbox_tested")) return json({ error: "Add a sandbox test reference when marking a milestone tested." }, 400);
  await db.prepare(`INSERT INTO clinical_abdm_milestones(milestone,status,evidence,updated_by,updated_at) VALUES (?,?,?,?,?)
    ON CONFLICT(milestone) DO UPDATE SET status=excluded.status, evidence=excluded.evidence, updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
    .bind(milestone, status, evidence.trim(), actor.email, time).run();
  return json({});
}

async function catalogue(request, db, actor, json) {
  if (request.method === "GET") {
    const { results } = await db.prepare("SELECT id,generic,brand,strength,form FROM clinical_drugs ORDER BY generic COLLATE NOCASE, brand COLLATE NOCASE").all();
    return json({ drugs: results });
  }
  if (actor.role !== "admin" || request.method !== "POST") return json({ error: "Only administrators can add catalogue entries." }, 403);
  const drug = drugDetails(await request.json());
  if (!drug) return json({ error: "Enter a generic name and use the catalogue field limits." }, 400);
  const result = await db.prepare(`INSERT INTO clinical_drugs(id,generic,brand,strength,form) VALUES (?,?,?,?,?)
    ON CONFLICT(generic,brand,strength,form) DO NOTHING RETURNING id`).bind(crypto.randomUUID(), drug.generic, drug.brand, drug.strength, drug.form).first();
  return result ? json({ drug: { ...drug, id: result.id } }, 201) : json({ error: "That medicine is already in the catalogue." }, 409);
}

export async function handleClinical(request, url, { env, actor, now, json }) {
  if (!clinicalRoles.has(actor.role)) return json({ error: "Your role does not have clinical workspace access." }, 403);
  const { pathname: path } = url;
  const method = request.method;
  const db = env.DB;
  const time = new Date(now * 1000).toISOString();
  if (path === "/api/clinical/settings") return clinicalSettings(request, env, actor, time, json);
  if (path === "/api/clinical/drugs") return catalogue(request, db, actor, json);
  const match = /^\/api\/clinical\/visits\/([A-Za-z0-9_-]{1,64})(?:\/(rx|scan|contact|call|notify)(?:\/([a-zA-Z0-9:-]{1,72}))?)?$/.exec(path);
  if (!match) return json({ error: "Clinical action not found." }, 404);
  const [, visitId, action, resource] = match;
  const visit = await db.prepare("SELECT id,label,date,visit FROM clinic_visits WHERE id=?").bind(visitId).first();
  if (!visit) return json({ error: "Visit not found." }, 404);
  if (!action && method === "GET") {
    const [rx, scans, engagement, defaults] = await Promise.all([readRx(db, visitId),
      db.prepare("SELECT id,kind,name,mime,size,uploaded_at FROM clinical_scans WHERE visit_id=? ORDER BY uploaded_at DESC").bind(visitId).all(),
      getEngagement(db, visitId), prescriberDefaults(db, actor)]);
    return json({ rx, scans: scans.results, engagement, connections: connectionStatus(env), prescriber: actor.name, prescriberDefaults: defaults,
      canEditRx: actor.role === "doctor" && (!rx || rx.author === actor.email) && !rx?.issued_at });
  }
  if (action === "scan" && method === "GET" && resource) return downloadScan(env, visitId, resource, json);
  if (action === "rx" && method === "GET" && resource === "fhir") {
    const rx = await readRx(db, visitId);
    if (!rx?.issued_at || !rx.body.patientId) return json({ error: "A locally issued prescription with a clinic patient ID is required." }, 409);
    return new Response(JSON.stringify(await prescriptionBundle(url.origin, visitId, rx)), { headers: {
      "Content-Type": "application/fhir+json", "Content-Disposition": 'attachment; filename="prescription-sandbox-fhir.json"',
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    } });
  }
  if (action === "rx" && method === "PUT" && !resource && actor.role === "doctor") return saveRx(request, env, visit, actor, time, json);
  if (action === "scan" && method === "POST" && !resource) return uploadScan(request, env, visitId, actor, time, json);
  if (action === "contact" && method === "PUT" && !resource) return saveContact(request, db, visitId, actor, time, json);
  if (action === "call" && method === "POST" && !resource) return startMaskedCall(env, visitId, actor, now, json);
  if (action === "notify" && method === "POST" && resource) {
    if (!await sendNotice(env, visitId, resource, time)) return json({ error: "This notice cannot be sent. Check consent, provider setup and its last status." }, 409);
    return json(await getEngagement(db, visitId));
  }
  return json({ error: "This action is unavailable for your role or visit." }, 403);
}
