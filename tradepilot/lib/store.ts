// Simple JSON file persistence for users, risk settings, encrypted keys and
// paper-exchange state. One file per user under .data/ (git-ignored).
// For serverless production (Vercel) swap this for a Supabase adapter later —
// the interface is intentionally tiny.
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".data");

export interface StoredUser {
  id: string;
  mode: "paper" | "live";
  exchange: "paper" | "binance" | "deriv";
  /** Encrypted payloads (lib/crypto) — never stored in plaintext. */
  keys: { binanceKey?: string; binanceSecret?: string; derivToken?: string };
  risk: {
    sizePct: number;
    maxPositions: number;
    dailyLossPct: number;
    slPct: number;
    tpPct: number;
    strategyOn: boolean;
    strategySymbols: string[];
    halted: boolean;
  };
  paperState?: unknown;
  createdAt: number;
}

export const DEFAULT_RISK: StoredUser["risk"] = {
  sizePct: 2,
  maxPositions: 3,
  dailyLossPct: 5,
  slPct: 2,
  tpPct: 4,
  strategyOn: false,
  strategySymbols: ["BTCUSD", "ETHUSD", "VOL75"],
  halted: false,
};

function fileFor(id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  return path.join(DATA_DIR, `${safe}.json`);
}

export function loadUser(id: string): StoredUser {
  try {
    const raw = fs.readFileSync(fileFor(id), "utf8");
    return JSON.parse(raw) as StoredUser;
  } catch {
    return {
      id,
      mode: "paper",
      exchange: "paper",
      keys: {},
      risk: { ...DEFAULT_RISK, strategySymbols: [...DEFAULT_RISK.strategySymbols] },
      createdAt: Date.now(),
    };
  }
}

export function saveUser(user: StoredUser): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(fileFor(user.id), JSON.stringify(user, null, 2));
}
