'use strict';

const auth = require('../lib/auth');
const store = require('../lib/store');
const { sendJson, readJsonBody, requireAdmin } = require('../lib/http-helpers');

async function handleAdminAuth(req, res, pathname, method, authState) {
  if (pathname === '/api/admin/me' && method === 'GET') {
    const user = auth.getSessionUser(req, authState);
    return sendJson(res, 200, {
      authenticated: Boolean(user),
      username: user ? user.username : null,
      user: user || null
    }), true;
  }

  if (pathname === '/api/admin/login' && method === 'POST') {
    const body = await readJsonBody(req, 16 * 1024);
    const username = String(body.username !== undefined ? body.username : 'admin').trim().toLowerCase();
    if (!username) return sendJson(res, 400, { error: 'Vui lòng nhập tên đăng nhập.' }), true;
    const password = String(body.password || '');
    const found = (authState.users || []).find(u => u && String(u.username).toLowerCase() === username);
    if (!found || !auth.verifyPassword(password, found.passwordHash)) {
      return sendJson(res, 401, { error: 'Tên đăng nhập hoặc mật khẩu không đúng.' }), true;
    }
    if (found.active === false) {
      return sendJson(res, 403, { error: 'Tài khoản này đang bị tạm khóa. Liên hệ Admin.' }), true;
    }
    const token = auth.createSessionToken(authState.sessionSecret, found.username);
    auth.setSessionCookie(res, token, req);
    const safeUser = {
      username: found.username,
      displayName: found.displayName || found.username,
      role: found.role === 'admin' ? 'admin' : 'staff',
      permissions: found.role === 'admin' ? auth.ALL_PERMISSIONS.slice() : (Array.isArray(found.permissions) ? found.permissions : [])
    };
    return sendJson(res, 200, { ok: true, username: safeUser.username, user: safeUser, token }), true;
  }

  if (pathname === '/api/admin/logout' && method === 'POST') {
    auth.revokeSession(req);
    auth.clearSessionCookie(res, req);
    return sendJson(res, 200, { ok: true }), true;
  }

  if (pathname === '/api/admin/password' && method === 'POST') {
    const curUser = requireAdmin(req, res, authState);
    if (!curUser) return true;
    const body = await readJsonBody(req, 16 * 1024);
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const record = (authState.users || []).find(u => u && String(u.username).toLowerCase() === curUser.username.toLowerCase());
    if (!record || !auth.verifyPassword(currentPassword, record.passwordHash)) {
      return sendJson(res, 400, { error: 'Mật khẩu hiện tại không đúng.' }), true;
    }
    if (newPassword.length < 6) {
      return sendJson(res, 400, { error: 'Mật khẩu mới cần tối thiểu 6 ký tự.' }), true;
    }
    record.passwordHash = auth.hashPassword(newPassword);
    if (record.username === 'admin') authState.passwordHash = record.passwordHash;
    store.saveAuth(authState);
    return sendJson(res, 200, { ok: true, message: 'Đã cập nhật mật khẩu thành công.' }), true;
  }

  // Accounts available for assigning quote requests.
  if (pathname === '/api/admin/users' && method === 'GET') {
    if (!requireAdmin(req, res, authState, 'SUPER_ADMIN')) return true;
    const list = (authState.users || []).map(u => ({
      username: u.username,
      displayName: u.displayName || u.username
    }));
    return sendJson(res, 200, { users: list }), true;
  }

  return false;
}

module.exports = { handleAdminAuth };
