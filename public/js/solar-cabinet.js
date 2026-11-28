(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const form = $('cabinetForm');
  const fields = $('cabinetFields');
  const value = new Intl.NumberFormat('vi-VN');
  const draftKey = 'mai-son-cabinet-draft-v1';
  const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
  const reading = (n, unit) => n === null ? 'Ngoài dải khảo sát' : value.format(n) + ' ' + unit;
  let sample;
  let current;
  let draft;
  let enabled = true;
  let generation = 0;

  async function request(url, body) {
    const options = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    const response = await fetch(url, { cache: 'no-store', ...options });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }

  function setFields(data) {
    for (const [heading, entries] of Object.entries(data)) {
      const group = document.createElement('details');
      group.open = fields.childElementCount === 0 || heading.startsWith('ATS');
      const title = document.createElement('summary');
      title.textContent = heading;
      const grid = document.createElement('div');
      grid.className = 'cabinet-fields';
      for (const [key, label, min, max, integer] of entries) {
        const row = document.createElement('label');
        row.textContent = label;
        const input = document.createElement(key === 'phase' ? 'select' : 'input');
        input.name = key;
        if (key === 'phase') {
          input.add(new Option('Một pha', '1'));
          input.add(new Option('Ba pha', '3'));
        } else if (min === undefined) {
          row.className = 'cabinet-checkbox';
          input.type = 'checkbox';
          row.prepend(input);
        } else {
          input.type = 'number';
          input.min = min;
          input.max = max;
          input.step = integer ? '1' : 'any';
          input.required = true;
        }
        if (input.type !== 'checkbox') row.append(input);
        grid.append(row);
      }
      group.append(title, grid);
      fields.append(group);
    }
  }

  function syncOptionalFields() {
    for (const [toggle, prefix] of [['battery', 'bat'], ['ats', 'ats']]) {
      for (const field of form.querySelectorAll('input[name^="' + prefix + '"]')) {
        if (field.name === toggle) continue;
        field.disabled = !form.elements[toggle].checked;
        field.closest('label').hidden = field.disabled;
      }
    }
  }

  function loadInputs(saved) {
    for (const [key, val] of Object.entries(sample)) {
      const input = form.elements[key];
      const desired = saved?.[key];
      const restored = typeof desired === typeof val ? desired : val;
      if (input.type === 'checkbox') input.checked = restored;
      else input.value = restored;
    }
    syncOptionalFields();
  }

  function renderBom(result) {
    const model = CabinetPlan.create(result);
    const extras = CabinetPlan.accessories(model, result.plan);
    const rows = result.bom.concat(extras.map(part => ({
      name: part.name, spec: 'Linh kiện bổ sung · bề rộng tham chiếu ' + part.modules + ' DIN', quantity: part.quantity
    })));
    $('cabinetBom').replaceChildren(...rows.map(item => {
      const row = document.createElement('tr');
      for (const data of [item.name, item.spec, value.format(item.quantity), item.price ? money.format(item.total) : 'Chưa có giá']) {
        row.insertCell().textContent = data;
      }
      return row;
    }));
    $('cabinetTotal').textContent = result.priced ? 'Tạm tính ' + money.format(result.total) +
      ' · đã có giá ' + result.priced + '/' + rows.length + ' hạng mục' : 'Chưa có đơn giá vật tư.';
  }

  function render(result) {
    const { metrics: m, layout } = result;
    const pairs = [
      ['Dàn PV', reading(m.pvKw, 'kWp') + ' · ' + m.strings + ' string'],
      ['Voc khi lạnh', reading(m.vocCold, 'V')],
      ['Vmp nóng–lạnh', value.format(m.vmpHot) + '–' + reading(m.vmpCold, 'V')],
      ['Dải tấm nối tiếp', m.minSeries > m.maxSeries ? 'Không có cấu hình phù hợp' : m.minSeries + '–' + m.maxSeries + ' tấm/string'],
      ['Dòng thiết kế mỗi MPPT', reading(m.dcDesign, 'A')],
      ['Imp / Isc mỗi MPPT', value.format(m.mpptImp) + ' / ' + reading(m.mpptIsc, 'A')],
      ['Dòng nhánh AC', reading(m.acDesign, 'A')],
      ['Cáp PV theo sụt áp', reading(m.dcCable.size, 'mm²') + (m.dcCable.size ? ' · ' + reading(m.dcCable.drop, '%') : '')],
      ['Cáp AC theo sụt áp', reading(m.acCable.size, 'mm²') + (m.acCable.size ? ' · ' + reading(m.acCable.drop, '%') : '')]
    ];
    if (result.ats) pairs.push(['Tải ưu tiên qua ATS', reading(result.ats.loadAmps, 'A') + ' · ' + result.ats.poles + 'P'],
      ['Cấp ATS tham chiếu', reading(result.ats.rating, 'A')]);
    if (result.battery) pairs.push(['Cáp pin theo sụt áp', reading(result.battery.size, 'mm²') +
      (result.battery.size ? ' · ' + reading(result.battery.drop, '%') : '')]);
    $('cabinetMetrics').replaceChildren(...pairs.map(([label, number]) => {
      const box = document.createElement('div');
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = label;
      definition.textContent = number;
      box.append(term, definition);
      return box;
    }));
    const invalid = result.checks.some(item => item.level === 'error');
    $('cabinetVerdict').dataset.invalid = String(invalid);
    $('cabinetVerdict').textContent = invalid ? 'Có thông số vượt giới hạn' : 'Cần kỹ thuật rà soát';
    $('cabinetChecks').replaceChildren(...result.checks.map(item => {
      const li = document.createElement('li');
      li.dataset.level = item.level;
      li.textContent = item.message;
      return li;
    }));
    CabinetDrawing.paint($('cabinetSchematic'), CabinetDrawing.schematic(result));
    $('cabinetAtsFigure').hidden = !result.ats;
    if (result.ats) {
      CabinetDrawing.paint($('cabinetAtsSchematic'), CabinetDrawing.atsSchematic(result));
      $('cabinetAtsCaption').textContent = 'ATS ' + result.ats.poles + 'P · ' +
        (result.input.phase === 3 ? 'A, B, C, N' : 'L, N') +
        ' · Nguồn I EVN, nguồn II BACKUP/EPS. Cổng GRID inverter tách khỏi đầu ra tải ưu tiên.';
    }
    try { result.plan = CabinetPlan.sanitize(CabinetPlan.create(result), draft); }
    catch { result.plan = CabinetPlan.sanitize(CabinetPlan.create(result)); }
    const model = CabinetPlan.create(result);
    function renderPlacement() {
      CabinetDrawing.paint($('cabinetFront'), CabinetDrawing.front(result));
      renderBom(result);
      const placed = model.devices.filter(part => CabinetPlan.mounted(part, result.plan));
      const onRay = placed.filter(part => CabinetPlan.bounds(model, part, result.plan).rail !== undefined);
      const occupied = onRay.reduce((total, part) => total + part.modules, 0);
      const free = placed.length - onRay.length;
      $('cabinetDimensions').textContent = 'Vỏ tham khảo ' + layout.width + ' × ' + layout.height + ' × ' + layout.depth +
        ' mm · ' + occupied + '/' + (layout.rails.length * layout.capacity) + ' vị trí DIN đã dùng' + (free ? ' · ' + free + ' thiết bị đặt tự do.' : '.');
    }
    renderPlacement();
    function saveDraft() {
      try { localStorage.setItem(draftKey, JSON.stringify({ input: result.input, plan: result.plan })); } catch {}
    }
    saveDraft();
    Cabinet3D.mount($('cabinetModel'), result, plan => {
      result.plan = draft = plan;
      saveDraft();
      renderPlacement();
    });
    $('cabinetSendStatus').textContent = '';
    $('cabinetResults').hidden = false;
    $('cabinetEditorLink').hidden = false;
  }

  async function calculate() {
    if (!enabled) return;
    const ticket = ++generation;
    const input = Object.fromEntries([...form.elements].filter(control => control.name && !control.disabled)
      .map(control => [control.name, control.type === 'checkbox' ? control.checked : Number(control.value)]));
    $('cabinetInputStatus').textContent = 'Đang tính…';
    $('cabinetCalculate').disabled = true;
    try {
      const { result } = await request('/api/cabinet/calculate', { input });
      if (ticket !== generation) return;
      current = result;
      render(result);
      $('cabinetInputStatus').textContent = 'Đã cập nhật kết quả.';
    } catch (err) {
      if (ticket === generation) $('cabinetInputStatus').textContent = err.message || 'Không tính được phương án.';
    } finally {
      if (ticket === generation) $('cabinetCalculate').disabled = false;
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); calculate(); });
  form.addEventListener('input', event => {
    ++generation;
    if (event.target.type === 'checkbox') syncOptionalFields();
    if (event.target.name === 'phase') {
      const volts = form.elements.voltage;
      if (event.target.value === '3' && volts.value === '230') volts.value = '400';
      if (event.target.value === '1' && volts.value === '400') volts.value = '230';
    }
    $('cabinetCalculate').disabled = false;
    $('cabinetInputStatus').textContent = 'Đã thay đổi thông số. Tính lại để cập nhật phương án.';
    $('cabinetResults').hidden = true;
    $('cabinetEditorLink').hidden = true;
    current = null;
  });
  form.addEventListener('invalid', event => { event.target.closest('details').open = true; }, true);
  $('cabinetSample').onclick = () => { draft = undefined; loadInputs(); form.requestSubmit(); };
  $('cabinetExpand').hidden = !document.fullscreenEnabled;
  $('cabinetExpand').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $('cabinetEditor').requestFullscreen();
    } catch (err) { $('cabinetEditorStatus').textContent = err.message; }
  };
  document.addEventListener('fullscreenchange', () => {
    $('cabinetExpand').textContent = document.fullscreenElement ? 'Thoát toàn màn hình' : 'Toàn màn hình';
  });
  $('cabinetDxf').onclick = () => { if (current) CabinetDrawing.saveDxf(current); };
  $('cabinetCsv').onclick = () => { if (current) CabinetDrawing.saveCsv(current); };
  $('cabinetSend').addEventListener('submit', async event => {
    event.preventDefault();
    if (!current) return;
    const contact = event.currentTarget;
    const button = contact.querySelector('button');
    button.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(contact));
      const { id } = await request('/api/cabinet/designs', { input: current.input, revision: current.revision, plan: current.plan, ...data });
      $('cabinetSendStatus').textContent = 'Đã gửi. Mã phương án ' + id.slice(0, 8).toUpperCase() + '.';
      contact.reset();
    } catch (err) {
      $('cabinetSendStatus').textContent = err.message || 'Chưa gửi được phương án.';
    } finally { button.disabled = false; }
  });

  async function load() {
    try {
      const data = await request('/api/cabinet');
      if (!enabled || sample) return;
      sample = data.sample;
      setFields(data.fields);
      let saved;
      try { saved = JSON.parse(localStorage.getItem(draftKey)); } catch {}
      draft = saved?.plan;
      loadInputs(saved?.input);
      if (!form.checkValidity()) {
        draft = undefined;
        loadInputs();
      }
      $('cabinetNotice').hidden = true;
      $('cabinetWorkspace').hidden = false;
      form.requestSubmit();
    } catch (err) {
      $('cabinetNotice').textContent = err.message || 'Không thể tải công cụ thiết kế.';
      $('cabinetNotice').hidden = false;
    }
  }

  HQLive.watch(['config'], ({ config }) => {
    SiteTheme.apply(config);
    const brand = config.branding || {};
    if (brand.logoUrl) $('brandLogo').src = brand.logoUrl;
    if (brand.faviconUrl) $('docFavicon').href = brand.faviconUrl;
    if (brand.companyName) document.title = 'Thiết Kế Tủ Điện Solar – ' + brand.companyName;
    enabled = config.cabinetEnabled !== false;
    $('cabinetNotice').hidden = enabled;
    $('cabinetWorkspace').hidden = !enabled || !sample;
    $('cabinetEditorLink').hidden = !enabled || $('cabinetResults').hidden;
    if (!enabled) $('cabinetNotice').textContent = 'Công cụ thiết kế tủ điện đang tạm đóng.';
    else if (!sample) load();
  }, () => { if (!sample) load(); });
})();
