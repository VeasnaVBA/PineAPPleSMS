/**
 * Batch Bootstrap Endpoint: GET /api/bootstrap
 * Reads all core workspace tabs in ONE Google Sheets values.batchGet call.
 */
const { getResourceConfig } = require('./_lib/resources');
const { batchListRecords, getSheetId } = require('./_lib/sheets');
const { extractSheetId } = require('./_lib/drive');
const { getAuthenticatedUser, sendJson } = require('./_lib/auth');

const BOOTSTRAP_RESOURCES = [
  'schools',
  'teachers',
  'classes',
  'groups',
  'subjects',
  'academic_years',
  'settings',
  'card_settings',
  'report_settings'
];

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth) {
      return sendJson(res, 401, { error: 'Unauthorized. Please log in again.' });
    }

    const userRole = String(auth.role || '').toUpperCase();
    const assignedSheetId = extractSheetId(auth.sheetId);
    const targetSheetId = userRole === 'ADMIN'
      ? (assignedSheetId || getSheetId())
      : (assignedSheetId && assignedSheetId !== getSheetId() ? assignedSheetId : '');
    if (!targetSheetId) {
      return sendJson(res, 403, { error: 'This account has no assigned Google Sheets workspace. Ask an administrator to configure it.' });
    }

    const configs = BOOTSTRAP_RESOURCES.map((name) => getResourceConfig(name)).filter(Boolean);
    const resources = await batchListRecords(configs, targetSheetId);

    return sendJson(res, 200, { resources });
  } catch (err) {
    console.error('GET /api/bootstrap error:', err);
    return sendJson(res, 500, { error: err.message || 'Failed to bootstrap workspace data.' });
  }
};
