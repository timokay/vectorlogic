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
      for (const [k, route] of result.entries()) {
        const e = sc.edges[k];
        for (const [j, b] of route.P.slice(1).entries()) {
          const a = route.P[j];
          assert.ok(a.x === b.x || a.y === b.y, `непрямоугольная связь ${e.id}`);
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
