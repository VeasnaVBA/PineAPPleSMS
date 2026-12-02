/**
 * JWT & httpOnly Cookie Authentication Helper
 * Uses env var AUTH_SECRET.
 */
const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'pinesms_token';

function getAuthSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || !String(secret).trim()) {
    throw new Error('Missing required environment variable: AUTH_SECRET');
  }
  return String(secret);
}

function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const cookies = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  });
  return cookies;
}

function signToken(user) {
  const payload = {
    id: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    role: String(user.role || 'TEACHER').toUpperCase(),
    classId: user.classId || null,
    assignedClassId: user.assignedClassId || user.classId || null,
    sheetId: user.sheetId || ''
  };
  return jwt.sign(payload, getAuthSecret(), { expiresIn: '7d' });
}

function verifyRequestAuth(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    return jwt.verify(token, getAuthSecret());
  } catch {
    return null;
  }
}

function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${7 * 24 * 60 * 60}`
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAuthCookie(res) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

module.exports = {
  COOKIE_NAME,
  signToken,
  verifyRequestAuth,
  setAuthCookie,
  clearAuthCookie,
  sendJson,
  readJsonBody
};
