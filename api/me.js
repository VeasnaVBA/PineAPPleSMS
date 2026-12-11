const { getAuthenticatedUser, sendJson } = require('./_lib/auth');

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, password, sessionVersion, ...safe } = user;
  return safe;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return sendJson(res, 401, { error: 'Session expired or account disabled.' });
    }
    return sendJson(res, 200, { user: sanitizeUser(user) });
  } catch (err) {
    console.error('Auth me error:', err);
    return sendJson(res, 500, { error: err.message || 'Failed to verify session.' });
  }
};
