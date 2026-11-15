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
    place(items, edges, L);
    return { items, edges, runs: (model.runs || []).map((r) => ({ t: r.title, seq: r.seq.slice() })) };
  }

  const rectOf = (i) => (i.g ? { x: i.x, y: i.y, w: i.w, h: i.h } : { x: i.x, y: i.y, w: NW, h: NH });
  const placed = (i) => Number.isFinite(i.x) && Number.isFinite(i.y) && (!i.g || (Number.isFinite(i.w) && Number.isFinite(i.h)));

  function place(items, edges, L) {
    for (const i of items) {
      const c = i.g ? L.groups[i.t] : L.nodes[i.t];
      if (Array.isArray(c) && c.length >= (i.g ? 4 : 2) && c.every(Number.isFinite)) { [i.x, i.y] = c; if (i.g) { i.w = c[2]; i.h = c[3]; } }
    }
    const missing = items.filter((i) => !placed(i));
    if (!missing.length) return;
    if (missing.length === items.length) return autoLayout(items, edges);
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

  // Раскладка с нуля: слева направо по ходу связей, контуры обнимают своё содержимое.
  function autoLayout(items, edges) {
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    const nodes = items.filter((i) => !i.g);
    const rank = Object.fromEntries(nodes.map((n) => [n.id, 0]));
    const cap = Math.min(12, nodes.length);
    for (let it = 0; it < cap; it++) {
      let changed = false;
      for (const e of edges) {
        if (e.und || !(e.f in rank) || !(e.t in rank) || e.f === e.t) continue;
        if (rank[e.t] < rank[e.f] + 1 && rank[e.f] + 1 <= cap) { rank[e.t] = rank[e.f] + 1; changed = true; }
      }
      if (!changed) break;
    }
    const kids = (p) => items.filter((i) => (i.p || null) === p);
    const rankOf = (i) => {
      if (!i.g) return rank[i.id];
      const inner = kids(i.id).map(rankOf).filter(Number.isFinite);
      return inner.length ? Math.min(...inner) : 0;
    };
    const PAD = 24, TOP = 44, GX = 64, GY = 34;
    const measure = (parent) => {
      const cols = new Map();
      for (const c of kids(parent)) {
        if (c.g) Object.assign(c, measure(c.id));
        const r = rankOf(c);
        if (!cols.has(r)) cols.set(r, []);
        cols.get(r).push(c);
      }
      let x = 0, h = 0;
      for (const r of [...cols.keys()].sort((a, b) => a - b)) {
        let y = 0, w = 0;
        for (const c of cols.get(r)) {
          const cw = c.g ? c.w : NW, ch = c.g ? c.h : NH;
          c._rx = x; c._ry = y + (c.g ? 14 : 0);
          y += ch + GY + (c.g ? 14 : 0); w = Math.max(w, cw);
        }
        x += w + GX; h = Math.max(h, y - GY);
      }
      const inner = { w: Math.max(0, x - GX), h: Math.max(0, h) };
      return parent === null ? inner : { w: Math.max(240, inner.w + PAD * 2), h: Math.max(110, inner.h + TOP + PAD) };
    };
    measure(null);
    const absolutize = (parent, ox, oy) => {
      for (const c of kids(parent)) {
        c.x = Math.round(ox + c._rx); c.y = Math.round(oy + c._ry);
        delete c._rx; delete c._ry;
        if (c.g) absolutize(c.id, c.x + PAD, c.y + TOP);
      }
    };
    absolutize(null, 40, 60);
    void byId;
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

  const api = { toInternal, toModel, dedupe, NW, NH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VLConvert = api;
})(typeof window !== 'undefined' ? window : globalThis);
