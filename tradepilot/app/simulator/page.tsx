"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

interface Msg {
  role: "user" | "bot";
  text: string;
}

const QUICK = ["/start", "/strategy on", "/tick", "/balance", "/positions", "/trade BTCUSD buy 200", "/risk", "/panic"];

export default function SimulatorPage() {
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "bot",
      text: "👋 TradePilot simulator — the real bot engine, running in your browser session.\nEverything here uses virtual paper money. Type /start to begin.",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let id = localStorage.getItem("tp-session");
    if (!id) {
      id = crypto.randomUUID().slice(0, 12);
      localStorage.setItem("tp-session", id);
    }
    setSessionId(id);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setMessages((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/bot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sessionId, text }),
      });
      const data = await res.json();
      const replies: string[] = data.replies ?? [`Error: ${data.error ?? "unknown"}`];
      setMessages((m) => [...m, ...replies.map((r) => ({ role: "bot" as const, text: r }))]);
    } catch {
      setMessages((m) => [...m, { role: "bot", text: "Network error — try again." }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex h-screen w-full max-w-3xl flex-col px-4">
      <header className="flex items-center justify-between py-4">
        <div>
          <h1 className="text-lg font-bold tracking-tight">TradePilot — Bot Simulator</h1>
          <p className="text-xs text-zinc-500">Real bot engine · paper trading · session {sessionId || "…"}</p>
        </div>
        <Link href="/" className="text-sm text-zinc-400 hover:text-zinc-200">
          ← Home
        </Link>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.role === "user"
                  ? "rounded-br-md bg-emerald-600 text-white"
                  : "rounded-bl-md bg-zinc-800 text-zinc-100"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md bg-zinc-800 px-4 py-2.5 text-sm text-zinc-400">thinking…</div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK.map((q) => (
          <button
            key={q}
            onClick={() => send(q)}
            disabled={busy}
            className="rounded-full border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:border-emerald-500 hover:text-emerald-300 disabled:opacity-40"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="mt-3 mb-4 flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a command… e.g. /strategy on"
          className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm outline-none focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </main>
  );
}
