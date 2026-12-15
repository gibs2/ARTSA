import Link from "next/link";

const steps = [
  {
    n: "01",
    title: "Start in paper mode",
    body: "Every account begins with virtual $10,000. Turn on the automatic strategy and watch it trade real market logic with zero risk. No signup, no deposit.",
  },
  {
    n: "02",
    title: "Turn on the strategy",
    body: "The EMA-cross momentum engine scans crypto and synthetic indices (Boom, Crash, Volatility), finds setups, and executes through the risk manager — never around it.",
  },
  {
    n: "03",
    title: "Risk limits are law",
    body: "Position sizing, mandatory stop-losses, max open positions and a daily loss limit that automatically halts trading. /panic closes everything instantly.",
  },
  {
    n: "04",
    title: "Go live only if you choose",
    body: "Connect your own exchange account (Binance or Deriv) with trade-only API keys — encrypted with AES-256. The bot never holds your funds and can never withdraw.",
  },
];

export default function Home() {
  return (
    <main className="flex-1">
      <header className="border-b border-zinc-800">
        <div className="mx-auto max-w-6xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 font-bold">T</span>
            <span className="font-semibold tracking-tight">TradePilot</span>
          </div>
          <Link
            href="/simulator"
            className="rounded-lg bg-emerald-500 px-4 py-2 font-medium text-zinc-950 hover:bg-emerald-400"
          >
            Try the bot →
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-20 pb-16">
        <div className="max-w-3xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Paper-trade first · Hard risk limits · Your keys, your exchange
          </p>
          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight leading-[1.05]">
            Your automated trading co-pilot,
            <span className="text-emerald-400"> built to survive bad days.</span>
          </h1>
          <p className="mt-6 text-lg text-zinc-400 leading-relaxed">
            TradePilot runs automatic strategies on crypto and synthetic indices — through
            non-negotiable safety rails: mandatory stop-losses, daily loss limits and a
            one-command kill switch. Start with virtual money. Go live only when — and if —
            you decide to.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/simulator"
              className="rounded-xl bg-emerald-500 px-6 py-3 font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Open the bot simulator →
            </Link>
            <a href="#how" className="rounded-xl border border-zinc-700 px-6 py-3 font-medium text-zinc-200 hover:border-zinc-500">
              How it works
            </a>
          </div>
        </div>
      </section>

      {/* How */}
      <section id="how" className="border-t border-zinc-800 bg-zinc-900/30">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-3xl font-bold tracking-tight">How it works</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-2">
            {steps.map((s) => (
              <div key={s.n} className="rounded-2xl border border-zinc-800 bg-zinc-950 p-6">
                <div className="text-sm font-mono text-emerald-400">{s.n}</div>
                <h3 className="mt-3 text-xl font-semibold">{s.title}</h3>
                <p className="mt-3 text-zinc-400 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Risk */}
      <section className="border-t border-zinc-800">
        <div className="mx-auto max-w-3xl px-6 py-16">
          <h2 className="text-3xl font-bold tracking-tight">⚠️ The honest part</h2>
          <div className="mt-6 space-y-4 text-zinc-400 leading-relaxed">
            <p>
              <strong className="text-zinc-200">Trading involves substantial risk of loss.</strong>{" "}
              No strategy — human or automated — guarantees profit, and anyone promising otherwise
              is not telling the truth. TradePilot is a tool, not financial advice.
            </p>
            <p>
              What the tool <em>does</em> give you: discipline that never sleeps. Every trade gets a
              stop-loss. Every day gets a loss limit. One command (<code className="rounded bg-zinc-800 px-1.5 py-0.5 text-emerald-300">/panic</code>)
              flattens everything. Your API keys are AES-256 encrypted and trade-scoped — the bot
              can never withdraw a single coin.
            </p>
            <p>
              Test in paper mode as long as you want. If a strategy can&apos;t survive months of
              virtual trading, it has no business touching real money.
            </p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-zinc-800 bg-zinc-900/30">
        <div className="mx-auto max-w-3xl px-6 py-16 text-center">
          <h2 className="text-3xl font-bold tracking-tight">Ready to test-drive it?</h2>
          <p className="mt-3 text-zinc-400">The simulator runs the real bot engine. Virtual $10,000 included.</p>
          <Link
            href="/simulator"
            className="mt-8 inline-block rounded-xl bg-emerald-500 px-8 py-4 font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Open the simulator →
          </Link>
        </div>
      </section>

      <footer className="border-t border-zinc-800">
        <div className="mx-auto max-w-6xl px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-600">
          <p>© 2026 TradePilot — automated trading tools with real safety rails.</p>
          <p>Not financial advice. Trading involves risk of loss. No profit is guaranteed.</p>
        </div>
      </footer>
    </main>
  );
}
