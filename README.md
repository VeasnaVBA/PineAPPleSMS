# PineAPPleSMS — Supabase + Vercel

The Supabase branch stores application records in a managed Postgres database. Vercel server routes use a private Supabase secret key; the browser never receives that key. Each account's records are isolated by a workspace ID.

## Move the existing Google Sheets data

The migration copies the central Users and ActivityLogs records and each school workspace into Supabase. It does not edit or delete the original Sheets.

1. In the Supabase project, open **SQL Editor**, create a query, paste the contents of [supabase/schema.sql](supabase/schema.sql), and run it once.
2. In Vercel **Settings → Environment Variables**, add these for **Preview**:
   - \`SUPABASE_URL\`: the Supabase project URL.
   - \`SUPABASE_SECRET_KEY\`: the private key beginning \`sb_secret_\`. Keep it server-side and never use a \`VITE_\` prefix.
3. Keep the existing \`GOOGLE_CLIENT_EMAIL\`, \`GOOGLE_PRIVATE_KEY\`, \`SHEET_ID\`, and \`AUTH_SECRET\` variables in Preview during the one-time copy. The Google variables are used only to read the old data for migration.
4. Deploy the \`codex/migrate-to-supabase\` branch as a Vercel Preview and sign in with the existing administrator account.
5. While signed in, open \`/api/migrate\` on that Preview URL and press **Start data migration**. The page copies each resource in small steps and can safely resume if interrupted.
6. Check the app's accounts and school data in Preview. When satisfied, remove the Google variables from **Preview only**. Production remains on the existing deployment until its code is intentionally switched.

Use the Preview app for testing. The migration reads from Google Sheets and writes to Supabase; it leaves the Google Sheets intact as a backup.

## Vercel environment

The Supabase-backed Preview requires:

| Variable | Purpose |
| --- | --- |
| \`SUPABASE_URL\` | Supabase project URL |
| \`SUPABASE_SECRET_KEY\` | Private Supabase secret API key (\`sb_secret_...\`) |
| \`AUTH_SECRET\` | Signs the app's httpOnly login cookie |
| \`GOOGLE_CLIENT_EMAIL\` | Temporary read access during the Sheets migration |
| \`GOOGLE_PRIVATE_KEY\` | Temporary read access during the Sheets migration |
| \`SHEET_ID\` | Temporary ID of the central Google Sheet during migration |

Never add the Supabase secret key to client-side code, source control, or a \`VITE_\` environment variable. Do not send it in chat.

## Local desktop mode

The Electron/local-first desktop setup remains separate from the Vercel-hosted Supabase API.