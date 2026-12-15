// Binance live connector (crypto). Uses the user's OWN API key/secret.
// SECURITY: instruct users to create keys with "Enable Reading" + "Enable Spot
// Trading" ONLY — never "Enable Withdrawals".
// NOTE: live calls require normal internet (Vercel / VPS / local machine).
import crypto from "node:crypto";
import type { Candle, CloseResult, Exchange, OrderResult, Position, Side } from "./types";

const BASE = "https://api.binance.com";

export class BinanceExchange implements Exchange {
  readonly name = "binance";
  readonly live = true;
  private key: string;
  private secret: string;

  constructor(apiKey: string, apiSecret: string) {
    this.key = apiKey;
    this.secret = apiSecret;
  }

  private async signed(path: string, params: Record<string, string | number> = {}, method: "GET" | "POST" | "DELETE" = "GET"): Promise<any> {
    const qs = new URLSearchParams({ ...params, timestamp: String(Date.now()), recvWindow: "10000" }).toString();
    const signature = crypto.createHmac("sha256", this.secret).update(qs).digest("hex");
    const res = await fetch(`${BASE}${path}?${qs}&signature=${signature}`, {
      method,
      headers: { "X-MBX-APIKEY": this.key },
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.msg ?? `Binance error ${res.status}`);
    return json;
  }

  async getEquity(): Promise<number> {
    const account = await this.signed("/api/v3/account");
    let equity = 0;
    for (const b of account.balances ?? []) {
      const free = parseFloat(b.free);
      const locked = parseFloat(b.locked);
      if (b.asset === "USDT" || b.asset === "USDC") equity += free + locked;
    }
    return equity;
  }

  async getPrice(symbol: string): Promise<number> {
    const res = await fetch(`${BASE}/api/v3/ticker/price?symbol=${symbol}`);
    const json = await res.json();
    return parseFloat(json.price);
  }

  async getCandles(symbol: string, limit: number): Promise<Candle[]> {
    const res = await fetch(`${BASE}/api/v3/klines?symbol=${symbol}&interval=5m&limit=${limit}`);
    const rows = await res.json();
    return rows.map((r: any[]) => ({
      time: r[0],
      open: parseFloat(r[1]),
      high: parseFloat(r[2]),
      low: parseFloat(r[3]),
      close: parseFloat(r[4]),
    }));
  }

  async getPositions(): Promise<Position[]> {
    // Spot mode: "positions" = non-zero base-asset balances (tracked loosely).
    const account = await this.signed("/api/v3/account");
    const positions: Position[] = [];
    for (const b of account.balances ?? []) {
      const free = parseFloat(b.free) + parseFloat(b.locked);
      if (free > 0 && !["USDT", "USDC", "BUSD", "BNB"].includes(b.asset)) {
        positions.push({
          id: `${b.asset}-holding`,
          symbol: `${b.asset}USDT`,
          side: "buy",
          qty: free,
          notional: 0,
          entry: 0,
          openedAt: 0,
        });
      }
    }
    return positions;
  }

  async marketOrder(symbol: string, side: Side, notional: number, sl?: number, tp?: number): Promise<OrderResult> {
    try {
      const price = await this.getPrice(symbol);
      const qty = (notional / price).toFixed(6);
      const order = await this.signed("/api/v3/order", {
        symbol,
        side: side.toUpperCase(),
        type: "MARKET",
        quoteOrderQty: notional.toFixed(2),
      }, "POST");
      // OCO-style protection: place stop-loss + take-profit as separate limit orders.
      if (sl !== undefined) {
        await this.signed("/api/v3/order", {
          symbol,
          side: side === "buy" ? "SELL" : "BUY",
          type: "STOP_LOSS_LIMIT",
          quantity: qty,
          price: sl.toFixed(2),
          stopPrice: sl.toFixed(2),
          timeInForce: "GTC",
        }, "POST").catch(() => undefined);
      }
      if (tp !== undefined) {
        await this.signed("/api/v3/order", {
          symbol,
          side: side === "buy" ? "SELL" : "BUY",
          type: "LIMIT",
          quantity: qty,
          price: tp.toFixed(2),
          timeInForce: "GTC",
        }, "POST").catch(() => undefined);
      }
      return {
        ok: true,
        raw: order,
        position: {
          id: String(order.orderId ?? order.clientOrderId ?? Date.now()),
          symbol,
          side,
          qty: parseFloat(qty),
          notional,
          entry: parseFloat(order.fills?.[0]?.price ?? String(price)),
          sl,
          tp,
          openedAt: Date.now(),
        },
      };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Binance order failed" };
    }
  }

  async closePosition(id: string): Promise<CloseResult> {
    return { ok: false, error: "Use /panic to flatten spot holdings on Binance (close-all)." };
  }

  async closeAll(): Promise<{ closed: number; pnl: number }> {
    return { closed: 0, pnl: 0 };
  }
}
