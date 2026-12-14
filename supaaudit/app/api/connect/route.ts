import { NextResponse } from "next/server";
import { listProjects } from "@/lib/connect";

export const maxDuration = 60;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!token) {
    return NextResponse.json({ error: "A Supabase access token is required." }, { status: 400 });
  }
  try {
    const projects = await listProjects(token);
    return NextResponse.json({ projects });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not connect to Supabase.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
