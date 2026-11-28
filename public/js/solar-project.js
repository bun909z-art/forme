(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./solar-inverters'));
  else root.SolarProjects = factory(root.SolarInverters);
})(globalThis, function (Inverters) {
  'use strict';

  const storageKey = 'mai-son-solar-projects-v1';
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
  const title = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const label = index => 'BT ' + (index + 1);
  function panelSpecs(value) {
    if (!object(value)) throw new TypeError('Thông số tấm pin không hợp lệ.');
    const clean = {};
    for (const [key, min, max] of [['voc', 5, 150], ['vmp', 5, 150], ['isc', 1, 40], ['imp', 1, 40]]) {
      if (value[key] === undefined) continue;
      if (!number(value[key], min, max)) throw new TypeError('Kiểm tra giá trị ' + key + ' của tấm pin.');
      clean[key] = value[key];
    }
    if (clean.vmp >= clean.voc || clean.imp >= clean.isc) {
      throw new TypeError('Vmp phải nhỏ hơn Voc và Imp phải nhỏ hơn Isc khi nhập cả hai giá trị tương ứng.');
    }
    return clean;
  }

  function profile(value) {
    if (!object(value) || !title(value.project, 100) || !title(value.inverter, 140) || !title(value.panel, 140) ||
        !number(value.acKw, .1, 200) || !number(value.panelWp, 20, 1000) ||
        ![0, 1, 3].includes(value.phase) || !Number.isInteger(value.index) || !number(value.index, 0, 20) ||
        !number(value.batteryKwh, 0, 1000) ||
        (value.hour !== undefined && (!Number.isInteger(value.hour) || !number(value.hour, 0, 23))) || !Array.isArray(value.strings) || value.strings.length > 200 ||
        value.strings.some(n => !Number.isInteger(n) || !number(n, 1, 512)) ||
        !Array.isArray(value.pvHours) || value.pvHours.length !== 24 || value.pvHours.some(n => !number(n, 0, value.acKw))) {
      throw new TypeError('Thông tin biến tần trong dự án chưa hợp lệ.');
    }
    return {
      project: title(value.project, 100), inverter: title(value.inverter, 140), panel: title(value.panel, 140),
      index: value.index, phase: value.phase, acKw: value.acKw, panelWp: value.panelWp, strings: [...value.strings],
      batteryKwh: value.batteryKwh, hour: value.hour ?? 12, pvHours: [...value.pvHours],
      ...(value.panelSpecs ? { panelSpecs: panelSpecs(value.panelSpecs) } : {}),
      ...(value.technical ? { technical: Inverters.spec(value.technical) } : {})
    };
  }

  function validate(raw) {
    if (!object(raw) || raw.version !== 1 || raw.type !== 'maisonsolar-demo' ||
        typeof raw.id !== 'string' || !/^[a-z0-9-]{8,64}$/i.test(raw.id) ||
        !title(raw.name, 100) || typeof raw.savedAt !== 'string' || !Number.isFinite(Date.parse(raw.savedAt)) ||
        !object(raw.design) || raw.design.version !== 1 || !object(raw.design.fields) ||
        !Array.isArray(raw.inverters) || !raw.inverters.length || raw.inverters.length > 20) {
      throw new TypeError('Tệp không phải dự án Demo 3D hợp lệ.');
    }
    const name = title(raw.name, 100);
    const fields = {};
    const items = Object.entries(raw.design.fields);
    if (items.length > 130) throw new TypeError('Dữ liệu cấu hình mái vượt giới hạn.');
    for (const [key, value] of items) {
      const maxLength = key === 'demoInverterName' ? 140 : 100;
      if (!/^demo[A-Za-z0-9]+$/.test(key) || (typeof value !== 'boolean' && (typeof value !== 'string' || value.length > maxLength))) {
        throw new TypeError('Dữ liệu mô phỏng không hợp lệ.');
      }
      fields[key] = value;
    }
    function panels(list) {
      if (!Array.isArray(list) || list.length > 512) throw new TypeError('Dữ liệu vị trí tấm pin không hợp lệ.');
      return list.map(p => {
        if (!object(p) || !number(p.x, -100, 100) || !number(p.z, -100, 100) || typeof p.rotated !== 'boolean') {
          throw new TypeError('Dữ liệu vị trí tấm pin không hợp lệ.');
        }
        return { x: p.x, z: p.z, rotated: p.rotated };
      });
    }
    const inverters = raw.inverters.map((bank, index) => profile({ ...bank, project: name, index }));
    const savedCatalog = raw.design.customInverters;
    if (savedCatalog !== undefined && (!Array.isArray(savedCatalog) || savedCatalog.length > 2)) {
      throw new TypeError('Danh sách biến tần tự nhập không hợp lệ.');
    }
    const customInverters = savedCatalog?.map(Inverters.validate) || [];
    if (new Set(customInverters.map(item => item.id)).size !== customInverters.length) {
      throw new TypeError('Dự án chứa mã biến tần trùng nhau.');
    }
    return { type: raw.type, version: 1, id: raw.id, name, savedAt: raw.savedAt,
      design: { version: 1, fields, mainPanels: panels(raw.design.mainPanels), annexPanels: panels(raw.design.annexPanels),
        ...(customInverters.length ? { customInverters } : {}) }, inverters };
  }

  function list() {
    try {
      const records = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(records)) return [];
      return records.flatMap(record => {
        try { return [validate(record)]; } catch { return []; }
      });
    } catch { return []; }
  }

  function save(record) {
    const valid = validate(record);
    const storage = [valid, ...list().filter(item => item.id !== valid.id)];
    try { localStorage.setItem(storageKey, JSON.stringify(storage)); }
    catch { throw new Error('Trình duyệt không lưu được dự án. Có thể tải dự án dưới dạng tệp JSON.'); }
    return valid;
  }

  function download(record) {
    const valid = validate(record);
    const url = URL.createObjectURL(new Blob([JSON.stringify(valid, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'du-an-solar-' + valid.id + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function fromFile(file) {
    if (!file || file.size > 512 * 1024) throw new Error('Chọn tệp dự án JSON có dung lượng tối đa 512 KB.');
    let value;
    try { value = JSON.parse(await file.text()); }
    catch { throw new Error('Không đọc được tệp JSON của dự án.'); }
    return validate(value);
  }

  return { validate, profile, list, save, download, fromFile, label, panelSpecs };
});
