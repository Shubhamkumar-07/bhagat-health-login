import { groups, directories, staffTabs, serviceTabs, defaults, settings, editorFields, importedServiceOwners } from "./schema.js";
import { escapeHtml as e, renderField, fieldValues, bindFields, previewPanel } from "./forms.js";

import { otherRoutes } from "./other.js";
import { attachLauncher } from "./launcher.js";
import { configureAccount } from "./account.js";
import { moduleLinks, moduleRoutes } from "./modules.js";
import { canOpen, roleLabels, roleWorkspaces } from "./access.js";
import { loadAccounts } from "./accounts.js";
const demoRequest = location.pathname === "/demo" ? (await import("./demo.js")).createDemoRequest() : null;
let personalRequest;

function lazyRoute(load, name, ...args) {
  return async (ctx, isCurrent) => {
    const route = (await load())[name];
    if (isCurrent()) await route(ctx, isCurrent, ...args);
  };
}

const workspaceRoutes = { ...moduleRoutes, accounts: loadAccounts,
  clinical: lazyRoute(() => import("./clinical.js"), "loadClinical"),
  "clinical-settings": lazyRoute(() => import("./clinical.js"), "loadClinicalSettings"),
  robin: lazyRoute(() => import("./robin.js"), "loadRobin"),
  "robin-prescriptions": lazyRoute(() => import("./robin.js"), "loadRobin", "prescriptions"),
};

const main = document.querySelector("#content");
const nav = document.querySelector("#navigation");
const workspaceMenu = document.querySelector("#workspace-menu");
const toast = document.querySelector("#toast");
const modal = document.querySelector("#editor");
let generation = 0;
let noticeTimeout;
let jumpToSection;
let role = "admin";
let routeLifetime;
const localWorkspace = () => personalRequest ?? demoRequest;
const workspaceRole = () => role === "personal" ? "admin" : role;
const allowedRoute = (route) => (route !== "accounts" || !localWorkspace()) && canOpen(workspaceRole(), route);

workspaceMenu.addEventListener("click", () => {
  workspaceMenu.setAttribute("aria-expanded", String(workspaceMenu.getAttribute("aria-expanded") === "false"));
});

nav.addEventListener("click", (event) => {
  if (!event.target.closest("a")) return;
  workspaceMenu.setAttribute("aria-expanded", "false");
  if (workspaceMenu.getClientRects().length) main.focus({ preventScroll: true });
});

const icons = {
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-4m-4-7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-12 5h6"/>',
  clinic: '<path d="M4 21V8l8-5 8 5v13m-18 0h20m-10-11v6m-3-3h6"/>',
  bill: '<path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6m-6 4h6m-6 4h4"/>',
  pharmacy: '<path d="m8 15 7-7m2-4 3 3a4 4 0 0 1 0 6l-7 7a4 4 0 0 1-6 0l-3-3a4 4 0 0 1 0-6l7-7a4 4 0 0 1 6 0Zm-9 3 9 9"/>',
  lab: '<path d="M9 3h6m-5 0v7l-6 8a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-8V3M7 15h10"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  payer: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="m13 6 5 5M4 20l1-5L16 4a2 2 0 1 1 4 4L9 19l-5 1Z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 4v5m4-5v5"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  chart: '<path d="M3 3v18h18M8 16v-4m5 4V8m5 8V5"/>',
  merge: '<path d="M5 5v3a4 4 0 0 0 4 4h10M5 19v-3a4 4 0 0 1 4-4m7-4 4 4-4 4"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

const readable = (value) => value === undefined || value === null || value === "" ? "—" : e(value);

async function api(path, method = "GET", data) {
  const request = localWorkspace() ?? serverApi;
  return request(path, method, data);
}

async function serverApi(path, method = "GET", data) {
  const response = await fetch(path, {
    method,
    ...(data instanceof FormData ? { body: data } : data === undefined ? {} : {
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    }),
  });
  if (response.status === 401) {
    location.replace("/");
    throw new Error("Sign in to continue.");
  }
  const result = await response.json().catch(() => ({}));
  if (response.status === 403 && result.code === "password_expired") location.reload();
  if (!response.ok) throw new Error(result.error ?? "The workspace is temporarily unavailable.");
  return result;
}

async function get(key, fallback) {
  const result = await api("/api/sections/" + key);
  return { ...result, value: result.value ?? structuredClone(fallback) };
}

async function save(key, model, value) {
  const { revision } = await api("/api/sections/" + key, "PUT", { value, revision: model.revision });
  Object.assign(model, { revision, value });
}

function notify(message, failed = false) {
  clearTimeout(noticeTimeout);
  toast.textContent = message;
  toast.classList.toggle("failed", failed);
  noticeTimeout = setTimeout(() => { toast.textContent = ""; }, 5200);
}

function navKey(key) {
  if (key === "robin-prescriptions") return "robin";
  if (staffTabs.includes(key)) return "staff";
  if (serviceTabs.includes(key)) return "appointments";
  return key;
}

function heading(title, subtitle = "", action = "") {
  return `<div class="page-title"><div><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ""}</div>${action}</div>`;
}

function button(label, iconName, attributes = "") {
  return `<button type="button" class="primary" ${attributes}>${iconName ? icon(iconName) : ""}${e(label)}</button>`;
}

function tabs(keys, selected) {
  return `<nav class="tabs" aria-label="Section">${keys.map((key) =>
    `<a href="#${key}" ${key === selected ? 'aria-current="page"' : ""}>${directories[key][0]}</a>`).join("")}</nav>`;
}

function actionButtons(row) {
  return `<div class="row-actions">
    <button class="icon-button" aria-label="Edit ${e(row.name)}" title="Edit" data-edit="${e(row.id)}">${icon("edit")}</button>
    <button class="icon-button danger" aria-label="Delete ${e(row.name)}" title="Delete" data-delete="${e(row.id)}">${icon("trash")}</button>
  </div>`;
}

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

function makeTable(headers, markup) {
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="Records table"><table><thead><tr>
    ${headers.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>${markup}</tbody></table></div>`;
}

function renderRows(key, rows, offset, staffList) {
  const doctor = (id) => staffList.find((person) => person.id === id)?.name;
  if (serviceTabs.includes(key)) {
    const valid = key === "appointments";
    return makeTable(["Code", "Service ID", "Service name", "Price", "GST (%)", "Priority", "Service owner", "Service colour", ...(valid ? ["Valid till"] : []), "Actions"],
      rows.map((row) => `<tr><td>${readable(row.code)}</td><td class="record-id">${e(row.serviceId || row.id)}</td><th scope="row">${e(row.name)}</th>
        <td class="numeric">${money.format(row.price)}</td><td class="numeric">${e(row.gst)}%</td><td><span class="tag">${e(valid ? ({ None: "0", "1-High": "1", "2-Medium": "2", "3-Low": "3" }[row.priority] ?? row.priority) : row.priority)}</span></td>
        <td>${readable(doctor(row.owner))}</td><td>${/^#[0-9a-f]{6}$/i.test(row.color) ? `<span class="color-chip" style="--swatch:${row.color}"></span>${e(row.color)}` : "—"}</td>
        ${valid ? `<td>${e(row.valid)} days</td>` : ""}<td>${actionButtons(row)}</td></tr>`).join(""));
  }
  if (key === "departments" || key === "payers") {
    const department = key === "departments";
    return makeTable(department ? ["#", "Department", "Department head", "Department type", "Department location", "Actions"] :
      ["Payer", "Payer details", "Billing mode", "Default", "Actions"],
      rows.map((row, index) => department
        ? `<tr><td>${offset + index + 1}</td><th scope="row">${e(row.name)}</th><td>${readable(doctor(row.head))}</td><td>${readable(row.type)}</td><td>${readable(row.location)}</td><td>${actionButtons(row)}</td></tr>`
        : `<tr><th scope="row">${e(row.name)}</th><td>${e(row.details)}</td><td>${e(row.mode)}</td><td>${row.default ? '<span class="tag">Default</span>' : '—'}</td><td>${actionButtons(row)}</td></tr>`).join(""));
  }
  return `<ul class="people-list">${rows.map((row) => `<li class="person">
    <span class="avatar">${e(row.name.replace(/^Dr\s+/i, "").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase())}</span>
    <div class="person-name"><strong>${e(row.name)}</strong><span>${e(row.id)}</span></div>
    <div class="person-contact">${row.email ? `<span>${e(row.email)}</span>` : ""}${row.phone ? `<span>${e(row.phone)}</span>` : ""}</div>
    ${row.role ? `<span class="tag person-role">${e(row.role)}</span>` : ""}${actionButtons(row)}
  </li>`).join("")}</ul>`;
}

function bindEditor(form, fields, values, onSave) {
  bindFields(form, fields, values);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const submit = event.submitter ?? form.querySelector('[type="submit"]');
    if (submit?.disabled) return;
    if (submit) submit.disabled = true;
    const status = form.querySelector(".save-message");
    try {
      const value = fieldValues(form, fields, values);
      const missing = fields.find((field) => field.required && value[field.name] === "");
      if (missing) throw new Error(missing.label + " is required.");
      await onSave(value);
      if (status) status.textContent = "Saved.";
    } catch (error) {
      if (status) status.textContent = error.message;
      notify(error.message, true);
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}

function editDialog(fields, row, label, onSave) {
  const values = { ...Object.fromEntries(fields.map((field) => [field.name, field.value])), ...row };
  modal.innerHTML = `<form id="record-editor"><div class="dialog-heading"><h2 id="editor-title">${row ? "Edit" : "Add"} ${label}</h2>
    <button type="button" class="icon-button dialog-close" aria-label="Close">×</button></div>
    <div class="field-grid">${fields.map((field) => renderField(field, values)).join("")}</div>
    <div class="form-actions"><span class="save-message" role="status"></span><button type="button" class="secondary cancel">Cancel</button><button class="primary" type="submit">${row ? "Save changes" : "Add " + label}</button></div>
  </form>`;
  modal.querySelectorAll(".cancel, .dialog-close").forEach((control) => control.onclick = () => modal.close());
  const form = modal.querySelector("form");
  bindEditor(form, fields, values, async (value) => {
    await onSave(value);
    if (modal.contains(form)) modal.close();
  });
  modal.showModal();
}

function deleteDialog(row, onDelete) {
  modal.innerHTML = `<form><h2 id="editor-title">Delete ${e(row.name)}?</h2><p>This removes the record from the workspace.</p>
    <div class="form-actions"><span class="save-message" role="status"></span><button type="button" class="secondary cancel" autofocus>Cancel</button>
    <button type="submit" class="primary destructive">Delete</button></div></form>`;
  modal.querySelector(".cancel").onclick = () => modal.close();
  bindEditor(modal.querySelector("form"), [], {}, async () => { await onDelete(); modal.close(); });
  modal.showModal();
}

function renderDirectory(key, model, staffList) {
  const advanced = key === "departments" || key === "payers";
  const [title, label, description] = directories[key] ?? (key === "departments"
    ? ["Departments", "department", "Set up departments, department heads and locations."]
    : ["Payer details", "payer", "Manage payer billing modes and the default payer for pricing."]);
  const isService = serviceTabs.includes(key);
  const fields = editorFields(key, staffList.filter((person) => person.role === "Doctor"));
  const initial = Object.fromEntries(fields.map((field) => [field.name, field.value]));
  const add = button("Add " + label, "plus", 'id="add-record"');
  main.innerHTML = heading(advanced ? title : isService ? "Services" : "Staff directory", description, advanced ? "" : add)
    + (advanced ? `<section class="panel inline-editor"><h2>Enter ${label} details</h2><form id="inline-entry"><div class="field-grid">
      ${fields.map((field) => renderField(field, initial, "inline-")).join("")}</div><div class="form-actions"><span class="save-message" role="status"></span>
      <button type="submit" class="primary">${icon("plus")}Add ${label}</button></div></form></section>` : tabs(isService ? serviceTabs : staffTabs, key))
    + `<section class="panel">
      <div class="list-toolbar"><div><h2>${advanced ? "Existing " + label + " details" : title}</h2><p class="total" id="total"></p></div>
      <label class="search">${icon("search")}<input type="search" aria-label="Search ${e(title)}" placeholder="Search ${e(title.toLowerCase())}"></label></div>
      <div id="rows"></div><div id="pagination" class="pagination"></div></section>`;

  let page = 0;
  const size = isService ? 12 : 8;
  const search = main.querySelector('input[type="search"]');
  const results = main.querySelector("#rows");
  const pagination = main.querySelector("#pagination");
  const draw = () => {
    const query = search.value.trim().toLowerCase();
    const filtered = model.value.filter((row) => {
      const owner = staffList.find((person) => person.id === (row.owner ?? row.head));
      return [...Object.values(row), owner?.name].some((value) => String(value ?? "").toLowerCase().includes(query));
    });
    page = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1));
    const offset = page * size;
    main.querySelector("#total").textContent = query ? `${filtered.length} matching · ${model.value.length} total` : `${model.value.length} total`;
    results.innerHTML = filtered.length ? renderRows(key, filtered.slice(offset, offset + size), offset, staffList) :
      `<div class="empty">${icon(query ? "search" : isService ? "calendar" : advanced ? "grid" : "people")}<strong>${query ? "No matching records" : "No " + title.toLowerCase() + " yet"}</strong>
      <p>${query ? "Try a different search." : "Add a record to start this directory."}</p>${advanced && !query && key === "payers" ? '<button class="secondary" type="button" id="refresh">Refresh</button>' : ""}</div>`;
    pagination.innerHTML = `<span>${filtered.length ? offset + 1 : 0}–${Math.min(offset + size, filtered.length)} of ${filtered.length}</span>
      <button type="button" class="icon-button" data-page="-1" aria-label="Previous page" ${page === 0 ? "disabled" : ""}>${icon("left")}</button>
      <button type="button" class="icon-button" data-page="1" aria-label="Next page" ${offset + size >= filtered.length ? "disabled" : ""}>${icon("right")}</button>`;
  };

  const persist = async (value, row) => {
    if (key === "appointments" && value.serviceId && model.value.some((item) => item.id !== row?.id &&
      String(item.serviceId || item.id).toLowerCase() === value.serviceId.toLowerCase())) {
      throw new Error("This service ID is already in use.");
    }
    const id = row?.id ?? "BH-" + crypto.randomUUID().slice(0, 8).toUpperCase();
    const records = model.value.map((item) => item.id === id ? { ...row, ...value, id } :
      key === "payers" && value.default ? { ...item, default: false } : item);
    if (!row) records.push({ ...value, id });
    await save(key, model, records);
    draw();
    notify(row ? "Changes saved." : "Record added.");
  };

  search.oninput = () => { page = 0; draw(); };
  pagination.onclick = (event) => {
    const control = event.target.closest("[data-page]");
    if (!control || control.disabled) return;
    page += Number(control.dataset.page);
    draw();
    pagination.querySelector(`[data-page="${control.dataset.page}"]:not(:disabled)`)?.focus();
  };
  results.onclick = async (event) => {
    const control = event.target.closest("button");
    if (!control) return;
    if (control.id === "refresh") {
      try { Object.assign(model, await get(key, defaults[key])); draw(); } catch (error) { notify(error.message, true); }
      return;
    }
    const row = model.value.find((item) => item.id === (control.dataset.edit ?? control.dataset.delete));
    if (!row) return;
    if (control.dataset.edit) editDialog(fields, row, label, (value) => persist(value, row));
    else deleteDialog(row, async () => {
      await save(key, model, model.value.filter((item) => item.id !== row.id));
      draw();
      notify("Record deleted.");
    });
  };

  if (advanced) {
    const form = main.querySelector("#inline-entry");
    bindEditor(form, fields, initial, async (value) => { await persist(value); form.reset(); });
  } else {
    main.querySelector("#add-record").onclick = () => editDialog(fields, null, label, (value) => persist(value));
  }
  draw();
}

const preferenceSections = {
  clinic: ["Clinic preferences", ["clinic", "registration", "discharge-print", "lab-print"]],
  billing: ["Bill preferences", ["billing", "bill-print"]],
  pharmacy: ["Pharmacy preferences", ["pharmacy", "pharmacy-print"]],
  lab: ["Lab preferences", ["lab"]],
};

function settingDefaults(key) {
  return Object.fromEntries(settings[key].fields.map((field) => [field.name, field.value]));
}

function renderPreferences(key, sectionKeys, models, doctorList, clinic) {
  main.innerHTML = heading(preferenceSections[key][0]) + (sectionKeys.length > 1
    ? `<nav class="section-links" aria-label="On this page">${sectionKeys.map((section) => `<button type="button" data-jump="${section}">${settings[section].title}</button>`).join("")}</nav>` : "");
  for (const [index, sectionKey] of sectionKeys.entries()) {
    const config = settings[sectionKey];
    const model = models[index];
    const values = { ...settingDefaults(sectionKey), ...model.value };
    const fields = config.fields.map((field) => field.type === "doctors" ? { ...field, options: doctorList } : field);
    const article = document.createElement("section");
    article.className = "panel preference";
    article.id = "section-" + sectionKey;
    article.innerHTML = `<div class="preference-title"><h2>${config.title}</h2>${config.subtitle ? `<p>${config.subtitle}</p>` : ""}</div>
      <div class="${config.preview ? "preview-layout" : ""}"><form class="settings-form">
        <div class="field-grid ${config.preview || sectionKey === "lab" ? "single-fields" : ""}">
          ${fields.map((field) => renderField(field, values, sectionKey + "-")).join("")}</div>
        ${sectionKey === "registration" ? '<p class="field-hint">SMS options are saved as preferences. Sending messages requires an SMS provider.</p>' : ""}
        <div class="form-actions"><span class="save-message" role="status"></span>
        <button class="primary" type="submit">Save${sectionKey === "clinic" ? " clinic information" : " settings"}</button></div>
      </form>${config.preview ? '<div class="preview"></div>' : ""}</div>`;
    main.append(article);
    const form = article.querySelector("form");
    bindEditor(form, fields, values, async (value) => {
      if (sectionKey === "registration" && Number(value.end) !== 0 && Number(value.start) >= Number(value.end)) {
        throw new Error("Appointment end time must be after the start time.");
      }
      await save(sectionKey, model, value);
      if (sectionKey === "clinic") Object.assign(clinic, value);
      notify(config.title + " saved.");
    });
    if (config.preview) previewPanel(article.querySelector(".preview"), form, fields, values, config.preview, clinic);
  }

  main.querySelectorAll("[data-jump]").forEach((control) => control.onclick = () => {
    const target = document.getElementById("section-" + control.dataset.jump);
    target.scrollIntoView({ block: "start" });
    const title = target.querySelector("h2");
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  });
}

async function render() {
  const requested = location.hash.slice(1);
  if (requested === "content") {
    if (!main.hasAttribute("aria-busy")) return;
  }
  const known = Object.hasOwn(directories, requested) || Object.hasOwn(preferenceSections, requested)
    || Object.hasOwn(otherRoutes, requested) || Object.hasOwn(workspaceRoutes, requested) || requested === "departments" || requested === "payers";
  const key = known && allowedRoute(requested) ? requested : role === "personal" ? "frontdesk" : roleWorkspaces[role]?.[0] ?? "staff";
  if (requested && requested !== key && requested !== "content") history.replaceState(null, "", "#" + key);
  routeLifetime?.abort();
  routeLifetime = new AbortController();
  const current = ++generation;
  const section = jumpToSection?.route === key ? jumpToSection.section : undefined;
  jumpToSection = undefined;
  if (modal.open) modal.close();
  const linksFor = (links) => links.filter(([id]) => allowedRoute(id)).map(([id, name, symbol]) =>
    `<a href="#${id}" ${id === navKey(key) ? 'aria-current="page"' : ""}>${icon(symbol)}${name}</a>`).join("");
  const isWorkspace = Object.hasOwn(workspaceRoutes, key);
  const workspacesOpen = isWorkspace || nav.querySelector(".workspace-links")?.open;
  const workspaceNav = [...moduleLinks, ["clinical", "Prescriptions & scans", "bill"],
    ...(workspaceRole() === "admin" ? [["clinical-settings", "Clinical settings", "clinic"]] : []),
    ...(role === "admin" && !localWorkspace() ? [["accounts", "Staff accounts", "people"]] : [])];
  nav.innerHTML = `<details class="workspace-links" ${workspacesOpen ? "open" : ""}><summary>Workspaces</summary>
    <div class="nav-group">${linksFor(workspaceNav)}</div></details>` +
    groups.filter(([, links]) => links.some(([route]) => allowedRoute(route)))
      .map(([label, links]) => `<div class="nav-group"><p>${label}</p>${linksFor(links)}</div>`).join("");
  const group = isWorkspace ? ["Workspaces", workspaceNav] : groups.find(([, links]) => links.some(([id]) => id === navKey(key)));
  document.querySelector("#breadcrumb").textContent = group[0] + " / " + group[1].find(([id]) => id === navKey(key))[1];
  main.classList.toggle("workspace-wide", navKey(key) === "robin");
  main.setAttribute("aria-busy", "true");
  main.innerHTML = '<p class="loading" role="status">Loading workspace…</p>';
  window.scrollTo(0, 0);

  try {
    const preferences = preferenceSections[key];
    if (isWorkspace) {
      await workspaceRoutes[key]({ ...featureContext, signal: routeLifetime.signal, selection: section, role: workspaceRole() }, () => current === generation);
    } else if (Object.hasOwn(otherRoutes, key)) {
      await otherRoutes[key](featureContext, () => current === generation);
    } else if (preferences) {
      const ids = preferences[1];
      const [staffModel, clinic, ...models] = await Promise.all([
        get("staff", defaults.staff), get("clinic", settingDefaults("clinic")), ...ids.map((id) => get(id, settingDefaults(id))),
      ]);
      if (current !== generation) return;
      renderPreferences(key, ids, models, staffModel.value.filter((person) => person.role === "Doctor"), clinic.value);
      if (section) document.getElementById("section-" + section)?.scrollIntoView({ block: "start" });
    } else {
      const [model, staffModel] = await Promise.all([get(key, defaults[key]),
        serviceTabs.includes(key) || key === "departments" ? get("staff", defaults.staff) : Promise.resolve({ value: [] })]);
      if (current !== generation) return;
      const owners = key === "appointments" ? [...importedServiceOwners, ...staffModel.value] : staffModel.value;
      renderDirectory(key, model, owners);
    }
  } catch (error) {
    if (current !== generation) return;
    main.innerHTML = `<div class="panel empty"><p>${e(error.message)}</p><button class="secondary" type="button">Try again</button></div>`;
    main.querySelector("button").onclick = render;
  } finally {
    if (current === generation) main.removeAttribute("aria-busy");
  }
}

function navigate(route, section) {
  if (location.hash === "#" + route && section && document.getElementById("section-" + section)) {
    document.getElementById("section-" + section).scrollIntoView({ block: "start" });
    return;
  }
  jumpToSection = section ? { route, section } : undefined;
  if (location.hash === "#" + route) {
    main.focus({ preventScroll: true });
  } else {
    location.hash = route;
  }
}

const featureContext = { main, modal, api, get, save, heading, icon, notify, makeTable, editDialog, navigate,
  canOpen: allowedRoute, get demo() { return Boolean(localWorkspace()); } };

async function signOut(event) {
  event?.preventDefault();
  try { await serverApi("/api/logout", "POST"); location.replace("/"); } catch (error) { notify(error.message, true); }
}

const logoutForm = document.querySelector("#logout-form");
const updateAccount = demoRequest ? null : configureAccount({ main, api: serverApi, signOut });
logoutForm.onsubmit = demoRequest ? (event) => { event.preventDefault(); location.assign("/"); } : signOut;
async function start() {
  try {
    if (demoRequest) {
      document.title = "Demo workspace · Bhagat Health";
      document.querySelector("#demo-note").hidden = false;
      document.querySelector("#open-account").hidden = true;
      logoutForm.querySelector("button").textContent = "Exit demo";
    } else {
      const status = await serverApi("/api/session");
      role = status.role;
      if (role === "personal") {
        const { openPersonalWorkspace } = await import("./personal-workspace.js");
        personalRequest = await openPersonalWorkspace(serverApi);
        document.title = "Personal workspace · Bhagat Health";
        document.querySelector(".identity small").textContent = "Personal workspace";
        document.querySelector("#personal-note").hidden = false;
      }
      document.querySelector(".identity").hash = role === "personal" ? "frontdesk" : roleWorkspaces[role]?.[0] ?? "staff";
      const accountButton = document.querySelector("#open-account");
      accountButton.lastChild.textContent = " " + roleLabels[role];
      document.querySelector("#open-launcher").hidden = workspaceRole() !== "admin";
      if (!updateAccount(status)) return;
    }
    if (workspaceRole() === "admin") attachLauncher(featureContext, navigate);
    workspaceMenu.hidden = false;
    window.addEventListener("hashchange", render);
    render();
  } catch (error) {
    main.removeAttribute("aria-busy");
    main.innerHTML = `<div class="panel empty"><p>${e(error.message)}</p><button class="secondary" type="button">Try again</button></div>`;
    main.querySelector("button").onclick = start;
  }
}
start();
