import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseScene, serializeScene, findScenes, replaceScene } from '../src/scene-format.mjs';

const SAMPLE = `▢ Фабрика
  Проходная · SSH-доступ
  Агент в Cursor · Исполнитель вручную
    ✎ пока работает под присмотром
▢ Шлюз записи [шлюз] {внутри: участки/шлюз-записи.md}
  Проверка ветки и прав [шлюз]
▢ Планируется [план]
  Кодер-исполнитель · этап 1
Владелец · постановщик задач [человек]
GitHub · Репозитории и PR [внешний сервис]
Раздача задач выключена · роли не назначены [состояние]

связи:
  Владелец → Проходная : Remote SSH
  Агент в Cursor → Проверка ветки и прав : push своей ветки
  Проверка ветки и прав → GitHub : разрешённый push [успех]
    ✎ только своя ветка
  GitHub ↔ Владелец
  Проходная — Агент в Cursor
  Кодер-исполнитель → Проверка ветки и прав : fetch: только чтение

сценарии:
  ▶ План: ручной push
    Владелец → Проходная`;

test('разбор: контуры, типы, подписи, заметки', () => {
  const s = parseScene(SAMPLE, 'Тест');
  const by = (n) => s.items.find((i) => i.name === n);
  assert.equal(s.items.length, 10);
  assert.deepEqual(by('Проходная'), { name: 'Проходная', group: false, kind: 'участок', parent: 'Фабрика', sub: 'SSH-доступ' });
  assert.equal(by('Агент в Cursor').note, 'пока работает под присмотром');
  assert.equal(by('Шлюз записи').kind, 'шлюз');
  assert.equal(by('Шлюз записи').inside, 'участки/шлюз-записи.md');
  assert.equal(by('Кодер-исполнитель').parent, 'Планируется');
  assert.equal(by('Владелец').parent, null);
  assert.equal(by('Раздача задач выключена').sub, 'роли не назначены');
});

test('разбор: связи и сценарии', () => {
  const s = parseScene(SAMPLE);
  assert.equal(s.edges.length, 6);
  assert.deepEqual(s.edges[2], { from: 'Проверка ветки и прав', to: 'GitHub', dir: '→', kind: 'успех', label: 'разрешённый push', note: 'только своя ветка' });
  assert.equal(s.edges[3].dir, '↔');
  assert.equal(s.edges[4].dir, '—');
  assert.equal(s.edges[5].label, 'fetch: только чтение');
  assert.deepEqual(s.runs, [{ title: 'План: ручной push', seq: ['Владелец', 'Проходная'] }]);
});

test('запись и повторный разбор дают ту же модель и тот же текст', () => {
  const s = parseScene(SAMPLE);
  const text = serializeScene(s);
  assert.equal(text, SAMPLE);
  assert.deepEqual(parseScene(text), s);
});

test('стрелки ASCII принимаются на входе', () => {
  const s = parseScene('А\nБ\n\nсвязи:\n  А -> Б : да\n  Б <-> А');
  assert.deepEqual(s.edges.map((e) => e.dir), ['→', '↔']);
});

test('ошибки называют строку и причину', () => {
  assert.throws(() => parseScene('А\nА'), /строка 2: название «А» уже есть/);
  assert.throws(() => parseScene('А\n\nсвязи:\n  А → Б'), /строка 4: на схеме нет «Б»/);
  assert.throws(() => parseScene('А [робот]'), /строка 1: неизвестный тип/);
  assert.throws(() => parseScene('  А'), /строка 1: отступ без контура выше/);
  assert.throws(() => parseScene('А\n\nсценарии:\n  ▶ Путь\n    А → В'), /нет узла «В»/);
});

test('замена блока не трогает прозу ни на байт', () => {
  const md = '# Док\r\n\nТекст до.  \n\n```scene Карта\nА\nБ\n\nсвязи:\n  А → Б\n```\n\nТекст после\n\n```js\nconst a = 1;\n```\n';
  const s = parseScene(findScenes(md)[0].body);
  s.items.push({ name: 'В', group: false, kind: 'шлюз', parent: null });
  const out = replaceScene(md, 'Карта', s);
  const [before, rest] = md.split('```scene Карта\n');
  const after = rest.slice(rest.indexOf('\n```\n'));
  assert.ok(out.startsWith(before + '```scene Карта\n'));
  assert.ok(out.endsWith(after));
  assert.equal(findScenes(out)[0].body, 'А\nБ\nВ [шлюз]\n\nсвязи:\n  А → Б');
});

test('пример: карта фабрики разбирается и записывается без изменений', () => {
  const md = readFileSync(new URL('../examples/factory/00-карта-фабрики.md', import.meta.url), 'utf8');
  const blocks = findScenes(md);
  assert.equal(blocks.length, 1);
  const s = parseScene(blocks[0].body, blocks[0].title);
  assert.equal(s.items.filter((i) => !i.group).length, 22);
  assert.equal(s.items.filter((i) => i.group).length, 7);
  assert.equal(s.edges.length, 28);
  assert.equal(s.runs.length, 3);
  assert.equal(replaceScene(md, blocks[0].title, s), md);
});
