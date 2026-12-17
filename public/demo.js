export function createDemoRequest() {
  const sections = new Map();
  const history = [];
  const patients = [
    { id: "DEMO-1001", name: "Sample patient A", pair: 1, mergedInto: "" },
    { id: "DEMO-1002", name: "Sample patient A (duplicate)", pair: 1, mergedInto: "" },
    { id: "DEMO-1003", name: "Sample patient B", pair: 2, mergedInto: "" },
    { id: "DEMO-1004", name: "Sample patient B (duplicate)", pair: 2, mergedInto: "" },
  ];

  return function demoRequest(path, method, data) {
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
        staff: "Demo reviewer", time: new Date().toISOString() };
      from.mergedInto = to.id;
      history.unshift(merged);
      return { merged: structuredClone(merged) };
    }

    throw new Error("This action requires an administrator sign-in.");
  };
}
