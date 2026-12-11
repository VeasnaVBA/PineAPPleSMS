/**
 * Supabase Postgres data layer.
 * Keeps the existing resource API contract; workspace_id isolates each user's records.
 */
const crypto = require('crypto');
const { SYSTEM_WORKSPACE_ID, supabaseRequest, queryString } = require('./supabase');

function getSheetId() {
  return SYSTEM_WORKSPACE_ID;
}

function resolveSpreadsheetId(overrideId) {
  return overrideId && String(overrideId).trim()
    ? String(overrideId).trim()
    : SYSTEM_WORKSPACE_ID;
}

async function readWorkspaceRows(config, workspaceId) {
  const workspace = resolveSpreadsheetId(workspaceId);
  const rows = [];
  let offset = 0;
  const pageSize = 500;
  while (true) {
    const query = queryString({
      select: 'id,data',
      workspace_id: 'eq.' + workspace,
      resource: 'eq.' + config.name,
      order: 'id.asc'
    });
    const page = await supabaseRequest('app_records?' + query, {
      headers: {
        Range: offset + '-' + (offset + pageSize - 1),
        'Range-Unit': 'items'
      }
    });
    const items = Array.isArray(page) ? page : [];
    rows.push(...items);
    if (items.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

async function listRecords(config, workspaceId = null) {
  const rows = await readWorkspaceRows(config, workspaceId);
  return rows.map((row) => row.data && typeof row.data === 'object' ? row.data : {});
}

async function batchListRecords(configs, workspaceId = null) {
  const entries = await Promise.all(configs.map(async (config) => [
    config.name,
    await listRecords(config, workspaceId)
  ]));
  return Object.fromEntries(entries);
}

async function readOne(config, id, workspaceId) {
  const query = queryString({
    select: 'id,data',
    workspace_id: 'eq.' + resolveSpreadsheetId(workspaceId),
    resource: 'eq.' + config.name,
    id: 'eq.' + String(id),
    limit: '1'
  });
  const rows = await supabaseRequest('app_records?' + query);
  return Array.isArray(rows) && rows[0] ? rows[0].data : null;
}

function makeRecord(payload, existing = null) {
  const now = new Date().toISOString();
  return {
    ...(existing || {}),
    ...(payload || {}),
    id: String((payload && payload.id) || (existing && existing.id) || crypto.randomUUID()),
    createdAt: (existing && existing.createdAt) || (payload && payload.createdAt) || now,
    updatedAt: now
  };
}

async function upsertRows(config, records, workspaceId) {
  if (!records.length) return [];
  const workspace = resolveSpreadsheetId(workspaceId);
  const rows = records.map((record) => ({
    workspace_id: workspace,
    resource: config.name,
    id: String(record.id),
    data: record
  }));
  const query = queryString({ on_conflict: 'workspace_id,resource,id' });
  const result = await supabaseRequest('app_records?' + query, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(rows)
  });
  return Array.isArray(result) ? result.map((row) => row.data) : records;
}

async function createRecord(config, payload, workspaceId = null) {
  const record = makeRecord(payload);
  await upsertRows(config, [record], workspaceId);
  return record;
}

async function updateRecord(config, id, payload, workspaceId = null) {
  const existing = await readOne(config, id, workspaceId);
  if (!existing) return null;
  const record = makeRecord({ ...(payload || {}), id: existing.id }, existing);
  await upsertRows(config, [record], workspaceId);
  return record;
}

async function deleteRecord(config, id, workspaceId = null) {
  const query = queryString({
    workspace_id: 'eq.' + resolveSpreadsheetId(workspaceId),
    resource: 'eq.' + config.name,
    id: 'eq.' + String(id)
  });
  const deleted = await supabaseRequest('app_records?' + query, {
    method: 'DELETE',
    headers: { Prefer: 'return=representation' }
  });
  return Array.isArray(deleted) ? deleted.length > 0 : false;
}

async function batchUpsertRecords(config, records, workspaceId = null) {
  const existing = await listRecords(config, workspaceId);
  const existingById = new Map(existing.map((record) => [String(record.id), record]));
  const now = new Date().toISOString();
  const prepared = records.map((item) => {
    const prior = item && item.id ? existingById.get(String(item.id)) : null;
    return {
      ...(prior || {}),
      ...(item || {}),
      id: String((item && item.id) || crypto.randomUUID()),
      createdAt: (prior && prior.createdAt) || (item && item.createdAt) || now,
      updatedAt: now
    };
  });
  const saved = [];
  for (let i = 0; i < prepared.length; i += 200) {
    saved.push(...await upsertRows(config, prepared.slice(i, i + 200), workspaceId));
  }
  return saved;
}

async function deleteWorkspaceRecords(workspaceId) {
  const workspace = resolveSpreadsheetId(workspaceId);
  const recordsQuery = queryString({ workspace_id: 'eq.' + workspace });
  await supabaseRequest('app_records?' + recordsQuery, { method: 'DELETE' });
  const migrationsQuery = queryString({ workspace_id: 'eq.' + workspace });
  await supabaseRequest('app_migrations?' + migrationsQuery, { method: 'DELETE' });
  return true;
}

// Retained as harmless compatibility for callers that previously initialized Sheets tabs.
async function ensureTabsAndHeaders() {
  return true;
}

async function readAllRows(config, workspaceId = null) {
  const rows = await listRecords(config, workspaceId);
  return {
    headers: config.columns || [],
    items: rows.map((data, index) => ({ rowNumber: index + 2, data }))
  };
}

module.exports = {
  getSheetId,
  resolveSpreadsheetId,
  ensureTabsAndHeaders,
  readAllRows,
  listRecords,
  batchListRecords,
  createRecord,
  updateRecord,
  deleteRecord,
  batchUpsertRecords,
  deleteWorkspaceRecords
};