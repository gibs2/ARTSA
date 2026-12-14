# SupaAudit — Supabase RLS & Security Scanner

Instant, **read-only** security scans for Supabase projects. Find RLS gaps, anonymous data
leaks, exposed storage buckets and risky policies in seconds — with copy-paste SQL fixes.

Built with Next.js + Tailwind. Works with any Supabase project (including self-hosted).

## Scan modes

| Mode | Credentials needed | What it checks |
|---|---|---|
| **Quick scan** | Project URL + anon (publishable) key | Live anonymous-read test per exposed table, storage bucket listing, public buckets, auth surface |
| **Deep scan** | Database connection string (read-only catalog queries) | RLS state per table, policy quality (`using (true)` traps), anon/authenticated grants, views bypassing RLS (security_invoker), SECURITY DEFINER functions, realtime publication exposure, superuser API roles, extensions |

## Security model

- Scans are **read-only** — the scanner never writes, updates or deletes anything.
- Credentials are used **in-memory for the request only** — never stored, never logged, never sent anywhere except the project you pointed us at.
- Quick scan uses the *public* anon key — the same key already shipped in every visitor's browser.

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
```

## API

`POST /api/scan`

```json
{ "mode": "quick", "projectUrl": "https://xxx.supabase.co", "anonKey": "eyJ..." }
{ "mode": "deep",  "connString": "postgresql://postgres:[PASSWORD]@...pooler.supabase.com:6543/postgres" }
```

Returns a `ScanReport` JSON: score (0–100), grade A–F, stats, and findings with
severity (`critical|high|medium|low|info`), explanation and `fix` SQL snippet.

## Roadmap

- [ ] PDF export of reports
- [ ] Paddle / Whop checkout for the $49 full report
- [ ] Scan history (opt-in, keys still never stored)
- [ ] CI mode: fail a GitHub Action build when score drops below a threshold

## Deploy

Deployable to Vercel as a standard Next.js app (the `/api/scan` route runs on the Node.js
runtime; `pg` is bundled). No environment variables required for v1.
