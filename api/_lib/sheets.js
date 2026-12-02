/**
 * Reusable Google Sheets Data Layer (googleapis + Service Account)
 * - Uses env vars: GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEET_ID
 * - Performs one bulk read per request
 * - Generates crypto.randomUUID() for new records
 * - Finds rows by id for update and delete
 */
const crypto = require('crypto');
const { google } = require('googleapis');

let cachedSheetsClient = null;

function getRequiredEnv(name) {
  const val = process.env[name];
  if (!val || !String(val).trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(val);
}

function getSheetsClient() {
  if (cachedSheetsClient) return cachedSheetsClient;

  const clientEmail = getRequiredEnv('GOOGLE_CLIENT_EMAIL').trim();
  const privateKey = getRequiredEnv('GOOGLE_PRIVATE_KEY').replace(/\\n/g, '\n');

  const auth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  });

  cachedSheetsClient = google.sheets({ version: 'v4', auth });
  return cachedSheetsClient;
}

function getSheetId() {
  return getRequiredEnv('SHEET_ID').trim();
}

function columnIndexToLetter(index) {
  let num = index + 1;
  let letter = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    num = Math.floor((num - 1) / 26);
  }
  return letter;
}

function serializeCell(val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'object') return JSON.stringify(val);
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  return String(val);
}

function deserializeCell(raw, colName, config) {
  if (raw === undefined || raw === null || raw === '') return '';
  const str = String(raw);
  if (config.booleanColumns && config.booleanColumns.includes(colName)) {
    return str.toLowerCase() === 'true' || str === '1';
  }
  if (config.jsonColumns && config.jsonColumns.includes(colName)) {
    if ((str.startsWith('{') && str.endsWith('}')) || (str.startsWith('[') && str.endsWith(']'))) {
      try {
        return JSON.parse(str);
      } catch {
        return str;
      }
    }
  }
  return str;
}

function rowToObject(headers, row, config) {
  const obj = {};
  for (let i = 0; i < headers.length; i++) {
    const col = headers[i];
    if (!col) continue;
    obj[col] = deserializeCell(row[i], col, config);
  }
  return obj;
}

function objectToRow(headers, obj) {
  return headers.map((col) => serializeCell(obj[col]));
}

/**
 * Bulk-read an entire tab in one Google Sheets API call.
 * Returns { sheetNumericId, headers, rows, items }.
 */
async function readAllRows(config) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSheetId();
  const tabName = config.sheetTab;

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tabName}'!A1:ZZ`
  });

  const values = res.data.values || [];
  const headers = values.length > 0 && values[0].length > 0 ? values[0] : config.columns;
  const dataRows = values.length > 1 ? values.slice(1) : [];

  const items = [];
  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    if (!row || row.every((cell) => cell === '' || cell === undefined || cell === null)) continue;
    const obj = rowToObject(headers, row, config);
    if (!obj.id) continue;
    items.push({ rowNumber: i + 2, data: obj });
  }

  return { headers, items };
}

async function listRecords(config) {
  const { items } = await readAllRows(config);
  return items.map((entry) => entry.data);
}

async function createRecord(config, payload) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSheetId();
  const { headers } = await readAllRows(config);

  const now = new Date().toISOString();
  const record = {
    ...payload,
    id: payload.id ? String(payload.id) : crypto.randomUUID(),
    createdAt: payload.createdAt || now,
    updatedAt: now
  };

  const row = objectToRow(headers, record);
  const endCol = columnIndexToLetter(Math.max(headers.length - 1, 0));

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `'${config.sheetTab}'!A:${endCol}`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] }
  });

  return record;
}

async function updateRecord(config, id, payload) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSheetId();
  const { headers, items } = await readAllRows(config);

  const target = items.find((entry) => String(entry.data.id) === String(id));
  if (!target) {
    return null;
  }

  const now = new Date().toISOString();
  const updated = {
    ...target.data,
    ...payload,
    id: target.data.id,
    createdAt: target.data.createdAt || now,
    updatedAt: now
  };

  const row = objectToRow(headers, updated);
  const endCol = columnIndexToLetter(Math.max(headers.length - 1, 0));

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${config.sheetTab}'!A${target.rowNumber}:${endCol}${target.rowNumber}`,
    valueInputOption: 'RAW',
    requestBody: { values: [row] }
  });

  return updated;
}

async function getSheetNumericId(sheets, spreadsheetId, tabName) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'sheets(properties(sheetId,title))'
  });
  const sheet = (meta.data.sheets || []).find((s) => s.properties && s.properties.title === tabName);
  if (!sheet) {
    throw new Error(`Sheet tab "${tabName}" does not exist.`);
  }
  return sheet.properties.sheetId;
}

async function deleteRecord(config, id) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSheetId();
  const { items } = await readAllRows(config);

  const target = items.find((entry) => String(entry.data.id) === String(id));
  if (!target) {
    return false;
  }

  const sheetNumericId = await getSheetNumericId(sheets, spreadsheetId, config.sheetTab);
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetNumericId,
              dimension: 'ROWS',
              startIndex: target.rowNumber - 1,
              endIndex: target.rowNumber
            }
          }
        }
      ]
    }
  });

  return true;
}

/**
 * Batch upsert records in one bulk read + minimal writes.
 * Matches existing rows by id; appends new rows in a single call.
 */
async function batchUpsertRecords(config, records) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSheetId();
  const { headers, items } = await readAllRows(config);

  const existingById = new Map();
  for (const entry of items) {
    existingById.set(String(entry.data.id), entry);
  }

  const now = new Date().toISOString();
  const endCol = columnIndexToLetter(Math.max(headers.length - 1, 0));
  const updateData = [];
  const appendRows = [];
  const results = [];

  for (const item of records) {
    const existing = item.id ? existingById.get(String(item.id)) : null;
    if (existing) {
      const updated = {
        ...existing.data,
        ...item,
        id: existing.data.id,
        createdAt: existing.data.createdAt || now,
        updatedAt: now
      };
      updateData.push({
        range: `'${config.sheetTab}'!A${existing.rowNumber}:${endCol}${existing.rowNumber}`,
        values: [objectToRow(headers, updated)]
      });
      results.push(updated);
    } else {
      const created = {
        ...item,
        id: item.id ? String(item.id) : crypto.randomUUID(),
        createdAt: item.createdAt || now,
        updatedAt: now
      };
      appendRows.push(objectToRow(headers, created));
      results.push(created);
    }
  }

  if (updateData.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: 'RAW',
        data: updateData
      }
    });
  }

  if (appendRows.length > 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `'${config.sheetTab}'!A:${endCol}`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: appendRows }
    });
  }

  return results;
}

module.exports = {
  getSheetsClient,
  getSheetId,
  readAllRows,
  listRecords,
  createRecord,
  updateRecord,
  deleteRecord,
  batchUpsertRecords
};
