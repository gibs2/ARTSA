/* eslint-disable @typescript-eslint/no-explicit-any */
import { Client } from "pg";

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

function finalize(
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
 * Read-only: it never writes, and credentials are never persisted or logged.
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
    throw new Error("Could not reach this project's Supabase auth endpoint. Check the project URL.");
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

function ensureSsl(conn: string): string {
  if (/sslmode=/.test(conn)) return conn;
  return conn + (conn.includes("?") ? "&" : "?") + "sslmode=require";
}

function connHost(conn: string): string {
  try {
    const u = new URL(conn.replace(/^postgres(ql)?:\/\//, "http://"));
    return u.host;
  } catch {
    return "database";
  }
}

interface TableInfo {
  name: string;
  kind: string;
  rls: boolean;
  forceRls: boolean;
  policies: number;
}

interface PolicyInfo {
  tablename: string;
  policyname: string;
  roles: string[];
  cmd: string;
  qual: string | null;
  withCheck: string | null;
}

/**
 * Deep scan — connects read-only to the database (Supabase connection string,
 * "Transaction" pooler is fine) and inspects catalogs: pg_class, pg_policies,
 * grants, views, functions and realtime publications.
 */
export async function deepScan(connString: string): Promise<ScanReport> {
  const startedAt = Date.now();
  const stats: Record<string, number | string> = {};
  const findings: Finding[] = [];
  const client = new Client({
    connectionString: ensureSsl(connString),
    connectionTimeoutMillis: 10000,
    query_timeout: 15000,
    statement_timeout: 15000,
  });
  await client.connect();
  try {
    // --- Tables: RLS state + policy counts
    const tablesRes = await client.query<TableInfo>(`
      select
        c.relname as name,
        c.relkind::text as kind,
        c.relrowsecurity as rls,
        c.relforcerowsecurity as "forceRls",
        coalesce(pol.n, 0)::int as policies
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      left join lateral (
        select count(*) as n from pg_policies p
        where p.schemaname = n.nspname and p.tablename = c.relname
      ) pol on true
      where n.nspname = 'public' and c.relkind in ('r','p','v','m')
      order by c.relname
    `);
    const tables = tablesRes.rows;
    const realTables = tables.filter((t) => t.kind === "r" || t.kind === "p");
    const views = tables.filter((t) => t.kind === "v");
    stats.tablesInPublicSchema = realTables.length;
    stats.viewsInPublicSchema = views.length;

    // --- Grants to anon / authenticated / public
    const grantsRes = await client.query<{ grantee: string; table_name: string; privilege_type: string }>(`
      select grantee, table_name, privilege_type
      from information_schema.role_table_grants
      where table_schema = 'public'
        and grantee in ('anon','authenticated','public')
        and privilege_type in ('SELECT','INSERT','UPDATE','DELETE','ALL','TRUNCATE','REFERENCES','TRIGGER')
    `);
    const grantsByTable = new Map<string, Set<string>>();
    for (const g of grantsRes.rows) {
      const key = g.table_name;
      if (!grantsByTable.has(key)) grantsByTable.set(key, new Set());
      grantsByTable.get(key)!.add(`${g.grantee}:${g.privilege_type}`);
    }

    // --- Policies
    const polRes = await client.query<PolicyInfo>(`
      select tablename, policyname, roles, cmd, qual, with_check as "withCheck"
      from pg_policies
      where schemaname = 'public'
      order by tablename, policyname
    `);
    stats.policiesFound = polRes.rows.length;

    let noRls = 0;
    for (const t of realTables) {
      const g = grantsByTable.get(t.name) ?? new Set<string>();
      const anonReadable = [...g].some(
        (x) => (x.startsWith("anon:") || x.startsWith("public:") || x.startsWith("authenticated:")) &&
          (x.endsWith(":SELECT") || x.endsWith(":ALL"))
      );
      if (!t.rls) {
        noRls++;
        findings.push({
          id: `no-rls-${t.name}`,
          severity: anonReadable ? "critical" : "low",
          category: "database",
          title: `RLS is disabled on table "${t.name}"`,
          detail: anonReadable
            ? `Row Level Security is OFF on "${t.name}" and roles anon/authenticated hold direct grants on it. Every row is readable (and possibly writable) by anyone who holds your public API key — this is the classic Supabase leak.`
            : `Row Level Security is OFF on "${t.name}". Direct grants to anon/authenticated were not found, so this is not directly exploitable via PostgREST — but one future grant or view away from a leak.`,
          fix: `alter table public."${t.name}" enable row level security;\n\ncreate policy "owners read own rows"\n  on public."${t.name}"\n  for select\n  to authenticated\n  using (auth.uid() = user_id);`,
        });
      } else if (t.policies === 0) {
        findings.push({
          id: `rls-closed-${t.name}`,
          severity: "info",
          category: "database",
          title: `"${t.name}" has RLS on with zero policies`,
          detail:
            "No policy exists, so PostgREST clients cannot touch this table at all (roles with BYPASSRLS still can). This is safe — just make sure it is intentional.",
        });
      }
    }
    stats.tablesWithoutRls = noRls;

    // --- Policy quality
    for (const p of polRes.rows) {
      const roleSet = new Set(p.roles.map((r) => r.toLowerCase()));
      const touchesAnon = ["anon", "public", "authenticated"].some((r) => roleSet.has(r));
      const cmdAll = ["all", "*"].includes((p.cmd ?? "").toLowerCase());
      const qualOpen = (p.qual ?? "").trim().toLowerCase() === "true";
      if (touchesAnon && (cmdAll || (p.cmd ?? "").toUpperCase() === "SELECT") && qualOpen) {
        findings.push({
          id: `policy-open-${p.tablename}-${p.policyname}`,
          severity: "high",
          category: "database",
          title: `Policy "${p.policyname}" on "${p.tablename}" allows reading every row`,
          detail: `The policy's USING clause is literally "true" and it applies to role(s): ${p.roles.join(", ")}. Effectively, RLS is on but provides no protection for this access path.`,
          fix: `drop policy "${p.policyname}" on public."${p.tablename}";\n\ncreate policy "${p.policyname}"\n  on public."${p.tablename}"\n  for ${cmdAll ? "all" : "select"}\n  to ${p.roles.join(", ")}\n  using (auth.uid() = user_id); -- adjust to your real ownership rule`,
        });
      } else if (touchesAnon && qualOpen) {
        findings.push({
          id: `policy-write-${p.tablename}-${p.policyname}`,
          severity: "medium",
          category: "database",
          title: `Policy "${p.policyname}" on "${p.tablename}" has an open WITH CHECK/USING clause`,
          detail: `Role(s) ${p.roles.join(", ")} can ${p.cmd} rows without a row-level condition. Verify this is intended (e.g. public reference data).`,
        });
      }
    }

    // --- Views that bypass RLS (default = security definer behaviour)
    const viewRes = await client.query<{ name: string; reloptions: string[] | null }>(`
      select c.relname as name, c.reloptions
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'v'
    `);
    for (const v of viewRes.rows) {
      const invoker = (v.reloptions ?? []).some((o) => o === "security_invoker=on");
      if (!invoker) {
        findings.push({
          id: `view-definer-${v.name}`,
          severity: "medium",
          category: "database",
          title: `View "${v.name}" runs with its owner's rights (bypasses RLS)`,
          detail: `Without security_invoker=on, the view executes with the privileges of the role that created it — usually postgres — silently bypassing RLS on underlying tables. Anyone granted select on the view sees rows RLS would have hidden.`,
          fix: `alter view public."${v.name}" set (security_invoker = on); -- Postgres 15+\n-- or: create or replace view public."${v.name}" with (security_invoker = on) as ...`,
        });
      }
    }

    // --- SECURITY DEFINER functions in public
    const fnRes = await client.query<{ name: string; args: string }>(`
      select p.proname as name, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef = true
      order by p.proname
      limit 15
    `);
    for (const f of fnRes.rows) {
      findings.push({
        id: `secdefiner-${f.name}`,
        severity: "medium",
        category: "database",
        title: `SECURITY DEFINER function "${f.name}(${f.args})" is in the public schema`,
        detail:
          "This function runs with its owner's privileges. If it is executable by anon/authenticated and does not validate inputs/tenancy, it is a privilege-escalation shortcut.",
        fix: `revoke execute on function public."${f.name}"(${f.args}) from anon, public;\ngrant execute on function public."${f.name}"(${f.args}) to authenticated;`,
      });
    }

    // --- Realtime publication
    const rtRes = await client.query<{ schemaname: string; tablename: string }>(`
      select schemaname, tablename from pg_publication_tables
      where pubname like '%realtime%'
    `);
    if (rtRes.rows.length > 0) {
      const rtTables = new Map(rtRes.rows.map((r) => [r.tablename, r]));
      const unprotected = realTables.filter((t) => rtTables.has(t.name) && !t.rls);
      stats.realtimeTables = rtRes.rows.length;
      if (unprotected.length > 0) {
        findings.push({
          id: "realtime-no-rls",
          severity: "high",
          category: "database",
          title: `Realtime broadcasts rows from ${unprotected.length} table(s) without RLS`,
          detail: `Table(s) ${unprotected
            .slice(0, 6)
            .map((t) => `"${t.name}"`)
            .join(", ")} are in the realtime publication while RLS is disabled. Anyone subscribed to the realtime channel can watch row changes live.`,
          fix: unprotected.map((t) => `alter table public."${t.name}" enable row level security;`).join("\n"),
        });
      }
    }

    // --- Extensions (context, not a defect)
    const extRes = await client.query<{ extname: string }>(
      `select extname from pg_extension order by extname`
    );
    stats.extensions = extRes.rows.map((r) => r.extname).join(", ") || "none";
    findings.push({
      id: "extensions",
      severity: "info",
      category: "config",
      title: "Installed extensions",
      detail: `This database has: ${stats.extensions}. Not a vulnerability — listed for context (e.g. pg_cron jobs and foreign tables deserve a manual look).`,
    });

    // --- Role sanity
    const roleRes = await client.query<{ rolname: string; rolsuper: boolean }>(
      `select rolname, rolsuper from pg_roles where rolname in ('anon','authenticated','service_role')`
    );
    stats.superuserApiRoles = roleRes.rows.filter((r) => r.rolsuper).length;
    if (stats.superuserApiRoles > 0) {
      findings.push({
        id: "api-role-superuser",
        severity: "critical",
        category: "config",
        title: "An API role has superuser privileges",
        detail:
          "One of anon/authenticated/service_role is flagged superuser. That defeats every safeguard in Postgres. This never happens on a stock Supabase project — if you self-host, fix it now.",
      });
    }
  } finally {
    await client.end().catch(() => undefined);
  }

  return finalize(connHost(connString), "deep", startedAt, stats, findings);
}
