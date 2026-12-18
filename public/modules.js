import { clinicDateTime, nextVisitActions, stages } from "./visits.js";
import { defaults } from "./schema.js";
import { escapeHtml as e } from "./forms.js";
import { downloadCsv } from "./other.js";

export const moduleLinks = [
  ["doctor", "Doctor", "eye"], ["frontdesk", "Frontdesk", "calendar"], ["admin", "Admin", "people"],
  ["lab-workspace", "Lab", "lab"], ["ipd", "IPD", "clinic"], ["reports", "Reports", "chart"],
  ["pharmacy-workspace", "Pharmacy", "pharmacy"], ["robin", "Robin", "chart"],
];

const modules = {
  doctor: { title: "Doctor workspace", text: "Review the consultation queue and request work from other departments.", field: "visit",
    links: [["clinical", "Prescriptions & scans", "Compose prescriptions and attach paper records"],
      ["eye-library", "Ophthalmic library", "Examination labels"], ["form-templates", "Doctor forms", "Open reusable templates"]] },
  frontdesk: { title: "Frontdesk", text: "Register walk-ins, check in appointments, and see who is waiting.", field: "visit",
    links: [["appointments", "Appointment services", "Manage the service catalogue"], ["clinic", "Registration settings", "Manage clinic defaults", "registration"], ["billing", "Billing preferences", "Open billing setup"]] },
  "lab-workspace": { title: "Lab workspace", text: "Work through requests from the consultation queue.", field: "lab",
    links: [["lab", "Lab preferences", "Manage lab contact details"], ["clinic", "Lab report layout", "Review printing settings", "lab-print"]] },
  ipd: { title: "IPD workspace", text: "Track admission requests and inpatient status.", field: "ipd",
    links: [["clinic", "Discharge sheet layout", "Review the print template", "discharge-print"], ["form-templates", "IPD forms", "Open reusable templates"]] },
  "pharmacy-workspace": { title: "Pharmacy workspace", text: "Track pharmacy requests as they are prepared and completed.", field: "pharmacy",
    links: [["pharmacy", "Pharmacy preferences", "Manage contact and bill settings"], ["other-services", "Other services", "Manage non-appointment services"]] },
};

function linkCards(links) {
  return `<div class="module-links">${links.map(([route, label, detail, section]) => `<a class="module-link" href="#${route}" ${section ? `data-module-section="${section}"` : ""}>
    <div><strong>${label}</strong><span>${detail}</span></div></a>`).join("")}</div>`;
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
  const { main, modal, heading, api, canOpen, signal, makeTable, editDialog, notify, navigate } = ctx;
  const config = modules[key];
  const isFrontdesk = key === "frontdesk";
  const viewRole = { frontdesk: "frontdesk", doctor: "doctor", "lab-workspace": "lab", ipd: "ipd", "pharmacy-workspace": "pharmacy" }[key];
  let selectedDate = clinicDateTime().date;
  const queuePath = () => isFrontdesk ? "/api/visits?date=" + selectedDate : "/api/visits";
  const [lookups, initial] = await Promise.all([api("/api/visits/lookups"), api(queuePath())]);
  if (!isCurrent()) return;

  let { services, doctors } = lookups;
  let visits = initial.visits;
  let today = initial.date;
  let refreshRequest = 0;
  const serviceName = (id) => services.find((item) => item.id === id)?.name ?? (id || "—");
  const doctorName = (id) => doctors.find((item) => item.id === id)?.name ?? (id || "Unassigned");
  const labelFor = (status) => isFrontdesk && status === "Booked" ? "Pending" : status;
  const links = config.links.filter(([route]) => canOpen(route));
  const routeLabel = { visit: "Visit queue", lab: "Lab requests", ipd: "Inpatient list", pharmacy: "Pharmacy requests" }[config.field];
  const queueActions = '<div class="queue-actions"><button id="book-visit" class="secondary" type="button">Book visit</button><button id="new-walk-in" class="primary" type="button">New walk-in</button></div>';
  const syncLabel = ctx.demo ? "Sample queue" : "Auto-refresh is on";
  main.innerHTML = heading(config.title, config.text, isFrontdesk ? queueActions : "") +
    (isFrontdesk ? `<div class="queue-controls"><label for="queue-date">Queue date</label>
      <input id="queue-date" class="workspace-select" type="date" value="${e(selectedDate)}" required>
      <button id="queue-today" class="secondary" type="button">Today</button>
      <p id="queue-sync" role="status" class="queue-sync">${syncLabel}</p></div>` : "") +
    '<div id="module-metrics" aria-live="polite" aria-atomic="true"></div>' +
    `<section class="panel"><div class="list-toolbar"><div><h2>${routeLabel}</h2><p id="queue-count" class="total"></p></div>
      <div class="result-actions"><label class="search"><input id="worklist-search" type="search" aria-label="Search worklist" placeholder="Search worklist"></label>
      <select id="worklist-filter" class="workspace-select" aria-label="Filter by status"><option value="">All statuses</option>${stages[config.field].map((status) => `<option value="${status}">${labelFor(status)}</option>`).join("")}</select></div></div>
      <div id="worklist-rows"></div></section>` + (links.length ? linkCards(links) : "");
  wireSectionLinks(main, navigate);

  const status = main.querySelector("#worklist-filter");
  const search = main.querySelector("#worklist-search");
  const rows = main.querySelector("#worklist-rows");
  const count = main.querySelector("#queue-count");
  const metrics = main.querySelector("#module-metrics");
  const queueDate = main.querySelector("#queue-date");
  const sync = main.querySelector("#queue-sync");
  function draw() {
    const relevant = visits.filter((row) => row[config.field]);
    const totals = stages[config.field].map((state) => [labelFor(state), relevant.filter((row) => row[config.field] === state).length]);
    if (isFrontdesk) totals.unshift(["Active queue", relevant.length - totals.at(-1)[1]]);
    const cards = countCards(totals);
    if (metrics.dataset.counts !== cards) {
      metrics.innerHTML = cards;
      metrics.dataset.counts = cards;
    }
    const query = search.value.trim().toLowerCase();
    const visible = relevant.filter((row) => (!status.value || status.value === row[config.field]) &&
      [row.label, row.id, serviceName(row.service), doctorName(row.doctor)].some((value) => value.toLowerCase().includes(query)))
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || a.id.localeCompare(b.id));
    count.textContent = `${visible.length} of ${relevant.length} records`;
    const focusedId = rows.contains(document.activeElement) ? document.activeElement.dataset.visit : null;
    rows.innerHTML = makeTable(["Visit", "Date and time", "Service", "Doctor", "Status", "Actions"], visible.length ? visible.map((row) => {
      const state = labelFor(row[config.field]);
      const badge = { Pending: "queue-pending", Arrived: "queue-arrived" }[state] ?? "";
      return `<tr><th scope="row">${e(row.label)}<small class="module-id">${row.source === "walk-in" ? "Walk-in · " : ""}${e(row.id)}</small></th>
        <td class="numeric">${e(row.date)} · ${e(row.time)}</td><td>${e(serviceName(row.service))}</td><td>${e(doctorName(row.doctor))}</td>
        <td><span class="tag ${badge}">${e(state)}</span></td>
        <td><button class="secondary" type="button" data-visit="${e(row.id)}">${state === "Pending" ? "Check in" : "Open"}</button></td></tr>`;
    }).join("") : '<tr><td colspan="6">No visits match this view.</td></tr>');
    if (focusedId) [...rows.querySelectorAll("[data-visit]")].find((entry) => entry.dataset.visit === focusedId)?.focus({ preventScroll: true });
  }

  async function refresh() {
    const current = ++refreshRequest;
    try {
      let result = await api(queuePath());
      if (!isCurrent() || current !== refreshRequest) return;
      if (queueDate && selectedDate === today && result.date !== today) {
        selectedDate = result.date;
        queueDate.value = selectedDate;
        today = result.date;
        result = await api(queuePath());
        if (!isCurrent() || current !== refreshRequest) return;
      }
      today = result.date;
      if (JSON.stringify(visits) !== JSON.stringify(result.visits)) {
        visits = result.visits;
        draw();
      }
      if (sync && sync.textContent !== syncLabel) sync.textContent = syncLabel;
    } catch (error) {
      if (!isCurrent() || current !== refreshRequest) return;
      if (sync) sync.textContent = ctx.demo ? error.message : "Queue refresh failed. Retrying…";
      else notify(error.message, true);
    }
  }

  function open(row) {
    const buttons = nextVisitActions(viewRole, row);
    const statuses = Object.entries({ visit: "Consultation", lab: "Lab", ipd: "IPD", pharmacy: "Pharmacy" })
      .filter(([field]) => field === "visit" || viewRole === "doctor" || field === viewRole);
    modal.innerHTML = `<div class="dialog-heading"><h2 id="editor-title">${e(row.label)}</h2><button class="icon-button dialog-close" type="button" aria-label="Close">×</button></div>
      <dl class="merge-review">${[["Visit ID", row.id], ["Service", serviceName(row.service)], ["Doctor", doctorName(row.doctor)],
        ...statuses.map(([field, label]) => [label, labelFor(row[field]) || "No request"])]
        .map(([label, value]) => `<div><dt>${label}</dt><dd>${e(value)}</dd></div>`).join("")}</dl>
      <p class="field-hint" role="status"></p><div class="module-dialog-actions">${key === "doctor" ? '<button type="button" class="secondary" data-clinical>Prescriptions &amp; scans</button>' : ""}${buttons.map(([field, state, label]) =>
        `<button type="button" class="primary" data-field="${field}" data-state="${state}">${label}</button>`).join("")}</div>`;
    const details = modal.querySelector("dl");
    modal.querySelector(".dialog-close").onclick = () => modal.close();
    modal.querySelector("[data-clinical]")?.addEventListener("click", () => navigate("clinical", row.id));
    modal.querySelectorAll("[data-field]").forEach((control) => {
      control.onclick = async () => {
        const all = [...modal.querySelectorAll("[data-field]")];
        all.forEach((item) => { item.disabled = true; });
        try {
          await api("/api/visits/" + encodeURIComponent(row.id), "PATCH", { field: control.dataset.field, status: control.dataset.state });
          if (modal.contains(details)) modal.close();
          if (isCurrent()) refresh();
          notify("Visit updated.");
        } catch (error) {
          if (modal.contains(details)) modal.querySelector('[role="status"]').textContent = error.message;
          all.forEach((item) => { item.disabled = false; });
          if (isCurrent()) refresh();
        }
      };
    });
    modal.showModal();
  }

  rows.onclick = (event) => {
    const button = event.target.closest("[data-visit]");
    if (button) open(visits.find((row) => row.id === button.dataset.visit));
  };
  search.oninput = status.onchange = draw;
  if (isFrontdesk) {
    function chooseDate(date) {
      if (date !== selectedDate) {
        selectedDate = date;
        queueDate.value = date;
        sync.textContent = "Loading queue…";
        visits = [];
        draw();
      }
      return refresh();
    }
    queueDate.onchange = () => {
      if (queueDate.value) chooseDate(queueDate.value);
      else queueDate.value = selectedDate;
    };
    main.querySelector("#queue-today").onclick = () => chooseDate(clinicDateTime().date);
    for (const [selector, walkIn] of [["#new-walk-in", true], ["#book-visit", false]]) {
      const button = main.querySelector(selector);
      button.onclick = async () => {
        button.disabled = true;
        try {
          ({ services, doctors } = await api("/api/visits/lookups"));
          if (!isCurrent() || modal.open) return;
          const id = "BH-V-" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
          editDialog([
            { name: "label", label: ctx.demo ? "Sample patient name" : "Patient name", type: "text", value: "", required: true },
            ...(!walkIn ? [
              { name: "date", label: "Visit date", type: "date", value: selectedDate, required: true },
              { name: "time", label: "Visit time", type: "time", value: clinicDateTime().time, required: true },
            ] : []),
            { name: "service", label: "Appointment service", type: "select", value: "", required: true, options: services.map(({ id, name }) => [id, name]) },
            { name: "doctor", label: "Doctor", type: "select", value: "", options: doctors.map(({ id, name }) => [id, name]) },
          ], null, walkIn ? "walk-in" : "appointment", async (values) => {
            if (values.label.length > 120) throw new Error("Keep the patient name to 120 characters.");
            const { visit } = await api("/api/visits", "POST", { ...values, id, source: walkIn ? "walk-in" : "appointment" });
            if (isCurrent()) {
              search.value = "";
              status.value = "";
              draw();
              chooseDate(visit.date);
            }
            notify(walkIn ? "Walk-in checked in." : "Visit booked.");
          });
        } catch (error) {
          notify(error.message, true);
        } finally {
          button.disabled = false;
        }
      };
    }
    if (!ctx.demo) {
      const interval = setInterval(() => { if (!document.hidden) refresh(); }, 8000);
      signal.addEventListener("abort", () => clearInterval(interval), { once: true });
      window.addEventListener("focus", refresh, { signal });
    }
  }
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
      ["payers", "Payer settings", "Manage billing modes"], ["merge-patients", "Merge patients", "Review sample duplicate IDs"],
      ...(!ctx.demo ? [["accounts", "Staff accounts", "Create sign-ins and assign workspace roles"]] : [])]) + "</section>";
}

async function loadReports(ctx, isCurrent) {
  const { main, heading, api, canOpen, makeTable } = ctx;
  const { summary } = await api("/api/visits/summary");
  if (!isCurrent()) return;
  const links = [["compare-branches", "Compare branches", "Registration and billing summaries"], ["robin", "Robin Insights", "Patient and appointment trends"]]
    .filter(([route]) => canOpen(route));
  main.innerHTML = heading("Reports workspace", "Review operational totals across clinic workspaces.") + (links.length ? linkCards(links) : "") +
    `<section class="panel"><div class="list-toolbar"><div><h2>Worklist summary</h2></div>
      <button type="button" class="secondary" id="export-worklist">Download CSV</button></div>${makeTable(["Workspace", "Status", "Records"],
        summary.map(([name, status, value]) => `<tr><th scope="row">${name}</th><td>${status}</td><td>${value}</td></tr>`).join(""))}</section>`;
  main.querySelector("#export-worklist").onclick = () => downloadCsv("worklist-summary.csv", [["Workspace", "Status", "Records"], ...summary]);
}

export const moduleRoutes = {
  ...Object.fromEntries(Object.keys(modules).map((key) => [key, (ctx, isCurrent) => loadOperations(key, ctx, isCurrent)])),
  admin: loadAdmin, reports: loadReports,
};
