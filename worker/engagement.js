const phonePattern = /^\+[1-9][0-9]{7,14}$/;
const templatePattern = /^[a-z0-9_]{1,512}$/;

function whatsappConfig(env, event) {
  const { WA_GRAPH_VERSION: version, WA_PHONE_NUMBER_ID: sender, WA_ACCESS_TOKEN: token, WA_TEMPLATE_LANGUAGE: language } = env;
  const template = event === "rx_ready" ? env.WA_RX_READY_TEMPLATE : env.WA_LAB_READY_TEMPLATE;
  if (!/^v\d{1,2}\.\d$/.test(version ?? "") || !/^\d+$/.test(sender ?? "") || !token ||
      !templatePattern.test(template ?? "") || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language ?? "")) return null;
  return { version, sender, token, language, template };
}

function voiceConfig(env) {
  const { EXOTEL_SID: sid, EXOTEL_KEY: key, EXOTEL_TOKEN: token, EXOTEL_CLINIC_PHONE: from, EXOTEL_VIRTUAL_NUMBER: callerId } = env;
  const host = env.EXOTEL_HOST || "api.exotel.com";
  if (!/^[a-z0-9_-]+$/i.test(sid ?? "") || !key || !token || !phonePattern.test(from ?? "") ||
      !phonePattern.test(callerId ?? "") || !["api.exotel.com", "api.in.exotel.com"].includes(host)) return null;
  return { sid, key, token, from, callerId, host };
}

export function connectionStatus(env) {
  return { rxNotice: Boolean(whatsappConfig(env, "rx_ready")), labNotice: Boolean(whatsappConfig(env, "lab_scan_ready")),
    maskedCall: Boolean(voiceConfig(env)), scans: Boolean(env.BUCKET) };
}

export async function getEngagement(db, visitId) {
  const [contact, notices] = await Promise.all([
    db.prepare("SELECT phone, whatsapp FROM clinical_contacts WHERE visit_id=?").bind(visitId).first(),
    db.prepare(`SELECT id, event, CASE WHEN state='sending' AND unixepoch(updated_at)<unixepoch()-120 THEN 'unconfirmed'
        ELSE state END AS state, updated_at FROM clinical_notifications WHERE visit_id=? ORDER BY updated_at DESC LIMIT 25`)
      .bind(visitId).all(),
  ]);
  return { phone: contact?.phone ? "•••• " + contact.phone.slice(-4) : "", whatsapp: Boolean(contact?.whatsapp), notices: notices.results };
}

export async function saveContact(request, db, visitId, actor, time, json) {
  const { phone, whatsapp } = await request.json() ?? {};
  if (typeof phone !== "string" || (phone && !phonePattern.test(phone)) || typeof whatsapp !== "boolean" || (!phone && whatsapp)) {
    return json({ error: "Enter a number starting with its country code and record the patient’s WhatsApp choice." }, 400);
  }
  await db.batch([
    db.prepare(`UPDATE clinical_notifications SET state='cancelled', updated_at=? WHERE visit_id=? AND state IN ('pending','rejected')
      AND (?=0 OR NOT EXISTS (SELECT 1 FROM clinical_contacts WHERE visit_id=? AND phone=?))`).bind(time, visitId, +whatsapp, visitId, phone),
    db.prepare(`INSERT INTO clinical_contacts(visit_id,phone,whatsapp,updated_by,updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(visit_id) DO UPDATE SET phone=excluded.phone, whatsapp=excluded.whatsapp,
        updated_by=excluded.updated_by, updated_at=excluded.updated_at`).bind(visitId, phone, +whatsapp, actor.email, time),
  ]);
  return json(await getEngagement(db, visitId));
}

export function enqueueNotice(db, { id, visitId, event, time, requirePreviousChange = false }) {
  return db.prepare(`INSERT INTO clinical_notifications(id,visit_id,event,state,updated_at)
    SELECT ?, ?, ?, 'pending', ? FROM clinical_contacts WHERE visit_id=? AND whatsapp=1 AND phone<>''
      AND (?=0 OR changes()=1) ON CONFLICT(id) DO NOTHING`).bind(id, visitId, event, time, visitId, +requirePreviousChange);
}

export async function sendNotice(env, visitId, id, time) {
  const db = env.DB;
  const event = await db.prepare("SELECT event FROM clinical_notifications WHERE id=? AND visit_id=?").bind(id, visitId).first();
  if (!event) return false;
  const config = whatsappConfig(env, event.event);
  if (!config) return false;
  const claim = await db.prepare(`UPDATE clinical_notifications SET state='sending', updated_at=? WHERE id=? AND visit_id=?
    AND state IN ('pending','rejected') AND EXISTS (SELECT 1 FROM clinical_contacts WHERE visit_id=? AND whatsapp=1 AND phone<>'')
    RETURNING (SELECT phone FROM clinical_contacts WHERE visit_id=? AND whatsapp=1) AS phone`)
    .bind(time, id, visitId, visitId, visitId).first();
  if (!claim?.phone) return false;

  let state = "unconfirmed";
  let providerId = null;
  try {
    const response = await fetch(`https://graph.facebook.com/${config.version}/${config.sender}/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(7000),
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: claim.phone.slice(1), type: "template",
        template: { name: config.template, language: { code: config.language } } }),
    });
    const result = await response.json();
    providerId = typeof result?.messages?.[0]?.id === "string" ? result.messages[0].id.slice(0, 256) : null;
    if (response.ok && providerId) state = "accepted";
    else if (response.status >= 400 && response.status < 500 && result?.error) state = "rejected";
  } catch {
    // A transport error can happen after the provider accepts a message.
  }
  await db.prepare("UPDATE clinical_notifications SET state=?, provider_id=?, updated_at=? WHERE id=? AND state='sending'")
    .bind(state, providerId, new Date().toISOString(), id).run();
  return true;
}

export async function startMaskedCall(env, visitId, actor, now, json) {
  const config = voiceConfig(env);
  if (!config) return json({ error: "Masked calling is awaiting clinic provider setup." }, 503);
  const contact = await env.DB.prepare("SELECT phone FROM clinical_contacts WHERE visit_id=?").bind(visitId).first();
  if (!contact?.phone) return json({ error: "Save a verified callback number first." }, 409);
  const admitted = await env.DB.prepare(`INSERT INTO clinical_calls(visit_id,requested_at,requested_by) VALUES (?,?,?)
    ON CONFLICT(visit_id) DO UPDATE SET requested_at=excluded.requested_at, requested_by=excluded.requested_by
      WHERE clinical_calls.requested_at<=excluded.requested_at-60 RETURNING visit_id`).bind(visitId, now, actor.email).first();
  if (!admitted) return json({ error: "Wait one minute before requesting another call for this visit." }, 429);

  try {
    const response = await fetch(`https://${config.host}/v1/Accounts/${config.sid}/Calls/connect`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(7000),
      headers: { Authorization: "Basic " + btoa(`${config.key}:${config.token}`) },
      body: new URLSearchParams({ From: config.from, To: contact.phone, CallerId: config.callerId, Record: "false" }),
    });
    if (response.ok) return json({ state: "requested" }, 202);
    if (response.status < 500) return json({ error: "The calling provider declined the request." }, 502);
  } catch {
    // Return an unknown outcome rather than retrying a possibly connected call.
  }
  return json({ error: "The calling provider did not confirm the request. Check the clinic line before retrying." }, 502);
}
