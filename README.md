# PineAPPleSMS — Per-User Google Sheets + Vercel Serverless Setup

All modules read and write directly to **Google Sheets** via Vercel Serverless API routes (`/api/*`). No `localStorage`, `sessionStorage`, or `IndexedDB` is used for app data.

- **Central Admin Sheet (`SHEET_ID`):** Stores `Users` (with each user's `sheetId`) and `ActivityLogs`.
- **Per-User Database Sheets:** Each user account (`DIRECTOR`, `TEACHER`, `OFFICER`) stores their own `Schools`, `Teachers`, `Classes`, `Groups`, `Subjects`, `Students`, `RegistrationQueue`, `Attendance`, `Scores`, `AcademicYears`, `Settings`, `CardSettings`, and `ReportSettings` in their own Google Sheet (`sheetId`).

---

## 1. Create a Google Cloud Service Account & Enable APIs

1. Go to [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project.
3. Go to **APIs & Services > Library** and enable:
   - **Google Sheets API**
   - **Google Drive API**
4. Go to **APIs & Services > Credentials > Create Credentials > Service Account**.
5. Open the Service Account > **Keys** > **Add Key > Create new key > JSON** and download it.
6. Note from the JSON file:
   - `client_email` → `GOOGLE_CLIENT_EMAIL`
   - `private_key` → `GOOGLE_PRIVATE_KEY`

---

## 2. Set Up Google Drive (`veasnawbforwork@gmail.com`)

1. Sign in to Google Drive with `veasnawbforwork@gmail.com`.
2. Create your **Central Admin Sheet** (e.g. `SchoolSystem_AdminData`), copy its **Spreadsheet ID** from the URL (`https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit`), and share it with `GOOGLE_CLIENT_EMAIL` as **Editor**.
3. *(Optional)* Create a folder in Drive (e.g. `PineAPPleSMS Workspaces`), share it with `GOOGLE_CLIENT_EMAIL` as **Editor**, and copy its folder ID (`DRIVE_FOLDER_ID`).

---

## 3. Configure Environment Variables in Vercel

In your Vercel project (**Settings > Environment Variables**), add:

| Variable | Value |
| :--- | :--- |
| `GOOGLE_CLIENT_EMAIL` | Service account email (`...@...iam.gserviceaccount.com`) |
| `GOOGLE_PRIVATE_KEY` | Full private key from JSON |
| `SHEET_ID` | Central Admin Spreadsheet ID |
| `AUTH_SECRET` | Long random secret string for signing JWT cookies |
| `OWNER_GMAIL` | `veasnawbforwork@gmail.com` |
| `DRIVE_FOLDER_ID` | *(Optional)* Drive folder ID for auto-created workspace sheets |

---

## 4. Initialize Central Sheet & First Admin User

Run once from your terminal (with `.env` or env vars set):

```bash
npm install
node scripts/init-sheets.mjs
```

Before running the script, set `ADMIN_PASSWORD` in your local `.env` to a unique password of at least 12 characters. `ADMIN_USERNAME` is optional and defaults to `admin`. The script creates the central tabs and seeds the first `ADMIN` account with that password; it refuses to use a missing or weak password.

---

## 5. Giving Each User Account Their Own Database Sheet

When you create a user in the **Users** page:
- **Automatic (Shared Drive / Workspace):** Leave **User Database Google Sheet ID** blank; the backend attempts to create `SchoolWorkspace_<username>` in Drive, share it with `veasnawbforwork@gmail.com`, and initialize all 13 tabs.
- **Personal Gmail (`veasnawbforwork@gmail.com`):** Because Google Service Accounts have 0 GB personal Drive quota on standard `@gmail.com` accounts, create a blank Google Sheet in `veasnawbforwork@gmail.com` (e.g. `SchoolWorkspace_director1`), share it with `GOOGLE_CLIENT_EMAIL` as **Editor**, and paste its Sheet URL or ID into the **User Database Google Sheet ID** field when creating/editing the user. All 13 tabs & headers will be initialized automatically!
