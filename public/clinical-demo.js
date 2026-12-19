import { clinicDateTime } from "./visits.js";

export function createClinicalDemo(visits, state = {}) {
  const records = new Map(state.records);
  const milestones = new Map(state.milestones);
  const connections = { scans: true, rxNotice: false, labNotice: false, maskedCall: false };
  const drugs = state.drugs ?? [
    { id: "example-1", generic: "Carboxymethylcellulose sodium", brand: "Example brand A", strength: "", form: "Eye drops" },
    { id: "example-2", generic: "Sodium chloride", brand: "Example brand B", strength: "", form: "Solution" },
  ];
  function request(path, method, data) {
    if (path === "/api/clinical/settings") {
      if (method === "PUT") milestones.set(data.milestone, structuredClone(data));
      return { connections, milestones: Array.from(milestones.values(), (value) => structuredClone(value)) };
    }
    if (path === "/api/clinical/drugs") {
      if (method === "POST") {
        const drug = { ...data, id: crypto.randomUUID() };
        drugs.push(drug);
        return { drug };
      }
      return { drugs: structuredClone(drugs) };
    }
    const [, , , , id, action] = path.split("/");
    const visit = visits.find((row) => row.id === id);
    if (!visit) throw new Error("Visit not found.");
    if (!records.has(id)) records.set(id, { rx: null, scans: [], connections, prescriber: "Demo doctor", canEditRx: true,
      engagement: { phone: "", whatsapp: false, notices: [] } });
    const detail = records.get(id);
    if (!action && method === "GET") return structuredClone(detail);
    if (action === "rx" && method === "PUT") {
      if (detail.rx?.issued_at || (detail.rx?.revision ?? 0) !== data.revision) throw new Error("Reopen the latest prescription.");
      if (data.issue && !["In consultation", "Reviewed"].includes(visit.visit)) throw new Error("Start the consultation before issuing a prescription.");
      detail.rx = { body: { ...data.body, prescriber: detail.prescriber, patient: visit.label, visitDate: visit.date },
        revision: data.revision + 1, issued_at: data.issue ? clinicDateTime().date : null };
      detail.canEditRx = !data.issue;
      if (data.issue && data.notify && detail.engagement.whatsapp) {
        detail.engagement.notices.push({ id: "demo-rx", event: "rx_ready", state: "pending" });
      }
      return structuredClone({ rx: detail.rx, engagement: detail.engagement });
    }
    if (action === "scan" && method === "POST") {
      const file = data.get("scan");
      if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024 ||
          !["application/pdf", "image/jpeg", "image/png"].includes(file.type)) throw new Error("Choose a PDF, JPEG or PNG scan up to 5 MB.");
      const scan = { id: crypto.randomUUID(), kind: data.get("kind"), size: file.size, name: file.name, url: URL.createObjectURL(file) };
      detail.scans.unshift(scan);
      if (scan.kind === "lab" && data.get("notify") === "yes" && detail.engagement.whatsapp) {
        detail.engagement.notices.push({ id: scan.id, event: "lab_scan_ready", state: "pending" });
      }
      return structuredClone({ scan, engagement: detail.engagement });
    }
    if (action === "contact" && method === "PUT") {
      detail.engagement.phone = data.phone ? "•••• " + data.phone.slice(-4) : "";
      detail.engagement.whatsapp = Boolean(data.phone && data.whatsapp);
      return structuredClone(detail.engagement);
    }
    throw new Error("Provider connections are disabled in the sample workspace.");
  }

  request.snapshot = () => ({
    records: Array.from(records, ([id, record]) => [id, { ...record, scans: [] }]),
    milestones: Array.from(milestones), drugs,
  });
  return request;
}
