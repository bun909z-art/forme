(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./cabinet-plan'));
  else root.CabinetRouting = factory(root.CabinetPlan);
})(globalThis, function (Plan) {
  'use strict';

  const step = 10;
  const clearance = 5;
  const margin = 10;
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const same = (a, b) => a.x === b.x && a.y === b.y;
  const coordinate = (n, max) => Math.max(margin, Math.min(max - margin, n));

  function crosses(a, b, rect) {
    if (a.x === b.x) return a.x > rect.x && a.x < rect.x + rect.w &&
      Math.max(a.y, b.y) > rect.y && Math.min(a.y, b.y) < rect.y + rect.h;
    return a.y > rect.y && a.y < rect.y + rect.h &&
      Math.max(a.x, b.x) > rect.x && Math.min(a.x, b.x) < rect.x + rect.w;
  }

  function simplify(points) {
    const clean = [];
    for (const point of points) {
      const prev = clean.at(-1), before = clean.at(-2);
      if (prev && same(prev, point)) continue;
      if (before && ((before.x === prev.x && prev.x === point.x && (prev.y - before.y) * (point.y - prev.y) >= 0) ||
          (before.y === prev.y && prev.y === point.y && (prev.x - before.x) * (point.x - prev.x) >= 0))) clean.pop();
      clean.push({ x: point.x, y: point.y });
    }
    return clean;
  }

  function push(heap, item) {
    let at = heap.length;
    heap.push(item);
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (heap[parent].priority <= item.priority) break;
      heap[at] = heap[parent];
      at = parent;
    }
    heap[at] = item;
  }

  function pop(heap) {
    const first = heap[0], last = heap.pop();
    if (!heap.length) return first;
    let at = 0;
    while (at * 2 + 1 < heap.length) {
      let child = at * 2 + 1;
      if (child + 1 < heap.length && heap[child + 1].priority < heap[child].priority) child++;
      if (heap[child].priority >= last.priority) break;
      heap[at] = heap[child];
      at = child;
    }
    heap[at] = last;
    return first;
  }

  function gridFor(model, plan) {
    const { width, height } = model.layout;
    const cols = Math.floor((width - 2 * margin) / step) + 1;
    const rows = Math.floor((height - 2 * margin) / step) + 1;
    const boxes = model.devices.filter(part => Plan.mounted(part, plan)).map(part => {
      const { x, y, w, h } = Plan.bounds(model, part, plan);
      return { id: part.id, x: x - clearance, y: y - clearance, w: w + 2 * clearance, h: h + 2 * clearance };
    });
    const byId = new Map(boxes.map(box => [box.id, box]));
    const at = (x, y) => y * cols + x;
    const point = cell => ({ x: margin + cell % cols * step, y: margin + Math.floor(cell / cols) * step });
    const grid = new Uint8Array(cols * rows);
    for (const box of boxes) {
      const x0 = Math.max(0, Math.floor((box.x - margin) / step));
      const x1 = Math.min(cols - 1, Math.ceil((box.x + box.w - margin) / step));
      const y0 = Math.max(0, Math.floor((box.y - margin) / step));
      const y1 = Math.min(rows - 1, Math.ceil((box.y + box.h - margin) / step));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const p = point(at(x, y));
        dirs.forEach(([dx, dy], dir) => {
          const q = { x: p.x + dx * step, y: p.y + dy * step };
          if (crosses(p, q, box)) grid[at(x, y)] |= 1 << dir;
        });
      }
    }

    function gateways(endpoint) {
      const box = byId.get(endpoint.device);
      const direction = box ? (endpoint.y <= box.y + box.h / 2 ? -1 : 1) : endpoint.y < height / 2 ? 1 : -1;
      const exit = { x: endpoint.x, y: coordinate(endpoint.y + (clearance + 3) * direction, height) };
      if (boxes.some(obstacle => obstacle !== box && crosses(endpoint, exit, obstacle))) return [];
      const gx = Math.round((exit.x - margin) / step), gy = Math.round((exit.y - margin) / step);
      const result = [];
      for (let y = gy - 2; y <= gy + 2; y++) for (let x = gx - 2; x <= gx + 2; x++) {
        if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
        const cell = at(x, y), p = point(cell);
        if (box && (p.y - exit.y) * direction < 0) continue;
        const elbow = { x: exit.x, y: p.y };
        if (boxes.some(obstacle => crosses(exit, elbow, obstacle) || crosses(elbow, p, obstacle))) continue;
        result.push({ cell, p, tail: [endpoint, exit, elbow, p], cost: distance(endpoint, exit) + distance(exit, p) });
      }
      return result.sort((a, b) => a.cost - b.cost).slice(0, 8);
    }

    return { cols, rows, at, point, grid, gateways };
  }

  function route(board, from, to, used) {
    const starts = board.gateways(from), goals = board.gateways(to);
    if (!starts.length || !goals.length) return null;
    const goalMap = new Map(goals.map(goal => [goal.cell, goal]));
    const estimate = p => Math.min(...goals.map(goal => distance(p, goal.p) + goal.cost));
    const entries = new Map();
    const queue = [];
    for (const start of starts) {
      const id = start.cell * 5 + 4;
      const row = { id, cell: start.cell, dir: 4, parent: null, start, cost: start.cost, priority: start.cost + estimate(start.p) };
      entries.set(id, row);
      push(queue, row);
    }

    let best;
    while (queue.length) {
      const item = pop(queue);
      if (entries.get(item.id) !== item) continue;
      if (best && item.priority >= best.cost) break;
      const goal = goalMap.get(item.cell);
      if (goal && (!best || item.cost + goal.cost < best.cost)) best = { item, goal, cost: item.cost + goal.cost };
      const x = item.cell % board.cols, y = Math.floor(item.cell / board.cols);
      dirs.forEach(([dx, dy], dir) => {
        if (board.grid[item.cell] & (1 << dir)) return;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= board.cols || ny < 0 || ny >= board.rows) return;
        const cell = board.at(nx, ny), id = cell * 5 + dir;
        const edge = Math.min(item.cell, cell) * 2 + (dx ? 0 : 1);
        const turn = item.dir !== 4 && item.dir !== dir ? 22 : 0;
        const congestion = Math.min((used.get(edge) || 0) * 5, 30);
        const cost = item.cost + step + turn + congestion;
        if ((entries.get(id)?.cost ?? Infinity) <= cost) return;
        const row = { id, cell, dir, parent: item, edge, start: item.start, cost, priority: cost + estimate(board.point(cell)) };
        entries.set(id, row);
        push(queue, row);
      });
    }
    if (!best) return null;
    const middle = [], edges = [];
    for (let item = best.item; item; item = item.parent) {
      middle.push(board.point(item.cell));
      if (item.edge !== undefined) edges.push(item.edge);
    }
    const path = simplify([...best.item.start.tail, ...middle.reverse(), ...best.goal.tail.slice().reverse()]);
    return { points: path.slice(1, -1), edges };
  }

  function arrange(model, plan) {
    const board = gridFor(model, plan);
    const ports = new Map(Plan.ports(model, plan).map(port => [port.key, port]));
    const used = new Map();
    const entries = [];
    for (const link of model.links) {
      if (!link.cores.some(core => Plan.connected(model, plan, link, core))) continue;
      const [from, to] = Plan.endpoints(model, plan, link);
      entries.push({ id: link.id, from: { ...from, device: link.from }, to: { ...to, device: link.to } });
    }
    for (const wire of plan.manualWires || []) {
      const from = ports.get(wire.from), to = ports.get(wire.to);
      if (from && to) entries.push({ id: wire.id, manual: true, from, to });
    }
    entries.sort((a, b) => distance(b.from, b.to) - distance(a.from, a.to));
    const routes = {}, manualRoutes = {}, failed = [];
    for (const entry of entries) {
      const answer = route(board, entry.from, entry.to, used);
      if (!answer || answer.points.length > (entry.manual ? Plan.maxBends : Plan.maxRoutePoints)) {
        failed.push(entry.id);
        continue;
      }
      (entry.manual ? manualRoutes : routes)[entry.id] = answer.points;
      for (const edge of answer.edges) used.set(edge, (used.get(edge) || 0) + 1);
    }
    return { routes, manualRoutes, failed, count: entries.length - failed.length };
  }

  return { arrange };
});
