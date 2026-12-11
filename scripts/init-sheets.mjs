/**
 * Initialize Google Sheets Tabs, Headers, and First Admin User
 *
 * Usage:
 *   Set env vars GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEET_ID (or put them in .env)
 *   Optional: ADMIN_USERNAME (default: admin); required: ADMIN_PASSWORD (12+ characters)
 *   Run: node scripts/init-sheets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const { RESOURCES } = require('../api/_lib/resources.js');
const { getSheetsClient, getSheetId } = require('../api/_lib/sheets.js');

// Load .env if present
try {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
} catch (_) { }

async function main() {
  const sheets = getSheetsClient();
  const spreadsheetId = getSheetId();

  console.log(`Connecting to Google Sheet: ${spreadsheetId}`);
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'sheets(properties(sheetId,title))'
  });

  const existingTitles = new Set(
    (meta.data.sheets || []).map((s) => s.properties?.title).filter(Boolean)
  );

  // 1. Create missing tabs
  const addRequests = [];
  for (const config of Object.values(RESOURCES)) {
    if (!existingTitles.has(config.sheetTab)) {
      addRequests.push({
        addSheet: {
          properties: { title: config.sheetTab }
        }
      });
    }
  }

  if (addRequests.length > 0) {
    console.log(`Creating ${addRequests.length} missing sheet tab(s)...`);
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests: addRequests }
    });
  }

  // 2. Write header row (row 1) for each tab if empty
  for (const config of Object.values(RESOURCES)) {
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${config.sheetTab}'!1:1`
    });
    const firstRow = headerRes.data.values?.[0] || [];
    if (firstRow.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${config.sheetTab}'!A1`,
        valueInputOption: 'RAW',
        requestBody: { values: [config.columns] }
      });
      console.log(`Initialized headers for tab: ${config.sheetTab}`);
    } else {
      console.log(`Headers already exist for tab: ${config.sheetTab}`);
    }
  }

  // 3. Seed first Admin user if Users tab has no data rows
  const usersConfig = RESOURCES.users;
  const usersRes = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${usersConfig.sheetTab}'!A2:Z`
  });
  const existingUsers = usersRes.data.values || [];

  if (existingUsers.length === 0) {
    const adminUsername = String(process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const adminPassword = String(process.env.ADMIN_PASSWORD || '').trim();
    if (adminUsername.length < 3 || !/^[a-z0-9_.-]+$/.test(adminUsername)) {
      throw new Error('ADMIN_USERNAME must be at least 3 characters and use only letters, numbers, periods, underscores, or hyphens.');
    }
    if (adminPassword.trim().length < 12) {
      throw new Error('Set ADMIN_PASSWORD to a unique password with at least 12 characters before initializing a new Users sheet.');
    }
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    const now = new Date().toISOString();

    const adminRecord = {
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      username: adminUsername,
      passwordHash,
      displayName: 'System Administrator',
      role: 'ADMIN',
      status: 'ACTIVE',
      classId: '',
      assignedClassId: '',
      permissions: '',
      lastLogin: '',
      sheetId: ''
    };

    const row = usersConfig.columns.map((col) => adminRecord[col] ?? '');
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `'${usersConfig.sheetTab}'!A:Z`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [row] }
    });
    console.log(`Created first ADMIN user: username="${adminUsername}"`);
  } else {
    console.log(`Users tab already has ${existingUsers.length} user(s); skipping admin seed.`);
  }

  console.log('Google Sheets initialization complete.');
}

main().catch((err) => {
  console.error('Initialization failed:', err.message);
  process.exit(1);
});
