'use strict';

const store = require('../lib/store');
const { isDeepStrictEqual } = require('node:util');
const { sendJson, readJsonBody, requireAdmin } = require('../lib/http-helpers');

function configHasConflict(current, patch, expected) {
  return Object.entries(expected).some(([section, fields]) => {
    const update = patch[section];
    if (!update || !fields || typeof fields !== 'object') return false;
    return Object.entries(fields).some(([field, previous]) => {
      if (!Object.hasOwn(update, field)) return false;
      const currentValue = current[section]?.[field];
      return !isDeepStrictEqual(currentValue, previous) && !isDeepStrictEqual(currentValue, update[field]);
    });
  });
}

async function handleAdminConfig(req, res, pathname, method, authState) {
  if (pathname === '/api/admin/config' && (method === 'PUT' || method === 'POST')) {
    const user = requireAdmin(req, res, authState, ['layout', 'tariffs']);
    if (!user) return true;
    const input = await readJsonBody(req, 1024 * 1024);
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return sendJson(res, 400, { error: 'Dữ liệu cấu hình không hợp lệ.' }), true;
    }
    const { expectedConfig, ...body } = input;
    const patch = {};
    if (user.role === 'admin' || user.permissions.includes('layout')) {
      if (typeof body.hero?.title === 'string') patch.hero = { title: body.hero.title };
      if (body.sections && typeof body.sections === 'object' && !Array.isArray(body.sections)) {
        patch.sections = body.sections;
      }
    }
    if (user.role === 'admin' || user.permissions.includes('tariffs')) {
      if (body.defaults && typeof body.defaults === 'object' && !Array.isArray(body.defaults)) patch.defaults = body.defaults;
      if (body.tariffs && typeof body.tariffs === 'object' && !Array.isArray(body.tariffs)) patch.tariffs = body.tariffs;
    }
    if (!Object.keys(patch).length) {
      return sendJson(res, 400, { error: 'Không có cấu hình hợp lệ để lưu.' }), true;
    }
    const current = store.loadConfig();
    if (expectedConfig && configHasConflict(current, patch, expectedConfig)) {
      return sendJson(res, 409, { error: 'Mục bạn đang lưu đã được thay đổi ở phiên Admin khác. Hãy tải lại trang để xem bản mới trước khi sửa tiếp.' }), true;
    }
    const updated = store.saveConfig(patch);
    return sendJson(res, 200, { ok: true, config: store.getPublicConfig(updated) }), true;
  }

  if (pathname === '/api/admin/reset' && method === 'POST') {
    if (!requireAdmin(req, res, authState, 'SUPER_ADMIN')) return true;
    const updated = store.resetConfig();
    return sendJson(res, 200, { ok: true, config: store.getPublicConfig(updated) }), true;
  }

  return false;
}

module.exports = { handleAdminConfig };
