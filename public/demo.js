import { clinicDateTime, nextVisitActions, worklistSummary } from "./visits.js";
import { defaults, importedServiceOwners } from "./schema.js";
import { createClinicalDemo } from "./clinical-demo.js";

export function createDemoRequest(state = {}, reviewer = "Demo reviewer") {
  const sections = new Map(state.sections);
  const history = state.history ?? [];
  const { date } = clinicDateTime();
  const visits = state.visits ?? [
    ["Sample visit A", "09:00", "Booked", "", "", ""],
    ["Sample visit B", "09:30", "Arrived", "", "", ""],
    ["Sample visit C", "10:00", "In consultation", "Processing", "Requested", "Requested"],
    ["Sample visit D", "10:30", "Reviewed", "Completed", "Admitted", "Preparing"],
    ["Sample visit E", "11:00", "Reviewed", "", "Discharged", "Completed"],
  ].map(([label, time, visit, lab, ipd, pharmacy], index) => ({
    id: "DEMO-V" + (101 + index), label, date, time, service: "BH-S103", doctor: "catalogue-niraj",
    source: "appointment", visit, lab, ipd, pharmacy,
  }));
  const patients = state.patients ?? [
    { id: "DEMO-1001", name: "Sample patient A", pair: 1, mergedInto: "" },
    { id: "DEMO-1002", name: "Sample patient A (duplicate)", pair: 1, mergedInto: "" },
    { id: "DEMO-1003", name: "Sample patient B", pair: 2, mergedInto: "" },
    { id: "DEMO-1004", name: "Sample patient B (duplicate)", pair: 2, mergedInto: "" },
  ];
  const clinical = createClinicalDemo(visits, state.clinical);

  function demoRequest(path, method, data) {
    if (path.startsWith("/api/clinical/")) return clinical(path, method, data);
    const url = new URL(path, "https://demo.invalid");
    if (url.pathname === "/api/visits" && method === "GET") {
      const selected = url.searchParams.get("date");
      return { ...clinicDateTime(), visits: structuredClone(selected ? visits.filter((row) => row.date === selected) : visits) };
    }
    if (path === "/api/visits" && method === "POST") {
      const existing = visits.find((row) => row.id === data.id);
      if (existing) return { visit: structuredClone(existing) };
      const walkIn = data.source === "walk-in";
      const slot = walkIn ? clinicDateTime() : { date: data.date, time: data.time };
      const visit = { ...data, ...slot, visit: walkIn ? "Arrived" : "Booked", lab: "", ipd: "", pharmacy: "" };
      visits.push(visit);
      return { visit: structuredClone(visit) };
    }
    if (path === "/api/visits/lookups" && method === "GET") {
      const staff = sections.get("staff")?.value ?? defaults.staff;
      const services = sections.get("appointments")?.value ?? defaults.appointments;
      return { services: structuredClone(services), doctors: structuredClone([...importedServiceOwners, ...staff.filter(({ role }) => role === "Doctor")]) };
    }
    if (path === "/api/visits/summary" && method === "GET") return { summary: worklistSummary(visits) };
    if (path.startsWith("/api/visits/") && method === "PATCH") {
      const visit = visits.find((row) => row.id === decodeURIComponent(path.slice("/api/visits/".length)));
      if (!visit || !nextVisitActions("admin", visit).some(([field, status]) => field === data.field && status === data.status)) {
        throw new Error("That visit has changed. Refresh the queue and try again.");
      }
      visit[data.field] = data.status;
      return { visit: structuredClone(visit) };
    }
    const section = path.match(/^\/api\/sections\/([a-z-]+)$/)?.[1];
    if (section) {
      const saved = sections.get(section) ?? { value: null, revision: 0 };
      if (method === "GET") return structuredClone(saved);
      if (method === "PUT") {
        if (data.revision !== saved.revision) throw new Error("This demo section changed. Reopen it to see the latest values.");
        const revision = saved.revision + 1;
        sections.set(section, { value: structuredClone(data.value), revision });
        return { revision };
      }
    }

    if (path === "/api/patient-merges" && method === "GET") {
      return {
        patients: patients.map(({ id, name, mergedInto }) => ({ id, name, mergedInto })),
        history: structuredClone(history),
      };
    }
    if (path === "/api/patient-merges" && method === "POST") {
      const from = patients.find((patient) => patient.id === data.from);
      const to = patients.find((patient) => patient.id === data.to);
      if (!from || !to || from === to || from.mergedInto || to.mergedInto) {
        throw new Error("Choose two different active sample patient IDs.");
      }
      if (from.pair !== to.pair) throw new Error("These records belong to different sample patients.");
      const merged = { fromId: from.id, fromName: from.name, toId: to.id, toName: to.name,
        staff: reviewer, time: new Date().toISOString() };
      from.mergedInto = to.id;
      history.unshift(merged);
      return { merged: structuredClone(merged) };
    }

    throw new Error("This action requires a clinic account.");
  }

  demoRequest.snapshot = () => structuredClone({ sections: Array.from(sections), history, visits, patients,
    clinical: clinical.snapshot() });
  return demoRequest;
}
