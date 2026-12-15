"use client";

import { useState } from "react";
import Link from "next/link";
import { quickScan, type ScanReport } from "@/lib/scanner";
import ReportView from "./report-view";
import ConnectPanel from "./connect-panel";

type Mode = "connect" | "quick" | "deep";

const MODES: { id: Mode; title: string; desc: string }[] = [
  {
    id: "connect",
    title: "⚡ Connect (easiest)",
    desc: "Paste a Supabase access token, pick your project, scan in one click. No other setup.",
  },
  {
    id: "quick",
    title: "Quick scan",
    desc: "Project URL + anon key only. Tests what the public internet can read right now.",
  },
  {
    id: "deep",
    title: "Deep scan",
    desc: "Database connection string. Full catalog audit: RLS, policies, views, functions, realtime.",
  },
];

export default function ScanPage() {
  const [mode, setMode] = useState<Mode>("connect");
  const [projectUrl, setProjectUrl] = useState("");
  const [anonKey, setAnonKey] = useState("");
  const [connString, setConnString] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ScanReport | null>(null);

  const runScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === "quick") {
        // Runs entirely in the browser against the user's own project —
        // credentials never leave the page.
        const report = await quickScan(projectUrl.trim(), anonKey.trim());
        setReport(report);
        return;
      }
      // Deep scan needs raw Postgres access — runs server-side.
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          projectUrl: projectUrl.trim(),
          anonKey: anonKey.trim(),
          connString: connString.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Scan failed.");
      setReport(data as ScanReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed.");
    } finally {
      setLoading(false);
    }
  };

  if (report) {
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <ReportView report={report} onReset={() => setReport(null)} />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
      <Link href="/" className="text-sm text-zinc-400 hover:text-zinc-200">
        ← Back to home
      </Link>
      <h1 className="mt-6 text-3xl font-bold tracking-tight">Scan your Supabase project</h1>
      <p className="mt-3 text-zinc-400 leading-relaxed">
        Scans are <strong className="text-zinc-200">read-only</strong>. Credentials are used
        in-memory for this request only — never stored, never logged.
      </p>

      {/* Mode toggle */}
      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`rounded-2xl border p-4 text-left ${
              mode === m.id
                ? "border-emerald-500/60 bg-emerald-500/10"
                : "border-zinc-800 bg-zinc-900/50 hover:border-zinc-600"
            }`}
          >
            <div className="font-semibold text-sm">{m.title}</div>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{m.desc}</p>
          </button>
        ))}
      </div>

      <div className="mt-8">
        {mode === "connect" && <ConnectPanel />}
      </div>

      {mode !== "connect" && (
        <form onSubmit={runScan} className="space-y-5">
          {mode === "quick" && (
            <>
              <div>
                <label className="block text-sm font-medium text-zinc-300">Project URL</label>
                <input
                  type="url"
                  required
                  value={projectUrl}
                  onChange={(e) => setProjectUrl(e.target.value)}
                  placeholder="https://abcdefgh.supabase.co"
                  className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm outline-none focus:border-emerald-500"
                />
                <p className="mt-1.5 text-xs text-zinc-500">
                  Dashboard → Project Settings → Data API → Project URL
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300">Anon (publishable) key</label>
                <input
                  type="password"
                  required
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  placeholder="eyJhbGciOi... or sb_publishable_..."
                  autoComplete="off"
                  className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm outline-none focus:border-emerald-500"
                />
                <p className="mt-1.5 text-xs text-zinc-500">
                  Safe to use here: this key is already public in every visitor&apos;s browser. We use it to
                  verify what strangers can access.
                </p>
              </div>
            </>
          )}

          {mode === "deep" && (
            <>
              <div>
                <label className="block text-sm font-medium text-zinc-300">Database connection string</label>
                <input
                  type="password"
                  required
                  value={connString}
                  onChange={(e) => setConnString(e.target.value)}
                  placeholder="postgresql://postgres.xxxx:[PASSWORD]@aws-0-...pooler.supabase.com:6543/postgres"
                  autoComplete="off"
                  className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm outline-none focus:border-emerald-500"
                />
                <p className="mt-1.5 text-xs text-zinc-500">
                  Dashboard → Project Settings → Database → Connection string (URI, &quot;Transaction&quot; pooler).
                  Used read-only: we query catalogs (pg_class, pg_policies, grants) and never touch your rows.
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-300">
                  Project URL <span className="text-zinc-500">(optional, for the report title)</span>
                </label>
                <input
                  type="url"
                  value={projectUrl}
                  onChange={(e) => setProjectUrl(e.target.value)}
                  placeholder="https://abcdefgh.supabase.co"
                  className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 px-6 py-3.5 font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? "Scanning… (10–30 seconds)" : mode === "quick" ? "Run free scan →" : "Run deep scan →"}
          </button>

          {loading && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-sm text-zinc-400 space-y-1.5">
              <p>• Checking API surface with your public key…</p>
              <p>• Reading exposed table metadata (no row data is stored)…</p>
              <p>• Probing storage buckets and auth settings…</p>
              {mode === "deep" && <p>• Inspecting pg_policies, grants, views and functions…</p>}
            </div>
          )}
        </form>
      )}
    </main>
  );
}
