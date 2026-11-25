import { escapeHtml as e } from "./forms.js";

const fields = ["Date", "Text", "Small text", "Text area", "Number", "Name", "Age", "Gender", "Signature"];
const fonts = ["Arial", "Georgia", "Times New Roman", "Verdana", "Courier New"];
const tags = new Set(["P", "DIV", "BR", "B", "STRONG", "I", "EM", "U", "SPAN", "FONT", "SMALL",
  "UL", "OL", "LI", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "H2", "H3"]);
const snippet = (name) => `<span class="template-token" contenteditable="false" data-token="${e(name)}">${e(name)}</span>`;
const initialTemplates = [{ id: "sample-form", name: "Patient information form", access: "Both", html:
  `<h2>Patient information</h2><p>Patient name: ${snippet("Name")} &nbsp; Date: ${snippet("Date")}</p><p>Notes: ${snippet("Text area")}</p><p>Signature: ${snippet("Signature")}</p>` }];

export function cleanTemplate(html) {
  const source = document.createElement("template");
  source.innerHTML = html;
  const output = document.createElement("div");

  function append(node, parent, depth) {
    if (depth > 60) return;
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(document.createTextNode(node.textContent));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.namespaceURI !== "http://www.w3.org/1999/xhtml") return;
    if (["SCRIPT", "STYLE", "TEMPLATE", "IFRAME", "OBJECT"].includes(node.tagName)) return;
    const token = node.getAttribute("data-token");
    if (node.tagName === "SPAN" && fields.includes(token)) {
      const chip = document.createElement("span");
      chip.className = "template-token";
      chip.contentEditable = "false";
      chip.dataset.token = token;
      chip.textContent = token;
      parent.append(chip);
      return;
    }
    if (!tags.has(node.tagName)) {
      for (const child of node.childNodes) append(child, parent, depth + 1);
      return;
    }

    const result = document.createElement(node.tagName.toLowerCase());
    const align = node.style.textAlign || node.getAttribute("align");
    if (["left", "center", "right", "justify"].includes(align)) result.style.textAlign = align;
    const font = (node.style.fontFamily || node.getAttribute("face") || "").replaceAll('"', "").replaceAll("'", "");
    const approvedFont = fonts.find((name) => name.toLowerCase() === font.toLowerCase());
    if (approvedFont) result.style.fontFamily = approvedFont;
    const size = node.style.fontSize;
    if (/^(?:x-small|small|medium|large|x-large|xx-large|[0-9]{1,2}px)$/.test(size)) result.style.fontSize = size;
    if (node.tagName === "FONT" && /^[1-7]$/.test(node.getAttribute("size") ?? "")) {
      result.setAttribute("size", node.getAttribute("size"));
    }
    for (const child of node.childNodes) append(child, result, depth + 1);
    parent.append(result);
  }

  for (const node of source.content.childNodes) append(node, output, 0);
  return output.innerHTML;
}

function preview(modal, html) {
  modal.classList.add("template-preview-dialog");
  modal.addEventListener("close", () => modal.classList.remove("template-preview-dialog"), { once: true });
  modal.innerHTML = `<div class="dialog-heading"><h2 id="editor-title">Form preview</h2>
    <button type="button" class="icon-button dialog-close" aria-label="Close preview">×</button></div>
    <div class="rich-paper template-print-body">${cleanTemplate(html)}</div>
    <div class="form-actions"><button type="button" class="secondary template-close">Close</button>
      <button type="button" class="primary template-print">Print / Save as PDF</button></div>`;
  const paper = modal.querySelector(".rich-paper");
  paper.querySelectorAll("[data-token]").forEach((token) => {
    const field = token.dataset.token;
    const control = field === "Text area" ? document.createElement("textarea") : document.createElement("input");
    control.setAttribute("aria-label", field);
    if (control.tagName === "INPUT") control.type = field === "Date" ? "date" : ["Age", "Number"].includes(field) ? "number" : "text";
    if (field === "Age") control.min = 0;
    if (field === "Small text") control.className = "small";
    if (control.type !== "date") control.placeholder = field;
    token.replaceWith(control);
  });
  modal.querySelectorAll(".dialog-close, .template-close").forEach((button) => button.onclick = () => modal.close());
  modal.querySelector(".template-print").onclick = () => {
    if (document.getElementById("print-sheet")) return;
    const sheet = paper.cloneNode(true);
    sheet.id = "print-sheet";
    const originals = [...paper.querySelectorAll("input, textarea")];
    sheet.querySelectorAll("input, textarea").forEach((field, i) => {
      const text = document.createElement(field.tagName === "TEXTAREA" ? "div" : "span");
      text.className = "printed-field";
      text.textContent = originals[i].value || "\u00a0";
      field.replaceWith(text);
    });
    // Keep the snapshot outside the dialog for the existing workspace print rules.
    modal.close();
    document.body.append(sheet);
    try { window.print(); } finally { sheet.remove(); }
  };
  modal.showModal();
}

export async function loadTemplates(ctx, isCurrent) {
  const key = "form-templates";
  const model = await ctx.get(key, initialTemplates);
  if (!isCurrent()) return;

  const { main, heading, modal, save, notify } = ctx;
  main.innerHTML = heading("Form templates", "Create reusable forms for doctors and inpatient care.") +
    `<div class="template-layout">
      <section class="panel template-library"><div class="feature-heading"><h2>Saved forms</h2><button id="new-template" type="button" class="secondary">+ New form</button></div>
        <div class="template-filters">
          <label><input type="checkbox" value="Doctor" checked> Doctor</label>
          <label><input type="checkbox" value="IPD" checked> IPD</label>
        </div><div id="saved-templates"></div>
      </section>
      <section class="panel feature-panel">
        <div class="feature-heading"><h2 id="template-heading">Create custom form</h2></div>
        <form id="template-form">
          <div class="field-grid template-metadata"><div class="field"><label for="template-name">Form name</label>
            <input id="template-name" name="name" maxlength="120" required><span class="field-hint">The name identifies the template in this list.</span></div>
            <fieldset class="field choices"><legend>Form access</legend><div>
            ${["Doctor", "IPD", "Both"].map((access) => `<label><input type="radio" name="access" value="${access}" required> ${access}</label>`).join("")}</div></fieldset>
          </div>
          <p class="editor-label" id="form-content-label">Form content</p>
          <div class="template-editor">
            <div class="template-toolbar" aria-label="Form formatting">
              <div class="format-buttons">
                <button type="button" data-command="bold" aria-label="Bold"><b>B</b></button>
                <button type="button" data-command="italic" aria-label="Italic"><i>I</i></button>
                <button type="button" data-command="underline" aria-label="Underline"><u>U</u></button>
              </div>
              <label class="visually-hidden" for="template-font">Font family</label>
              <select id="template-font" data-format="fontName"><option value="">Font family</option>${fonts.map((font) => `<option>${font}</option>`).join("")}</select>
              <label class="visually-hidden" for="template-size">Font size</label>
              <select id="template-size" data-format="fontSize"><option value="">Font size</option>
                ${["Small", "Normal", "Large", "Extra large"].map((label, i) => `<option value="${i + 2}">${label}</option>`).join("")}</select>
              <label class="visually-hidden" for="template-align">Align text</label>
              <select id="template-align"><option value="">Alignment</option>
                <option value="justifyLeft">Left</option><option value="justifyCenter">Centre</option>
                <option value="justifyRight">Right</option><option value="justifyFull">Justify</option></select>
              <label class="visually-hidden" for="template-table">Insert table</label>
              <select id="template-table"><option value="">Insert table</option>
                <option value="2,2">2 × 2</option><option value="3,2">3 × 2</option><option value="3,3">3 × 3</option><option value="4,4">4 × 4</option></select>
            </div>
            <div class="template-palette" aria-label="Insert a field">
              ${fields.map((name) => `<button type="button" class="secondary" data-field="${name}">+ ${name}</button>`).join("")}
            </div>
            <div class="rich-paper" id="form-content" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="form-content-label" data-placeholder="Write your form or insert a field…"></div>
          </div>
          <div class="form-actions"><span id="template-status" class="save-message" role="status"></span>
            <button type="button" class="secondary" id="preview-template">Preview</button><button type="submit" class="primary">Save form</button></div>
        </form>
      </section>
    </div>`;

  const form = main.querySelector("#template-form");
  const content = form.querySelector("#form-content");
  const name = form.elements.namedItem("name");
  const filters = [...main.querySelectorAll(".template-filters input")];
  const list = main.querySelector("#saved-templates");
  const status = main.querySelector("#template-status");
  let active = null;
  let selection;
  let draftVersion = 0;

  function drawList() {
    const choices = filters.filter((input) => input.checked).map((input) => input.value);
    const visible = model.value.filter((row) => choices.includes(row.access) || (row.access === "Both" && choices.length));
    list.innerHTML = visible.length ? visible.map((row) => `<button type="button" class="template-item" data-id="${e(row.id)}" aria-pressed="${active === row.id}">
      <strong>${e(row.name)}</strong><span>${row.access === "Both" ? "Doctor & IPD" : e(row.access)}</span></button>`).join("") :
      '<p class="empty-message">No forms match these filters.</p>';
  }

  function load(row) {
    draftVersion++;
    active = row?.id ?? null;
    form.reset();
    name.value = row?.name ?? "";
    if (row) form.elements.namedItem("access").value = row.access;
    content.innerHTML = row ? cleanTemplate(row.html) : "";
    selection = undefined;
    status.textContent = "";
    main.querySelector("#template-heading").textContent = row ? "Edit custom form" : "Create custom form";
    drawList();
    name.focus();
  }

  const capture = () => {
    const selected = window.getSelection();
    if (selected?.rangeCount && content.contains(selected.getRangeAt(0).commonAncestorContainer)) {
      selection = selected.getRangeAt(0).cloneRange();
    }
  };
  ["keyup", "mouseup", "blur", "input"].forEach((event) => content.addEventListener(event, capture));
  function command(type, option) {
    content.focus();
    const selected = window.getSelection();
    if (selected) {
      if (!selection || !content.contains(selection.commonAncestorContainer)) {
        selection = document.createRange();
        selection.selectNodeContents(content);
        selection.collapse(false);
      }
      selected.removeAllRanges();
      selected.addRange(selection);
    }
    document.execCommand(type, false, option);
    capture();
  }

  form.querySelectorAll("[data-command], [data-field]").forEach((button) => {
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.onclick = () => button.dataset.field
      ? command("insertHTML", snippet(button.dataset.field) + " ")
      : command(button.dataset.command);
  });
  form.querySelectorAll("[data-format]").forEach((input) => input.onchange = () => {
    if (input.value) command(input.dataset.format, input.value);
    input.selectedIndex = 0;
  });
  form.querySelector("#template-align").onchange = (event) => {
    if (event.target.value) command(event.target.value);
    event.target.selectedIndex = 0;
  };
  form.querySelector("#template-table").onchange = (event) => {
    if (!event.target.value) return;
    const [rows, columns] = event.target.value.split(",").map(Number);
    command("insertHTML", `<table><tbody>${`<tr>${"<td><br></td>".repeat(columns)}</tr>`.repeat(rows)}</tbody></table><p><br></p>`);
    event.target.selectedIndex = 0;
  };
  content.onpaste = (event) => {
    event.preventDefault();
    capture();
    command("insertText", event.clipboardData.getData("text/plain"));
  };
  content.ondrop = (event) => event.preventDefault();

  main.querySelector("#new-template").onclick = () => load();
  list.onclick = (event) => {
    const item = event.target.closest("[data-id]");
    if (item) load(model.value.find((row) => row.id === item.dataset.id));
  };
  filters.forEach((input) => input.onchange = drawList);

  function formHtml() {
    return cleanTemplate(content.innerHTML);
  }
  main.querySelector("#preview-template").onclick = () => preview(modal, formHtml());
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (event.submitter?.disabled) return;
    const html = formHtml();
    const sample = document.createElement("template");
    sample.innerHTML = html;
    if (!name.value.trim() || !sample.content.textContent.trim()) {
      status.textContent = "Enter a form name and add some form content.";
      return;
    }
    if (html.length > 48_000) {
      status.textContent = "This form is too long to save.";
      return;
    }
    const previous = active;
    const draft = draftVersion;
    const row = { id: previous ?? crypto.randomUUID(), name: name.value.trim(),
      access: form.elements.namedItem("access").value, html };
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await save(key, model, previous ? model.value.map((item) => item.id === previous ? row : item) : [...model.value, row]);
      if (!isCurrent()) return;
      if (draft !== draftVersion) { drawList(); notify("Form saved."); return; }
      active = row.id;
      main.querySelector("#template-heading").textContent = "Edit custom form";
      drawList();
      status.textContent = "Form saved.";
      notify("Form saved.");
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
  drawList();
}
