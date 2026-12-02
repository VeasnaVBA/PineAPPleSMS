const { getResourceConfig } = require('./_lib/resources');
const { listRecords } = require('./_lib/sheets');
const { verifyRequestAuth, sendJson } = require('./_lib/auth');

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, password, ...safe } = user;
  return safe;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const auth = verifyRequestAuth(req);
  if (!auth) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  try {
    const usersConfig = getResourceConfig('users');
    const users = await listRecords(usersConfig);
    const user = users.find((u) => String(u.id) === String(auth.id));

    if (!user) {
      return sendJson(res, 401, { error: 'User account no longer exists.' });
    }

    const status = String(user.status || 'ACTIVE').trim().toUpperCase();
    if (status === 'INACTIVE' || status === 'DISABLED' || status === 'SUSPENDED') {
      return sendJson(res, 403, { error: 'Account disabled.' });
    }

    return sendJson(res, 200, { user: sanitizeUser(user) });
  } catch (err) {
    console.error('Auth me error:', err);
    return sendJson(res, 500, { error: err.message || 'Failed to verify session.' });
  }
};
