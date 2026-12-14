# SupaAudit — Supabase RLS & Security Scanner

Instant, **read-only** security scans for Supabase projects. Find RLS gaps, anonymous data
leaks, exposed storage buckets and risky policies in seconds — with copy-paste SQL fixes.

Built with Next.js + Tailwind. Works with any Supabase project (including self-hosted).

## Scan modes

| Mode | Credentials needed | What it checks |
|---|---|---|
| **Connect (easiest)** | Supabase access token (`sbp_...`) | Lists your projects via Supabase's Management API, resolves each project's public anon key automatically, then scans in one click. Runs **in your browser** — the token goes directly from your browser to Supabase and never touches our server. |
| **Quick scan** | Project URL + anon (publishable) key | Live anonymous-read test per exposed table, storage bucket listing, public buckets, auth surface. Also runs **in your browser**. |
| **Deep scan** | Database connection string (read-only catalog queries) | RLS state per table, policy quality (`using (true)` traps), anon/authenticated grants, views bypassing RLS (security_invoker), SECURITY DEFINER functions, realtime publication exposure, superuser API roles, extensions. Needs raw Postgres access, so it runs server-side. |

## Security model

- Scans are **read-only** — the scanner never writes, updates or deletes anything.
- **Quick scan and Connect run 100% in the user's browser.** Project URLs, anon keys and
  access tokens are sent only from the user's browser to their own Supabase project/API —
  they never reach our server. There is nothing for us to store, because we never see it.
- **Deep scan** connection strings are used in-memory for the request only — never stored,
  never logged.
- The scanner resolves and uses only the public **anon/publishable** key — service_role and
  secret keys are explicitly filtered out.

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
```

## API

`POST /api/scan` (server-side; used by Deep scan mode and available for programmatic use)

```json
{ "mode": "quick", "projectUrl": "https://xxx.supabase.co", "anonKey": "eyJ..." }
{ "mode": "deep",  "connString": "postgresql://postgres:[PASSWORD]@...pooler.supabase.com:6543/postgres" }
```

Returns a `ScanReport` JSON: score (0–100), grade A–F, stats, and findings with
severity (`critical|high|medium|low|info`), explanation and `fix` SQL snippet.

## Roadmap

- [ ] PDF export of reports
- [ ] Paddle / Whop checkout for the $49 full report
- [ ] Official "Connect with Supabase" OAuth button (requires Supabase OAuth app registration)
- [ ] Scan history (opt-in)
- [ ] CI mode: fail a GitHub Action build when score drops below a threshold

## Deploy

Deployable to Vercel as a standard Next.js app (the `/api/scan` route runs on the Node.js
runtime; `pg` is bundled). No environment variables required.
