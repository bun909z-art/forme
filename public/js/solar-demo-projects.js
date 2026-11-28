(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const list = $('demoSavedProject');
  const name = $('demoProjectName');
  const status = $('demoProjectStatus');
  let active = null;

  function refresh() {
    const records = SolarProjects.list();
    list.replaceChildren(new Option('Chọn dự án để mở', ''), ...records.map(record => new Option(record.name, record.id)));
    list.value = active?.id || '';
    const link = $('demoToCabinet');
    link.hidden = !active;
    if (active) link.href = '/tu-dien-solar?project=' + encodeURIComponent(active.id);
    $('demoOpenProject').disabled = !list.value;
  }

  function newId() {
    return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  }

  function capture() {
    const title = name.value.trim();
    if (!title) { name.focus(); throw new Error('Nhập tên dự án.'); }
    return MaiSonSolarPlans.captureProject(title, active?.name === title ? active.id : newId());
  }

  function open(record) {
    const note = MaiSonSolarPlans.restore(record.design);
    active = record;
    name.value = record.name;
    refresh();
    status.textContent = note || 'Đã mở dự án ' + record.name + '.';
    return note;
  }

  $('demoSaveProject').onclick = () => {
    try {
      active = SolarProjects.save(capture());
      refresh();
      status.textContent = 'Đã lưu ' + active.name + ' trên trình duyệt.';
    } catch (err) { status.textContent = err.message; }
  };
  $('demoOpenProject').onclick = () => {
    try {
      const record = SolarProjects.list().find(item => item.id === list.value);
      if (record) open(record);
    } catch (err) { status.textContent = err.message; }
  };
  list.onchange = () => { $('demoOpenProject').disabled = !list.value; };
  $('demoDownloadProject').onclick = () => {
    try { SolarProjects.download(capture()); }
    catch (err) { status.textContent = err.message; }
  };
  $('demoImportProject').onclick = () => $('demoProjectFile').click();
  $('demoProjectFile').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const imported = await SolarProjects.fromFile(file);
      const note = open(imported);
      active = SolarProjects.save(imported);
      refresh();
      status.textContent = 'Đã nhập và mở dự án ' + active.name + '.' + (note ? ' ' + note : '');
    } catch (err) { status.textContent = err.message; }
    finally { event.target.value = ''; }
  };

  refresh();
})();
