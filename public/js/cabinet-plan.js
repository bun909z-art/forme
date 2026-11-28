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
  const manualColors = {
    L: ['Pha / đỏ', '#b02d3c'], B: ['Pha / vàng', '#c38a10'], C: ['Pha / tím', '#7043a4'],
    N: ['Trung tính / xanh dương', '#286cae'], PE: ['Tiếp địa / xanh lục', '#287543'],
    POS: ['DC+ / cam', '#d56928'], NEG: ['DC− / đen', '#343441'], SIG: ['Tín hiệu / xanh ngọc', '#157c83']
  };
  const maxManualWires = 80;
  const maxBends = 12;
  const maxRoutePoints = 24;

  const colors = {
    L: '#ab332e', L1: '#ab332e', L2: '#c58d13', L3: '#663aa2', N: '#3272b4',
    '+': '#dc4d2c', '-': '#514557', PE: '#338549', SIG: '#267a77'
  };

  // Generic components for mechanical layout. The calculated circuit supplies its own ports and ratings.
  const catalog = [
    ['mcb1', 'MCB 1P', 'MCB 1 cực', 'GRID AC', 1, 'mcb'],
    ['mcb2', 'MCB 2P', 'MCB 2 cực', 'GRID AC', 2, 'mcb'],
    ['mcb3', 'MCB 3P', 'MCB 3 cực', 'GRID AC', 3, 'mcb'],
    ['mcb4', 'MCB 4P', 'MCB 4 cực', 'GRID AC', 4, 'mcb'],
    ['mccb2', 'MCCB 2P', 'CB khối 2 cực', 'GRID AC', 5, 'mccb', 90],
    ['mccb3', 'MCCB 3P', 'CB khối 3 cực', 'GRID AC', 6, 'mccb', 90],
    ['mccb4', 'MCCB 4P', 'CB khối 4 cực', 'GRID AC', 8, 'mccb', 90],
    ['rcbo', 'RCBO', 'CB bảo vệ quá dòng và dòng rò', 'GRID AC', 2, 'rcbo'],
    ['rccb', 'RCCB', 'CB chống dòng rò', 'GRID AC', 4, 'rcbo'],
    ['dcb', 'CB DC', 'CB cho nhánh DC', 'PV DC', 4, 'battery'],
    ['km', 'KM', 'Contactor', 'GRID AC', 4, 'contactor'],
    ['ol', 'OL', 'Rơ-le nhiệt', 'GRID AC', 3, 'overload'],
    ['kt', 'KT', 'Rơ-le thời gian', 'ATS AC', 2, 'timer'],
    ['em', 'EM', 'Đồng hồ điện đa năng', 'GRID AC', 4, 'meter'],
    ['db', 'DB', 'Khối phân phối điện', 'GRID AC', 4, 'distribution'],
    ['psu', 'PSU', 'Nguồn điều khiển 24 V DC', 'ATS AC', 5, 'supply']
  ].flatMap(([key, label, name, group, modules, art, height]) =>
    Array.from({ length: /^mcb|^rcbo/.test(key) ? 3 : 2 }, (_, i) => ({
      id: 'catalog-' + key + '-' + (i + 1), label, name, group, modules, art, height, optional: true, library: key
    })));

  function create(result) {
    const { layout, input } = result;
    const devices = [];
    const names = new Map((result.bom || []).map(item => [item.label, item.name]));
    layout.rails.forEach((rail, at) => rail.devices.forEach(device => {
      devices.push({ ...device, name: names.get(device.label), id: device.id || 'legacy-' + at + '-' + device.start, group: rail.group, rail: at });
    }));
    const accessories = [
      { id: 'spare-pv-terminal', label: 'XT-DC', name: 'Cầu đấu DC dự phòng', group: 'PV DC', modules: 2 },
      { id: 'spare-ac-terminal', label: 'XT-AC', name: 'Cầu đấu AC dự phòng', group: 'GRID AC', modules: 3 },
      { id: 'spare-pe-terminal', label: 'XT-PE', name: 'Cầu đấu PE bổ sung', group: 'PE', modules: 2 }
    ];
    devices.push(...accessories.map(part => ({ ...part, optional: true })), ...catalog);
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
    const ac = input.phase === 3 ? ['L1', 'L2', 'L3', 'N'] : ['L', 'N'];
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
    return { layout, devices, links, virtual, phase: input.phase };
  }

  function railBounds(model, index, plan = {}) {
    const { x = railX, y = railY(index) } = plan.rails?.[index] || {};
    return { x, y, w: model.layout.capacity * pitch, h: 19 };
  }

  function bounds(model, part, plan = {}) {
    const position = plan.devices?.[part.id] || part;
    const w = pitch * part.modules - 2, h = part.height || 70;
    if (Object.hasOwn(position, 'x')) return { x: position.x, y: position.y, w, h };
    const { rail, start } = position;
    const reference = railBounds(model, rail, plan);
    return { x: reference.x + pitch * start, y: reference.y, w, h, rail, start };
  }

  function intersects(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  function railCollision(model, plan) {
    const rails = model.layout.rails.map((_, index) => railBounds(model, index, plan));
    return rails.some((rail, index) =>
      rail.x < 10 || rail.x + rail.w > model.layout.width - 10 || rail.y < 34 ||
      rail.y + rail.h + 13 > model.layout.height - 28 ||
      rails.slice(index + 1).some(other => intersects(rail, other)));
  }

  function mounted(part, plan) {
    return part.optional ? Boolean(plan.devices?.[part.id]) : !plan.parked?.includes(part.id);
  }

  function accessories(model, plan = {}) {
    const items = new Map();
    for (const part of model.devices) {
      if (!part.optional || !mounted(part, plan)) continue;
      const key = part.library || part.id;
      const item = items.get(key);
      if (item) item.quantity++;
      else items.set(key, { name: part.name, group: part.group, modules: part.modules, quantity: 1 });
    }
    return [...items.values()];
  }

  function deviceSpecRows(model, plan = {}) {
    return model.devices.flatMap(part => {
      const spec = plan.deviceSpecs?.[part.id];
      if (!spec || !mounted(part, plan)) return [];
      const text = [spec.model, spec.amps && spec.amps + ' A', spec.volts && spec.volts + ' V',
        spec.interruptKa && spec.interruptKa + ' kA'].filter(Boolean).join(' · ');
      return [{ id: part.id, label: part.label, group: part.group, name: part.name || part.label, text }];
    });
  }

  function connected(model, plan, link, core) {
    const present = [link.from, link.to].every(id => model.virtual[id] || mounted(model.devices.find(part => part.id === id), plan));
    const open = plan.open?.[link.id] || [];
    return present && (core ? !open.includes(core) : open.length === 0);
  }

  function occupied(model, plan, target) {
    const ranges = model.devices.filter(part => mounted(part, plan)).map(part => ({ part, ...bounds(model, part, plan) }));
    return ranges.some((a, index) => {
      if (target && target !== a.part.id) return false;
      if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || a.x < 10 || a.y < 29 ||
          a.x + a.w > model.layout.width - 10 || a.y + a.h > model.layout.height - 29) return true;
      if (a.rail !== undefined && (!model.layout.rails[a.rail] || a.start < 0 ||
          a.start + a.part.modules > model.layout.capacity)) return true;
      return ranges.some((b, otherIndex) => otherIndex !== index && intersects(a, b));
    });
  }

  function sanitize(model, value) {
    const result = { devices: {}, wires: {} };
    if (value === undefined || value === null) return result;
    const object = item => item && typeof item === 'object' && !Array.isArray(item);
    const finitePoint = item => Number.isFinite(item.x) && Number.isFinite(item.y);
    if (!object(value) || !object(value.devices) || !object(value.wires)) throw new TypeError('Bố trí tủ không hợp lệ.');
    for (const [id, position] of Object.entries(value.devices)) {
      const part = model.devices.find(part => part.id === id);
      if (!part || !object(position)) throw new TypeError('Vị trí thiết bị không hợp lệ.');
      if (finitePoint(position)) {
        const { x, y } = position;
        if (x < 10 || y < 29 || x + part.modules * pitch - 2 > model.layout.width - 10 ||
            y + (part.height || 70) > model.layout.height - 29) throw new TypeError('Thiết bị nằm ngoài mặt tủ.');
        result.devices[id] = { x, y };
      } else if (Number.isInteger(position.rail) && model.layout.rails[position.rail] &&
          Number.isInteger(position.start) && position.start >= 0 && position.start + part.modules <= model.layout.capacity) {
        result.devices[id] = { rail: position.rail, start: position.start };
      } else throw new TypeError('Vị trí thiết bị không hợp lệ.');
    }
    if (value.rails !== undefined) {
      if (!object(value.rails)) throw new TypeError('Vị trí ray DIN không hợp lệ.');
      const rails = {};
      for (const [index, position] of Object.entries(value.rails)) {
        if (!/^\d+$/.test(index) || String(Number(index)) !== index || !model.layout.rails[index] || !object(position) || !finitePoint(position)) {
          throw new TypeError('Vị trí ray DIN không hợp lệ.');
        }
        rails[index] = { x: position.x, y: position.y };
      }
      if (Object.keys(rails).length) result.rails = rails;
      if (railCollision(model, result)) throw new TypeError('Ray chồng nhau hoặc vượt mép tủ.');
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
      for (const [id, saved] of Object.entries(value.open)) {
        const link = model.links.find(link => link.id === id);
        const cores = Array.isArray(saved) && saved.map(core => ({ A: 'L1', B: 'L2', C: 'L3' }[core] || core));
        if (!link || !cores || cores.some(core => !link.cores.includes(core))) {
          throw new TypeError('Lõi dây không thuộc tuyến đã chọn.');
        }
        if (cores.length) open[id] = link.cores.filter(core => cores.includes(core));
      }
      if (Object.keys(open).length) result.open = open;
    }
    if (occupied(model, result)) throw new TypeError('Thiết bị chồng nhau hoặc vượt mép tủ.');
    for (const [id, point] of Object.entries(value.wires)) {
      if (!model.links.some(link => link.id === id) || !object(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          point.x < 10 || point.x > model.layout.width - 10 || point.y < 29 || point.y > model.layout.height - 29) {
        throw new TypeError('Điểm dẫn dây phải nằm bên trong tủ.');
      }
      result.wires[id] = { x: point.x, y: point.y };
    }
    if (value.deviceSpecs !== undefined) {
      if (!object(value.deviceSpecs)) throw new TypeError('Thông số thiết bị không hợp lệ.');
      const specs = {};
      const limits = { amps: 2000, volts: 2000, interruptKa: 200 };
      for (const [id, spec] of Object.entries(value.deviceSpecs)) {
        if (!model.devices.some(part => part.id === id) || !object(spec) ||
            (spec.model !== undefined && (typeof spec.model !== 'string' || spec.model.length > 120))) {
          throw new TypeError('Thông số thiết bị không hợp lệ.');
        }
        const clean = {};
        if (spec.model?.trim()) clean.model = spec.model.trim();
        for (const [key, max] of Object.entries(limits)) {
          if (spec[key] === undefined) continue;
          if (!Number.isFinite(spec[key]) || spec[key] <= 0 || spec[key] > max) throw new TypeError('Thông số thiết bị vượt giới hạn.');
          clean[key] = spec[key];
        }
        if (Object.keys(clean).length) specs[id] = clean;
      }
      if (Object.keys(specs).length) result.deviceSpecs = specs;
    }
    if (value.autoRoutes !== undefined) {
      if (!object(value.autoRoutes)) throw new TypeError('Dữ liệu tuyến dây tự động không hợp lệ.');
      const routes = {};
      const ids = new Set(model.links.map(link => link.id));
      for (const [id, points] of Object.entries(value.autoRoutes)) {
        if (!ids.has(id) || !Array.isArray(points) || points.length > maxRoutePoints) {
          throw new TypeError('Dữ liệu tuyến dây tự động không hợp lệ.');
        }
        routes[id] = points.map(point => {
          if (!object(point) || !finitePoint(point) || point.x < 10 || point.y < 10 ||
              point.x > model.layout.width - 10 || point.y > model.layout.height - 10) {
            throw new TypeError('Tuyến dây tự động vượt mép tủ.');
          }
          return { x: point.x, y: point.y };
        });
      }
      if (Object.keys(routes).length) result.autoRoutes = routes;
    }
    if (value.manualWires !== undefined) {
      if (!Array.isArray(value.manualWires) || value.manualWires.length > maxManualWires) {
        throw new TypeError('Vượt số tuyến dây tự do cho phép.');
      }
      const keys = new Set(ports(model, result, true).map(port => port.key));
      const ids = new Set();
      const wires = value.manualWires.map(wire => {
        if (!object(wire) || typeof wire.id !== 'string' || !/^m[1-9][0-9]{0,2}$/.test(wire.id) || ids.has(wire.id) ||
            !keys.has(wire.from) || !keys.has(wire.to) || wire.from === wire.to ||
            typeof wire.color !== 'string' || !Object.hasOwn(manualColors, wire.color) ||
            !Array.isArray(wire.points) || wire.points.length > maxBends) {
          throw new TypeError('Tuyến dây tự do không hợp lệ.');
        }
        ids.add(wire.id);
        const points = wire.points.map(point => {
          if (!object(point) || !finitePoint(point) || point.x < 10 || point.x > model.layout.width - 10 ||
              point.y < 10 || point.y > model.layout.height - 10) throw new TypeError('Điểm uốn nằm ngoài mặt tủ.');
          return { x: point.x, y: point.y };
        });
        return { id: wire.id, from: wire.from, to: wire.to, color: wire.color, points };
      });
      if (wires.length) result.manualWires = wires;
    }
    return result;
  }

  function ports(model, plan, includeUnplaced = false) {
    const points = [];
    for (const [id, position] of Object.entries(model.virtual)) {
      const pv = id === 'array' || id === 'inverter' || id === 'battery';
      const names = id === 'earth' ? ['PE'] : pv ? ['+', '−'] : model.phase === 3 ? ['L1', 'L2', 'L3', 'N'] : ['L', 'N'];
      names.forEach((name, index) => {
        const x = position.x + (index - (names.length - 1) / 2) * 13;
        points.push({ key: id + ':' + index, label: position.label + ' · ' + name, device: id, x,
          y: position.y < 30 ? position.y + 14 : position.y - 14 });
      });
    }
    for (const part of model.devices) {
      const active = mounted(part, plan);
      if (!active && !includeUnplaced) continue;
      const box = active ? bounds(model, part, plan) : { x: 0, y: 0, w: 1, h: 1 };
      const poles = Number(part.label.match(/(\d)P$/)?.[1]) ||
        (part.group === 'PE' ? 3 : part.modules === 1 ? 1 : part.group === 'PV DC' || part.group === 'BAT DC' ? 2 :
          part.group === 'ATS AC' || part.group === 'GRID AC' ? model.phase + 1 : 2);
      const rows = part.label === 'ATS'
        ? [['I', 0, 0, .5], ['II', 0, .5, 1], ['OUT', 1, 0, 1]]
        : part.group === 'PE' ? [['PE', 1, 0, 1]] : [['IN', 0, 0, 1], ['OUT', 1, 0, 1]];
      for (const [side, edge, start, end] of rows) {
        for (let index = 0; index < poles; index++) {
          const n = index + 1;
          const phase = model.phase === 3 && poles === 4 && (part.group === 'GRID AC' || part.group === 'ATS AC')
            ? ' (' + ['L1', 'L2', 'L3', 'N'][index] + ')' : '';
          const label = part.label + ' · ' + (part.name || part.id) + ' · ' + side + n + phase;
          points.push({ key: part.id + ':' + side + n, label, short: side + n, device: part.id,
            x: box.x + box.w * (start + (end - start) * n / (poles + 1)), y: box.y + box.h * edge });
        }
      }
    }
    return points;
  }

  function manualPath(wire, points) {
    const from = points.get(wire.from), to = points.get(wire.to);
    return from && to ? [from, ...wire.points, to] : [];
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
    if (plan.autoRoutes?.[link.id]) {
      const points = [from, ...plan.autoRoutes[link.id], to];
      const bend = points[Math.floor(points.length / 2)];
      return { bend, points, auto: true };
    }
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

  return { create, sanitize, occupied, railCollision, railBounds, mounted, accessories, deviceSpecRows, connected, bounds, wire, endpoints, ports, manualPath, manualColors, maxBends, maxRoutePoints, maxManualWires, labels, colors, pitch, railX, railY };
});
