# PineAPPleSMS — Google Sheets through Apps Script

PineAPPleSMS keeps Google Sheets as its database. The app's backend talks to a small Google Apps Script web app, and that script reads and writes the Sheets and Drive files as the Google account that deployed it. The bridge token stays on the backend; it must never be placed in browser code or committed.

## 1. Create the Apps Script bridge

1. Open [script.google.com](https://script.google.com/) and create a new project.
2. In this repository, open `apps-script/Code.gs`, copy all of its code, and paste it into the Apps Script editor.
3. Generate a private token in Command Prompt with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep the output private.
4. In the Apps Script project settings, add a **Script property**:
   - Name: `BRIDGE_TOKEN`
   - Value: the private token you generated.
5. Save the script. Use **Deploy > New deployment > Web app**:
   - **Execute as:** Me
   - **Who has access:** Anyone
6. Deploy and approve the Google Sheets and Drive access prompts. Copy the web app URL ending in `/exec`.

The public web app URL alone cannot access your data. The bridge checks the private token on every POST request. Keep that token secret.

## 2. Give the script access to your Sheets

The Apps Script runs as the Google account that deploys it. Make sure that account can edit the central spreadsheet and any existing per-user spreadsheets. If you use `DRIVE_FOLDER_ID`, make sure the same account can access that folder.

## 3. Configure the app

Set these environment variables in Vercel (**Project Settings > Environment Variables**) and in the local `.env` file:

| Variable | What to enter |
| --- | --- |
| `APPS_SCRIPT_BRIDGE_URL` | The deployed Apps Script URL ending in `/exec` |
| `APPS_SCRIPT_BRIDGE_TOKEN` | The same private value as the Apps Script `BRIDGE_TOKEN` property |
| `SHEET_ID` | ID of the central admin Google Sheet |
| `AUTH_SECRET` | A long random value used to sign app login cookies |
| `OWNER_GMAIL` | Optional email address to share newly created workspace sheets with |
| `DRIVE_FOLDER_ID` | Optional Drive folder ID for newly created workspace sheets |

Remove the old `GOOGLE_CLIENT_EMAIL` and `GOOGLE_PRIVATE_KEY` variables from Vercel and the local `.env`; the new backend does not use them. After changing Vercel variables, redeploy the app. Restart `node server.js` after changing local `.env`.

For local use, install dependencies once, then run the API-enabled server from the project folder:

```cmd
npm install
node server.js
```

Open [http://localhost:3000](http://localhost:3000). The static-only `npm run serve` command does not provide the API routes needed for login or Sheets access.

## 4. Initialize the central spreadsheet

After configuring the bridge URL, token, and `SHEET_ID`, run:

```cmd
node scripts/init-sheets.mjs
```

This creates missing tabs and headers, and seeds a default admin only if the Users tab is empty. It does not replace existing users. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` before running if you want different initial credentials.

## Security note

If you are switching from a service account, revoke its old key and remove its access to the Google Sheet after the bridge is working. Never reuse or post exposed credentials. Keep the bridge token only in Apps Script Script Properties, Vercel server environment variables, and the local ignored `.env`.

Apps Script has daily quotas. If your school reaches a quota, requests may fail until the quota resets. See Google's [Apps Script quota guide](https://developers.google.com/apps-script/guides/services/quotas).
