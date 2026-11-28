(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const names = { dcDrop: 'Sụt áp PV DC mục tiêu (%)', acDrop: 'Sụt áp AC mục tiêu (%)',
    batteryDrop: 'Sụt áp pin DC mục tiêu (%)', reserve: 'Dự phòng chỗ trên ray DIN (%)', pvFactor: 'Hệ số dòng thiết kế PV' };
  const statuses = { new: 'Mới gửi', review: 'Đang rà soát', done: 'Đã xử lý' };
  let api, settings;

  function field(label, input) {
    const box = document.createElement('label');
    box.className = 'f-lbl';
    box.textContent = label;
    input.classList.add('f-input');
    box.append(input);
    return box;
  }

  function number(name, value, [min, max], step) {
    const input = document.createElement('input');
    Object.assign(input, { name, value, min, max, step, type: 'number', required: true });
    return input;
  }

  function button(label, className = 'btn-ghost small') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    return button;
  }

  function renderSettings(data, parameters) {
    settings = data;
    $('cabinetAdminEnabled').checked = settings.enabled;
    const form = $('cabinetAdminSettings');
    $('cabinetAdminParameters').replaceChildren(...Object.entries(parameters).map(([key, limits]) =>
      field(names[key], number(key, settings[key], limits, 'any'))));
    $('cabinetAdminParts').replaceChildren(...Object.entries(settings.equipment).map(([key, item]) => {
      const row = document.createElement('div');
      row.className = 'adm-cabinet-part';
      const input = document.createElement('input');
      Object.assign(input, { name: key + 'Name', value: item.name, maxLength: 120, required: true });
      const elements = [field('Tên thiết bị ' + item.label, input)];
      if (item.modules) elements.push(field('Bề rộng (môđun DIN)', number(key + 'Modules', item.modules, [1, 24], 1)));
      elements.push(field('Đơn giá (đ)', number(key + 'Price', item.price, [0, 1e9], 1)));
      row.append(...elements);
      return row;
    }));
    $('cabinetAdminSave').disabled = false;
    form.onsubmit = async event => {
      event.preventDefault();
      const next = { enabled: $('cabinetAdminEnabled').checked, revision: settings.revision ?? 0, equipment: {} };
      for (const key of Object.keys(parameters)) next[key] = form.elements[key].valueAsNumber;
      for (const key of Object.keys(settings.equipment)) {
        next.equipment[key] = {
          name: form.elements[key + 'Name'].value,
          modules: form.elements[key + 'Modules']?.valueAsNumber ?? 0,
          price: form.elements[key + 'Price'].valueAsNumber
        };
      }
      $('cabinetAdminSave').disabled = true;
      $('cabinetAdminSettingsStatus').textContent = 'Đang lưu cấu hình…';
      try {
        const result = await api('/api/admin/cabinet', { method: 'PUT', body: JSON.stringify(next) });
        settings = result.settings;
        $('cabinetAdminSettingsStatus').textContent = 'Đã lưu cấu hình.';
      } catch (err) { $('cabinetAdminSettingsStatus').textContent = err.message; }
      finally { $('cabinetAdminSave').disabled = false; }
    };
  }

  function recordPanel(record) {
    const wrap = document.createElement('details');
    wrap.className = 'adm-cabinet-record';
    const title = document.createElement('summary');
    title.textContent = (record.project || record.name) + ' · ' + statuses[record.status] + ' · ' + record.id.slice(0, 8).toUpperCase();
    const header = document.createElement('p');
    header.textContent = record.name + ' · ' + record.phone + ' · ' +
      new Date(record.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    const metrics = document.createElement('p');
    const m = record.result.metrics;
    metrics.textContent = m.pvKw + ' kWp · ' + m.strings + ' string · Voc lạnh ' + m.vocCold + ' V · Dòng AC ' + m.acDesign + ' A' + (record.result.ats ? ' · ATS ' + record.result.ats.poles + 'P' : '');
    const errors = document.createElement('ul');
    for (const check of record.result.checks) {
      const li = document.createElement('li');
      li.textContent = check.message;
      errors.append(li);
    }
    const status = document.createElement('select');
    for (const [key, label] of Object.entries(statuses)) status.add(new Option(label, key));
    status.value = record.status;
    const note = document.createElement('textarea');
    Object.assign(note, { value: record.note, maxLength: 2000, rows: 2 });
    const actions = document.createElement('div');
    actions.className = 'adm-demo-actions';
    const save = button('Lưu trạng thái');
    save.onclick = async () => {
      save.disabled = true;
      try {
        const { design } = await api('/api/admin/cabinet/designs', {
          method: 'PATCH', body: JSON.stringify({ id: record.id, revision: record.revision ?? 0, status: status.value, note: note.value })
        });
        record = design;
        title.textContent = (record.project || record.name) + ' · ' + statuses[record.status] + ' · ' + record.id.slice(0, 8).toUpperCase();
        $('cabinetAdminRecordsStatus').textContent = 'Đã lưu trạng thái và ghi chú.';
      } catch (err) { $('cabinetAdminRecordsStatus').textContent = err.message; }
      finally { save.disabled = false; }
    };
    const remove = button('Xóa hồ sơ', 'btn-ghost small danger');
    remove.onclick = async () => {
      if (!window.confirm('Xóa hồ sơ ' + record.id.slice(0, 8).toUpperCase() + '?')) return;
      remove.disabled = true;
      try {
        await api('/api/admin/cabinet/designs', { method: 'DELETE', body: JSON.stringify({ id: record.id }) });
        await loadRecords();
      } catch (err) { $('cabinetAdminRecordsStatus').textContent = err.message; }
      finally { remove.disabled = false; }
    };
    const dxf = button('Tải DXF');
    dxf.onclick = () => CabinetDrawing.saveDxf(record.result);
    const csv = button('Tải CSV vật tư');
    csv.onclick = () => CabinetDrawing.saveCsv(record.result);
    const json = button('Tải hồ sơ JSON');
    json.onclick = () => CabinetDrawing.saveDesign(record);
    actions.append(save, dxf, csv, json, remove);
    const preview = document.createElement('details');
    const previewTitle = document.createElement('summary');
    const canvas = document.createElement('canvas');
    preview.className = 'adm-cabinet-preview';
    previewTitle.textContent = 'Xem bố trí và tuyến dây đã gửi';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Mặt tủ và tuyến dây trong hồ sơ của khách');
    preview.append(previewTitle, canvas);
    preview.addEventListener('toggle', () => {
      if (preview.open) CabinetDrawing.paint(canvas, CabinetDrawing.front(record.result, true));
    });
    wrap.append(title, header, metrics, errors, preview, field('Trạng thái', status), field('Ghi chú kỹ thuật', note), actions);
    return wrap;
  }

  async function loadRecords() {
    $('cabinetAdminRefresh').disabled = true;
    $('cabinetAdminRecordsStatus').textContent = 'Đang tải danh sách…';
    try {
      const { designs } = await api('/api/admin/cabinet/designs');
      $('cabinetAdminRecords').replaceChildren(...designs.map(recordPanel));
      $('cabinetAdminRecordsStatus').textContent = designs.length ? designs.length + ' hồ sơ.' : 'Chưa có phương án nào được gửi.';
    } catch (err) { $('cabinetAdminRecordsStatus').textContent = err.message; }
    finally { $('cabinetAdminRefresh').disabled = false; }
  }

  async function open(request) {
    api = request;
    $('cabinetAdminRefresh').onclick = loadRecords;
    if ($('cabinetAdminRefresh').disabled) return;
    void loadRecords();
    if (settings) return;
    try {
      const data = await api('/api/admin/cabinet');
      renderSettings(data.settings, data.parameters);
    } catch (err) { $('cabinetAdminSettingsStatus').textContent = err.message; }
  }

  window.CabinetAdmin = { open };
})();
