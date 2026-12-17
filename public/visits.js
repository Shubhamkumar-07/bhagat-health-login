export const stages = {
  visit: ["Booked", "Arrived", "In consultation", "Reviewed"],
  lab: ["Requested", "Processing", "Completed"],
  ipd: ["Requested", "Admitted", "Discharged"],
  pharmacy: ["Requested", "Preparing", "Completed"],
};

const clinicClock = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function clinicDateTime(now = new Date()) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    clinicClock.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
}

export function nextVisitActions(role, row) {
  const actions = [];
  if ((role === "admin" || role === "frontdesk") && row.visit === "Booked") {
    actions.push(["visit", "Arrived", "Mark arrived"]);
  }
  if ((role === "admin" || role === "doctor") && row.visit !== "Booked") {
    const next = stages.visit[stages.visit.indexOf(row.visit) + 1];
    if (next) actions.push(["visit", next, next === "In consultation" ? "Start consultation" : "Mark reviewed"]);
    if (["In consultation", "Reviewed"].includes(row.visit)) {
      for (const [field, label] of [["lab", "Request lab"], ["ipd", "Request admission"], ["pharmacy", "Request pharmacy"]]) {
        if (!row[field]) actions.push([field, "Requested", label]);
      }
    }
  }
  for (const field of ["lab", "ipd", "pharmacy"]) {
    if ((role === "admin" || role === field) && row[field]) {
      const next = stages[field][stages[field].indexOf(row[field]) + 1];
      if (next) actions.push([field, next, `Mark ${next.toLowerCase()}`]);
    }
  }
  return actions;
}

export function worklistSummary(rows) {
  return [["Consultations", "visit"], ["Lab", "lab"], ["IPD", "ipd"], ["Pharmacy", "pharmacy"]].flatMap(([name, field]) =>
    stages[field].map((status) => [name, status, rows.filter((row) => row[field] === status).length]));
}
