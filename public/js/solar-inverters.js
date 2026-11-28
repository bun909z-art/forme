(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.SolarInverters = factory();
})(globalThis, function () {
  'use strict';

  const storageKey = 'mai-son-demo-inverters-v1';
  const fields = [
    ['voltage', 'Điện áp AC danh định (V, dây–dây nếu 3 pha)', 100, 690],
    ['acMax', 'Dòng AC liên tục tối đa (A)', 0.1, 630],
    ['breakerMax', 'CB GRID tối đa theo hãng (A)', 1, 630],
    ['pvMaxKw', 'Công suất PV đầu vào tối đa (kWp)', 0.1, 350],
    ['dcMax', 'Điện áp PV tối đa (V)', 100, 1500],
    ['start', 'Điện áp khởi động PV (V)', 0, 1500],
    ['mpptMin', 'Điện áp MPPT thấp nhất (V)', 1, 1500],
    ['mpptMax', 'Điện áp MPPT cao nhất (V)', 1, 1500],
    ['mpptAmps', 'Dòng hoạt động tối đa mỗi MPPT (A)', 1, 300],
    ['mpptIsc', 'Dòng ngắn mạch tối đa mỗi MPPT (A)', 1, 500],
    ['mppts', 'Số MPPT', 1, 8, true],
    ['parallelMax', 'Số string tối đa mỗi MPPT', 1, 6, true],
    ['atsEpsKw', 'Công suất liên tục BACKUP/EPS (kW)', .1, 200],
    ['atsEpsAmps', 'Dòng liên tục BACKUP/EPS mỗi pha (A)', .1, 630],
    ['atsEpsBreaker', 'CB BACKUP/EPS tối đa theo hãng (A)', 1, 630],
    ['batMin', 'Điện áp pin thấp nhất (V DC)', 10, 1000],
    ['batMax', 'Điện áp pin cao nhất (V DC)', 10, 1000],
    ['chargeAmps', 'Dòng sạc pin liên tục tối đa (A)', 1, 630],
    ['dischargeAmps', 'Dòng xả pin liên tục tối đa (A)', 1, 630],
    ['efficiency', 'Hiệu suất chuyển đổi tham chiếu (%)', 50, 100]
  ];

  function spec(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Thông số biến tần không hợp lệ.');
    const clean = {};
    for (const [key, label, min, max, integer] of fields) {
      if (value[key] === undefined) continue;
      if (!Number.isFinite(value[key]) || value[key] < min || value[key] > max || (integer && !Number.isInteger(value[key]))) {
        throw new TypeError(label + ' phải từ ' + min + ' đến ' + max + '.');
      }
      clean[key] = value[key];
    }
    for (const [lower, upper] of [['mpptMin', 'mpptMax'], ['batMin', 'batMax']]) {
      if (clean[lower] >= clean[upper]) throw new TypeError('Điện áp thấp nhất phải nhỏ hơn điện áp cao nhất.');
    }
    if (clean.mpptMax > clean.dcMax || clean.start > clean.dcMax) {
      throw new TypeError('Điện áp MPPT hoặc khởi động đang vượt điện áp PV tối đa.');
    }
    return clean;
  }

  function validate(value) {
    if (!value || typeof value.id !== 'string' || !/^custom-[a-z0-9-]{8,64}$/i.test(value.id) ||
        typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 140 ||
        !Number.isFinite(value.powerKw) || value.powerKw < 0.1 || value.powerKw > 200 || ![0, 1, 3].includes(value.phase)) {
      throw new TypeError('Nhập tên mẫu, công suất AC từ 0,1 đến 200 kW và số pha.');
    }
    const output = { id: value.id, name: value.name.trim(), powerKw: value.powerKw, phase: value.phase,
      technical: spec(value.technical || {}) };
    if (typeof value.datasheet === 'string' && value.datasheet.trim()) output.datasheet = value.datasheet.trim().slice(0, 180);
    return output;
  }

  function list() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(saved)) return [];
      return saved.flatMap(item => {
        try { return [validate(item)]; } catch { return []; }
      });
    } catch { return []; }
  }

  function save(item) {
    const clean = validate(item);
    const items = [clean, ...list().filter(other => other.id !== clean.id)];
    try { localStorage.setItem(storageKey, JSON.stringify(items)); }
    catch { throw new Error('Không thể lưu mẫu trên trình duyệt. Hãy kiểm tra dung lượng lưu trữ.'); }
    return clean;
  }

  return { fields, spec, validate, list, save };
});
