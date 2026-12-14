const bcrypt = require('bcryptjs');
const { getResourceConfig } = require('./_lib/resources');
const {
  listRecords,
  createRecord,
  updateRecord,
  deleteRecord,
  batchUpsertRecords,
  getSheetId
} = require('./_lib/sheets');
const { provisionUserWorkspaceSheet, extractSheetId } = require('./_lib/drive');
const { verifyRequestAuth, sendJson, readJsonBody } = require('./_lib/auth');

function sanitizeRecord(resourceName, record) {
  if (resourceName === 'users' && record) {
    const { passwordHash, password, ...safe } = record;
    return safe;
  }
  return record;
}

function validateRequired(config, item) {
  const missing = [];
  for (const field of config.required || []) {
    const val = item?.[field];
    if (val === undefined || val === null || String(val).trim() === '') {
      missing.push(field);
    }
  }
  return missing;
}

async function prepareUserPayload(body, isCreate = false) {
  const next = { ...body };
  if (next.username !== undefined) {
    next.username = String(next.username).trim().toLowerCase();
  }
  if (next.role !== undefined) {
    next.role = String(next.role).trim().toUpperCase();
  }
  if (next.password && String(next.password).trim() !== '') {
    next.passwordHash = await bcrypt.hash(String(next.password), 10);
  } else if (isCreate && !next.passwordHash) {
    throw new Error('Password is required when creating a user.');
  }
  delete next.password;
  return next;
}

function extractResourceName(req) {
  if (req.query && req.query.resource) {
    return Array.isArray(req.query.resource) ? req.query.resource[0] : req.query.resource;
  }
  const pathname = String(req.url || '').split('?')[0];
  const match = pathname.match(/^\/api\/([^/]+)/);
  return match ? match[1] : '';
}

function extractId(req, body) {
  if (req.query && req.query.id) {
    return Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  }
  const urlParts = String(req.url || '').split('?');
  if (urlParts[1]) {
    const params = new URLSearchParams(urlParts[1]);
    if (params.get('id')) return params.get('id');
  }
  return body?.id || null;
}

function extractQueryParam(req, name) {
  if (req.query && req.query[name]) {
    return Array.isArray(req.query[name]) ? req.query[name][0] : req.query[name];
  }
  const urlParts = String(req.url || '').split('?');
  if (urlParts[1]) {
    const params = new URLSearchParams(urlParts[1]);
    if (params.get(name)) return params.get(name);
  }
  return null;
}

function resolveTargetSpreadsheetId(config, auth, req) {
  if (config.scope === 'system') {
    return getSheetId();
  }
  const userRole = String(auth.role || '').toUpperCase();
  const querySheetId = extractQueryParam(req, 'sheetId');
  if (userRole === 'ADMIN' && querySheetId) {
    return extractSheetId(querySheetId);
  }
  if (auth.sheetId && String(auth.sheetId).trim()) {
    return String(auth.sheetId).trim();
  }
  return getSheetId();
}

module.exports = async function handler(req, res) {
  const auth = verifyRequestAuth(req);
  if (!auth) {
    return sendJson(res, 401, { error: 'Unauthorized. Please log in.' });
  }

  const resourceName = extractResourceName(req);
  const config = getResourceConfig(resourceName);
  if (!config) {
    return sendJson(res, 404, { error: `Unknown resource: ${resourceName}` });
  }

  const userRole = String(auth.role || '').toUpperCase();
  const method = String(req.method || 'GET').toUpperCase();
  const targetSheetId = resolveTargetSpreadsheetId(config, auth, req);

  if (method === 'GET') {
    if (config.readRoles && !config.readRoles.includes(userRole)) {
      return sendJson(res, 403, { error: `Forbidden: ${userRole} cannot read ${resourceName}.` });
    }
    try {
      if (resourceName === 'settings' && extractQueryParam(req, 'key') === 'role_permissions') {
        const settings = await listRecords(config, getSheetId());
        const record = settings.find((item) => item.key === 'role_permissions');
        return sendJson(res, 200, { data: record || null });
      }
      const records = await listRecords(config, targetSheetId);
      const data = records.map((r) => sanitizeRecord(resourceName, r));
      return sendJson(res, 200, { data });
    } catch (err) {
      console.error(`GET /api/${resourceName} error:`, err);
      return sendJson(res, 500, { error: err.message || `Failed to load ${resourceName}.` });
    }
  }

  if (config.writeRoles && !config.writeRoles.includes(userRole)) {
    return sendJson(res, 403, { error: `Forbidden: ${userRole} has read-only access to ${resourceName}.` });
  }

  try {
    const body = await readJsonBody(req);

    if (method === 'POST') {
      if (Array.isArray(body.items)) {
        const prepared = [];
        for (let i = 0; i < body.items.length; i++) {
          let item = body.items[i];
          const missing = validateRequired(config, item);
          if (missing.length > 0) {
            return sendJson(res, 400, {
              error: `Item ${i + 1} missing required fields: ${missing.join(', ')}`
            });
          }
          if (resourceName === 'users') {
            item = await prepareUserPayload(item, !item.id);
          }
          prepared.push(item);
        }
        const saved = await batchUpsertRecords(config, prepared, targetSheetId);
        return sendJson(res, 201, {
          data: saved.map((r) => sanitizeRecord(resourceName, r))
        });
      }

      const missing = validateRequired(config, body);
      if (missing.length > 0) {
        return sendJson(res, 400, {
          error: `Missing required fields: ${missing.join(', ')}`
        });
      }

      let payload = body;
      let provisionWarning = null;
      if (resourceName === 'users') {
        const existingUsers = await listRecords(config, targetSheetId);
        const dup = existingUsers.find(
          (u) => String(u.username || '').trim().toLowerCase() === String(body.username || '').trim().toLowerCase()
        );
        if (dup) {
          return sendJson(res, 409, { error: 'Username already exists.' });
        }
        payload = await prepareUserPayload(body, true);
        const prov = await provisionUserWorkspaceSheet({
          username: payload.username,
          role: payload.role,
          sheetId: payload.sheetId
        });
        if (prov.sheetId) payload.sheetId = prov.sheetId;
        provisionWarning = prov.warning;
      }

      const created = await createRecord(config, payload, targetSheetId);
      return sendJson(res, 201, {
        data: sanitizeRecord(resourceName, created),
        warning: provisionWarning
      });
    }

    if (method === 'PUT') {
      const id = extractId(req, body);
      if (!id) {
        return sendJson(res, 400, { error: 'Record id is required for update.' });
      }

      let payload = { ...body };
      if (resourceName === 'users') {
        payload = await prepareUserPayload(payload, false);
        if (payload.sheetId !== undefined && String(payload.sheetId).trim() !== '') {
          const prov = await provisionUserWorkspaceSheet({
            username: payload.username,
            role: payload.role,
            sheetId: payload.sheetId
          });
          payload.sheetId = prov.sheetId;
        }
      }

      const updated = await updateRecord(config, id, payload, targetSheetId);
      if (!updated) {
        return sendJson(res, 404, { error: `${resourceName} record not found: ${id}` });
      }

      return sendJson(res, 200, { data: sanitizeRecord(resourceName, updated) });
    }

    if (method === 'DELETE') {
      const id = extractId(req, body);
      if (!id) {
        return sendJson(res, 400, { error: 'Record id is required for delete.' });
      }

      const deleted = await deleteRecord(config, id, targetSheetId);
      return sendJson(res, 200, { ok: true, id, deleted: Boolean(deleted) });
    }

    return sendJson(res, 405, { error: `Method ${method} not allowed` });
  } catch (err) {
    console.error(`${method} /api/${resourceName} error:`, err);
    return sendJson(res, 500, { error: err.message || `Failed to process ${resourceName} request.` });
  }
};
