(function () {
  'use strict';

  const deviceColors = { 'PV DC': '#b47432', 'GRID AC': '#277d9d', 'ATS AC': '#526bb5', 'BAT DC': '#8161a4', PE: '#3b9166' };
  const simulationInputs = {
    evn: 'cabinetSimEvn', eps: 'cabinetSimEps', pv: 'cabinetSimPv', battery: 'cabinetSimBattery', gridBreaker: 'cabinetSimGridBreaker',
    normalBreaker: 'cabinetSimNormalBreaker', backupBreaker: 'cabinetSimBackupBreaker', loadBreaker: 'cabinetSimLoadBreaker'
  };
  const atlas = new Image();
  const accessoryAtlas = new Image();
  atlas.src = '/assets/cabinet-hardware.png';
  accessoryAtlas.src = '/assets/cabinet-hardware-extra.png';
  // Crop rectangles in the 1254 × 1254 source atlas.
  const cells = {
    breaker: [94, 16, 213, 391], ats: [430, 28, 392, 372], spd: [918, 28, 268, 375],
    fuse: [151, 432, 113, 397], isolator: [504, 430, 247, 394], battery: [915, 433, 263, 389],
    lights: [42, 855, 320, 372], earth: [432, 931, 389, 246], terminal: [866, 858, 362, 367]
  };

  const accessoryCells = {
    mcb: [138, 6, 168, 406], mccb: [486, 10, 281, 395], rcbo: [941, 8, 193, 400],
    contactor: [82, 428, 279, 383], overload: [482, 432, 294, 376], timer: [968, 428, 130, 389],
    meter: [75, 839, 285, 403], distribution: [434, 883, 384, 317], supply: [900, 841, 281, 405]
  };
  const busbarColors = { busl: '#684d40', busn: '#307bab', buspe: '#327348' };

  function artwork(part) {
    if (part.art) return part.art;
    if (part.label === 'ATS') return 'ats';
    if (part.label.startsWith('SPD')) return 'spd';
    if (part.label === 'HL-ATS') return 'lights';
    if (part.label === 'QF-BAT') return 'battery';
    if (part.label.startsWith('FU-')) return 'fuse';
    if (part.label.startsWith('QS-')) return 'isolator';
    if (part.group === 'PE') return 'earth';
    if (part.optional) return 'terminal';
    return 'breaker';
  }

  function hardware(ctx, part, x, y, width, height, naturalRatio = width / height) {
    const baseColor = busbarColors[part.library];
    if (baseColor) {
      const ratio = 3.6 / naturalRatio;
      const w = width * Math.min(1, ratio), h = height * Math.min(1, 1 / ratio);
      ctx.save();
      ctx.translate(x + (width - w) / 2, y + (height - h) / 2);
      ctx.scale(w, h);
      ctx.fillStyle = baseColor;
      ctx.fillRect(.02, .05, .96, .90);
      ctx.fillStyle = '#ac7934';
      ctx.fillRect(.07, .20, .86, .60);
      ctx.fillStyle = '#e7ba61';
      ctx.fillRect(.07, .20, .86, .20);
      for (let i = 0; i < 6; i++) {
        const left = .106 + i * .138;
        ctx.fillStyle = '#755224';
        ctx.fillRect(left, .35, .10, .35);
        ctx.fillStyle = '#ddd3b6';
        ctx.fillRect(left + .013, .39, .074, .26);
        ctx.fillStyle = '#756c54';
        ctx.fillRect(left + .044, .40, .012, .23);
      }
      ctx.restore();
      return true;
    }
    const name = artwork(part);
    const image = Object.hasOwn(cells, name) ? atlas : accessoryAtlas;
    if (!image.complete || !image.naturalWidth) return false;
    const [sx, sy, sw, sh] = (image === atlas ? cells : accessoryCells)[name];
    const ratio = (sw / sh) / naturalRatio;
    const w = width * Math.min(1, ratio);
    const h = height * Math.min(1, 1 / ratio);
    ctx.drawImage(image, sx, sy, sw, sh, x + (width - w) / 2, y + (height - h) / 2, w, h);
    return true;
  }

  const breakerControls = {
    'acBreaker-0': 'gridBreaker', 'atsGrid-0': 'normalBreaker', 'atsEps-0': 'backupBreaker', 'atsLoad-0': 'loadBreaker'
  };
  const mounts = new WeakMap();
  const cap = (value, lo, hi) => Math.max(lo, Math.min(value, hi));
  const byId = id => document.getElementById(id);
  const searchText = value => value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

  function mount(canvas, result, onChange) {
    mounts.get(canvas)?.();
    let transferTimer;
    const loaded = () => { library(); draw(); };
    for (const image of [atlas, accessoryAtlas]) image.addEventListener('load', loaded, { once: true });
    mounts.set(canvas, () => {
      clearTimeout(transferTimer);
      for (const image of [atlas, accessoryAtlas]) image.removeEventListener('load', loaded);
    });
    const model = CabinetPlan.create(result);
    const ctx = canvas.getContext('2d');
    const { width, height, depth } = model.layout;
    const deviceSelect = byId('cabinetDevice');
    const wireSelect = byId('cabinetWire');
    const manualTemplate = byId('cabinetManualShowTemplate');
    manualTemplate.checked = false;
    const status = byId('cabinetEditorStatus');
    const partFields = { model: 'cabinetPartModel', amps: 'cabinetPartAmps', volts: 'cabinetPartVolts', interruptKa: 'cabinetPartInterrupt' };
    const simHour = byId('cabinetSimHour');
    byId('cabinetSimHourControl').hidden = !result.input.demoProfile;
    simHour.replaceChildren(...Array.from({ length: 24 }, (_, hour) => new Option(String(hour).padStart(2, '0') + ':00', hour)));
    simHour.value = String(result.input.demoProfile?.hour ?? 12);
    let plan = CabinetPlan.sanitize(model, result.plan);
    let yaw = 0, pitch = 0, zoom = 1;
    let isFlat = true;
    let panX = 0, panY = 0;
    let mode = 'devices';
    let wireFocus = '';
    let position = 'I';
    let simulation;
    let armed = null;
    let wireStart = null;
    let wirePointer = null;
    let wireDevice = null;
    let terminals = [];
    const coreSelect = byId('cabinetWireCore');
    const history = [CabinetPlan.sanitize(model, plan)];
    let cursor = 0;
    let highlight = true;
    let drag;
    let faces = [];
    let railHandles = [];
    let selectedRail = 0;
    let handle;
    let selectedDevice = model.devices.find(item => item.id === 'atsSwitch-0') || model.devices[0];
    let selectedWire = model.links.find(link => link.id === 'ats-grid') || model.links[0];

    const names = Object.fromEntries(result.bom.map(part => [part.label, part.name]));
    const partCode = part => {
      const matches = model.devices.filter(item => item.label === part.label);
      return matches.length > 1 ? part.label + ' ' + (matches.indexOf(part) + 1) : part.label;
    };
    const partName = part => part.name || names[part.label] || part.label;
    byId('cabinetSimAuto').checked = false;
    byId('cabinetSimBatteryLabel').hidden = !result.battery;
    document.querySelectorAll('[data-sim-ats]').forEach(label => { label.hidden = !result.ats; });
    for (const id of Object.values(simulationInputs)) byId(id).checked = true;
    byId('cabinetLibrarySearch').value = '';
    byId('cabinetWireSearch').value = '';
    byId('cabinetLibraryScope').value = 'all';
    byId('cabinetSnap').checked = true;
    byId('cabinetRail').replaceChildren(...model.layout.rails.map((rail, at) =>
      new Option('Ray ' + (at + 1) + ' · ' + CabinetPlan.labels[rail.group], at)));
    byId('cabinetRailX').min = 10;
    byId('cabinetRailX').max = width - model.layout.capacity * CabinetPlan.pitch - 10;
    byId('cabinetRailY').min = 34;
    byId('cabinetRailY').max = height - 60;
    byId('cabinetWireMode').setAttribute('aria-pressed', 'false');
    byId('cabinetDeviceMode').setAttribute('aria-pressed', 'true');

    function project(x, y, z = 0) {
      const cx = x - width / 2, cy = y - height / 2;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const cosp = Math.cos(pitch), sinp = Math.sin(pitch);
      const k = zoom * Math.min((canvas.width - 70) / (width + 35), (canvas.height - 35) / (height + 26));
      const w = -cx * sin + z * cos;
      return { x: canvas.width / 2 + panX + (cx * cos + z * sin) * k,
        y: canvas.height / 2 + panY + (cy * cosp - w * sinp) * k };
    }

    function unproject(point, z) {
      const base = project(0, 0, z), dx = project(1, 0, z), dy = project(0, 1, z);
      const a = dx.x - base.x, b = dy.x - base.x, c = dx.y - base.y, d = dy.y - base.y;
      const deltaX = point.x - base.x, deltaY = point.y - base.y, determinant = a * d - b * c;
      return { x: (d * deltaX - b * deltaY) / determinant, y: (a * deltaY - c * deltaX) / determinant };
    }

    function polygon(points, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      points.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
    }

    function path(points, color, lineWidth) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      points.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    function plane(x, y, w, h, z) {
      return [project(x, y, z), project(x + w, y, z), project(x + w, y + h, z), project(x, y + h, z)];
    }

    function box(x, y, w, h, from, to, front, edge, side, line = '#233d46') {
      const lower = plane(x, y, w, h, from), upper = plane(x, y, w, h, to);
      const sidePair = yaw < 0 ? [1, 2] : [0, 3];
      const capPair = pitch < 0 ? [0, 1] : [3, 2];
      const connect = ([a, b]) => [lower[a], lower[b], upper[b], upper[a]];
      polygon(connect(sidePair), side, line);
      polygon(connect(capPair), edge, line);
      polygon(upper, front, line);
      return upper;
    }

    function label(text, x, y, z, color, size = 12) {
      const p = project(x, y, z);
      ctx.font = '700 ' + size + 'px system-ui';
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, p.x, p.y);
    }

    function faceTag(face, text, compact, position, selected, inactive = false) {
      const [left, right, , bottom] = face;
      const width = Math.abs(right.x - left.x);
      const faceHeight = Math.abs(bottom.y - left.y);
      if (width < 12 || faceHeight < 16) return;
      const tagHeight = Math.min(13, faceHeight * .39);
      const x = (left.x + right.x) / 2 + (bottom.x - left.x) * position;
      const y = (left.y + right.y) / 2 + (bottom.y - left.y) * position;
      ctx.save();
      ctx.font = '750 ' + Math.min(10, tagHeight - 2) + 'px system-ui';
      const available = width - 4;
      const name = ctx.measureText(text).width + 4 <= available ? text : compact;
      const tagWidth = ctx.measureText(name).width + 4;
      if (name && tagWidth <= available) {
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        for (const point of face.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.closePath();
        ctx.clip();
        ctx.fillStyle = selected ? '#1f6a51' : inactive ? '#f8e4e5' : '#e9f2ef';
        ctx.fillRect(x - tagWidth / 2, y - tagHeight / 2, tagWidth, tagHeight);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = selected ? '#fff' : inactive ? '#982226' : '#254742';
        ctx.fillText(name, x, y);
      }
      ctx.restore();
    }

    function refreshSimulation() {
      const state = Object.fromEntries(Object.entries(simulationInputs).map(([key, id]) => [key, byId(id).checked]));
      simulation = CabinetSim.evaluate(model, plan, result, { ...state, position, hour: Number(simHour.value) });
      const n = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
      const reading = (number, unit) => number === null ? '—' : n.format(number) + ' ' + unit;
      const metrics = [
        ['GRID inverter', simulation.gridOnline ? 'Có nguồn' : 'Mất nguồn'],
        ['MPPT có PV', simulation.mppts + '/' + result.input.usedMppts]
      ];
      if (result.input.demoProfile) {
        metrics.push(['PV theo giờ Demo', reading(simulation.pvKw, 'kW')]);
        if (result.input.demoProfile.batteryKwh > 0) metrics.push(['Pin toàn hệ Demo', reading(result.input.demoProfile.batteryKwh, 'kWh')]);
      }
      if (result.battery) metrics.push(['Pin DC', simulation.batteryOnline ? 'Có đường nối' : 'Tách nguồn']);
      if (result.ats) metrics.push(
        ['Nguồn tải', simulation.loadOnline ? simulation.source : 'Tách nguồn'],
        ['Điện áp tải', reading(simulation.volts, 'V')],
        ['Dòng tải', reading(simulation.amps, 'A')],
        ['Công suất tải', reading(simulation.kw, 'kW')]
      );
      byId('cabinetTelemetry').replaceChildren(...metrics.map(([name, value]) => {
        const box = document.createElement('div');
        const title = document.createElement('dt');
        const detail = document.createElement('dd');
        title.textContent = name;
        detail.textContent = value;
        box.append(title, detail);
        return box;
      }));
      byId('cabinetSimAlerts').replaceChildren(...simulation.alerts.map(alert => {
        const li = document.createElement('li');
        li.textContent = alert.text;
        return li;
      }));
    }

    function simulate() {
      clearTimeout(transferTimer);
      refreshSimulation();
      if (result.ats && mode === 'sim' && byId('cabinetSimAuto').checked) {
        const target = simulation.available.I ? 'I' : simulation.available.II ? 'II' : '0';
        if (target !== position) {
          position = '0';
          refreshSimulation();
          status.textContent = target === '0' ? 'ATS tự động tách tải vì mất cả hai nguồn.' : 'ATS đang chuyển qua vị trí 0.';
          if (target !== '0') transferTimer = setTimeout(() => {
            position = target;
            status.textContent = 'ATS tự động chọn nguồn ' + (target === 'I' ? 'EVN.' : 'EPS.');
            refreshSimulation();
            draw();
          }, 450);
        }
      }
      draw();
    }

    function fillSpec() {
      const spec = plan.deviceSpecs?.[selectedDevice?.id];
      const { current, voltage, interrupt, note } = CabinetPlan.ratingFields(selectedDevice);
      byId('cabinetPartTitle').textContent = selectedDevice ? partCode(selectedDevice) + ' · ' + partName(selectedDevice) : '';
      byId('cabinetPartNote').textContent = note || '';
      byId('cabinetPartCurrentField').hidden = current === null && !spec?.amps;
      byId('cabinetPartCurrentLabel').textContent = current === 'Ie'
        ? 'Dòng điện làm việc Ie (A)' : current === null ? 'Giá trị dòng đã nhập (A)' : 'Dòng điện định mức In (A)';
      byId('cabinetPartVoltageLabel').textContent = voltage === 'Uc'
        ? 'Điện áp làm việc liên tục tối đa Uc (V)' : 'Điện áp định mức (V)';
      byId('cabinetPartInterruptField').hidden = !interrupt && !spec?.interruptKa;
      byId('cabinetPartInterruptLabel').textContent = 'Khả năng cắt ngắn mạch' + (interrupt ? ' ' + interrupt : '') + ' (kA)';
      for (const [key, id] of Object.entries(partFields)) byId(id).value = spec?.[key] ?? '';
    }

    function library() {
      const search = searchText(byId('cabinetLibrarySearch').value.trim());
      const scope = byId('cabinetLibraryScope').value;
      const firstAvailable = new Set();
      const list = model.devices.filter(part => {
        const alias = part.label.startsWith('SPD') ? 'cắt sét' : part.library?.startsWith('xt') ? 'terminal' :
          part.library?.startsWith('bus') ? 'bus bar' : '';
        if ((scope === 'catalog' && !part.optional) || (scope === 'project' && part.optional) ||
            !searchText(part.label + ' ' + partName(part) + ' ' + alias).includes(search)) return false;
        if (!part.library || CabinetPlan.mounted(part, plan)) return true;
        if (firstAvailable.has(part.library)) return false;
        firstAvailable.add(part.library);
        return true;
      });
      byId('cabinetLibraryItems').replaceChildren(...list.map(part => {
        const item = document.createElement('button');
        const image = document.createElement('canvas');
        const text = document.createElement('span');
        const code = document.createElement('strong');
        const title = document.createElement('small');
        item.type = 'button';
        item.draggable = true;
        item.title = partCode(part) + ' · ' + partName(part);
        item.dataset.part = part.id;
        item.setAttribute('aria-pressed', String(selectedDevice === part));
        code.textContent = partCode(part) + ' · ' + part.modules + ' DIN';
        title.textContent = partName(part) + (CabinetPlan.mounted(part, plan) ? '' : ' · chưa đặt');
        image.width = 72;
        image.height = 72;
        image.setAttribute('aria-hidden', 'true');
        hardware(image.getContext('2d'), part, 0, 0, 72, 72);
        text.append(code, title);
        item.append(image, text);
        return item;
      }));
      const devices = selectedDevice && !list.includes(selectedDevice) ? [selectedDevice, ...list] : list;
      deviceSelect.replaceChildren(...devices.map(part => new Option(partCode(part) + ' · ' + partName(part), part.id)));
      deviceSelect.value = selectedDevice?.id ?? '';
      byId('cabinetParkDevice').disabled = !selectedDevice || !CabinetPlan.mounted(selectedDevice, plan);
      byId('cabinetPlaceDevice').disabled = !selectedDevice || CabinetPlan.mounted(selectedDevice, plan);
    }

    function wireChoices() {
      const links = wireDevice ? model.links.filter(link => link.from === wireDevice || link.to === wireDevice) : model.links;
      if (!links.includes(selectedWire)) {
        selectedWire = links.find(link => !CabinetPlan.connected(model, plan, link)) || links[0];
        syncWire();
      }
      wireSelect.replaceChildren(...links.map(link => new Option(link.title + ' (' + link.cores.join(' · ') + ')', link.id)));
      wireSelect.value = selectedWire?.id ?? '';
      byId('cabinetAllLinks').hidden = !wireDevice;
    }

    function syncWire() {
      const cores = selectedWire?.cores || [];
      coreSelect.replaceChildren(new Option('Cả tuyến', ''), ...cores.map(core => new Option(core, core)));
      wireStart = null;
      wirePointer = null;
    }

    function changeConnection(attach) {
      if (!selectedWire) return;
      if (attach && ![selectedWire.from, selectedWire.to].every(id => model.virtual[id] ||
          CabinetPlan.mounted(model.devices.find(part => part.id === id), plan))) {
        status.textContent = 'Đưa cả hai linh kiện của tuyến lên ray trước khi nối.';
        return;
      }
      const current = new Set(plan.open?.[selectedWire.id] || []);
      for (const core of coreSelect.value ? [coreSelect.value] : selectedWire.cores) {
        if (attach) current.delete(core);
        else current.add(core);
      }
      (plan.open ||= {})[selectedWire.id] = [...current];
      wireStart = null;
      status.textContent = (attach ? 'Đã nối ' : 'Đã tháo ') + (coreSelect.value || 'cả tuyến') + ' · ' + selectedWire.title;
      commit();
    }

    function renderWireList() {
      const list = byId('cabinetWireList');
      const query = searchText(byId('cabinetWireSearch').value.trim());
      const portMap = new Map(CabinetPlan.ports(model, plan).map(port => [port.key, port]));
      const name = id => {
        if (model.virtual[id]) return model.virtual[id].label;
        const part = model.devices.find(item => item.id === id);
        const label = partName(part);
        const code = partCode(part);
        return code === label ? code : code + ' · ' + label;
      };
      const coreLabel = { '+': 'DC+', '-': 'DC−', N: 'N', PE: 'PE', SIG: 'Tín hiệu' };
      const rows = model.links.flatMap(link => {
        const cores = link.cores.filter(core => CabinetPlan.connected(model, plan, link, core));
        if (!cores.length) return [];
        return [{ key: 'plan:' + link.id, from: name(link.from), to: name(link.to), title: link.title,
          swatches: cores.map(core => [coreLabel[core] || core, CabinetPlan.colors[core]]) }];
      });
      for (const wire of plan.manualWires || []) {
        const from = portMap.get(wire.from), to = portMap.get(wire.to);
        if (!from || !to) continue;
        rows.push({ key: 'manual:' + wire.id, from: from.label, to: to.label, title: wire.id.toUpperCase(),
          swatches: [CabinetPlan.manualColors[wire.color]] });
      }
      const matches = rows.filter(row => searchText(row.title + ' ' + row.from + ' ' + row.to).includes(query));
      list.replaceChildren(...matches.map(row => {
        const button = document.createElement('button');
        const title = document.createElement('strong');
        const endpoints = document.createElement('small');
        const swatches = document.createElement('span');
        button.type = 'button';
        button.dataset.route = row.key;
        button.setAttribute('aria-pressed', String(wireFocus === row.key));
        title.textContent = row.title;
        endpoints.textContent = row.from + ' → ' + row.to;
        swatches.className = 'cabinet-wire-swatches';
        for (const [label, color] of row.swatches) {
          const badge = document.createElement('span');
          const dot = document.createElement('i');
          dot.setAttribute('aria-hidden', 'true');
          dot.style.setProperty('--wire-color', color);
          badge.append(dot, label);
          swatches.append(badge);
        }
        button.append(title, endpoints, swatches);
        return button;
      }));
      if (!matches.length) {
        const empty = document.createElement('p');
        empty.className = 'cabinet-muted';
        empty.textContent = query ? 'Không tìm thấy tuyến phù hợp.' : 'Chưa có dây nối giữa các thiết bị đang đặt.';
        list.append(empty);
      }
    }

    function draw() {
      faces = [];
      handle = null;
      terminals = [];
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, '#192941');
      gradient.addColorStop(1, '#111c2e');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#293d57';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 14; x < canvas.width; x += 28) { ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); }
      for (let y = 14; y < canvas.height; y += 28) { ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); }
      ctx.stroke();
      box(0, 0, width, height, -depth * 0.38, 0, '#8192a7', '#bfd0e1', '#4e6481', '#415774');
      polygon(plane(10, 10, width - 20, height - 20, 1), '#eaf0f7', '#94abc3');
      if (isFlat) {
        for (let y = 40; y < height - 25; y += 15) {
          for (let x = 33; x < width - 31; x += 15) {
            const dot = project(x, y, 2);
            ctx.fillStyle = '#c5d5e7';
            ctx.fillRect(dot.x, dot.y, 1.6, 1.6);
          }
        }
      }
      for (const x of [11, width - 31]) polygon(plane(x, 34, 20, height - 69, 4), '#71879e', '#516882');
      railHandles = [];
      for (let index = 0; index < model.layout.rails.length; index++) {
        const rail = model.layout.rails[index];
        const { x, y, w, h } = CabinetPlan.railBounds(model, index, plan);
        const selected = mode === 'rails' && index === selectedRail;
        box(x, y + CabinetPlan.railInset, w, h, 2, 10, selected ? '#91baff' : '#c5d2e2', '#edf3f9', '#8195af');
        label(CabinetPlan.labels[rail.group], x, y - 22, 2, '#2b4768', 11);
        if (mode === 'rails') {
          const grip = project(x + w + 9, y + 23, 10);
          railHandles.push(grip);
        }
      }

      for (const link of model.links) {
        const selected = mode === 'wires' && link === selectedWire;
        const focused = wireFocus === 'plan:' + link.id;
        if (mode === 'devices' || mode === 'rails' || (mode === 'free' && !manualTemplate.checked)) continue;
        if (mode === 'wires' && highlight && !selected && !focused && link.cores[0] !== 'PE') continue;
        const route = CabinetPlan.wire(model, plan, link);
        const active = simulation?.live.has(link.id);
        ctx.globalAlpha = mode === 'sim' ? (active ? 1 : .15) : wireFocus ? (focused ? 1 : .16) : (selected || mode === 'overview' ? .95 : .53);
        link.cores.forEach((core, index) => {
          if (!CabinetPlan.connected(model, plan, link, core)) return;
          const shift = (index - (link.cores.length - 1) / 2) * 3;
          path(route.points.map(point => project(point.x + shift, point.y + shift, 18)), CabinetPlan.colors[core], focused ? 4 : selected || mode === 'overview' || (active && mode === 'sim') ? 2.7 : 1.55);
        });
        ctx.globalAlpha = 1;
        if (selected) {
          if (!route.auto && link.cores.some(core => CabinetPlan.connected(model, plan, link, core))) handle = project(route.bend.x, route.bend.y, 18);
          terminals = CabinetPlan.endpoints(model, plan, link).map(point => project(point.x, point.y, 35));
        }
      }

      for (const point of Object.values(model.virtual)) {
        if (model.links.some(link => model.virtual[link.from] === point || model.virtual[link.to] === point)) {
          label(point.label, point.x - 24, point.y, 6, '#12363f', 10);
        }
      }

      for (const part of model.devices) {
        if (!CabinetPlan.mounted(part, plan)) continue;
        const { x, y, w, h } = CabinetPlan.bounds(model, part, plan);
        const isAts = part.id === 'atsSwitch-0';
        const z = isAts ? 67 : 42;
        const face = plane(x, y, w, h, z);
        const selected = part === selectedDevice && mode === 'devices';
        if (!isFlat) box(x, y, w, h, 10, z, '#c9d4d2', '#d4e0e0', '#8c9faa', '#778e8c');
        if (selected) polygon(face, '#dae9ff', '#255bad');
        const [origin, right, , bottom] = face;
        ctx.save();
        ctx.transform(right.x - origin.x, right.y - origin.y, bottom.x - origin.x, bottom.y - origin.y, origin.x, origin.y);
        if (!hardware(ctx, part, .03, .01, .94, .98, w / h)) {
          ctx.fillStyle = deviceColors[part.group];
          ctx.fillRect(.12, .12, .76, .76);
        }
        ctx.restore();
        faces.push({ face, part, z });
        const breaker = breakerControls[part.id];
        if (mode === 'sim' && breaker) {
          const on = byId(simulationInputs[breaker]).checked;
          faceTag(face, on ? 'ON' : 'OFF', '', .19, on, !on);
        }
        if (part.label === 'HL-ATS' && mode === 'sim') {
          const index = ['I', '0', 'II'].indexOf(position);
          const point = project(x + w * (.27 + index * .23), y + h * .48, z + 1);
          ctx.beginPath();
          ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = ['#ff665d', '#ffca41', '#46e896'][index];
          ctx.fill();
        }
        const name = isAts ? 'ATS · ' + position : partCode(part);
        const compact = part.label.startsWith('MCB DC') ? 'DC' : part.label.split(/[ -]/)[0];
        faceTag(face, name, compact, .81, selected);
      }

      railHandles.forEach((grip, index) => {
        ctx.beginPath();
        ctx.arc(grip.x, grip.y, portRadius() * .85, 0, 2 * Math.PI);
        ctx.fillStyle = index === selectedRail ? '#1e7054' : '#526e67';
        ctx.fill();
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.font = '750 14px system-ui';
        ctx.fillStyle = '#fff';
        ctx.fillText(String(index + 1), grip.x, grip.y);
        ctx.textAlign = 'start';
      });

      if (handle) {
        ctx.beginPath();
        ctx.arc(handle.x, handle.y, portRadius() * .58, 0, Math.PI * 2);
        ctx.fillStyle = '#fabb64';
        ctx.fill();
        ctx.strokeStyle = '#243f4b';
        ctx.stroke();
      }
      if (wirePointer && terminals[wireStart]) {
        const start = terminals[wireStart];
        ctx.setLineDash([7, 5]);
        path([start, { x: wirePointer.x, y: start.y }, wirePointer], '#ffc471', 2);
        ctx.setLineDash([]);
      }
      terminals.forEach((terminal, index) => {
        ctx.beginPath();
        ctx.arc(terminal.x, terminal.y, portRadius(), 0, 2 * Math.PI);
        ctx.fillStyle = wireStart === index ? '#ffc471' : '#146953';
        ctx.fill();
        ctx.strokeStyle = '#12435a';
        ctx.stroke();
        ctx.fillStyle = wireStart === index ? '#14363f' : '#ffffff';
        ctx.font = '800 ' + Math.round(portRadius()) + 'px system-ui';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(String(index + 1), terminal.x, terminal.y);
        ctx.textAlign = 'start';
      });
      byId('cabinetViewControls').querySelectorAll('[data-view=left], [data-view=right]').forEach(button => { button.hidden = isFlat; });
      byId('cabinetViewControls').querySelector('[data-view=flat]').setAttribute('aria-pressed', String(isFlat));
      byId('cabinetViewControls').querySelector('[data-view=home]').setAttribute('aria-pressed', String(!isFlat));
      if (mode === 'free' || mode === 'overview') manual.render(mode === 'free', wireFocus);
      byId('cabinetWireInspector').hidden = !['free', 'overview'].includes(mode);
      canvas.classList.toggle('wiring', mode === 'wires' || mode === 'free');
      byId('cabinetManualControls').hidden = mode !== 'free';
      canvas.classList.toggle('rails', mode === 'rails');
      byId('cabinetRailControls').hidden = mode !== 'rails';
      byId('cabinetDeviceControls').hidden = mode !== 'devices';
      byId('cabinetWireControls').hidden = mode !== 'wires';
      byId('cabinetShowAll').checked = !highlight;
      byId('cabinetMoveControls').hidden = ['sim', 'free', 'overview'].includes(mode);
      byId('cabinetSimControls').hidden = mode !== 'sim';
      byId('cabinetAtsPositions').hidden = !result.ats || !['devices', 'rails', 'sim'].includes(mode);
      for (const el of byId('cabinetAtsPositions').querySelectorAll('button')) {
        el.setAttribute('aria-pressed', String(el.dataset.position === position));
      }
    }

    function publish() {
      byId('cabinetUndo').disabled = cursor === 0;
      byId('cabinetRedo').disabled = cursor === history.length - 1;
      onChange(CabinetPlan.sanitize(model, plan));
      fillSpec();
      library();
      syncRail();
      manual.refresh();
      renderWireList();
      simulate();
    }

    function commit() {
      plan = CabinetPlan.sanitize(model, plan);
      if (JSON.stringify(plan) !== JSON.stringify(history[cursor])) {
        history.splice(cursor + 1, history.length, plan);
        if (history.length > 50) history.shift();
        cursor = history.length - 1;
      }
      plan = CabinetPlan.sanitize(model, history[cursor]);
      publish();
    }

    function historyStep(delta) {
      const next = cursor + delta;
      if (!history[next]) return;
      cursor = next;
      plan = CabinetPlan.sanitize(model, history[cursor]);
      armed = null;
      status.textContent = delta < 0 ? 'Đã hoàn tác.' : 'Đã làm lại.';
      publish();
    }

    function movePart(position, quiet = false) {
      if (!selectedDevice) return false;
      const previous = plan.devices[selectedDevice.id];
      const parked = plan.parked;
      if (parked?.includes(selectedDevice.id)) plan.parked = parked.filter(id => id !== selectedDevice.id);
      plan.devices[selectedDevice.id] = position;
      if (CabinetPlan.occupied(model, plan, selectedDevice.id)) {
        if (previous) plan.devices[selectedDevice.id] = previous;
        else delete plan.devices[selectedDevice.id];
        if (parked) plan.parked = parked;
        if (!quiet) status.textContent = 'Vị trí bị chồng linh kiện hoặc vượt mép tủ.';
        return false;
      }
      if (!previous || JSON.stringify(previous) !== JSON.stringify(position)) delete plan.autoRoutes;
      status.textContent = partCode(selectedDevice) + (position.rail === undefined
        ? ' · X ' + position.x + ' mm, Y ' + position.y + ' mm'
        : ' · ray ' + (position.rail + 1) + ' · vị trí ' + (position.start + 1));
      return true;
    }

    function moveTo(x, y) {
      const { w, h } = CabinetPlan.bounds(model, selectedDevice, plan);
      if (!byId('cabinetSnap').checked) {
        return movePart({
          x: Math.round(cap(x, 10, width - w - 11)),
          y: Math.round(cap(y, 29, height - h - 29))
        });
      }
      const candidates = model.layout.rails.map((_, rail) => ({ rail, ...CabinetPlan.railBounds(model, rail, plan) }));
      const distance = rail => Math.abs(rail.y + CabinetPlan.railInset + rail.h / 2 - (y + h / 2));
      const closest = candidates.reduce((best, rail) => distance(rail) < distance(best) ? rail : best);
      const start = cap(Math.round((x - closest.x) / CabinetPlan.pitch), 0, model.layout.capacity - selectedDevice.modules);
      return movePart({ rail: closest.rail, start });
    }

    function syncRail() {
      const box = CabinetPlan.railBounds(model, selectedRail, plan);
      byId('cabinetRail').value = selectedRail;
      byId('cabinetRailX').value = box.x;
      byId('cabinetRailY').value = box.y;
      const offsets = model.layout.rails.map((_, index) => CabinetPlan.railBounds(model, index, plan).y - box.y);
      const above = Math.max(-Infinity, ...offsets.filter(value => value < 0));
      const below = Math.min(Infinity, ...offsets.filter(value => value > 0));
      byId('cabinetRailSpacing').textContent = [
        Number.isFinite(above) ? 'Cách ray trên ' + (-above) + ' mm' : '',
        Number.isFinite(below) ? 'Cách ray dưới ' + below + ' mm' : ''
      ].filter(Boolean).join(' · ');
    }

    function moveRail(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      const previous = plan.rails?.[selectedRail];
      (plan.rails ||= {})[selectedRail] = {
        x: Math.round(cap(x, 10, width - model.layout.capacity * CabinetPlan.pitch - 10)),
        y: Math.round(cap(y, 34, height - 60))
      };
      if (CabinetPlan.railCollision(model, plan) || CabinetPlan.occupied(model, plan)) {
        if (previous) plan.rails[selectedRail] = previous;
        else delete plan.rails[selectedRail];
        status.textContent = 'Ray hoặc thiết bị bám ray bị chồng lên bố trí hiện tại.';
        return false;
      }
      syncRail();
      const point = plan.rails[selectedRail];
      if (!previous || previous.x !== point.x || previous.y !== point.y) delete plan.autoRoutes;
      status.textContent = 'Ray ' + (selectedRail + 1) + ' · X ' + point.x + ' mm, Y ' + point.y + ' mm';
      return true;
    }

    function moveWire(point) {
      if (!selectedWire) return;
      if (plan.autoRoutes) delete plan.autoRoutes[selectedWire.id];
      plan.wires[selectedWire.id] = {
        x: Math.round(cap(point.x, 10, width - 10)),
        y: Math.round(cap(point.y, 29, height - 29))
      };
      status.textContent = selectedWire.title + ' · ' + selectedWire.cores.join(' / ');
    }

    const pointer = event => {
      const rect = canvas.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
    };

    function place(point) {
      const board = unproject(point, 18);
      const { w, h } = CabinetPlan.bounds(model, selectedDevice, plan);
      if (!moveTo(board.x - w / 2, board.y - h / 2)) return;
      armed = null;
      commit();
    }

    function portRadius() {
      return cap(15 * canvas.width / (canvas.clientWidth || canvas.width), 14, 34);
    }

    function terminalAt(point) {
      let nearest = -1, best = portRadius() + 8;
      terminals.forEach((terminal, index) => {
        const distance = Math.hypot(terminal.x - point.x, terminal.y - point.y);
        if (distance < best) { nearest = index; best = distance; }
      });
      return nearest;
    }

    function hit(face, point) {
      ctx.beginPath();
      ctx.moveTo(face[0].x, face[0].y);
      face.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      return ctx.isPointInPath(point.x, point.y);
    }

    canvas.onpointerdown = event => {
      if (event.button !== 0 || drag) return;
      const p = pointer(event);
      if (mode === 'free') {
        const action = manual.press(p);
        if (action) {
          if (action.kind !== 'handled') {
            drag = { type: 'manual', id: event.pointerId, action };
            canvas.setPointerCapture(drag.id);
          }
          return;
        }
      }
      if (mode === 'devices' && armed && selectedDevice) { place(p); return; }
      const terminal = mode === 'wires' ? terminalAt(p) : -1;
      if (terminal >= 0) {
        if (wireStart !== null && terminal !== wireStart) { changeConnection(true); return; }
        wireStart = terminal;
        drag = { type: 'terminal', id: event.pointerId, terminal };
        canvas.setPointerCapture(drag.id);
        status.textContent = 'Kéo sang cổng còn lại hoặc chạm cổng đó để nối.';
        draw();
        return;
      }
      if (mode === 'rails') {
        const rail = railHandles.findIndex(grip => Math.hypot(grip.x - p.x, grip.y - p.y) < portRadius() + 7);
        if (rail >= 0) {
          selectedRail = rail;
          const box = CabinetPlan.railBounds(model, rail, plan);
          drag = { type: 'rail', id: event.pointerId, box, start: unproject(p, 10) };
          canvas.setPointerCapture(drag.id);
          canvas.classList.add('dragging');
          syncRail();
          draw();
          return;
        }
      }
      const found = faces.findLast(item => hit(item.face, p));
      if (found && mode === 'wires') {
        wireDevice = found.part.id;
        const linked = model.links.some(link => link.from === wireDevice || link.to === wireDevice);
        if (!linked) {
          wireDevice = null;
          status.textContent = 'Thiết bị này chưa có tuyến dây trong phương án.';
          return;
        }
        wireChoices();
        status.textContent = 'Chọn tuyến của ' + partName(found.part) + ', rồi chạm hoặc kéo giữa hai cổng.';
        draw();
        return;
      }
      if (found && mode === 'sim') {
        const control = breakerControls[found.part.id];
        if (control) {
          const input = byId(simulationInputs[control]);
          input.checked = !input.checked;
          status.textContent = found.part.label + (input.checked ? ' đang đóng.' : ' đang mở.');
          simulate();
          return;
        }
      }
      if (found && mode === 'devices') {
        selectedDevice = found.part;
        deviceSelect.value = found.part.id;
        fillSpec();
        library();
        const box = CabinetPlan.bounds(model, found.part, plan);
        drag = { type: 'device', z: found.z, box, start: unproject(p, found.z) };
        draw();
      } else if (handle && Math.hypot(handle.x - p.x, handle.y - p.y) < portRadius() + 8) {
        drag = { type: 'wire', z: 18 };
      } else drag = { type: 'view', p, yaw, pitch, panX, panY };
      drag.id = event.pointerId;
      canvas.setPointerCapture(drag.id);
      canvas.classList.add('dragging');
    };
    canvas.onpointermove = event => {
      if (!drag) {
        if (mode === 'free' && event.pointerType === 'mouse') manual.hover(pointer(event));
        return;
      }
      if (event.pointerId !== drag.id) return;
      const p = pointer(event);
      if (drag.type === 'manual') { manual.move(drag.action, p); return; }
      if (drag.type === 'terminal') { wirePointer = p; draw(); return; }
      if (drag.type === 'rail') {
        const point = unproject(p, 10);
        moveRail(drag.box.x + point.x - drag.start.x, drag.box.y + point.y - drag.start.y);
        draw();
        return;
      }
      if (drag.type === 'view' && isFlat) {
        panX = cap(drag.panX + p.x - drag.p.x, -canvas.width / 2, canvas.width / 2);
        panY = cap(drag.panY + p.y - drag.p.y, -canvas.height / 2, canvas.height / 2);
      } else if (drag.type === 'view') {
        yaw = cap(drag.yaw + (p.x - drag.p.x) / 260, -.95, .95);
        pitch = cap(drag.pitch + (p.y - drag.p.y) / 280, -.58, .58);
      } else {
        const point = unproject(p, drag.z);
        if (drag.type === 'wire') moveWire(point);
        else {
          const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
          if (Math.hypot(dx, dy) >= 2 || drag.moved) {
            drag.moved = true;
            moveTo(drag.box.x + dx, drag.box.y + dy);
          }
        }
      }
      draw();
    };
    const finishDrag = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const completed = drag;
      const changed = drag.type === 'device' || drag.type === 'wire' || drag.type === 'rail';
      drag = undefined;
      wirePointer = null;
      if (completed.type === 'manual') {
        manual.release(completed.action, pointer(event), event.type !== 'pointerup');
        return;
      }
      if (completed.type === 'terminal' && event.type === 'pointerup') {
        const end = terminalAt(pointer(event));
        if (end >= 0 && end !== completed.terminal) changeConnection(true);
      }
      canvas.classList.remove('dragging');
      if (changed) commit();
      else if (completed.type === 'terminal') draw();
    };
    canvas.onpointerleave = () => { if (mode === 'free' && !drag) manual.hover(null); };
    canvas.onpointerup = finishDrag;
    canvas.onpointercancel = finishDrag;
    canvas.onlostpointercapture = finishDrag;

    function selectPart(id, activate) {
      selectedDevice = model.devices.find(part => part.id === id);
      if (!selectedDevice) return;
      armed = activate ? id : null;
      fillSpec();
      status.textContent = activate ? 'Chọn vị trí để đặt ' + partName(selectedDevice) + '.' : partName(selectedDevice);
      library();
      draw();
    }

    const items = byId('cabinetLibraryItems');
    items.onclick = event => {
      const item = event.target.closest('[data-part]');
      if (item) selectPart(item.dataset.part, true);
    };
    items.ondragstart = event => {
      const item = event.target.closest('[data-part]');
      if (!item) return;
      event.dataTransfer.setData('text/plain', item.dataset.part);
      event.dataTransfer.effectAllowed = 'move';
    };
    canvas.ondragover = event => { if (mode === 'devices') event.preventDefault(); };
    canvas.ondrop = event => {
      if (mode !== 'devices') return;
      event.preventDefault();
      const id = event.dataTransfer.getData('text/plain');
      if (!model.devices.some(part => part.id === id)) return;
      selectPart(id, true);
      place(pointer(event));
    };
    byId('cabinetLibrarySearch').oninput = library;
    simHour.onchange = simulate;
    byId('cabinetPartSave').onclick = () => {
      if (!selectedDevice) return;
      const specs = {};
      for (const [key, id] of Object.entries(partFields)) {
        const input = byId(id);
        if (!input.reportValidity()) return;
        const value = input.value.trim();
        if (value) specs[key] = key === 'model' ? value : input.valueAsNumber;
      }
      (plan.deviceSpecs ||= {})[selectedDevice.id] = specs;
      status.textContent = 'Đã cập nhật thông số ' + partCode(selectedDevice) + '.';
      commit();
    };
    byId('cabinetLibraryScope').onchange = library;
    byId('cabinetRail').onchange = event => { selectedRail = Number(event.target.value); syncRail(); draw(); };
    byId('cabinetApplyRail').onclick = () => {
      if (moveRail(byId('cabinetRailX').valueAsNumber, byId('cabinetRailY').valueAsNumber)) commit();
    };
    byId('cabinetParkDevice').onclick = () => {
      if (!selectedDevice) return;
      if (!selectedDevice.optional) (plan.parked ||= []).push(selectedDevice.id);
      delete plan.devices[selectedDevice.id];
      delete plan.autoRoutes;
      armed = null;
      status.textContent = 'Đã đưa ' + partCode(selectedDevice) + ' khỏi mặt tủ.';
      commit();
    };
    byId('cabinetPlaceDevice').onclick = () => {
      if (!selectedDevice || CabinetPlan.mounted(selectedDevice, plan)) return;
      const ordered = model.layout.rails.map((row, rail) => ({ row, rail })).sort((a, b) =>
        Number(b.row.group === selectedDevice.group) - Number(a.row.group === selectedDevice.group));
      for (const { rail } of ordered) {
        for (let start = 0; start + selectedDevice.modules <= model.layout.capacity; start++) {
          if (movePart({ rail, start }, true)) { armed = null; commit(); return; }
        }
      }
      status.textContent = 'Không còn đoạn ray trống đủ rộng.';
    };
    byId('cabinetUndo').onclick = () => historyStep(-1);
    byId('cabinetRedo').onclick = () => historyStep(1);
    deviceSelect.onchange = () => {
      const part = model.devices.find(part => part.id === deviceSelect.value);
      selectPart(part.id, !CabinetPlan.mounted(part, plan));
    };
    wireSelect.onchange = () => {
      selectedWire = model.links.find(link => link.id === wireSelect.value);
      syncWire();
      draw();
    };
    byId('cabinetAllLinks').onclick = () => { wireDevice = null; wireChoices(); draw(); };
    byId('cabinetConnectWire').onclick = () => changeConnection(true);
    byId('cabinetDisconnectWire').onclick = () => changeConnection(false);
    byId('cabinetUnwire').onclick = () => {
      plan.open = Object.fromEntries(model.links.map(link => [link.id, [...link.cores]]));
      status.textContent = 'Đã tháo dây. Dùng Hoàn tác để khôi phục.';
      commit();
    };
    for (const id of Object.values(simulationInputs)) byId(id).onchange = simulate;
    byId('cabinetSimAuto').onchange = simulate;
    function setMode(next) {
      mode = next;
      byId('cabinetSelection').hidden = next !== 'devices';
      wireFocus = '';
      armed = null;
      wireStart = null;
      wirePointer = null;
      byId('cabinetOverviewMode').setAttribute('aria-pressed', String(next === 'overview'));
      byId('cabinetFreeMode').setAttribute('aria-pressed', String(next === 'free'));
      if (next !== 'free') manual.resetDraft();
      else manual.refresh();
      byId('cabinetRailMode').setAttribute('aria-pressed', String(next === 'rails'));
      byId('cabinetSimMode').setAttribute('aria-pressed', String(next === 'sim'));
      byId('cabinetDeviceMode').setAttribute('aria-pressed', String(next === 'devices'));
      byId('cabinetWireMode').setAttribute('aria-pressed', String(next === 'wires'));
      status.textContent = {
        wires: 'Chạm ảnh thiết bị để tìm tuyến; kéo giữa hai cổng để nối hoặc kéo điểm vàng để đổi hướng dây.',
        overview: 'Chọn một dòng bên cạnh tủ để xem dây đi từ đâu đến đâu.',
        free: 'Kéo giữa hai chấm cổng, hoặc chạm cổng đầu, đặt các điểm uốn rồi chạm cổng cuối.',
        devices: 'Kéo linh kiện từ thư viện hoặc chọn linh kiện rồi chạm vào vị trí trống.',
        rails: 'Kéo nút tròn ở đầu ray hoặc nhập X/Y. Thiết bị bám ray sẽ đi theo.',
        sim: 'Bật tắt nguồn, CB hoặc đổi vị trí ATS để quan sát tải và vùng có điện.'
      }[next];
      renderWireList();
      simulate();
    }
    byId('cabinetDeviceMode').onclick = () => setMode('devices');
    byId('cabinetRailMode').onclick = () => { syncRail(); setMode('rails'); };
    byId('cabinetWireMode').onclick = () => setMode('wires');
    byId('cabinetFreeMode').onclick = () => setMode('free');
    byId('cabinetOverviewMode').onclick = () => setMode('overview');
    byId('cabinetWireSearch').oninput = renderWireList;
    byId('cabinetWireList').onclick = event => {
      const item = event.target.closest('[data-route]');
      if (!item) return;
      wireFocus = wireFocus === item.dataset.route ? '' : item.dataset.route;
      if (mode === 'free' && wireFocus.startsWith('plan:')) manualTemplate.checked = true;
      for (const button of byId('cabinetWireList').querySelectorAll('[data-route]')) {
        button.setAttribute('aria-pressed', String(button.dataset.route === wireFocus));
      }
      draw();
    };
    byId('cabinetAutoRoute').onclick = () => {
      const result = CabinetRouting.arrange(model, plan);
      setMode('overview');
      if (!result.count) {
        status.textContent = result.failed.length ? 'Chưa tìm được lối đi quanh thiết bị. Hãy nới khoảng trống hoặc chỉnh dây tay.'
          : 'Hãy đặt thiết bị hoặc nối hai đầu dây trước khi xếp tuyến.';
        return;
      }
      plan.autoRoutes = { ...plan.autoRoutes, ...result.routes };
      for (const wire of plan.manualWires || []) {
        if (result.manualRoutes[wire.id]) wire.points = result.manualRoutes[wire.id];
      }
      commit();
      const ports = new Map(CabinetPlan.ports(model, plan).map(port => [port.key, port.device]));
      const wired = new Set((plan.manualWires || []).filter(wire => ports.has(wire.from) && ports.has(wire.to))
        .flatMap(wire => [ports.get(wire.from), ports.get(wire.to)]));
      const loose = model.devices.filter(part => part.optional && CabinetPlan.mounted(part, plan) && !wired.has(part.id)).length;
      status.textContent = 'Đã xếp ' + result.count + ' tuyến.' +
        (result.failed.length ? ' ' + result.failed.length + ' tuyến giữ nguyên vì chưa tìm được lối trống.' : '') +
        (loose ? ' ' + loose + ' linh kiện bổ sung chưa có đầu nối.' : '');
    };
    manualTemplate.onchange = draw;
    byId('cabinetEditor').onkeydown = event => {
      if (mode === 'free' && event.key === 'Escape') byId('cabinetManualCancel').click();
    };
    byId('cabinetSimMode').onclick = () => setMode('sim');
    byId('cabinetShowAll').onchange = event => { highlight = !event.target.checked; draw(); };
    byId('cabinetMoveControls').onclick = event => {
      const el = event.target.closest('[data-move]');
      if (!el) return;
      const [dx, dy] = el.dataset.move.split(',').map(Number);
      if (mode === 'sim' || mode === 'overview' || mode === 'free') return;
      if (mode === 'devices') {
        if (!selectedDevice || !CabinetPlan.mounted(selectedDevice, plan)) return;
        const pos = CabinetPlan.bounds(model, selectedDevice, plan);
        if (!moveTo(pos.x + dx * (byId('cabinetSnap').checked ? CabinetPlan.pitch : 5),
            pos.y + dy * (byId('cabinetSnap').checked ? 115 : 5))) return;
      } else if (mode === 'rails') {
        const pos = CabinetPlan.railBounds(model, selectedRail, plan);
        if (!moveRail(pos.x + dx * 5, pos.y + dy * 5)) return;
      } else {
        if (!selectedWire) return;
        const { bend } = CabinetPlan.wire(model, plan, selectedWire);
        moveWire({ x: bend.x + dx * 12, y: bend.y + dy * 12 });
      }
      commit();
    };
    byId('cabinetViewControls').onclick = event => {
      const el = event.target.closest('[data-view]');
      if (!el) return;
      switch (el.dataset.view) {
        case 'flat': isFlat = true; yaw = pitch = panX = panY = 0; zoom = 1; break;
        case 'home': isFlat = false; yaw = -.25; pitch = -.13; panX = panY = 0; zoom = 1; break;
        case 'left': yaw = cap(yaw - .19, -.95, .95); break;
        case 'right': yaw = cap(yaw + .19, -.95, .95); break;
        case 'zoomIn': zoom = cap(zoom * 1.16, .65, 2.25); break;
        case 'zoomOut': zoom = cap(zoom / 1.16, .65, 2.25); break;
        default: return;
      }
      draw();
    };
    byId('cabinetResetLayout').onclick = () => {
      plan = CabinetPlan.sanitize(model);
      armed = null;
      manual.resetDraft();
      status.textContent = 'Đã đặt lại thiết bị và tuyến dây.';
      commit();
    };
    byId('cabinetAtsPositions').onclick = event => {
      const button = event.target.closest('[data-position]');
      if (!button) return;
      if (mode === 'sim' && byId('cabinetSimAuto').checked) {
        status.textContent = 'Tắt ATS tự chuyển để chọn vị trí bằng tay.';
        return;
      }
      const target = button.dataset.position;
      if (position !== '0' && target !== '0' && target !== position) {
        status.textContent = 'Chuyển qua vị trí 0 trước khi chọn nguồn còn lại.';
        return;
      }
      position = target;
      status.textContent = { I: 'Tải ưu tiên đang lấy nguồn EVN.', '0': 'Tải ưu tiên đang tách khỏi cả hai nguồn.',
        II: 'Tải ưu tiên đang lấy nguồn BACKUP/EPS.' }[position];
      simulate();
    };

    const manual = CabinetFreeWiring.mount({ model, getPlan: () => plan, commit, draw, project, unproject, path, ctx, status });
    manual.refresh();
    wireChoices();
    syncWire();
    fillSpec();
    library();
    refreshSimulation();
    setMode('devices');
  }

  window.Cabinet3D = { mount };
})();
