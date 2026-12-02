const { clearAuthCookie, sendJson } = require('./_lib/auth');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  clearAuthCookie(res);
  return sendJson(res, 200, { ok: true });
};
