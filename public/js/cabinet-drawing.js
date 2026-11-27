(function () {
  'use strict';

  const palette = {
    FRAME: ['#19362e', '#f7fbf8', 7],
    PV: ['#915319', '#ffebc4', 30],
    AC: ['#1c5378', '#daeefa', 5],
    BAT: ['#5f4882', '#eae2f4', 6],
    PE: ['#236143', '#d7ede2', 3]
  };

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
    node(20, 63, 120, 'DAN PV', input.modules + ' tam/string', 'PV');
    node(180, 63, 105, input.parallel > 1 ? 'FU-PV / QS-DC' : 'QS-DC', 'x' + input.usedMppts + ' kenh MPPT', 'PV');
    node(350, 63, 130, 'INVERTER', input.acKw + ' kW / ' + input.phase + ' pha', 'FRAME');
    node(515, 151, 110, 'DIEM DAU LUOI', input.voltage + ' VAC', 'AC');
    node(350, 151, 130, 'QF-AC', 'Ib ' + metrics.acDesign + ' A', 'AC');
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

  function front(layout) {
    const drawing = sheet(layout.width + 50, layout.height + 70);
    const { rect, line, text } = drawing;
    const left = 25, top = 40, railLeft = 58, pitch = 17.5;
    rect(left, top, layout.width, layout.height);
    text(left, 24, 'MAT TU - BO TRI THAM KHAO', 16);
    rect(left + 16, top + 17, layout.width - 32, layout.height - 34);
    layout.rails.forEach((rail, index) => {
      const layer = { 'PV DC': 'PV', 'GRID AC': 'AC', 'BAT DC': 'BAT', PE: 'PE' }[rail.group] || 'FRAME';
      const y = top + 54 + index * 115;
      text(railLeft, y, rail.group, 13, layer);
      rect(railLeft, y + 15, layout.capacity * pitch, 55, layer);
      for (let i = 1; i < layout.capacity; i++) line(railLeft + i * pitch, y + 60, railLeft + i * pitch, y + 70, layer);
      for (const device of rail.devices) {
        const x = railLeft + device.start * pitch;
        rect(x, y + 16, device.modules * pitch - 1, 42, layer);
        const label = device.modules <= 2 ? device.label.split('-')[0] : device.label;
        text(x + 2, y + 41, label, device.modules === 1 ? 6 : 10, layer);
      }
      text(railLeft + layout.capacity * pitch + 7, y + 48, rail.used + '/' + layout.capacity, 10, layer);
    });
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
    download(toDxf([schematic(result), front(result.layout)], result.checks.some(item => item.level === 'error')),
      'application/dxf', 'tu-dien-solar.dxf');
  }

  function saveCsv(result) {
    const rows = [['Nhóm', 'Linh kiện', 'Yêu cầu sơ bộ', 'Số lượng', 'Đơn giá VND', 'Tạm tính VND']];
    for (const item of result.bom) rows.push([item.group, item.name, item.spec, item.quantity, item.price || '', item.price ? item.total : '']);
    const escape = value => {
      const text = String(value);
      return '"' + (/^[=+@\-\t\r]/.test(text) ? "'" : '') + text.replace(/"/g, '""') + '"';
    };
    download('\uFEFF' + rows.map(row => row.map(escape).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'vat-tu-tu-dien-solar.csv');
  }

  function saveDesign(record) {
    download(JSON.stringify(record, null, 2), 'application/json;charset=utf-8', 'phuong-an-' + record.id.slice(0, 8) + '.json');
  }

  window.CabinetDrawing = { schematic, front, paint, saveCsv, saveDxf, saveDesign };
})();
