/**
 * Batch Bootstrap Endpoint: GET /api/bootstrap
 * Reads all core workspace tabs in ONE Google Sheets values.batchGet call.
 */
const { getResourceConfig } = require('./_lib/resources');
const { batchListRecords, getSheetId } = require('./_lib/sheets');
const { verifyRequestAuth, sendJson } = require('./_lib/auth');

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

  const auth = verifyRequestAuth(req);
  if (!auth) {
    return sendJson(res, 401, { error: 'Unauthorized. Please log in.' });
  }

  try {
    const targetSheetId = auth.sheetId && String(auth.sheetId).trim()
      ? String(auth.sheetId).trim()
      : getSheetId();

    const configs = BOOTSTRAP_RESOURCES.map((name) => getResourceConfig(name)).filter(Boolean);
    const resources = await batchListRecords(configs, targetSheetId);

    return sendJson(res, 200, { resources });
  } catch (err) {
    console.error('GET /api/bootstrap error:', err);
    return sendJson(res, 500, { error: err.message || 'Failed to bootstrap workspace data.' });
  }
};
