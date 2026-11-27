(function () {
  'use strict';

  const deviceColors = { 'PV DC': '#b47432', 'GRID AC': '#277d9d', 'ATS AC': '#526bb5', 'BAT DC': '#8161a4', PE: '#3b9166' };
  const levels = { I: 'grid', '0': '', II: 'eps' };
  const cap = (value, lo, hi) => Math.max(lo, Math.min(value, hi));
  const byId = id => document.getElementById(id);

  function mount(canvas, result, onChange) {
    const model = CabinetPlan.create(result);
    const ctx = canvas.getContext('2d');
    const { width, height, depth } = model.layout;
    const deviceSelect = byId('cabinetDevice');
    const wireSelect = byId('cabinetWire');
    const status = byId('cabinetEditorStatus');
    let plan = CabinetPlan.sanitize(model, result.plan);
    let yaw = -0.25, pitch = -0.13, zoom = 1;
    let mode = 'devices';
    let position = 'I';
    let highlight = true;
    let drag;
    let faces = [];
    let handle;
    let selectedDevice = model.devices.find(item => item.id === 'atsSwitch-0') || model.devices[0];
    let selectedWire = model.links.find(link => link.id === 'ats-grid') || model.links[0];

    deviceSelect.replaceChildren(...model.devices.map(part => new Option(part.label + ' · ' + CabinetPlan.labels[part.group] +
      ' [' + (model.devices.indexOf(part) + 1) + ']', part.id)));
    wireSelect.replaceChildren(...model.links.map(link => new Option(link.title + ' (' + link.cores.join(' · ') + ')', link.id)));
    deviceSelect.value = selectedDevice?.id ?? '';
    wireSelect.value = selectedWire?.id ?? '';
    byId('cabinetAtsPositions').hidden = !result.ats;
    byId('cabinetWireMode').setAttribute('aria-pressed', 'false');
    byId('cabinetDeviceMode').setAttribute('aria-pressed', 'true');

    function project(x, y, z = 0) {
      const cx = x - width / 2, cy = y - height / 2;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const cosp = Math.cos(pitch), sinp = Math.sin(pitch);
      const k = zoom * Math.min((canvas.width - 130) / (width + 250), (canvas.height - 48) / (height + 110));
      const w = -cx * sin + z * cos;
      return { x: canvas.width / 2 + (cx * cos + z * sin) * k,
        y: canvas.height / 2 + (cy * cosp - w * sinp) * k };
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

    function lit(link) {
      if (link.route === 'always') return true;
      if (!result.ats) return link.route === 'grid';
      return levels[position] === link.route || (link.route === 'out' && position !== '0');
    }

    function draw() {
      faces = [];
      handle = null;
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, '#142d39');
      gradient.addColorStop(1, '#102128');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      box(0, 0, width, height, -depth * 0.38, 0, '#dce6e2', '#93aaa7', '#789093', '#49616a');
      polygon(plane(10, 10, width - 20, height - 20, 1), '#b7cbc9', '#779496');
      for (const x of [11, width - 31]) polygon(plane(x, 34, 20, height - 69, 4), '#79989b', '#536f75');
      for (let index = 0; index < model.layout.rails.length; index++) {
        const rail = model.layout.rails[index];
        const y = CabinetPlan.railY(index);
        box(CabinetPlan.railX, y + 13, model.layout.capacity * CabinetPlan.pitch, 19, 2, 10, '#cbd4d7', '#eff5f2', '#85959e');
        label(CabinetPlan.labels[rail.group], CabinetPlan.railX, y - 10, 2, '#18353d', 10);
      }

      for (const link of model.links) {
        const selected = mode === 'wires' && link === selectedWire;
        if (mode === 'wires' && highlight && !selected && link.cores[0] !== 'PE') continue;
        const route = CabinetPlan.wire(model, plan, link);
        const active = lit(link);
        ctx.globalAlpha = selected || active ? (selected ? 1 : .61) : .18;
        link.cores.forEach((core, index) => {
          const shift = (index - (link.cores.length - 1) / 2) * 3;
          path(route.points.map(point => project(point.x + shift, point.y + shift, 18)), CabinetPlan.colors[core], selected ? 2.7 : 1.55);
        });
        ctx.globalAlpha = 1;
        if (selected) handle = project(route.bend.x, route.bend.y, 18);
      }

      for (const part of model.devices) {
        const { x, y, w, h } = CabinetPlan.bounds(model, part, plan);
        const isAts = part.id === 'atsSwitch-0';
        const z = isAts ? 67 : 42;
        const face = box(x, y, w, h, 10, z, isAts ? '#233951' : '#f0f5f4', '#d4e0e0', '#8c9faa',
          mode === 'devices' && part === selectedDevice ? '#ffad52' : '#243f4b');
        faces.push({ face, part, z });
        const color = deviceColors[part.group];
        if (part.id === 'atsSignal-0') {
          ['I', '0', 'II'].forEach((pole, i) => {
            const light = project(x + w * (0.18 + i * .3), y + 20, z + 1);
            ctx.beginPath();
            ctx.arc(light.x, light.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = position === pole ? ['#e64b44', '#ffd357', '#57d58a'][i] : '#a4b3b2';
            ctx.fill();
          });
        } else {
          polygon(plane(x + 3, y + 5, Math.max(3, w - 6), 9, z + 1), color);
          if (part.modules >= 2) label(isAts ? 'ATS · ' + position : part.label, x + 3, y + 26, z + 1,
            isAts ? '#ffffff' : '#17313e', part.modules >= 4 ? 11 : 8);
        }
        for (const shift of [.25, .75]) {
          const port = project(x + w * shift, y + h - 4, z + 1);
          ctx.beginPath();
          ctx.arc(port.x, port.y, 2, 0, Math.PI * 2);
          ctx.fillStyle = '#53666d';
          ctx.fill();
        }
      }

      for (const point of Object.values(model.virtual)) {
        if (!model.links.some(link => model.virtual[link.from] === point || model.virtual[link.to] === point)) continue;
        label(point.label, point.x - 24, point.y, 6, '#12363f', 10);
      }
      if (handle) {
        ctx.beginPath();
        ctx.arc(handle.x, handle.y, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#fabb64';
        ctx.fill();
        ctx.strokeStyle = '#243f4b';
        ctx.stroke();
      }
      canvas.classList.toggle('wiring', mode === 'wires');
      byId('cabinetDeviceControls').hidden = mode !== 'devices';
      byId('cabinetWireControls').hidden = mode !== 'wires';
      byId('cabinetShowAll').checked = !highlight;
      for (const el of byId('cabinetAtsPositions').querySelectorAll('button')) {
        el.setAttribute('aria-pressed', String(el.dataset.position === position));
      }
    }

    function commit() { onChange(CabinetPlan.sanitize(model, plan)); draw(); }

    function movePart(rail, start) {
      if (!selectedDevice) return false;
      const previous = plan.devices[selectedDevice.id];
      plan.devices[selectedDevice.id] = { rail, start };
      if (CabinetPlan.occupied(model, plan, selectedDevice.id)) {
        if (previous) plan.devices[selectedDevice.id] = previous;
        else delete plan.devices[selectedDevice.id];
        status.textContent = 'Ray này khác nhóm điện hoặc vị trí đã có thiết bị.';
        return false;
      }
      status.textContent = selectedDevice.label + ' · ray ' + (rail + 1) + ' · vị trí ' + (start + 1);
      return true;
    }

    function moveWire(point) {
      if (!selectedWire) return;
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
      const found = mode === 'devices' && faces.findLast(item => hit(item.face, p));
      if (found) {
        selectedDevice = found.part;
        deviceSelect.value = found.part.id;
        const box = CabinetPlan.bounds(model, found.part, plan);
        drag = { type: 'device', z: found.z, box, start: unproject(p, found.z) };
        draw();
      } else if (handle && Math.hypot(handle.x - p.x, handle.y - p.y) < 19) {
        drag = { type: 'wire', z: 18 };
      } else drag = { type: 'view', p, yaw, pitch };
      drag.id = event.pointerId;
      canvas.setPointerCapture(drag.id);
      canvas.classList.add('dragging');
    };
    canvas.onpointermove = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const p = pointer(event);
      if (drag.type === 'view') {
        yaw = cap(drag.yaw + (p.x - drag.p.x) / 260, -.95, .95);
        pitch = cap(drag.pitch + (p.y - drag.p.y) / 280, -.58, .58);
      } else {
        const point = unproject(p, drag.z);
        if (drag.type === 'wire') moveWire(point);
        else {
          const rail = Math.round((drag.box.y + point.y - drag.start.y - CabinetPlan.railY(0)) / 115);
          const start = Math.round((drag.box.x + point.x - drag.start.x - CabinetPlan.railX) / CabinetPlan.pitch);
          if (rail !== drag.box.rail || start !== drag.box.start || plan.devices[selectedDevice.id]) movePart(rail, start);
        }
      }
      draw();
    };
    const finishDrag = event => {
      if (!drag || event.pointerId !== drag.id) return;
      const changed = drag.type !== 'view';
      drag = undefined;
      canvas.classList.remove('dragging');
      if (changed) commit();
    };
    canvas.onpointerup = finishDrag;
    canvas.onpointercancel = finishDrag;
    canvas.onlostpointercapture = finishDrag;

    deviceSelect.onchange = () => { selectedDevice = model.devices.find(part => part.id === deviceSelect.value); draw(); };
    wireSelect.onchange = () => { selectedWire = model.links.find(link => link.id === wireSelect.value); draw(); };
    function setMode(next) {
      mode = next;
      byId('cabinetDeviceMode').setAttribute('aria-pressed', String(next === 'devices'));
      byId('cabinetWireMode').setAttribute('aria-pressed', String(next === 'wires'));
      status.textContent = next === 'wires' ? 'Chọn tuyến rồi kéo điểm vàng để đổi đường đi.' : 'Kéo thiết bị đến vị trí trống trên ray đúng nhóm điện.';
      draw();
    }
    byId('cabinetDeviceMode').onclick = () => setMode('devices');
    byId('cabinetWireMode').onclick = () => setMode('wires');
    byId('cabinetShowAll').onchange = event => { highlight = !event.target.checked; draw(); };
    byId('cabinetMoveControls').onclick = event => {
      const el = event.target.closest('[data-move]');
      if (!el) return;
      const [dx, dy] = el.dataset.move.split(',').map(Number);
      if (mode === 'devices') {
        if (!selectedDevice) return;
        const pos = CabinetPlan.bounds(model, selectedDevice, plan);
        if (!movePart(pos.rail + dy, pos.start + dx)) return;
      } else {
        const { bend } = CabinetPlan.wire(model, plan, selectedWire);
        moveWire({ x: bend.x + dx * 12, y: bend.y + dy * 12 });
      }
      commit();
    };
    byId('cabinetViewControls').onclick = event => {
      const el = event.target.closest('[data-view]');
      if (!el) return;
      switch (el.dataset.view) {
        case 'home': yaw = -.25; pitch = -.13; zoom = 1; break;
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
      status.textContent = 'Đã đặt lại thiết bị và tuyến dây.';
      commit();
    };
    byId('cabinetAtsPositions').onclick = event => {
      const button = event.target.closest('[data-position]');
      if (!button) return;
      const target = button.dataset.position;
      if (position !== '0' && target !== '0' && target !== position) {
        status.textContent = 'Chuyển qua vị trí 0 trước khi chọn nguồn còn lại.';
        return;
      }
      position = target;
      status.textContent = { I: 'Tải ưu tiên đang lấy nguồn EVN.', '0': 'Tải ưu tiên đang tách khỏi cả hai nguồn.',
        II: 'Tải ưu tiên đang lấy nguồn BACKUP/EPS.' }[position];
      draw();
    };

    setMode('devices');
  }

  window.Cabinet3D = { mount };
})();
