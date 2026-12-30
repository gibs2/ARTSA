import Link from "next/link";

const stats = [
  { value: "57%", label: "of tested apps returned private data to anonymous visitors (2026 audit of 3,680 apps)" },
  { value: "39.3%", label: "of Supabase apps in a security sample exposed data through missing or permissive RLS" },
  { value: "9.3", label: "CVSS of CVE-2025-48757 — a real-world Supabase auth bypass shipped in the ecosystem" },
];

const steps = [
  {
    n: "01",
    title: "Paste your credentials",
    body: "Quick scan needs only your project URL and the public anon key. Deep scan adds the connection string for a full catalog inspection. Keys are used in-memory for the scan and never stored, logged or shared.",
  },
  {
    n: "02",
    title: "We probe like an attacker",
    body: "Read-only requests simulate a stranger with your public key: table reads, storage bucket listings, auth surface. Deep scans inspect pg_policies, grants, views, SECURITY DEFINER functions and realtime publications.",
  },
  {
    n: "03",
    title: "Get a scored report with fixes",
    body: "Every finding ships with a severity, a plain-English explanation and a copy-paste SQL snippet to fix it. Download the markdown report for your team or your client.",
  },
];

const pricing = [
  {
    name: "Quick scan",
    price: "Free",
    tag: "Start here",
    features: ["Anon-key leak test per table", "Storage & auth surface checks", "Score + top findings", "No account required"],
    cta: "Run a free scan",
    href: "/scan",
    highlight: true,
  },
  {
    name: "Full report",
    price: "$49",
    tag: "Per project",
    features: ["Everything in quick scan", "Deep catalog scan (RLS, policies, views, functions)", "Fix snippets for every finding", "Markdown export for your team"],
    cta: "Coming soon",
    href: "/scan",
    highlight: false,
  },
  {
    name: "Done-for-you audit",
    price: "$500+",
    tag: "Human review",
    features: ["Everything in full report", "Manual review of auth & business logic", "30-minute walkthrough call", "Re-scan after fixes included"],
    cta: "Book an audit",
    href: "/scan",
    highlight: false,
  },
];

export default function Home() {
  return (
    <main className="flex-1">
      {/* Nav */}
      <header className="border-b border-zinc-800">
        <div className="mx-auto max-w-6xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 font-bold">
              S
            </span>
            <span className="font-semibold tracking-tight">SupaAudit</span>
          </div>
          <nav className="flex items-center gap-6 text-sm text-zinc-400">
            <a href="#how" className="hover:text-zinc-100">How it works</a>
            <a href="#pricing" className="hover:text-zinc-100">Pricing</a>
            <Link
              href="/scan"
              className="rounded-lg bg-emerald-500 px-4 py-2 font-medium text-zinc-950 hover:bg-emerald-400"
            >
              Scan my project
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-20 pb-16">
        <div className="max-w-3xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Read-only scans · Runs in your browser · Keys never leave your device
          </p>
          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight leading-[1.05]">
            Your Supabase project is leaking data
            <span className="text-emerald-400"> until proven otherwise.</span>
          </h1>
          <p className="mt-6 text-lg text-zinc-400 leading-relaxed">
            AI app builders ship databases in minutes — and skip Row Level Security.
            Independent audits found most tested apps handing private data to anonymous
            visitors. SupaAudit scans your project like an attacker would, in seconds, and
            hands you the exact SQL to fix what it finds.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/scan"
              className="rounded-xl bg-emerald-500 px-6 py-3 font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Run a free scan →
            </Link>
            <a href="#how" className="rounded-xl border border-zinc-700 px-6 py-3 font-medium text-zinc-200 hover:border-zinc-500">
              See how it works
            </a>
          </div>
        </div>

        {/* Stats */}
        <div className="mt-16 grid gap-6 sm:grid-cols-3">
          {stats.map((s) => (
            <div key={s.value} className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
              <div className="text-3xl font-bold text-rose-400">{s.value}</div>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-t border-zinc-800 bg-zinc-900/30">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-3xl font-bold tracking-tight">How it works</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {steps.map((s) => (
              <div key={s.n}>
                <div className="text-sm font-mono text-emerald-400">{s.n}</div>
                <h3 className="mt-3 text-xl font-semibold">{s.title}</h3>
                <p className="mt-3 text-zinc-400 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 rounded-2xl border border-zinc-800 bg-zinc-950 p-6">
            <p className="text-sm font-medium text-zinc-300">What a finding looks like</p>
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
              <div className="flex items-center gap-2">
                <span className="rounded bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-400">CRITICAL</span>
                <span className="font-medium">Anyone can read table &quot;orders&quot;</span>
              </div>
              <p className="mt-2 text-sm text-zinc-400">
                An unauthenticated request with only your public anon key returned live rows
                (4,812 rows visible to anonymous users)…
              </p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-zinc-900 p-3 text-xs text-emerald-300">{`alter table public."orders" enable row level security;

create policy "owners can read"
  on public."orders"
  for select
  to authenticated
  using (auth.uid() = user_id);`}</pre>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-t border-zinc-800">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-3xl font-bold tracking-tight">Simple pricing</h2>
          <p className="mt-3 text-zinc-400">
            Scan for free. Pay only when you want the full picture.{" "}
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">
              🎉 Launch beta — everything free while we onboard our first users
            </span>
          </p>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {pricing.map((p) => (
              <div
                key={p.name}
                className={`rounded-2xl border p-6 flex flex-col ${
                  p.highlight ? "border-emerald-500/50 bg-emerald-500/5" : "border-zinc-800 bg-zinc-900/50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">{p.name}</h3>
                  <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-xs text-zinc-400">{p.tag}</span>
                </div>
                <div className="mt-4 text-4xl font-bold">{p.price}</div>
                <ul className="mt-6 space-y-2 text-sm text-zinc-400 flex-1">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <span className="mt-0.5 text-emerald-400">✓</span>
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  href={p.href}
                  className={`mt-6 rounded-xl px-4 py-2.5 text-center font-medium ${
                    p.highlight
                      ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                      : "border border-zinc-700 text-zinc-200 hover:border-zinc-500"
                  }`}
                >
                  {p.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-zinc-800 bg-zinc-900/30">
        <div className="mx-auto max-w-3xl px-6 py-16">
          <h2 className="text-3xl font-bold tracking-tight">Frequently asked questions</h2>
          <div className="mt-10 space-y-8">
            {[
              {
                q: "Is the scan safe? Will it change anything in my project?",
                a: "Completely safe. Every request the scanner makes is read-only — it never inserts, updates or deletes anything. It behaves exactly like a curious stranger with your public key, which is precisely what it is testing.",
              },
              {
                q: "Do you see, store or log my credentials?",
                a: "No — and we designed it so we couldn't even if we wanted to. The quick scan and Connect mode run entirely inside your browser: your keys and tokens travel directly from your browser to your own Supabase project and never touch our server. Deep-scan connection strings are used in memory for that one request and never stored.",
              },
              {
                q: "What is RLS and why do projects leak without it?",
                a: "Row Level Security is Postgres-level protection that decides which rows each user may see. Supabase ships a public anon key in every visitor's browser — if RLS is disabled (or a policy says using (true)), anyone with that public key can read your tables. Most leaks come from AI-generated apps that skip RLS entirely.",
              },
              {
                q: "What does the score mean?",
                a: "Every project starts at 100. Proven findings subtract points by severity: critical −18, high −10, medium −5, low −2. The letter grade maps A (90+) to F (below 40). We only score what we can prove — a real returned row, a real listed file — never guesses.",
              },
              {
                q: "Quick scan vs deep scan — which do I need?",
                a: "Quick scan answers 'what can the internet read from my project right now?' in seconds. Deep scan connects to the database itself and audits the catalog: every table's RLS status, every policy, views and functions that can bypass RLS, realtime exposure. Run quick first; run deep when you want certainty.",
              },
            ].map((f) => (
              <div key={f.q}>
                <h3 className="font-semibold text-zinc-100">{f.q}</h3>
                <p className="mt-2 text-zinc-400 leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-800">
        <div className="mx-auto max-w-6xl px-6 py-10">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 text-sm font-bold">
                S
              </span>
              <span className="font-semibold tracking-tight">SupaAudit</span>
            </div>
            <nav className="flex flex-wrap gap-6 text-sm text-zinc-400">
              <a href="#how" className="hover:text-zinc-100">How it works</a>
              <a href="#pricing" className="hover:text-zinc-100">Pricing</a>
              <a href="#faq" className="hover:text-zinc-100">FAQ</a>
              <a href="/scan" className="hover:text-zinc-100">Run a scan</a>
            </nav>
          </div>
          <div className="mt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-t border-zinc-800 pt-6 text-xs text-zinc-600">
            <p>© 2026 SupaAudit — read-only security scans for Supabase. Credentials never leave your device.</p>
            <p>Independent tool. Not affiliated with or endorsed by Supabase, Inc.</p>
          </div>
        </div>
      </footer>
    </main>
  );
}
