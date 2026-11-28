(function () {
  'use strict';

  const palette = {
    FRAME: ['#19362e', '#f7fbf8', 7],
    PV: ['#915319', '#ffebc4', 30],
    AC: ['#1c5378', '#daeefa', 5],
    BAT: ['#5f4882', '#eae2f4', 6],
    PE: ['#236143', '#d7ede2', 3]
  };

  const wireCadColors = { L: 1, B: 2, C: 6, N: 5, PE: 3, POS: 30, NEG: 7, SIG: 4 };
  for (const [key, [, color]] of Object.entries(CabinetPlan.manualColors)) {
    palette['WIRE_' + key] = [color, '#ffffff', wireCadColors[key]];
  }

  const templateLayer = core => 'PLAN_' + ({ '+': 'POS', '-': 'NEG' }[core] || core);
  for (const [core, color] of Object.entries(CabinetPlan.colors)) {
    const alias = { L1: 'L', L2: 'B', L3: 'C', '+': 'POS', '-': 'NEG' }[core] || core;
    palette[templateLayer(core)] = [color, '#ffffff', wireCadColors[alias]];
  }

  function sheet(width, height) {
    const shapes = [];
    return {
      width, height, shapes,
      line: (x, y, toX, toY, layer = 'FRAME') => shapes.push({ type: 'line', layer, x, y, toX, toY }),
      rect: (x, y, w, h, layer = 'FRAME') => shapes.push({ type: 'rect', layer, x, y, w, h }),
      text: (x, y, text, size = 13, layer = 'FRAME') => shapes.push({ type: 'text', layer, x, y, text, size })
    };
  }

  function schematic(result) {
    const drawing = sheet(650, result.battery ? 380 : 320);
    const { input, metrics } = result;
    const node = (x, y, width, label, value, layer) => {
      drawing.rect(x, y, width, 48, layer);
      drawing.text(x + 8, y + 19, label, 12, layer);
      drawing.text(x + 8, y + 36, value, 11, layer);
    };
    const { line, text } = drawing;
    const peY = drawing.height - 32;
    text(20, 26, 'SO DO MOT SOI - THAM KHAO', 16);
    node(20, 63, 120, 'DAN PV', input.mpptModules ? input.mpptModules.join('/') + ' tam' : input.modules + ' tam/string', 'PV');
    node(180, 63, 105, input.parallel > 1 ? 'FU-PV / QS-DC' : 'QS-DC', 'x' + input.usedMppts + ' kenh MPPT', 'PV');
    node(350, 63, 130, 'INVERTER', input.acKw + ' kW / ' + input.phase + ' pha', 'FRAME');
    node(515, 151, 110, 'DIEM DAU LUOI', input.voltage + ' VAC', 'AC');
    node(350, 151, 130, 'QF-AC', 'AC hoa luoi / Ib ' + metrics.acDesign + ' A', 'AC');
    line(140, 87, 180, 87, 'PV');
    line(285, 87, 350, 87, 'PV');
    line(415, 111, 415, 151, 'AC');
    line(480, 175, 515, 175, 'AC');

    node(235, 151, 92, 'SPD-DC', 'x' + input.usedMppts + ' vi tri', 'PV');
    line(305, 87, 305, 151, 'PV');
    node(515, 218, 110, 'SPD-AC', 'Dau song song', 'AC');
    line(497, 175, 497, 242, 'AC');
    line(497, 242, 515, 242, 'AC');
    line(305, 199, 305, peY, 'PE');
    line(570, 266, 570, peY, 'PE');
    line(235, peY, 600, peY, 'PE');
    text(20, peY + 4, 'PE / LIEN KET DANG THE', 11, 'PE');
    text(20, peY + 20, 'Kiem tra noi vo tu, vo inverter va khung PV tai cong trinh.', 10, 'PE');
    if (result.battery) {
      node(20, 218, 120, 'PIN DC / BMS', input.batMin + '-' + input.batMax + ' VDC', 'BAT');
      node(166, 218, 101, 'QF-BAT', input.batAmps + ' A lien tuc', 'BAT');
      line(140, 242, 166, 242, 'BAT');
      line(267, 242, 344, 242, 'BAT');
      line(344, 242, 344, 104, 'BAT');
      line(344, 104, 350, 104, 'BAT');
    }
    text(20, 130, 'Voc lanh: ' + metrics.vocCold + ' V / ' + metrics.strings + ' string', 11, 'PV');
    return drawing;
  }

  function atsSchematic(result) {
    const drawing = sheet(960, 470);
    if (!result.ats) return drawing;
    const { rect, line, text } = drawing;
    const names = result.input.phase === 3 ? ['L1', 'L2', 'L3', 'N'] : ['L', 'N'];
    text(22, 29, 'SO DO NGUYEN LY ATS ' + result.input.phase + ' PHA / ' + result.ats.poles + 'P', 18);
    const block = (x, y, w, h, title, detail) => {
      rect(x, y, w, h, 'AC');
      text(x + 9, y + 22, title, 13, 'AC');
      if (detail) text(x + 9, y + 40, detail, 10, 'AC');
    };
    block(23, 105, 99, 62, 'EVN', 'Nguon I');
    block(23, 265, 132, 64, 'BACKUP / EPS', 'Nguon II');
    block(278, 105, 135, 66, 'QF-EVN', 'Aptomat AC nguon I');
    block(278, 265, 135, 66, 'QF-EPS', 'Aptomat AC nguon II');
    block(508, 92, 164, 255, 'ATS I - 0 - II', 'Chuyen ho / co lien dong');
    block(750, 186, 88, 70, 'QF-LOAD', 'Nhanh tai');
    block(866, 186, 82, 70, 'TAI UU TIEN', result.ats.loadAmps + ' A');
    block(298, 45, 150, 47, 'QF-AC', 'Nhanh hoa luoi bien tan');
    block(726, 45, 208, 47, 'DEN BAO VI TRI ATS', 'I (do) / 0 (vang) / II (xanh)');
    names.forEach((name, pole) => {
      const step = pole * 10;
      const y1 = 122 + step, y2 = 281 + step, out = 204 + step;
      const tap = 173 + pole * 19;
      line(122, y1, 278, y1, 'AC');
      line(413, y1, 508, y1, 'AC');
      line(155, y2, 278, y2, 'AC');
      line(413, y2, 508, y2, 'AC');
      line(672, out, 750, out, 'AC');
      line(838, out, 866, out, 'AC');
      line(tap, y1, tap, 55 + step, 'AC');
      line(tap, 55 + step, 298, 55 + step, 'AC');
      rect(tap - 1.3, y1 - 1.3, 2.6, 2.6, 'AC');
      text(479, y1 - 2, name, 9, 'AC');
      text(479, y2 - 2, name, 9, 'AC');
      text(720, out - 2, name, 9, 'AC');
    });
    text(525, 174, 'I: EVN  /  II: EPS', 12, 'AC');
    text(525, 197, '0: tach hai nguon', 12, 'AC');
    text(525, 225, 'N chuyen cung ATS', 11, 'AC');
    text(525, 255, 'Khong ghep I va II', 11, 'AC');
    for (let x = 645; x < 726; x += 12) line(x, 69, Math.min(x + 6, 726), 69, 'FRAME');
    for (let y = 69; y < 92; y += 9) line(645, y, 645, Math.min(y + 5, 92), 'FRAME');
    line(580, 347, 580, 369, 'PE');
    line(448, 369, 721, 369, 'PE');
    text(722, 371, 'PE / NOI VO', 10, 'PE');
    text(24, 406, 'Khoi PV, BAT va SPD: xem ban so do mot soi.', 12);
    text(24, 428, 'Ky hieu cong logic. Chan ATS, trung tinh, RCD, bao ve va mach den xac minh theo model.', 11);
    text(24, 449, 'PE lien tuc, khong qua tiep diem chuyen nguon. Vi tri 0 co the lam gian doan tai.', 11, 'PE');
    return drawing;
  }

  function front(result, drawWires = false) {
    const layout = result.layout;
    const model = CabinetPlan.create(result);
    const placement = result.plan || { devices: {}, wires: {} };
    const drawing = sheet(layout.width + 50, layout.height + 70);
    const { rect, line, text } = drawing;
    const left = 25, top = 40, pitch = CabinetPlan.pitch;
    rect(left, top, layout.width, layout.height);
    text(left, 24, drawWires ? 'MAT TU - TUYEN DAY THAM KHAO' : 'MAT TU - BO TRI THAM KHAO', 16);
    rect(left + 8, top + 10, layout.width - 16, layout.height - 20);
    layout.rails.forEach((rail, index) => {
      const layer = { 'PV DC': 'PV', 'GRID AC': 'AC', 'ATS AC': 'AC', 'BAT DC': 'BAT', PE: 'PE' }[rail.group] || 'FRAME';
      const railBox = CabinetPlan.railBounds(model, index, placement);
      const y = top + railBox.y, railLeft = left + railBox.x;
      text(railLeft, y - 8, rail.group, 12, layer);
      rect(railLeft, y + CabinetPlan.railInset, railBox.w, railBox.h, layer);
      for (let i = 1; i < layout.capacity; i++) {
        const x = railLeft + i * pitch, bottom = y + CabinetPlan.railInset + railBox.h;
        line(x, bottom - 7, x, bottom, layer);
      }
    });
    if (drawWires) {
      for (const link of model.links) {
        const connected = link.cores.filter(core => CabinetPlan.connected(model, placement, link, core));
        if (!connected.length) continue;
        const { points, bend } = CabinetPlan.wire(model, placement, link);
        connected.forEach((core, index) => {
          const shift = (index - (connected.length - 1) / 2) * 3;
          for (let i = 1; i < points.length; i++) {
            const from = points[i - 1], to = points[i];
            line(left + from.x + shift, top + from.y + shift,
              left + to.x + shift, top + to.y + shift, templateLayer(core));
          }
        });
        if (connected.length !== link.cores.length) {
          text(left + bend.x, top + bend.y, 'THIEU ' + link.cores.filter(core => !connected.includes(core)).join('/'), 8, 'FRAME');
        }
      }
    }
    for (const device of model.devices) {
      if (!CabinetPlan.mounted(device, placement)) continue;
      const { x, y, w, h } = CabinetPlan.bounds(model, device, placement);
      const layer = { 'PV DC': 'PV', 'GRID AC': 'AC', 'ATS AC': 'AC', 'BAT DC': 'BAT', PE: 'PE' }[device.group];
      rect(left + x, top + y, w, h, layer);
      const code = w < 20 && device.label.startsWith('MCB DC') ? 'DC' : device.label;
      const size = Math.min(10, (w - 4) / (code.length * .85), h * .46);
      text(left + x + 2, top + y + h / 2, code, size, layer);
    }
    if (drawWires) {
      for (const [id, point] of Object.entries(model.virtual)) {
        if (!model.links.some(link => link.from === id || link.to === id)) continue;
        const label = { evn: 'EVN', grid: 'GRID INV', eps: 'BACKUP/EPS', load: 'TAI UU TIEN',
          inverter: 'PV INVERTER', array: 'DAN PV', battery: 'PIN DC', earth: 'PE' }[id];
        text(left + point.x - 18, top + point.y, label, 10);
      }
    }
    if (drawWires && placement.manualWires?.length) {
      const ports = new Map(CabinetPlan.ports(model, placement).map(port => [port.key, port]));
      for (const wire of placement.manualWires) {
        const points = CabinetPlan.manualPath(wire, ports);
        const layer = 'WIRE_' + wire.color;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1], b = points[i];
          line(left + a.x, top + a.y, left + b.x, top + b.y, layer);
        }
        if (points.length) {
          const point = points[1];
          text(left + point.x + 3, top + point.y - 3, wire.id.toUpperCase(), 8, layer);
        }
      }
    }
    text(left + 18, drawing.height - 12, layout.width + ' x ' + layout.height + ' x ' + layout.depth + ' mm', 13);
    return drawing;
  }

  function paint(canvas, drawing) {
    const scale = Math.min(2, 2300 / drawing.height);
    canvas.width = Math.ceil(drawing.width * scale);
    canvas.height = Math.ceil(drawing.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#e7f0ec';
    ctx.fillRect(0, 0, drawing.width, drawing.height);
    ctx.lineWidth = 1.2;
    for (const item of drawing.shapes) {
      const [ink, fill] = palette[item.layer];
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      if (item.type === 'rect') {
        ctx.fillStyle = fill;
        ctx.fillRect(item.x, item.y, item.w, item.h);
        ctx.strokeRect(item.x, item.y, item.w, item.h);
      } else if (item.type === 'line') {
        ctx.beginPath();
        ctx.moveTo(item.x, item.y);
        ctx.lineTo(item.toX, item.toY);
        ctx.stroke();
      } else {
        ctx.font = '700 ' + item.size + 'px system-ui';
        ctx.fillText(item.text, item.x, item.y);
      }
    }
  }

  function toDxf(drawings, preliminary) {
    const data = [];
    const tag = (...values) => data.push(...values);
    tag(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
    tag(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 5, '10', 100, 'AcDbSymbolTable', 70, Object.keys(palette).length + 1);
    let layerHandle = 17;
    const addLayer = (name, color) =>
      tag(0, 'LAYER', 5, (layerHandle++).toString(16), 330, '10', 100, 'AcDbSymbolTableRecord',
        100, 'AcDbLayerTableRecord', 2, name, 70, 0, 62, color, 6, 'CONTINUOUS');
    addLayer('0', 7);
    for (const [layer, colors] of Object.entries(palette)) addLayer(layer, colors[2]);
    tag(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    let offset = 0;
    const line = (layer, x, y, toX, toY) =>
      tag(0, 'LINE', 8, layer, 10, x + offset, 20, -y, 30, 0, 11, toX + offset, 21, -toY, 31, 0);
    const text = (layer, x, y, height, value) =>
      tag(0, 'TEXT', 8, layer, 10, x + offset, 20, -y, 30, 0, 40, height, 1, value);
    for (const drawing of drawings) {
      for (const item of drawing.shapes) {
        const { x, y, layer, w, h } = item;
        if (item.type === 'line') line(layer, x, y, item.toX, item.toY);
        else if (item.type === 'text') text(layer, x, y, item.size, item.text);
        else {
          line(layer, x, y, x + w, y);
          line(layer, x + w, y, x + w, y + h);
          line(layer, x + w, y + h, x, y + h);
          line(layer, x, y + h, x, y);
        }
      }
      text('FRAME', 20, drawing.height + 15, 10, preliminary ? 'CO LOI KIEM TRA - CAN RA SOAT' : 'BAN SO BO - CAN KY SU RA SOAT');
      offset += drawing.width + 60;
    }
    tag(0, 'ENDSEC', 0, 'EOF');
    return data.join('\r\n') + '\r\n';
  }

  function download(text, type, name) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saveDxf(result) {
    const sheets = [schematic(result), front(result), front(result, true)];
    if (result.ats) sheets.splice(1, 0, atsSchematic(result));
    download(toDxf(sheets, result.checks.some(item => item.level === 'error')),
      'application/dxf', 'tu-dien-solar.dxf');
  }

  function saveCsv(result) {
    const rows = [['Nhóm', 'Thiết bị / vật tư', 'Yêu cầu kỹ thuật sơ bộ', 'Số lượng', 'Đơn giá VND', 'Tạm tính VND']];
    for (const item of result.bom) rows.push([item.group, item.name, item.spec, item.quantity, item.price || '', item.price ? item.total : '']);
    for (const part of CabinetPlan.accessories(CabinetPlan.create(result), result.plan)) {
      rows.push([part.group, part.name, 'Thiết bị bổ sung · bề rộng tham chiếu ' + part.modules + ' môđun DIN', part.quantity, '', '']);
    }
    for (const item of CabinetPlan.deviceSpecRows(CabinetPlan.create(result), result.plan)) {
      rows.push([item.group, item.label + ' · ' + item.name, 'Thông số nhập tay · ' + item.text, '', '', '']);
    }
    const escape = value => {
      const text = String(value);
      return '"' + (/^[=+@\-\t\r]/.test(text) ? "'" : '') + text.replace(/"/g, '""') + '"';
    };
    download('\uFEFF' + rows.map(row => row.map(escape).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'vat-tu-tu-dien-solar.csv');
  }

  function saveDesign(record) {
    download(JSON.stringify(record, null, 2), 'application/json;charset=utf-8', 'phuong-an-' + record.id.slice(0, 8) + '.json');
  }

  window.CabinetDrawing = { schematic, atsSchematic, front, paint, saveCsv, saveDxf, saveDesign };
})();
