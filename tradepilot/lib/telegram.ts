// Minimal Telegram Bot API client (fetch-based, works on Node/Vercel).
export class TelegramAPI {
  constructor(private token: string) {}

  private async call(method: string, payload: Record<string, unknown>) {
    const res = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return res.json();
  }

  sendMessage(chatId: number | string, text: string) {
    return this.call("sendMessage", { chat_id: chatId, text });
  }

  getUpdates(offset: number, timeout = 30) {
    return this.call("getUpdates", { offset, timeout, allowed_updates: ["message"] });
  }

  setWebhook(url: string, secretToken: string) {
    return this.call("setWebhook", {
      url,
      secret_token: secretToken,
      allowed_updates: ["message"],
    });
  }
}
