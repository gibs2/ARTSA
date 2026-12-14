// Demo Supabase API — simulates badly-secured AND well-secured projects for trying SupaAudit.
// Run: node scripts/mock-supabase.mjs   (listens on 127.0.0.1:54321)
//
// Routes:
//   /*                    → the leaky demo project (for manual Quick-scan mode)
//   /demoleaky/*          → same leaky project   (for Connect mode, ref "demoleaky")
//   /demosecure/*         → a locked-down project (for Connect mode, ref "demosecure")
import http from "node:http";

const LEAKY_PATHS = {
  "/rest/v1/": {
    body: {
      paths: { "/users": {}, "/orders": {}, "/profiles": {}, "/settings": {}, "/rpc/hello": {} },
    },
  },
  "/rest/v1/users": { body: [{ id: 1, email: "demo@example.com" }], range: "0-0/12840" },
  "/rest/v1/orders": { body: [{ id: 1, total: 42 }], range: "0-0/4812" },
  "/rest/v1/profiles": { body: [], range: "0--1/0" },
  "/rest/v1/settings": { body: [], range: "0--1/0" },
  "/auth/v1/settings": { body: { disable_signup: false } },
};

const SECURE_PATHS = {
  "/rest/v1/": {
    body: {
      paths: { "/users": {}, "/orders": {}, "/profiles": {}, "/settings": {} },
    },
  },
  "/rest/v1/users": { body: [], range: "0--1/0" },
  "/rest/v1/orders": { body: [], range: "0--1/0" },
  "/rest/v1/profiles": { body: [], range: "0--1/0" },
  "/rest/v1/settings": { body: [], range: "0--1/0" },
  "/auth/v1/settings": { body: { disable_signup: true } },
};

function handle(res, mode, path, method) {
  const send = (code, body, headers = {}) => {
    res.writeHead(code, { "Content-Type": "application/json", ...headers });
    res.end(JSON.stringify(body));
  };
  const table = mode === "secure" ? SECURE_PATHS : LEAKY_PATHS;

  if (path === "/auth/v1/health") return send(200, { status: "ok" });

  const hit = table[path];
  if (hit) return send(200, hit.body, hit.range ? { "content-range": hit.range } : {});

  if (path === "/storage/v1/bucket") {
    return mode === "secure"
      ? send(200, [])
      : send(200, [
          { id: "avatars", public: true },
          { id: "invoices", public: false },
          { id: "exports", public: false },
        ]);
  }
  if (path.startsWith("/storage/v1/object/list/")) {
    if (mode === "secure") return send(401, { message: "Unauthorized" });
    const bucket = path.split("/").pop();
    if (bucket === "invoices") return send(200, [{ name: "invoice-2026-11.pdf" }]);
    if (bucket === "exports") return send(200, [{ name: "payroll-june.xlsx" }]);
    return send(200, []);
  }

  send(404, { message: "not found" });
}

const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  const m = url.match(/^\/(demoleaky|demosecure)(\/.*)$/);
  if (m) return handle(res, m[1] === "demosecure" ? "secure" : "leaky", m[2], req.method);
  return handle(res, "leaky", url, req.method);
});

server.listen(54321, "127.0.0.1", () => console.log("Demo Supabase listening on 127.0.0.1:54321"));
