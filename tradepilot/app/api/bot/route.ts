import { NextResponse } from "next/server";
import { processText } from "@/lib/bot/engine";

export const maxDuration = 60;

// Powers the web simulator: same engine as Telegram, session-scoped state.
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!id || !text) {
    return NextResponse.json({ error: "Both id and text are required." }, { status: 400 });
  }
  try {
    const replies = await processText(`sim-${id}`.slice(0, 64), text);
    return NextResponse.json({ replies });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Command failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
