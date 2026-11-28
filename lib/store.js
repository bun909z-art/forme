'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { hashPassword, ALL_PERMISSIONS } = require('./auth');
const { DEFAULT_TIERS } = require('./calculator');
const { settings: cabinetSettings } = require('./solar-cabinet');
const { publish } = require('./live-updates');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const AUTH_PATH = path.join(DATA_DIR, 'admin-auth.json');
const COMPANY_NAME = 'Công Ty TNHH Mai Sơn Solar';
const legacyCabinetNames = {
  isolator: 'Dao cách ly PV',
  pvFuse: 'Bộ cầu chì gPV và đế cho một string',
  pvSpd: 'Chống sét lan truyền PV',
  acBreaker: 'CB nhánh inverter',
  acSpd: 'Chống sét lan truyền AC',
  atsSwitch: 'ATS chuyển nguồn EVN / EPS',
  atsGrid: 'Bảo vệ nguồn EVN cấp ATS',
  atsEps: 'Bảo vệ nguồn BACKUP/EPS',
  atsLoad: 'Bảo vệ đầu ra tải ưu tiên',
  atsSignal: 'Cụm đèn chỉ thị vị trí chuyển nguồn',
  batteryFuse: 'Bộ bảo vệ và ngắt DC pin lưu trữ',
  terminals: 'Cầu đấu, thanh PE và phụ kiện đấu nối',
  pvCable: 'Cáp đồng PV theo mét lõi đơn',
  acCable: 'Cáp đồng AC theo mét tuyến',
  batteryCable: 'Cáp đồng pin theo mét lõi đơn'
};
const DEFAULT_BRANDING = {
  companyName: COMPANY_NAME,
  siteTitle: `Tính Pin Lưu Trữ – ${COMPANY_NAME}`,
  logoUrl: '/assets/logo-default.jpg?v=mss',
  faviconUrl: '/assets/favicon.png?v=mss'
};

function getDefaultConfig() {
  const hotlines = [
    { number: '0913 350 597', tel: '0913350597', zalo: '0913350597', label: 'Tư vấn kỹ thuật' },
    { number: '0345 128 688', tel: '0345128688', zalo: '0345128688', label: 'Báo giá & Lắp đặt' }
  ];
  return {
    cabinet: structuredClone(cabinetSettings),
    branding: {
      ...DEFAULT_BRANDING,
      logoHeight: 54,
      hotlineLabel: 'Hotline tư vấn kỹ thuật',
      showHotline: true,
      showAdminLink: false,
      hotlines
    },
    hero: {
      show: true,
      badge: 'Giải pháp Điện Mặt Trời Hybrid',
      title: 'Tính Pin Lưu Trữ',
      subtitle: 'Từ hóa đơn tiền điện EVN của khách, quy đổi ra sản lượng kWh và tính dung lượng pin cần lưu cho buổi tối.',
      style: 'gradient', // gradient | solid | mesh
      align: 'left'      // left | center
    },
    theme: {
      preset: 'hoangquan-orange',
      primary: '#F26A1B',
      primaryDeep: '#D9560B',
      gradientEnd: '#FFB400',
      bg: '#F3F5F9',
      autoPalette: false,
      cardBg: '#FFFFFF',
      ink: '#111827',
      inkMuted: '#4B5563',
      dayColor: '#F59E0B',
      nightColor: '#1E293B',
      accentGood: '#15803D',
      radius: 18,
      shadowLevel: 'medium', // none | soft | medium | strong
      fontFamily: 'system',  // system | inter | roboto | segoe
      maxWidth: 1160,
      stickyResult: true,
      darkMode: false
    },
    sections: {
      showSolarDemo: true,
      showCustomerName: true,
      showCustomerPhone: true,
      showCustomerAddress: true,
      showQuickChips: true,
      showSliders: true,
      showAdvancedSettings: true,
      showDayNightBar: true,
      showCalcSteps: true,
      showTierTable: true,
      showScenarioTable: true,
      showFooterNotes: true,
      showContactCta: true,
      card1Title: 'Mức tiêu thụ điện của khách',
      card2Title: 'Thông số tính pin lưu trữ',
      resultTitle: 'Dung lượng pin cần lưu trữ',
      tierTableTitle: 'Chi tiết hóa đơn theo bậc thang (biểu giá 5 bậc từ 01/11/2026)',
      scenarioTableTitle: 'So sánh theo tỷ lệ dùng điện buổi tối'
    },
    defaults: {
      mode: 'bill',
      bill: 2000000,
      kwh: 625,
      eve: 70,
      dod: 90,
      eff: 95,
      mod: 5.12,
      vat: 8,
      days: 30,
      billChips: [1000000, 2000000, 3000000, 5000000, 8000000],
      kwhChips: [300, 500, 625, 1000, 1500],
      scenarios: [50, 60, 70, 80, 90]
    },
    tariffs: {
      note: 'Biểu giá mặc định: 5 bậc, áp dụng từ 01/11/2026 (Quyết định 2892/QĐ-BCT). Khi EVN điều chỉnh giá, cập nhật trực tiếp tại trang Quản trị.',
      tiers: DEFAULT_TIERS.map(t => ({ ...t }))
    },
    footer: {
      notesTitle: 'Lưu ý sử dụng',
      notes: [
        'Áp dụng cho 01 hộ / 01 định mức điện sinh hoạt, tính đủ tháng theo biểu giá 5 bậc.',
        'Không bao gồm các khoản điều chỉnh, truy thu, nợ kỳ trước, phí dịch vụ hoặc trường hợp nhiều định mức / hộ thuê trọ.',
        'Kết quả quy đổi từ tiền hóa đơn là ước tính; muốn chính xác nhất hãy nhập đúng sản lượng kWh trên hóa đơn.',
        'Dung lượng pin là kết quả tính toán sơ bộ để tư vấn; thiết kế chi tiết cần khảo sát thực tế.'
      ],
      companyLine: COMPANY_NAME,
      salesContacts: hotlines.map(contact => ({ ...contact })),
      ctaTitle: 'Liên hệ ngay để được tư vấn & khảo sát miễn phí',
      ctaSubtitle: 'Gọi trực tiếp hoặc kết nối qua Zalo để nhận báo giá chi tiết và phương án lắp đặt phù hợp nhất.',
      ctaAddress: '',
      callBtnText: 'Gọi ngay',
      zaloBtnText: 'Chat Zalo'
    },
    updatedAt: new Date().toISOString()
  };
}

function deepMerge(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return target;
  const out = { ...target };
  for (const key of Object.keys(source)) {
    const val = source[key];
    if (val && typeof val === 'object' && !Array.isArray(val) && target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      out[key] = deepMerge(target[key], val);
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

let memAuth = null;

function fallbackSecret() {
  return crypto.createHash('sha256')
    .update(String(process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || 'hq-pin-hybrid-secret-v2'))
    .digest('hex');
}


function normalizeAuthState(state) {
  if (!state || typeof state !== 'object') state = {};
  if (!state.sessionSecret) state.sessionSecret = fallbackSecret();
  if (!Array.isArray(state.users) || !state.users.length) {
    state.users = [{
      username: state.username || 'admin',
      displayName: 'Quản trị viên (Admin)',
      passwordHash: state.passwordHash || hashPassword(process.env.ADMIN_PASSWORD || 'admin123'),
      role: 'admin',
      permissions: ALL_PERMISSIONS.slice(),
      active: true,
      protected: true,
      createdAt: state.updatedAt || new Date().toISOString()
    }];
  }
  const rootAdm = state.users.find(u => u && String(u.username).toLowerCase() === 'admin');
  if (rootAdm) {
    rootAdm.role = 'admin';
    rootAdm.active = true;
    rootAdm.protected = true;
    rootAdm.permissions = ALL_PERMISSIONS.slice();
  }
  delete state.telegram;
  for (const user of state.users) {
    if (Array.isArray(user?.permissions)) user.permissions = user.permissions.filter(permission => ALL_PERMISSIONS.includes(permission));
  }
  return state;
}

function loadAuth() {
  try {
    ensureDataDir();
    if (fs.existsSync(AUTH_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_PATH, 'utf8'));
      if (parsed && (parsed.passwordHash || (Array.isArray(parsed.users) && parsed.users.length))) {
        memAuth = normalizeAuthState(parsed);
        return memAuth;
      }
    }
  } catch {}
  if (memAuth) return normalizeAuthState(memAuth);
  const initial = {
    username: 'admin',
    passwordHash: hashPassword(process.env.ADMIN_PASSWORD || 'admin123'),
    sessionSecret: fallbackSecret(),
    updatedAt: new Date().toISOString()
  };
  memAuth = normalizeAuthState(initial);
  try {
    ensureDataDir();
    fs.writeFileSync(AUTH_PATH, JSON.stringify(initial, null, 2), 'utf8');
  } catch {
    initial.sessionSecret = fallbackSecret();
  }
  return initial;
}

function saveAuth(authData) {
  authData.updatedAt = new Date().toISOString();
  memAuth = normalizeAuthState(authData);
  try {
    ensureDataDir();
    fs.writeFileSync(AUTH_PATH, JSON.stringify(authData, null, 2), 'utf8');
  } catch {}
  return authData;
}

let memConfig = null;

function upgradeConfig(config) {
  const oldCompany = 'CTY HOÀNG QUÂN – Electronics & Energy';
  const branding = config.branding;
  if (branding?.companyName === oldCompany) branding.companyName = DEFAULT_BRANDING.companyName;
  if (['Hoàng Quân – Tư vấn Pin lưu trữ Hybrid', `Tư vấn Pin lưu trữ Hybrid – ${COMPANY_NAME}`].includes(branding?.siteTitle)) {
    branding.siteTitle = DEFAULT_BRANDING.siteTitle;
  }
  if (branding?.logoUrl === '/assets/logo-default.jpg') branding.logoUrl = DEFAULT_BRANDING.logoUrl;
  if (branding?.faviconUrl === '/assets/favicon.png') branding.faviconUrl = DEFAULT_BRANDING.faviconUrl;
  if (typeof config.footer?.companyLine === 'string' && config.footer.companyLine.startsWith(oldCompany)) {
    config.footer.companyLine = COMPANY_NAME + config.footer.companyLine.slice(oldCompany.length);
  }
  if (config.footer?.companyLine === `${COMPANY_NAME} · 0913 350 597 · 0345 128 688`) {
    config.footer.companyLine = COMPANY_NAME;
  }
  if (config.sections) {
    for (const key of ['showComboSection', 'showComboPrices', 'showPrintButton', 'comboTitle', 'printTitle', 'printButtonText']) {
      delete config.sections[key];
    }
  }
  if (config.defaults) delete config.defaults.sunHours;
  for (const key of ['home', 'maintenance', 'sheetSync', 'telegram', 'gsheet', 'integrations', 'webhook']) {
    delete config[key];
  }
  if (config.hero?.title === 'Tư vấn dung lượng Pin lưu trữ – Hệ thống Hybrid') config.hero.title = 'Tính Pin Lưu Trữ';
  for (const [key, oldName] of Object.entries(legacyCabinetNames)) {
    const part = config.cabinet?.equipment?.[key];
    if (part?.name === oldName) part.name = cabinetSettings.equipment[key].name;
  }
  return config;
}

function normalizeContacts(contacts) {
  return contacts.filter(contact => contact && String(contact.number || '').trim()).map(contact => ({
    number: String(contact.number).trim(),
    tel: String(contact.tel || contact.number).replace(/[^\d+]/g, ''),
    zalo: String(contact.zalo !== undefined ? contact.zalo : (contact.tel || contact.number)).replace(/[^\d]/g, ''),
    label: String(contact.label || '').trim()
  }));
}

function loadConfig() {
  if (memConfig) return deepMerge(getDefaultConfig(), memConfig);
  const def = getDefaultConfig();
  try {
    ensureDataDir();
    if (!fs.existsSync(CONFIG_PATH)) {
      try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(def, null, 2), 'utf8'); } catch {}
      memConfig = def;
      return def;
    }
    const saved = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    memConfig = upgradeConfig(deepMerge(def, saved));
    if (!Array.isArray(saved.footer?.salesContacts)) {
      const hotlines = memConfig.branding?.hotlines;
      memConfig.footer.salesContacts = Array.isArray(hotlines) ? normalizeContacts(hotlines) : [];
    }
    return memConfig;
  } catch {
    memConfig = def;
    return def;
  }
}

function saveConfig(partialOrFull) {
  ensureDataDir();
  const current = loadConfig();
  const merged = deepMerge(current, partialOrFull);
  if (partialOrFull.defaults) {
    if (Array.isArray(partialOrFull.defaults.billChips)) {
      merged.defaults.billChips = partialOrFull.defaults.billChips.map(Number).filter(n => n > 0);
    }
    if (Array.isArray(partialOrFull.defaults.kwhChips)) {
      merged.defaults.kwhChips = partialOrFull.defaults.kwhChips.map(Number).filter(n => n > 0);
    }
    if (Array.isArray(partialOrFull.defaults.scenarios)) {
      merged.defaults.scenarios = partialOrFull.defaults.scenarios.map(Number).filter(n => n >= 0 && n <= 100);
    }
  }
  if (partialOrFull.tariffs && Array.isArray(partialOrFull.tariffs.tiers) && partialOrFull.tariffs.tiers.length > 0) {
    merged.tariffs.tiers = partialOrFull.tariffs.tiers.map((t, idx) => ({
      label: String(t.label || `Bậc ${idx + 1}`).trim(),
      size: (t.size === null || t.size === '' || t.size === undefined || Number(t.size) <= 0)
        ? null
        : Number(t.size),
      price: Math.max(0, Number(t.price) || 0)
    }));
  }
  upgradeConfig(merged);
  merged.updatedAt = new Date().toISOString();
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf8');
  memConfig = merged;
  publish('config');
  return merged;
}

function getPublicConfig(config = loadConfig()) {
  const { branding, hero, theme, sections, defaults, tariffs, footer, updatedAt } = config;
  return { branding, hero, theme, sections, defaults, tariffs, footer, updatedAt, cabinetEnabled: config.cabinet.enabled };
}

function resetConfig() {
  ensureDataDir();
  const def = getDefaultConfig();
  const current = loadConfig();
  const reset = { ...current, updatedAt: new Date().toISOString() };
  reset.hero = { ...current.hero, title: def.hero.title };
  for (const key of ['sections', 'defaults', 'tariffs']) reset[key] = def[key];
  reset.sections.showSolarDemo = current.sections.showSolarDemo;
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(reset, null, 2), 'utf8');
  memConfig = reset;
  publish('config');
  return reset;
}

module.exports = {
  getPublicConfig,
  loadConfig,
  saveConfig,
  resetConfig,
  loadAuth,
  saveAuth
};
