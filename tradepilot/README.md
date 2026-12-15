# TradePilot — Telegram Auto-Trading Bot

Your automated trading co-pilot for Telegram: automatic strategies on **crypto** (Binance)
and **synthetic/volatility indices** (Deriv: Boom, Crash, Volatility) — wrapped in
non-negotiable safety rails.

**Paper mode by default** (virtual $10,000). Live mode is opt-in, double-confirmed, and uses
only YOUR exchange accounts with trade-scoped, AES-256-encrypted API keys.

## Safety model (the product's core)

| Rail | Behaviour |
|---|---|
| Paper first | Every account starts in paper mode with virtual money. Live requires `/confirm_live I_UNDERSTAND_THE_RISKS`. |
| Mandatory stop-loss | Every order (manual or automatic) carries a stop-loss. No SL → no trade. |
| Position sizing | Default 2% of equity per trade (`/risk size`). |
| Max positions | Default 3 concurrent (`/risk maxpos`). |
| Daily loss limit | Default 5% of equity → automatic trading halt (`/risk dailyloss`). |
| Kill switch | `/panic` closes ALL positions, switches the strategy off, halts trading. |
| Key security | API keys AES-256-GCM encrypted at rest (`BOT_MASTER_KEY` env). The bot can never withdraw — instruct users to create **trade-only** keys. |
| Honest by design | No profit promises anywhere. Risk notices on `/start`, `/mode live` and the website. |

## Commands

```
/trade <SYMBOL> buy|sell <usd> [sl] [tp]   manual trade
/close <id> | /close all                    close positions
/positions · /balance · /status             monitoring
/strategy on|off|list · /tick               the automatic trader (EMA9×EMA21 + RSI)
/risk · /risk size|maxpos|dailyloss|sl|tp   safety limits
/risk halt · /risk resume                   trading on/off
/panic                                      kill switch
/mode paper|live · /confirm_live ...        paper ↔ live
/connect binance <key> <secret>             live: crypto (Binance)
/connect deriv <token>                      live: synthetic indices (Deriv)
```

## Try it now (no Telegram needed)

```bash
npm install
npm run dev        # open /simulator — the real bot engine in a chat UI
```

The simulator and Telegram share the exact same command engine (`lib/bot/engine.ts`).

## Deploy — real Telegram bot

1. **Create the bot**: message [@BotFather](https://t.me/BotFather) on Telegram → `/newbot` → copy the token.
2. **Set secrets** (env vars): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (any long random string), `BOT_MASTER_KEY` (any long random string).
3. **Option A — Vercel (webhook mode):**
   deploy this folder (framework: Next.js), then register the webhook:
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-domain>/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
   ```
   ⚠️ Vercel serverless has ephemeral disk: for live trading state, run **Option B** or add the
   Supabase store adapter. Fine for paper mode demos & command UX.
4. **Option B — any VPS / your computer (polling mode, recommended for trading):**
   ```bash
   TELEGRAM_BOT_TOKEN=... BOT_MASTER_KEY=... npm run bot
   ```
   State persists in `.data/` (per-user JSON files). A $5/month VPS is plenty.

## Going live (checklist)

- [ ] User understands the risk notice (no guarantees; loss is possible)
- [ ] API key created with **Read + Trade only — withdrawals DISABLED**
- [ ] Paper mode tested for weeks; strategy survived
- [ ] `/risk` limits set deliberately
- [ ] `/mode live` → `/confirm_live I_UNDERSTAND_THE_RISKS`

## Business notes

- Sell this as a **membership/community product** (subscriptions via Mobile Money/crypto) —
  the tool is the infrastructure; transparency (paper-first, real limits) is the differentiator
  in a market full of scams. Never advertise guaranteed profits.
- Live connectors (Binance REST, Deriv WebSocket) are implemented but require normal
  internet at runtime — they cannot be exercised from a restricted build sandbox.

## Structure

```
lib/bot/engine.ts      command engine (transport-agnostic, shared)
lib/exchange/          paper.ts (simulated) · binance.ts (crypto) · deriv.ts (synthetics)
lib/strategy/          ema-cross.ts (auto-trader) · risk.ts (safety rails)
lib/store.ts           per-user state (.data/) · lib/crypto.ts (AES-256-GCM keys)
app/api/bot/           simulator backend
app/api/telegram/      production webhook
scripts/run-bot.ts     polling runner (VPS) — npm run bot
app/simulator/         chat UI to test everything
```
