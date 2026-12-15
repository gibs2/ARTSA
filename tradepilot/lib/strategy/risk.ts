// Risk manager — every order (manual or automatic) passes through this.
// Non-negotiable safety rails: position sizing, max concurrent positions,
// daily loss limit (hard halt), mandatory stop-loss.
import type { StoredUser } from "../store";

export interface RiskCheck {
  ok: boolean;
  reason?: string;
}

export function checkOrder(
  risk: StoredUser["risk"],
  args: { equity: number; openPositions: number; dailyPnl: number; notional: number; slProvided: boolean }
): RiskCheck {
  if (risk.halted) {
    return { ok: false, reason: "Trading is HALTED (kill switch active). Send /risk resume to re-enable." };
  }
  if (args.openPositions >= risk.maxPositions) {
    return { ok: false, reason: `Max open positions reached (${risk.maxPositions}). Close one first or raise /risk maxpos.` };
  }
  const dailyLimit = (risk.dailyLossPct / 100) * args.equity;
  if (args.dailyPnl <= -dailyLimit) {
    return {
      ok: false,
      reason: `DAILY LOSS LIMIT hit (${risk.dailyLossPct}% = $${dailyLimit.toFixed(2)}). Trading halted for safety until /risk resume.`,
    };
  }
  const maxNotional = (risk.sizePct / 100) * args.equity;
  if (args.notional > maxNotional) {
    return {
      ok: false,
      reason: `Order size $${args.notional.toFixed(2)} exceeds the ${risk.sizePct}% per-trade limit ($${maxNotional.toFixed(2)}). Use /risk size <pct> to adjust.`,
    };
  }
  if (!args.slProvided) {
    return { ok: false, reason: "A stop-loss is mandatory on every trade (auto-applied by strategies; pass [sl] manually with /trade)." };
  }
  return { ok: true };
}

/** Default SL/TP prices derived from risk config when the caller doesn't set them. */
export function defaultStops(risk: StoredUser["risk"], symbol: string, side: "buy" | "sell", price: number): { sl: number; tp: number } {
  const sl = side === "buy" ? price * (1 - risk.slPct / 100) : price * (1 + risk.slPct / 100);
  const tp = side === "buy" ? price * (1 + risk.tpPct / 100) : price * (1 - risk.tpPct / 100);
  return { sl: round(sl), tp: round(tp) };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
