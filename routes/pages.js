'use strict';

const fs = require('fs');
const path = require('path');
const { PUBLIC_DIR, serveThemedHtml, serveFile } = require('../lib/http-helpers');

function handlePagesAndStatic(res, pathname) {
  if (['/', '/tuvan', '/tuvan/', '/index.html'].includes(pathname)) {
    serveThemedHtml(res, path.join(PUBLIC_DIR, 'index.html'));
    return true;
  }

  if (pathname === '/demo' || pathname === '/demo/' || pathname === '/demo.html') {
    return serveThemedHtml(res, path.join(PUBLIC_DIR, 'demo.html')), true;
  }

  if (['/tu-dien-solar', '/tu-dien-solar/', '/solar-cabinet.html'].includes(pathname)) {
    serveThemedHtml(res, path.join(PUBLIC_DIR, 'solar-cabinet.html'));
    return true;
  }

  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'admin.html')), true;
  }

  const safeRel = pathname.replace(/^\/+/, '');
  const candidate = path.join(PUBLIC_DIR, safeRel);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return serveFile(res, candidate), true;
  }

  return false;
}

module.exports = { handlePagesAndStatic };
