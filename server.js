const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'Uploaded_Bills');
const STATE_FILE = path.join(DATA_DIR, 'dashboard-state.json');
const PORT = Number(process.env.PORT) || 4173;
const AUTH_HASH = '8421f67c2fabbe6439e5a10179278edbc15e5a7b107c9d8b33b666d869b4f138';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function readState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    }
  } catch (err) {
    console.error('Error reading state:', err);
  }
  return null;
}

function writeState(payload) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(payload, null, 2), 'utf8');
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // API: GET /api/state
  if (urlPath === '/api/state' && req.method === 'GET') {
    const state = readState();
    return sendJson(res, 200, { ok: true, state });
  }

  // API: POST /api/state
  if (urlPath === '/api/state' && req.method === 'POST') {
    const token = req.headers['x-auth-token'];
    if (token !== AUTH_HASH) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    }
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        if (!parsed || typeof parsed !== 'object') {
          return sendJson(res, 400, { ok: false, error: 'Invalid payload' });
        }
        const saved = {
          items: Array.isArray(parsed.items) ? parsed.items : undefined,
          bills: Array.isArray(parsed.bills) ? parsed.bills : undefined,
          remarks: parsed.remarks && typeof parsed.remarks === 'object' ? parsed.remarks : {},
          updatedAt: new Date().toISOString()
        };
        writeState(saved);
        return sendJson(res, 200, { ok: true, updatedAt: saved.updatedAt });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
      }
    });
    return;
  }

  // API: POST /api/upload-bill
  if (urlPath === '/api/upload-bill' && req.method === 'POST') {
    const token = req.headers['x-auth-token'];
    if (token !== AUTH_HASH) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    }
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 25 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const rawName = String(parsed.fileName || 'bill.pdf').replace(/[^a-zA-Z0-9._ -]/g, '_');
        const safeName = `${Date.now()}_${rawName}`;
        const b64 = String(parsed.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
        if (!b64) {
          return sendJson(res, 400, { ok: false, error: 'Missing file data' });
        }
        const dest = path.join(UPLOAD_DIR, safeName);
        fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
        return sendJson(res, 200, { ok: true, file: `Uploaded_Bills/${safeName}` });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: 'Upload failed' });
      }
    });
    return;
  }

  // Static files (index.html, logo, sidebar-bg, and all 86 bills)
  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(urlPath);
  } catch (_) {
    res.writeHead(400);
    return res.end('Bad Request');
  }

  const rel = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const full = path.resolve(ROOT, rel);

  if (!full.startsWith(path.resolve(ROOT)) || full.startsWith(DATA_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }

  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Disposition': 'inline',
    'X-Frame-Options': 'SAMEORIGIN'
  });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`V2V London Project Dashboard running on port ${PORT}`);
});
