import { escapeHtml as e } from "./forms.js";
import { loadTemplates } from "./templates.js";

const categories = [
  ["Eyelids & Adnexa", ["Eyelid contour", "Lid margin", "Lash position", "Lacrimal puncta"]],
  ["Extraocular Movements", ["Tracking", "Horizontal movements", "Vertical movements", "Gaze alignment"]],
  ["Cornea", ["Corneal clarity", "Corneal surface", "Corneal staining", "Corneal scar"]],
  ["Anterior Chamber", ["Chamber depth", "Chamber angle", "Cells", "Flare"]],
  ["Conjunctiva", ["Bulbar conjunctiva", "Palpebral conjunctiva", "Conjunctival redness", "Conjunctival discharge"]],
  ["Sclera", ["Scleral colour", "Scleral contour", "Scleral redness"]],
  ["Iris", ["Iris colour", "Iris pattern", "Iris shape", "Iris margin"]],
  ["Pupil", ["Pupil size", "Pupil shape", "Direct response", "Consensual response"]],
  ["Lens", ["Lens clarity", "Lens position", "Lens capsule", "Intraocular lens"]],
  ["Fundus", ["Optic disc", "Macula", "Retinal vessels", "Peripheral retina", "Vitreous"]],
];

const initialLibrary = categories.flatMap(([category, entries], group) =>
  entries.map((label, index) => ({ id: `entry-${group}-${index}`, category, label })));
const normal = (value) => String(value ?? "").trim().toLowerCase();

async function loadLibrary(ctx, isCurrent) {
  const key = "eye-library";
  const model = await ctx.get(key, initialLibrary);
  if (!isCurrent()) return;
  const { main, heading, icon, save, notify, editDialog } = ctx;
  const categoryFields = [
    { name: "category", label: "Category", type: "select", value: "", required: true, options: categories.map(([title]) => title) },
    { name: "label", label: "Entry text", type: "text", value: "", required: true },
  ];
  main.innerHTML = heading("Ophthalmic library", "Find and manage reusable eye examination labels.",
    '<button id="add-library" type="button" class="primary">+ Add entry</button>') +
    `<div class="feature-search"><label class="search">${icon("search")}
      <input id="search-library" type="search" aria-label="Search ophthalmic library" placeholder="Search categories and entries"></label></div>
    <div id="library-list" class="library-grid"></div><p class="empty-message" id="library-empty" hidden>No categories or entries match the search.</p>`;
  const search = main.querySelector("#search-library");
  const list = main.querySelector("#library-list");
  const opened = new Set();
  let searching = false;
  function draw() {
    if (!searching) {
      opened.clear();
      for (const item of list.querySelectorAll("details[open]")) opened.add(item.dataset.category);
    }
    const query = normal(search.value);
    searching = Boolean(query);
    const groups = categories.map(([category]) => {
      const all = model.value.filter((row) => row.category === category);
      const visible = !query || normal(category).includes(query) ? all : all.filter((row) => normal(row.label).includes(query));
      if (!visible.length && query && !normal(category).includes(query)) return "";
      return `<details class="panel library-category" data-category="${e(category)}" ${searching || opened.has(category) ? "open" : ""}>
        <summary><strong>${e(category)}</strong><span class="tag" aria-label="${visible.length} entries">${visible.length}</span></summary>
        <div class="library-entries">${visible.length ? visible.map((row) => `<div class="library-entry">
          <span>${e(row.label)}</span><div class="row-actions">
            <button class="secondary" type="button" data-copy="${e(row.id)}">Copy</button>
            <button class="icon-button" type="button" data-edit="${e(row.id)}" aria-label="Edit ${e(row.label)}">${icon("edit")}</button>
          </div></div>`).join("") : '<p class="empty-message">No entries in this category.</p>'}
        <button class="secondary" type="button" data-add-category="${e(category)}">+ Add entry</button></div></details>`;
    }).join("");
    list.innerHTML = groups;
    main.querySelector("#library-empty").hidden = Boolean(groups);
  }
  const edit = (row, category = "") => {
    const fields = category ? categoryFields.map((field) => field.name === "category" ? { ...field, value: category } : field) : categoryFields;
    editDialog(fields, row, "library entry", async (value) => {
      if (value.label.length > 140) throw new Error("Keep the entry to 140 characters.");
      if (model.value.some((item) => item.id !== row?.id && item.category === value.category && normal(item.label) === normal(value.label))) {
        throw new Error("This label already exists in the category.");
      }
      const record = { id: row?.id ?? crypto.randomUUID(), ...value };
      await save(key, model, row ? model.value.map((item) => item.id === row.id ? record : item) : [...model.value, record]);
      if (isCurrent()) draw();
      notify("Library entry saved.");
    });
  };
  search.oninput = draw;
  main.querySelector("#add-library").onclick = () => edit(null);
  list.onclick = async (event) => {
    const control = event.target.closest("button");
    if (!control) return;
    const { addCategory, copy, edit: editId } = control.dataset;
    if (addCategory) return edit(null, addCategory);
    const row = model.value.find((item) => item.id === (editId || copy));
    if (!row) return;
    if (editId) return edit(row);
    try {
      await navigator.clipboard.writeText(row.label);
      notify("Library entry copied.");
    } catch {
      notify("Clipboard access is unavailable.", true);
    }
  };
  draw();
}

function todayInClinic() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date());
  return ["year", "month", "day"].map((part) => parts.find(({ type }) => type === part).value).join("-");
}

export function summarizeBranches(rows, start, end, search = "") {
  const results = new Map();
  const query = normal(search);
  for (const entry of rows) {
    const key = normal(entry.branch);
    if (entry.date < start || entry.date > end || !key.includes(query)) continue;
    const current = results.get(key) ?? { branch: entry.branch, registrations: 0, billedPatients: 0, billed: 0, collected: 0 };
    for (const field of ["registrations", "billedPatients", "billed", "collected"]) current[field] += entry[field];
    results.set(key, current);
  }
  return [...results.values()].sort((a, b) => a.branch.localeCompare(b.branch, "en-IN"));
}

export function csvString(rows) {
  return rows.map((row) => row.map((value) => {
    let cell = String(value ?? "");
    if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
}

export function downloadCsv(filename, rows) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csvString(rows)], { type: "text/csv;charset=utf-8" }));
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function tablePager(section, renderRows, maxRows = 10) {
  const fragment = section.querySelector("[data-rows]");
  const count = section.querySelector("[data-count]");
  const previous = section.querySelector("[data-prev]");
  const next = section.querySelector("[data-next]");
  const download = section.querySelector("[data-download]");
  let page = 0;
  let rows = [];
  function draw() {
    page = Math.max(0, Math.min(page, Math.ceil(rows.length / maxRows) - 1));
    const start = page * maxRows;
    const end = Math.min(start + maxRows, rows.length);
    fragment.innerHTML = renderRows(rows.slice(start, end));
    count.textContent = rows.length ? `${start + 1}–${end} of ${rows.length}` : "0 records";
    previous.disabled = page === 0;
    next.disabled = end === rows.length;
    download.disabled = rows.length === 0;
  }
  previous.onclick = () => { page--; draw(); };
  next.onclick = () => { page++; draw(); };
  return { update(value) { rows = value; page = 0; draw(); }, download };
}

function resultsPanel(title, placeholder, icon) {
  return `<section class="panel tool-results">
    <div class="list-toolbar"><div><h2>${title}</h2><p class="total" data-count role="status"></p></div>
    <div class="result-actions"><label class="search">${icon("search")}<input type="search" aria-label="${placeholder}" placeholder="${placeholder}"></label>
      <button type="button" class="icon-button" data-prev aria-label="Previous page">${icon("left")}</button>
      <button type="button" class="icon-button" data-next aria-label="Next page">${icon("right")}</button>
      <button type="button" class="secondary" data-download>Download CSV</button></div></div>
    <div data-rows></div></section>`;
}

const branchColumns = ["Branch name", "New registrations", "Patients billed", "Amount billed", "Amount collected"];
const payment = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 2 });
const branchMetrics = (row) => [row.registrations, row.billedPatients, row.billed, row.collected];
const branchCells = (row) => [row.branch, ...branchMetrics(row).map((value, index) => index < 2 ? value : (value / 100).toFixed(2))];

async function loadBranches(ctx, isCurrent) {
  const key = "branch-totals";
  const model = await ctx.get(key, []);
  if (!isCurrent()) return;
  const { main, heading, makeTable, icon, editDialog, save, notify } = ctx;
  const today = todayInClinic();
  const sampleData = [{ date: today, branch: "Bhagat Netralaya Munger", registrations: 3, billedPatients: 5, billed: 100000, collected: 100000 }];
  main.innerHTML = heading("Compare branches", "Review registration and billing totals by branch and date.",
    '<button type="button" class="primary" id="add-daily">+ Add daily totals</button>')
    + `<section class="panel feature-panel"><form id="branch-filters" class="tool-filters">
        <div class="field"><label for="branch-start">From date</label><input id="branch-start" type="date" name="start" required></div>
        <div class="field"><label for="branch-end">To date</label><input id="branch-end" type="date" name="end" required></div>
        <button type="submit" class="primary">Run report</button>
        <label class="filter-check"><input id="branch-demo" type="checkbox" ${model.value.length ? "" : "checked"}> Show sample data</label>
      </form><p id="report-date" class="field-hint report-note" role="status"></p>
      <p class="field-hint report-note">Enter daily branch totals to build this report. Patient counts are summed across days.</p></section>`
    + resultsPanel("Branch totals", "Search branches", icon)
    + '<details id="daily-detail" class="panel feature-panel"><summary><strong>Saved daily totals</strong></summary><div id="daily-records"></div></details>';

  const filter = main.querySelector("#branch-filters");
  const demo = filter.querySelector("#branch-demo");
  const start = filter.elements.namedItem("start");
  const end = filter.elements.namedItem("end");
  const dateNote = main.querySelector("#report-date");
  const result = main.querySelector(".tool-results");
  const search = result.querySelector('input[type="search"]');
  const daily = main.querySelector("#daily-records");
  let submitted = {};
  let rows = [];
  const initialDate = model.value.map(({ date }) => date).sort().at(-1) ?? today;
  start.value = initialDate;
  end.value = initialDate;
  const pager = tablePager(result, (current) => makeTable(branchColumns, current.length ? current.map((row) =>
    `<tr><th scope="row">${e(row.branch)}</th><td>${row.registrations}</td><td>${row.billedPatients}</td>
    <td>${payment.format(row.billed / 100)}</td><td>${payment.format(row.collected / 100)}</td></tr>`).join("") :
    '<tr><td colspan="5">No results in this date range.</td></tr>'));

  function draw() {
    const { start, end } = submitted;
    rows = summarizeBranches(demo.checked ? sampleData : model.value, start, end, search.value);
    pager.update(rows);
    dateNote.textContent = `${start} to ${end}${demo.checked ? " · Sample data" : ""}`;
    const current = model.value.filter((row) => row.date >= start && row.date <= end && normal(row.branch).includes(normal(search.value)))
      .sort((a, b) => b.date.localeCompare(a.date));
    daily.innerHTML = current.length ? makeTable(["Date", ...branchColumns, "Action"], current.map((row) =>
      `<tr><td>${e(row.date)}</td><th scope="row">${e(row.branch)}</th><td>${row.registrations}</td><td>${row.billedPatients}</td>
      <td>${payment.format(row.billed / 100)}</td><td>${payment.format(row.collected / 100)}</td>
      <td><button type="button" class="secondary" data-edit-day="${e(row.id)}">Edit</button></td></tr>`).join("")) :
      '<p class="empty-message">No daily totals have been entered for this date range.</p>';
  }

  function applyDate() {
    end.setCustomValidity(start.value && end.value && end.value < start.value ? "Choose an end date on or after the start date." : "");
    if (!filter.reportValidity()) return;
    submitted = { start: start.value, end: end.value };
    draw();
  }

  function editDay(row) {
    const required = { required: true };
    const amount = { required: true, min: 0, max: 1e10, step: 0.01 };
    const numeric = { required: true, min: 0, max: 1e9 };
    const fields = [
      { name: "branch", label: "Branch name", type: "text", value: "", ...required },
      { name: "date", label: "Reporting date", type: "date", value: submitted.end, ...required },
      { name: "registrations", label: "New registrations", type: "number", value: 0, ...numeric },
      { name: "billedPatients", label: "Patients billed", type: "number", value: 0, ...numeric },
      { name: "billed", label: "Amount billed (₹)", type: "number", value: 0, ...amount },
      { name: "collected", label: "Amount collected (₹)", type: "number", value: 0, ...amount },
    ];
    editDialog(fields, row ? { ...row, billed: row.billed / 100, collected: row.collected / 100 } : null, "daily totals", async (values) => {
      if (values.branch.length > 120) throw new Error("Keep the branch name to 120 characters.");
      if (model.value.some((item) => item.id !== row?.id && item.date === values.date && normal(item.branch) === normal(values.branch))) {
        throw new Error("This branch already has totals for that day. Edit the existing row.");
      }
      const record = { ...values, id: row?.id ?? crypto.randomUUID(), billed: Math.round(values.billed * 100), collected: Math.round(values.collected * 100) };
      await save(key, model, row ? model.value.map((item) => item.id === row.id ? record : item) : [...model.value, record]);
      if (isCurrent()) {
        demo.checked = false;
        if (record.date < start.value || record.date > end.value) start.value = end.value = record.date;
        applyDate();
      }
      notify("Branch totals saved.");
    });
  }

  filter.onsubmit = (event) => { event.preventDefault(); applyDate(); };
  start.oninput = end.oninput = () => { end.setCustomValidity(""); };
  search.oninput = demo.onchange = draw;
  main.querySelector("#add-daily").onclick = () => editDay(null);
  daily.onclick = (event) => {
    const control = event.target.closest("[data-edit-day]");
    if (control) editDay(model.value.find((row) => row.id === control.dataset.editDay));
  };
  pager.download.onclick = () => downloadCsv(`${demo.checked ? "sample-" : ""}branch-totals-${submitted.start}-${submitted.end}.csv`,
    [branchColumns, ...rows.map(branchCells)]);
  applyDate();
}

const auditColumns = ["Staff name", "From ID", "Patient from", "To ID", "Patient to", "Time"];
const timeFormat = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const auditCells = (row) => [row.staff, row.fromId, row.fromName, row.toId, row.toName, timeFormat.format(new Date(row.time))];

async function loadMerges(ctx, isCurrent) {
  const endpoint = "/api/patient-merges";
  let model = await ctx.api(endpoint);
  if (!isCurrent()) return;
  const { main, heading, makeTable, icon, modal, notify } = ctx;
  main.innerHTML = heading("Merge patients", "Review a duplicate patient ID and choose which record to keep.") +
    `<section class="panel feature-panel">
      <form id="merge-input" class="tool-filters">
        <div class="field"><label for="merge-from">Patient ID from</label><input id="merge-from" name="from" list="sample-ids" maxlength="40" required placeholder="Duplicate patient ID"></div>
        <div class="field"><label for="merge-to">Patient ID to</label><input id="merge-to" name="to" list="sample-ids" maxlength="40" required placeholder="Patient ID to keep"></div>
        <button class="primary" type="submit">Review merge</button>
        <datalist id="sample-ids"></datalist>
      </form>
      <p class="field-hint report-note" id="merge-status" role="status"></p>
      <details id="sample-patients" class="sample-patients"><summary>Sample patient IDs</summary><div></div></details>
    </section>` + resultsPanel("Merge history", "Search merge history", icon);

  const form = main.querySelector("#merge-input");
  const notice = main.querySelector("#merge-status");
  const result = main.querySelector(".tool-results");
  const search = result.querySelector('input[type="search"]');
  let rows = [];
  const pager = tablePager(result, (current) => makeTable(auditColumns, current.length ? current.map((row) =>
    `<tr>${auditCells(row).map((cell) => `<td>${e(cell)}</td>`).join("")}</tr>`).join("") :
    '<tr><td colspan="6">No matching merges.</td></tr>'));

  function drawHistory() {
    rows = model.history.filter((row) => auditCells(row).some((cell) => normal(cell).includes(normal(search.value))));
    pager.update(rows);
  }
  function draw() {
    const available = model.patients.filter((row) => !row.mergedInto);
    main.querySelector("#sample-ids").innerHTML = available.map((row) => `<option value="${e(row.id)}">${e(row.name)}</option>`).join("");
    main.querySelector("#sample-patients div").innerHTML = `<ul>${model.patients.map((row) =>
      `<li><strong>${e(row.id)}</strong> ${e(row.name)}${row.mergedInto ? ` · Merged into ${e(row.mergedInto)}` : ""}</li>`).join("")}</ul>`;
    drawHistory();
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const find = (name) => model.patients.find((row) => normal(row.id) === normal(data.get(name)));
    const from = find("from");
    const to = find("to");
    if (!from || !to || from.id === to.id || from.mergedInto || to.mergedInto) {
      notice.textContent = "Choose two different active sample patient IDs.";
      return;
    }
    modal.innerHTML = `<form><div class="dialog-heading"><h2 id="editor-title">Confirm patient merge</h2></div>
      <dl class="merge-review"><div><dt>Duplicate record</dt><dd>${e(from.id)} · ${e(from.name)}</dd></div>
        <div><dt>Record to keep</dt><dd>${e(to.id)} · ${e(to.name)}</dd></div></dl>
      <p class="field-hint">The duplicate ID will point to the record you keep. The action is recorded in merge history.</p>
      <div class="form-actions"><span class="save-message" role="status"></span>
        <button type="button" class="secondary cancel" autofocus>Cancel</button><button type="submit" class="primary">Merge records</button></div></form>`;
    const confirm = modal.querySelector("form");
    confirm.querySelector(".cancel").onclick = () => modal.close();
    confirm.onsubmit = async (event) => {
      event.preventDefault();
      const button = confirm.querySelector('[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      try {
        await ctx.api(endpoint, "POST", { from: from.id, to: to.id });
        if (modal.contains(confirm)) modal.close();
        const refreshed = await ctx.api(endpoint);
        if (isCurrent()) { model = refreshed; form.reset(); draw(); }
        notify("Sample patient records merged.");
      } catch (error) {
        if (modal.open && modal.contains(confirm)) confirm.querySelector(".save-message").textContent = error.message;
        else notify(error.message, true);
      } finally {
        button.disabled = false;
      }
    };
    modal.showModal();
  };
  search.oninput = drawHistory;
  pager.download.onclick = () => downloadCsv("sample-patient-merge-history.csv", [auditColumns, ...rows.map(auditCells)]);
  notice.textContent = "This workspace uses sample patient records for merges.";
  draw();
}

export const otherRoutes = {
  "form-templates": loadTemplates,
  "eye-library": loadLibrary,
  "compare-branches": loadBranches,
  "merge-patients": loadMerges,
};
