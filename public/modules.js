import { defaults, importedServiceOwners } from "./schema.js";
import { escapeHtml as e } from "./forms.js";
import { downloadCsv } from "./other.js";

export const moduleLinks = [
  ["doctor", "Doctor", "eye"], ["frontdesk", "Frontdesk", "calendar"], ["admin", "Admin", "people"],
  ["lab-workspace", "Lab", "lab"], ["ipd", "IPD", "clinic"], ["reports", "Reports", "chart"],
  ["pharmacy-workspace", "Pharmacy", "pharmacy"], ["robin", "Robin", "chart"],
];

const operationKey = "clinic-worklist";
const stages = {
  visit: ["Booked", "Arrived", "In consultation", "Reviewed"],
  lab: ["Requested", "Processing", "Completed"],
  ipd: ["Requested", "Admitted", "Discharged"],
  pharmacy: ["Requested", "Preparing", "Completed"],
};
const modules = {
  doctor: { title: "Doctor workspace", text: "Review the consultation queue and request work from other departments.", field: "visit",
    links: [["eye-library", "Ophthalmic library", "Examination labels"], ["form-templates", "Doctor forms", "Open reusable templates"]] },
  frontdesk: { title: "Frontdesk workspace", text: "Book visits, check in patients and follow the queue.", field: "visit",
    links: [["appointments", "Appointment services", "Manage the service catalogue"], ["clinic", "Registration settings", "Manage clinic defaults", "registration"], ["billing", "Billing preferences", "Open billing setup"]] },
  "lab-workspace": { title: "Lab workspace", text: "Work through requests from the consultation queue.", field: "lab",
    links: [["lab", "Lab preferences", "Manage lab contact details"], ["clinic", "Lab report layout", "Review printing settings", "lab-print"]] },
  ipd: { title: "IPD workspace", text: "Track admission requests and inpatient status.", field: "ipd",
    links: [["clinic", "Discharge sheet layout", "Review the print template", "discharge-print"], ["form-templates", "IPD forms", "Open reusable templates"]] },
  "pharmacy-workspace": { title: "Pharmacy workspace", text: "Track pharmacy requests as they are prepared and completed.", field: "pharmacy",
    links: [["pharmacy", "Pharmacy preferences", "Manage contact and bill settings"], ["other-services", "Other services", "Manage non-appointment services"]] },
};

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

function clinicDay() {
  const parts = Object.fromEntries(dayFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join("-");
}

function sampleWorklist() {
  const date = clinicDay();
  return [
    ["Sample visit A", "09:00", "Booked", "", "", ""],
    ["Sample visit B", "09:30", "Arrived", "", "", ""],
    ["Sample visit C", "10:00", "In consultation", "Processing", "Requested", "Requested"],
    ["Sample visit D", "10:30", "Reviewed", "Completed", "Admitted", "Preparing"],
    ["Sample visit E", "11:00", "Reviewed", "", "Discharged", "Completed"],
  ].map(([label, time, visit, lab, ipd, pharmacy], index) => ({
    id: "DEMO-V" + (101 + index), label, date, time, service: "BH-S103", doctor: "catalogue-niraj",
    visit, lab, ipd, pharmacy,
  }));
}

function linkCards(links) {
  return `<div class="module-links">${links.map(([route, label, detail, section]) => `<a class="module-link" href="#${route}" ${section ? `data-module-section="${section}"` : ""}>
    <div><strong>${label}</strong><span>${detail}</span></div><span class="module-arrow" aria-hidden="true">↗</span></a>`).join("")}</div>`;
}

function countCards(entries) {
  return `<div class="module-metrics">${entries.map(([name, value]) => `<div class="panel module-metric"><span>${name}</span><strong>${value}</strong></div>`).join("")}</div>`;
}

function wireSectionLinks(main, navigate) {
  main.querySelectorAll("[data-module-section]").forEach((link) => {
    link.onclick = (event) => { event.preventDefault(); navigate(link.hash.slice(1), link.dataset.moduleSection); };
  });
}

async function loadOperations(key, ctx, isCurrent) {
  const { main, modal, heading, get, save, makeTable, editDialog, notify, navigate } = ctx;
  const config = modules[key];
  const [{ value: services }, { value: staff }, model] = await Promise.all([
    get("appointments", defaults.appointments), get("staff", defaults.staff), get(operationKey, sampleWorklist()),
  ]);
  if (!isCurrent()) return;
  const doctors = [...importedServiceOwners, ...staff.filter((member) => member.role === "Doctor")];
  const serviceName = (id) => services.find((item) => item.id === id)?.name ?? (id || "—");
  const doctorName = (id) => doctors.find((item) => item.id === id)?.name ?? (id || "Unassigned");
  const isFrontdesk = key === "frontdesk";
  const isDoctor = key === "doctor";
  const routeLabel = { visit: "Visit queue", lab: "Lab requests", ipd: "Inpatient list", pharmacy: "Pharmacy requests" }[config.field];
  main.innerHTML = heading(config.title, config.text, isFrontdesk ? '<button id="book-visit" class="primary" type="button">+ Book visit</button>' : "") +
    '<p class="workspace-data-note"><span></span> Sample operations workspace</p>' + linkCards(config.links) +
    '<div id="module-metrics"></div>' +
    `<section class="panel"><div class="list-toolbar"><div><h2>${routeLabel}</h2><p id="queue-count" class="total"></p></div>
      <div class="result-actions"><label class="search"><input id="worklist-search" type="search" aria-label="Search worklist" placeholder="Search worklist"></label>
      <select id="worklist-filter" class="workspace-select" aria-label="Filter by status"><option value="">All statuses</option>${stages[config.field].map((status) => `<option>${status}</option>`).join("")}</select></div></div>
      <div id="worklist-rows"></div></section>`;
  wireSectionLinks(main, navigate);

  const status = main.querySelector("#worklist-filter");
  const search = main.querySelector("#worklist-search");
  const rows = main.querySelector("#worklist-rows");
  const count = main.querySelector("#queue-count");
  const metrics = main.querySelector("#module-metrics");
  function draw() {
    const relevant = model.value.filter((row) => row[config.field]);
    metrics.innerHTML = countCards(stages[config.field].map((state) => [state, relevant.filter((row) => row[config.field] === state).length]));
    const query = search.value.trim().toLowerCase();
    const visible = relevant.filter((row) => (!status.value || status.value === row[config.field]) &&
      [row.label, row.id, serviceName(row.service), doctorName(row.doctor)].some((value) => value.toLowerCase().includes(query)))
      .sort((a, b) => (b.date + a.time).localeCompare(a.date + b.time) || a.id.localeCompare(b.id));
    count.textContent = `${visible.length} of ${relevant.length} records`;
    rows.innerHTML = makeTable(["Visit", "Date and time", "Service", "Doctor", "Status", "Actions"], visible.length ? visible.map((row) =>
      `<tr><th scope="row">${e(row.label)}<small class="module-id">${e(row.id)}</small></th>
        <td class="numeric">${e(row.date)} · ${e(row.time)}</td><td>${e(serviceName(row.service))}</td>
        <td>${e(doctorName(row.doctor))}</td><td><span class="tag">${e(row[config.field])}</span></td>
        <td><button class="secondary" type="button" data-visit="${e(row.id)}">Open</button></td></tr>`).join("") :
      '<tr><td colspan="6">No matching records in this worklist.</td></tr>');
  }

  async function update(id, changes) {
    await save(operationKey, model, model.value.map((row) => row.id === id ? { ...row, ...changes } : row));
    if (isCurrent()) draw();
  }

  function open(row) {
    const progress = stages[config.field];
    const allowed = isFrontdesk ? row.visit === "Booked" : !isDoctor || row.visit !== "Booked";
    const next = allowed ? progress[progress.indexOf(row[config.field]) + 1] : undefined;
    const buttons = [
      ...(next ? [[config.field, next, `Mark ${next.toLowerCase()}`]] : []),
      ...(isDoctor && ["In consultation", "Reviewed"].includes(row.visit)
        ? [["lab", "Requested", "Request lab"], ["ipd", "Requested", "Request admission"], ["pharmacy", "Requested", "Request pharmacy"]]
          .filter(([field]) => !row[field]) : []),
    ];
    modal.innerHTML = `<div class="dialog-heading"><h2 id="editor-title">${e(row.label)}</h2><button class="icon-button dialog-close" type="button" aria-label="Close">×</button></div>
      <dl class="merge-review">${[["Visit ID", row.id], ["Service", serviceName(row.service)], ["Doctor", doctorName(row.doctor)],
        ...Object.entries({ visit: "Consultation", lab: "Lab", ipd: "IPD", pharmacy: "Pharmacy" }).map(([field, label]) => [label, row[field] || "No request"])]
        .map(([label, value]) => `<div><dt>${label}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>
      <p class="field-hint" role="status"></p><div class="module-dialog-actions">${buttons.map(([field, state, label]) =>
        `<button type="button" class="primary" data-field="${field}" data-state="${state}">${label}</button>`).join("")}</div>`;
    const details = modal.querySelector("dl");
    modal.querySelector(".dialog-close").onclick = () => modal.close();
    modal.querySelectorAll("[data-field]").forEach((control) => {
      control.onclick = async () => {
        const all = [...modal.querySelectorAll("[data-field]")];
        all.forEach((item) => { item.disabled = true; });
        try {
          await update(row.id, { [control.dataset.field]: control.dataset.state });
          if (modal.contains(details)) modal.close();
          notify("Worklist updated.");
        } catch (error) {
          if (modal.contains(details)) modal.querySelector('[role="status"]').textContent = error.message;
          all.forEach((item) => { item.disabled = false; });
        }
      };
    });
    modal.showModal();
  }

  rows.onclick = (event) => {
    const button = event.target.closest("[data-visit]");
    if (button) open(model.value.find((row) => row.id === button.dataset.visit));
  };
  search.oninput = status.onchange = draw;
  main.querySelector("#book-visit")?.addEventListener("click", () => editDialog([
    { name: "label", label: "Sample visit label", type: "text", value: "", required: true },
    { name: "date", label: "Visit date", type: "date", value: clinicDay(), required: true },
    { name: "time", label: "Visit time", type: "time", value: "09:00", required: true },
    { name: "service", label: "Appointment service", type: "select", value: "", required: true, options: services.map((service) => [service.id, service.name]) },
    { name: "doctor", label: "Doctor", type: "select", value: "", options: doctors.map((doctor) => [doctor.id, doctor.name]) },
  ], null, "visit", async (values) => {
    if (values.label.length > 120) throw new Error("Keep the sample visit label to 120 characters.");
    const row = { ...values, id: "BH-V-" + crypto.randomUUID().slice(0, 8).toUpperCase(), visit: "Booked", lab: "", ipd: "", pharmacy: "" };
    await save(operationKey, model, [...model.value, row]);
    if (isCurrent()) { search.value = ""; status.value = ""; draw(); }
    notify("Visit booked.");
  }));
  draw();
}

async function loadAdmin(ctx, isCurrent) {
  const { main, heading, get } = ctx;
  const metrics = [["staff", "Staff"], ["appointments", "Appointment services"], ["departments", "Departments"], ["payers", "Payers"]];
  const records = await Promise.all(metrics.map(([key]) => get(key, defaults[key])));
  if (!isCurrent()) return;
  main.innerHTML = heading("Admin workspace", "Manage the people, services, and preferences of your clinic.") +
    countCards(metrics.map(([, label], i) => [label, records[i].value.length])) +
    '<section class="panel feature-panel"><div class="feature-heading"><h2>Clinic administration</h2></div>' +
    linkCards([["staff", "Staff directory", "Staff, referrals and vendors"], ["appointments", "Services", "Appointment and other services"],
      ["clinic", "Clinic preferences", "Registration and printing"], ["departments", "Departments", "Head, type, and location"],
      ["payers", "Payer settings", "Manage billing modes"], ["merge-patients", "Merge patients", "Review sample duplicate IDs"]]) + "</section>";
}

async function loadReports(ctx, isCurrent) {
  const { main, heading, get, makeTable } = ctx;
  const { value: rows } = await get(operationKey, sampleWorklist());
  if (!isCurrent()) return;
  const summary = [["Consultations", "visit"], ["Lab", "lab"], ["IPD", "ipd"], ["Pharmacy", "pharmacy"]].flatMap(([name, field]) =>
    stages[field].map((status) => [name, status, rows.filter((row) => row[field] === status).length]));
  main.innerHTML = heading("Reports workspace", "Review operational totals and open the branch and prescribing reports.") +
    linkCards([["compare-branches", "Compare branches", "Registration and billing summaries"], ["robin", "Robin Insights", "Patient and appointment trends"]]) +
    `<section class="panel"><div class="list-toolbar"><div><h2>Worklist summary</h2><p class="total">Sample operations workspace</p></div>
      <button type="button" class="secondary" id="export-worklist">Download CSV</button></div>${makeTable(["Workspace", "Status", "Records"],
        summary.map(([name, status, value]) => `<tr><th scope="row">${name}</th><td>${status}</td><td>${value}</td></tr>`).join(""))}</section>`;
  main.querySelector("#export-worklist").onclick = () => downloadCsv("sample-worklist-summary.csv", [["Workspace", "Status", "Records"], ...summary]);
}

export const moduleRoutes = {
  ...Object.fromEntries(Object.keys(modules).map((key) => [key, (ctx, isCurrent) => loadOperations(key, ctx, isCurrent)])),
  admin: loadAdmin, reports: loadReports,
};
