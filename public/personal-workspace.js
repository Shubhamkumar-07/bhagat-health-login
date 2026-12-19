import { createDemoRequest } from "./demo.js";

const endpoint = "/api/personal-workspace";

export async function openPersonalWorkspace(api) {
  const initial = await api(endpoint);
  let revision = initial.revision;
  let request = createDemoRequest(initial.state, "Personal account");
  let writes = Promise.resolve();

  return async (path, method, data) => {
    if (method === "GET") {
      await writes;
      return request(path, method, data);
    }

    const saved = writes.then(async () => {
      // Scan previews use object URLs that only work in the current page.
      if (method === "POST" && /^\/api\/clinical\/visits\/[^/]+\/scan$/.test(path)) return request(path, method, data);
      const previous = request.snapshot();
      try {
        const result = request(path, method, data);
        ({ revision } = await api(endpoint, "PUT", { revision, state: request.snapshot() }));
        return result;
      } catch (error) {
        request = createDemoRequest(previous, "Personal account");
        throw error;
      }
    });
    writes = saved.catch(() => {});
    return saved;
  };
}
