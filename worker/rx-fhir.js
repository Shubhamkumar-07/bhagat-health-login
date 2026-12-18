import { medicineDirections, printedMedicineName, rxLabels } from "./rx-language.js";

const recordType = { coding: [{ system: "http://snomed.info/sct", code: "440545006", display: "Prescription record" }] };

async function entryId(origin, key) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${origin}:${key}`));
  const bytes = new Uint8Array(digest, 0, 16);
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

const asEntry = (id, resource) => ({ fullUrl: `urn:uuid:${id}`, resource: { ...resource, id } });
const reference = (id, type) => ({ reference: `urn:uuid:${id}`, type });

export async function prescriptionBundle(origin, visitId, rx) {
  const { body, issued_at: timestamp } = rx;
  const [document, composition, patient, prescriber, encounter, ...medicines] = await Promise.all([
    `rx:${visitId}:${timestamp}`, `composition:${visitId}:${timestamp}`, `patient:${body.patientId}`,
    `practitioner:${rx.author}`, `encounter:${visitId}`,
    ...body.medicines.map((_, i) => `rx:${visitId}:${timestamp}:${i}`),
  ].map((key) => entryId(origin, key)));
  const subject = reference(patient, "Patient");
  const practitioner = reference(prescriber, "Practitioner");
  const visit = reference(encounter, "Encounter");
  const labels = rxLabels(body.language);
  return {
    resourceType: "Bundle", id: document, type: "document", timestamp,
    identifier: { system: `${origin}/identifiers/prescription`, value: document },
    entry: [
      asEntry(composition, { resourceType: "Composition", language: body.language, status: "final", type: recordType, subject,
        encounter: visit, date: timestamp, author: [practitioner], title: labels.title, section: [{ title: labels.title,
          entry: medicines.map((id) => reference(id, "MedicationRequest")) }] }),
      asEntry(patient, { resourceType: "Patient", identifier: [{ system: `${origin}/identifiers/clinic-patient`, value: body.patientId }],
        name: [{ text: body.patient }] }),
      asEntry(prescriber, { resourceType: "Practitioner", identifier: [{ value: body.registration }], name: [{ text: body.prescriber }] }),
      asEntry(encounter, { resourceType: "Encounter", status: body.encounterStatus ?? "unknown", class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
        subject, period: { start: body.visitDate } }),
      ...body.medicines.map((row, i) => asEntry(medicines[i], { resourceType: "MedicationRequest", status: "active", intent: "order",
        medicationCodeableConcept: { text: printedMedicineName(row) }, subject, encounter: visit, requester: practitioner,
        authoredOn: timestamp, dosageInstruction: [{ text: medicineDirections(row, labels).map(([title, value]) => `${title}: ${value}`).join(". ") }],
        ...(body.notes ? { note: [{ text: body.notes }] } : {}) })),
    ],
  };
}
