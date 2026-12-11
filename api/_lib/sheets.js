/**
 * Reusable Google Sheets & Drive Data Layer (googleapis + Service Account)
 * - Uses env vars: GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, SHEET_ID
 * - Supports per-user spreadsheetId for isolated user databases
 * - Performs one bulk read per request
 * - Generates crypto.randomUUID() for new records
 * - Finds rows by id for update and delete
 */
const crypto = require('crypto');
const { google } = require('googleapis');

let cachedAuth = null;
let cachedSheetsClient = null;
let cachedDriveClient = null;

function getRequiredEnv(name) {
  const val = process.env[name];
  if (!val || !String(val).trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(val);
}

function getGoogleAuth() {
  if (cachedAuth) return cachedAuth;
  const clientEmail = getRequiredEnv('GOOGLE_CLIENT_EMAIL').trim();
  const privateKey = getRequiredEnv('GOOGLE_PRIVATE_KEY').replace(/\\n/g, '\n');

  cachedAuth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive'
    ]
  });
  return cachedAuth;
}

function getSheetsClient() {
  if (cachedSheetsClient) return cachedSheetsClient;
  cachedSheetsClient = google.sheets({ version: 'v4', auth: getGoogleAuth() });
  return cachedSheetsClient;
}

function getDriveClient() {
  if (cachedDriveClient) return cachedDriveClient;
  cachedDriveClient = google.drive({ version: 'v3', auth: getGoogleAuth() });
  return cachedDriveClient;
}

function getSheetId() {
  return getRequiredEnv('SHEET_ID').trim();
}

function resolveSpreadsheetId(overrideId) {
  if (overrideId && String(overrideId).trim()) {
    return String(overrideId).trim();
  }
  return getSheetId();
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

// Google Sheets rejects any individual cell value above 50,000 characters.
// Keep a margin and spill long serialized values into adjacent overflow columns.
const MAX_CELL_CHUNK_LENGTH = 40000;
const OVERFLOW_HEADER_PREFIX = '__overflow_v1__';

function overflowHeader(column, partIndex) {
  return `${OVERFLOW_HEADER_PREFIX}${encodeURIComponent(column)}__${partIndex}`;
}

function parseOverflowHeader(header) {
  if (!String(header || '').startsWith(OVERFLOW_HEADER_PREFIX)) return null;
  const match = String(header).match(/^__overflow_v1__(.+)__([1-9]\d*)$/);
  if (!match) return null;
  try {
    return { column: decodeURIComponent(match[1]), partIndex: Number(match[2]) };
  } catch (_) {
    return null;
  }
}

function splitCellValue(value) {
  const text = String(value ?? '');
  const parts = [];
  let part = '';
  for (const character of text) {
    if (part.length + character.length > MAX_CELL_CHUNK_LENGTH) {
      parts.push(part);
      part = '';
    }
    part += character;
  }
  if (part || parts.length === 0) parts.push(part);
  return parts;
}

function getOverflowHeaders(headers, records) {
  const logicalHeaders = headers.filter((header) => !parseOverflowHeader(header));
  const required = new Set();
  for (const record of records) {
    for (const column of logicalHeaders) {
      const value = serializeCell(record?.[column]);
      if (value.length <= MAX_CELL_CHUNK_LENGTH) continue;
      const parts = splitCellValue(value);
      for (let partIndex = 1; partIndex < parts.length; partIndex++) {
        required.add(overflowHeader(column, partIndex));
      }
    }
  }
  return [...required];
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
    if (!col || parseOverflowHeader(col)) continue;

    let raw = row[i] ?? '';
    for (let partIndex = 1; ; partIndex++) {
      const overflowColumnIndex = headers.indexOf(overflowHeader(col, partIndex));
      if (overflowColumnIndex === -1) break;
      raw += row[overflowColumnIndex] ?? '';
    }
    obj[col] = deserializeCell(raw, col, config);
  }
  return obj;
}

function objectToRow(headers, obj) {
  const row = new Array(headers.length).fill('');
  for (let i = 0; i < headers.length; i++) {
    const col = headers[i];
    const overflow = parseOverflowHeader(col);
    if (overflow) continue;

    const value = serializeCell(obj[col]);
    const parts = value.length > MAX_CELL_CHUNK_LENGTH ? splitCellValue(value) : [value];
    row[i] = parts[0] || '';
    for (let partIndex = 1; partIndex < parts.length; partIndex++) {
      const overflowColumnIndex = headers.indexOf(overflowHeader(col, partIndex));
      if (overflowColumnIndex === -1) {
        throw new Error(`Google Sheets overflow columns are missing for "${col}". Please retry the save.`);
      }
      row[overflowColumnIndex] = parts[partIndex];
    }
  }
  return row;
}

async function syncMissingHeaders(sheets, targetId, config, headers, records = []) {
  const nextHeaders = [...headers];
  const existingSet = new Set(nextHeaders);
  for (const column of config.columns || []) {
    if (!existingSet.has(column)) {
      existingSet.add(column);
      nextHeaders.push(column);
    }
  }
  for (const column of getOverflowHeaders(nextHeaders, records)) {
    if (!existingSet.has(column)) {
      existingSet.add(column);
      nextHeaders.push(column);
    }
  }
  if (nextHeaders.length === headers.length) return headers;

  await sheets.spreadsheets.values.update({
    spreadsheetId: targetId,
    range: `'${config.sheetTab}'!A1`,
    valueInputOption: 'RAW',
    requestBody: { values: [nextHeaders] }
  });
  return nextHeaders;
}

/**
 * Ensure all required tabs and header rows exist in a spreadsheet
 */
async function ensureTabsAndHeaders(spreadsheetId, resourceConfigs) {
  const sheets = getSheetsClient();
  const targetId = resolveSpreadsheetId(spreadsheetId);

  const meta = await sheets.spreadsheets.get({
    spreadsheetId: targetId,
    fields: 'sheets(properties(sheetId,title))'
  });

  const existingTitlesLower = new Set(
    (meta.data.sheets || [])
      .map((s) => (s.properties?.title ? s.properties.title.toLowerCase() : ''))
      .filter(Boolean)
  );

  const addRequests = [];
  for (const config of resourceConfigs) {
    if (!existingTitlesLower.has(config.sheetTab.toLowerCase())) {
      addRequests.push({
        addSheet: { properties: { title: config.sheetTab } }
      });
    }
  }

  if (addRequests.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: targetId,
      requestBody: { requests: addRequests }
    });
  }

  for (const config of resourceConfigs) {
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId: targetId,
      range: `'${config.sheetTab}'!1:1`
    });
    const firstRow = headerRes.data.values?.[0] || [];
    if (firstRow.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: targetId,
        range: `'${config.sheetTab}'!A1`,
        valueInputOption: 'RAW',
        requestBody: { values: [config.columns] }
      });
    }
  }
}

async function withQuotaRetry(fn, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const msg = String(err?.message || '');
      const status = err?.code || err?.status || err?.response?.status;
      const isQuota = status === 429 || msg.includes('Quota exceeded') || msg.includes('Rate Limit');
      if (!isQuota || attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
}

/**
 * Bulk-read an entire tab in one Google Sheets API call.
 */
async function readAllRows(config, spreadsheetId = null) {
  const sheets = getSheetsClient();
  const targetId = resolveSpreadsheetId(spreadsheetId);
  const tabName = config.sheetTab;

  let res;
  try {
    res = await withQuotaRetry(() =>
      sheets.spreadsheets.values.get({
        spreadsheetId: targetId,
        range: `'${tabName}'!A1:ZZ`
      })
    );
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.includes('Unable to parse range')) {
      await ensureTabsAndHeaders(targetId, [config]);
      res = await withQuotaRetry(() =>
        sheets.spreadsheets.values.get({
          spreadsheetId: targetId,
          range: `'${tabName}'!A1:ZZ`
        })
      );
    } else {
      throw err;
    }
  }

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

async function listRecords(config, spreadsheetId = null) {
  const { items } = await readAllRows(config, spreadsheetId);
  return items.map((entry) => entry.data);
}

/**
 * Batch-read multiple tabs in ONE Google Sheets API call (values.batchGet)
 */
async function batchListRecords(configs, spreadsheetId = null) {
  const sheets = getSheetsClient();
  const targetId = resolveSpreadsheetId(spreadsheetId);
  const ranges = configs.map((c) => `'${c.sheetTab}'!A1:ZZ`);

  const res = await withQuotaRetry(() =>
    sheets.spreadsheets.values.batchGet({
      spreadsheetId: targetId,
      ranges
    })
  );

  const valueRanges = res.data.valueRanges || [];
  const result = {};

  for (let idx = 0; idx < configs.length; idx++) {
    const config = configs[idx];
    const values = valueRanges[idx]?.values || [];
    const headers = values.length > 0 && values[0].length > 0 ? values[0] : config.columns;
    const dataRows = values.length > 1 ? values.slice(1) : [];

    const list = [];
    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      if (!row || row.every((cell) => cell === '' || cell === undefined || cell === null)) continue;
      const obj = rowToObject(headers, row, config);
      if (!obj.id) continue;
      list.push(obj);
    }
    result[config.name] = list;
  }

  return result;
}

async function createRecord(config, payload, spreadsheetId = null) {
  const sheets = getSheetsClient();
  const targetId = resolveSpreadsheetId(spreadsheetId);
  const { headers: rawHeaders } = await readAllRows(config, targetId);
  const now = new Date().toISOString();
  const record = {
    ...payload,
    id: payload.id ? String(payload.id) : crypto.randomUUID(),
    createdAt: payload.createdAt || now,
    updatedAt: now
  };
  const headers = await syncMissingHeaders(sheets, targetId, config, rawHeaders, [record]);

  const row = objectToRow(headers, record);
  const endCol = columnIndexToLetter(Math.max(headers.length - 1, 0));

  await sheets.spreadsheets.values.append({
    spreadsheetId: targetId,
    range: `'${config.sheetTab}'!A:${endCol}`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] }
  });

  return record;
}

async function updateRecord(config, id, payload, spreadsheetId = null) {
  const sheets = getSheetsClient();
  const targetId = resolveSpreadsheetId(spreadsheetId);
  const { headers: rawHeaders, items } = await readAllRows(config, targetId);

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
  const headers = await syncMissingHeaders(sheets, targetId, config, rawHeaders, [updated]);

  const row = objectToRow(headers, updated);
  const endCol = columnIndexToLetter(Math.max(headers.length - 1, 0));

  await sheets.spreadsheets.values.update({
    spreadsheetId: targetId,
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
  const targetLower = String(tabName || '').trim().toLowerCase();
  const sheetList = meta.data.sheets || [];
  const sheet =
    sheetList.find((s) => s.properties && s.properties.title === tabName) ||
    sheetList.find((s) => s.properties && String(s.properties.title || '').trim().toLowerCase() === targetLower);
  if (!sheet) {
    throw new Error(`Sheet tab "${tabName}" does not exist.`);
  }
  return sheet.properties.sheetId;
}

async function deleteRecord(config, id, spreadsheetId = null) {
  const sheets = getSheetsClient();
  const targetId = resolveSpreadsheetId(spreadsheetId);
  const { items } = await readAllRows(config, targetId);

  const targets = items.filter((entry) => String(entry.data.id) === String(id));
  if (targets.length === 0) {
    return false;
  }

  // Delete from bottom to top so earlier row indices do not shift
  targets.sort((a, b) => b.rowNumber - a.rowNumber);

  const sheetNumericId = await getSheetNumericId(sheets, targetId, config.sheetTab);
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: targetId,
    requestBody: {
      requests: targets.map((target) => ({
        deleteDimension: {
          range: {
            sheetId: sheetNumericId,
            dimension: 'ROWS',
            startIndex: target.rowNumber - 1,
            endIndex: target.rowNumber
          }
        }
      }))
    }
  });

  return true;
}

async function batchUpsertRecords(config, records, spreadsheetId = null) {
  const sheets = getSheetsClient();
  const targetId = resolveSpreadsheetId(spreadsheetId);
  const { headers: rawHeaders, items } = await readAllRows(config, targetId);
  const headers = await syncMissingHeaders(sheets, targetId, config, rawHeaders, records);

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
      spreadsheetId: targetId,
      requestBody: {
        valueInputOption: 'RAW',
        data: updateData
      }
    });
  }

  if (appendRows.length > 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: targetId,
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
  getDriveClient,
  getSheetId,
  resolveSpreadsheetId,
  ensureTabsAndHeaders,
  readAllRows,
  listRecords,
  batchListRecords,
  createRecord,
  updateRecord,
  deleteRecord,
  batchUpsertRecords
};
