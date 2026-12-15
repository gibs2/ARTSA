/* eslint-disable @typescript-eslint/no-explicit-any */
import { Client } from "pg";
import type { Finding, ScanReport } from "./scanner";
import { finalize } from "./scanner";

// Deep scan — server-only (needs raw Postgres access; cannot run in a browser).
// Connects read-only to the database (Supabase connection string, "Transaction"
// pooler is fine) and inspects catalogs: pg_class, pg_policies, grants, views,
// functions and realtime publications.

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
