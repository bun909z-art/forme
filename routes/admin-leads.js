'use strict';

const leadStore = require('../lib/leads');
const { sendJson, readJsonBody, requireAdmin } = require('../lib/http-helpers');

async function handleAdminLeads(req, res, pathname, method, authState) {
  // ---------- CUSTOMER LEADS ----------
  if (pathname === '/api/admin/leads' && method === 'GET') {
    if (!requireAdmin(req, res, authState, ['leads'])) return true;
    return sendJson(res, 200, { leads: leadStore.loadLeads() }), true;
  }
  if (pathname === '/api/admin/leads' && (method === 'PUT' || method === 'PATCH')) {
    const curUser = requireAdmin(req, res, authState, ['leads']);
    if (!curUser) return true;
    const body = await readJsonBody(req, 64 * 1024);
    if (curUser.role !== 'admin') delete body.assignedTo;
    const { id, status, adminNote, assignedTo } = body;
    const updated = leadStore.updateLead(String(id || ''), { status, adminNote, assignedTo });
    if (!updated) return sendJson(res, 404, { error: 'Không tìm thấy khách hàng.' }), true;
    return sendJson(res, 200, { ok: true, lead: updated }), true;
  }
  if (pathname === '/api/admin/leads' && method === 'DELETE') {
    if (!requireAdmin(req, res, authState, ['leads'])) return true;
    const body = await readJsonBody(req, 16 * 1024);
    return sendJson(res, 200, { ok: true, leads: leadStore.deleteLead(String(body.id || '')) }), true;
  }
  if (pathname === '/api/admin/leads/export.csv' && (method === 'GET' || method === 'POST')) {
    if (!requireAdmin(req, res, authState, ['leads'])) return true;
    let leads = leadStore.loadLeads();
    if (method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      if (!Array.isArray(body?.ids) || body.ids.length > 500 || body.ids.some(id => typeof id !== 'string' || !id || id.length > 80)) {
        return sendJson(res, 400, { error: 'Danh sách khách hàng xuất CSV không hợp lệ.' }), true;
      }
      const ids = new Set(body.ids);
      leads = leads.filter(lead => ids.has(lead.id));
    }
    const csv = leadStore.toLeadsCsv(leads);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="khach-hang-tu-van-${new Date().toISOString().slice(0, 10)}.csv"`
    });
    res.end(csv);
    return true;
  }

  return false;
}

module.exports = { handleAdminLeads };
