"use client";

import { useMemo, useState } from "react";
import type { ScanReport, Severity } from "@/lib/scanner";
import { reportToMarkdown } from "@/lib/report-md";
import { downloadPdf } from "@/lib/report-pdf";

const SEV_STYLE: Record<Severity, { badge: string; border: string; dot: string }> = {
  critical: { badge: "bg-rose-500/20 text-rose-400", border: "border-rose-500/30", dot: "bg-rose-400" },
  high: { badge: "bg-orange-500/20 text-orange-400", border: "border-orange-500/30", dot: "bg-orange-400" },
  medium: { badge: "bg-amber-500/20 text-amber-400", border: "border-amber-500/30", dot: "bg-amber-400" },
  low: { badge: "bg-sky-500/20 text-sky-400", border: "border-sky-500/30", dot: "bg-sky-400" },
  info: { badge: "bg-zinc-500/20 text-zinc-400", border: "border-zinc-700", dot: "bg-zinc-400" },
};

const SEV_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

function gradeColor(score: number): string {
  return score >= 90 ? "#34d399" : score >= 75 ? "#a3e635" : score >= 60 ? "#fbbf24" : score >= 40 ? "#fb923c" : "#f87171";
}

function ScoreRing({ score, grade }: { score: number; grade: string }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-36 w-36">
      <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" stroke="#27272a" strokeWidth="10" />
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke={gradeColor(score)}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold">{score}</span>
        <span className="text-xs text-zinc-400">grade {grade}</span>
      </div>
    </div>
  );
}

function CopyFix({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:border-zinc-500"
    >
      {copied ? "Copied ✓" : "Copy fix"}
    </button>
  );
}

export default function ReportView({ report, onReset }: { report: ScanReport; onReset: () => void }) {
  const [filter, setFilter] = useState<Severity | "all">("all");
  const [pdfBusy, setPdfBusy] = useState(false);

  const counts = useMemo(() => {
    const c: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const f of report.findings) c[f.severity]++;
    return c;
  }, [report]);

  const visible = useMemo(
    () => (filter === "all" ? report.findings : report.findings.filter((f) => f.severity === filter)),
    [report, filter]
  );

  const download = () => {
    const md = reportToMarkdown(report);
    const blob = new Blob([md], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `supaaudit-${report.project}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Scan report — {report.project}</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {report.mode} scan · {new Date(report.generatedAt).toLocaleString()} ·{" "}
            {(report.durationMs / 1000).toFixed(1)}s
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={download}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-500"
          >
            Download .md
          </button>
          <button
            onClick={async () => {
              setPdfBusy(true);
              try {
                await downloadPdf(report);
              } finally {
                setPdfBusy(false);
              }
            }}
            disabled={pdfBusy}
            className="rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            {pdfBusy ? "Generating PDF…" : "Download PDF"}
          </button>
          <button
            onClick={onReset}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            New scan
          </button>
        </div>
      </div>

      {/* Score + stats */}
      <div className="mt-8 grid gap-6 lg:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-6 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <ScoreRing score={report.score} grade={report.grade} />
          <div>
            <p className="text-sm text-zinc-400">Security score</p>
            <p className="mt-1 max-w-[14rem] text-sm text-zinc-300 leading-relaxed">
              {report.score >= 90
                ? "Looks solid. Keep re-scanning after every schema change."
                : report.score >= 75
                  ? "A few gaps to close — see the findings below."
                  : "This project is exposed. Start with the critical findings."}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Object.entries(report.stats).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
              <div className="text-lg font-semibold break-words">{String(v)}</div>
              <div className="mt-1 text-xs text-zinc-500 break-words">{k}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="mt-8 flex flex-wrap items-center gap-2">
        <button
          onClick={() => setFilter("all")}
          className={`rounded-full px-3 py-1.5 text-sm ${
            filter === "all" ? "bg-zinc-100 text-zinc-900" : "border border-zinc-700 text-zinc-300 hover:border-zinc-500"
          }`}
        >
          All ({report.findings.length})
        </button>
        {SEV_ORDER.filter((s) => counts[s] > 0).map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`rounded-full px-3 py-1.5 text-sm ${
              filter === s ? "bg-zinc-100 text-zinc-900" : `border ${SEV_STYLE[s].border} text-zinc-300 hover:opacity-80`
            }`}
          >
            <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${SEV_STYLE[s].dot}`} />
            {s} ({counts[s]})
          </button>
        ))}
      </div>

      {/* Findings */}
      <div className="mt-6 space-y-4">
        {visible.length === 0 && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-8 text-center text-zinc-400">
            No findings in this category.
          </div>
        )}
        {visible.map((f) => (
          <div key={f.id} className={`rounded-2xl border ${SEV_STYLE[f.severity].border} bg-zinc-900/50 p-5`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${SEV_STYLE[f.severity].badge}`}>
                {f.severity}
              </span>
              <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-400">{f.category}</span>
              <h3 className="font-semibold">{f.title}</h3>
            </div>
            <p className="mt-3 text-sm text-zinc-400 leading-relaxed">{f.detail}</p>
            {f.fix && (
              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-zinc-500">Fix</p>
                  <CopyFix text={f.fix} />
                </div>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-950 border border-zinc-800 p-4 text-xs text-emerald-300">
                  {f.fix}
                </pre>
              </div>
            )}
          </div>
        ))}
      </div>

      <p className="mt-10 text-center text-xs text-zinc-600">
        Read-only scan. Your credentials were used in-memory for this request only and were never stored.
      </p>
    </div>
  );
}
