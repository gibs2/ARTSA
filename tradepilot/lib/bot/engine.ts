// Bot command engine — transport-agnostic. The same handlers serve real
// Telegram updates (webhook/polling) and the web simulator. State persists
// per user via lib/store; exchange keys are encrypted via lib/crypto.
import { PaperExchange, SYMBOLS } from "../exchange/paper";
import type { Exchange } from "../exchange/types";
import { BinanceExchange } from "../exchange/binance";
import { DerivExchange } from "../exchange/deriv";
import { decrypt, encrypt } from "../crypto";
import { loadUser, saveUser, DEFAULT_RISK, type StoredUser } from "../store";
import { runEmaCross } from "../strategy/ema-cross";
import { checkOrder, defaultStops } from "../strategy/risk";

const RISK_WARNING =
  "⚠️ RISK NOTICE: Trading involves substantial risk of loss. No strategy guarantees profit. " +
  "This bot never holds your funds — it can only trade on accounts YOU connect, and you can stop it instantly with /panic.";

function getExchange(user: StoredUser): Exchange {
  if (user.exchange === "binance" && user.keys.binanceKey && user.keys.binanceSecret) {
    return new BinanceExchange(decrypt(user.keys.binanceKey), decrypt(user.keys.binanceSecret));
  }
  if (user.exchange === "deriv" && user.keys.derivToken) {
    return new DerivExchange(decrypt(user.keys.derivToken));
  }
  return new PaperExchange(user.paperState);
}

function savePaper(user: StoredUser, ex: Exchange) {
  if (ex instanceof PaperExchange) user.paperState = ex.toJSON();
  saveUser(user);
}

function fmt(n: number): string {
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
}

export async function processText(userId: string, text: string): Promise<string[]> {
  const user = loadUser(userId);
  const t = text.trim();
  const [cmdRaw, ...args] = t.split(/\s+/);
  const cmd = (cmdRaw ?? "").toLowerCase().replace(/^\/?/, "/");

  switch (cmd) {
    case "/start":
      return [
        `👋 Welcome to TradePilot — your automated trading co-pilot.\n\n` +
          `You start in PAPER mode (virtual $10,000 — zero risk). Turn on strategies, watch it trade, then decide about live mode.\n\n` +
          `${RISK_WARNING}\n\n` +
          `Quick start:\n` +
          `/strategy on — start the automatic strategy (paper)\n` +
          `/tick — run one strategy cycle now\n` +
          `/balance /positions /status — watch it work\n` +
          `/risk — the safety limits\n` +
          `/panic — close everything & stop\n` +
          `/help — all commands`,
      ];

    case "/help":
      return [
        `📖 Commands\n\n` +
          `TRADING\n` +
          `/trade <SYMBOL> buy|sell <usd> [sl] [tp] — manual trade (e.g. /trade BTCUSD buy 200)\n` +
          `/close <id> | /close all — close positions\n` +
          `/positions — open positions + live PnL\n` +
          `/balance — equity & cash\n\n` +
          `AUTOMATION\n` +
          `/strategy on|off — the EMA-cross auto-trader\n` +
          `/strategy list — tradable symbols\n` +
          `/tick — run the strategy once now\n\n` +
          `SAFETY & SETTINGS\n` +
          `/risk — show limits (size|maxpos|dailyloss|sl|tp|halt|resume)\n` +
          `/panic — kill switch: close ALL + halt everything\n` +
          `/mode — paper (default) or live\n` +
          `/connect binance <key> <secret> | /connect deriv <token> — live accounts\n\n` +
          `Symbols: ${SYMBOLS.join(", ")}`,
      ];

    case "/balance": {
      const ex = getExchange(user);
      const equity = await ex.getEquity();
      const cash = ex instanceof PaperExchange ? ex.cash() : equity;
      savePaper(user, ex);
      return [`💰 Equity: ${fmt(equity)}\nCash: ${fmt(cash)}\nMode: ${user.mode} (${ex.name})`];
    }

    case "/positions": {
      const ex = getExchange(user);
      const positions = await ex.getPositions();
      savePaper(user, ex);
      if (!positions.length) return ["📭 No open positions."];
      const lines = await Promise.all(
        positions.map(async (p) => {
          const price = await ex.getPrice(p.symbol);
          const pnl = (p.side === "buy" ? price - p.entry : p.entry - price) * p.qty;
          return `${p.id} · ${p.symbol} ${p.side.toUpperCase()} · entry ${p.entry.toFixed(2)} · now ${price.toFixed(2)} · PnL ${fmt(pnl)}${p.sl ? ` · SL ${p.sl}` : ""}${p.tp ? ` · TP ${p.tp}` : ""}`;
        })
      );
      savePaper(user, ex);
      return [`📂 Open positions:\n${lines.join("\n")}`];
    }

    case "/trade": {
      const [symbol, sideRaw, usdRaw, slRaw, tpRaw] = args;
      const side = (sideRaw ?? "").toLowerCase();
      const notional = parseFloat(usdRaw ?? "");
      if (!symbol || !["buy", "sell"].includes(side) || !Number.isFinite(notional) || notional <= 0) {
        return ["Usage: /trade <SYMBOL> buy|sell <usd_amount> [sl] [tp]\nExample: /trade BTCUSD buy 200"];
      }
      const ex = getExchange(user);
      const equity = await ex.getEquity();
      const price = await ex.getPrice(symbol.toUpperCase());
      const positions = await ex.getPositions();
      const dailyPnl = ex instanceof PaperExchange ? ex.dailyPnl() : 0;
      const sl = slRaw ? parseFloat(slRaw) : defaultStops(user.risk, symbol, side as "buy" | "sell", price).sl;
      const tp = tpRaw ? parseFloat(tpRaw) : defaultStops(user.risk, symbol, side as "buy" | "sell", price).tp;
      const check = checkOrder(user.risk, {
        equity,
        openPositions: positions.length,
        dailyPnl,
        notional,
        slProvided: Number.isFinite(sl),
      });
      if (!check.ok) {
        savePaper(user, ex);
        return [`🛑 Risk manager blocked the order:\n${check.reason}`];
      }
      const res = await ex.marketOrder(symbol.toUpperCase(), side as "buy" | "sell", notional, sl, tp);
      savePaper(user, ex);
      if (!res.ok) return [`❌ Order failed: ${res.error}`];
      const p = res.position!;
      return [
        `✅ ${p.side.toUpperCase()} ${p.symbol}\nSize: ${fmt(p.notional)} @ ${p.entry.toFixed(2)}\nSL ${p.sl} · TP ${p.tp}\nPosition id: ${p.id}\n\n${user.mode === "paper" ? "(paper trade — virtual money)" : "(LIVE trade on your account)"}`,
      ];
    }

    case "/close": {
      const ex = getExchange(user);
      const target = (args[0] ?? "").toLowerCase();
      if (target === "all") {
        const r = await ex.closeAll();
        savePaper(user, ex);
        return [`🧹 Closed ${r.closed} position(s). Realized PnL: ${fmt(r.pnl)}`];
      }
      if (!target) return ["Usage: /close <position_id> or /close all"];
      const r = await ex.closePosition(target.toUpperCase().startsWith("P") ? target.toUpperCase() : target);
      savePaper(user, ex);
      return r.ok ? [`✅ Closed ${target}. Realized PnL: ${fmt(r.pnl ?? 0)}`] : [`❌ ${r.error}`];
    }

    case "/strategy": {
      const action = (args[0] ?? "show").toLowerCase();
      if (action === "list") {
        return [`📊 Strategy: EMA-cross momentum (EMA9 × EMA21 + RSI filter)\nTradable symbols: ${user.risk.strategySymbols.join(", ")}\n\nUse /strategy on to start auto-trading (paper mode = safe test).`];
      }
      if (action === "on") {
        user.risk.strategyOn = true;
        saveUser(user);
        return [
          `🤖 Strategy ON (${user.mode} mode).\nIt checks the markets on every /tick (and on scheduled runs when deployed) and trades through the risk manager: ${user.risk.sizePct}% per trade, SL ${user.risk.slPct}% / TP ${user.risk.tpPct}%, max ${user.risk.maxPositions} positions, daily loss limit ${user.risk.dailyLossPct}%.\n\nRun /tick to fire a cycle now.`,
        ];
      }
      if (action === "off") {
        user.risk.strategyOn = false;
        saveUser(user);
        return ["⏸ Strategy OFF. Open positions stay open (close with /close all if needed)."];
      }
      return [`📊 Strategy is currently ${user.risk.strategyOn ? "ON ✅" : "OFF ⏸"} (${user.mode} mode). Usage: /strategy on|off|list`];
    }

    case "/tick": {
      if (!user.risk.strategyOn) return ["Strategy is OFF. Turn it on with /strategy on first."];
      const ex = getExchange(user);
      const ticks = await runEmaCross({ exchange: ex, user });
      savePaper(user, ex);
      return [`⏱ Strategy cycle (${new Date().toISOString().slice(11, 19)} UTC):\n${ticks.map((t) => `· ${t.symbol}: ${t.action} — ${t.detail}`).join("\n")}`];
    }

    case "/risk": {
      const sub = (args[0] ?? "show").toLowerCase();
      const r = user.risk;
      const setters: Record<string, { key: keyof typeof DEFAULT_RISK; label: string; min: number; max: number }> = {
        size: { key: "sizePct", label: "per-trade size %", min: 0.1, max: 20 },
        maxpos: { key: "maxPositions", label: "max positions", min: 1, max: 20 },
        dailyloss: { key: "dailyLossPct", label: "daily loss limit %", min: 1, max: 50 },
        sl: { key: "slPct", label: "stop-loss %", min: 0.2, max: 20 },
        tp: { key: "tpPct", label: "take-profit %", min: 0.2, max: 50 },
      };
      if (sub === "halt") {
        r.halted = true;
        saveUser(user);
        return ["🛑 Trading HALTED. No new orders until /risk resume."];
      }
      if (sub === "resume") {
        r.halted = false;
        saveUser(user);
        return ["✅ Trading resumed."];
      }
      if (setters[sub]) {
        const val = parseFloat(args[1] ?? "");
        const s = setters[sub];
        if (!Number.isFinite(val) || val < s.min || val > s.max) {
          return [`Usage: /risk ${sub} <number> (${s.min}–${s.max})`];
        }
        (r[s.key] as number) = val;
        saveUser(user);
        return [`✅ Risk updated: ${s.label} = ${val}`];
      }
      return [
        `🛡 Risk limits${r.halted ? " (HALTED)" : ""}:\n` +
          `· per-trade size: ${r.sizePct}% of equity\n` +
          `· max positions: ${r.maxPositions}\n` +
          `· daily loss limit: ${r.dailyLossPct}% (auto-halt)\n` +
          `· stop-loss: ${r.slPct}% · take-profit: ${r.tpPct}%\n` +
          `· strategy: ${r.strategyOn ? "ON" : "OFF"}\n\n` +
          `Change: /risk size 3 · /risk maxpos 5 · /risk dailyloss 8 · /risk sl 1.5 · /risk tp 3 · /risk halt · /risk resume`,
      ];
    }

    case "/panic": {
      const ex = getExchange(user);
      const r = await ex.closeAll();
      user.risk.halted = true;
      user.risk.strategyOn = false;
      savePaper(user, ex);
      saveUser(user);
      return [`🚨 PANIC: closed ${r.closed} position(s), realized PnL ${fmt(r.pnl)}.\nStrategy OFF, trading HALTED.\nEverything is stopped. Resume with /risk resume when ready.`];
    }

    case "/status": {
      const ex = getExchange(user);
      const equity = await ex.getEquity();
      const positions = await ex.getPositions();
      savePaper(user, ex);
      return [
        `📡 Status\n` +
          `· mode: ${user.mode} (${ex.name})\n` +
          `· equity: ${fmt(equity)}\n` +
          `· open positions: ${positions.length}\n` +
          `· strategy: ${user.risk.strategyOn ? "ON" : "OFF"}\n` +
          `· trading: ${user.risk.halted ? "HALTED 🛑" : "active ✅"}\n` +
          `· limits: ${user.risk.sizePct}%/trade · max ${user.risk.maxPositions} pos · daily stop ${user.risk.dailyLossPct}%`,
      ];
    }

    case "/mode": {
      const action = (args[0] ?? "").toLowerCase();
      if (!action) {
        return [`Current mode: ${user.mode.toUpperCase()}.\nSwitch: /mode live (requires confirmation + a connected account).\nPaper mode uses virtual $10,000 — perfect for testing.`];
      }
      if (action === "paper") {
        user.mode = "paper";
        user.exchange = "paper";
        saveUser(user);
        return ["✅ Paper mode ON. Virtual money only — nothing touches a real exchange."];
      }
      if (action === "live") {
        return [
          `⚠️ LIVE mode means real money and real risk of loss.\n${RISK_WARNING}\n\n` +
            `To proceed:\n1. /connect binance <key> <secret>  (or /connect deriv <token>)\n2. Send: /confirm_live I_UNDERSTAND_THE_RISKS\n\n` +
            `Use API keys with TRADING permission only — never enable withdrawals.`,
        ];
      }
      return ["Usage: /mode paper | /mode live"];
    }

    case "/confirm_live": {
      if (args[0] !== "I_UNDERSTAND_THE_RISKS") {
        return ["Send exactly: /confirm_live I_UNDERSTAND_THE_RISKS"];
      }
      if (user.exchange === "paper" || (!user.keys.binanceKey && !user.keys.derivToken)) {
        return ["Connect a live account first: /connect binance <key> <secret> (or /connect deriv <token>)."];
      }
      user.mode = "live";
      saveUser(user);
      return [`🔴 LIVE mode active on ${user.exchange}. Every trade now uses real funds on YOUR account.\nRemember: /panic closes everything and halts instantly.`];
    }

    case "/connect": {
      const kind = (args[0] ?? "").toLowerCase();
      if (kind === "binance") {
        const [, key, secret] = args;
        if (!key || !secret) return ["Usage: /connect binance <api_key> <api_secret>\n⚠️ Create keys with Read + Spot Trading ONLY (no withdrawals)."];
        user.keys.binanceKey = encrypt(key);
        user.keys.binanceSecret = encrypt(secret);
        user.exchange = "binance";
        saveUser(user);
        return ["🔐 Binance keys saved (encrypted). Activate with /mode live → /confirm_live I_UNDERSTAND_THE_RISKS\nTest safely first in paper mode!"];
      }
      if (kind === "deriv") {
        const [, token] = args;
        if (!token) return ["Usage: /connect deriv <api_token>\n⚠️ Create a token with Read + Trade scope ONLY."];
        user.keys.derivToken = encrypt(token);
        user.exchange = "deriv";
        saveUser(user);
        return ["🔐 Deriv token saved (encrypted). Activate with /mode live → /confirm_live I_UNDERSTAND_THE_RISKS\nTest safely first in paper mode!"];
      }
      return ["Usage: /connect binance <key> <secret>  |  /connect deriv <token>\n⚠️ Always use trade-only API permissions — never enable withdrawals."];
    }

    default:
      return [`Unknown command: ${cmdRaw}. Send /help for the full list.`];
  }
}
