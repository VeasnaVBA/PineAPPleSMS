const SYSTEM_WORKSPACE_ID = 'system';

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error('Missing required environment variable: ' + name);
  }
  return String(value).trim();
}

function getSupabaseUrl() {
  return getRequiredEnv('SUPABASE_URL').replace(/\/+$/, '');
}

function getSupabaseSecret() {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || getRequiredEnv('SUPABASE_SECRET_KEY');
}

async function supabaseRequest(path, options = {}) {
  const url = getSupabaseUrl() + '/rest/v1/' + String(path).replace(/^\/+/, '');
  const secret = getSupabaseSecret();
  const headers = {
    apikey: secret,
    Accept: 'application/json',
    ...(options.headers || {})
  };
  if (!secret.startsWith('sb_secret_') && !secret.startsWith('sb_publishable_')) {
    headers.Authorization = 'Bearer ' + secret;
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { ...options, headers });
  if (response.status === 204) return null;
  const text = await response.text();
  if (!response.ok) {
    let detail = text;
    try {
      const parsed = JSON.parse(text);
      detail = parsed.message || parsed.details || parsed.hint || parsed.code || text;
    } catch {}
    throw new Error('Supabase request failed (' + response.status + '): ' + String(detail).slice(0, 500));
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Supabase returned an invalid JSON response.');
  }
}

function queryString(params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    query.set(key, value);
  }
  return query.toString();
}

module.exports = {
  SYSTEM_WORKSPACE_ID,
  getSupabaseUrl,
  supabaseRequest,
  queryString
};