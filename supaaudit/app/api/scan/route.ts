import { NextResponse } from "next/server";
import { quickScan, type ScanReport } from "@/lib/scanner";
import { deepScan } from "@/lib/deep-scan";

export const maxDuration = 60;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const mode = body?.mode === "deep" ? "deep" : "quick";
  const projectUrl = typeof body?.projectUrl === "string" ? body.projectUrl.trim() : "";
  const anonKey = typeof body?.anonKey === "string" ? body.anonKey.trim() : "";
  const connString = typeof body?.connString === "string" ? body.connString.trim() : "";

  if (!/^https?:\/\//i.test(projectUrl) && mode === "quick") {
    return NextResponse.json({ error: "Project URL must start with https://" }, { status: 400 });
  }
  if (mode === "quick" && !anonKey) {
    return NextResponse.json({ error: "Anon (publishable) key is required for a quick scan." }, { status: 400 });
  }
  if (mode === "deep" && !connString) {
    return NextResponse.json({ error: "A database connection string is required for a deep scan." }, { status: 400 });
  }

  try {
    const report: ScanReport =
      mode === "quick" ? await quickScan(projectUrl, anonKey) : await deepScan(connString);
    return NextResponse.json(report);
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Scan failed unexpectedly.";
    // Note: error messages are generated from code paths that never include credentials.
    const message = /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout/i.test(raw)
      ? "Could not reach the database with that connection string. Check the host and port, and make sure the project is not paused (free projects pause after 7 days idle)."
      : /password authentication failed/i.test(raw)
        ? "The database rejected those credentials. Check the username and password in the connection string."
        : raw;
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
