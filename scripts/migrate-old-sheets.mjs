/**
 * Migrate Old Apps Script Data (SchoolSystem_AdminData & SchoolWorkspace_<username>)
 * into the new Google Sheets + Vercel Serverless format.
 *
 * Usage:
 *   node scripts/migrate-old-sheets.mjs [--dry-run] [--old-sheet-id=<id>] [--default-password=123456]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const { RESOURCES, getResourceConfig, getWorkspaceResources } = require('../api/_lib/resources.js');
const {
  getSheetsClient,
  getDriveClient,
  getSheetId,
  listRecords,
  createRecord,
  updateRecord,
  ensureTabsAndHeaders
} = require('../api/_lib/sheets.js');

// Load .env
try {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    }
  }
} catch (_) {}

const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const oldSheetArg = args.find((a) => a.startsWith('--old-sheet-id='));
const defaultPwArg = args.find((a) => a.startsWith('--default-password='));
const onlyUserArg = args.find((a) => a.startsWith('--only-user='));
const ONLY_USER = onlyUserArg ? onlyUserArg.split('=')[1].trim().toLowerCase() : '';

const OLD_ADMIN_SHEET_ID = oldSheetArg
  ? oldSheetArg.split('=')[1].trim()
  : '1NbU9JrsZJloIrCqmcfHpy7UPkMbJpireV8NpM1Z3gCY';
const FALLBACK_PASSWORD = defaultPwArg ? defaultPwArg.split('=')[1] : '123456';

const OLD_TO_NEW_TAB = {
  schools: 'Schools',
  teachers: 'Teachers',
  classes: 'Classes',
  groups: 'Groups',
  subjects: 'Subjects',
  students: 'Students',
  registration_queue: 'RegistrationQueue',
  attendance: 'Attendance',
  scores: 'Scores',
  academicYears: 'AcademicYears',
  settings: 'Settings',
  card_settings: 'CardSettings',
  report_settings: 'ReportSettings'
};

function rowsToObjects(values) {
  if (!values || values.length < 2) return [];
  const headers = values[0];
  const out = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row || row.every((c) => c === '' || c === undefined || c === null)) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      obj[key] = row[c] !== undefined ? row[c] : '';
    }
    out.push(obj);
  }
  return out;
}

async function findWorkspaceSheetInDrive(drive, username) {
  const targetName = `SchoolWorkspace_${username}`;
  try {
    const res = await drive.files.list({
      q: `name = '${targetName.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,
      fields: 'files(id, name)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });
    const files = res.data?.files || [];
    return files[0] || null;
  } catch (err) {
    console.warn(`  [Drive search warning for ${targetName}]:`, err.message);
    return null;
  }
}

async function migrateWorkspaceTabs(sheets, workspaceSheetId) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: workspaceSheetId,
    fields: 'sheets(properties(sheetId,title))'
  });
  const existingSheets = (meta.data.sheets || []).map((s) => ({
    sheetId: s.properties?.sheetId,
    title: s.properties?.title || ''
  }));
  const existingByLower = new Map(existingSheets.map((s) => [s.title.toLowerCase(), s]));

  await ensureTabsAndHeaders(workspaceSheetId, getWorkspaceResources());

  for (const [oldTab, newTab] of Object.entries(OLD_TO_NEW_TAB)) {
    const match = existingByLower.get(oldTab.toLowerCase());
    if (!match) continue;

    const resourceConfig = Object.values(RESOURCES).find((r) => r.sheetTab === newTab);
    if (!resourceConfig) continue;

    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: workspaceSheetId,
      range: `'${match.title}'!A1:ZZ`
    });
    const oldObjects = rowsToObjects(res.data.values);
    const now = new Date().toISOString();

    // Case 1: Same tab (case-insensitive, e.g., students vs Students) -> ensure id & createdAt columns exist in-place
    if (match.title.toLowerCase() === newTab.toLowerCase()) {
      const headers = res.data.values?.[0] || [];
      if (oldObjects.length > 0 && (!headers.includes('id') || !headers.includes('createdAt'))) {
        const updatedRows = oldObjects.map((item) => {
          const id = item.id ? String(item.id) : crypto.randomUUID();
          const record = { ...item, id, createdAt: item.createdAt || now, updatedAt: item.updatedAt || now };
          return resourceConfig.columns.map((col) => {
            const val = record[col];
            if (val === undefined || val === null) return '';
            if (typeof val === 'object') return JSON.stringify(val);
            return String(val);
          });
        });
        await sheets.spreadsheets.values.clear({
          spreadsheetId: workspaceSheetId,
          range: `'${match.title}'!A:ZZ`
        });
        await sheets.spreadsheets.values.update({
          spreadsheetId: workspaceSheetId,
          range: `'${match.title}'!A1`,
          valueInputOption: 'RAW',
          requestBody: { values: [resourceConfig.columns, ...updatedRows] }
        });
        console.log(`    Normalized ${updatedRows.length} row(s) in-place in tab "${match.title}"`);
      }
      continue;
    }

    // Case 2: Different tab name (e.g., card_settings -> CardSettings) -> copy rows to newTab
    if (oldObjects.length === 0) continue;
    const existingNew = await listRecords(resourceConfig, workspaceSheetId);
    const existingIds = new Set(existingNew.map((r) => String(r.id)));
    const toAppend = [];

    for (const item of oldObjects) {
      const id = item.id ? String(item.id) : crypto.randomUUID();
      if (existingIds.has(id)) continue;
      const record = { ...item, id, createdAt: item.createdAt || now, updatedAt: item.updatedAt || now };
      if (newTab === 'ReportSettings' && !record.reportKey) {
        record.reportKey = record.key || record.id;
      }
      toAppend.push(resourceConfig.columns.map((col) => {
        const val = record[col];
        if (val === undefined || val === null) return '';
        if (typeof val === 'object') return JSON.stringify(val);
        return String(val);
      }));
    }

    if (toAppend.length > 0) {
      await sheets.spreadsheets.values.append({
        spreadsheetId: workspaceSheetId,
        range: `'${newTab}'!A:ZZ`,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: toAppend }
      });
      console.log(`    Migrated ${toAppend.length} row(s): ${match.title} -> ${newTab}`);
    }
  }
}

async function main() {
  const sheets = getSheetsClient();
  const drive = getDriveClient();
  const newAdminSheetId = getSheetId();

  console.log(`Reading old Admin Sheet: ${OLD_ADMIN_SHEET_ID}`);
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: OLD_ADMIN_SHEET_ID,
    fields: 'sheets(properties(title))'
  });
  const tabs = (meta.data.sheets || []).map((s) => s.properties?.title).filter(Boolean);
  console.log('Old Admin Sheet tabs:', tabs);

  const usersTab = tabs.find((t) => t.toLowerCase() === 'users');
  if (!usersTab) {
    throw new Error('Could not find "users" tab in old Admin Sheet.');
  }

  const usersRes = await sheets.spreadsheets.values.get({
    spreadsheetId: OLD_ADMIN_SHEET_ID,
    range: `'${usersTab}'!A1:ZZ`
  });
  const oldUsers = rowsToObjects(usersRes.data.values);
  console.log(`Found ${oldUsers.length} user(s) in old "${usersTab}" tab.`);

  for (const u of oldUsers) {
    const uname = String(u.username || '').trim().toLowerCase();
    if (!uname) continue;
    const hasPlainPw = Boolean(u.password && String(u.password).trim());
    const driveFile = await findWorkspaceSheetInDrive(drive, uname);
    console.log(
      ` - @${uname} | role=${u.role || 'TEACHER'} | status=${u.status || 'ACTIVE'} | hasPlainPassword=${hasPlainPw} | workspaceSheet=${driveFile ? driveFile.id : 'none found'}`
    );
  }

  if (isDryRun) {
    console.log('\n[Dry Run] No changes written.');
    return;
  }

  const usersConfig = getResourceConfig('users');
  const currentUsers = await listRecords(usersConfig, newAdminSheetId);
  const existingByUsername = new Map(
    currentUsers.map((u) => [String(u.username || '').trim().toLowerCase(), u])
  );

  for (const oldUser of oldUsers) {
    const uname = String(oldUser.username || '').trim().toLowerCase();
    if (!uname) continue;
    if (ONLY_USER && uname !== ONLY_USER) continue;

    const plainPw = oldUser.password && String(oldUser.password).trim()
      ? String(oldUser.password).trim()
      : FALLBACK_PASSWORD;
    const passwordHash = await bcrypt.hash(plainPw, 10);

    const driveFile = await findWorkspaceSheetInDrive(drive, uname);
    let workspaceSheetId = driveFile ? driveFile.id : '';
    if (workspaceSheetId) {
      console.log(`  Migrating workspace tabs for @${uname} (${workspaceSheetId})...`);
      await migrateWorkspaceTabs(sheets, workspaceSheetId);
    }

    const existing = existingByUsername.get(uname);
    if (existing) {
      await updateRecord(
        usersConfig,
        existing.id,
        {
          displayName: oldUser.displayName || existing.displayName || uname,
          role: String(oldUser.role || existing.role || 'TEACHER').toUpperCase(),
          status: String(oldUser.status || existing.status || 'ACTIVE').toUpperCase(),
          classId: oldUser.classId || existing.classId || '',
          permissions: oldUser.permissions || existing.permissions || '',
          sheetId: workspaceSheetId || existing.sheetId || '',
          passwordHash
        },
        newAdminSheetId
      );
      console.log(`  Updated existing user @${uname} (password ${oldUser.password ? 'migrated' : `set to "${FALLBACK_PASSWORD}"`})`);
    } else {
      await createRecord(
        usersConfig,
        {
          id: oldUser.id || crypto.randomUUID(),
          username: uname,
          passwordHash,
          displayName: oldUser.displayName || uname,
          role: String(oldUser.role || 'TEACHER').toUpperCase(),
          status: String(oldUser.status || 'ACTIVE').toUpperCase(),
          classId: oldUser.classId || '',
          assignedClassId: oldUser.assignedClassId || oldUser.classId || '',
          permissions: oldUser.permissions || '',
          lastLogin: oldUser.lastLogin || '',
          sheetId: workspaceSheetId
        },
        newAdminSheetId
      );
      console.log(`  Imported user @${uname} (password ${oldUser.password ? 'migrated' : `set to "${FALLBACK_PASSWORD}"`})`);
    }
  }

  console.log('\nMigration complete!');
}

main().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
