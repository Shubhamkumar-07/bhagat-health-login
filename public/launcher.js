import { moduleLinks } from "./modules.js";

const descriptions = {
  doctor: "Consultation queue", frontdesk: "Booking and check-in", admin: "Clinic settings",
  "lab-workspace": "Lab requests", ipd: "Inpatient list", reports: "Worklist and branch reports",
  "pharmacy-workspace": "Pharmacy requests", robin: "Clinic analytics",
};

const updates = [
  ["robin", "major", "Explore Robin Insights", "Review patient, appointment, and prescription trends in the new Robin workspace.",
    "Use the date, persona, and visit filters to see how the reference metrics change.", "robin"],
  ["templates", "major", "Build reusable forms", "Create Doctor and IPD forms with a field palette and rich-text editor.",
    "Open a saved form to edit its layout, or preview and print a blank or filled copy.", "form-templates"],
  ["compare", "major", "Compare branch totals", "Review registrations and billed and collected amounts for a selected date range.",
    "Add a daily summary per branch, then run your report and export the filtered results as CSV.", "compare-branches"],
  ["merges", "minor", "Review duplicate patient IDs", "Compare the source and destination IDs before you confirm a sample merge.",
    "The audit history keeps the record IDs, names, and the time of each merge.", "merge-patients"],
  ["library", "minor", "Find eye examination labels", "The ophthalmic library groups reusable labels into ten examination categories.",
    "Search across categories, add your own labels, and copy them for reuse.", "eye-library"],
  ["preview", "minor", "Preview clinic print layouts", "Check the discharge sheet and lab report layout as you adjust its print settings.",
    "Upload the header and footer images, then preview the print and PDF layouts independently.", "clinic"],
];
const routeNames = {
  robin: "Open Robin Insights", "form-templates": "Open form templates", "compare-branches": "Open branch reports", "merge-patients": "Open patient merges",
  "eye-library": "Open ophthalmic library", clinic: "Open clinic preferences",
};

export function attachLauncher(ctx, navigate) {
  const { icon, get, save, notify } = ctx;
  const dialog = document.querySelector("#workspace-launcher");
  const trigger = document.querySelector("#open-launcher");
  trigger.innerHTML = icon("grid") + '<span>Apps & updates</span>';
  let opening = 0;

  trigger.onclick = async () => {
    const request = ++opening;
    dialog.innerHTML = `<div class="launcher-header"><div><h2 id="launcher-title">Apps & updates</h2><p>Shortcuts to Bhagat Health tools</p></div>
      <button type="button" class="icon-button dialog-close" aria-label="Close apps and updates" autofocus>×</button></div>
      <nav class="shortcut-grid" aria-label="Application shortcuts">
        ${moduleLinks.map(([route, label, symbol]) => `<a href="#${route}">
          ${icon(symbol)}<strong>${label}</strong><small>${descriptions[route]}</small></a>`).join("")}
      </nav><div class="launcher-guide-trigger"><button type="button" id="launcher-guide" class="link-button" aria-controls="launcher-help" aria-expanded="false">Quick-start guide</button></div>
      <div id="launcher-help" hidden class="launcher-guide"><h3>Quick-start guide</h3><ol>
        <li>Use Staff and Services to set up your clinic directory and appointment services.</li>
        <li>Open Preferences to configure billing, pharmacy, lab and print layouts.</li>
        <li>Open Other to create forms, manage examination labels, run branch reports or try a sample patient merge.</li>
      </ol></div>
      <div class="launcher-feed"><div class="feature-heading"><h3>Workspace updates</h3>
        <button class="secondary" type="button" id="saved-updates" aria-pressed="false">Saved updates</button></div>
        <p class="field-hint launcher-status" role="status">Loading updates…</p><div class="update-grid"></div></div>`;
    dialog.querySelector(".dialog-close").onclick = () => dialog.close();
    dialog.querySelectorAll(".shortcut-grid a").forEach((link) => link.onclick = (event) => {
      event.preventDefault();
      navigate(link.hash.slice(1), link.dataset.section);
      dialog.close();
    });
    dialog.querySelector("#launcher-guide").onclick = () => {
      const guide = dialog.querySelector("#launcher-help");
      guide.hidden = !guide.hidden;
      dialog.querySelector("#launcher-guide").setAttribute("aria-expanded", String(!guide.hidden));
      if (!guide.hidden) {
        guide.tabIndex = -1;
        guide.focus();
      }
    };
    dialog.showModal();

    const status = dialog.querySelector(".launcher-status");
    const grid = dialog.querySelector(".update-grid");
    const savedButton = dialog.querySelector("#saved-updates");
    let model;
    try {
      model = await get("update-preferences", {});
      if (request !== opening || !dialog.open) return;
    } catch (error) {
      status.textContent = error.message;
      return;
    }

    const expanded = new Set();
    const all = new Set();
    let savedOnly = false;
    let saving = false;
    function draw() {
      status.textContent = "";
      savedButton.setAttribute("aria-pressed", String(savedOnly));
      const column = (kind, title) => {
        const entries = updates.filter((item) => item[1] === kind && (!savedOnly || model.value[item[0]]?.saved));
        const limit = kind === "major" ? 1 : 2;
        const visible = all.has(kind) || savedOnly ? entries : entries.slice(0, limit);
        return `<section><div class="update-heading"><h4>${title}</h4>
          ${entries.length > limit && !savedOnly ? `<button class="link-button" type="button" data-all="${kind}">${all.has(kind) ? "Show fewer" : "View all"}</button>` : ""}
          </div>${visible.length ? visible.map(([id, , title, summary, details, route]) => {
            const preference = model.value[id] ?? { saved: false, feedback: "" };
            return `<article class="update-card"><h5>${title}</h5><p>${summary}</p>
              ${expanded.has(id) ? `<p>${details} <a href="#${route}">${routeNames[route]}</a></p>` : ""}
              <button class="link-button" type="button" data-expand="${id}" aria-expanded="${expanded.has(id)}">${expanded.has(id) ? "Show less" : "Show more"}</button>
              <div class="update-actions">
                ${kind === "major" ? `<button class="secondary" type="button" aria-pressed="${preference.feedback === "helpful"}" data-feedback="helpful" data-id="${id}">Helpful</button>
                <button class="secondary" type="button" aria-pressed="${preference.feedback === "unhelpful"}" data-feedback="unhelpful" data-id="${id}">Not helpful</button>` : ""}
                <button class="secondary bookmark" type="button" aria-pressed="${preference.saved}" data-bookmark="${id}">${preference.saved ? "Saved" : "Bookmark"}</button>
              </div></article>`;
          }).join("") : '<p class="empty-message">No saved updates here.</p>'}</section>`;
      };
      grid.innerHTML = column("major", "Major updates") + column("minor", "Minor updates");
    }

    savedButton.onclick = () => { savedOnly = !savedOnly; draw(); };
    grid.onclick = async (event) => {
      const link = event.target.closest("a");
      if (link) {
        event.preventDefault();
        navigate(link.hash.slice(1));
        dialog.close();
        return;
      }
      const button = event.target.closest("button");
      if (!button || saving) return;
      const { all: view, expand, bookmark, id, feedback } = button.dataset;
      if (view || expand) {
        const values = view ? all : expanded;
        const key = view || expand;
        if (values.has(key)) values.delete(key);
        else values.add(key);
        draw();
        grid.querySelector(view ? `[data-all="${key}"]` : `[data-expand="${key}"]`)?.focus();
        return;
      }
      const key = bookmark || id;
      const current = model.value[key] ?? { saved: false, feedback: "" };
      const value = bookmark ? { ...current, saved: !current.saved } :
        { ...current, feedback: current.feedback === feedback ? "" : feedback };
      saving = true;
      try {
        await save("update-preferences", model, { ...model.value, [key]: value });
        if (request !== opening || !dialog.open) return;
        draw();
        const selector = bookmark ? `[data-bookmark="${key}"]` : `[data-id="${key}"][data-feedback="${feedback}"]`;
        (grid.querySelector(selector) ?? savedButton).focus();
        status.textContent = bookmark ? (value.saved ? "Update bookmarked." : "Bookmark removed.") : "Feedback saved.";
        notify(status.textContent);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        saving = false;
      }
    };
    draw();
  };
}
