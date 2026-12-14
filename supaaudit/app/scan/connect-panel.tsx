"use client";

import { useState } from "react";
import type { ScanReport, Severity } from "@/lib/scanner";
import ReportView from "./report-view";
import type { ManagedProject } from "@/lib/connect";

export default function ConnectPanel() {
  const [token, setToken] = useState("");
  const [projects, setProjects] = useState<ManagedProject[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanningRef, setScanningRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ScanReport | null>(null);

  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Could not connect.");
      setProjects(data.projects as ManagedProject[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect.");
    } finally {
      setLoading(false);
    }
  };

  const scan = async (ref: string) => {
    setScanningRef(ref);
    setError(null);
    try {
      const res = await fetch("/api/connect/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim(), ref }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Scan failed.");
      setReport(data as ScanReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed.");
    } finally {
      setScanningRef(null);
    }
  };

  if (report) {
    return (
      <ReportView
        report={report}
        onReset={() => {
          setReport(null);
        }}
      />
    );
  }

  if (!projects) {
    return (
      <form onSubmit={connect} className="space-y-5">
        <div>
          <label className="block text-sm font-medium text-zinc-300">Supabase access token</label>
          <input
            type="password"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="sbp_...  (in this demo, type: demo-token)"
            autoComplete="off"
            className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm outline-none focus:border-emerald-500"
          />
          <p className="mt-1.5 text-xs text-zinc-500 leading-relaxed">
            Create one at <span className="text-zinc-400">supabase.com/dashboard/account/tokens</span> →
            &quot;Generate new token&quot;. We use it to list your projects and read their public keys —
            it is kept in memory for this request only and never stored or logged.
            <br />
            <strong className="text-zinc-400">Only connect projects you own or are authorized to test.</strong>
          </p>
        </div>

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
          {loading ? "Connecting…" : "Connect my projects →"}
        </button>
      </form>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          Your projects <span className="text-zinc-500">({projects.length})</span>
        </h2>
        <button
          onClick={() => {
            setProjects(null);
            setToken("");
          }}
          className="text-sm text-zinc-400 hover:text-zinc-200"
        >
          Use a different token
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {projects.length === 0 && (
        <p className="mt-4 text-sm text-zinc-400">
          No projects found for this token. Check that the token belongs to the account that owns your
          projects.
        </p>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {projects.map((p) => (
          <div key={p.ref} className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold leading-tight">{p.name}</h3>
                <p className="mt-1 font-mono text-xs text-zinc-500">{p.ref}</p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  (p.status ?? "").includes("HEALTHY")
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-zinc-500/15 text-zinc-400"
                }`}
              >
                {p.status ?? "unknown"}
              </span>
            </div>
            {p.region && <p className="mt-1 text-xs text-zinc-500">region: {p.region}</p>}
            <button
              onClick={() => scan(p.ref)}
              disabled={scanningRef !== null}
              className="mt-4 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {scanningRef === p.ref ? "Scanning…" : "Scan for leaks →"}
            </button>
          </div>
        ))}
      </div>

      <p className="mt-8 text-center text-xs text-zinc-600">
        Read-only scan. Your token and keys are used in-memory per request and never stored.
      </p>
    </div>
  );
}

// Re-export for convenience in the page
export type { Severity };
