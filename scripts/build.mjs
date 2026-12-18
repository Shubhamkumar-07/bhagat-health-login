import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { appointmentServices, formerAppointmentServices, importedServiceOwners, staff } from "../public/schema.js";

const types = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8", webp: "image/webp" };
const assets = {};
for (const entry of await readdir("public", { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = `${entry.parentPath}/${entry.name}`;
  const type = types[entry.name.split(".").at(-1)];
  if (!type) throw new Error(`Unsupported asset ${file}`);
  assets[file.slice("public".length)] = { type, base64: (await readFile(file)).toString("base64") };
}

await mkdir("dist/server", { recursive: true });
await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
await Promise.all([
  copyFile("public/access.js", "dist/server/access.js"),
  copyFile("public/visits.js", "dist/server/visits.js"),
  copyFile("worker/frontdesk.js", "dist/server/frontdesk.js"),
  copyFile("public/rx-language.js", "dist/server/rx-language.js"),
  copyFile("worker/clinical.js", "dist/server/clinical.js"),
  copyFile("worker/engagement.js", "dist/server/engagement.js"),
  copyFile("worker/rx-fhir.js", "dist/server/rx-fhir.js"),
  copyFile("worker/google-auth.js", "dist/server/google-auth.js"),
]);
const worker = await readFile("worker/index.js", "utf8");
await writeFile("dist/server/index.js", `const assets = ${JSON.stringify(assets)};\nconst appointmentCatalog = ${JSON.stringify(appointmentServices)};\nconst formerAppointmentCatalog = ${JSON.stringify(formerAppointmentServices)};\nconst defaultDoctors = ${JSON.stringify({ imported: importedServiceOwners, staff })};\n${worker}`);
