// Mock Supabase Management API (api.supabase.com) for the "Connect (easiest)" demo.
// Run: node scripts/mock-management.mjs   (listens on 127.0.0.1:54322)
// Tokens: anything except "bad-token" works; "bad-token" demos the 401 path.
import http from "node:http";

const PROJECTS = [
  { ref: "demoleaky", name: "Demo Shop (leaky)", region: "West US (North California)", status: "ACTIVE_HEALTHY" },
  { ref: "demosecure", name: "Demo Bank (secure)", region: "Southeast Asia (Singapore)", status: "ACTIVE_HEALTHY" },
];

const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  const send = (code, body) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const auth = req.headers.authorization ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token || token === "bad-token") {
    return send(401, { message: "Invalid API key" });
  }

  if (url === "/v1/projects") return send(200, PROJECTS);

  const m = url.match(/^\/v1\/projects\/([^/]+)\/api-keys$/);
  if (m) {
    const ref = decodeURIComponent(m[1]);
    if (!PROJECTS.some((p) => p.ref === ref)) return send(404, { message: "Project not found" });
    return send(200, [
      { id: "anon-key", name: "anon", api_key: "eyJhbGciOi-demo-anon-key" },
      { id: "service-key", name: "service_role", api_key: "eyJhbGciOi-demo-secret-DO-NOT-USE" },
    ]);
  }

  send(404, { message: "not found" });
});

server.listen(54322, "127.0.0.1", () => console.log("Mock Management API listening on 127.0.0.1:54322"));
