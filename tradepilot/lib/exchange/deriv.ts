// Deriv live connector (synthetic/volatility indices: Boom, Crash, Volatility).
// Uses Deriv's WebSocket API with the user's own API token (read + trade scope).
// NOTE: live calls require normal internet (Vercel / VPS / local machine).
import type { Candle, CloseResult, Exchange, OrderResult, Position, Side } from "./types";

const WS_URL = "wss://ws.derivws.com/websockets/v3?app_id=1089";

const SYMBOL_MAP: Record<string, string> = {
  BOOM1000: "BOOM1000",
  CRASH1000: "CRASH1000",
  VOL75: "R_75",
  VOL100: "R_100",
};

export class DerivExchange implements Exchange {
  readonly name = "deriv";
  readonly live = true;
  private token: string;
  private ws: WebSocket | null = null;
  private reqId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private ticks: Record<string, number> = {};
  private positions: Position[] = [];
  private seq = 1;

  constructor(apiToken: string) {
    this.token = apiToken;
  }

  private async connect(): Promise<void> {
    if (this.ws) return;
    this.ws = new WebSocket(WS_URL);
    await new Promise<void>((resolve, reject) => {
      this.ws!.onopen = () => resolve();
      this.ws!.onerror = () => reject(new Error("Deriv WebSocket connection failed"));
    });
    this.ws.onmessage = (ev) => {
      const data = JSON.parse(String(ev.data));
      if (data.req_id && this.pending.has(data.req_id)) {
        const p = this.pending.get(data.req_id)!;
        this.pending.delete(data.req_id);
        if (data.error) p.reject(new Error(data.error.message ?? "Deriv API error"));
        else p.resolve(data);
      }
      if (data.msg_type === "tick" && data.tick) this.ticks[data.tick.symbol] = data.tick.quote;
    };
    await this.send({ authorize: this.token });
  }

  private send(payload: Record<string, unknown>): Promise<any> {
    const req_id = this.reqId++;
    return new Promise((resolve, reject) => {
      this.pending.set(req_id, { resolve, reject });
      this.ws!.send(JSON.stringify({ ...payload, req_id }));
      setTimeout(() => {
        if (this.pending.has(req_id)) {
          this.pending.delete(req_id);
          reject(new Error("Deriv API timeout"));
        }
      }, 15000);
    });
  }

  async getPrice(symbol: string): Promise<number> {
    await this.connect();
    const dSymbol = SYMBOL_MAP[symbol] ?? symbol;
    if (this.ticks[dSymbol] === undefined) {
      await this.send({ ticks: dSymbol, subscribe: 1 });
      await new Promise((r) => setTimeout(r, 800));
    }
    return this.ticks[dSymbol] ?? 0;
  }

  async getCandles(symbol: string, limit: number): Promise<Candle[]> {
    await this.connect();
    const dSymbol = SYMBOL_MAP[symbol] ?? symbol;
    const r = await this.send({
      ticks_history: dSymbol,
      count: limit,
      end: "latest",
      style: "candles",
      granularity: 60,
    });
    const candles = r.candles ?? [];
    return candles.map((c: any) => ({
      time: c.epoch * 1000,
      open: parseFloat(c.open),
      high: parseFloat(c.high),
      low: parseFloat(c.low),
      close: parseFloat(c.close),
    }));
  }

  async getEquity(): Promise<number> {
    await this.connect();
    const r = await this.send({ balance: 1, subscribe: 0 });
    return parseFloat(r.balance?.balance ?? "0");
  }

  async getPositions(): Promise<Position[]> {
    return [...this.positions];
  }

  async marketOrder(symbol: string, side: Side, notional: number, sl?: number, tp?: number): Promise<OrderResult> {
    try {
      await this.connect();
      const price = await this.getPrice(symbol);
      const dSymbol = SYMBOL_MAP[symbol] ?? symbol;
      // Deriv contract flow: proposal → buy. CALL = rise, PUT = fall.
      const proposal = await this.send({
        proposal: 1,
        amount: notional.toFixed(2),
        basis: "stake",
        contract_type: side === "buy" ? "CALL" : "PUT",
        currency: "USD",
        duration: 5,
        duration_unit: "t",
        symbol: dSymbol,
      });
      const buy = await this.send({ buy: proposal.proposal.id, price: proposal.proposal.ask_price });
      const pos: Position = {
        id: String(buy.buy?.contract_id ?? this.seq++),
        symbol,
        side,
        qty: notional / price,
        notional,
        entry: price,
        sl,
        tp,
        openedAt: Date.now(),
      };
      this.positions.push(pos);
      return { ok: true, position: pos, raw: buy };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Deriv order failed" };
    }
  }

  async closePosition(id: string): Promise<CloseResult> {
    try {
      await this.connect();
      const r = await this.send({ sell: id, price: 0 });
      this.positions = this.positions.filter((p) => p.id !== id);
      return { ok: true, pnl: parseFloat(r.sell?.profit ?? "0") };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Deriv close failed" };
    }
  }

  async closeAll(): Promise<{ closed: number; pnl: number }> {
    let closed = 0;
    let pnl = 0;
    for (const p of [...this.positions]) {
      const r = await this.closePosition(p.id);
      if (r.ok) {
        closed++;
        pnl += r.pnl ?? 0;
      }
    }
    return { closed, pnl };
  }
}
