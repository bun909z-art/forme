'use strict';

const SolarProjects = require('../public/js/solar-project');

const equipment = {
  isolator: { name: 'Cầu dao cắt tải và cách ly DC dàn PV', modules: 4, price: 0, label: 'QS-DC' },
  pvFuse: { name: 'Cầu chảy gPV và đế cầu chảy cho chuỗi PV', modules: 2, price: 0, label: 'FU-PV' },
  pvSpd: { name: 'Thiết bị chống quá điện áp đột biến phía DC (SPD PV)', modules: 3, price: 0, label: 'SPD-DC' },
  acBreaker: { name: 'Áptômát AC nhánh hòa lưới của biến tần', modules: 4, price: 0, label: 'QF-AC' },
  acSpd: { name: 'Thiết bị chống quá điện áp đột biến phía AC (SPD AC)', modules: 4, price: 0, label: 'SPD-AC' },
  atsSwitch: { name: 'Thiết bị chuyển nguồn tự động (ATS) EVN / EPS', modules: 10, price: 0, label: 'ATS' },
  atsGrid: { name: 'Áptômát AC nguồn I (lưới EVN)', modules: 4, price: 0, label: 'QF-EVN' },
  atsEps: { name: 'Áptômát AC nguồn II (đầu ra dự phòng EPS)', modules: 4, price: 0, label: 'QF-EPS' },
  atsLoad: { name: 'Áptômát AC nhánh tải ưu tiên', modules: 4, price: 0, label: 'QF-LOAD' },
  atsSignal: { name: 'Cụm đèn báo vị trí chuyển nguồn ATS', modules: 3, price: 0, label: 'HL-ATS' },
  batteryFuse: { name: 'Bộ đóng cắt và bảo vệ quá dòng DC nhánh pin lưu trữ', modules: 6, price: 0, label: 'QF-BAT' },
  terminals: { name: 'Bộ cầu đấu và thanh cái bảo vệ PE', modules: 4, price: 0, label: 'PE' },
  cabinet: { name: 'Vỏ tủ, ray DIN và máng đi dây', modules: 0, price: 0, label: 'TỦ' },
  pvCable: { name: 'Cáp DC dàn PV, ruột đồng, tính theo mét lõi đơn', modules: 0, price: 0, label: 'DC' },
  acCable: { name: 'Cáp AC, ruột đồng, tính theo mét tuyến', modules: 0, price: 0, label: 'AC' },
  batteryCable: { name: 'Cáp DC pin lưu trữ, ruột đồng, tính theo mét lõi đơn', modules: 0, price: 0, label: 'BAT' }
};

const settings = {
  enabled: true, dcDrop: 2, acDrop: 2, batteryDrop: 1, reserve: 25, pvFactor: 1.25, equipment
};

const sample = {
  phase: 1, voltage: 230, acKw: 5, pf: 1, acMax: 25, breakerMax: 0, fault: 0,
  pvMaxKw: 6.5, dcMax: 500, start: 125, mpptMin: 150, mpptMax: 425, mpptAmps: 13, mpptIsc: 17,
  mppts: 2, usedMppts: 2, parallelMax: 1, parallel: 1, modules: 7,
  watts: 420, voc: 38.73, vmp: 32.44, isc: 14, imp: 12.95, vocTemp: -0.23, vmpTemp: -0.34,
  tolerance: 3, seriesFuse: 25, cold: 0, hot: 70, dcLen: 20, acLen: 15, dcIz: 0, acIz: 0,
  ats: true, atsKw: 3, atsPf: 0.9, atsPeakAmps: 0, atsEpsKw: 5, atsEpsAmps: 0, atsEpsBreaker: 0,
  battery: false, batMin: 44, batMax: 60, batAmps: 120, batLen: 2, batIz: 0, batProtectionMax: 0
};

const fields = {
  'Nguồn AC và biến tần': [
    ['phase', 'Số pha', 1, 3, 1], ['voltage', 'Điện áp AC định mức (V)', 100, 690],
    ['acKw', 'Công suất AC định mức (kW)', 0.1, 200], ['pf', 'Hệ số công suất cos φ', 0.5, 1],
    ['acMax', 'Dòng AC liên tục lớn nhất theo hãng (A)', 0, 630],
    ['breakerMax', 'Dòng định mức áptômát AC tối đa theo hãng (A)', 0, 630],
    ['fault', 'Dòng ngắn mạch dự kiến tại điểm lắp áptômát AC (kA)', 0, 100]
  ],
  'Giới hạn đầu vào PV của biến tần': [
    ['pvMaxKw', 'Công suất PV tối đa (kWp)', 0.1, 350], ['dcMax', 'Điện áp DC tối đa (V)', 100, 1500],
    ['start', 'Điện áp khởi động (V)', 0, 1500], ['mpptMin', 'Cận dưới MPPT (V)', 1, 1500],
    ['mpptMax', 'Cận trên MPPT (V)', 1, 1500], ['mpptAmps', 'Dòng làm việc tối đa mỗi MPPT (A)', 1, 300],
    ['mpptIsc', 'Dòng ngắn mạch giới hạn mỗi MPPT (A)', 1, 500],
    ['mppts', 'Số MPPT của biến tần', 1, 8, 1], ['parallelMax', 'Số string tối đa mỗi MPPT', 1, 6, 1]
  ],
  'Tấm pin và cấu hình string': [
    ['watts', 'Công suất mỗi tấm (Wp)', 20, 1000], ['voc', 'Voc mỗi tấm tại STC (V)', 5, 150],
    ['vmp', 'Vmp mỗi tấm tại STC (V)', 5, 150], ['isc', 'Isc mỗi tấm tại STC (A)', 1, 40],
    ['imp', 'Imp mỗi tấm tại STC (A)', 1, 40], ['vocTemp', 'Hệ số nhiệt Voc (%/°C)', -0.8, 0],
    ['vmpTemp', 'Hệ số nhiệt Vmp (%/°C)', -0.9, 0], ['tolerance', 'Dung sai dương Voc và Isc (%)', 0, 15],
    ['seriesFuse', 'Cầu chì nối tiếp tối đa của tấm pin (A)', 1, 60],
    ['cold', 'Nhiệt độ tế bào thấp nhất (°C)', -40, 45], ['hot', 'Nhiệt độ tế bào cao nhất (°C)', 25, 100],
    ['modules', 'Số tấm nối tiếp trong một string', 1, 50, 1],
    ['usedMppts', 'Số MPPT sử dụng', 1, 8, 1], ['parallel', 'Số string song song mỗi MPPT', 1, 6, 1]
  ],
  'Chiều dài tuyến và khả năng tải cáp': [
    ['dcLen', 'Mái đến MPPT, chiều dài một chiều (m)', 1, 300],
    ['acLen', 'Inverter đến điểm đấu AC, một chiều (m)', 1, 300],
    ['dcIz', 'Iz đã hiệu chỉnh, mỗi tuyến MPPT (A)', 0, 630],
    ['acIz', 'Iz cáp AC đã hiệu chỉnh (A)', 0, 630]
  ],
  'ATS và tải ưu tiên': [
    ['ats', 'Có ATS chuyển giữa EVN và cổng BACKUP/EPS'],
    ['atsKw', 'Tổng công suất tải ưu tiên (kW)', 0.1, 200],
    ['atsPf', 'Hệ số công suất tải ưu tiên cos φ', 0.5, 1],
    ['atsPeakAmps', 'Dòng liên tục lớn nhất trên một pha tải (A)', 0, 630],
    ['atsEpsKw', 'Công suất EPS liên tục theo datasheet (kW)', 0, 200],
    ['atsEpsAmps', 'Dòng EPS liên tục tối đa mỗi pha (A)', 0, 630],
    ['atsEpsBreaker', 'Dòng định mức áptômát EPS tối đa theo hãng (A)', 0, 630]
  ],
  'Pin lưu trữ DC': [
    ['battery', 'Có nhánh pin lưu trữ DC'],
    ['batMin', 'Điện áp thấp nhất của pin (V)', 10, 1000],
    ['batMax', 'Điện áp sạc cao nhất của pin (V)', 10, 1000],
    ['batAmps', 'Dòng sạc/xả liên tục lớn nhất (A)', 1, 630],
    ['batLen', 'Pin đến inverter, chiều dài một chiều (m)', 0.5, 30],
    ['batIz', 'Iz cáp pin đã hiệu chỉnh (A)', 0, 630],
    ['batProtectionMax', 'Thiết bị bảo vệ tối đa theo hãng pin/inverter (A)', 0, 630]
  ]
};

const sizes = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240];
const breakers = [6, 10, 13, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630];
const fuses = [4, 6, 8, 10, 12, 15, 16, 20, 25, 30, 32, 40, 50, 63];
const round = n => Math.round(n * 100) / 100;
const atLeast = (list, value) => list.find(item => item >= value);

function parseInputs(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TypeError('Thiếu dữ liệu phương án.');
  const input = {};
  for (const [key, label, min, max, integer] of Object.values(fields).flat()) {
    const value = body[key];
    if (key === 'battery' || key === 'ats') {
      // Older API clients omit ATS and keep their original calculation scope.
      if (key === 'ats' && value === undefined) { input.ats = false; continue; }
      if (typeof value !== 'boolean') throw new TypeError('Xác nhận các nhánh tùy chọn của tủ điện.');
      input[key] = value;
      continue;
    }
    if ((key.startsWith('bat') && !input.battery) || (key.startsWith('ats') && !input.ats)) continue;
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new TypeError(label + ' phải nằm trong khoảng ' + min + ' đến ' + max + '.');
    }
    input[key] = value;
  }
  if (body.mpptModules !== undefined) {
    const counts = body.mpptModules;
    if (!Array.isArray(counts) || counts.length !== input.usedMppts || input.parallel !== 1 ||
        counts.some(n => !Number.isInteger(n) || n < 1 || n > 50)) {
      throw new TypeError('Nhập số tấm theo từng MPPT. Danh sách phải đúng số MPPT sử dụng, mỗi MPPT một string và 1–50 tấm.');
    }
    input.mpptModules = counts.slice();
  }
  if (body.demoProfile !== undefined) input.demoProfile = SolarProjects.profile(body.demoProfile);
  if (![1, 3].includes(input.phase)) throw new TypeError('Chọn nguồn một pha hoặc ba pha.');
  if (input.vmp >= input.voc || input.imp >= input.isc || input.cold >= input.hot ||
      input.mpptMin >= input.mpptMax || input.mpptMax > input.dcMax ||
      (input.battery && input.batMin >= input.batMax)) {
    throw new TypeError('Kiểm tra thứ tự các giá trị điện áp, dòng điện và nhiệt độ.');
  }
  return input;
}

function cable(length, amps, volts, multiplier, target, minimum) {
  // Resistive estimate for warm copper. Reactance, harmonics and installation derating are separate checks.
  const drop = size => multiplier * length * amps * 0.0225 / size / volts * 100;
  const size = sizes.find(size => size >= minimum && drop(size) <= target);
  return { size: size ?? null, drop: size ? round(drop(size)) : null, target };
}

function layoutFor(items, reserve) {
  const groups = ['PV DC', 'GRID AC', 'ATS AC', 'BAT DC', 'PE'];
  const capacity = 24;
  const rails = [];
  for (const group of groups) {
    let rail;
    for (const item of items.filter(item => item.group === group && item.modules > 0)) {
      for (let i = 0; i < item.quantity; i++) {
        if (!rail || rail.used + item.modules > capacity) {
          rail = { group, used: 0, devices: [] };
          rails.push(rail);
        }
        rail.devices.push({ id: item.key + '-' + i, label: item.label, start: rail.used, modules: item.modules });
        rail.used += item.modules;
      }
    }
  }
  const usedModules = rails.reduce((sum, rail) => sum + rail.used, 0);
  // Reserve a fraction of usable DIN positions, with PV, AC and battery rows kept separate.
  while (rails.length * capacity < usedModules / (1 - reserve / 100)) {
    rails.push({ group: 'DU PHONG', used: 0, devices: [] });
  }
  return { rails, capacity, usedModules, width: 550, height: 130 + rails.length * 115, depth: 250 };
}

function calculate(input, cfg) {
  const check = (condition, message, level = 'error') => { if (!condition) checks.push({ level, message }); };
  const checks = [];
  const plus = 1 + input.tolerance / 100;
  const atTemp = (value, coefficient, temp) => value * (1 + coefficient / 100 * (temp - 25));
  const counts = input.mpptModules || Array(input.usedMppts).fill(input.modules);
  const shortest = Math.min(...counts);
  const longest = Math.max(...counts);
  const vocCold = longest * plus * atTemp(input.voc, input.vocTemp, input.cold);
  const vocHot = shortest * atTemp(input.voc, input.vocTemp, input.hot) / plus;
  const vmpHot = shortest * atTemp(input.vmp, input.vmpTemp, input.hot);
  const vmpCold = longest * atTemp(input.vmp, input.vmpTemp, input.cold);
  const strings = input.parallel * input.usedMppts;
  const pvKw = input.watts * counts.reduce((sum, n) => sum + n, 0) * input.parallel / 1000;
  const correctedIsc = input.isc * plus;
  const stringDesign = correctedIsc * cfg.pvFactor;
  const dcDesign = stringDesign * input.parallel;
  const mpptImp = input.imp * input.parallel;
  const acRated = input.acKw * 1000 / (input.voltage * input.pf * (input.phase === 3 ? Math.sqrt(3) : 1));
  const acDesign = Math.max(acRated, input.acMax);
  const acBreaker = atLeast(breakers, acDesign);
  const minSeries = Math.max(
    Math.ceil(input.mpptMin / atTemp(input.vmp, input.vmpTemp, input.hot)),
    Math.ceil(input.start * plus / atTemp(input.voc, input.vocTemp, input.hot))
  );
  const maxSeries = Math.min(
    Math.ceil(input.dcMax / (plus * atTemp(input.voc, input.vocTemp, input.cold))) - 1,
    Math.floor(input.mpptMax / atTemp(input.vmp, input.vmpTemp, input.cold))
  );

  if (input.demoProfile && input.demoProfile.strings.length) {
    check(input.acKw === input.demoProfile.acKw && input.watts === input.demoProfile.panelWp &&
      (!input.demoProfile.phase || input.phase === input.demoProfile.phase) &&
      input.parallel === 1 && JSON.stringify(counts) === JSON.stringify(input.demoProfile.strings),
    'Cấu hình tủ đã khác cấu hình Demo. Đồ thị theo giờ chỉ dùng làm tham chiếu.', 'verify');
  }
  check(vocCold < input.dcMax, 'Voc khi lạnh phải thấp hơn điện áp DC tối đa của biến tần.');
  check(vocHot >= input.start, 'Voc khi nóng thấp hơn điện áp khởi động.');
  check(vmpHot >= input.mpptMin && vmpCold <= input.mpptMax, 'Dải Vmp theo nhiệt độ vượt giới hạn MPPT.');
  check(mpptImp <= input.mpptAmps, 'Dòng Imp song song vượt dòng làm việc mỗi MPPT.');
  check(correctedIsc * input.parallel <= input.mpptIsc, 'Isc theo dung sai vượt giới hạn ngắn mạch ở mỗi MPPT. Kiểm tra thêm dòng cực đại theo điều kiện công trình và cách hãng định nghĩa giới hạn.');
  check(input.usedMppts <= input.mppts && input.parallel <= input.parallelMax, 'Số MPPT hoặc số string mỗi MPPT vượt cấu hình biến tần.');
  check(pvKw <= input.pvMaxKw, 'Công suất dàn PV vượt giới hạn ghi trên datasheet.');
  check(input.acMax >= acRated - 0.1, 'Xác minh dòng AC liên tục lớn nhất, kể cả sạc từ lưới nếu có.', 'verify');
  check(input.breakerMax > 0, 'Cần thông số CB AC tối đa của hãng biến tần.', 'verify');
  check(acBreaker && (!input.breakerMax || acBreaker <= input.breakerMax), 'Dòng nhánh vượt cấp CB khả dụng hoặc giới hạn CB của biến tần.');
  check(input.fault > 0, 'Cần dòng ngắn mạch dự kiến tại CB để chọn khả năng cắt.', 'verify');
  check(input.dcIz > 0 && input.acIz > 0, 'Cần Iz đã hiệu chỉnh theo nhiệt độ, phương pháp lắp đặt và số mạch đi chung.', 'verify');
  check(!input.dcIz || input.dcIz >= dcDesign, 'Iz tuyến MPPT thấp hơn dòng DC thiết kế.');
  check(!input.acIz || (acBreaker && input.acIz >= acBreaker), 'Iz cáp AC thấp hơn dòng định mức CB dự kiến.');

  const fuse = input.parallel > 1 ? atLeast(fuses, Math.max(stringDesign, 1.5 * correctedIsc)) : undefined;
  if (input.parallel > 1) {
    check(fuse && fuse <= input.seriesFuse, 'Không tìm được cấp cầu chì gPV sơ bộ trong giới hạn cầu chì nối tiếp của tấm pin.');
    check(false, 'Xác minh dòng ngược từ string song song và inverter, Iz từng string, số cực cần bảo vệ và khả năng cắt gPV.', 'verify');
  }
  const dcCable = cable(input.dcLen, mpptImp, vmpHot, 2, cfg.dcDrop, 4);
  const acCable = cable(input.acLen, acDesign, input.voltage, input.phase === 3 ? Math.sqrt(3) : 2, cfg.acDrop, 2.5);
  check(dcCable.size && acCable.size, 'Chiều dài hoặc sụt áp vượt dải tiết diện một dây được khảo sát.');

  const bom = [];
  function add(key, group, quantity, spec, modules = cfg.equipment[key].modules) {
    const { name, label, price } = cfg.equipment[key];
    bom.push({ key, group, quantity, spec, modules, name, label, price, total: Math.round(quantity * price) });
  }
  const rating = (value, unit) => value ? value + ' ' + unit : 'Chờ xác minh';
  add('isolator', 'PV DC', input.usedMppts, 'DC-PV2; Ue ≥ ' + Math.ceil(vocCold) + ' VDC, Ie ≥ ' + Math.ceil(dcDesign) + ' A/mạch tại Ue đã chọn.');
  if (input.parallel > 1) add('pvFuse', 'PV DC', strings, fuse && fuse <= input.seriesFuse
    ? 'gPV, In ' + fuse + ' A dự kiến. Điện áp định mức ≥ ' + Math.ceil(vocCold) + ' VDC. Kiểm tra khả năng cắt DC, đế và số cực.'
    : 'Chờ rà soát bảo vệ từng chuỗi PV.');
  add('pvSpd', 'PV DC', input.usedMppts, 'Dự trù một vị trí mỗi MPPT; Ucpv ≥ ' + Math.ceil(vocCold) + ' VDC; xác minh Type, Up, Iscpv và SPD tích hợp.');
  add('acBreaker', 'GRID AC', 1, (acBreaker && (!input.breakerMax || acBreaker <= input.breakerMax) ? 'In ' + acBreaker + ' A dự kiến' : 'Chờ xác minh In') +
    '. Điện áp hệ thống ' + input.voltage + ' VAC. ' +
    (input.fault ? 'Icn hoặc Icu theo loại thiết bị ≥ ' + input.fault + ' kA tại điện áp áp dụng.' : 'Chờ dữ liệu ngắn mạch để chọn khả năng cắt.') +
    ' Kiểm tra số cực và khả năng làm việc hai chiều.');
  add('acSpd', 'GRID AC', 1, 'Dự trù vị trí SPD AC; chốt sơ đồ TN/TT, Type, Uc, Up và bảo vệ dự phòng.');

  let ats = null;
  if (input.ats) {
    const poles = input.phase + 1;
    const calculatedAmps = input.atsKw * 1000 / (input.voltage * input.atsPf * (input.phase === 3 ? Math.sqrt(3) : 1));
    const loadAmps = Math.max(calculatedAmps, input.atsPeakAmps);
    const transferRating = atLeast([16, 25, 32, 40, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630], loadAmps);
    const epsBreaker = atLeast(breakers, loadAmps);
    const validEpsBreaker = epsBreaker && input.atsEpsBreaker && epsBreaker <= input.atsEpsBreaker;
    check(transferRating, 'Dòng tải ưu tiên vượt dải ATS khảo sát.');
    check(input.atsEpsKw > 0 && input.atsEpsAmps > 0, 'Xác minh cả công suất EPS liên tục và giới hạn từng pha của đúng model inverter.', 'verify');
    check(!input.atsEpsKw || input.atsKw <= input.atsEpsKw, 'Tải ưu tiên vượt công suất EPS liên tục.');
    check(!input.atsEpsAmps || loadAmps <= input.atsEpsAmps, 'Dòng tải ưu tiên vượt giới hạn EPS mỗi pha.');
    check(!(input.atsEpsBreaker > 0) || validEpsBreaker, 'Cấp CB EPS cần thiết vượt giới hạn bảo vệ ghi bởi hãng.');
    check(input.atsEpsBreaker > 0, 'Cần giới hạn CB EPS từ hướng dẫn inverter để chọn thiết bị bảo vệ.', 'verify');
    if (input.phase === 3) check(input.atsPeakAmps > 0, 'Cần dòng pha lớn nhất của tải ưu tiên để kiểm tra mất cân bằng ba pha.', 'verify');
    check(false, 'Kiểm tra kiểu trung tính, liên kết N–PE, RCD, thứ tự pha và khả năng cấp EPS khi mất điện. Sơ đồ đang minh họa ATS chuyển cả N.', 'verify');
    check(false, 'Kiểm tra dòng khởi động tải, cấp sử dụng ATS, khả năng chịu ngắn mạch và bảo vệ phối hợp ở cả hai nguồn.', 'verify');
    const minimum = Math.ceil(loadAmps);
    ats = { poles, loadAmps: round(loadAmps), rating: transferRating ?? null, epsBreaker: validEpsBreaker ? epsBreaker : null };
    add('atsSwitch', 'ATS AC', 1, poles + 'P (gồm N), chuyển hở I–0–II; Ue ≥ ' + input.voltage +
      ' VAC; cấp tham chiếu ' + rating(transferRating, 'A') + ' theo tải. Đối chiếu Icw/Iq và liên động.');
    add('atsGrid', 'ATS AC', 1, 'Nhánh nguồn I, tải ≥ ' + minimum +
      ' A; tính riêng bảo vệ tuyến và dòng ngắn mạch EVN.');
    add('atsEps', 'ATS AC', 1, 'Nhánh nguồn II; ' + (validEpsBreaker ? epsBreaker + ' A sơ bộ' : 'chờ chọn CB') +
      '; kiểm tra khả năng cắt khi nguồn EPS giới hạn dòng.');
    add('atsLoad', 'ATS AC', 1, 'Nhánh tải ưu tiên ≥ ' + minimum +
      ' A; chọn cáp, CB/RCD theo tải và sơ đồ nối đất.');
    add('atsSignal', 'ATS AC', 1, 'Ba vị trí I / 0 / II minh họa. Điện áp điều khiển và tiếp điểm phụ theo model ATS.');
  }

  let battery = null;
  if (input.battery) {
    const protection = atLeast(breakers, input.batAmps);
    const wire = cable(input.batLen, input.batAmps, input.batMin, 2, cfg.batteryDrop, 4);
    check(wire.size, 'Không có tiết diện cáp pin trong dải khảo sát đáp ứng mục tiêu sụt áp.');
    check(input.batIz && input.batProtectionMax, 'Cần Iz cáp pin và giới hạn bảo vệ của hãng.', 'verify');
    check(protection && (!input.batProtectionMax || protection <= input.batProtectionMax) &&
      (!input.batIz || protection <= input.batIz), 'Cấp bảo vệ nhánh pin vượt giới hạn hãng hoặc Iz cáp.');
    check(false, 'Cần xác minh dòng sự cố pin, khả năng cắt DC, phân cực, BMS và phối hợp bảo vệ giữa pin và biến tần.', 'verify');
    battery = { ...wire, protection: protection ?? null };
    add('batteryFuse', 'BAT DC', 1, 'Dòng liên tục ≥ ' + input.batAmps + ' A; Ue ≥ ' + input.batMax +
      ' VDC; cấp tham chiếu ' + rating(protection, 'A') + '. Chốt khả năng cắt bằng dữ liệu pin.');
    add('batteryCable', 'BAT DC', 2 * input.batLen, rating(wire.size, 'mm²') + ' theo sụt áp; cáp đi và về.');
  }
  add('terminals', 'PE', 1, 'Xác minh tiết diện PE, liên kết đẳng thế, cấp đầu cốt và vật liệu cọc.');
  const layout = layoutFor(bom, cfg.reserve);
  add('cabinet', 'TỦ', 1, layout.width + ' × ' + layout.height + ' × ' + layout.depth +
    ' mm bố trí sơ bộ; xác minh IP, tản nhiệt, bán kính uốn và khoảng cách AC/DC.');
  add('pvCable', 'PV DC', 2 * input.dcLen * input.usedMppts, rating(dcCable.size, 'mm²') +
    ' theo sụt áp; mét lõi đơn tính từ đầu tuyến MPPT. Đo riêng dây nhánh trước hộp gom.');
  add('acCable', 'GRID AC', input.acLen, rating(acCable.size, 'mm²') + ' mỗi lõi theo sụt áp; chốt số lõi, PE và Iz.');
  check(false, 'Kỹ sư cần rà soát nối đất, RCD, SPD, khả năng cắt, phối hợp bảo vệ và kiểm chứng cụm tủ trước khi thi công.', 'verify');
  return {
    input, checks, bom, layout, battery, ats, revision: cfg.revision ?? 0, total: bom.reduce((sum, item) => sum + item.total, 0),
    priced: bom.filter(item => item.price > 0).length,
    metrics: { strings, pvKw: round(pvKw), vocCold: round(vocCold), vmpHot: round(vmpHot), vmpCold: round(vmpCold),
      mpptImp: round(mpptImp), mpptIsc: round(correctedIsc * input.parallel), dcDesign: round(dcDesign),
      acDesign: round(acDesign), acBreaker: acBreaker ?? null, minSeries, maxSeries, dcCable, acCable }
  };
}

module.exports = { settings, sample, fields, parseInputs, calculate };
