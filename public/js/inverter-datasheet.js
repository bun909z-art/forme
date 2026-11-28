(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./solar-inverters'));
  else root.InverterDatasheet = factory(root.SolarInverters);
})(globalThis, function (Inverters) {
  'use strict';

  function fold(text) {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
      .replace(/[‐‑‒–—−]/g, '-').replace(/\s+/g, ' ').trim();
  }

  function pdfRows(items, page) {
    const lines = [];
    const parts = items.filter(item => typeof item.str === 'string' && item.str.trim() && item.transform)
      .map(item => ({ text: item.str.trim(), x: item.transform[4], y: item.transform[5], width: item.width || 0 }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    for (const part of parts) {
      const last = lines.at(-1);
      if (!last || last.y - part.y > 2.3) lines.push({ y: part.y, page, parts: [part] });
      else last.parts.push(part);
    }
    return lines.map(line => {
      const cells = [];
      for (const part of line.parts.sort((a, b) => a.x - b.x)) {
        const prev = cells.at(-1);
        if (prev && part.x - prev.right < 5) {
          prev.text += ' ' + part.text;
          prev.right = Math.max(prev.right, part.x + part.width);
        } else cells.push({ text: part.text, left: part.x, right: part.x + part.width });
      }
      return { page, cells: cells.map(cell => ({ ...cell, x: (cell.left + cell.right) / 2 })) };
    });
  }

  function textRows(text) {
    return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      .map(line => ({ page: 1, cells: line.split(/\t+| {3,}/).map((text, index) => ({ text: text.trim(), x: index * 100 })) }));
  }

  function models(rows) {
    for (const [index, row] of rows.entries()) {
      const columns = row.cells.filter(cell => /^(?=[a-z\d._-]*[a-z])(?=[a-z\d._-]*\d)[a-z\d][a-z\d._-]{4,}(?:\s+-[a-z\d-]+)?$/i.test(cell.text)
        && !/^(?:1phase|3phase|5years|10years|ip\d+)$/i.test(cell.text));
      if (columns.length < 2 && !/^model(?:\s+(?:name|number))?$/i.test(row.cells[0]?.text || '')) continue;
      if (!columns.length) continue;
      const next = rows[index + 1];
      const suffixRow = /^(?:model|technical specifications?)$/i.test(next?.cells[0]?.text || '') ? rows[index + 2] : next;
      return columns.map(cell => {
        const suffix = suffixRow?.page === row.page && suffixRow.cells.find(item => /^-[A-Z0-9-]{3,}$/i.test(item.text) &&
          Math.abs(item.x - cell.x) < 14);
        return { name: [cell.text, suffix?.text].filter(Boolean).join('').replace(/\s+(-)/g, '$1'), x: cell.x, page: row.page };
      });
    }
    const line = rows.find(row => /^(?:model(?:\s+(?:name|number))?|ma model)\s*:/i.test(fold(row.cells.map(cell => cell.text).join(' '))));
    if (!line) return [];
    const name = line.cells.map(cell => cell.text).join(' ').replace(/^[^:]+:\s*/, '').trim();
    return name ? [{ name, x: 0, page: line.page }] : [];
  }

  const rules = [
    { keys: ['powerKw'], label: /^(?:rated|nominal)\s+(?:ac\s+)?(?:input\s*\/\s*output\s+|output\s+)?(?:ac\s+)?(?:active\s+)?power\b|^cong suat (?:ac |dau ra ac )?(?:dinh muc|danh dinh)/, power: true },
    { keys: ['pvMaxKw'], label: /^(?:max(?:imum)?\.?\s+(?:(?:pv|dc)\s+(?:input\s+)?|input\s+(?:pv|dc)\s+)power)|^cong suat (?:pv|dc) (?:dau vao )?toi da/, power: true },
    { keys: ['dcMax'], label: /^(?:max(?:imum)?\.?\s+(?:(?:pv|dc)\s+(?:input\s+)?|input\s+(?:(?:pv|dc)\s+)?)voltage)|^dien ap (?:pv|dc) (?:dau vao )?toi da/ },
    { keys: ['start'], label: /^(?:pv\s+)?start[ -]?up (?:pv )?voltage\b|^dien ap khoi dong/ },
    { keys: ['mpptMin', 'mpptMax'], label: /^(?:mppt|mpp)(?: operating)? voltage (?:range|window)|^operating mppt voltage range|^operating voltage range\s*\(mppt\)|^dai dien ap (?:lam viec )?mppt/ },
    { keys: ['mpptMin', 'mpptMax'], label: /^operating voltage range\b/, section: 'pv' },
    { keys: ['mpptAmps'], label: /^(?:max(?:imum)?\.?\s+)(?:operating\s+)?(?:(?:pv|dc)\s+)?input current(?:\s+per\s+(?:mppt|mpp tracker))?\b|^dong (?:lam viec |dau vao )?(?:pv |dc )?toi da moi mppt/, equal: true },
    { keys: ['mpptIsc'], label: /^(?:max(?:imum)?\.?\s+)(?:(?:pv|dc)\s+)?(?:input\s+)?short[ -]?circuit current\b|^dong ngan mach (?:pv |dc )?(?:toi da )?moi mppt/, equal: true },
    { keys: ['mppts', 'parallelMax'], label: /^(?:no\.?\s+of\s+mpp trackers?\s*\/\s*no\.?\s+of\s+strings?\s+(?:per\s+)?mpp tracker)|^(?:mppt|mpp) trackers?\s*\/\s*(?:strings?|inputs?) (?:per )?(?:mppt|tracker)/, tracker: true },
    { keys: ['mppts'], label: /^(?:(?:no\.?|number)\s+of\s+mpp(?:t)? trackers?|(?:no\.?|number)\s+of\s+mppts?)\b|^so (?:bo |kenh )?mppt/ },
    { keys: ['parallelMax'], label: /^(?:number of |no\.? of )?strings? (?:per |mpp )?(?:mppt|mpp tracker|tracker)\b|^so string (?:toi da )?moi mppt/, equal: true },
    { keys: ['parallelMax'], label: /^max(?:imum)?\.? input number per (?:mpp tracker|mppt)\b/, equal: true },
    { keys: ['voltage'], label: /^(?:rated|nominal)\s+(?:ac\s+)?(?:input\s*\/\s*output|ac output|grid|output)\s+voltage(?:\s*\/\s*range)?|^dien ap (?:luoi|ac) (?:dinh muc|danh dinh)/, nominal: true },
    { keys: ['acMax'], label: /^(?:max(?:imum)?\.?\s+)(?:continuous\s+)?ac\s+(?:input\s*\/\s*output|output)\s+current\b|^dong ac (?:lien tuc )?toi da/, maximum: true },
    { keys: ['acMax'], label: /^max(?:imum)?\.? (?:continuous )?output current\b/, section: 'grid', maximum: true },
    { keys: ['atsEpsKw'], label: /^(?:rated|continuous|nominal)\s+(?:backup|eps|off[ -]?grid)\s+(?:output\s+)?(?:active\s+)?power\b|^(?:backup|eps) (?:rated|nominal|continuous) (?:output )?power\b|^cong suat (?:backup|eps) lien tuc/, power: true },
    { keys: ['atsEpsAmps'], label: /^(?:max(?:imum)?\.?\s+)?(?:continuous|rated)\s+(?:backup|eps|off[ -]?grid)\s+(?:output\s+)?current\b|^dong (?:backup|eps) lien tuc/ },
    { keys: ['batMin', 'batMax'], label: /^battery (?:input |operating )?voltage range\b|^dai dien ap pin/ },
    { keys: ['batMin', 'batMax'], label: /^operating voltage range\b/, section: 'battery' },
    { keys: ['chargeAmps'], label: /^(?:max(?:imum)?\.?\s+)(?:battery\s+)?charg(?:ing|e) current\b|^dong sac (?:pin )?toi da/ },
    { keys: ['dischargeAmps'], label: /^(?:max(?:imum)?\.?\s+)(?:battery\s+)?discharg(?:ing|e) current\b|^dong xa (?:pin )?toi da/ },
    { keys: ['efficiency'], label: /^(?:euro(?:pean)?(?: weighted)?|weighted) efficiency\b|^hieu suat chau au/ }
  ];

  function numbers(text) {
    return [...text.matchAll(/(?:\d{1,3}(?:[,. ]\d{3})+|\d+(?:[.,]\d+)?)/g)].map(match => {
      const n = match[0];
      if (/^[1-9]\d{0,2}(?:[,. ]\d{3})+$/.test(n)) return Number(n.replace(/\D/g, ''));
      return Number(n.replace(',', '.'));
    });
  }

  function decode(rule, text, unit) {
    text = text.replace(/[\u00a0\u202f]/g, ' ');
    const nums = numbers(text);
    if (rule.tracker) {
      if (!/\d\s*\/\s*\d/.test(text) || nums.length < 2) return [];
      return [nums[0], nums.slice(1).every(value => value === nums[1]) ? nums[1] : undefined];
    }
    if (rule.keys.length === 2) return nums.length === 2 && nums[0] < nums[1] ? nums : [];
    if (rule.equal) return nums.length && nums.every(value => value === nums[0]) ? [nums[0]] : [];
    if (rule.maximum) return nums.length && nums.length <= 2 ? [Math.max(...nums)] : [];
    if (rule.nominal) {
      const voltages = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*V(?:AC)?\b/gi)].map(match => numbers(match[1])[0]);
      if (new Set(voltages).size > 1) return [];
      const match = text.match(/^\s*(\d+(?:[.,]\d+)?)\s*(?:V(?:AC)?\b)?/i);
      return match && !/^\s*[-/]/.test(text.slice(match[0].length)) ? numbers(match[1]) : [];
    }
    if (nums.length !== 1) return [];
    if (rule.power) {
      if (/\b(?:va|kva)\b/i.test(unit + ' ' + text)) return [];
      if (/\bkwp?\b/i.test(unit) || /kwp?\b/i.test(text)) return nums;
      if (/\bwp?\b/i.test(unit) || /\d\s*wp?\b/i.test(text)) return [nums[0] / 1000];
      return [];
    }
    return nums;
  }

  function parse(rows, index = 0) {
    const variants = models(rows);
    const selected = variants[index];
    const columns = variants.length > 1 ? variants : [];
    const choices = new Map();
    const prominent = new Set();
    let section = '', sectionPage;
    const rulesByName = new Map([['powerKw', ['powerKw', '', .1, 200]], ...Inverters.fields.map(field => [field[0], field])]);
    const note = (key, value, row) => {
      const [, , min, max, integer] = rulesByName.get(key);
      if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) return;
      if (!choices.has(key)) choices.set(key, new Map());
      choices.get(key).set(value, row.page);
    };
    rows.forEach((row, at) => {
      const cells = row.cells;
      if (!cells.length) return;
      const full = fold(cells.map(cell => cell.text).join(' '));
      if (/\b(?:(?:single|one)[ -]phase|mot pha|1 pha)\b|^grid connection form\s+l\s*\+\s*n\s*\+\s*pe\b/.test(full)) prominent.add(1);
      if (/\b(?:three[ -]phase|ba pha|3 pha)\b|^grid connection form\s+3l\b/.test(full)) prominent.add(3);
      let label = fold(cells[0].text);
      if (sectionPage !== row.page) { section = ''; sectionPage = row.page; }
      if (/^(?:input \(pv\)|pv string input data|pv input data)$/.test(label)) section = 'pv';
      else if (/^(?:input \((?:dc )?battery\)|battery input data)$/.test(label)) section = 'battery';
      else if (/^(?:output \(on[ -]?grid\)|ac input\/output data)$/.test(label)) section = 'grid';
      else if (/^(?:output \(off[ -]?grid\)|efficiency|protection feature|general specification)$/.test(label)) section = '';
      let rowValues = cells.slice(1);
      let rule = rules.find(rule => (!rule.section || section === rule.section) && rule.label.test(label));
      if (/mpp trackers?\s*\/$/.test(label)) {
        const next = rows[at + 1];
        const valueBetween = next?.page === row.page && next.cells.every(cell => /^\d+\s*\//.test(cell.text));
        const tail = valueBetween ? rows[at + 2] : next;
        if (tail?.page === row.page && /^no\.? of strings?/.test(fold(tail.cells[0].text))) {
          label += ' ' + fold(tail.cells[0].text);
          if (!rowValues.length) rowValues = valueBetween ? next.cells : tail.cells.slice(1);
          rule = rules.find(item => item.tracker && item.label.test(label)) || rule;
        }
      }
      if (!rule) return;
      let value;
      const fromLabel = label.slice(label.match(rule.label)?.[0].length || label.length)
        .replace(/^\s*\([^)]*\)\s*/, '').replace(/^\s*[:=]\s*/, '').trim();
      if (!rowValues.length && fromLabel && /^\d/.test(fromLabel)) value = fromLabel;
      else if (!columns.length) value = rowValues.map(cell => cell.text).join(' ');
      else if (rowValues.length === 1) {
        const cell = rowValues[0];
        const middle = (columns[0].x + columns.at(-1).x) / 2;
        const spacing = (columns.at(-1).x - columns[0].x) / (columns.length - 1);
        if (!rule.power && !['acMax', 'chargeAmps', 'dischargeAmps', 'atsEpsAmps'].includes(rule.keys[0]) &&
            Math.abs(cell.x - middle) < spacing * .37) value = cell.text;
        // An isolated cell in an individual variant is only read for that variant.
        else if (selected && Math.abs(cell.x - selected.x) < spacing * .46) value = cell.text;
      } else if (selected) {
        const nearest = cell => columns.reduce((best, col) =>
          Math.abs(cell.x - col.x) < Math.abs(cell.x - best.x) ? col : best);
        value = rowValues.filter(cell => nearest(cell) === selected).map(cell => cell.text).join(' ');
      }
      if (value) decode(rule, value, label).forEach((v, i) => note(rule.keys[i], v, row));
    });

    const technical = {}, evidence = {};
    let powerKw;
    for (const [key, matches] of choices) {
      if (matches.size !== 1) continue;
      const [value, page] = matches.entries().next().value;
      if (key === 'powerKw') powerKw = value;
      else technical[key] = value;
      evidence[key] = page;
    }
    return { name: selected?.name || '', phase: prominent.size === 1 ? [...prominent][0] : 0, powerKw, technical, evidence, variants };
  }

  return { pdfRows, textRows, models, parse };
});
