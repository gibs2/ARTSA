import { NextResponse } from "next/server";
import { getAnonKey, projectUrlFor } from "@/lib/connect";
import { quickScan, type ScanReport } from "@/lib/scanner";

export const maxDuration = 60;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  const ref = typeof body?.ref === "string" ? body.ref.trim() : "";
  if (!token || !ref) {
    return NextResponse.json({ error: "Both token and project ref are required." }, { status: 400 });
  }
  try {
    const anonKey = await getAnonKey(token, ref);
    const report: ScanReport = await quickScan(projectUrlFor(ref), anonKey);
    return NextResponse.json(report);
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Scan failed unexpectedly.";
    return NextResponse.json({ error: raw }, { status: 502 });
  }
}
