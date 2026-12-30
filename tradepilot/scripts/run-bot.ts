// Long-polling runner for VPS / your own computer (alternative to webhooks).
// Usage: TELEGRAM_BOT_TOKEN=... npm run bot
import { processText } from "../lib/bot/engine";
import { TelegramAPI } from "../lib/telegram";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error("Missing TELEGRAM_BOT_TOKEN");
  process.exit(1);
}

const tg = new TelegramAPI(token);

async function main() {
  console.log("TradePilot polling bot started.");
  let offset = 0;
  for (;;) {
    try {
      const res = await tg.getUpdates(offset, 30);
      for (const u of res.result ?? []) {
        offset = u.update_id + 1;
        const msg = u.message;
        if (msg?.chat?.id && msg.text) {
          const replies = await processText(`tg-${msg.chat.id}`, msg.text);
          for (const reply of replies) {
            await tg.sendMessage(msg.chat.id, reply);
          }
        }
      }
    } catch (e) {
      console.error("poll error:", e instanceof Error ? e.message : e);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

main();
