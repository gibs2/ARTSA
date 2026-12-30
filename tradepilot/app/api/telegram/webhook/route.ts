import { NextResponse } from "next/server";
import { processText } from "@/lib/bot/engine";
import { TelegramAPI } from "@/lib/telegram";

export const maxDuration = 60;

// Production Telegram webhook. Set it up with:
//   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-domain>/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
export async function POST(req: Request) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token) {
    return NextResponse.json({ error: "TELEGRAM_BOT_TOKEN not configured." }, { status: 503 });
  }
  // Telegram includes this header on webhook calls when a secret_token is set.
  if (secret && req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const update = await req.json();
    const msg = update?.message;
    const chatId = msg?.chat?.id;
    const text: string | undefined = msg?.text;
    if (chatId && text) {
      const tg = new TelegramAPI(token);
      const replies = await processText(`tg-${chatId}`, text);
      for (const reply of replies) {
        await tg.sendMessage(chatId, reply);
      }
    }
    // Always ACK 200 so Telegram doesn't retry old updates.
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
