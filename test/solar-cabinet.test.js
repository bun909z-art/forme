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
  assert.match(bom.find(item => item.key === 'pvFuse').spec, /^25 A/);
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
