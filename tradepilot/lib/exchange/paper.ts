// Paper exchange — a fully simulated market with virtual money.
// This is the DEFAULT mode: nothing here ever touches a real exchange.
import type { Candle, CloseResult, Exchange, OrderResult, Position, Side } from "./types";

interface InstrumentCfg {
  start: number;
  vol: number; // per-step volatility
  drift: number; // per-step drift
  desc: string;
}

export const INSTRUMENTS: Record<string, InstrumentCfg> = {
  BTCUSD: { start: 68000, vol: 0.0035, drift: 0.0002, desc: "Bitcoin (crypto)" },
  ETHUSD: { start: 3500, vol: 0.005, drift: 0.0001, desc: "Ethereum (crypto)" },
  SOLUSD: { start: 165, vol: 0.006, drift: 0.0002, desc: "Solana (crypto)" },
  BOOM1000: { start: 9500, vol: 0.0025, drift: 0.0003, desc: "Boom 1000 index (synthetic)" },
  CRASH1000: { start: 6200, vol: 0.0025, drift: -0.0002, desc: "Crash 1000 index (synthetic)" },
  VOL75: { start: 420000, vol: 0.004, drift: 0.0002, desc: "Volatility 75 index (synthetic)" },
};

export const SYMBOLS = Object.keys(INSTRUMENTS);

interface PaperState {
  balance: number;
  startBalance: number;
  positions: Position[];
  candles: Record<string, Candle[]>;
  day: string;
  dayStartEquity: number;
  realizedToday: number;
  seq: number;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function seedState(): PaperState {
  const candles: Record<string, Candle[]> = {};
  const now = Date.now();
  for (const [sym, cfg] of Object.entries(INSTRUMENTS)) {
    const arr: Candle[] = [];
    let price = cfg.start;
    for (let i = 200; i > 0; i--) {
      const open = price;
      price = price * (1 + cfg.drift + (Math.random() - 0.5) * cfg.vol * 2);
      arr.push({ open, high: Math.max(open, price), low: Math.min(open, price), close: price, time: now - i * 60_000 });
    }
    candles[sym] = arr;
  }
  return {
    balance: 10_000,
    startBalance: 10_000,
    positions: [],
    candles,
    day: today(),
    dayStartEquity: 10_000,
    realizedToday: 0,
    seq: 1,
  };
}

export class PaperExchange implements Exchange {
  readonly name = "paper";
  readonly live = false;
  private s: PaperState;

  constructor(saved?: unknown) {
    this.s = saved && typeof saved === "object" ? (saved as PaperState) : seedState();
    this.rollDay();
  }

  toJSON(): PaperState {
    return this.s;
  }

  private rollDay() {
    const d = today();
    if (this.s.day !== d) {
      this.s.day = d;
      this.s.dayStartEquity = this.s.balance + this.unrealized();
      this.s.realizedToday = 0;
    }
  }

  /** Advance the simulated market one step: new candle tick + SL/TP evaluation. */
  private tick(symbol: string) {
    const cfg = INSTRUMENTS[symbol];
    if (!cfg) return;
    const arr = this.s.candles[symbol] ?? (this.s.candles[symbol] = []);
    const last = arr[arr.length - 1];
    const open = last.close;
    const close = open * (1 + cfg.drift + (Math.random() - 0.5) * cfg.vol * 2);
    arr.push({ open, high: Math.max(open, close), low: Math.min(open, close), close, time: Date.now() });
    if (arr.length > 400) arr.splice(0, arr.length - 400);
    this.checkStops(symbol, close);
  }

  private checkStops(symbol: string, price: number) {
    for (const p of [...this.s.positions]) {
      if (p.symbol !== symbol) continue;
      const hitSl = p.sl !== undefined && (p.side === "buy" ? price <= p.sl : price >= p.sl);
      const hitTp = p.tp !== undefined && (p.side === "buy" ? price >= p.tp : price <= p.tp);
      if (hitSl || hitTp) this.settle(p, price);
    }
  }

  private settle(p: Position, price: number) {
    const pnl = (p.side === "buy" ? price - p.entry : p.entry - price) * p.qty;
    this.s.balance += pnl;
    this.s.realizedToday += pnl;
    this.s.positions = this.s.positions.filter((x) => x.id !== p.id);
  }

  private unrealized(): number {
    let u = 0;
    for (const p of this.s.positions) {
      const price = this.lastPrice(p.symbol);
      u += (p.side === "buy" ? price - p.entry : p.entry - price) * p.qty;
    }
    return u;
  }

  private lastPrice(symbol: string): number {
    const arr = this.s.candles[symbol];
    return arr && arr.length ? arr[arr.length - 1].close : 0;
  }

  async getEquity(): Promise<number> {
    this.rollDay();
    return this.s.balance + this.unrealized();
  }

  async getPositions(): Promise<Position[]> {
    return [...this.s.positions];
  }

  async getPrice(symbol: string): Promise<number> {
    this.tick(symbol);
    return this.lastPrice(symbol);
  }

  async getCandles(symbol: string, limit: number): Promise<Candle[]> {
    this.tick(symbol);
    return (this.s.candles[symbol] ?? []).slice(-limit);
  }

  async marketOrder(symbol: string, side: Side, notional: number, sl?: number, tp?: number): Promise<OrderResult> {
    if (!INSTRUMENTS[symbol]) return { ok: false, error: `Unknown symbol ${symbol}. Try: ${SYMBOLS.join(", ")}` };
    this.tick(symbol);
    const price = this.lastPrice(symbol);
    if (notional > this.s.balance) {
      return { ok: false, error: `Not enough virtual cash: balance $${this.s.balance.toFixed(2)}, order $${notional.toFixed(2)}` };
    }
    const qty = notional / price;
    const pos: Position = {
      id: `P${this.s.seq++}`,
      symbol,
      side,
      qty,
      notional,
      entry: price,
      sl,
      tp,
      openedAt: Date.now(),
    };
    this.s.positions.push(pos);
    this.s.balance -= 0; // notional reserved conceptually; PnL settles on close
    return { ok: true, position: pos };
  }

  async closePosition(id: string): Promise<CloseResult> {
    const p = this.s.positions.find((x) => x.id === id);
    if (!p) return { ok: false, error: `No position ${id}` };
    this.tick(p.symbol);
    const price = this.lastPrice(p.symbol);
    const pnl = (p.side === "buy" ? price - p.entry : p.entry - price) * p.qty;
    this.settle(p, price);
    return { ok: true, pnl };
  }

  async closeAll(): Promise<{ closed: number; pnl: number }> {
    let closed = 0;
    let pnl = 0;
    for (const p of [...this.s.positions]) {
      const r = await this.closePosition(p.id);
      if (r.ok) {
        closed++;
        pnl += r.pnl ?? 0;
      }
    }
    return { closed, pnl };
  }

  dailyPnl(): number {
    this.rollDay();
    return this.s.realizedToday + (this.s.balance + this.unrealized() - this.s.dayStartEquity);
  }

  cash(): number {
    return this.s.balance;
  }
}
