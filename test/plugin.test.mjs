import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../extension/lib/host-core.cjs');
const F = require('../extension/lib/scene-format.cjs');
const C = require('../extension/media/convert.js');

const at = (p) => new URL('../' + p, import.meta.url);
const md = readFileSync(at('examples/factory/00-карта-фабрики.md'), 'utf8');
const layoutText = readFileSync(at('examples/factory/00-карта-фабрики.layout.json'), 'utf8');

test('канвас получает схему с раскладкой и возвращает её без изменений', () => {
  const { scenes, errors } = core.readScenes(md, layoutText, md);
  assert.deepEqual(errors, []);
  assert.equal(scenes.length, 1);
  const s = scenes[0];
  const inner = C.toInternal(s.model, s.layout);
  const owner = inner.items.find((i) => i.t === 'Владелец');
  assert.deepEqual([owner.x, owner.y, owner.k], [30, 330, 'actor']);
  assert.equal(inner.items.find((i) => i.t === 'Шлюз записи').dive, 'участки/шлюз-записи.md');
  const out = C.toModel(inner, s.title, inner.runs);
  assert.deepEqual(out.model, s.model);
  assert.deepEqual(out.layout, s.layout);
  assert.equal(core.sceneEdit(md, s.title, out.model), null, 'без правок документ не трогается');
  assert.equal(core.layoutEdit(layoutText, s.title, out.layout), null, 'без правок раскладка не переписывается');
});

test('правка на канвасе меняет только строки блока схемы', () => {
  const s = core.readScenes(md, layoutText, null).scenes[0];
  const inner = C.toInternal(s.model, s.layout);
  inner.items.find((i) => i.t === 'Кодер-исполнитель').p = 'Фабрика — рабочий контур';
  inner.items.find((i) => i.t === 'Проекты').t = 'Репозитории';
  const out = C.toModel(inner, s.title, inner.runs);
  const edit = core.sceneEdit(md, s.title, out.model);
  const lines = md.split('\n');
  const before = lines.slice(0, edit.startLine).join('\n'), after = lines.slice(edit.endLine).join('\n');
  lines.splice(edit.startLine, edit.endLine - edit.startLine, ...edit.text.split('\n').slice(0, -1));
  const next = lines.join('\n');
  assert.ok(next.startsWith(before) && next.endsWith(after), 'проза до и после блока не изменилась');
  const m = F.parseScene(F.findScenes(next)[0].body);
  assert.equal(m.items.find((i) => i.name === 'Кодер-исполнитель').parent, 'Фабрика — рабочий контур');
  assert.ok(m.edges.some((e) => e.from === 'Рабочее пространство' && e.to === 'Репозитории'), 'связи переименованы вместе с узлом');
  assert.ok(!next.includes('Проекты · текущие проекты'));
});

test('схема без файла раскладки раскладывается сама, без наложений', () => {
  const s = core.readScenes(md, '', null).scenes[0];
  const inner = C.toInternal(s.model, s.layout);
  const nodes = inner.items.filter((i) => !i.g);
  for (const i of inner.items) assert.ok(Number.isFinite(i.x) && Number.isFinite(i.y), `у «${i.t}» есть место`);
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
    const p = nodes[a], q = nodes[b];
    assert.ok(p.x + C.NW <= q.x || q.x + C.NW <= p.x || p.y + C.NH <= q.y || q.y + C.NH <= p.y, `«${p.t}» и «${q.t}» не наложены`);
  }
  for (const n of nodes.filter((i) => i.p)) {
    const g = inner.items.find((i) => i.id === n.p);
    assert.ok(n.x >= g.x && n.y >= g.y && n.x + C.NW <= g.x + g.w && n.y + C.NH <= g.y + g.h, `«${n.t}» лежит внутри «${g.t}»`);
  }
});

test('новый узел от агента встаёт рядом, остальные остаются на местах', () => {
  const withNew = md.replace('    Проходная · SSH-доступ\n', '    Проходная · SSH-доступ\n    Очередь задач\n');
  const s = core.readScenes(withNew, layoutText, null).scenes[0];
  const inner = C.toInternal(s.model, s.layout);
  const n = inner.items.find((i) => i.t === 'Очередь задач'), g = inner.items.find((i) => i.t === 'Фабрика — рабочий контур');
  assert.ok(Number.isFinite(n.x) && n.y + C.NH <= g.y + g.h && n.x >= g.x, 'новый узел внутри своего контура');
  assert.deepEqual([inner.items.find((i) => i.t === 'Владелец').x, inner.items.find((i) => i.t === 'Владелец').y], [30, 330]);
});

test('ошибка в блоке: называется строка документа, канвас получает последний удачный разбор', () => {
  const cache = {};
  core.readScenes(md, layoutText, null, cache);
  const broken = md.replace('  Проходная → Рабочее пространство\n', '  Проходная → Склад\n');
  const out = core.readScenes(broken, layoutText, null, cache);
  assert.equal(out.scenes.length, 1);
  assert.match(out.errors[0], /Схема «Карта фабрики», строка \d+ документа: на схеме нет «Склад»/);
  const line = +out.errors[0].match(/строка (\d+)/)[1];
  assert.ok(broken.split('\n')[line - 1].includes('Склад'));
});

test('повторяющиеся названия получают номер', () => {
  const sc = { items: [{ id: 'a', t: 'Новый узел' }, { id: 'b', t: 'Новый узел' }, { id: 'c', t: 'Новый узел' }], edges: [] };
  assert.equal(C.dedupe(sc), true);
  assert.deepEqual(sc.items.map((i) => i.t), ['Новый узел', 'Новый узел 2', 'Новый узел 3']);
});

test('в документ без схем добавляется пустой блок, который разбирается', () => {
  const text = '# Док\n\nТекст.';
  const next = text + core.newSceneBlock(text);
  assert.equal(core.readScenes(next, '', null).scenes[0].title, 'Схема');
  assert.ok(next.startsWith(text));
});

test('раскладка пишется компактно и читается обратно', () => {
  const obj = core.parseLayout(layoutText);
  assert.equal(core.stringifyLayout(obj), layoutText);
});

test('проверка схем: целый пример проходит, сломанный сценарий — ошибка', async () => {
  const { checkDocument } = await import('../tools/check-scene.mjs');
  assert.deepEqual(checkDocument(md), { errors: [], warnings: [] });
  const cut = md.replace('  Разрешённые действия → Ассистент эксплуатации : единственный путь фабрики в prod [успех]\n', '');
  const r = checkDocument(cut);
  assert.match(r.errors[0], /сценарий «Действие в prod» не проходит — из «Разрешённые действия» нет пути в «Ассистент эксплуатации»/);
  assert.ok(r.warnings.some((w) => /у шлюза «Разрешённые действия» нет выхода/.test(w)));
});
