const bcrypt = require('bcryptjs');
const { createHash, timingSafeEqual } = require('crypto');
const { getResourceConfig } = require('./_lib/resources');
const { readAllRows, updateRecordFromEntry } = require('./_lib/sheets');
const { signToken, setAuthCookie, sendJson, readJsonBody } = require('./_lib/auth');
const { findUserWorkspaceSheet } = require('./_lib/drive');

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, password, ...safe } = user;
  return safe;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!username || !password) {
      return sendJson(res, 400, { error: 'Username and password are required.' });
    }

    const usersConfig = getResourceConfig('users');
    const { headers, items } = await readAllRows(usersConfig);
    const userEntry = items.find((entry) =>
      String(entry.data.username || '').trim().toLowerCase() === username
    );
    const user = userEntry?.data;

    if (!user) {
      return sendJson(res, 401, { error: 'Invalid username or password.' });
    }

    const status = String(user.status || 'ACTIVE').trim().toUpperCase();
    if (status === 'INACTIVE' || status === 'DISABLED' || status === 'SUSPENDED') {
      return sendJson(res, 403, { error: 'This account is currently disabled.' });
    }

    const hash = String(user.passwordHash || '');
    const legacy = /^[a-f0-9]{64}$/i.test(hash);
    const isMatch = legacy
      ? timingSafeEqual(createHash('sha256').update(password).digest(), Buffer.from(hash, 'hex'))
      : hash.startsWith('$2') && await bcrypt.compare(password, hash);

    if (!isMatch) {
      return sendJson(res, 401, { error: 'Invalid username or password.' });
    }

    const now = new Date().toISOString();
    try {
      if (!user.sheetId && String(user.role).toUpperCase() !== 'ADMIN') {
        user.sheetId = await findUserWorkspaceSheet(user.username);
      }
      await updateRecordFromEntry(
        usersConfig,
        { ...userEntry, headers },
        {
          lastLogin: now,
          ...(user.sheetId ? { sheetId: user.sheetId } : {}),
          ...(legacy ? { passwordHash: await bcrypt.hash(password, 10), password: '' } : {})
        }
      );
      user.lastLogin = now;
    } catch (err) {
      if (legacy) throw err;
      console.warn('Could not update lastLogin:', err.message);
    }

    const token = signToken(user);
    setAuthCookie(res, token);

    return sendJson(res, 200, { user: sanitizeUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    return sendJson(res, 500, { error: err.message || 'Authentication failed.' });
  }
};
