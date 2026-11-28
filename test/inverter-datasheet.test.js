const { test } = require('node:test');
const assert = require('node:assert/strict');
const Datasheet = require('../public/js/inverter-datasheet');
const Inverters = require('../public/js/solar-inverters');
const Projects = require('../public/js/solar-project');

test('distinguishes PV, battery and grid specifications in a sectioned datasheet', () => {
  const result = Datasheet.parse(Datasheet.textRows([
    'Input (PV)',
    'Operating voltage range 140 ~ 980 V',
    'Input (DC Battery)',
    'Operating voltage range 600 ~ 980 V',
    'Output (On Grid)',
    'Grid connection Three-phase',
    'Rated output voltage 220 V AC/380 V AC, 230 V AC/400 V AC',
    'Max. output current 8.5 A',
    'Output (Off Grid)',
    'Max. output current 15 A',
    'European weighted efficiency 97.5%'
  ].join('\n')));
  assert.equal(result.phase, 3);
  assert.deepEqual(result.technical, { mpptMin: 140, mpptMax: 980, batMin: 600, batMax: 980, acMax: 8.5, efficiency: 97.5 });
});

test('reads a Vietnamese datasheet pasted as text and keeps ambiguous limits blank', () => {
  const result = Datasheet.parse(Datasheet.textRows([
    'Model: NX-10K',
    'Biến tần ba pha',
    'Công suất AC định mức (W): 10.000',
    'Công suất PV tối đa (kWp): 15,5',
    'Điện áp PV tối đa (V): 1000',
    'Dải điện áp MPPT (V): 150–850',
    'Điện áp AC danh định (V): 380/400',
    'Dòng ngắn mạch tối đa mỗi MPPT (A): 20+25',
    'Hiệu suất châu Âu (%): 97,6',
    'Max. Efficiency: 99%'
  ].join('\n')));
  assert.equal(result.name, 'NX-10K');
  assert.equal(result.phase, 3);
  assert.equal(result.powerKw, 10);
  assert.deepEqual(result.technical, { pvMaxKw: 15.5, dcMax: 1000, mpptMin: 150, mpptMax: 850, efficiency: 97.6 });
});

test('selects the matching variant in a PDF table with split model and MPPT rows', () => {
  const pdfTable = [
    [[250, 'SUN-3.6K'], [375, 'SUN-5K'], [500, 'SUN-6K']],
    [[50, 'Model']],
    [[250, '-SG03LP1-EU'], [375, '-SG03LP1-EU'], [500, '-SG03LP1-EU']],
    [[50, 'Rated AC Input/Output Active Power (W)'], [250, '3600'], [375, '5000'], [500, '6000']],
    [[50, 'Max. Charging Current (A)'], [250, '90'], [375, '120'], [500, '135']],
    [[50, 'Max. PV Input Voltage (V)'], [375, '500']],
    [[50, 'No. of MPP Trackers/']],
    [[375, '2/1+1']],
    [[50, 'No. of Strings MPP Tracker']],
    [[50, 'Grid Connection Form'], [375, 'L+N+PE']]
  ].map(cells => ({ page: 2, cells: cells.map(([x, text]) => ({ x, text })) }));
  const result = Datasheet.parse(pdfTable, 1);
  assert.equal(result.name, 'SUN-5K-SG03LP1-EU');
  assert.equal(result.phase, 1);
  assert.equal(result.powerKw, 5);
  assert.deepEqual(result.technical, { chargeAmps: 120, dcMax: 500, mppts: 2, parallelMax: 1 });
  assert.equal(result.evidence.mppts, 2);
  assert.equal(Datasheet.parse(pdfTable, 0).technical.chargeAmps, 90);
  assert.equal(Datasheet.parse(pdfTable, 2).technical.chargeAmps, 135);
});

test('accepts a manual inverter and rejects a range above its maximum PV voltage', () => {
  const model = { id: 'custom-solar123', name: ' Máy thử ', powerKw: 8, phase: 3, technical: { dcMax: 600, mpptMax: 550 } };
  assert.deepEqual(Inverters.validate(model), { ...model, name: 'Máy thử' });
  assert.throws(() => Inverters.validate({ ...model, technical: { dcMax: 600, mpptMax: 750 } }), /điện áp PV tối đa/);
});

test('keeps a custom inverter and its technical details in a portable project', () => {
  const model = { id: 'custom-portable123', name: 'PV test 5k', powerKw: 5, phase: 1, technical: { mppts: 2, dcMax: 500 } };
  const record = Projects.validate({
    type: 'maisonsolar-demo', version: 1, id: 'project-123', name: 'Dự án thử', savedAt: '2026-11-01T04:00:00Z',
    design: { version: 1, fields: { demoInverter: model.id }, mainPanels: [], annexPanels: [], customInverters: [model] },
    inverters: [{ inverter: model.name, acKw: 5, phase: 1, panel: 'PV test', panelWp: 550, strings: [8, 8],
      batteryKwh: 12.8, pvHours: Array(24).fill(0), technical: model.technical,
      panelSpecs: { voc: 52, vmp: 43, isc: 15, imp: 14 } }]
  });
  assert.deepEqual(record.design.customInverters, [model]);
  assert.deepEqual(record.inverters[0].technical, model.technical);
  assert.equal(record.inverters[0].batteryKwh, 12.8);
  assert.deepEqual(record.inverters[0].panelSpecs, { voc: 52, vmp: 43, isc: 15, imp: 14 });
  assert.throws(() => Projects.panelSpecs({ voc: 44, vmp: 49 }), /Vmp phải nhỏ hơn Voc/);
  const legacy = { ...record, design: { ...record.design, customInverters: undefined },
    inverters: record.inverters.map(bank => ({ ...bank, technical: undefined })) };
  assert.equal(Projects.validate(legacy).design.customInverters, undefined);
});
