'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { sample, settings, parseInputs, calculate } = require('../lib/solar-cabinet');

function run(overrides = {}, cfg = settings) {
  return calculate(parseInputs({ ...sample, ...overrides }), cfg);
}

test('independent MPPTs keep per-channel current separate while summing array power', () => {
  const { metrics, checks, bom } = run();
  assert.equal(metrics.strings, 2);
  assert.equal(metrics.pvKw, 5.88);
  assert.equal(metrics.vocCold, 295.3);
  assert.equal(metrics.vmpHot, 192.34);
  assert.equal(metrics.mpptImp, 12.95);
  assert.equal(metrics.dcDesign, 18.02);
  assert.equal(metrics.acDesign, 25);
  assert.equal(metrics.acCable.size, 4);
  assert.equal(metrics.dcCable.size, 4);
  assert.equal(checks.some(check => check.level === 'error'), false);
  assert(bom.every(item => item.key !== 'pvFuse'));
});

test('out-of-range PV strings and AC cable ampacity produce findings', () => {
  const { checks, metrics } = run({ modules: 13, acIz: 20 });
  assert(metrics.vocCold > 500);
  assert(checks.some(check => check.level === 'error' && check.message.startsWith('Voc')));
  assert(checks.some(check => check.level === 'error' && check.message.startsWith('Iz cáp AC')));
});

test('parallel strings sum current per channel and report conditional string fuse sizing', () => {
  const { metrics, checks, bom } = run({ parallel: 2, parallelMax: 2, usedMppts: 1, mpptAmps: 30, mpptIsc: 35 });
  assert.equal(metrics.mpptImp, 25.9);
  assert.equal(metrics.mpptIsc, 28.84);
  assert.equal(bom.find(item => item.key === 'pvFuse').quantity, 2);
  assert.match(bom.find(item => item.key === 'pvFuse').spec, /gPV, In 25 A/);
  assert(checks.some(check => check.level === 'verify' && check.message.includes('dòng ngược')));
});

test('three-phase and optional battery branches use their own voltage and current', () => {
  const { metrics, battery, bom, layout } = run({
    phase: 3, voltage: 400, acKw: 12, acMax: 0, battery: true, batIz: 140, batProtectionMax: 125
  });
  assert.equal(metrics.acDesign, 17.32);
  assert.equal(metrics.acBreaker, 20);
  assert.equal(battery.protection, 125);
  assert.equal(battery.size, 25);
  assert.equal(bom.find(item => item.key === 'batteryCable').quantity, 4);
  assert(layout.rails.some(rail => rail.group === 'BAT DC'));
  assert(layout.rails.every(rail => rail.used <= layout.capacity));
});

test('invalid equipment, temperature and phase inputs cannot be calculated', () => {
  assert.throws(() => run({ phase: 2 }), TypeError);
  assert.throws(() => run({ modules: 3.5 }), TypeError);
  assert.throws(() => run({ voc: 20 }), TypeError);
  assert.throws(() => run({ battery: true, batMin: 65 }), TypeError);
  assert.throws(() => run({ acKw: Infinity }), TypeError);
});

test('estimates include only priced items and retain a configuration revision', () => {
  const cfg = structuredClone(settings);
  cfg.revision = 5;
  cfg.equipment.isolator.price = 250000;
  const result = run({}, cfg);
  assert.equal(result.revision, 5);
  assert.equal(result.priced, 1);
  assert.equal(result.total, 500000);
});

test('ATS follows 2P or 4P and compares backup load against the EPS and breaker ratings', () => {
  const one = run({ ats: true, atsKw: 3, atsEpsKw: 5, atsEpsAmps: 20, atsEpsBreaker: 20 });
  assert.deepEqual(one.ats, { poles: 2, loadAmps: 14.49, rating: 16, epsBreaker: 16 });
  assert(one.bom.some(item => item.key === 'atsGrid'));
  assert(one.bom.some(item => item.key === 'atsSignal'));
  const three = run({ phase: 3, voltage: 400, atsKw: 8, atsPeakAmps: 24, atsEpsKw: 7, atsEpsAmps: 20, atsEpsBreaker: 20 });
  assert.deepEqual(three.ats, { poles: 4, loadAmps: 24, rating: 25, epsBreaker: null });
  assert.equal(three.checks.filter(item => item.level === 'error' && item.message.includes('EPS')).length, 3);
});

test('older requests and designs without ATS keep the grid-and-PV layout', () => {
  const input = { ...sample };
  delete input.ats;
  const result = calculate(parseInputs(input), settings);
  assert.equal(result.ats, null);
  assert(!result.layout.rails.some(rail => rail.group === 'ATS AC'));
});

test('3D plans enforce DIN occupancy and wire bounds', () => {
  const CabinetPlan = require('../public/js/cabinet-plan');
  const result = run({ phase: 3, voltage: 400 });
  const model = CabinetPlan.create(result);
  const link = model.links.find(link => link.id === 'ats-eps');
  assert.deepEqual(link.cores, ['L1', 'L2', 'L3', 'N']);
  const reference = CabinetPlan.sanitize(model);
  const part = model.devices.find(device => device.id === 'atsSwitch-0');
  const pvRail = model.layout.rails.findIndex(rail => rail.group === 'PV DC');
  assert.throws(() => CabinetPlan.sanitize(model, { ...reference, devices: { [part.id]: { rail: pvRail, start: 0 } } }), TypeError);
  assert.throws(() => CabinetPlan.sanitize(model, { ...reference, devices: { [part.id]: { rail: part.rail, start: 23 } } }), TypeError);
  assert.throws(() => CabinetPlan.sanitize(model, { ...reference, wires: { [link.id]: { x: -5, y: 70 } } }), TypeError);
  const plan = CabinetPlan.sanitize(model, { ...reference, wires: { [link.id]: { x: 40, y: 72 } } });
  assert.deepEqual(CabinetPlan.wire(model, plan, link).bend, { x: 40, y: 72 });
  for (const link of model.links) {
    const { points } = CabinetPlan.wire(model, reference, link);
    assert(points.every((p, i) => !i || points[i - 1].x === p.x || points[i - 1].y === p.y));
  }
});

test('the editor packs accessories and preserves fractured conductor plans', () => {
  const planApi = require('../public/js/cabinet-plan');
  const result = run();
  const model = planApi.create(result);
  const rail = result.layout.rails.findIndex(row => row.group === 'GRID AC');
  const accessory = model.devices.find(part => part.id === 'spare-ac-terminal');
  const base = planApi.sanitize(model);
  assert.equal(planApi.mounted(accessory, base), false);
  const assembled = planApi.sanitize(model, { ...base, devices: { [accessory.id]: { rail, start: 10 } },
    open: { 'ats-load': ['N'] } });
  assert.equal(planApi.mounted(accessory, assembled), true);
  const link = model.links.find(link => link.id === 'ats-load');
  assert.equal(planApi.connected(model, assembled, link, 'L'), true);
  assert.equal(planApi.connected(model, assembled, link, 'N'), false);
  assert.throws(() => planApi.sanitize(model, { ...base, open: { 'ats-load': ['PE'] } }), TypeError);
});

test('simulated source transfers, open circuits and breaker changes drive load and diagnostics', () => {
  const planApi = require('../public/js/cabinet-plan');
  const sim = require('../public/js/cabinet-sim');
  const result = run({ atsEpsAmps: 20, atsEpsKw: 5 });
  const model = planApi.create(result);
  const plan = planApi.sanitize(model);
  const state = { evn: true, eps: true, pv: true, gridBreaker: true,
    normalBreaker: true, backupBreaker: true, loadBreaker: true };
  const normal = sim.evaluate(model, plan, result, { ...state, position: 'I' });
  assert.equal(normal.source, 'EVN');
  assert.equal(normal.amps, 14.49);
  assert.equal(normal.volts, 230);
  const off = sim.evaluate(model, plan, result, { ...state, position: '0', evn: false });
  assert.equal(off.volts, 0);
  assert.equal(off.available.II, true);
  const backup = sim.evaluate(model, plan, result, { ...state, position: 'II', evn: false });
  assert.equal(backup.source, 'EPS');
  assert.equal(backup.loadOnline, true);
  const breaker = sim.evaluate(model, plan, result, { ...state, position: 'II', loadBreaker: false });
  assert.equal(breaker.kw, 0);
  const open = sim.evaluate(model, { ...plan, open: { 'ats-load': ['N'] } }, result, { ...state, position: 'II' });
  assert.equal(open.loadOnline, false);
  assert(open.alerts.some(alert => alert.text.includes('Hở tuyến')));
  const parked = sim.evaluate(model, { ...plan, parked: ['atsSwitch-0'] }, result, { ...state, position: 'I' });
  assert.equal(parked.available.I, false);
  const overload = sim.evaluate(model, plan, { ...result, input: { ...result.input, atsEpsKw: 2 } }, { ...state, position: 'II' });
  assert.equal(overload.loadOnline, false);
  assert(overload.alerts.some(alert => alert.type === 'limit'));
});

test('free coordinates and movable rails round-trip without moving detached equipment', () => {
  const planApi = require('../public/js/cabinet-plan');
  const result = run();
  const model = planApi.create(result);
  const ac = model.devices.find(part => part.id === 'acBreaker-0');
  const mccb = model.devices.find(part => part.id === 'catalog-mccb3-1');
  const y = planApi.railY(ac.rail) + 20;
  const plan = planApi.sanitize(model, {
    devices: { [mccb.id]: { x: 346, y: 454 } },
    wires: {},
    rails: { [ac.rail]: { x: 50, y } }
  });
  assert.deepEqual(planApi.sanitize(model, plan), plan);
  const rail = planApi.railBounds(model, ac.rail, plan);
  const breaker = planApi.bounds(model, ac, plan);
  assert.equal(breaker.y + breaker.h / 2, rail.y + planApi.railInset + rail.h / 2);
  assert.equal(planApi.bounds(model, ac, plan).x, 50);
  assert.equal(planApi.bounds(model, mccb, plan).y, 454);
  assert.equal(planApi.bounds(model, mccb, plan).rail, undefined);
  assert(planApi.accessories(model, plan).some(part => part.name === 'Áptômát vỏ đúc 3 cực (MCCB)'));
  assert.throws(() => planApi.sanitize(model, { ...plan, devices: { [mccb.id]: { x: 548, y: 454 } } }), /ngoài mặt tủ/);
  assert.throws(() => planApi.sanitize(model, { ...plan, rails: { [ac.rail]: { x: 33, y: planApi.railY(0) } } }), /chồng nhau/);
  assert.throws(() => planApi.sanitize(model, { ...plan, devices: { [mccb.id]: { x: 51, y: y + 2 } } }), /chồng nhau/);
});

test('a catalog variant can be placed twice and is counted once with quantity two', () => {
  const planApi = require('../public/js/cabinet-plan');
  const model = planApi.create(run());
  const plan = planApi.sanitize(model, {
    devices: { 'catalog-mcb2-1': { x: 365, y: 460 }, 'catalog-mcb2-2': { x: 415, y: 493 } }, wires: {}
  });
  assert.deepEqual(planApi.accessories(model, plan), [{ name: 'Áptômát tép AC 2 cực (MCB)', group: 'GRID AC', modules: 2, quantity: 2 }]);
});

test('device terminology distinguishes interrupting capacity from transfer and residual-current ratings', () => {
  const api = require('../public/js/cabinet-plan');
  const model = api.create(run());
  const byId = id => model.devices.find(part => part.id === id);
  assert.equal(api.ratingFields(byId('catalog-mcb2-1')).interrupt, 'Icn');
  assert.equal(api.ratingFields(byId('catalog-mccb3-1')).interrupt, 'Icu');
  assert.match(api.ratingFields(byId('catalog-rccb-1')).note, /IΔn.*Inc/);
  assert.equal(api.ratingFields(byId('catalog-rccb-1')).interrupt, undefined);
  assert.equal(api.ratingFields(byId('pvSpd-0')).current, null);
  assert.match(api.ratingFields(byId('atsSwitch-0')).note, /Icw hoặc Iq/);
  const plan = { devices: { 'catalog-mccb3-1': { x: 346, y: 454 } },
    deviceSpecs: { 'catalog-mccb3-1': { model: 'MCCB-A', amps: 32, interruptKa: 25 } } };
  assert.equal(api.deviceSpecRows(model, plan)[0].text, 'MCCB-A · In 32 A · Icu 25 kA');
});

test('manual wires can connect catalog devices to any logical port with independently positioned bends', () => {
  const api = require('../public/js/cabinet-plan');
  const model = api.create(run({ phase: 3, voltage: 400 }));
  const raw = {
    devices: { 'catalog-mccb3-1': { x: 346, y: 454 } },
    wires: {},
    manualWires: [{
      id: 'm1', from: 'catalog-mccb3-1:IN3', to: 'atsSwitch-0:OUT4', color: 'N',
      points: [{ x: 430, y: 430 }, { x: 180, y: 430 }]
    }]
  };
  const layout = api.sanitize(model, raw);
  assert.deepEqual(layout, raw);
  const ports = new Map(api.ports(model, layout).map(port => [port.key, port]));
  const route = api.manualPath(layout.manualWires[0], ports);
  assert.equal(route[0].device, 'catalog-mccb3-1');
  assert.equal(route[3].device, 'atsSwitch-0');
  assert.deepEqual(route.slice(1, 3), raw.manualWires[0].points);
  const removedPart = api.sanitize(model, { ...layout, devices: {} });
  assert.equal(removedPart.manualWires.length, 1);
  assert.deepEqual(api.manualPath(removedPart.manualWires[0], new Map(api.ports(model, removedPart).map(port => [port.key, port]))), []);
});

test('DC breakers, AC SPDs, terminals and busbars can be mounted and wired by their logical ports', () => {
  const api = require('../public/js/cabinet-plan');
  const model = api.create(run());
  const dc = 'catalog-mcbdc1-1', spd = 'catalog-spdac3-1', terminal = 'catalog-xtn-1', bus = 'catalog-buspe-1';
  const plan = api.sanitize(model, {
    devices: { [dc]: { x: 105, y: 438 }, [spd]: { x: 170, y: 438 },
      [terminal]: { x: 250, y: 438 }, [bus]: { x: 180, y: 553 } },
    wires: {},
    deviceSpecs: { [spd]: { volts: 350 } },
    manualWires: [{ id: 'm1', from: spd + ':PE', to: bus + ':PE1', color: 'PE', points: [] }]
  });
  const ports = id => api.ports(model, plan).filter(port => port.device === id).map(port => port.short);
  assert.deepEqual(ports(dc), ['IN1', 'OUT1']);
  assert.deepEqual(ports(spd), ['L1', 'L2', 'L3', 'N', 'PE']);
  assert.deepEqual(ports(terminal), ['IN1', 'OUT1']);
  assert.deepEqual(ports(bus), ['PE1', 'PE2', 'PE3', 'PE4', 'PE5', 'PE6']);
  assert.equal(plan.manualWires.length, 1);
  assert.equal(api.accessories(model, plan).length, 4);
  assert.equal(api.deviceSpecRows(model, plan)[0].text, 'Uc 350 V');
});

test('manual wires reject nonexistent ports, duplicate identifiers and bends outside the cabinet', () => {
  const api = require('../public/js/cabinet-plan');
  const model = api.create(run());
  const previous = api.sanitize(model);
  const valid = { id: 'm1', from: 'evn:0', to: 'load:1', color: 'L', points: [] };
  const parse = manualWires => api.sanitize(model, { ...previous, manualWires });
  assert.equal(parse([valid]).manualWires.length, 1);
  assert.throws(() => parse([{ ...valid, to: 'load:3' }]), /không hợp lệ/);
  assert.throws(() => parse([valid, valid]), /không hợp lệ/);
  assert.throws(() => parse([{ ...valid, points: [{ x: -2, y: 90 }] }]), /ngoài mặt tủ/);
});

test('automatic routing keeps the selected endpoints and avoids device footprints with right-angle turns', () => {
  const planApi = require('../public/js/cabinet-plan');
  const router = require('../public/js/cabinet-routing');
  const model = planApi.create(run());
  const part = model.devices.find(item => item.id === 'catalog-mccb3-1');
  const plan = planApi.sanitize(model, {
    devices: { [part.id]: { x: 320, y: 32 } }, wires: {},
    open: { 'ats-load': ['L', 'N'] },
    manualWires: [{ id: 'm1', from: 'evn:0', to: 'load:0', color: 'L', points: [] }]
  });
  const result = router.arrange(model, plan);
  assert(result.count >= 10);
  assert(!Object.hasOwn(result.routes, 'ats-load'));
  assert(Object.hasOwn(result.manualRoutes, 'm1'));
  const saved = planApi.sanitize(model, { ...plan, autoRoutes: result.routes });
  const existing = model.links.find(link => link.id === 'ats-grid');
  assert(planApi.wire(model, saved, existing).auto);
  const wire = { ...plan.manualWires[0], points: result.manualRoutes.m1 };
  const ports = new Map(planApi.ports(model, plan).map(port => [port.key, port]));
  const points = planApi.manualPath(wire, ports);
  const box = planApi.bounds(model, part, plan);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    assert(a.x === b.x || a.y === b.y);
    const crosses = a.x === b.x
      ? a.x > box.x && a.x < box.x + box.w && Math.min(a.y, b.y) < box.y + box.h && Math.max(a.y, b.y) > box.y
      : a.y > box.y && a.y < box.y + box.h && Math.min(a.x, b.x) < box.x + box.w && Math.max(a.x, b.x) > box.x;
    assert.equal(crosses, false);
  }
  assert.deepEqual(router.arrange(model, plan), result);
});

test('automatic route points are bounded and cannot introduce a new electrical connection', () => {
  const api = require('../public/js/cabinet-plan');
  const model = api.create(run());
  const plan = api.sanitize(model);
  assert.throws(() => api.sanitize(model, { ...plan, autoRoutes: { invented: [] } }), /không hợp lệ/);
  assert.throws(() => api.sanitize(model, { ...plan, autoRoutes: { 'ats-grid': [{ x: 1, y: 30 }] } }), /vượt mép/);
});

test('Demo profiles retain an individual bank and can be combined with unequal MPPT strings', () => {
  const projects = require('../public/js/solar-project');
  const hours = Array(24).fill(0);
  hours[12] = 2.1;
  const project = projects.validate({
    type: 'maisonsolar-demo', version: 1, id: 'example-project-1', name: 'Khảo sát', savedAt: '2026-11-28T00:00:00Z',
    design: { version: 1, fields: { demoHour: '13' }, mainPanels: [], annexPanels: [] },
    inverters: [{ panel: 'Tấm pin 420 Wp', inverter: 'Inverter thử', phase: 3, acKw: 5, panelWp: 420,
      strings: [6, 9], batteryKwh: 5.12, hour: 13, pvHours: hours }]
  });
  const profile = project.inverters[0];
  assert.equal(project.inverters[0].hour, 13);
  assert.equal(profile.project, 'Khảo sát');
  const result = run({ voltage: 400, phase: 3, mpptModules: [6, 9], demoProfile: profile });
  assert.equal(result.metrics.pvKw, 6.3);
  assert.equal(result.metrics.vocCold, 379.67);
  assert.equal(result.metrics.vmpHot, 164.86);
  assert.throws(() => run({ mpptModules: [6, 9], parallel: 2 }), TypeError);
  assert.throws(() => projects.profile({ ...profile, pvHours: [5] }), TypeError);
  const api = require('../public/js/cabinet-plan');
  const sim = require('../public/js/cabinet-sim');
  const model = api.create(result);
  const plan = api.sanitize(model);
  const atNoon = sim.evaluate(model, plan, result, { pv: true, hour: 12 });
  assert.equal(atNoon.pvKw, 2.1);
  assert.equal(sim.evaluate(model, plan, result, { pv: true, hour: 0 }).pvKw, 0);
});

test('manual breaker settings affect simulation and legacy phase names migrate to L1/L2/L3', () => {
  const api = require('../public/js/cabinet-plan');
  const sim = require('../public/js/cabinet-sim');
  const result = run({ phase: 3, voltage: 400 });
  const model = api.create(result);
  const plan = api.sanitize(model, { devices: {}, wires: {},
    open: { 'grid-feed': ['A', 'C'] },
    deviceSpecs: { 'atsLoad-0': { model: 'CB thử', amps: 1, volts: 400 } }
  });
  assert.deepEqual(plan.open['grid-feed'], ['L1', 'L3']);
  assert.equal(api.deviceSpecRows(model, plan)[0].text, 'CB thử · In 1 A · 400 V');
  const output = sim.evaluate(model, plan, result, { evn: true, pv: false, position: 'I', loadBreaker: true });
  assert.equal(output.loadOnline, false);
  assert(output.alerts.some(item => item.text.includes('CB thử')));
  assert.throws(() => api.sanitize(model, { ...plan, deviceSpecs: { 'atsLoad-0': { amps: -1 } } }), TypeError);
});
