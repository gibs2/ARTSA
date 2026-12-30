/* eslint-disable @typescript-eslint/no-explicit-any */
// Browser-safe scanner core: quickScan runs entirely in the user's browser
// against their own Supabase project. Credentials never leave the page.

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface Finding {
  id: string;
  severity: Severity;
  category: "database" | "api" | "storage" | "auth" | "config";
  title: string;
  detail: string;
  fix?: string;
}

export interface ScanReport {
  project: string;
  mode: "quick" | "deep";
  generatedAt: string;
  durationMs: number;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  stats: Record<string, number | string>;
  findings: Finding[];
}

const SEV_WEIGHT: Record<Severity, number> = {
  critical: 18,
  high: 10,
  medium: 5,
  low: 2,
  info: 0,
};

const SEV_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

export function severityRank(s: Severity): number {
  return SEV_ORDER.indexOf(s);
}

export function finalize(
  project: string,
  mode: "quick" | "deep",
  startedAt: number,
  stats: Record<string, number | string>,
  findings: Finding[]
): ScanReport {
  let score = 100;
  for (const f of findings) score -= SEV_WEIGHT[f.severity];
  score = Math.max(0, Math.min(100, score));
  const grade: ScanReport["grade"] =
    score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";
  findings.sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
  return {
    project,
    mode,
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    score,
    grade,
    stats,
    findings,
  };
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "unknown-project";
  }
}

async function probe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

interface Fetched {
  status: number;
  json: any;
  contentRange: string | null;
}

async function fetchJson(
  url: string,
  headers: Record<string, string>,
  opts: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<Fetched> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 10000);
  try {
    const res = await fetch(url, {
      headers,
      method: opts.method ?? "GET",
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: ctrl.signal,
      cache: "no-store",
    });
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json, contentRange: res.headers.get("content-range") };
  } finally {
    clearTimeout(t);
  }
}

function parseContentRangeTotal(cr: string | null): number | null {
  if (!cr) return null;
  const m = cr.match(/\/(\d+)\s*$/);
  return m ? parseInt(m[1], 10) : null;
}

const MAX_TABLE_FINDINGS = 8;

/**
 * Quick scan — uses only the project URL + anon (publishable) key.
 * Runs wherever it is called (browser or server). Read-only: it never writes,
 * and credentials are never persisted or logged.
 */
export async function quickScan(projectUrl: string, anonKey: string): Promise<ScanReport> {
  const startedAt = Date.now();
  const url = projectUrl.replace(/\/+$/, "");
  const stats: Record<string, number | string> = {};
  const findings: Finding[] = [];
  const authH: Record<string, string> = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    "Content-Type": "application/json",
  };

  // --- 0. Is the anon key even valid?
  const health = await probe(() => fetchJson(`${url}/auth/v1/health`, authH));
  if (health && health.status === 401) {
    throw new Error("Supabase rejected the API key (401). Check that you pasted the anon/publishable key.");
  }
  if (!health || health.status >= 500) {
    throw new Error(
      "Could not reach this project's Supabase endpoint. Check the project URL (it looks like https://xxxx.supabase.co) and your internet connection."
    );
  }

  // --- 1. Enumerate exposed tables via the PostgREST OpenAPI spec
  const spec = await probe(() =>
    fetchJson(`${url}/rest/v1/`, { ...authH, Accept: "application/openapi+json" })
  );
  const tables: string[] = [];
  if (spec && spec.status === 200 && spec.json && typeof spec.json === "object") {
    const paths = (spec.json.paths ?? {}) as Record<string, unknown>;
    for (const p of Object.keys(paths)) {
      if (p.startsWith("/rpc/")) continue;
      const name = decodeURIComponent(p.slice(1));
      if (name && !name.includes("/")) tables.push(name);
    }
    findings.push({
      id: "openapi-exposed",
      severity: "info",
      category: "api",
      title: "REST API schema is publicly readable",
      detail:
        "The list of exposed tables is visible to anyone with your anon key (this is Supabase's default and is required by PostgREST). Listed below are the tables this scan inspected.",
    });
  } else {
    findings.push({
      id: "no-openapi",
      severity: "low",
      category: "api",
      title: "Could not enumerate tables from the REST API",
      detail:
        "The PostgREST schema endpoint did not return a table list (restricted openapi-mode or the anon key lacks usage on the schema). Table-level leak checks were skipped — use the deep scan for full coverage.",
    });
  }
  stats.tablesDiscovered = tables.length;

  // --- 2. Anonymous read test per table (read-only, limit 1)
  let leaking = 0;
  let checked = 0;
  const leakFindings: Finding[] = [];
  for (const t of tables.slice(0, 60)) {
    const r = await probe(() =>
      fetchJson(`${url}/rest/v1/${encodeURIComponent(t)}?select=*&limit=1`, {
        ...authH,
        Prefer: "count=exact",
      })
    );
    if (!r) continue;
    checked++;
    const rows = Array.isArray(r.json) ? r.json : [];
    const total = parseContentRangeTotal(r.contentRange);
    if (rows.length > 0) {
      leaking++;
      if (leakFindings.length < MAX_TABLE_FINDINGS) {
        leakFindings.push({
          id: `anon-read-${t}`,
          severity: "critical",
          category: "database",
          title: `Anyone can read table "${t}"`,
          detail: `An unauthenticated request with only your public anon key returned live rows from "${t}"${
            total !== null ? ` (at least ${total} row(s) visible to anonymous users)` : ""
          }. This means RLS is disabled on this table, or a policy allows anonymous access.`,
          fix: `-- Lock the table down:\nalter table public."${t}" enable row level security;\n\n-- Then add a policy for the rows users SHOULD see, e.g.:\ncreate policy "owners can read"\n  on public."${t}"\n  for select\n  to authenticated\n  using (auth.uid() = user_id);`,
        });
      }
    }
  }
  findings.push(...leakFindings);
  if (leaking > leakFindings.length) {
    findings.push({
      id: "anon-read-more",
      severity: "critical",
      category: "database",
      title: `${leaking - leakFindings.length} more table(s) leak data to anonymous users`,
      detail:
        "Beyond the individual findings listed above, additional tables also returned rows to anonymous requests. Run the deep scan for the complete table-by-table breakdown with fix snippets.",
    });
  }
  stats.tablesChecked = checked;
  stats.tablesLeakingToAnon = leaking;

  // --- 3. Storage: can strangers list files in buckets?
  const buckets = await probe(() => fetchJson(`${url}/storage/v1/bucket`, authH));
  if (buckets && buckets.status === 200 && Array.isArray(buckets.json)) {
    stats.bucketsDiscovered = buckets.json.length;
    let listable = 0;
    for (const b of buckets.json.slice(0, 8)) {
      const list = await probe(() =>
        fetchJson(
          `${url}/storage/v1/object/list/${encodeURIComponent(b.id)}`,
          { ...authH, "Content-Type": "application/json" },
          { method: "POST", body: { prefix: "", limit: 1, offset: 0, sortBy: { column: "name", order: "asc" } } }
        )
      );
      if (list && list.status === 200 && Array.isArray(list.json) && list.json.length > 0) {
        listable++;
        findings.push({
          id: `storage-list-${b.id}`,
          severity: "medium",
          category: "storage",
          title: `Files in storage bucket "${b.id}" can be listed anonymously`,
          detail: `An anonymous request listed objects in bucket "${b.id}". If this bucket holds invoices, IDs, avatars, exports or anything private, strangers can enumerate and download it.`,
          fix: `-- Keep buckets private and serve files through signed URLs:\n-- Dashboard → Storage → ${b.id} → untick "Public bucket"\n-- then create policies on storage.objects for the specific folder prefixes users may read.`,
        });
      }
    }
    stats.bucketsListableAnonymously = listable;
    if (Array.isArray(buckets.json) && buckets.json.some((b: any) => b.public === true)) {
      findings.push({
        id: "storage-public-buckets",
        severity: "low",
        category: "storage",
        title: "One or more buckets are marked public",
        detail:
          "Public buckets serve every file to anyone who guesses/knows the path. Fine for marketing assets; dangerous for user uploads or documents.",
      });
    }
  } else if (buckets && buckets.status === 401) {
    findings.push({
      id: "storage-locked",
      severity: "info",
      category: "storage",
      title: "Storage bucket list is not exposed to anonymous users",
      detail: "Good: strangers cannot enumerate your storage buckets with the anon key.",
    });
  }

  // --- 4. Auth surface
  const settings = await probe(() => fetchJson(`${url}/auth/v1/settings`, authH));
  if (settings && settings.status === 200 && settings.json) {
    if (settings.json.disable_signup === false) {
      findings.push({
        id: "open-signup",
        severity: "info",
        category: "auth",
        title: "New user signups are open",
        detail:
          "Anyone can create an account on this project. Usually intended — but make sure your RLS policies treat every user as hostile, because they are.",
      });
    }
  }

  return finalize(safeHost(url), "quick", startedAt, stats, findings);
}
