'use strict';

const fs = require('fs');
const path = require('path');
const auth = require('./auth');
const store = require('./store');
const siteTheme = require('../public/js/site-theme');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveThemedHtml(res, filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(PUBLIC_DIR))) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(resolved, 'utf8', (err, html) => {
    if (err) { res.writeHead(404); res.end('Not Found'); return; }
    const cfg = store.loadConfig();
    const { variables, dark, coordinated } = siteTheme.resolve(cfg);
    const declarations = Object.entries(variables).map(([key, value]) => `${key}:${value}`).join(';');
    let out = html.replace('</head>', `<style id="hqServerTheme">:root{${declarations}}</style>\n</head>`);
    const metaColor = coordinated ? variables['--theme-band'] : variables['--primary'];
    out = out.replace(/<meta name="theme-color" content="[^"]*"/, `<meta name="theme-color" content="${metaColor}"`);
    const demoOff = cfg.sections?.showSolarDemo === false;
    const bodyClasses = [dark && 'dark-mode', coordinated && 'coordinated-theme',
      cfg.branding?.showAdminLink === true && 'show-admin-link',
      demoOff && 'solar-demo-off'].filter(Boolean).join(' ');
    if (!cfg.cabinet.enabled) out = out.replace(/(<a href="\/tu-dien-solar"[^>]*)(>)/g, '$1 hidden$2');
    if (bodyClasses) out = out.replace('<body>', `<body class="${bodyClasses}">`);
    const buf = Buffer.from(out, 'utf8');
    const page = path.basename(resolved);
    const unavailable = (demoOff && page === 'demo.html') || (!cfg.cabinet.enabled && page === 'solar-cabinet.html');
    res.writeHead(unavailable ? 404 : 200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    });
    res.end(buf);
  });
}

function serveFile(res, filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(PUBLIC_DIR))) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const noCache = ['.html', '.css', '.js'].includes(ext);
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': content.length,
      'Cache-Control': noCache ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
    });
    res.end(content);
  });
}

function requireAdmin(req, res, authState, requiredPerms = null) {
  const user = auth.getSessionUser(req, authState);
  if (!user) {
    sendJson(res, 401, { error: 'Vui lòng đăng nhập trang quản trị.' });
    return null;
  }
  if (requiredPerms && !auth.hasPermission(user, requiredPerms)) {
    sendJson(res, 403, { error: 'Tài khoản của bạn không có quyền thực hiện thao tác này.' });
    return null;
  }
  return user;
}

module.exports = {
  PUBLIC_DIR,
  sendJson,
  readJsonBody,
  serveThemedHtml,
  serveFile,
  requireAdmin
};
