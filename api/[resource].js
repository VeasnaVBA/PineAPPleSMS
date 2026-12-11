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
const { provisionUserWorkspaceSheet, extractSheetId, deleteUserWorkspaceSheet } = require('./_lib/drive');
const { getAuthenticatedUser, sendJson, readJsonBody } = require('./_lib/auth');

const VALID_ROLES = new Set(['ADMIN', 'DIRECTOR', 'TEACHER', 'OFFICER']);

function sanitizeRecord(resourceName, record) {
  if (resourceName === 'users' && record) {
    const { passwordHash, password, sessionVersion, ...safe } = record;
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

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

async function prepareUserPayload(body, isCreate = false) {
  const next = { ...body };
  delete next.passwordHash; // Never accept a client-supplied password hash.

  if (next.username !== undefined) {
    next.username = String(next.username).trim().toLowerCase();
    if (next.username.length < 3 || !/^[a-z0-9_.-]+$/.test(next.username)) {
      throw badRequest('Username must be at least 3 characters and use only letters, numbers, periods, underscores, or hyphens.');
    }
  }
  if (next.role !== undefined) {
    next.role = String(next.role).trim().toUpperCase();
    if (!VALID_ROLES.has(next.role)) throw badRequest('Invalid account role.');
  }
  if (next.status !== undefined) {
    next.status = String(next.status).trim().toUpperCase();
    if (!['ACTIVE', 'INACTIVE', 'DISABLED', 'SUSPENDED'].includes(next.status)) {
      throw badRequest('Invalid account status.');
    }
  }

  if (next.password !== undefined && String(next.password).trim() !== '') {
    const password = String(next.password).trim();
    if (password.length < 4) throw badRequest('Password must be at least 4 characters long.');
    next.passwordHash = await bcrypt.hash(password, 10);
  } else if (isCreate) {
    throw badRequest('Password is required when creating a user.');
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
  if (config.scope === 'system') return getSheetId();

  const userRole = String(auth.role || '').toUpperCase();
  const querySheetId = extractQueryParam(req, 'sheetId');
  if (userRole === 'ADMIN') {
    if (querySheetId) return extractSheetId(querySheetId);
    return String(auth.sheetId || '').trim() || getSheetId();
  }

  // Never send an unconfigured non-admin account to the shared master sheet.
  const assignedSheetId = extractSheetId(auth.sheetId);
  return assignedSheetId && assignedSheetId !== getSheetId() ? assignedSheetId : null;
}

function isActiveAdmin(user) {
  return String(user?.role || '').toUpperCase() === 'ADMIN' &&
    String(user?.status || 'ACTIVE').trim().toUpperCase() === 'ACTIVE';
}

function securityValueChanged(current, next, field) {
  if (next[field] === undefined) return false;
  return JSON.stringify(current[field] ?? null) !== JSON.stringify(next[field] ?? null);
}

module.exports = async function handler(req, res) {
  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth) return sendJson(res, 401, { error: 'Unauthorized. Please log in again.' });

    const resourceName = extractResourceName(req);
    const config = getResourceConfig(resourceName);
    if (!config) return sendJson(res, 404, { error: `Unknown resource: ${resourceName}` });

    const userRole = String(auth.role || '').toUpperCase();
    const method = String(req.method || 'GET').toUpperCase();
    const targetSheetId = resolveTargetSpreadsheetId(config, auth, req);
    if (!targetSheetId) {
      return sendJson(res, 403, { error: 'This account has no assigned Google Sheets workspace. Ask an administrator to configure it.' });
    }

    if (method === 'GET') {
      if (config.readRoles && !config.readRoles.includes(userRole)) {
        return sendJson(res, 403, { error: `Forbidden: ${userRole} cannot read ${resourceName}.` });
      }
      const records = await listRecords(config, targetSheetId);
      const data = records.map((record) => sanitizeRecord(resourceName, record));
      return sendJson(res, 200, { data });
    }

    if (config.writeRoles && !config.writeRoles.includes(userRole)) {
      return sendJson(res, 403, { error: `Forbidden: ${userRole} has read-only access to ${resourceName}.` });
    }

    const body = await readJsonBody(req);

    if (method === 'POST') {
      if (Array.isArray(body.items)) {
        if (resourceName === 'users') {
          return sendJson(res, 400, { error: 'Create user accounts one at a time so each account can be validated and its workspace provisioned.' });
        }
        const prepared = [];
        for (let i = 0; i < body.items.length; i++) {
          const item = body.items[i];
          const missing = validateRequired(config, item);
          if (missing.length > 0) {
            return sendJson(res, 400, { error: `Item ${i + 1} missing required fields: ${missing.join(', ')}` });
          }
          prepared.push(item);
        }
        const saved = await batchUpsertRecords(config, prepared, targetSheetId);
        return sendJson(res, 201, { data: saved.map((record) => sanitizeRecord(resourceName, record)) });
      }

      const missing = validateRequired(config, body);
      if (missing.length > 0) {
        return sendJson(res, 400, { error: `Missing required fields: ${missing.join(', ')}` });
      }

      let payload = body;
      if (resourceName === 'users') {
        payload = await prepareUserPayload(body, true);
        payload.sessionVersion = 0;

        const existingUsers = await listRecords(config, targetSheetId);
        if (existingUsers.some((user) => String(user.username || '').trim().toLowerCase() === payload.username)) {
          return sendJson(res, 409, { error: 'Username already exists.' });
        }
        if (payload.role !== 'ADMIN' && extractSheetId(payload.sheetId) === getSheetId()) {
          return sendJson(res, 400, { error: 'A non-admin account cannot use the shared master spreadsheet as its workspace.' });
        }

        const provision = await provisionUserWorkspaceSheet({
          username: payload.username,
          role: payload.role,
          sheetId: payload.sheetId
        });
        if (provision.warning) {
          return sendJson(res, 503, { error: provision.warning });
        }
        if (provision.sheetId) payload.sheetId = provision.sheetId;
      }

      const created = await createRecord(config, payload, targetSheetId);
      return sendJson(res, 201, {
        data: sanitizeRecord(resourceName, created),
        warning: null
      });
    }

    if (method === 'PUT') {
      const id = extractId(req, body);
      if (!id) return sendJson(res, 400, { error: 'Record id is required for update.' });

      let payload = { ...body };
      if (resourceName === 'users') {
        const users = await listRecords(config, targetSheetId);
        const current = users.find((user) => String(user.id) === String(id));
        if (!current) return sendJson(res, 404, { error: `users record not found: ${id}` });

        payload = await prepareUserPayload(payload, false);
        if (payload.username !== undefined && payload.username !== current.username) {
          return sendJson(res, 400, { error: 'Username changes are not supported.' });
        }
        delete payload.username;

        if (payload.sheetId !== undefined && String(payload.sheetId).trim() !== '') {
          const effectiveRoleForWorkspace = String(payload.role || current.role || '').toUpperCase();
          if (effectiveRoleForWorkspace !== 'ADMIN' && extractSheetId(payload.sheetId) === getSheetId()) {
            return sendJson(res, 400, { error: 'A non-admin account cannot use the shared master spreadsheet as its workspace.' });
          }
          const provision = await provisionUserWorkspaceSheet({
            username: current.username,
            role: payload.role || current.role,
            sheetId: payload.sheetId
          });
          if (provision.warning) return sendJson(res, 503, { error: provision.warning });
          payload.sheetId = provision.sheetId;
        }

        const activeAdminCount = users.filter(isActiveAdmin).length;
        const nextRole = String(payload.role ?? current.role ?? '').toUpperCase();
        const nextStatus = String(payload.status ?? current.status ?? 'ACTIVE').toUpperCase();
        if (isActiveAdmin(current) && activeAdminCount <= 1 &&
            (nextRole !== 'ADMIN' || nextStatus !== 'ACTIVE')) {
          return sendJson(res, 409, { error: 'Cannot disable or change the role of the last active Admin account.' });
        }

        const sensitiveFields = ['passwordHash', 'role', 'status', 'sheetId', 'classId', 'assignedClassId', 'permissions'];
        if (sensitiveFields.some((field) => securityValueChanged(current, payload, field))) {
          payload.sessionVersion = (Number(current.sessionVersion) || 0) + 1;
        }
      }

      const updated = await updateRecord(config, id, payload, targetSheetId);
      if (!updated) return sendJson(res, 404, { error: `${resourceName} record not found: ${id}` });
      return sendJson(res, 200, { data: sanitizeRecord(resourceName, updated) });
    }

    if (method === 'DELETE') {
      const id = extractId(req, body);
      if (!id) return sendJson(res, 400, { error: 'Record id is required for delete.' });

      let workspaceDeleted = false;
      let workspaceRetained = false;
      if (resourceName === 'users') {
        const users = await listRecords(config, targetSheetId);
        const targetUser = users.find((user) => String(user.id) === String(id));
        if (!targetUser) return sendJson(res, 404, { error: `users record not found: ${id}` });
        if (String(targetUser.role || '').toUpperCase() === 'ADMIN') {
          return sendJson(res, 403, { error: 'Admin accounts cannot be deleted from this screen.' });
        }

        const deleteWorkspace = String(extractQueryParam(req, 'deleteWorkspace') || '').toLowerCase() === 'true';
        const assignedSheetId = extractSheetId(targetUser.sheetId);
        if (deleteWorkspace && assignedSheetId && assignedSheetId === getSheetId()) {
          return sendJson(res, 409, { error: 'This account points to the shared master spreadsheet. Reassign its workspace before deleting Drive data.' });
        }
        if (deleteWorkspace && assignedSheetId) {
          workspaceDeleted = await deleteUserWorkspaceSheet(assignedSheetId);
        } else {
          workspaceRetained = Boolean(assignedSheetId);
        }
      }

      const deleted = await deleteRecord(config, id, targetSheetId);
      return sendJson(res, 200, {
        ok: true,
        id,
        deleted: Boolean(deleted),
        ...(resourceName === 'users' ? { workspaceDeleted, workspaceRetained } : {})
      });
    }

    return sendJson(res, 405, { error: `Method ${method} not allowed` });
  } catch (err) {
    console.error(`${req.method || 'request'} ${req.url || ''} error:`, err);
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Request failed.' });
  }
};
