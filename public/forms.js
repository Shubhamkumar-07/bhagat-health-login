export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}
const e = escapeHtml;
const isImage = (value) => /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(value ?? "");

export function renderField(field, values, scope = "") {
  const { name, label, type, options, required, min, max, step, pattern, placeholder } = field;
  const value = values[name] ?? field.value;
  const attributes = [
    required ? "required" : "",
    ...Object.entries({ min, max, step, pattern, placeholder }).filter(([, input]) => input !== undefined)
      .map(([key, input]) => `${key}="${e(input)}"`),
  ].join(" ");
  const id = "field-" + scope + name;
  const input = (kind) => `<input id="${id}" name="${name}" type="${kind}" value="${e(value)}" ${attributes}>`;
  const choice = (type, option, display, checked) =>
    `<label><input type="${type}" name="${name}" value="${e(option)}" ${checked ? "checked" : ""}>${e(display)}</label>`;
  const group = (content, extra = "") =>
    `<fieldset class="field choices ${extra}"><legend>${e(label)}</legend><div>${content}</div></fieldset>`;
  const wrap = (content, extra = "") => `<div class="field ${extra}"><label for="${id}">${e(label)}</label>${content}</div>`;

  if (type === "radio") return group(options.map((option) => choice("radio", option, option, option === value)).join(""));
  if (type === "doctors") return group(options.length
    ? `<label class="select-all"><input type="checkbox" data-select-all="${name}">Select all doctors</label>${options.map((row) => choice("checkbox", row.id, row.name, value.includes(row.id))).join("")}`
    : '<p class="field-hint">Add a doctor to the Staff directory first.</p>', "wide doctor-select");
  if (type === "checkbox") return `<div class="field choices wide"><div>${choice("checkbox", "yes", label, value)}</div></div>`;
  if (type === "textarea") return wrap(`<textarea id="${id}" name="${name}" rows="3" maxlength="1500" ${attributes}>${e(value)}</textarea>`);
  if (type === "select") return wrap(`<select id="${id}" name="${name}" ${attributes}><option value="">Select ${e(label.toLowerCase())}</option>
    ${options.map((option) => {
      const [key, text] = Array.isArray(option) ? option : [option, option];
      return `<option value="${e(key)}" ${key === value ? "selected" : ""}>${e(text)}</option>`;
    }).join("")}</select>`);
  if (type === "suggest") return wrap(`<input id="${id}" name="${name}" list="${id}-list" value="${e(value)}" maxlength="150" ${attributes}>
    <datalist id="${id}-list">${options.map((option) => `<option value="${e(option)}"></option>`).join("")}</datalist>`);
  if (type === "range") return wrap(`<div class="slider">${input("range")}<output for="${id}">${e(value)} px</output></div>`);
  if (type === "slots") return wrap(`<div class="slots">${[5, 10, 15, 20, 30, 60].map((slot) =>
    `<button type="button" class="secondary" aria-pressed="${Number(value) === slot}" data-slot="${slot}">${slot}</button>`).join("")}${input("number")}</div>`);
  if (type === "image") return wrap(`<div class="upload">
    <input id="${id}" type="file" data-upload="${name}" accept="image/png,image/jpeg,image/webp">
    <div data-image-state="${name}">${isImage(value) ? `<img src="${e(value)}" alt="Current upload">` : 'PNG, JPEG or WebP · up to 500 KB'}</div>
    <button class="secondary" type="button" data-remove="${name}" ${isImage(value) ? "" : "hidden"}>Remove image</button>
    <p class="field-hint upload-error" role="status"></p></div>`);
  return wrap(input(type));
}

export function fieldValues(form, fields, values) {
  const data = new FormData(form);
  return Object.fromEntries(fields.map(({ name, type }) => {
    if (type === "doctors") return [name, data.getAll(name)];
    if (type === "checkbox") return [name, data.has(name)];
    if (type === "image") return [name, values[name] ?? ""];
    const value = String(data.get(name) ?? "").trim();
    return [name, ["number", "range", "slots"].includes(type) && value ? Number(value) : value];
  }));
}

export function bindFields(form, fields, values) {
  for (const field of fields) {
    const { name, type } = field;
    if (type === "range") {
      const slider = form.elements.namedItem(name);
      slider.addEventListener("input", () => { slider.nextElementSibling.value = slider.value + " px"; });
    }
    if (type === "slots") {
      const number = form.elements.namedItem(name);
      const controls = [...form.querySelectorAll("[data-slot]")];
      const update = () => controls.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.slot === number.value)));
      number.addEventListener("input", update);
      controls.forEach((button) => button.onclick = () => {
        number.value = button.dataset.slot;
        number.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    if (type === "doctors") {
      const all = form.querySelector("[data-select-all]");
      if (!all) continue;
      const checks = [...form.querySelectorAll(`input[name="${name}"]`)];
      const update = () => {
        const count = checks.filter((check) => check.checked).length;
        all.checked = count === checks.length;
        all.indeterminate = count > 0 && count < checks.length;
      };
      all.onchange = () => { checks.forEach((check) => { check.checked = all.checked; }); update(); };
      checks.forEach((check) => check.onchange = update);
      update();
    }
    if (type !== "image") continue;
    const upload = form.querySelector(`[data-upload="${name}"]`);
    const display = form.querySelector(`[data-image-state="${name}"]`);
    const remove = form.querySelector(`[data-remove="${name}"]`);
    const error = upload.parentElement.querySelector(".upload-error");
    let revision = 0;
    const apply = (value) => {
      values[name] = value;
      display.innerHTML = value ? `<img src="${e(value)}" alt="Current upload">` : "PNG, JPEG or WebP · up to 500 KB";
      remove.hidden = !value;
      form.dispatchEvent(new Event("input", { bubbles: true }));
    };
    upload.onchange = async () => {
      const request = ++revision;
      const file = upload.files[0];
      error.textContent = "";
      if (!file) return;
      if (file.size > 500_000 || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
        error.textContent = "Choose a PNG, JPEG or WebP file under 500 KB.";
        upload.value = "";
        return;
      }
      try {
        const image = await createImageBitmap(file);
        image.close();
        const reader = new FileReader();
        const value = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        if (revision === request) apply(value);
      } catch {
        if (revision === request) error.textContent = "This image could not be opened.";
      }
    };
    remove.onclick = () => { revision++; upload.value = ""; error.textContent = ""; apply(""); };
  }
}

const samples = {
  discharge: ["IPD discharge sheet", ["Date admitted", "Date discharged"], ["Sample date", "Sample date"],
    ["Summary", "Details"], [["Reason for admission", "Example text"], ["Discharge plan", "Example text"]]],
  lab: ["Lab report", ["Collected", "Reported"], ["Sample date", "Sample date"],
    ["Test parameter", "Result", "Reference interval"], [["Sample test A", "6.0", "4–10"], ["Sample test B", "12", "8–21"]]],
  bill: ["Clinic bill", ["Bill number", "Bill status"], ["BH-001", "Unpaid"],
    ["Service", "Price", "Net price"], [["Consultation", "₹500", "₹500"], ["Eye test", "₹200", "₹200"]]],
  pharmacy: ["Pharmacy bill", ["Order number", "Bill status"], ["001", "Unpaid"],
    ["Item", "Batch", "Expiry", "Price", "Qty", "Discount", "Amount"],
    [["Sample item", "A101", "12/28", "₹60", "2", "₹0", "₹120"], ["Sample item", "B104", "06/28", "₹80", "1", "₹0", "₹80"]]],
};

function printDocument(kind, values, clinic, pdf) {
  const [title, labels, info, columns, rows] = samples[kind];
  const headerHeight = pdf ? values.pdfHeaderHeight ?? values.headerHeight : values.headerHeight;
  const footerHeight = pdf ? values.pdfFooterHeight ?? values.footerHeight : values.footerHeight;
  const height = (value) => Math.max(0, Math.min(400, Number(value) || 0));
  const headerText = values.headerType === "Text header" ? values.headerText : clinic.name;
  const banner = (image, limit, variant) => `<img class="template-image ${variant}" style="height:${height(limit)}px" src="${e(image)}" alt="Clinic ${variant}">`;
  const hasTextHeader = values.headerType === "Text header";
  const header = !hasTextHeader && isImage(values.header) ? (height(headerHeight) ? banner(values.header, headerHeight, "header") : "") :
    kind === "lab" && !hasTextHeader ? "" : `<div class="paper-brand" style="min-height:${hasTextHeader ? height(headerHeight) : 0}px"><img src="/assets/bhagat-health-logo.webp" alt=""><div><strong>${e(headerText || "Bhagat Health")}</strong><span>${e(clinic.address)}</span></div></div>`;
  const footer = values.footerType === "Text footer" && values.footerText
    ? `<div class="text-footer" style="min-height:${height(footerHeight)}px">${e(values.footerText)}</div>`
    : isImage(values.footer) && height(footerHeight) ? banner(values.footer, footerHeight, "footer") : "";
  const number = kind === "pharmacy" ? e(values.prefix) + info[0] : info[0];
  const metadata = [["Patient name", "Sample patient"], ["Patient ID", "BH-0001"], [labels[0], number], [labels[1], info[1]]];
  if (values.referrer === "Yes") metadata.push(["Referred by", "Sample referring doctor"]);
  const bill = kind === "bill" || kind === "pharmacy";
  const total = kind === "bill" ? 700 : 200;
  const gst = values.gst === "Yes" ? total * 0.05 : 0;
  const totals = [[bill ? "Subtotal" : "", total]];
  if (values.gst === "Yes") totals.push(...(values.splitGst === "Yes" ? [["Sample CGST", gst / 2], ["Sample SGST", gst / 2]] : [["Sample GST", gst]]));
  totals.push(["Total payable", total + gst]);
  return `<article class="paper ${pdf ? "pdf-paper" : ""}" style="--paper-font:${height(values.font) || 12}px">
    ${header}<h3>${title}</h3><p class="preview-note">Sample document</p>
    <dl class="document-meta">${metadata.map(([label, value]) => `<div><dt>${label}</dt><dd>${label === labels[0] ? value : e(value)}</dd></div>`).join("")}</dl>
    <table class="sample-table"><thead><tr>${columns.map((column) => `<th scope="col">${column}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((cell, index) => `<td>${cell}${values.doctor === "Yes" && index === 0 ? " · Sample doctor" : ""}</td>`).join("")}</tr>`).join("")}</tbody></table>
    ${bill ? `<dl class="totals">${totals.map(([label, value]) => `<div><dt>${label}</dt><dd>₹${value.toFixed(2)}</dd></div>`).join("")}</dl>` : ""}
    ${values.signature === "Yes" ? `<p class="signature">${e(values.signatureText || "Authorised signature")}</p>` : ""}
    ${footer}</article>`;
}

export function previewPanel(panel, form, fields, values, kind, clinic) {
  panel.innerHTML = `<div class="preview-tools"><div><button class="preview-tab" type="button" data-view="print" aria-pressed="true">Print preview</button>
    <button class="preview-tab" type="button" data-view="pdf" aria-pressed="false">PDF preview</button></div>
    <button type="button" class="secondary print-button">Print</button></div><div class="preview-sheet"></div>`;
  const modes = [...panel.querySelectorAll("[data-view]")];
  const printButton = panel.querySelector(".print-button");
  let pdf = false;
  const sheet = panel.querySelector(".preview-sheet");
  const draw = () => { sheet.innerHTML = printDocument(kind, fieldValues(form, fields, values), clinic, pdf); };
  modes.forEach((button) => button.onclick = () => {
    pdf = button.dataset.view === "pdf";
    modes.forEach((mode) => mode.setAttribute("aria-pressed", String(mode === button)));
    printButton.textContent = pdf ? "Print or save PDF" : "Print";
    draw();
  });
  form.addEventListener("input", draw);
  printButton.onclick = async () => {
    if (document.querySelector("#print-sheet")) return;
    const printable = sheet.firstElementChild.cloneNode(true);
    printable.id = "print-sheet";
    document.body.append(printable);
    await Promise.all([...printable.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
    try { window.print(); } finally { printable.remove(); }
  };
  draw();
}
