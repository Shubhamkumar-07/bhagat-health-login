import { escapeHtml as e } from "./forms.js";
import { downloadCsv } from "./other.js";
import { calculateInsights, groupPeriods, fullRange, genders, ages, repeats, channels, companyNames, months, monthName, percent } from "./robin-data.js";

const count = new Intl.NumberFormat("en-IN");
const number = (value) => count.format(value);
const pct = (value) => value === null ? "—" : value.toFixed(1) + "%";
const total = (values) => values.reduce((sum, value) => sum + value, 0);
const genderColors = ["#d2913a", "#4c9869", "#1f9da2", "#30749d"];
let selectedFilters = { ...fullRange };
let selectedFrequency = "month";
const channelColors = ["#2f7555", "#c69240"];
const details = {
  gender: ["Patient ratio", genders],
  age: ["Age group", ages],
  repeat: ["Repeat visits", repeats],
  appointments: ["Appointments", channels],
  companies: ["Prescription trends by company", companyNames],
};

function selectOptions(items, blank) {
  return `<option value="">${blank}</option>` + items.map((label, i) => `<option value="${i}">${label}</option>`).join("");
}

function chartHeading(title, key) {
  return `<div class="robin-card-heading"><h2>${title}</h2>${key ? `<button class="link-button" type="button" data-trend="${key}">View trends</button>` : ""}</div>`;
}

function donut(title, key, values, labels, colors) {
  const sum = total(values);
  let offset = 0;
  const stops = values.map((value, index) => {
    const start = offset;
    offset += percent(value, sum);
    return `${colors[index]} ${start}% ${offset}%`;
  }).join(", ");
  const chart = sum ? `conic-gradient(${stops})` : "var(--line)";
  return `<section class="panel robin-card">
    ${chartHeading(title, key)}
    <div class="robin-donut" style="--ring:${chart}"><span>${number(sum)}</span></div>
    <ul class="robin-legend robin-donut-legend">${labels.map((label, i) => `<li><i style="--swatch:${colors[i]}" aria-hidden="true"></i>
      <div><strong>${sum ? pct(percent(values[i], sum)) : "—"}</strong><span>${label}</span></div></li>`).join("")}</ul>
  </section>`;
}

function bars(title, key, counts, labels) {
  const sum = total(counts);
  const percentages = counts.map((value) => percent(value, sum));
  const max = Math.max(1, ...percentages);
  return `<section class="panel robin-card">
    ${chartHeading(title, key)}
    <div class="robin-bars" style="--columns:${counts.length}">
      ${labels.map((label, i) => `<div class="robin-bar-col">
        <div class="robin-bar-track"><div class="robin-bar" style="--height:${100 * percentages[i] / max}%"><strong>${sum ? pct(percentages[i]) : "—"}</strong></div></div>
        <span>${label}</span></div>`).join("")}
    </div>
  </section>`;
}

function companyPanel(insights, opened, more, expanded = false) {
  const sum = total(insights.companies);
  const ranked = insights.companies.slice(0, 5).map((value, index) => ({ index, value }))
    .sort((a, b) => b.value - a.value || a.index - b.index);
  const visible = expanded || more ? [...ranked, { index: 5, value: insights.companies[5] }] : ranked;
  return `<section class="panel robin-company">
    ${chartHeading(expanded ? "Prescriptions by company" : "Top companies", "companies")}
    <div class="robin-company-scroll"><table><thead><tr><th scope="col">Company</th><th scope="col">No. of Rx</th><th scope="col">% Rx</th><th scope="col"><span class="visually-hidden">Details</span></th></tr></thead>
      <tbody>${visible.map(({ index, value }) => `<tr><th scope="row">${companyNames[index]}</th>
        <td class="numeric">${number(value)}</td><td class="numeric">${sum ? pct(percent(value, sum)) : "—"}</td>
        <td><button type="button" class="icon-button company-toggle" aria-label="${opened === index ? "Hide" : "Show"} ${companyNames[index]} monthly counts"
          data-company="${index}" aria-expanded="${opened === index}">${opened === index ? "−" : "+"}</button></td></tr>
        ${opened === index ? `<tr><td colspan="4"><div class="company-breakdown">${insights.series.map((row) =>
          `<span>${row.label} <strong>${number(row.companies[index])}</strong></span>`).join("")}</div></td></tr>` : ""}`).join("")}
      </tbody></table></div>
    ${expanded ? "" : `<button type="button" id="company-more" class="link-button">${more ? "Show fewer" : "More companies"}</button>`}
  </section>`;
}

function wireLineChart(container, rows, labels, colors, filename) {
  const canvas = container.querySelector("canvas");
  const select = container.querySelector(".robin-point");
  const detail = container.querySelector(".robin-chart-detail");
  const context = canvas.getContext("2d");
  const max = Math.max(1, ...rows.flatMap((row) => row.values));
  const scale = max <= 4 ? 4 : Math.ceil(max * 1.08 / (max > 180 ? 100 : max > 50 ? 25 : 10)) * (max > 180 ? 100 : max > 50 ? 25 : 10);
  let index = -1;
  let points = [];

  function paint() {
    if (!context) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const width = box.width;
    const height = box.height;
    const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    const bufferWidth = Math.round(width * ratio);
    const bufferHeight = Math.round(height * ratio);
    if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
      canvas.width = bufferWidth;
      canvas.height = bufferHeight;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const left = 38;
    const right = width - 15;
    const top = 12;
    const bottom = height - 28;
    points = rows.map((_, i) => rows.length === 1 ? (left + right) / 2 : left + (right - left) * i / (rows.length - 1));
    const y = (value) => bottom - (bottom - top) * value / scale;

    if (index >= 0) {
      const span = Math.min(25, (right - left) / Math.max(rows.length, 1) / 2);
      context.fillStyle = "#eff6ec";
      context.fillRect(points[index] - span, top, 2 * span, bottom - top);
    }
    context.lineWidth = 1;
    context.font = "11px system-ui, sans-serif";
    context.textBaseline = "middle";
    for (let tick = 0; tick <= 4; tick++) {
      const value = scale * tick / 4;
      context.strokeStyle = "#dce7de";
      context.setLineDash(tick ? [3, 4] : []);
      context.beginPath();
      context.moveTo(left, y(value));
      context.lineTo(right, y(value));
      context.stroke();
      context.fillStyle = "#506459";
      context.textAlign = "right";
      context.fillText(number(value), left - 7, y(value));
    }
    context.setLineDash([]);
    const labelSkip = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((right - left) / 48))));
    rows.forEach((row, i) => {
      if (i % labelSkip !== 0 && i !== rows.length - 1) return;
      context.textAlign = i === 0 ? "left" : i === rows.length - 1 ? "right" : "center";
      context.fillText(row.label, points[i], bottom + 16);
    });
    labels.forEach((_, j) => {
      context.strokeStyle = colors[j];
      context.fillStyle = colors[j];
      context.lineWidth = 2.2;
      context.beginPath();
      rows.forEach((row, i) => {
        if (i === 0) context.moveTo(points[i], y(row.values[j]));
        else context.lineTo(points[i], y(row.values[j]));
      });
      context.stroke();
      rows.forEach((row, i) => {
        context.beginPath();
        context.arc(points[i], y(row.values[j]), i === index ? 4 : 2.5, 0, Math.PI * 2);
        context.fill();
      });
    });
  }

  function choose(selected) {
    if (!rows[selected] || selected === index) return;
    index = selected;
    select.value = String(index);
    const row = rows[index];
    const previous = rows[index - 1];
    const sum = row.values.at(-1);
    const prev = previous?.values.at(-1);
    detail.innerHTML = `<table><caption>${row.label} breakdown</caption><thead><tr><th scope="col">Series</th><th scope="col">Count</th><th scope="col">Share</th><th scope="col">Share change</th></tr></thead>
      <tbody>${labels.map((label, i) => {
        const share = percent(row.values[i], sum);
        const change = prev ? share - percent(previous.values[i], prev) : null;
        const difference = change === null ? "—" : `${change > 0 ? "+" : ""}${change.toFixed(1)} pp`;
        return `<tr><th scope="row">${label}</th><td>${number(row.values[i])}</td><td>${sum ? pct(share) : "—"}</td><td>${difference}</td></tr>`;
      }).join("")}</tbody></table>`;
    paint();
  }

  select.onchange = () => choose(Number(select.value));
  canvas.onpointermove = (event) => {
    if (!points.length) return;
    const x = event.clientX - canvas.getBoundingClientRect().left;
    const closest = points.reduce((best, value, current) => Math.abs(value - x) < Math.abs(points[best] - x) ? current : best, 0);
    choose(closest);
  };
  container.querySelector(".robin-export").onclick = () => downloadCsv(filename, [
    ["Period", ...labels], ...rows.map((row) => [row.label, ...row.values]),
  ]);
  const observer = new ResizeObserver(() => { if (canvas.isConnected) paint(); else observer.disconnect(); });
  observer.observe(canvas);
  choose(Math.max(0, rows.findIndex(({ label }) => label === monthName("2026-04"))));
  return () => observer.disconnect();
}

function linePanel(title, rows, labels, colors, frequency) {
  return `<section class="panel robin-line">
    ${chartHeading(title)}
    <ul class="robin-legend">${labels.map((label, i) => `<li><i aria-hidden="true" style="--swatch:${colors[i]}"></i>${label}</li>`).join("")}</ul>
    <canvas role="img" aria-label="${title} line chart. Use the period selector below to inspect its data."></canvas>
    <div class="robin-chart-controls"><label>Group by <select id="robin-frequency" class="workspace-select">
      <option value="month" ${frequency === "month" ? "selected" : ""}>Month</option><option value="quarter" ${frequency === "quarter" ? "selected" : ""}>Quarter</option></select></label>
      <label>Period <select class="robin-point workspace-select">${rows.map((row, i) => `<option value="${i}">${row.label}</option>`).join("")}</select></label>
      <button class="secondary robin-export" type="button">Download CSV</button></div>
    <div class="robin-chart-detail"></div>
  </section>`;
}

function metricStrip(data, icon) {
  const entries = [
    ["Patient footfall", pct(data.footfall), data.footfallPeriod, "chart"],
    ["Return after 60 days", pct(data.returned), "", "calendar"],
    ["Chronic patients", data.chronic === null ? "—" : Math.round(data.chronic) + "%", "", "people"],
    ["Actual vs expected follow-up", pct(data.followUp), "", "eye"],
    ["Referred patients", data.referred === null ? "—" : number(data.referred), data.referredPeriod, "merge"],
  ];
  return `<div class="robin-metrics">${entries.map(([label, value, period, glyph]) => `<article class="panel robin-metric">
    <div aria-hidden="true">${icon(glyph)}</div><strong>${value}</strong><span>${label}</span>${period ? `<small>${period}</small>` : ""}</article>`).join("")}</div>`;
}

export async function loadRobin(ctx, isCurrent, tab = "insights") {
  const { main, modal, heading, icon, makeTable } = ctx;
  if (!isCurrent()) return;
  const prescription = tab === "prescriptions";
  main.innerHTML = `<div class="robin">
    ${heading("Robin Insights", "Clinic activity and prescribing trends.", '<div class="result-actions"><button class="secondary" id="robin-tutorial" type="button">Tutorial</button><a class="secondary robin-back" href="#reports">← Reports</a></div>')}
    <nav class="tabs robin-tabs" aria-label="Robin reports"><a href="#robin" ${prescription ? "" : 'aria-current="page"'}>Doctor Insights</a>
      <a href="#robin-prescriptions" ${prescription ? 'aria-current="page"' : ""}>Prescription Summary</a></nav>
    <form class="panel robin-filters" id="robin-filters">
      <div class="robin-filter-header"><div><h2>Report filters</h2><p class="total">Reference dataset · Dec 2025 to Nov 2026</p></div>
      <div class="form-actions"><span class="tag" id="robin-filter-count">0 filters</span><button class="secondary" type="reset">Reset</button><button class="primary" type="submit">Apply filters</button></div></div>
      <div class="robin-filter-fields">
        <fieldset><legend>Date range</legend><div class="robin-filter-options">
          <label>From<select class="workspace-select" name="start">${months.map((month) => `<option value="${month}">${monthName(month)}</option>`).join("")}</select></label>
          <label>To<select class="workspace-select" name="end">${months.map((month) => `<option value="${month}" ${month === fullRange.end ? "selected" : ""}>${monthName(month)}</option>`).join("")}</select></label>
        </div></fieldset>
        <fieldset><legend>Patient persona</legend><div class="robin-filter-options">
          <label>Gender<select class="workspace-select" name="gender">${selectOptions(genders, "All genders")}</select></label>
          <label>Age group<select class="workspace-select" name="age">${selectOptions(ages, "All ages")}</select></label>
        </div></fieldset>
        <fieldset><legend>Appointment</legend><div class="robin-filter-options">
          <label>Repeat visits<select class="workspace-select" name="repeat">${selectOptions(repeats, "All visits")}</select></label>
          <label>Visit type<select class="workspace-select" name="channel">${selectOptions(channels, "All visit types")}</select></label>
        </div></fieldset>
      </div>
      <p class="field-hint" id="robin-filter-note" role="status"></p>
    </form>
    <div id="robin-output"></div></div>`;

  const form = main.querySelector("#robin-filters");
  const result = main.querySelector("#robin-output");
  const note = main.querySelector("#robin-filter-note");
  const start = form.elements.namedItem("start");
  const end = form.elements.namedItem("end");
  let filters = { ...selectedFilters };
  let frequency = selectedFrequency;
  for (const [key, value] of Object.entries(filters)) form.elements.namedItem(key).value = value;
  let openedCompany = -1;
  let more = false;
  let stopChart;
  let data;
  let showFocus;

  function draw() {
    stopChart?.();
    data = calculateInsights(filters);
    const labels = prescription ? ["Prescriptions"] : [...genders, "Total"];
    const colors = prescription ? ["#2f7555"] : genderColors;
    const series = groupPeriods(data.series, prescription ? "companies" : "gender", frequency).map((row) => ({
      ...row, values: prescription ? [total(row.values)] : [...row.values, total(row.values)],
    }));
    const totalRx = total(data.companies);
    const top = Math.max(...data.companies.slice(0, 5));
    result.innerHTML = (prescription
      ? `<div class="robin-prescription-metrics">${[["Total prescriptions", number(totalRx)], ["Top company", top ? companyNames[data.companies.indexOf(top)] : totalRx ? companyNames[5] : "—"], ["Months in range", data.series.length]]
          .map(([label, value]) => `<div class="panel module-metric"><span>${label}</span><strong>${value}</strong></div>`).join("")}</div>`
      : `<div class="robin-overview">
        ${donut("Patient ratio", "gender", data.patientRatio, genders, genderColors)}
        ${bars("Age group", "age", data.ageGroup, ages)}
        ${bars("Repeat visits", "repeat", data.repeatVisit, repeats)}
        ${donut("Appointments", "appointments", data.appointments, channels, channelColors)}
      </div>`) + `<div class="robin-analysis">
        ${linePanel(prescription ? "Prescription volume" : "Patients · gender split", series, labels, colors, frequency)}
        ${companyPanel(data, openedCompany, more, prescription)}
      </div>` + (prescription ? "" : metricStrip(data, icon));
    stopChart = wireLineChart(result.querySelector(".robin-line"), series, labels, colors,
      prescription ? "robin-reference-prescription-trend.csv" : "robin-reference-gender-trend.csv");
    result.querySelector("#robin-frequency").onchange = (event) => {
      selectedFrequency = frequency = event.target.value;
      draw();
      result.querySelector("#robin-frequency").focus();
    };
    if (showFocus) {
      result.querySelector(showFocus)?.focus({ preventScroll: true });
      showFocus = undefined;
    }
  }

  function apply() {
    if (end.value < start.value) {
      note.textContent = "Choose an end month on or after the start month.";
      return;
    }
    selectedFilters = filters = Object.fromEntries(new FormData(form));
    const chosen = ["gender", "age", "repeat", "channel"].filter((key) => filters[key]).length;
    document.querySelector("#robin-filter-count").textContent = chosen + (chosen === 1 ? " filter" : " filters");
    note.textContent = `${monthName(filters.start)} to ${monthName(filters.end)}`;
    openedCompany = -1;
    draw();
  }

  form.onsubmit = (event) => { event.preventDefault(); apply(); };
  form.onreset = () => queueMicrotask(() => { if (isCurrent()) apply(); });
  function openDialog(markup) {
    modal.classList.add("robin-modal");
    modal.addEventListener("close", () => modal.classList.remove("robin-modal"), { once: true });
    modal.innerHTML = markup;
    modal.querySelector(".dialog-close").onclick = () => modal.close();
    modal.showModal();
  }

  main.querySelector("#robin-tutorial").onclick = () => openDialog(`<div class="dialog-heading"><h2 id="editor-title">Using Robin</h2>
    <button class="icon-button dialog-close" type="button" aria-label="Close tutorial">×</button></div>
    <ol class="robin-tutorial"><li>Choose the reporting months and optional patient or visit filters, then select Apply filters.</li>
      <li>Open View trends for the monthly table, or choose a period on the line chart to see the counts and shares.</li>
      <li>Open Prescription Summary to review prescription volume and the company breakdown.</li>
      <li>Use Download CSV to keep a copy of the filtered reference results.</li></ol>
    <p class="field-hint">Robin uses reference figures and sample monthly detail. The patient ratio counts unique sample profiles across the selected months. The line chart counts profiles separately in each period.</p>`);
  function showTrend(key) {
    const [title, labels] = details[key];
    const headings = ["Period", ...labels, "Total"];
    const contents = data.series.map((row) => [row.label, ...row[key], total(row[key])]);
    openDialog(`<div class="dialog-heading"><h2 id="editor-title">${title}</h2>
      <button class="icon-button dialog-close" type="button" aria-label="Close trends">×</button></div>
      ${makeTable(headings, contents.map((row) => `<tr><th scope="row">${row[0]}</th>${row.slice(1).map((value) => `<td>${number(value)}</td>`).join("")}</tr>`).join(""))}
      <div class="form-actions"><button type="button" class="secondary" id="export-robin-trend">Download CSV</button></div>`);
    modal.querySelector("#export-robin-trend").onclick = () => downloadCsv("robin-reference-" + key + ".csv", [headings, ...contents]);
  }
  result.onclick = (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.trend) return showTrend(button.dataset.trend);
    if (button.dataset.company !== undefined) {
      const index = Number(button.dataset.company);
      openedCompany = index === openedCompany ? -1 : index;
      showFocus = `[data-company="${index}"]`;
      draw();
    } else if (button.id === "company-more") {
      more = !more;
      showFocus = "#company-more";
      draw();
    }
  };
  apply();
}
