(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const between = (a, b, p) => {
    const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const projection = length ? ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length : 0;
    const ratio = Math.max(0, Math.min(1, projection));
    return { x: a.x + ratio * (b.x - a.x), y: a.y + ratio * (b.y - a.y) };
  };

  function mount({ model, getPlan, commit, draw, project, unproject, path, ctx, status }) {
    const fromSelect = $('cabinetManualFrom'), toSelect = $('cabinetManualTo');
    const color = $('cabinetManualColor'), wireSelect = $('cabinetManualWire');
    let selected = '';
    let start = '';
    let bends = [];
    let preview = null;
    let hovered = '';
    let insertion = false;
    let ports = new Map();
    let portPixels = [];

    color.replaceChildren(...Object.entries(CabinetPlan.manualColors).map(([key, [label]]) => new Option(label, key)));
    const wires = () => getPlan().manualWires || [];
    const chosen = () => wires().find(wire => wire.id === selected);
    const asScreen = point => project(point.x, point.y, 35);
    const asBoard = p => {
      const point = unproject(p, 35);
      return { x: Math.round(Math.max(10, Math.min(model.layout.width - 10, point.x))),
        y: Math.round(Math.max(10, Math.min(model.layout.height - 10, point.y))) };
    };

    function refresh() {
      ports = new Map(CabinetPlan.ports(model, getPlan()).map(port => [port.key, port]));
      const prior = [fromSelect.value, toSelect.value];
      [fromSelect, toSelect].forEach((select, index) => {
        select.replaceChildren(new Option(index ? 'Chọn đầu cuối' : 'Chọn đầu đầu tiên', ''),
          ...[...ports.values()].map(port => new Option(port.label, port.key)));
        select.value = ports.has(prior[index]) ? prior[index] : '';
      });
      if (start && !ports.has(start)) resetDraft();
      if (!chosen()) selected = '';
      wireSelect.replaceChildren(new Option('Chọn dây để chỉnh', ''), ...wires().map(wire => {
        const name = key => ports.get(key)?.label || key + ' (ngoài tủ)';
        return new Option(wire.id.toUpperCase() + ' · ' + name(wire.from) + ' → ' + name(wire.to), wire.id);
      }));
      wireSelect.value = selected;
      $('cabinetManualDelete').disabled = !chosen();
      $('cabinetManualBend').disabled = !chosen() || chosen().points.length >= CabinetPlan.maxBends;
      $('cabinetManualBend').setAttribute('aria-pressed', String(insertion));
      if (chosen()) color.value = chosen().color;
    }

    function resetDraft() {
      start = '';
      bends = [];
      preview = null;
      fromSelect.value = '';
      toSelect.value = '';
    }

    function begin(key) {
      start = key;
      fromSelect.value = key;
      bends = [];
      preview = null;
      selected = '';
      insertion = false;
      refresh();
      status.textContent = 'Chọn đầu cuối hoặc chạm mặt tủ để thêm điểm uốn.';
    }

    function connect(from, to) {
      if (!from || !to || from === to || !ports.has(from) || !ports.has(to)) {
        status.textContent = 'Chọn hai đầu đấu khác nhau.';
        return false;
      }
      if (wires().length >= CabinetPlan.maxManualWires) {
        status.textContent = 'Đã đủ ' + CabinetPlan.maxManualWires + ' dây trên mặt tủ.';
        return false;
      }
      const used = new Set(wires().map(wire => wire.id));
      let number = 1;
      while (used.has('m' + number)) number++;
      selected = 'm' + number;
      (getPlan().manualWires ||= []).push({
        id: selected, from, to, color: color.value, points: from === start ? bends : []
      });
      resetDraft();
      status.textContent = 'Đã nối ' + ports.get(from).label + ' → ' + ports.get(to).label + '.';
      commit();
      return true;
    }

    function nearestPort(p) {
      const nearest = portPixels.reduce((closest, port) =>
        !closest || distance(port, p) < distance(closest, p) ? port : closest, null);
      return nearest && distance(nearest, p) <= 15 ? nearest : null;
    }

    function nearestSegment(p, list) {
      let closest;
      for (const wire of list) {
        const points = CabinetPlan.manualPath(wire, ports).map(asScreen);
        for (let i = 1; i < points.length; i++) {
          const middle = between(points[i - 1], points[i], p);
          const length = distance(middle, p);
          if (length < 18 && (!closest || length < closest.length)) closest = { wire, i, middle, length };
        }
      }
      return closest;
    }

    function addDraftBend(p) {
      if (bends.length >= CabinetPlan.maxBends) {
        status.textContent = 'Đã đủ ' + CabinetPlan.maxBends + ' điểm uốn. Chọn đầu cuối để hoàn tất.';
        return;
      }
      bends.push(asBoard(p));
      status.textContent = bends.length + ' điểm uốn · chạm đầu cuối để hoàn tất.';
    }

    function press(p) {
      const wire = chosen();
      if (insertion && wire) {
        const hit = nearestSegment(p, [wire]);
        if (!hit) {
          status.textContent = 'Chạm lên dây đang chọn để chèn điểm uốn.';
          return { kind: 'handled' };
        }
        wire.points.splice(hit.i - 1, 0, asBoard(hit.middle));
        insertion = false;
        commit();
        return { kind: 'handled' };
      }
      const port = nearestPort(p);
      if (port) {
        if (start && port.key !== start) {
          connect(start, port.key);
          return { kind: 'handled' };
        }
        if (!start) begin(port.key);
        draw();
        return { kind: 'port' };
      }
      if (start) {
        addDraftBend(p);
        draw();
        return { kind: 'handled' };
      }
      const bend = wire?.points.findIndex(point => distance(asScreen(point), p) <= 16) ?? -1;
      if (bend >= 0) return { kind: 'bend', index: bend, point: wire.points[bend] };
      const hit = nearestSegment(p, wires());
      if (hit) {
        selected = hit.wire.id;
        refresh();
        status.textContent = 'Đã chọn dây ' + selected.toUpperCase() + '.';
        draw();
        return { kind: 'handled' };
      }
      return null;
    }

    function move(action, p) {
      if (action.kind === 'port') preview = p;
      if (action.kind === 'bend' && chosen()) chosen().points[action.index] = asBoard(p);
      draw();
    }

    function hover(p) {
      const next = p ? nearestPort(p)?.key || '' : '';
      if (!start && hovered === next) return;
      hovered = next;
      preview = start ? p : null;
      draw();
    }

    function release(action, p, cancelled) {
      preview = null;
      if (action.kind === 'port') {
        const target = !cancelled && nearestPort(p);
        if (target && target.key !== start && connect(start, target.key)) return;
      } else if (action.kind === 'bend' && chosen()) {
        if (cancelled) chosen().points[action.index] = action.point;
        else { commit(); return; }
      }
      draw();
    }

    function render(active, emphasis) {
      for (const wire of wires()) {
        const points = CabinetPlan.manualPath(wire, ports).map(asScreen);
        if (points.length < 2) continue;
        const focused = active && wire.id === selected || emphasis === 'manual:' + wire.id;
        ctx.globalAlpha = emphasis && !focused ? .24 : 1;
        path(points, '#ffffff', focused ? 8 : 6);
        path(points, CabinetPlan.manualColors[wire.color][1], focused ? 5 : 3.5);
        if (focused) for (const point of wire.points.map(asScreen)) dot(point, '#106855', 7);
      }
      ctx.globalAlpha = 1;
      if (!active) return;
      portPixels = [...ports.values()].map(port => ({ key: port.key, ...asScreen(port) }));
      for (const p of portPixels) {
        const marked = start === p.key || hovered === p.key;
        dot(p, marked ? '#efac22' : '#127e73', marked ? 7 : 3.7);
      }
      if (start && ports.has(start)) {
        const points = [ports.get(start), ...bends].map(asScreen);
        if (preview) points.push(preview);
        if (points.length > 1) {
          ctx.setLineDash([7, 4]);
          path(points, CabinetPlan.manualColors[color.value][1], 4);
          ctx.setLineDash([]);
        }
        for (const p of bends.map(asScreen)) dot(p, '#efac22', 5);
      }
      const tip = portPixels.find(point => point.key === hovered);
      if (tip) {
        const name = ports.get(tip.key).label;
        ctx.font = '700 13px system-ui';
        ctx.textAlign = 'start';
        ctx.textBaseline = 'middle';
        const w = ctx.measureText(name).width + 14;
        const x = Math.min(ctx.canvas.width - w - 5, Math.max(5, tip.x + 9));
        const y = tip.y > 30 ? tip.y - 26 : tip.y + 10;
        ctx.fillStyle = '#143a34';
        ctx.fillRect(x, y, w, 22);
        ctx.fillStyle = '#fff';
        ctx.fillText(name, x + 7, y + 11);
      }
    }

    function dot(p, fill, r) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#f7ffff';
      ctx.stroke();
    }

    fromSelect.onchange = () => {
      if (fromSelect.value) begin(fromSelect.value);
      else resetDraft();
      draw();
    };
    $('cabinetManualConnect').onclick = () => connect(fromSelect.value, toSelect.value);
    $('cabinetManualCancel').onclick = () => {
      resetDraft();
      insertion = false;
      refresh();
      draw();
    };
    wireSelect.onchange = () => {
      selected = wireSelect.value;
      resetDraft();
      insertion = false;
      refresh();
      draw();
    };
    $('cabinetManualBend').onclick = () => {
      if (!chosen()) return;
      insertion = !insertion;
      status.textContent = insertion ? 'Chạm lên dây đang chọn để thêm điểm uốn.' : 'Đã thoát chế độ thêm điểm uốn.';
      refresh();
      draw();
    };
    $('cabinetManualDelete').onclick = () => {
      if (!chosen()) return;
      getPlan().manualWires = wires().filter(wire => wire.id !== selected);
      selected = '';
      insertion = false;
      status.textContent = 'Đã xóa dây. Có thể hoàn tác.';
      commit();
    };
    color.onchange = () => {
      if (chosen()) { chosen().color = color.value; commit(); }
      else draw();
    };
    return { press, move, hover, release, refresh, resetDraft, render };
  }

  window.CabinetFreeWiring = { mount };
})();
