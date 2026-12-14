/**
 * Local development server (serves static files + Vercel-compatible /api/* routes)
 * Usage: node server.js [port]
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

// Load .env if present for local development
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    }
  }
} catch (_) {}

const loginHandler = require('./api/login');
const logoutHandler = require('./api/logout');
const meHandler = require('./api/me');
const bootstrapHandler = require('./api/bootstrap');
const resourceHandler = require('./api/[resource]');

const PORT = process.env.PORT || 3000;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

const server = http.createServer(async (req, res) => {
  const reqPath = req.url.split('?')[0].split('#')[0];

  if (reqPath === '/api/login') return loginHandler(req, res);
  if (reqPath === '/api/logout') return logoutHandler(req, res);
  if (reqPath === '/api/me') return meHandler(req, res);
  if (reqPath === '/api/bootstrap') return bootstrapHandler(req, res);
  if (reqPath === '/api/offline-database') return require('./api/offline-database')(req, res);
  if (reqPath.startsWith('/api/')) return resourceHandler(req, res);

  let staticPath = reqPath === '/' ? '/index.html' : reqPath;
  const filePath = path.join(__dirname, staticPath);

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0'
    });

    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}/`);
});
