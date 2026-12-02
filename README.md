# PineAPPleSMS — Google Sheets + Vercel Serverless Setup

All modules (Users, Schools, Teachers, Classes, Groups, Subjects, Students, Registration Queue, Attendance, Scores, Academic Years, Settings, Card Settings, Report Settings, Activity Logs) read and write directly to **Google Sheets** via Vercel Serverless API routes (`/api/*`). No `localStorage`, `sessionStorage`, or `IndexedDB` is used for app data.

---

## 1. Create a Google Cloud Service Account & Enable Sheets API

1. Go to [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (or select an existing project).
3. Go to **APIs & Services > Library**, search for **Google Sheets API**, and click **Enable**.
4. Go to **APIs & Services > Credentials > Create Credentials > Service Account**.
5. Give it a name (e.g. `pineapplesms-sheets`), click **Create and Continue**, then **Done**.
6. Open the newly created Service Account, go to the **Keys** tab, click **Add Key > Create new key > JSON**, and download the JSON key file.
7. From the downloaded JSON file, note:
   - `client_email` → `GOOGLE_CLIENT_EMAIL`
   - `private_key` → `GOOGLE_PRIVATE_KEY`

---

## 2. Create & Share the Google Sheet

1. Create a new Google Sheet in [Google Sheets](https://sheets.google.com/).
2. Copy its **Spreadsheet ID** from the URL:
   `https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit`
3. Click **Share** (top-right) and share the spreadsheet with your service account email (`GOOGLE_CLIENT_EMAIL`) with **Editor** permission.

---

## 3. Configure Environment Variables in Vercel

In your Vercel project (**Settings > Environment Variables**), add:

| Variable | Value |
| :--- | :--- |
| `GOOGLE_CLIENT_EMAIL` | Service account email (`...@...iam.gserviceaccount.com`) |
| `GOOGLE_PRIVATE_KEY` | Full private key from JSON (keep `\n` escaped as `\\n` or paste multiline) |
| `SHEET_ID` | Your Google Spreadsheet ID |
| `AUTH_SECRET` | A long random secret string (e.g. 64 hex chars) for signing JWT cookies |

*(Optional for local development: place these same 4 variables in a `.env` file at the project root — `.env` is gitignored.)*

---

## 4. Initialize Sheet Tabs & First Admin User

Run the setup script once from your terminal (with `.env` or environment variables set):

```bash
npm install
node scripts/init-sheets.mjs
```

This creates all 15 sheet tabs with their header rows (`id`, `createdAt`, ...) and seeds the first `ADMIN` user in the `Users` tab (default: `admin` / `admin123`, or set `ADMIN_USERNAME` and `ADMIN_PASSWORD` env vars before running).

---

## 5. Run Locally or Deploy to Vercel

- **Local dev server:**
  ```bash
  node server.js
  ```
  Open `http://localhost:3000`.
- **Deploy to Vercel:**
  Push to your connected Git repository or run `vercel deploy`.
