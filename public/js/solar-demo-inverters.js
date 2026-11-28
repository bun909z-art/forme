(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const dialog = $('demoInverterDialog');
  const editor = $('demoInverterEditor');
  const savedSelect = $('demoCustomInverterList');
  const variantSelect = $('demoDatasheetModel');
  const status = $('demoCustomInverterStatus');
  const datasheetStatus = $('demoDatasheetStatus');
  const specFields = new Map();
  let sourceName = '';
  let analyzerRows = [];
  let revision = 0;

  for (const [key, label, min, max, integer] of SolarInverters.fields) {
    const container = document.createElement('label');
    container.textContent = label;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = min;
    input.max = max;
    input.step = integer ? '1' : 'any';
    container.append(input);
    $('demoCustomInverterSpecs').append(container);
    specFields.set(key, input);
  }

  function refresh(id) {
    savedSelect.replaceChildren(new Option('Tạo mẫu mới', ''), ...DemoInverterCatalog.list().map(item => new Option(item.name, item.id)));
    savedSelect.value = id || '';
  }

  function fill(item = {}) {
    $('demoCustomInverterName').value = item.name || '';
    $('demoCustomInverterPower').value = item.powerKw ?? '';
    $('demoCustomInverterPhase').value = item.phase ?? 0;
    for (const [key, input] of specFields) {
      input.value = item.technical?.[key] ?? '';
      input.removeAttribute('title');
    }
    $('demoCustomInverterPower').removeAttribute('title');
    sourceName = item.datasheet || '';
  }

  function resetAnalysis() {
    analyzerRows = [];
    variantSelect.replaceChildren();
    $('demoDatasheetVariants').hidden = true;
    datasheetStatus.textContent = '';
  }

  function applyAnalysis(index) {
    const parsed = InverterDatasheet.parse(analyzerRows, index);
    const count = Object.keys(parsed.evidence).length;
    if (!count && !parsed.name) {
      datasheetStatus.textContent = 'Chưa tìm được thông số trong phần văn bản. Bạn có thể nhập tay hoặc dán bảng.';
      return;
    }
    const filename = sourceName;
    fill({ ...parsed, datasheet: filename });
    for (const [key, input] of specFields) {
      input.title = parsed.evidence[key] ? 'Đọc từ trang ' + parsed.evidence[key] : '';
    }
    $('demoCustomInverterPower').title = parsed.evidence.powerKw ? 'Đọc từ trang ' + parsed.evidence.powerKw : '';
    if (count) dialog.querySelector('.demo-inverter-detail').open = true;
    datasheetStatus.textContent = 'Đọc được ' + count + ' thông số' +
      (parsed.name ? ' cho ' + parsed.name : '') + '. Kiểm tra các giá trị và điền ô còn thiếu.';
  }

  function parse(rows) {
    analyzerRows = rows;
    const variants = InverterDatasheet.models(rows);
    variantSelect.replaceChildren(...variants.map((variant, index) => new Option(variant.name, index)));
    $('demoDatasheetVariants').hidden = variants.length < 2;
    applyAnalysis(0);
  }

  async function readFile(file, ticket) {
    if (file.size > 12 * 1024 * 1024) throw new Error('Tệp datasheet tối đa 12 MB.');
    if (/\.txt$/i.test(file.name)) return InverterDatasheet.textRows(await file.text());
    if (!/\.pdf$/i.test(file.name)) throw new Error('Chọn tệp PDF hoặc TXT.');
    const PDF = await import('/vendor/pdfjs/pdf.min.mjs?v=6.5.438');
    PDF.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs?v=6.5.438';
    const task = PDF.getDocument({
      data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useWasm: false, disableFontFace: true
    });
    try {
      const document = await task.promise;
      const rows = [];
      const pages = Math.min(document.numPages, 40);
      for (let pageIndex = 1; pageIndex <= pages; pageIndex++) {
        if (ticket !== revision) return [];
        datasheetStatus.textContent = 'Đang đọc trang ' + pageIndex + '/' + pages + '…';
        const page = await document.getPage(pageIndex);
        const { items } = await page.getTextContent();
        rows.push(...InverterDatasheet.pdfRows(items, pageIndex));
      }
      if (!rows.length) throw new Error('PDF này không có lớp văn bản. Dùng bản PDF đã OCR, dán bảng hoặc nhập tay.');
      return rows;
    } finally {
      await task.destroy();
    }
  }

  $('demoEditInverter').onclick = () => {
    const selected = DemoInverterCatalog.main();
    refresh(selected.id.startsWith('custom-') ? selected.id : '');
    fill(selected);
    resetAnalysis();
    $('demoInverterTarget').value = 'demoInverter';
    status.textContent = '';
    dialog.showModal();
  };
  $('demoInverterClose').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { revision++; });
  editor.addEventListener('invalid', event => {
    const detail = event.target.closest('.demo-inverter-detail');
    if (detail) detail.open = true;
  }, true);
  savedSelect.onchange = () => {
    revision++;
    fill(DemoInverterCatalog.list().find(item => item.id === savedSelect.value));
    resetAnalysis();
  };
  variantSelect.onchange = () => applyAnalysis(Number(variantSelect.value));
  $('demoParseDatasheetText').onclick = () => {
    revision++;
    const text = $('demoDatasheetText').value.trim();
    if (!text) { datasheetStatus.textContent = 'Dán bảng thông số trước khi đọc.'; return; }
    sourceName = 'Bảng thông số đã dán';
    parse(InverterDatasheet.textRows(text));
  };
  $('demoDatasheetFile').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    const ticket = ++revision;
    resetAnalysis();
    datasheetStatus.textContent = 'Đang mở datasheet…';
    try {
      const rows = await readFile(file, ticket);
      if (ticket !== revision) return;
      sourceName = file.name;
      parse(rows);
    } catch (err) {
      if (ticket === revision) datasheetStatus.textContent = err.name === 'PasswordException'
        ? 'PDF có mật khẩu. Hãy dùng bản đã mở khóa hoặc dán bảng.' : err.message || 'Không đọc được PDF.';
    } finally {
      event.target.value = '';
    }
  };
  editor.onsubmit = event => {
    event.preventDefault();
    try {
      const technical = {};
      for (const [key, control] of specFields) if (control.value !== '') technical[key] = control.valueAsNumber;
      const id = savedSelect.value || 'custom-' + (crypto.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
      const item = SolarInverters.save({
        id, name: $('demoCustomInverterName').value, powerKw: $('demoCustomInverterPower').valueAsNumber,
        phase: Number($('demoCustomInverterPhase').value), technical, datasheet: sourceName
      });
      DemoInverterCatalog.apply(item, $('demoInverterTarget').value);
      dialog.close();
      $('demoProjectStatus').textContent = 'Đã lưu và chọn biến tần ' + item.name + '.';
    } catch (err) {
      status.textContent = err.message;
    }
  };
})();
