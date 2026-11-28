(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CabinetPlan = api;
})(globalThis, function () {
  'use strict';

  const pitch = 17.5;
  const railY = index => 93 + index * 115;
  const railX = 33;
  const labels = {
    'PV DC': 'PV DC', 'GRID AC': 'AC hòa lưới', 'ATS AC': 'ATS và tải', 'BAT DC': 'Pin DC', PE: 'Tiếp địa', 'DU PHONG': 'Dự phòng'
  };
  const colors = {
    L: '#ab332e', A: '#ab332e', B: '#c58d13', C: '#663aa2', N: '#3272b4',
    '+': '#dc4d2c', '-': '#514557', PE: '#338549', SIG: '#267a77'
  };

  function create(result) {
    const { layout, input } = result;
    const devices = [];
    layout.rails.forEach((rail, at) => rail.devices.forEach(device => {
      devices.push({ ...device, id: device.id || 'legacy-' + at + '-' + device.start, group: rail.group, rail: at });
    }));
    const accessories = [
      { id: 'spare-pv-terminal', label: 'XT-DC', name: 'Cầu đấu DC dự phòng', group: 'PV DC', modules: 2 },
      { id: 'spare-ac-terminal', label: 'XT-AC', name: 'Cầu đấu AC dự phòng', group: 'GRID AC', modules: 3 },
      { id: 'spare-pe-terminal', label: 'XT-PE', name: 'Cầu đấu PE bổ sung', group: 'PE', modules: 2 }
    ];
    devices.push(...accessories.map(part => ({ ...part, optional: true })));
    const virtual = {
      evn: { x: 70, y: 19, label: 'EVN' },
      grid: { x: 200, y: 19, label: 'GRID INV' },
      eps: { x: 350, y: 19, label: 'BACKUP / EPS' },
      load: { x: 480, y: 19, label: 'TẢI ƯU TIÊN' },
      inverter: { x: 105, y: layout.height - 18, label: 'PV INVERTER' },
      array: { x: 254, y: layout.height - 18, label: 'DÀN PV' },
      battery: { x: 402, y: layout.height - 18, label: 'PIN DC' },
      earth: { x: 492, y: layout.height - 18, label: 'PE' }
    };
    const ac = input.phase === 3 ? ['A', 'B', 'C', 'N'] : ['L', 'N'];
    const links = [];
    const connect = (id, title, from, to, cores, route = 'always') => {
      if (![from, to].every(endpoint => virtual[endpoint] || devices.some(part => part.id === endpoint))) return;
      links.push({ id, title, from, to, cores, route });
    };
    connect('grid-feed', 'EVN → CB hòa lưới', 'evn', 'acBreaker-0', ac, 'grid');
    connect('grid-port', 'CB hòa lưới → GRID inverter', 'acBreaker-0', 'grid', ac, 'grid');
    connect('grid-spd', 'EVN → SPD AC (song song)', 'evn', 'acSpd-0', ac, 'grid');
    connect('grid-spd-pe', 'SPD AC → thanh PE', 'acSpd-0', 'terminals-0', ['PE']);
    connect('earth', 'Thanh PE → tiếp địa', 'terminals-0', 'earth', ['PE']);
    connect('ats-grid-feed', 'EVN → CB nguồn I', 'evn', 'atsGrid-0', ac, 'grid');
    connect('ats-grid', 'CB EVN → ATS nguồn I', 'atsGrid-0', 'atsSwitch-0', ac, 'grid');
    connect('ats-eps-feed', 'BACKUP/EPS → CB nguồn II', 'eps', 'atsEps-0', ac, 'eps');
    connect('ats-eps', 'CB EPS → ATS nguồn II', 'atsEps-0', 'atsSwitch-0', ac, 'eps');
    connect('ats-out', 'ATS → CB tải ưu tiên', 'atsSwitch-0', 'atsLoad-0', ac, 'out');
    connect('ats-load', 'CB tải → tải ưu tiên', 'atsLoad-0', 'load', ac, 'out');
    connect('ats-indicator', 'Vị trí ATS → cụm đèn I / 0 / II', 'atsSwitch-0', 'atsSignal-0', ['SIG']);
    connect('ats-pe', 'Vỏ ATS → thanh PE', 'atsSwitch-0', 'terminals-0', ['PE']);
    for (let i = 0; i < input.usedMppts; i++) {
      for (let string = 0; string < input.parallel; string++) {
        const fuse = 'pvFuse-' + (i * input.parallel + string);
        const line = 'pv-' + i + '-' + string;
        const name = 'MPPT ' + (i + 1) + ' / string ' + (string + 1);
        if (input.parallel > 1) {
          connect(line + '-fu', name + ' → gPV', 'array', fuse, ['+', '-']);
          connect(line + '-qs', name + ' → dao PV', fuse, 'isolator-' + i, ['+', '-']);
        } else connect(line + '-qs', name + ' → dao PV', 'array', 'isolator-' + i, ['+', '-']);
      }
      connect('pv-out-' + i, 'Dao PV → inverter / MPPT ' + (i + 1), 'isolator-' + i, 'inverter', ['+', '-']);
      connect('pv-spd-' + i, 'Nhánh SPD PV / MPPT ' + (i + 1), 'isolator-' + i, 'pvSpd-' + i, ['+', '-']);
      connect('pv-pe-' + i, 'SPD PV ' + (i + 1) + ' → thanh PE', 'pvSpd-' + i, 'terminals-0', ['PE']);
    }
    connect('bat-source', 'Pin → bảo vệ DC', 'battery', 'batteryFuse-0', ['+', '-']);
    connect('bat-inverter', 'Bảo vệ pin → inverter', 'batteryFuse-0', 'inverter', ['+', '-']);
    return { layout, devices, links, virtual };
  }

  function bounds(model, part, plan = {}) {
    const { rail, start } = plan.devices?.[part.id] || part;
    return { x: railX + pitch * start, y: railY(rail), w: pitch * part.modules - 2, h: 46, rail, start };
  }

  function mounted(part, plan) {
    return part.optional ? Boolean(plan.devices?.[part.id]) : !plan.parked?.includes(part.id);
  }

  function connected(model, plan, link, core) {
    const present = [link.from, link.to].every(id => model.virtual[id] || mounted(model.devices.find(part => part.id === id), plan));
    const open = plan.open?.[link.id] || [];
    return present && (core ? !open.includes(core) : open.length === 0);
  }

  function occupied(model, plan, target) {
    const ranges = model.devices.filter(part => mounted(part, plan)).map(part => ({ part, ...bounds(model, part, plan) }));
    return ranges.some((a, index) => {
      const group = model.layout.rails[a.rail]?.group;
      if (!group || (group !== 'DU PHONG' && group !== a.part.group) || a.start < 0 ||
          a.start + a.part.modules > model.layout.capacity) return true;
      if (target && target !== a.part.id) return false;
      return ranges.some((b, otherIndex) => otherIndex !== index && b.rail === a.rail &&
        (b.part.group !== a.part.group || (a.start < b.start + b.part.modules && b.start < a.start + a.part.modules)));
    });
  }

  function sanitize(model, value) {
    const result = { devices: {}, wires: {} };
    if (value === undefined || value === null) return result;
    const object = item => item && typeof item === 'object' && !Array.isArray(item);
    if (!object(value) || !object(value.devices) || !object(value.wires)) throw new TypeError('Bố trí tủ không hợp lệ.');
    for (const [id, position] of Object.entries(value.devices)) {
      const part = model.devices.find(part => part.id === id);
      if (!part || !object(position) || !Number.isInteger(position.rail) || !model.layout.rails[position.rail] ||
          !Number.isInteger(position.start) || position.start < 0 || position.start + part.modules > model.layout.capacity) {
        throw new TypeError('Vị trí thiết bị không hợp lệ.');
      }
      result.devices[id] = { rail: position.rail, start: position.start };
    }
    if (value.parked !== undefined) {
      if (!Array.isArray(value.parked) || value.parked.some(id => !model.devices.some(part => part.id === id && !part.optional))) {
        throw new TypeError('Linh kiện để ngoài ray không hợp lệ.');
      }
      const parked = model.devices.filter(part => value.parked.includes(part.id)).map(part => part.id);
      if (parked.length) result.parked = parked;
    }
    if (value.open !== undefined) {
      if (!object(value.open)) throw new TypeError('Trạng thái dây không hợp lệ.');
      const open = {};
      for (const [id, cores] of Object.entries(value.open)) {
        const link = model.links.find(link => link.id === id);
        if (!link || !Array.isArray(cores) || cores.some(core => !link.cores.includes(core))) {
          throw new TypeError('Lõi dây không thuộc tuyến đã chọn.');
        }
        if (cores.length) open[id] = link.cores.filter(core => cores.includes(core));
      }
      if (Object.keys(open).length) result.open = open;
    }
    if (occupied(model, result)) throw new TypeError('Thiết bị chồng nhau hoặc nằm ngoài vùng ray DIN phù hợp.');
    for (const [id, point] of Object.entries(value.wires)) {
      if (!model.links.some(link => link.id === id) || !object(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          point.x < 10 || point.x > model.layout.width - 10 || point.y < 29 || point.y > model.layout.height - 29) {
        throw new TypeError('Điểm dẫn dây phải nằm bên trong tủ.');
      }
      result.wires[id] = { x: point.x, y: point.y };
    }
    return result;
  }

  function endpoints(model, plan, link) {
    const end = (id, other, index) => {
      if (model.virtual[id]) return model.virtual[id];
      const part = model.devices.find(part => part.id === id);
      const box = bounds(model, part, plan);
      const otherPart = model.devices.find(part => part.id === other);
      const otherY = otherPart ? bounds(model, otherPart, plan).y : model.virtual[other].y;
      const offset = link.id.startsWith('ats-') && id === 'atsSwitch-0'
        ? ({ 'ats-grid': 0.22, 'ats-eps': 0.75, 'ats-out': 0.52, 'ats-indicator': 0.9, 'ats-pe': 0.08 }[link.id] || 0.5)
        : (index ? 0.65 : 0.35);
      return { x: box.x + box.w * offset, y: otherY < box.y ? box.y : box.y + box.h };
    };
    return [end(link.from, link.to, 0), end(link.to, link.from, 1)];
  }

  function wire(model, plan, link) {
    const [from, to] = endpoints(model, plan, link);
    const at = model.links.indexOf(link);
    const left = at % 2 === 0;
    const x = left ? 18 + at % 4 * 4 : model.layout.width - 19 - at % 4 * 4;
    const y = Math.min(model.layout.height - 29, Math.max(29, (from.y + to.y) / 2 + at % 5 * 6));
    const bend = plan.wires[link.id] || { x, y };
    const exit = (point, id) => ({
      x: point.x, y: point.y + (model.virtual[id] ? (point.y < 30 ? 12 : -12) : (point.y < bend.y ? 7 : -7))
    });
    const a = exit(from, link.from), b = exit(to, link.to);
    return { bend, points: [from, a, { x: bend.x, y: a.y }, bend, { x: b.x, y: bend.y }, b, to] };
  }

  return { create, sanitize, occupied, mounted, connected, bounds, wire, endpoints, labels, colors, pitch, railX, railY };
});
