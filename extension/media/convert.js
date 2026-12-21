// Перевод между записью схемы (названия, типы словами) и внутренним видом канваса
// (идентификаторы, координаты). Работает и в окне канваса, и в тестах под Node.
(function (root) {
  const NW = 188, NH = 54;
  const KN = { 'человек': 'actor', 'внешний сервис': 'ext', 'участок': 'place', 'шлюз': 'gate', 'prod': 'prod', 'состояние': 'state' };
  const GN = { 'территория': 'zone', 'участок': 'area', 'шлюз': 'gate', 'prod': 'prod', 'план': 'future' };
  const CN = { 'поток': '', 'успех': 'ok', 'отказ': 'no', 'важное': 'acc' };
  const inv = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k]));
  const KNi = inv(KN), GNi = inv(GN), CNi = inv(CN);
  const SHAPE = { 'угловая': 'o', 'плавная': 'c' }, SHAPEi = inv(SHAPE);
  const edgeKey = (from, to) => from + ' → ' + to;

  /** Запись схемы + раскладка → внутренний вид канваса. Чему не хватило координат, раскладывается само. */
  function toInternal(model, layout) {
    const L = { nodes: {}, groups: {}, edges: {}, icons: {}, ...(layout || {}) };
    const items = model.items.map((i) => {
      const o = { id: i.name, t: i.name, p: i.parent || null };
      if (i.group) { o.g = 1; o.gk = GN[i.kind] || 'area'; } else { o.k = KN[i.kind] || 'place'; o.s = i.sub || ''; if (L.icons[i.name]) o.ic = L.icons[i.name]; }
      if (i.note) o.n = i.note;
      if (i.inside) o.dive = i.inside;
      if (i.text) o.text = i.text;
      return o;
    });
    const seen = {};
    const edges = model.edges.map((e) => {
      const base = e.from + '>' + e.to;
      seen[base] = (seen[base] || 0) + 1;
      const o = { id: seen[base] > 1 ? base + '#' + seen[base] : base, f: e.from, t: e.to, l: e.label || '' };
      if (CN[e.kind]) o.c = CN[e.kind];
      if (e.dir === '—') o.und = 1;
      if (e.dir === '↔') o.bi = 1;
      if (e.note) o.n = e.note;
      if (e.text) o.text = e.text;
      const g = seen[base] === 1 && L.edges[edgeKey(e.from, e.to)];
      if (g) {
        if (g.from) o.fa = g.from;
        if (g.to) o.ta = g.to;
        if (g.fromAt != null) o.fo = g.fromAt;
        if (g.toAt != null) o.to = g.toAt;
        if (Array.isArray(g.bends) && g.bends.length) o.pts = g.bends.map(([x, y]) => ({ x, y }));
        if (SHAPE[g.shape]) o.sh = SHAPE[g.shape];
      }
      return o;
    });
    place(items, edges, L, model.runs);
    return { items, edges, runs: (model.runs || []).map((r) => ({ t: r.title, seq: r.seq.slice() })) };
  }

  const rectOf = (i) => (i.g ? { x: i.x, y: i.y, w: i.w, h: i.h } : { x: i.x, y: i.y, w: NW, h: NH });
  const placed = (i) => Number.isFinite(i.x) && Number.isFinite(i.y) && (!i.g || (Number.isFinite(i.w) && Number.isFinite(i.h)));

  function place(items, edges, L, runs) {
    for (const i of items) {
      const c = i.g ? L.groups[i.t] : L.nodes[i.t];
      if (Array.isArray(c) && c.length >= (i.g ? 4 : 2) && c.every(Number.isFinite)) { [i.x, i.y] = c; if (i.g) { i.w = c[2]; i.h = c[3]; } }
    }
    const missing = items.filter((i) => !placed(i));
    if (!missing.length) return;
    if (missing.length === items.length) return autoLayout(items, edges, runs);
    // Часть объектов новая: ставим их рядом с уже разложенными и растягиваем контуры.
    const kids = (p) => items.filter((i) => (i.p || null) === p);
    const bbox = (list) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const i of list) if (placed(i)) { const r = rectOf(i); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
      return x0 === Infinity ? null : { x0, y0, x1, y1 };
    };
    const all = bbox(items) || { x0: 40, y0: 40, x1: 40, y1: 40 };
    let spare = all.y1 + 60;
    const order = (i) => { let d = 0, p = i.p; while (p) { d++; p = (items.find((x) => x.id === p) || {}).p; } return d; };
    // Сначала узлы, потом контуры от вложенных к внешним.
    for (const i of missing.filter((x) => !x.g)) {
      const par = i.p && items.find((x) => x.id === i.p);
      const sib = bbox(kids(i.p || null).filter((x) => x !== i));
      if (par && placed(par)) { i.x = par.x + 24; i.y = sib ? sib.y1 + 30 : par.y + 44; }
      else if (sib) { i.x = sib.x0; i.y = sib.y1 + 30; }
      else { i.x = all.x0; i.y = spare; spare += NH + 30; }
    }
    for (const g of missing.filter((x) => x.g).sort((a, b) => order(b) - order(a))) {
      const b = bbox(kids(g.id));
      if (b) { g.x = b.x0 - 24; g.y = b.y0 - 44; g.w = b.x1 - b.x0 + 48; g.h = b.y1 - b.y0 + 68; }
      else { g.x = all.x0; g.y = spare; g.w = 340; g.h = 200; spare += 240; }
    }
    for (const g of items.filter((x) => x.g).sort((a, b) => order(b) - order(a))) {
      const b = bbox(kids(g.id));
      if (!b) continue;
      const x0 = Math.min(g.x, b.x0 - 24), y0 = Math.min(g.y, b.y0 - 44), x1 = Math.max(g.x + g.w, b.x1 + 24), y1 = Math.max(g.y + g.h, b.y1 + 24);
      g.x = x0; g.y = y0; g.w = x1 - x0; g.h = y1 - y0;
    }
  }

  // Pack children locally. Project long scenario steps to the siblings that contain them.
  function autoLayout(items, edges, runs = []) {
    const byId = new Map(items.map(i => [i.id, i]));
    const children = new Map();
    for (const i of items) {
      const key = i.p || null;
      if (!children.has(key)) children.set(key, []);
      children.get(key).push(i);
    }
    const starts = new Map();
    for (const r of runs) starts.set(r.seq[0], (starts.get(r.seq[0]) || 0) + 1);
    const width = i => i.g ? i.w : NW;
    const height = i => i.g ? i.h : NH;
    const head = i => i.g ? 0 : (starts.get(i.id) || 0) * 24;
    function pack(parent) {
      const list = children.get(parent) || [];
      const links = new Map(list.map(i => [i, new Map()]));
      const incoming = new Map(list.map(i => [i, 0]));
      function owner(id) {
        let i = byId.get(id);
        while (i && (i.p || null) !== parent) i = byId.get(i.p);
        return i;
      }
      function add(a, b, weight) {
        const u = owner(a), v = owner(b);
        if (!u || !v || u === v) return;
        links.get(u).set(v, (links.get(u).get(v) || 0) + weight);
        incoming.set(v, incoming.get(v) + weight);
      }
      for (const e of edges) add(e.f, e.t, 1);
      for (const r of runs) for (let k = 1; k < r.seq.length; k++) add(r.seq[k-1], r.seq[k], 4);
      for (const i of list) if (i.g) {
        const size = pack(i.id);
        i.w = Math.max(240, size.w + 56);
        i.h = Math.max(110, size.h + 76);
      }

      // Follow the most frequent next step. A visited set also bounds cycles and returns.
      const neighbours = new Map(list.map(i => [i, new Set()]));
      for (const [a, out] of links) for (const b of out.keys()) {
        neighbours.get(a).add(b);
        neighbours.get(b).add(a);
      }
      const component = new Map();
      for (const root of list) {
        if (component.has(root)) continue;
        const queue = new Set([root]);
        for (const i of queue) {
          component.set(i, neighbours.get(i).size ? root : null);
          for (const j of neighbours.get(i)) queue.add(j);
        }
      }
      const left = new Set(list), order = [];
      let prev;
      while (left.size) {
        let next, best = -Infinity;
        for (const i of left) {
          const forward = links.get(prev)?.get(i) || 0;
          const reverse = links.get(i).get(prev) || 0;
          const score = (prev && component.get(i) === component.get(prev) ? 100000 : 0) + forward * 100 + reverse * 10 + links.get(i).size - incoming.get(i);
          if (score > best) { next = i; best = score; }
        }
        order.push(next);
        left.delete(next);
        prev = next;
      }
      const gap = i => links.get(i).size >= 3 ? 92 : 60;
      // Try several shelf widths. Use a serpentine walk for consecutive rows.
      function plan(limit) {
        const rows = [];
        for (const i of order) {
          let row = rows.at(-1);
          if (!row || (!parent && component.get(i) !== component.get(row.items[0])) || row.w + gap(row.items.at(-1)) + width(i) > limit) {
            row = { items: [], w: 0, h: 0, top: 0 };
            rows.push(row);
          }
          if (row.items.length) row.w += gap(row.items.at(-1));
          row.items.push(i);
          row.w += width(i);
          row.h = Math.max(row.h, height(i));
          row.top = Math.max(row.top, head(i));
        }
        const w = Math.max(0, ...rows.map(r => r.w)), points = new Map();
        let h = 0;
        for (const [j, row] of rows.entries()) {
          h += row.top + (j ? 48 : 0);
          let x = j % 2 ? w : 0;
          for (const i of row.items) {
            points.set(i, { x: j % 2 ? x - width(i) : x, y: h + Math.round((row.h-height(i))/2) });
            x += (j % 2 ? -1 : 1) * (width(i) + gap(i));
          }
          h += row.h;
        }
        let cost = 0, weights = 0;
        for (const [a, out] of links) for (const [b, weight] of out) {
          const p = points.get(a), q = points.get(b);
          cost += weight * (Math.abs(p.x-q.x) + Math.abs(p.y-q.y));
          weights += weight;
        }
        const ratio = parent ? 1.65 : 1.8;
        return { w, h, points, score: Math.max(w, ratio*h) + 0.35*cost/Math.max(1, weights) };
      }
      const widest = Math.max(0, ...list.map(width));
      const total = list.reduce((s,i) => s + width(i) + gap(i), 0);
      let best = plan(total);
      for (let k = 0; k < 16 && (list.length > 3 || list.some(i => i.g) || parent); k++) {
        const trial = plan(widest + (total-widest)*k/16);
        if (trial.score < best.score) best = trial;
      }
      for (const [i, p] of best.points) Object.assign(i, p);
      return best;
    }
    pack(null);
    function offset(parent, x, y) {
      for (const i of children.get(parent) || []) {
        i.x += x; i.y += y;
        if (i.g) offset(i.id, i.x + 28, i.y + 48);
      }
    }
    offset(null, 40, 60);
  }

  /** Делает названия уникальными: повторам дописывает номер. Возвращает true, если что-то переименовал. */
  function dedupe(sc) {
    const used = new Set();
    let changed = false;
    for (const i of sc.items) {
      let name = String(i.t || '').trim() || 'Без названия';
      if (used.has(name)) { let k = 2; while (used.has(name + ' ' + k)) k++; name = name + ' ' + k; }
      if (name !== i.t) { i.t = name; changed = true; }
      used.add(name);
    }
    return changed;
  }

  /** Внутренний вид канваса → запись схемы и раскладка. */
  function toModel(sc, title, runs) {
    const name = Object.fromEntries(sc.items.map((i) => [i.id, i.t]));
    const model = { title, items: [], edges: [], runs: [] };
    const layout = { nodes: {}, groups: {}, edges: {} };
    const icons = {};
    for (const i of sc.items) {
      const o = { name: i.t, group: !!i.g, kind: i.g ? GNi[i.gk] || 'участок' : KNi[i.k] || 'участок', parent: i.p ? name[i.p] || null : null };
      if (!i.g && i.s) o.sub = i.s;
      if (i.n) o.note = i.n;
      if (i.dive) o.inside = i.dive;
      if (i.text) o.text = i.text;
      model.items.push(o);
      if (i.g) layout.groups[i.t] = [i.x, i.y, i.w, i.h]; else layout.nodes[i.t] = [i.x, i.y];
      if (!i.g && i.ic) icons[i.t] = i.ic;
    }
    for (const e of sc.edges) {
      if (!(e.f in name) || !(e.t in name)) continue;
      const o = { from: name[e.f], to: name[e.t], dir: e.und ? '—' : e.bi ? '↔' : '→', kind: CNi[e.c || ''] || 'поток', label: e.l || '' };
      if (e.n) o.note = e.n;
      if (e.text) o.text = e.text;
      model.edges.push(o);
      const g = {};
      if (e.fa) g.from = e.fa;
      if (e.ta) g.to = e.ta;
      if (e.fo != null) g.fromAt = e.fo;
      if (e.to != null) g.toAt = e.to;
      if (e.pts && e.pts.length) g.bends = e.pts.map((p) => [p.x, p.y]);
      if (e.sh) g.shape = SHAPEi[e.sh];
      if (Object.keys(g).length) layout.edges[edgeKey(o.from, o.to)] = g;
    }
    for (const r of runs || []) {
      const seq = r.seq.map((id) => name[id]).filter(Boolean);
      if (seq.length >= 2) model.runs.push({ title: r.t, seq });
    }
    if (Object.keys(icons).length) layout.icons = icons;
    return { model, layout };
  }

  const api = { toInternal, toModel, dedupe, autoLayout, NW, NH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VLConvert = api;
})(typeof window !== 'undefined' ? window : globalThis);
