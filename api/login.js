const bcrypt = require('bcryptjs');
const { getResourceConfig } = require('./_lib/resources');
const {
  listRecords,
  updateRecord,
  batchUpsertRecords
} = require('./_lib/sheets');
const { listRecords: listLegacyRecords, getSheetId: getLegacyMasterSheetId } = require('./_lib/legacy-sheets');
const { extractSheetId } = require('./_lib/drive');
const { signToken, setAuthCookie, sendJson, readJsonBody } = require('./_lib/auth');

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
    let users = await listRecords(usersConfig);

    // First login on a new Supabase project imports the central account list
    // from Google Sheets. The migration page then copies the remaining resources.
    if (users.length === 0) {
      const legacyUsers = await listLegacyRecords(usersConfig);
      const masterSheetId = getLegacyMasterSheetId();
      const safeLegacyUsers = legacyUsers.map((item) => {
        // The Supabase system workspace replaces the old shared master sheet.
        // Keep user-specific workspace IDs, but never leave the old master ID here.
        return extractSheetId(item.sheetId) === masterSheetId
          ? { ...item, sheetId: '' }
          : item;
      });
      if (safeLegacyUsers.length > 0) {
        await batchUpsertRecords(usersConfig, safeLegacyUsers);
        users = await listRecords(usersConfig);
      }
    }

    const user = users.find((u) => String(u.username || '').trim().toLowerCase() === username);

    if (!user) {
      return sendJson(res, 401, { error: 'Invalid username or password.' });
    }

    const status = String(user.status || 'ACTIVE').trim().toUpperCase();
    if (status === 'INACTIVE' || status === 'DISABLED' || status === 'SUSPENDED') {
      return sendJson(res, 403, { error: 'This account is currently disabled.' });
    }

    const hash = String(user.passwordHash || '');
    const hasBcryptHash = /^\$2[aby]\$\d{2}\$/.test(hash);
    const isMatch = hasBcryptHash
      ? await bcrypt.compare(password, hash)
      : Boolean(hash) && password === hash;

    if (!isMatch) {
      return sendJson(res, 401, { error: 'Invalid username or password.' });
    }

    const now = new Date().toISOString();
    const updates = { lastLogin: now };
    if (!hasBcryptHash) {
      updates.passwordHash = await bcrypt.hash(password, 10);
      updates.sessionVersion = (Number(user.sessionVersion) || 0) + 1;
      user.passwordHash = updates.passwordHash;
      user.sessionVersion = updates.sessionVersion;
    }
    try {
      await updateRecord(usersConfig, user.id, updates);
      user.lastLogin = now;
    } catch (err) {
      if (!hasBcryptHash) throw err;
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