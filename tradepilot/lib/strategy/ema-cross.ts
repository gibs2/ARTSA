// EMA-cross momentum strategy — the automatic trader.
// Signal: fast EMA(9) crosses slow EMA(21), confirmed by RSI(14) not overbought/
// oversold. Every signal passes through the risk manager before execution.
import type { Candle, Exchange } from "../exchange/types";
import type { StoredUser } from "../store";
import { checkOrder, defaultStops } from "./risk";

function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[0] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function rsi(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gain = 0;
  let loss = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gain += diff;
    else loss -= diff;
  }
  if (loss === 0) return 100;
  const rs = gain / loss;
  return 100 - 100 / (1 + rs);
}

export interface StrategyContext {
  exchange: Exchange;
  user: StoredUser;
}

export interface StrategyTick {
  symbol: string;
  action: "entered" | "skipped" | "signal" | "none";
  detail: string;
}

export async function runEmaCross(ctx: StrategyContext): Promise<StrategyTick[]> {
  const { exchange, user } = ctx;
  const out: StrategyTick[] = [];
  const positions = await exchange.getPositions();
  const openSymbols = new Set(positions.map((p) => p.symbol));
  const equity = await exchange.getEquity();
  // Paper daily PnL is available; live connectors report 0 (conservative: limits still apply via openPositions/maxNotional).
  const dailyPnl = "dailyPnl" in exchange ? (exchange as unknown as { dailyPnl: () => number }).dailyPnl() : 0;

  for (const symbol of user.risk.strategySymbols) {
    const candles: Candle[] = await exchange.getCandles(symbol, 60);
    if (candles.length < 30) {
      out.push({ symbol, action: "skipped", detail: "not enough history" });
      continue;
    }
    const closes = candles.map((c) => c.close);
    const fast = ema(closes, 9);
    const slow = ema(closes, 21);
    const n = closes.length - 1;
    const crossedUp = fast[n - 1] <= slow[n - 1] && fast[n] > slow[n];
    const crossedDown = fast[n - 1] >= slow[n - 1] && fast[n] < slow[n];
    const r = rsi(closes);

    if (openSymbols.has(symbol)) {
      out.push({ symbol, action: "none", detail: "position already open" });
      continue;
    }

    let side: "buy" | "sell" | null = null;
    if (crossedUp && r < 70) side = "buy";
    if (crossedDown && r > 30) side = "sell";

    if (!side) {
      out.push({ symbol, action: "none", detail: `no crossover (EMA9 ${fast[n].toFixed(2)} vs EMA21 ${slow[n].toFixed(2)}, RSI ${r.toFixed(0)})` });
      continue;
    }

    const price = closes[n];
    const notional = (user.risk.sizePct / 100) * equity;
    const { sl, tp } = defaultStops(user.risk, symbol, side, price);
    const check = checkOrder(user.risk, {
      equity,
      openPositions: positions.length,
      dailyPnl,
      notional,
      slProvided: true,
    });
    if (!check.ok) {
      out.push({ symbol, action: "skipped", detail: `signal ${side} blocked by risk manager: ${check.reason}` });
      continue;
    }

    const res = await exchange.marketOrder(symbol, side, notional, sl, tp);
    if (res.ok && res.position) {
      positions.push(res.position);
      out.push({
        symbol,
        action: "entered",
        detail: `${side.toUpperCase()} $${notional.toFixed(0)} @ ${price.toFixed(2)} (SL ${sl}, TP ${tp})`,
      });
    } else {
      out.push({ symbol, action: "skipped", detail: `order failed: ${res.error}` });
    }
  }
  return out;
}
