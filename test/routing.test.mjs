import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { findScenes, parseScene } from '../src/scene-format.mjs';
import '../extension/media/convert.js';

const { NW, NH, toInternal } = globalThis.VLConvert;
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const canvas = read('extension/media/canvas.html');
const geometry = canvas.slice(canvas.indexOf('const item=id=>'), canvas.indexOf('function applyView()'));
const routes = (sc, lines = 'o') => runInNewContext(
  'let PO;\n' + geometry + '\ncomputePorts();sc.edges.map(e=>geom(e))',
  { NW, NH, sc, st: { lines } }
);

for (const path of ['examples/factory/00-карта-фабрики.md', 'examples/stress/vectorlogic-stress.md']) {
  test(`автоматические угловые связи обходят посторонние узлы: ${path}`, () => {
    for (const block of findScenes(read(path))) {
      const sc = toInternal(parseScene(block.body, block.title), {});
      const snapshot = JSON.stringify(sc);
      const result = routes(sc);
      const nodes = sc.items.filter(i => !i.g);
      assert.equal(nodes.length, path.includes('stress') ? 36 : 22);
      assert.equal(result.length, path.includes('stress') ? 49 : 28);
      const span = (axis, size, fallback) => Math.max(...sc.items.map(i => i[axis] + (i.g ? i[size] : fallback))) -
        Math.min(...sc.items.map(i => i[axis]));
      assert.ok(span('x', 'w', NW) <= (nodes.length === 22 ? 1600 : 2100));
      assert.ok(span('y', 'h', NH) <= 1450);
      const spans = [];
      for (const [k, route] of result.entries()) {
        const e = sc.edges[k];
        for (const [j, b] of route.P.slice(1).entries()) {
          const a = route.P[j];
          assert.ok(a.x === b.x || a.y === b.y, `непрямоугольная связь ${e.id}`);
          const [axis, along] = a.x === b.x ? ['x','y'] : ['y','x'];
          const lo = Math.min(a[along], b[along]), hi = Math.max(a[along], b[along]);
          for (const prev of spans) {
            if (prev.k === k || prev.axis !== axis || Math.abs(prev.coordinate - a[axis]) >= 12) continue;
            assert.ok(Math.min(hi, prev.hi) - Math.max(lo, prev.lo) < 20,
              `${e.id} проходит ближе 12 px к ${sc.edges[prev.k].id} на участке от 20 px`);
          }
          spans.push({ k, axis, coordinate: a[axis], lo, hi });
          for (const n of sc.items.filter(n => !n.g && n.id !== e.f && n.id !== e.t)) {
            const crosses = Math.max(a.x, b.x) > n.x && Math.min(a.x, b.x) < n.x + NW &&
              Math.max(a.y, b.y) > n.y && Math.min(a.y, b.y) < n.y + NH;
            assert.ok(!crosses, `${e.id} проходит через ${n.id}`);
          }
        }
      }
      assert.equal(JSON.stringify(routes(sc)), JSON.stringify(result), 'маршруты детерминированы');
      assert.equal(JSON.stringify(sc), snapshot, 'смысл и раскладка не меняются при маршрутизации');
    }
  });
}

test('ручной изгиб и плавный режим не заменяются автопрокладкой', () => {
  const waypoint = { x: 300, y: 180 };
  const sc = { items: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 620, y: 0 }, { id: 'c', x: 280, y: 0 }],
    edges: [{ id: 'a>b', f: 'a', t: 'b', pts: [waypoint] }] };
  const [manual] = routes(sc);
  assert.ok(manual.P.some(p => p.x === waypoint.x && p.y === waypoint.y));
  const [curved] = routes(sc, 'c');
  assert.match(curved.d, /C/);
  assert.ok(curved.P.some(p => p.x === waypoint.x && p.y === waypoint.y));
});

test('основной выход остаётся в центре, свободная нижняя ветка получает L-отвод', () => {
  const sc = { items: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 300, y: 0 },
    { id: 'c', x: 300, y: 140 }], edges: [{ id: 'ab', f: 'a', t: 'b' }, { id: 'ac', f: 'a', t: 'c' }] };
  const [main, branch] = routes(sc);
  assert.equal(main.P.length, 2);
  assert.equal(main.p.y, NH / 2);
  assert.equal(main.q.y, NH / 2);
  assert.equal(branch.p.ny, 1);
  assert.equal(branch.q.nx, -1);
  assert.equal(branch.P.length, 3);
});

test('независимые цепочки занимают разные строки, ручные координаты сохраняются', () => {
  const model = { items: ['a','b','c','d'].map(name => ({ name })),
    edges: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }] };
  const [a,b,c,d] = toInternal(model, {}).items;
  assert.equal(a.y, b.y);
  assert.equal(c.y, d.y);
  assert.ok(Math.abs(a.y - c.y) >= NH);
  const saved = toInternal(model, { nodes: { a: [120, 450] } });
  assert.equal(saved.items[0].y, 450);
});

test('Исправление — две прямые и возврат справа, как в ручной раскладке', () => {
  const [block] = findScenes(read('examples/stress/vectorlogic-stress.md'));
  const sc = toInternal(parseScene(block.body, block.title), {});
  const result = routes(sc);
  const path = (f,t) => result[sc.edges.findIndex(e => e.f === f && e.t === t)].P;
  for (const [a,b] of [['Тесты','Отчёт'],['Исправление','Повторная сборка']]) {
    const line = path(a,b);
    assert.equal(line.length, 2);
    assert.equal(line[0].x, line[1].x);
    assert.equal(line[0].x, sc.items.find(n => n.id === a).x + NW / 2);
  }
  const back = path('Повторная сборка','Тесты');
  assert.equal(back.length, 4);
  assert.ok(back[1].x >= back[0].x + 20);
  assert.equal(back[1].x, back[2].x);
  assert.ok(result.reduce((sum,g) => sum + g.P.length - 2, 0) <= 80);
});

test('явные грани и смещения сохраняются при обходе препятствия', () => {
  const sc = { items: [{ id:'a', x:0, y:0 },{ id:'b', x:600, y:0 },{ id:'c', x:300, y:0 }],
    edges: [{ id:'ab', f:'a', t:'b', fa:'r', ta:'l', fo:0.25, to:0.75 }] };
  const [g] = routes(sc);
  assert.equal(g.p.y, NH / 4);
  assert.equal(g.q.y, NH * 0.75);
  assert.equal(g.p.nx, 1);
  assert.equal(g.q.nx, -1);
});

test('скругление сохраняет прямой подход к наконечнику, включая тесные повороты', () => {
  const draw = P => runInNewContext(geometry + '\nroundPath(P)', { P });
  assert.equal(draw([{x:0,y:0},{x:60,y:0},{x:60,y:38}]), 'M0 0L46 0Q60 0 60 14L60 38');
  assert.equal(draw([{x:0,y:0},{x:60,y:0},{x:60,y:12}]), 'M0 0L56 0Q60 0 60 4L60 12');
});
