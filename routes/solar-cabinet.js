'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const store = require('../lib/store');
const model = require('../lib/solar-cabinet');
const CabinetPlan = require('../public/js/cabinet-plan');
const { sendJson, readJsonBody, requireAdmin } = require('../lib/http-helpers');

const designsFile = path.join(__dirname, '..', 'data', 'cabinet-designs.json');
const statuses = ['new', 'review', 'done'];
const parameters = { dcDrop: [0.3, 5], acDrop: [0.3, 5], batteryDrop: [0.3, 3], reserve: [10, 50], pvFactor: [1.25, 2] };

function readDesigns() {
  try { return JSON.parse(fs.readFileSync(designsFile, 'utf8')); }
  catch (err) { if (err.code === 'ENOENT') return []; throw err; }
}

function writeDesigns(rows) {
  const temp = designsFile + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(rows, null, 2), { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temp, designsFile);
  } catch (err) {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
    throw err;
  }
}

function parseSettings(body) {
  const { enabled } = body ?? {};
  if (typeof enabled !== 'boolean') throw new TypeError('Chọn trạng thái công cụ.');
  const next = { enabled, equipment: {} };
  for (const [key, [min, max]] of Object.entries(parameters)) {
    const value = body[key];
    if (!Number.isFinite(value) || value < min || value > max) throw new TypeError('Thông số cài đặt nằm ngoài khoảng cho phép.');
    next[key] = value;
  }
  for (const [key, sample] of Object.entries(model.settings.equipment)) {
    const part = body.equipment?.[key];
    if (!part || typeof part.name !== 'string' || !part.name.trim() || part.name.length > 120 ||
        !Number.isInteger(part.modules) || part.modules < (sample.modules ? 1 : 0) || part.modules > (sample.modules ? 24 : 0) ||
        !Number.isInteger(part.price) || part.price < 0 || part.price > 1e9) {
      throw new TypeError('Kiểm tra tên, bề rộng module DIN và đơn giá của ' + sample.name + '.');
    }
    next.equipment[key] = { name: part.name.trim(), modules: part.modules, price: part.price, label: sample.label };
  }
  return next;
}

async function handleCabinetPublic(req, res, pathname, method) {
  if (!['/api/cabinet', '/api/cabinet/calculate', '/api/cabinet/designs'].includes(pathname)) return false;
  const cfg = store.loadConfig().cabinet;
  if (!cfg.enabled) {
    sendJson(res, 404, { error: 'Công cụ thiết kế tủ điện đang tạm đóng.' });
    return true;
  }
  if (pathname === '/api/cabinet' && method === 'GET') {
    sendJson(res, 200, { fields: model.fields, sample: model.sample });
    return true;
  }
  if (method !== 'POST' || pathname === '/api/cabinet') return false;
  const body = await readJsonBody(req, pathname === '/api/cabinet/designs' ? 192 * 1024 : 32 * 1024);
  let input;
  try { input = model.parseInputs(body?.input); }
  catch (err) {
    sendJson(res, 400, { error: err.message });
    return true;
  }
  const result = model.calculate(input, cfg);
  if (pathname === '/api/cabinet/calculate') {
    sendJson(res, 200, { result });
    return true;
  }
  if (body.revision !== result.revision) {
    sendJson(res, 409, { error: 'Cấu hình vật tư vừa thay đổi. Tính lại phương án trước khi gửi.' });
    return true;
  }
  try { result.plan = CabinetPlan.sanitize(CabinetPlan.create(result), body.plan); }
  catch (err) { sendJson(res, 400, { error: err.message }); return true; }
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 25) : '';
  const project = typeof body.project === 'string' ? body.project.trim().slice(0, 160) : '';
  if (name.length < 2 || !/^\+?[\d .()-]+$/.test(phone) || !/^\d{9,15}$/.test(phone.replace(/\D/g, ''))) {
    sendJson(res, 400, { error: 'Nhập họ tên và số điện thoại hợp lệ để gửi phương án.' });
    return true;
  }
  const rows = readDesigns();
  const saved = rows.find(row => row.phone.replace(/\D/g, '') === phone.replace(/\D/g, '') &&
    row.name === name && row.project === project && row.result.revision === result.revision &&
    JSON.stringify(row.result.input) === JSON.stringify(input) &&
    JSON.stringify(row.result.plan) === JSON.stringify(result.plan) &&
    Date.now() - Date.parse(row.createdAt) < 120000);
  if (saved) {
    sendJson(res, 200, { id: saved.id });
    return true;
  }
  if (rows.length >= 500) {
    sendJson(res, 503, { error: 'Hộp nhận phương án đã đầy. Vui lòng liên hệ hotline.' });
    return true;
  }
  const id = randomUUID();
  rows.unshift({ id, createdAt: new Date().toISOString(), name, phone, project, status: 'new', note: '', result });
  writeDesigns(rows);
  sendJson(res, 201, { id });
  return true;
}

async function handleCabinetAdmin(req, res, pathname, method, authState) {
  if (!['/api/admin/cabinet', '/api/admin/cabinet/designs'].includes(pathname)) return false;
  if (!requireAdmin(req, res, authState, 'cabinet')) return true;
  if (pathname === '/api/admin/cabinet') {
    if (method === 'GET') {
      sendJson(res, 200, { settings: store.loadConfig().cabinet, parameters });
      return true;
    }
    if (method !== 'PUT') return false;
    const body = await readJsonBody(req, 32 * 1024);
    let next;
    try { next = parseSettings(body); }
    catch (err) { sendJson(res, 400, { error: err.message }); return true; }
    const current = store.loadConfig().cabinet;
    if (body.revision !== (current.revision ?? 0)) {
      sendJson(res, 409, { error: 'Cấu hình vừa thay đổi ở phiên khác. Hãy tải lại rồi chỉnh sửa.' });
      return true;
    }
    next.revision = (current.revision ?? 0) + 1;
    sendJson(res, 200, { settings: store.saveConfig({ cabinet: next }).cabinet });
    return true;
  }
  if (method === 'GET') {
    sendJson(res, 200, { designs: readDesigns() });
    return true;
  }
  if (method !== 'PATCH' && method !== 'DELETE') return false;
  const body = await readJsonBody(req, 32 * 1024);
  const rows = readDesigns();
  const index = rows.findIndex(item => item.id === body?.id);
  if (index < 0) {
    sendJson(res, 404, { error: 'Không tìm thấy phương án.' });
    return true;
  }
  if (method === 'DELETE') {
    rows.splice(index, 1);
  } else {
    if (!statuses.includes(body.status) || typeof body.note !== 'string') {
      sendJson(res, 400, { error: 'Trạng thái hoặc ghi chú không hợp lệ.' });
      return true;
    }
    if (body.revision !== (rows[index].revision ?? 0)) {
      sendJson(res, 409, { error: 'Hồ sơ vừa thay đổi. Hãy tải lại danh sách.' });
      return true;
    }
    rows[index] = { ...rows[index], status: body.status, note: body.note.trim().slice(0, 2000), revision: (rows[index].revision ?? 0) + 1 };
  }
  writeDesigns(rows);
  sendJson(res, 200, method === 'DELETE' ? { ok: true } : { design: rows[index] });
  return true;
}

module.exports = { handleCabinetPublic, handleCabinetAdmin };
