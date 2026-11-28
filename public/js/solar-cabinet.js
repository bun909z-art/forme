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
  let demoProfile;
  let projects = [];
  let current;
  let draft;
  let enabled = true;
  let generation = 0;
  const outputLinks = document.querySelectorAll('[data-cabinet-result-link]');

  function showResult(visible) {
    $('cabinetResults').hidden = !visible;
    $('cabinetOutput').hidden = !visible;
    $('cabinetEditorLink').hidden = !visible;
    for (const link of outputLinks) link.hidden = !visible;
  }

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
    $('cabinetMpptModules').value = saved?.mpptModules?.join(', ') || '';
    syncOptionalFields();
  }

  function renderBom(result) {
    const model = CabinetPlan.create(result);
    const extras = CabinetPlan.accessories(model, result.plan);
    const rows = result.bom.concat(extras.map(part => ({
      name: part.name, spec: 'Thiết bị bổ sung · bề rộng tham chiếu ' + part.modules + ' môđun DIN', quantity: part.quantity
    })), CabinetPlan.deviceSpecRows(model, result.plan).map(item => ({
      name: item.label + ' · ' + item.name, spec: 'Thông số nhập tay · ' + item.text, quantity: 1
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
    $('cabinetReadoutPv').textContent = reading(m.pvKw, 'kWp');
    $('cabinetReadoutGrid').textContent = result.input.phase + ' pha · ' + reading(result.input.voltage, 'V');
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
    if (result.input.mpptModules) pairs.push(['Tấm từng MPPT', result.input.mpptModules.join(' / ')]);
    if (result.input.demoProfile) pairs.push(['Biến tần từ Demo', result.input.demoProfile.inverter]);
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
        (result.input.phase === 3 ? 'L1, L2, L3, N' : 'L, N') +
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
      $('cabinetReadoutDin').textContent = occupied + '/' + (layout.rails.length * layout.capacity);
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
    showResult(true);
  }

  async function calculate(openEditor) {
    if (!enabled) return;
    const ticket = ++generation;
    const input = Object.fromEntries([...form.elements].filter(control => control.name && !control.disabled && control !== $('cabinetMpptModules'))
      .map(control => [control.name, control.type === 'checkbox' ? control.checked : Number(control.value)]));
    const perMppt = $('cabinetMpptModules').value.trim();
    if (perMppt) input.mpptModules = perMppt.split(',').map(value => value.trim() ? Number(value) : null);
    if (demoProfile) input.demoProfile = demoProfile;
    $('cabinetInputStatus').textContent = 'Đang tính…';
    $('cabinetCalculate').disabled = true;
    try {
      const { result } = await request('/api/cabinet/calculate', { input });
      if (ticket !== generation) return;
      current = result;
      render(result);
      $('cabinetInputStatus').textContent = 'Đã cập nhật kết quả.';
      if (openEditor) {
        $('cabinetEditorHeading').focus({ preventScroll: true });
        $('cabinetEditor').scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    } catch (err) {
      if (ticket === generation) $('cabinetInputStatus').textContent = err.message || 'Không tính được phương án.';
    } finally {
      if (ticket === generation) $('cabinetCalculate').disabled = false;
    }
  }

  function projectSelection(id) {
    const select = $('cabinetSavedProject');
    select.replaceChildren(new Option('Chọn một dự án', ''), ...projects.map(record => new Option(record.name, record.id)));
    select.value = id && projects.some(record => record.id === id) ? id : '';
    selectProject();
  }

  function selectProject() {
    const record = projects.find(item => item.id === $('cabinetSavedProject').value);
    const bank = $('cabinetProjectBank');
    const buttons = record?.inverters.map(item => {
      const option = new Option(SolarProjects.label(item.index) + ' · ' + item.inverter + ' · ' + item.strings.length + ' string', item.index);
      option.disabled = !item.strings.length || item.strings.length > 8 || item.strings.some(n => n > 50);
      return option;
    }) || [];
    bank.replaceChildren(...buttons);
    const available = buttons.some(button => !button.disabled);
    $('cabinetApplyProject').disabled = !available;
    $('cabinetProjectStatus').textContent = record
      ? available ? 'Chọn một biến tần để thiết kế tủ. Các biến tần hợp lệ có 1–8 string và tối đa 50 tấm mỗi string.'
        : 'Dự án chưa có biến tần với 1–8 string và tối đa 50 tấm mỗi string.'
      : demoProfile ? 'Đang dùng ' + demoProfile.project + ' · ' + demoProfile.inverter + '.' : 'Lưu dự án ở Demo 3D hoặc chọn tệp JSON.';
  }

  $('cabinetSavedProject').onchange = selectProject;
  $('cabinetImportFile').onclick = () => $('cabinetProjectFile').click();
  $('cabinetProjectFile').onchange = async event => {
    try {
      const record = await SolarProjects.fromFile(event.target.files[0]);
      projects = projects.filter(item => item.id !== record.id).concat(record);
      projectSelection(record.id);
      try { SolarProjects.save(record); }
      catch { $('cabinetProjectStatus').textContent = 'Đã đọc tệp. Dự án dùng được trong lần mở trang này.'; }
    } catch (err) { $('cabinetProjectStatus').textContent = err.message; }
    finally { event.target.value = ''; }
  };

  $('cabinetApplyProject').onclick = () => {
    const record = projects.find(item => item.id === $('cabinetSavedProject').value);
    const bank = $('cabinetProjectBank');
    if (!record || !bank.selectedOptions.length || bank.selectedOptions[0].disabled) return;
    const selected = record.inverters[Number(bank.value)];
    const controls = form.elements;
    demoProfile = selected;
    // Only transfer values actually present in Demo. Electrical manufacturer limits are entered here.
    controls.acKw.value = selected.acKw;
    controls.watts.value = selected.panelWp;
    controls.modules.value = selected.strings[0];
    controls.usedMppts.value = selected.strings.length;
    controls.parallel.value = 1;
    controls.mpptModules.value = selected.strings.join(', ');
    if (selected.phase) {
      controls.phase.value = selected.phase;
      controls.voltage.value = selected.phase === 3 ? 400 : 230;
    }
    for (const key of ['pvMaxKw', 'dcMax', 'mpptMin', 'mpptMax', 'mpptAmps', 'mpptIsc', 'mppts', 'parallelMax',
      'voc', 'vmp', 'isc', 'imp', 'vocTemp', 'vmpTemp', 'seriesFuse', 'tolerance', 'start']) controls[key].value = '';
    for (const key of ['acMax', 'breakerMax', 'atsEpsKw', 'atsEpsAmps', 'atsEpsBreaker']) controls[key].value = 0;
    controls.battery.checked = record.inverters.length === 1 && selected.batteryKwh > 0;
    if (controls.battery.checked) for (const key of ['batMin', 'batMax', 'batAmps']) controls[key].value = '';
    const technical = selected.technical || {};
    for (const [key, value] of Object.entries(technical)) {
      const field = controls.namedItem(key);
      if (field) field.value = value;
    }
    if (controls.battery.checked && technical.chargeAmps && technical.dischargeAmps) {
      controls.batAmps.value = Math.max(technical.chargeAmps, technical.dischargeAmps);
    }
    for (const [key, value] of Object.entries(selected.panelSpecs || {})) controls[key].value = value;
    syncOptionalFields();
    form.dispatchEvent(new Event('input'));
    $('cabinetProjectStatus').textContent = 'Đã nhập ' + record.name + ' · ' + selected.inverter + ' · ' +
      selected.strings.join('/') + ' tấm theo string.' +
      (record.inverters.length > 1 && selected.batteryKwh > 0 ? ' Dung lượng pin trong Demo thuộc toàn hệ, hãy chọn nhánh pin cho tủ này.' : '') +
      ' Kiểm tra thông số đã nhập và điền các ô còn trống trước khi tính.';
    controls.dcMax.closest('details').open = true;
    controls.voc.closest('details').open = true;
  };

  form.addEventListener('submit', event => {
    event.preventDefault();
    calculate(event.submitter?.id === 'cabinetCalculate');
  });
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
    showResult(false);
    current = null;
  });
  form.addEventListener('invalid', event => {
    const details = event.target.closest('details');
    if (details) details.open = true;
  }, true);
  $('cabinetSample').onclick = () => {
    draft = undefined; demoProfile = undefined; loadInputs(); selectProject(); form.requestSubmit($('cabinetCalculate'));
  };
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
      if (saved?.input?.demoProfile) {
        try { demoProfile = SolarProjects.profile(saved.input.demoProfile); } catch {}
      }
      loadInputs(saved?.input);
      projects = SolarProjects.list();
      projectSelection(new URLSearchParams(location.search).get('project'));
      if (!form.checkValidity()) {
        draft = undefined;
        demoProfile = undefined;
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
