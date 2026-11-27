(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const TOKEN_KEY = 'hq_admin_token_v1';
  const EDITOR_KEYS = ['hero', 'sections', 'defaults', 'tariffs'];
  const TAB_INFO = {
    calculator: ['Tính Pin Lưu Trữ', 'Quản lý cấu hình tính pin và hồ sơ báo giá.'],
    demo: ['Demo 3D', 'Quản lý quyền truy cập mô phỏng điện mặt trời.'],
    cabinet: ['Thiết Kế Tủ Điện Solar', 'Quản lý thông số, đơn giá và phương án khách gửi.']
  };

  let CONFIG = null;
  let savedEditorConfig = null;
  let LEADS = [];
  let USERS = [];
  let leadsReady = false;
  let CURRENT_USER = null;
  let dirty = false;
  let editRevision = 0;
  let configSaving = false;
  let activeTab = '';
  let previewOpen = !window.matchMedia('(max-width: 980px)').matches;

  function can(permission) {
    return Boolean(CURRENT_USER && (CURRENT_USER.role === 'admin' || CURRENT_USER.permissions?.includes(permission)));
  }

  function normalizeSearch(value) {
    return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/đ/g, 'd').trim();
  }

  function editorConfig() {
    return Object.fromEntries(EDITOR_KEYS.map(key => [key, CONFIG[key]]));
  }

  function snapshotEditorConfig() {
    const snapshot = JSON.parse(JSON.stringify(editorConfig()));
    delete snapshot.sections.showSolarDemo;
    return snapshot;
  }

  function configChanges(before, after) {
    const patch = {}, expectedConfig = {};
    for (const key of EDITOR_KEYS) {
      for (const [field, value] of Object.entries(after[key] || {})) {
        const previous = before[key]?.[field];
        if (JSON.stringify(value) === JSON.stringify(previous)) continue;
        (patch[key] ||= {})[field] = value;
        (expectedConfig[key] ||= {})[field] = previous;
      }
    }
    return { patch, expectedConfig };
  }

  function authHeaders(headers = {}) {
    const token = getStoredToken();
    return token ? { ...headers, Authorization: `Bearer ${token}` } : headers;
  }

  function downloadFile(blob, filename) {
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  function getStoredToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
  }
  function setStoredToken(t) {
    try {
      if (t) { sessionStorage.setItem(TOKEN_KEY, t); localStorage.setItem(TOKEN_KEY, t); }
      else { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); }
    } catch {}
  }

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function setDirty(val) {
    dirty = val;
    if (val) editRevision++;
    $('dirtyPill').hidden = !val;
    $('btnSave').disabled = !dirty || configSaving;
  }

  function renderDemoStatus(updating = false) {
    if (!CONFIG) return;
    const enabled = CONFIG.sections.showSolarDemo !== false;
    const status = $('demoStatus');
    status.textContent = enabled ? 'Đang bật' : 'Đang tắt';
    status.dataset.enabled = String(enabled);
    $('adminDemoLink').hidden = !enabled;
    const button = $('btnToggleDemo');
    button.textContent = updating ? 'Đang cập nhật…' : (enabled ? 'Tắt Demo 3D' : 'Bật Demo 3D');
    button.disabled = configSaving || !can('layout');
  }

  function escapeAttr(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function pushPreview() {
    const frame = $('previewFrame');
    if (frame.contentWindow && CONFIG && !$('adminPreview').hidden) {
      const config = CONFIG;
      frame.contentWindow.postMessage({ type: 'HQ_PREVIEW_CONFIG', config }, window.location.origin);
    }
  }

  async function api(url, opts = {}) {
    const headers = authHeaders({ 'Content-Type': 'application/json', ...opts.headers });
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      ...opts,
      headers
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Lỗi máy chủ (${res.status}).`);
    return data;
  }

  // ---------- AUTH ----------
  function setAuthView(authed) {
    $('loginScreen').hidden = authed;
    $('adminApp').hidden = !authed;
  }

  async function checkSession() {
    try {
      const me = await api('/api/admin/me');
      if (me.authenticated && me.user) {
        CURRENT_USER = me.user;
        setAuthView(true);
        await loadAdminData();
      } else {
        CURRENT_USER = null;
        setStoredToken('');
        setAuthView(false);
      }
    } catch (err) {
      setAuthView(false);
      if ($('loginErr') && err && err.message) $('loginErr').textContent = err.message;
    }
  }

  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('loginErr').textContent = '';
    if ($('btnLogin').disabled) return;
    setStoredToken('');
    CURRENT_USER = null;
    const unameVal = $('loginUser') ? $('loginUser').value.trim() : '';
    if (!unameVal) { $('loginErr').textContent = 'Vui lòng nhập tên đăng nhập.'; return; }
    $('btnLogin').disabled = true;
    $('btnLogin').textContent = 'Đang đăng nhập…';
    try {
      const res = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username: unameVal, password: $('loginPass').value })
      });
      if (res.token) setStoredToken(res.token);
      CURRENT_USER = res.user || null;
      $('loginPass').value = '';
      setAuthView(true);
      await loadAdminData();
    } catch (err) {
      $('loginErr').textContent = err.message || 'Đăng nhập thất bại.';
    } finally {
      $('btnLogin').disabled = false;
      $('btnLogin').textContent = 'Đăng nhập';
    }
  });

  $('btnLogout').onclick = async () => {
    $('btnLogout').disabled = true;
    try {
      await api('/api/admin/logout', { method: 'POST' });
    } catch (err) {
      toast('Không thể đăng xuất. ' + err.message);
      $('btnLogout').disabled = false;
      return;
    }
    CURRENT_USER = null;
    USERS = [];
    setStoredToken('');
    if ($('loginErr')) $('loginErr').textContent = '';
    if ($('loginUser')) $('loginUser').value = '';
    if ($('loginPass')) $('loginPass').value = '';
    setAuthView(false);
    try { window.location.replace('/admin'); } catch {}
  };

  async function loadAdminData() {
    try {
      const [data, leadsData, usersData] = await Promise.all([
        api('/api/config'),
        can('leads') ? api('/api/admin/leads').catch(() => null) : null,
        CURRENT_USER?.role === 'admin' ? api('/api/admin/users').catch(() => null) : null
      ]);
      CONFIG = data.config;
      savedEditorConfig = snapshotEditorConfig();
      const brand = CONFIG.branding;
      document.title = `Quản trị website – ${brand.companyName}`;
      $('adminBrandLogo').src = brand.logoUrl;
      $('adminBrandLogo').alt = brand.companyName;
      $('adminFavicon').href = brand.faviconUrl;
      leadsReady = Array.isArray(leadsData?.leads);
      LEADS = leadsReady ? leadsData.leads : [];
      USERS = usersData?.users || [];
      populateForm();
      renderLeadsList();
      setDirty(false);
      applyPermissionsUI();
    } catch (err) {
      toast('Lỗi tải dữ liệu: ' + err.message);
    }
  }

  function populateForm() {
    const { hero: h, sections: s, defaults: d, tariffs: tar } = CONFIG;
    renderDemoStatus();
    setVal('h_title', h.title);
    [
      'showCustomerName', 'showCustomerPhone', 'showCustomerAddress', 'showQuickChips',
      'showSliders', 'showAdvancedSettings', 'showDayNightBar', 'showCalcSteps',
      'showTierTable', 'showScenarioTable',
      'showContactCta', 'showFooterNotes'
    ].forEach(k => setChk('s_' + k, s[k] !== false));

    [
      'card1Title', 'card2Title', 'resultTitle', 'tierTableTitle',
      'scenarioTableTitle'
    ].forEach(k => setVal('s_' + k, s[k] || ''));

    setVal('d_mode', d.mode || 'bill');
    setVal('d_bill', d.bill ?? 2000000);
    setVal('d_kwh', d.kwh ?? 625);
    setVal('d_mod', d.mod ?? 5.12);
    setVal('d_eve', d.eve ?? 70);
    setVal('d_dod', d.dod ?? 90);
    setVal('d_eff', d.eff ?? 95);
    setVal('d_vat', d.vat ?? 8);
    setVal('d_days', d.days ?? 30);
    setVal('d_billChips', (d.billChips || []).join(', '));
    setVal('d_kwhChips', (d.kwhChips || []).join(', '));
    setVal('d_scenarios', (d.scenarios || []).join(', '));
    setVal('tar_note', tar.note || '');
    renderTierEditor();

  }

  function setVal(id, v) { if ($(id)) $(id).value = v ?? ''; }
  function setChk(id, v) { if ($(id)) $(id).checked = Boolean(v); }

  function renderTierEditor() {
    const el = $('tierEditor');
    if (!el) return;
    const tiers = CONFIG.tariffs.tiers || [];
    el.innerHTML = tiers.map((t, i) => `
      <div class="list-item">
        <input type="text" class="f-input" style="flex:1.2" data-t-label="${i}" value="${escapeAttr(t.label)}" placeholder="Nhãn bậc">
        <input type="number" class="f-input" style="flex:0.8" data-t-size="${i}" value="${t.size ?? ''}" placeholder="∞">
        <input type="number" class="f-input" style="flex:1" data-t-price="${i}" value="${t.price}" placeholder="Giá đ">
        <button type="button" class="del-btn" data-del-tier="${i}" title="Xóa bậc">×</button>
      </div>
    `).join('');
    el.querySelectorAll('[data-t-label]').forEach(inp => {
      inp.oninput = () => { CONFIG.tariffs.tiers[+inp.dataset.tLabel].label = inp.value; setDirty(true); pushPreview(); };
    });
    el.querySelectorAll('[data-t-size]').forEach(inp => {
      inp.oninput = () => {
        const v = inp.value.trim();
        CONFIG.tariffs.tiers[+inp.dataset.tSize].size = v === '' ? null : Math.max(1, Number(v) || 100);
        setDirty(true); pushPreview();
      };
    });
    el.querySelectorAll('[data-t-price]').forEach(inp => {
      inp.oninput = () => {
        CONFIG.tariffs.tiers[+inp.dataset.tPrice].price = Math.max(0, Number(inp.value) || 0);
        setDirty(true); pushPreview();
      };
    });
    el.querySelectorAll('[data-del-tier]').forEach(btn => {
      btn.onclick = () => {
        if (CONFIG.tariffs.tiers.length <= 1) return toast('Cần ít nhất 1 bậc giá điện.');
        CONFIG.tariffs.tiers.splice(+btn.dataset.delTier, 1);
        renderTierEditor(); setDirty(true); pushPreview();
      };
    });
  }

  $('btnAddTier').onclick = () => {
    CONFIG.tariffs.tiers.push({ label: `Bậc ${CONFIG.tariffs.tiers.length + 1}`, size: null, price: 4000 });
    renderTierEditor(); setDirty(true); pushPreview();
  };

  const nfLead = new Intl.NumberFormat('vi-VN');
  function fmtLeadTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' · ' + d.toLocaleDateString('vi-VN');
    } catch { return iso; }
  }

  function getFilteredLeads() {
    const q = normalizeSearch($('leadSearch').value);
    const status = $('leadStatusFilter').value;
    const assignee = $('leadAssigneeFilter').value;
    const days = Number($('leadAgeFilter').value);
    const cutoff = Date.now() - days * 86400000;
    const phoneQuery = /^[+\d .()-]+$/.test(q) ? q.replace(/\D/g, '') : '';
    return LEADS.filter(lead => {
      if (status === 'quote_requested' ? !lead.quoteRequestedAt : status !== 'all' && (lead.status || 'new') !== status) return false;
      if (assignee !== 'all' && (lead.assignedTo || 'admin') !== assignee) return false;
      if (days && !(Date.parse(lead.createdAt || lead.updatedAt) >= cutoff)) return false;
      if (!q) return true;
      const text = normalizeSearch([lead.customerName, lead.customerPhone, lead.customerAddress, lead.adminNote].join(' '));
      return text.includes(q) || Boolean(phoneQuery && String(lead.customerPhone || '').replace(/\D/g, '').includes(phoneQuery));
    });
  }

  function refreshLeadAssignees() {
    const select = $('leadAssigneeFilter');
    const selected = select.value;
    const names = new Map(USERS.map(user => [user.username, user.displayName || user.username]));
    const usernames = [...new Set(LEADS.map(lead => lead.assignedTo || 'admin'))].sort();
    select.replaceChildren(new Option('Mọi người phụ trách', 'all'), ...usernames.map(username => new Option(names.get(username) || '@' + username, username)));
    select.value = usernames.includes(selected) ? selected : 'all';
  }

  function renderLeadsList() {
    const el = $('leadsListEditor');
    if (!el) return;
    if ($('leadsCount')) $('leadsCount').textContent = LEADS.length;
    if ($('kpiLeadTotal')) $('kpiLeadTotal').textContent = LEADS.length;
    if ($('kpiLeadNew')) $('kpiLeadNew').textContent = LEADS.filter(x => (x.status || 'new') === 'new').length;
    if ($('kpiLeadClosed')) $('kpiLeadClosed').textContent = LEADS.filter(x => x.status === 'closed').length;

    refreshLeadAssignees();
    const list = getFilteredLeads();
    $('leadResults').textContent = leadsReady ? `${list.length} / ${LEADS.length} khách hàng` : 'Không tải được khách hàng. Bấm Tải lại để thử lại.';
    $('btnExportLeads').disabled = !leadsReady || !list.length;

    el.innerHTML = list.map(l => {
      const phoneClean = String(l.customerPhone || '').replace(/[^\d+]/g, '');
      const zaloClean = phoneClean.replace(/[^\d]/g, '');
      const st = l.status || 'new';
      const stColor = st === 'closed' ? '#047857' : st === 'cancelled' ? '#B91C1C' : st === 'new' ? '#EA580C' : '#1D4ED8';
      return `<article class="list-item lead-record">
        <div class="lead-record-head">
          <div style="min-width:0">
            <h4>${escapeAttr(l.customerName)}</h4>
            <span class="lead-record-date">${escapeAttr(fmtLeadTime(l.updatedAt || l.createdAt))}</span>
          </div>
          <button type="button" class="del-btn" data-l-del="${escapeAttr(l.id)}" aria-label="Xóa khách hàng">×</button>
        </div>
        ${(l.customerPhone || l.customerAddress) ? `<div style="font-size:12px;color:#334155;display:flex;flex-direction:column;gap:3px">
          ${l.customerPhone ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span>📞 <b>${escapeAttr(l.customerPhone)}</b></span>${phoneClean ? `<a href="tel:${phoneClean}" style="font-size:11px;font-weight:700;color:#047857;text-decoration:none;background:#ECFDF5;padding:2px 7px;border-radius:99px">Gọi</a>` : ''}${zaloClean ? `<a href="https://zalo.me/${zaloClean}" target="_blank" rel="noopener" style="font-size:11px;font-weight:700;color:#0369A1;text-decoration:none;background:#E0F2FE;padding:2px 7px;border-radius:99px">Zalo</a>` : ''}</div>` : ''}
          ${l.customerAddress ? `<div>📍 ${escapeAttr(l.customerAddress)}</div>` : ''}
        </div>` : ''}
        <div class="lead-record-energy">
          <div>⚡ Hóa đơn: <b>${nfLead.format(l.billTotal || 0)} đ/tháng</b> (${nfLead.format(l.kwhUsed || 0)} kWh)</div>
          <div>🔋 Pin lưu trữ cần: <b>${Number(l.batNeededKwh || 0).toFixed(1)} kWh</b> (${l.modulesCount || 0} × ${l.moduleKwh || 5.12} kWh · tối ${l.evePct ?? 70}%)</div>
        </div>
        ${l.quoteRequestedAt ? `<div style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:8px;padding:7px 9px;font-size:12px;color:#9A3412">
          <strong>Khách yêu cầu báo giá</strong> · ${escapeAttr(fmtLeadTime(l.quoteRequestedAt))}
        </div>` : ''}
        ${(!CURRENT_USER || CURRENT_USER.role === 'admin') ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:11.5px">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
            <span style="font-weight:700;color:#475569">👤 Phụ trách:</span>
            <select class="f-input" data-l-assign="${escapeAttr(l.id)}" style="width:auto;padding:3px 7px;font-size:11.5px">
              ${(USERS && USERS.length ? USERS : [{ username: 'admin', displayName: 'admin' }]).map(u => `<option value="${escapeAttr(u.username)}" ${(l.assignedTo || 'admin') === u.username ? 'selected' : ''}>@${escapeAttr(u.username)}</option>`).join('')}
            </select>
          </div>
        </div>` : ''}
        <div class="lead-record-edit">
          <select class="f-input" aria-label="Trạng thái chăm sóc" data-l-status="${escapeAttr(l.id)}" style="font-weight:700;color:${stColor}">
            <option value="new" ${st === 'new' ? 'selected' : ''}>🆕 Mới</option>
            <option value="contacted" ${st === 'contacted' ? 'selected' : ''}>📞 Đã liên hệ</option>
            <option value="quoted" ${st === 'quoted' ? 'selected' : ''}>📋 Đã báo giá</option>
            <option value="closed" ${st === 'closed' ? 'selected' : ''}>✅ Đã chốt</option>
            <option value="cancelled" ${st === 'cancelled' ? 'selected' : ''}>❌ Hủy</option>
          </select>
          <input type="text" class="f-input" aria-label="Ghi chú chăm sóc" data-l-note="${escapeAttr(l.id)}" value="${escapeAttr(l.adminNote || '')}" placeholder="Ghi chú chăm sóc khách">
        </div>
      </article>`;
    }).join('') || `<p class="hint adm-empty">${LEADS.length ? 'Không tìm thấy khách hàng phù hợp.' : 'Chưa có hồ sơ báo giá.'}</p>`;


    el.querySelectorAll('[data-l-assign]').forEach(sel => sel.onchange = async () => {
      const id = sel.dataset.lAssign, assignedTo = sel.value;
      sel.disabled = true;
      try {
        const { lead } = await api('/api/admin/leads', { method: 'PUT', body: JSON.stringify({ id, assignedTo }) });
        const item = LEADS.find(x => x.id === id);
        if (item) item.assignedTo = lead.assignedTo;
        toast(`Đã chuyển khách cho tài khoản @${assignedTo}.`);
      } catch (err) { toast(err.message); }
      renderLeadsList();
    });
    el.querySelectorAll('[data-l-status]').forEach(sel => sel.onchange = async () => {
      const id = sel.dataset.lStatus;
      const status = sel.value;
      sel.disabled = true;
      try {
        const { lead } = await api('/api/admin/leads', { method: 'PUT', body: JSON.stringify({ id, status }) });
        const item = LEADS.find(x => x.id === id);
        if (item) item.status = lead.status;
        toast('Đã cập nhật trạng thái khách hàng.');
      } catch (err) { toast(err.message); }
      renderLeadsList();
    });

    el.querySelectorAll('[data-l-note]').forEach(inp => inp.onchange = async () => {
      const id = inp.dataset.lNote;
      const adminNote = inp.value;
      try {
        const { lead } = await api('/api/admin/leads', { method: 'PUT', body: JSON.stringify({ id, adminNote }) });
        const item = LEADS.find(x => x.id === id);
        if (item) item.adminNote = lead.adminNote;
        toast('Đã lưu ghi chú khách hàng.');
      } catch (err) { toast(err.message); }
    });

    el.querySelectorAll('[data-l-del]').forEach(btn => btn.onclick = async () => {
      if (!confirm('Xóa bản ghi khách hàng này?')) return;
      try {
        const res = await api('/api/admin/leads', { method: 'DELETE', body: JSON.stringify({ id: btn.dataset.lDel }) });
        LEADS = res.leads || [];
        renderLeadsList();
        toast('Đã xóa dữ liệu khách hàng.');
      } catch (err) { toast(err.message); }
    });
  }

  $('leadSearch').oninput = renderLeadsList;
  ['leadStatusFilter', 'leadAssigneeFilter', 'leadAgeFilter'].forEach(id => { $(id).onchange = renderLeadsList; });
  if ($('btnRefreshLeads')) {
    $('btnRefreshLeads').onclick = async () => {
      try {
        const res = await api('/api/admin/leads');
        if (!Array.isArray(res.leads)) throw new Error('Danh sách khách hàng không hợp lệ.');
        LEADS = res.leads;
        leadsReady = true;
        renderLeadsList();
        toast(`Đã làm mới (${LEADS.length} khách hàng).`);
      } catch (err) { toast(err.message); }
    };
  }
  if ($('btnExportLeads')) {
    $('btnExportLeads').onclick = async () => {
      try {
        const ids = getFilteredLeads().map(lead => lead.id);
        if (!ids.length) return;
        const resp = await fetch('/api/admin/leads/export.csv', {
          method: 'POST', credentials: 'include', headers: authHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ ids })
        });
        if (!resp.ok) throw new Error('Không thể xuất CSV.');
        downloadFile(await resp.blob(), `khach-hang-tu-van-${new Date().toISOString().slice(0, 10)}.csv`);
      } catch (err) { toast(err.message); }
    };
  }


  function applyPermissionsUI() {
    const canEdit = can('layout') || can('tariffs');
    $('currentUserBadge').textContent = CURRENT_USER.displayName || CURRENT_USER.username;
    $('calculatorLayout').hidden = !can('layout');
    $('calculatorTariffs').hidden = !can('tariffs');
    $('calculatorLeads').hidden = !can('leads');
    $('adminMore').hidden = CURRENT_USER.role !== 'admin';
    tabs[0].hidden = !canEdit && !can('leads');
    tabs[1].hidden = !can('layout');
    tabs[2].hidden = !can('cabinet');
    const available = tabs.filter(button => !button.hidden);
    $('noFeatureAccess').hidden = available.length > 0;
    selectTab(available.find(button => button.dataset.tab === activeTab) || available[0]);
  }

  function bind(id, setter) {
    const el = $(id);
    if (!el) return;
    const evt = (el.type === 'checkbox' || el.tagName === 'SELECT') ? 'change' : 'input';
    el.addEventListener(evt, () => {
      if (!CONFIG) return;
      setter(el);
      setDirty(true);
      pushPreview();
    });
  }
  bind('h_title', el => { CONFIG.hero.title = el.value; });
  [
    'showCustomerName', 'showCustomerPhone', 'showCustomerAddress', 'showQuickChips',
    'showSliders', 'showAdvancedSettings', 'showDayNightBar', 'showCalcSteps',
    'showTierTable', 'showScenarioTable',
    'showContactCta', 'showFooterNotes'
  ].forEach(k => bind('s_' + k, el => { CONFIG.sections[k] = el.checked; }));

  [
    'card1Title', 'card2Title', 'resultTitle', 'tierTableTitle',
    'scenarioTableTitle'
  ].forEach(k => bind('s_' + k, el => { CONFIG.sections[k] = el.value; }));

  bind('d_mode', el => { CONFIG.defaults.mode = el.value; });
  ['bill', 'kwh', 'mod', 'eve', 'dod', 'eff', 'vat', 'days'].forEach(k => {
    bind('d_' + k, el => { CONFIG.defaults[k] = Number(el.value) || 0; });
  });
  function parseNumList(str) {
    return str.split(',').map(s => Number(s.trim())).filter(n => !isNaN(n) && n > 0);
  }
  bind('d_billChips', el => { CONFIG.defaults.billChips = parseNumList(el.value); });
  bind('d_kwhChips', el => { CONFIG.defaults.kwhChips = parseNumList(el.value); });
  bind('d_scenarios', el => { CONFIG.defaults.scenarios = parseNumList(el.value).filter(n => n <= 100); });
  bind('tar_note', el => { CONFIG.tariffs.note = el.value; });

  async function toggleDemo() {
    if (!CONFIG || configSaving || !can('layout')) return;
    const showSolarDemo = CONFIG.sections.showSolarDemo === false;
    configSaving = true;
    $('btnSave').disabled = true;
    renderDemoStatus(true);
    try {
      const { config } = await api('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({ sections: { showSolarDemo } })
      });
      CONFIG.sections.showSolarDemo = config.sections.showSolarDemo;
      CONFIG.updatedAt = config.updatedAt;
      pushPreview();
      toast(showSolarDemo ? 'Đã bật Demo 3D.' : 'Đã tắt Demo 3D.');
    } catch (err) { toast(err.message); }
    finally {
      configSaving = false;
      $('btnSave').disabled = !dirty;
      renderDemoStatus();
    }
  }
  $('btnToggleDemo').addEventListener('click', toggleDemo);

  $('btnSave').onclick = async () => {
    if (!CONFIG || configSaving || !dirty) return;
    const baseConfig = savedEditorConfig;
    const sentConfig = snapshotEditorConfig();
    const { patch, expectedConfig } = configChanges(baseConfig, sentConfig);
    if (!Object.keys(patch).length) {
      setDirty(false);
      return;
    }
    const revision = editRevision;
    configSaving = true;
    $('btnSave').disabled = true;
    $('btnSave').textContent = 'Đang lưu…';
    renderDemoStatus();
    try {
      const res = await api('/api/admin/config', {
        method: 'PUT', body: JSON.stringify({ ...patch, expectedConfig })
      });
      const pending = editRevision === revision ? {} : configChanges(sentConfig, snapshotEditorConfig()).patch;
      CONFIG = res.config;
      savedEditorConfig = snapshotEditorConfig();
      for (const [key, fields] of Object.entries(pending)) {
        Object.assign(CONFIG[key], fields);
        for (const field of Object.keys(fields)) {
          if (!Object.hasOwn(patch[key] || {}, field)) savedEditorConfig[key][field] = baseConfig[key]?.[field];
        }
      }
      populateForm();
      setDirty(Object.keys(pending).length > 0);
      pushPreview();
      toast(dirty ? 'Đã lưu bản trước. Bạn vẫn có thay đổi chưa lưu.' : 'Đã lưu cấu hình.');
    } catch (err) { toast(err.message); }
    finally {
      configSaving = false;
      $('btnSave').disabled = !dirty;
      $('btnSave').textContent = 'Lưu cấu hình';
      renderDemoStatus();
    }
  };

  $('btnReset').onclick = async () => {
    if (configSaving || !confirm('Khôi phục cấu hình tính pin về mặc định ban đầu?')) return;
    try {
      const res = await api('/api/admin/reset', { method: 'POST' });
      CONFIG = res.config;
      savedEditorConfig = snapshotEditorConfig();
      $('adminMore').open = false;
      populateForm(); setDirty(false); pushPreview();
      toast('Đã khôi phục cấu hình mặc định.');
    } catch (err) { toast(err.message); }
  };

  const passwordDialog = $('passwordDialog');
  $('btnPassword').onclick = () => passwordDialog.showModal();
  $('btnClosePassword').onclick = () => passwordDialog.close();
  passwordDialog.addEventListener('close', () => {
    $('passForm').reset();
    $('passwordError').textContent = '';
  });

  $('passForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('passwordError').textContent = '';
    if ($('newPass').value !== $('confirmPass').value) {
      $('passwordError').textContent = 'Mật khẩu nhập lại không khớp.';
      return;
    }
    try {
      const res = await api('/api/admin/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: $('curPass').value,
          newPassword: $('newPass').value
        })
      });
      passwordDialog.close();
      toast(res.message || 'Đã đổi mật khẩu.');
    } catch (err) { $('passwordError').textContent = err.message; }
  });
  const tabs = [...document.querySelectorAll('.adm-navigation [data-tab]')];
  const previewSizes = [...document.querySelectorAll('[data-vp]')];

  function highlightButton(buttons, selected) {
    buttons.forEach(button => {
      button.classList.toggle('active', button === selected);
      button.setAttribute('aria-pressed', button === selected);
    });
  }

  function renderPreview() {
    const open = Boolean(previewOpen && activeTab === 'calculator' && (can('layout') || can('tariffs')));
    $('adminPreview').hidden = !open;
    $('btnToggleMobilePreview').textContent = open ? 'Đóng xem trước' : 'Xem trước';
    $('btnToggleMobilePreview').setAttribute('aria-expanded', open);
    if (!open) return;
    const source = '/tuvan?preview=1';
    if ($('previewFrame').getAttribute('src') !== source) $('previewFrame').src = source;
    else pushPreview();
  }

  function selectTab(button) {
    const next = button?.dataset.tab || '';
    const [title, description] = TAB_INFO[next] || ['Quản trị website', ''];
    if (activeTab !== next) {
      document.querySelector('.adm-panel-scroll').scrollTop = 0;
      $('adminMore').open = false;
    }
    activeTab = next;
    $('workspaceTitle').textContent = title;
    $('workspaceDescription').textContent = description;
    $('workspaceActions').hidden = next !== 'calculator' || !(can('layout') || can('tariffs'));
    tabs.forEach(btn => {
      const selected = btn === button;
      const pane = $('tab-' + btn.dataset.tab);
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-selected', selected);
      btn.tabIndex = selected ? 0 : -1;
      pane.classList.toggle('active', selected);
      pane.hidden = !selected;
    });
    if (next === 'cabinet' && can('cabinet')) CabinetAdmin.open(api);
    renderPreview();
  }

  tabs.forEach(button => {
    const pane = $('tab-' + button.dataset.tab);
    button.id ||= 'admin-nav-' + button.dataset.tab;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', pane.id);
    pane.setAttribute('role', 'tabpanel');
    pane.setAttribute('aria-labelledby', button.id);
    button.onclick = () => selectTab(button);
    button.onkeydown = e => {
      const visibleTabs = tabs.filter(tab => !tab.hidden);
      const index = visibleTabs.indexOf(button);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? visibleTabs.length - 1
        : ['ArrowDown', 'ArrowRight'].includes(e.key) ? (index + 1) % visibleTabs.length
          : ['ArrowUp', 'ArrowLeft'].includes(e.key) ? (index - 1 + visibleTabs.length) % visibleTabs.length : null;
      if (next === null) return;
      e.preventDefault();
      selectTab(visibleTabs[next]);
      visibleTabs[next].focus();
    };
  });

  $('btnToggleMobilePreview').onclick = () => {
    previewOpen = !previewOpen;
    renderPreview();
    if (previewOpen && window.matchMedia('(max-width: 980px)').matches) $('adminPreview').scrollIntoView({ block: 'start' });
  };
  $('btnClosePreview').onclick = () => {
    previewOpen = false;
    renderPreview();
    $('btnToggleMobilePreview').focus();
  };
  previewSizes.forEach(btn => {
    btn.onclick = () => {
      highlightButton(previewSizes, btn);
      $('previewFrame').style.width = btn.dataset.vp;
    };
  });

  $('previewFrame').addEventListener('load', () => {
    if (CONFIG) pushPreview();
  });

  checkSession();
})();
