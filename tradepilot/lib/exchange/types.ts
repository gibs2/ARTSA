// Exchange abstraction. "paper" is fully simulated (safe by default);
// "binance" (crypto) and "deriv" (synthetic indices) are live connectors.

export type Side = "buy" | "sell";

export interface Position {
  id: string;
  symbol: string;
  side: Side;
  qty: number; // units of the instrument
  notional: number; // qty * entry (in quote currency)
  entry: number;
  sl?: number;
  tp?: number;
  openedAt: number;
}

export interface OrderResult {
  ok: boolean;
  error?: string;
  position?: Position;
  raw?: unknown;
}

export interface CloseResult {
  ok: boolean;
  pnl?: number;
  error?: string;
}

export interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
  time: number;
}

export interface Exchange {
  readonly name: string;
  readonly live: boolean;
  getEquity(): Promise<number>;
  getPositions(): Promise<Position[]>;
  /** Market order with optional stop-loss / take-profit prices. */
  marketOrder(symbol: string, side: Side, notional: number, sl?: number, tp?: number): Promise<OrderResult>;
  closePosition(id: string): Promise<CloseResult>;
  closeAll(): Promise<{ closed: number; pnl: number }>;
  getPrice(symbol: string): Promise<number>;
  getCandles(symbol: string, limit: number): Promise<Candle[]>;
}
