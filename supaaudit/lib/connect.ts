/* eslint-disable @typescript-eslint/no-explicit-any */
// Supabase Management API client ("easy connect").
// Access tokens are used in-memory per request and never stored or logged.
//
// Demo/test hooks (used only by scripts/mock-management.mjs):
//   SUPABASE_API_BASE       override https://api.supabase.com
//   SUPABASE_URL_OVERRIDE   template like http://127.0.0.1:54321/{ref}

const API_BASE = process.env.SUPABASE_API_BASE ?? "https://api.supabase.com";

export interface ManagedProject {
  ref: string;
  name: string;
  region?: string;
  status?: string;
}

export function projectUrlFor(ref: string): string {
  const tpl = process.env.SUPABASE_URL_OVERRIDE;
  return tpl
    ? tpl.replace("{ref}", encodeURIComponent(ref))
    : `https://${ref}.supabase.co`;
}

async function mgmtGet(token: string, path: string): Promise<{ status: number; json: any }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}`, apikey: token },
      cache: "no-store",
      signal: ctrl.signal,
    });
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json };
  } finally {
    clearTimeout(t);
  }
}

export async function listProjects(token: string): Promise<ManagedProject[]> {
  const r = await mgmtGet(token, "/v1/projects");
  if (r.status === 401) {
    throw new Error(
      "Supabase rejected that access token (401). Check you copied the full token (it starts with sbp_)."
    );
  }
  if (r.status !== 200 || !Array.isArray(r.json)) {
    throw new Error("Could not list projects from the Supabase API. Try again in a moment.");
  }
  return r.json.map((p: any) => ({
    ref: String(p.ref ?? ""),
    name: String(p.name ?? p.ref ?? "unnamed"),
    region: p.region ? String(p.region) : undefined,
    status: p.status ? String(p.status) : undefined,
  }));
}

/** Resolve the public anon/publishable key of a project. Never returns the service_role/secret key. */
export async function getAnonKey(token: string, ref: string): Promise<string> {
  const r = await mgmtGet(token, `/v1/projects/${encodeURIComponent(ref)}/api-keys`);
  if (r.status === 401) {
    throw new Error("Supabase rejected that access token (401). Check the token and try again.");
  }
  if (r.status !== 200 || !Array.isArray(r.json)) {
    throw new Error("Could not read this project's API keys from the Supabase API.");
  }
  const keys = r.json as Array<{ name?: string; api_key?: string }>;
  const usable = keys.filter((k) => k.api_key);
  const pick =
    usable.find((k) => (k.name ?? "").toLowerCase() === "anon") ??
    usable.find((k) => (k.api_key ?? "").startsWith("sb_publishable_")) ??
    usable.find(
      (k) =>
        (k.name ?? "").toLowerCase() !== "service_role" &&
        !(k.name ?? "").toLowerCase().includes("secret") &&
        !(k.api_key ?? "").startsWith("sb_secret_")
    );
  if (!pick?.api_key) {
    throw new Error(
      "Could not resolve the public anon key for this project via the API. Use the manual Quick scan with the project URL + anon key instead."
    );
  }
  return pick.api_key;
}
