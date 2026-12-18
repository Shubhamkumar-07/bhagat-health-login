import { escapeHtml as e } from "./forms.js";
import { languages, mealKeys, medicineDirections, medicineName, printedMedicineName, rxLabels, timingKeys } from "./rx-language.js";
import { clinicDateTime } from "./visits.js";

const blankMedicine = { generic: "", brand: "", strength: "", form: "", dose: "", duration: "", instructions: "", timing: [], meal: "" };
const rxDefaults = { registration: "", designation: "", clinic: "Bhagat Health", clinicAddress: "", notes: "", language: "en", patientId: "" };
const noticeNames = { rx_ready: "Prescription ready", lab_scan_ready: "Lab report ready" };
const noticeStates = { pending: "Pending", sending: "Sending", accepted: "Accepted by WhatsApp", rejected: "Rejected",
  unconfirmed: "Unconfirmed", cancelled: "Cancelled" };
const milestones = [
  ["M1", "ABHA registration and verification"],
  ["M2", "Health Information Provider and consent-based record sharing"],
  ["M3", "Health Information User and consent-based record retrieval"],
];

function labeled(name, label, value, max, attributes = "") {
  return `<label class="rx-field"><span>${label}</span><input name="${name}" value="${e(value)}" maxlength="${max}" ${attributes}></label>`;
}

function printMarkup(rx, issued) {
  const labels = rxLabels(rx.language);
  return `<article class="rx-print" lang="${e(rx.language)}" dir="${rx.language === "ur" ? "rtl" : "ltr"}">
    <header><strong>${e(rx.clinic)}</strong><p>${e(rx.clinicAddress)}</p>
      <h2>${e(labels.title)}</h2><p>${e(rx.patient)} · ${e(rx.visitDate)}</p>
      ${issued ? `<p>Issued ${e(clinicDateTime(new Date(issued)).date)}</p>` : '<p class="tag">Draft preview</p>'}</header>
    <ol>${rx.medicines.map((row) => `<li><strong dir="auto">${e(printedMedicineName(row))}</strong>
      <dl>${medicineDirections(row, labels).map(([name, value]) => `<div><dt>${e(name)}</dt><dd dir="auto">${e(value)}</dd></div>`).join("")}</dl></li>`).join("")}</ol>
    ${rx.notes ? `<p dir="auto"><strong>${e(labels.instructions)}</strong><br>${e(rx.notes)}</p>` : ""}
    <footer><strong>${e(rx.prescriber)}</strong><p>${e(rx.designation)} · ${e(rx.registration)}</p>
      <p class="rx-signature">Prescriber signature</p></footer></article>`;
}

function whatsappText(rx) {
  const labels = rxLabels(rx.language);
  return [rx.clinic, labels.title, `${rx.patient} · ${rx.visitDate}`, "", ...rx.medicines.map((row, i) => [
    `${i + 1}. ${printedMedicineName(row)}`, ...medicineDirections(row, labels).map(([name, value]) => `${name}: ${value}`),
  ].join("\n")), rx.notes && `${labels.instructions}: ${rx.notes}`, [rx.prescriber, rx.designation, rx.registration].filter(Boolean).join(" · ")]
    .filter((line) => line !== false).join("\n");
}

function wireComposer(container, ctx, visit, base, detail, onCommit) {
  const stored = detail.rx;
  const rx = stored?.body ?? { ...rxDefaults, ...detail.prescriberDefaults, prescriber: detail.prescriber, patient: visit.label, visitDate: visit.date,
    medicines: [] };
  const allowed = detail.canEditRx;
  container.innerHTML = `<section class="panel rx-panel"><div class="rx-panel-title"><h2>Prescription</h2>
    <span class="tag">${stored?.issued_at ? "Issued" : stored ? "Draft saved" : "New prescription"}</span></div>
    ${allowed ? `<form id="rx-composer">
      <div class="rx-fields">
        <label class="rx-field"><span>Output language</span><select name="language">${languages.map(([code, name]) =>
          `<option value="${code}" ${code === rx.language ? "selected" : ""}>${e(name)}</option>`).join("")}</select></label>
        ${labeled("registration", "Prescriber registration number", rx.registration, 80)}
        ${labeled("designation", "Prescriber designation", rx.designation, 100)}
        ${labeled("clinic", "Clinic name", rx.clinic, 140)}
        ${labeled("clinicAddress", "Clinic address", rx.clinicAddress, 320)}
        ${labeled("patientId", "Clinic patient ID (for sandbox export)", rx.patientId ?? "", 80)}
      </div>
      <div class="rx-catalog"><label class="rx-field"><span>Find a medicine</span>
        <input id="rx-search" type="search" autocomplete="off" placeholder="Generic or brand name"></label>
        <button id="rx-manual" class="secondary" type="button">Add medicine manually</button></div>
      <div id="rx-results" class="rx-results" aria-label="Medicine search results"></div>
      <div id="rx-medicines"></div>
      <label class="rx-field"><span>Patient instructions</span><textarea name="notes" maxlength="1800" rows="3">${e(rx.notes)}</textarea></label>
      <p class="field-hint">Write free-text directions in the chosen output language. Review the dose and directions before issuing.</p>
      <label class="rx-choice rx-notice-choice" ${detail.engagement.whatsapp ? "" : "hidden"}>
        <input type="checkbox" name="notify" ${detail.engagement.whatsapp ? "" : "disabled"}> Send a WhatsApp ready notice when issued</label>
      <div class="form-actions"><span class="save-message" role="status"></span><button class="secondary" type="submit" value="draft">Save draft</button>
      <button class="primary" type="submit" value="issue">Issue prescription</button></div></form>` :
      stored?.issued_at ? "" : '<p class="field-hint">A doctor can compose and issue prescriptions for this visit.</p>'}
    <div class="rx-output" ${stored || allowed ? "" : "hidden"}>
      <div class="rx-panel-title"><h3>Print preview</h3><div class="rx-contact-actions">
        ${!ctx.demo && stored?.issued_at && rx.patientId ? `<a class="secondary" href="${e(base)}/rx/fhir" download>Download sandbox FHIR</a>` : ""}
        <button type="button" class="secondary" id="rx-print" ${stored?.issued_at ? "" : "disabled"}>Print / PDF</button></div></div>
      <div id="rx-preview"></div>
      <label class="rx-field"><span>WhatsApp prescription text</span><textarea id="rx-whatsapp" readonly rows="5"></textarea></label>
      <button type="button" class="secondary" id="rx-copy">Copy WhatsApp text</button>
    </div></section>`;
  const preview = container.querySelector("#rx-preview");
  const text = container.querySelector("#rx-whatsapp");
  const form = container.querySelector("#rx-composer");
  function output(body) {
    preview.innerHTML = printMarkup(body, stored?.issued_at);
    text.value = whatsappText(body);
  }
  output(rx);
  container.querySelector("#rx-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(text.value); ctx.notify("WhatsApp text copied."); }
    catch { text.select(); ctx.notify("Text selected. Copy it using your browser.", true); }
  };
  container.querySelector("#rx-print").onclick = () => {
    document.body.classList.add("printing-rx");
    try { window.print(); }
    finally { document.body.classList.remove("printing-rx"); }
  };
  if (!form) return;

  const medicines = form.querySelector("#rx-medicines");
  const search = form.querySelector("#rx-search");
  const results = form.querySelector("#rx-results");
  let catalog;
  let entries = [];
  function read() {
    const values = new FormData(form);
    const body = { ...rx };
    for (const key of Object.keys(rxDefaults)) body[key] = String(values.get(key) ?? "").trim();
    body.medicines = [...medicines.querySelectorAll("fieldset")].map((row) => {
      const data = {};
      for (const input of row.querySelectorAll("input:not([type=checkbox]), textarea, select")) data[input.name] = input.value.trim();
      data.timing = [...row.querySelectorAll("input:checked")].map((input) => input.value);
      return data;
    });
    return body;
  }

  function add(values = blankMedicine) {
    if (medicines.children.length >= 30) { ctx.notify("A prescription can contain up to 30 medicines.", true); return; }
    const row = document.createElement("fieldset");
    row.className = "rx-medicine";
    row.innerHTML = `<legend>Medicine</legend><div class="rx-fields">
      ${labeled("generic", "Generic name", values.generic, 140, "required")}
      ${labeled("brand", "Brand (optional)", values.brand, 140)}
      ${labeled("strength", "Strength", values.strength, 70)}
      ${labeled("form", "Form", values.form, 70)}
      ${labeled("dose", "Dose as prescribed", values.dose, 120)}
      ${labeled("duration", "Duration as prescribed", values.duration, 120)}
      <label class="rx-field"><span>Meal instruction (optional)</span><select name="meal"><option value="">None</option>
        ${mealKeys.slice(1).map((key) => `<option value="${key}" ${values.meal === key ? "selected" : ""}>${rxLabels("en").meals[key]}</option>`).join("")}</select></label>
      </div><div class="rx-timing"><strong>Timing</strong>${timingKeys.map((key) =>
        `<label class="rx-choice"><input type="checkbox" value="${key}" ${values.timing.includes(key) ? "checked" : ""}>${rxLabels("en").times[key]}</label>`).join("")}</div>
      <label class="rx-field"><span>Medicine instructions</span><textarea name="instructions" maxlength="500" rows="2">${e(values.instructions)}</textarea></label>
      <button type="button" class="link-button rx-remove">Remove medicine</button>`;
    row.querySelector("button").onclick = () => { row.remove(); output(read()); search.focus(); };
    medicines.append(row);
    return row;
  }

  rx.medicines.forEach(add);
  form.querySelector("#rx-manual").onclick = () => add()?.querySelector("input").focus();
  search.oninput = async () => {
    const query = search.value.trim().toLocaleLowerCase();
    if (!query) { results.replaceChildren(); return; }
    try {
      catalog ??= (await ctx.api("/api/clinical/drugs")).drugs;
      if (!form.isConnected || search.value.trim().toLocaleLowerCase() !== query) return;
      const words = query.split(/\s+/);
      entries = catalog.filter((drug) => words.every((word) => medicineName(drug).toLocaleLowerCase().includes(word))).slice(0, 12);
      results.innerHTML = entries.length ? entries.map((drug, index) =>
        `<button type="button" class="secondary" data-drug="${index}">${e(medicineName(drug))}</button>`).join("") :
        '<p class="field-hint">No catalogue match. Add the generic name manually.</p>';
    } catch (error) { results.textContent = error.message; }
  };
  results.onclick = (event) => {
    const button = event.target.closest("[data-drug]");
    if (!button) return;
    const row = add({ ...blankMedicine, ...entries[Number(button.dataset.drug)] });
    results.replaceChildren();
    search.value = "";
    row?.querySelector('[name="dose"]').focus();
    output(read());
  };

  form.oninput = (event) => { if (event.target !== search) output(read()); };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const body = read();
    const issue = event.submitter?.value === "issue";
    const notice = form.querySelector(".save-message");
    const notify = issue && new FormData(form).has("notify");
    if (!body.medicines.length) { notice.textContent = "Add at least one medicine."; return; }
    if (issue && (![body.registration, body.designation, body.clinic, body.clinicAddress].every(Boolean) ||
        body.medicines.some((row) => !row.dose || (!row.timing.length && !row.instructions)))) {
      notice.textContent = "Complete the prescriber details, dose and timing or directions for every medicine.";
      return;
    }
    if (issue && !window.confirm("Issue this prescription after reviewing its dose, timing and instructions?")) return;
    await runForm(form, async () => {
      const result = await ctx.api(base + "/rx", "PUT", { body, revision: stored?.revision ?? 0, issue, notify });
      onCommit(result);
      ctx.notify(issue ? "Prescription issued." : "Draft saved.");
    });
  };
}

async function runForm(form, work) {
  const buttons = [...form.querySelectorAll('button[type="submit"]')];
  if (buttons.some((button) => button.disabled)) return;
  buttons.forEach((button) => { button.disabled = true; });
  try { await work(); }
  catch (error) { form.querySelector('[role="status"]').textContent = error.message; }
  finally { buttons.forEach((button) => { button.disabled = false; }); }
}

function wireScans(container, ctx, base, detail, onCommit) {
  container.innerHTML = `<section class="panel rx-panel"><h2>Scanned documents</h2>
    ${detail.scans.length ? `<ul class="scan-list">${detail.scans.map((scan) =>
      `<li><a href="${e(scan.url ?? base + "/scan/" + encodeURIComponent(scan.id))}" download>${e(scan.name)}</a>
        <small>${scan.kind === "lab" ? "Lab report" : "Paper prescription"} · ${Math.ceil(scan.size / 1024)} KB</small></li>`).join("")}</ul>` :
      '<p class="field-hint">No scans attached to this visit.</p>'}
    ${detail.connections.scans ? `<form enctype="multipart/form-data">
      <label class="rx-field"><span>Document type</span><select name="kind"><option value="lab">Lab report</option><option value="prescription">Paper prescription</option></select></label>
      <label class="rx-field"><span>Scan (PDF, JPEG or PNG, up to 5 MB)</span><input name="scan" type="file" accept="application/pdf,image/jpeg,image/png" required></label>
      ${detail.engagement.whatsapp ? '<label class="rx-choice" id="lab-notify"><input type="checkbox" name="notify" value="yes"> Send a WhatsApp lab report ready notice</label>' : ""}
      <div class="form-actions"><span role="status"></span><button class="primary" type="submit">Attach scan</button></div>
    </form>` : '<p class="field-hint">Private scan storage is awaiting setup.</p>'}</section>`;
  const form = container.querySelector("form");
  if (!form) return;
  form.elements.kind.onchange = () => {
    const notify = form.querySelector("#lab-notify");
    if (notify) { notify.hidden = form.elements.kind.value !== "lab"; form.elements.notify.disabled = notify.hidden; }
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    return runForm(form, async () => {
      const data = new FormData(form);
      if (data.get("scan").size > 5 * 1024 * 1024) throw new Error("Choose a scan up to 5 MB.");
      const { scan, engagement } = await ctx.api(base + "/scan", "POST", data);
      onCommit({ scans: [scan, ...detail.scans], engagement });
      ctx.notify("Scan attached to this visit.");
    });
  };
}

function wireEngagement(container, ctx, base, detail, onCommit) {
  const { phone, whatsapp, notices } = detail.engagement;
  const links = detail.connections;
  container.innerHTML = `<section class="panel rx-panel"><h2>Patient contact</h2>
    <p class="field-hint">${phone ? "Saved number " + e(phone) + (whatsapp ? " · WhatsApp consent recorded" : "") : "No callback number saved."}</p>
    <form>
      <label class="rx-field"><span>New callback number with country code</span><input name="phone" type="tel" autocomplete="off" placeholder="+91" pattern="\\+[1-9][0-9]{7,14}" maxlength="16" required></label>
      <label class="rx-choice"><input type="checkbox" name="whatsapp"> The patient agreed to WhatsApp readiness notices at this number</label>
      <div class="form-actions"><span role="status"></span><button class="primary" type="submit">Save contact</button></div>
    </form>
    <div class="rx-contact-actions">
      ${phone ? '<button type="button" id="rx-clear-contact" class="secondary">Remove contact and consent</button>' : ""}
      <button type="button" id="rx-call" class="secondary" ${phone && links.maskedCall ? "" : "disabled"}>Request masked callback</button>
    </div>
    <p class="field-hint">${links.maskedCall ? "The calling provider connects the clinic line using its virtual number." : "Masked calling is awaiting provider setup."}</p>
    <h3>WhatsApp activity</h3><p class="field-hint">Ready notices use the clinic’s approved template without prescription text or scan attachments.</p>
    ${!links.rxNotice || !links.labNotice ? '<p class="field-hint">One or more WhatsApp templates are awaiting provider setup.</p>' : ""}
    ${notices.length ? `<ul class="scan-list">${notices.map((notice) => {
      const connected = notice.event === "rx_ready" ? links.rxNotice : links.labNotice;
      return `<li><span><strong>${e(noticeNames[notice.event])}</strong><small>${e(noticeStates[notice.state] ?? notice.state)}</small></span>
        ${connected && whatsapp && ["pending", "rejected"].includes(notice.state) ?
          `<button class="secondary" type="button" data-notice="${e(notice.id)}">Send notice</button>` : ""}</li>`;
    }).join("")}</ul>` : '<p class="field-hint">No notices for this visit.</p>'}
    <p id="rx-contact-status" role="status"></p></section>`;
  const form = container.querySelector("form");
  form.onsubmit = (event) => {
    event.preventDefault();
    return runForm(form, async () => {
      const values = new FormData(form);
      const engagement = await ctx.api(base + "/contact", "PUT", { phone: String(values.get("phone")).trim(), whatsapp: values.has("whatsapp") });
      onCommit({ engagement });
      ctx.notify("Contact choice saved.");
    });
  };
  container.onclick = async (event) => {
    const button = event.target.closest("#rx-call, #rx-clear-contact, [data-notice]");
    if (!button || button.disabled) return;
    const status = container.querySelector("#rx-contact-status");
    if (button.id === "rx-call" && !window.confirm("Ask the provider to call the clinic line and connect this visit’s saved number?")) return;
    button.disabled = true;
    try {
      if (button.id === "rx-call") {
        await ctx.api(base + "/call", "POST");
        status.textContent = "Call requested. Answer the clinic line to connect.";
      } else {
        const engagement = button.id === "rx-clear-contact" ? await ctx.api(base + "/contact", "PUT", { phone: "", whatsapp: false })
          : await ctx.api(base + "/notify/" + encodeURIComponent(button.dataset.notice), "POST");
        onCommit({ engagement });
      }
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  };
}

export async function loadClinical(ctx, isCurrent) {
  const { main, heading, api, selection } = ctx;
  const { visits } = await api("/api/visits");
  if (!isCurrent()) return;
  main.innerHTML = heading("Prescriptions & scans", "Compose a prescription or attach a paper record to a visit.") +
    `<section class="panel rx-panel rx-visit"><label class="rx-field"><span>Visit</span><select id="clinical-visit"><option value="">Select a visit</option>
      ${visits.map((visit) => `<option value="${e(visit.id)}">${e(visit.label)} · ${e(visit.date)} ${e(visit.time)}</option>`).join("")}</select></label></section>
      <div id="clinical-detail"></div>`;
  const select = main.querySelector("#clinical-visit");
  const view = main.querySelector("#clinical-detail");
  let load = 0;
  select.value = visits.find((visit) => visit.id === selection)?.id ??
    (ctx.demo ? visits.find((visit) => visit.visit === "In consultation")?.id ?? "" : "");
  select.onchange = async () => {
    const selected = ++load;
    const visit = visits.find((item) => item.id === select.value);
    view.replaceChildren();
    if (!visit) return;
    const base = "/api/clinical/visits/" + encodeURIComponent(visit.id);
    view.innerHTML = '<p role="status">Loading visit…</p>';
    try {
      const detail = await api(base);
      if (!isCurrent() || selected !== load) return;
      view.innerHTML = '<div id="clinical-rx"></div><div class="rx-support"><div id="clinical-scans"></div><div id="clinical-contact"></div></div>';
      const composer = view.querySelector("#clinical-rx");
      const scans = view.querySelector("#clinical-scans");
      const engagement = view.querySelector("#clinical-contact");
      const apply = (changes) => {
        if (!isCurrent() || selected !== load) return;
        const consentChanged = changes.engagement && changes.engagement.whatsapp !== detail.engagement.whatsapp;
        Object.assign(detail, changes);
        if (changes.rx?.issued_at) detail.canEditRx = false;
        if (changes.rx) renderRx();
        if (consentChanged) {
          const notice = composer.querySelector(".rx-notice-choice");
          if (notice) { notice.hidden = !detail.engagement.whatsapp; notice.querySelector("input").disabled = notice.hidden; }
        }
        if (changes.scans || consentChanged) renderScans();
        if (changes.engagement) renderEngagement();
      };
      const renderRx = () => wireComposer(composer, ctx, visit, base, detail, apply);
      const renderScans = () => wireScans(scans, ctx, base, detail, apply);
      const renderEngagement = () => wireEngagement(engagement, ctx, base, detail, apply);
      renderRx();
      renderScans();
      renderEngagement();
    } catch (error) { if (isCurrent() && selected === load) view.textContent = error.message; }
  };
  await select.onchange();
}

export async function loadClinicalSettings(ctx, isCurrent) {
  const { main, heading, api, notify } = ctx;
  const [{ milestones: saved, connections }, { drugs }] = await Promise.all([api("/api/clinical/settings"), api("/api/clinical/drugs")]);
  if (!isCurrent()) return;
  main.innerHTML = heading("Clinical settings", "Manage the drug catalogue and review integration setup.") +
    `<section class="panel rx-panel"><h2>Clinic drug catalogue</h2><p class="field-hint">Prescribers can search both names. The generic name appears first on the prescription.</p>
    <form id="add-drug"><div class="rx-fields">${labeled("generic", "Generic name", "", 140, "required")}
      ${labeled("brand", "Brand", "", 140)}${labeled("strength", "Strength", "", 70)}${labeled("form", "Form", "", 70)}</div>
      <div class="form-actions"><span role="status"></span><button class="primary" type="submit">Add catalogue entry</button></div></form>
    <label class="rx-field"><span>Find a catalogue entry</span><input type="search" id="catalogue-filter"></label><ul id="catalogue-items" class="scan-list"></ul></section>
    <section class="panel rx-panel"><h2>ABDM sandbox milestones</h2>
      <p class="field-hint">Record sandbox progress and test references. Issued prescriptions with a clinic patient ID can be downloaded for FHIR sandbox validation. Live record exchange requires ABDM onboarding and approval.</p>
      <div class="rx-milestones">${milestones.map(([id, title]) => {
        const row = saved.find((item) => item.milestone === id);
        return `<form data-milestone="${id}"><h3>${id} · ${title}</h3>
        <label class="rx-field"><span>Status</span><select name="status">
          ${[["not_started","Not started"],["in_progress","In progress"],["sandbox_tested","Sandbox tested"]].map(([value,label]) =>
            `<option value="${value}" ${row?.status === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
        ${labeled("evidence", "Sandbox test reference", row?.evidence ?? "", 380)}
        <div class="form-actions"><span role="status"></span><button class="secondary" type="submit">Save milestone</button></div></form>`;
      }).join("")}</div><a href="https://sandbox.abdm.gov.in/" target="_blank" rel="noopener noreferrer">Open the ABDM sandbox</a></section>
    <section class="panel rx-panel"><h2>Provider connections</h2><ul class="scan-list">${[
      ["WhatsApp prescription-ready template", connections.rxNotice], ["WhatsApp lab-ready template", connections.labNotice],
      ["Masked callback", connections.maskedCall], ["Private scan storage", connections.scans],
    ].map(([name, ready]) => `<li><strong>${name}</strong><span class="tag">${ready ? "Configured" : "Awaiting setup"}</span></li>`).join("")}</ul></section>`;
  const filter = main.querySelector("#catalogue-filter");
  const results = main.querySelector("#catalogue-items");
  const draw = () => {
    const shown = drugs.filter((drug) => medicineName(drug).toLocaleLowerCase().includes(filter.value.trim().toLocaleLowerCase()));
    results.innerHTML = shown.length ? shown.slice(0, 30).map((drug) => `<li>${e(medicineName(drug))}</li>`).join("") :
      "<li>No matching catalogue entries.</li>";
  };
  filter.oninput = draw;
  draw();
  main.querySelector("#add-drug").onsubmit = (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    return runForm(form, async () => {
      const { drug } = await api("/api/clinical/drugs", "POST", Object.fromEntries(new FormData(form)));
      drugs.unshift(drug);
      form.reset();
      filter.value = drug.generic;
      draw();
      notify("Catalogue entry added.");
    });
  };
  main.querySelectorAll("[data-milestone]").forEach((form) => {
    form.onsubmit = (event) => {
      event.preventDefault();
      return runForm(form, async () => {
        await api("/api/clinical/settings", "PUT", { ...Object.fromEntries(new FormData(form)), milestone: form.dataset.milestone });
        form.querySelector('[role="status"]').textContent = "Saved.";
      });
    };
  });
}
