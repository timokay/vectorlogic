// Собрано из src/scene-format.mjs — не править руками.
// Формат записи схемы внутри MD: разбор и запись.
// Описание формата — docs/scene-format.md.

const NODE_KINDS = ['человек', 'внешний сервис', 'участок', 'шлюз', 'prod', 'состояние'];
const GROUP_KINDS = ['территория', 'участок', 'шлюз', 'prod', 'план'];
const EDGE_KINDS = ['поток', 'успех', 'отказ', 'важное'];
const DEFAULT_KIND = 'участок';
const DEFAULT_EDGE = 'поток';
const ARROWS = [' → ', ' ↔ ', ' — ', ' ⇢ ', ' -> ', ' <-> ', ' -- '];
const DIR = { '→': '→', '⇢': '→', '->': '→', '↔': '↔', '<->': '↔', '—': '—', '--': '—' };

class SceneError extends Error {
  constructor(line, msg) { super(`строка ${line}: ${msg}`); this.line = line; }
}

// Снимает с конца строки пометки вида [тип] и {ключ: значение}.
function takeTags(text) {
  const tags = {};
  let rest = text.trimEnd();
  for (;;) {
    let m = rest.match(/\s*\[([^\[\]]+)\]$/);
    if (m) { tags.kind = m[1].trim(); rest = rest.slice(0, m.index).trimEnd(); continue; }
    m = rest.match(/\s*\{([^{}:]+):\s*([^{}]+)\}$/);
    if (m) { tags[m[1].trim()] = m[2].trim(); rest = rest.slice(0, m.index).trimEnd(); continue; }
    return { rest, tags };
  }
}

function splitArrow(text) {
  let best = null;
  for (const a of ARROWS) {
    const i = text.indexOf(a);
    if (i >= 0 && (!best || i < best.i)) best = { i, a };
  }
  return best && { from: text.slice(0, best.i).trim(), dir: DIR[best.a.trim()], rest: text.slice(best.i + best.a.length) };
}

/** Разбирает тело блока ```scene (без строк с ```), возвращает модель схемы. */
function parseScene(body, title = '') {
  const scene = { title, items: [], edges: [], runs: [] };
  const names = new Set();
  const stack = []; // [{ indent, name }] — открытые контуры
  let section = 'items';
  let last = null; // последний узел, контур или связь: к нему относится заметка
  let run = null;
  const lines = body.split('\n');
  lines.forEach((raw, idx) => {
    const n = idx + 1;
    if (!raw.trim()) return;
    if (/\t/.test(raw.match(/^\s*/)[0])) throw new SceneError(n, 'отступы только пробелами');
    const indent = raw.match(/^ */)[0].length;
    const text = raw.trim();
    if (text === 'связи:') { section = 'edges'; last = null; return; }
    if (text === 'сценарии:') { section = 'runs'; last = null; return; }
    if (text.startsWith('✎')) {
      if (!last) throw new SceneError(n, 'заметка ни к чему не относится');
      const t = text.slice(1).trim();
      last.note = last.note ? last.note + ' ' + t : t;
      return;
    }
    if (section === 'items') {
      if (indent % 2) throw new SceneError(n, 'отступ должен быть кратен двум пробелам');
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const group = text.startsWith('▢');
      const { rest, tags } = takeTags(group ? text.slice(1).trim() : text);
      const cut = group ? -1 : rest.indexOf(' · ');
      const name = (cut < 0 ? rest : rest.slice(0, cut)).trim();
      if (!name) throw new SceneError(n, 'пустое название');
      if (names.has(name)) throw new SceneError(n, `название «${name}» уже есть на схеме`);
      names.add(name);
      const kind = tags.kind || DEFAULT_KIND;
      if (!(group ? GROUP_KINDS : NODE_KINDS).includes(kind)) throw new SceneError(n, `неизвестный тип [${kind}]`);
      const parent = stack.length ? stack[stack.length - 1].name : null;
      if (parent && stack[stack.length - 1].indent !== indent - 2) throw new SceneError(n, 'лишний отступ');
      if (!parent && indent) throw new SceneError(n, 'отступ без контура выше');
      const item = { name, group, kind, parent };
      if (!group && cut >= 0) item.sub = rest.slice(cut + 3).trim();
      if (tags['внутри']) item.inside = tags['внутри'];
      if (tags['текст']) item.text = tags['текст'];
      scene.items.push(item);
      if (group) stack.push({ indent, name });
      last = item;
    } else if (section === 'edges') {
      const { rest, tags } = takeTags(text);
      const a = splitArrow(rest);
      if (!a) throw new SceneError(n, 'в связи нет стрелки');
      const cut = a.rest.indexOf(' : ');
      const to = (cut < 0 ? a.rest : a.rest.slice(0, cut)).trim();
      for (const x of [a.from, to]) if (!names.has(x)) throw new SceneError(n, `на схеме нет «${x}»`);
      const kind = tags.kind || DEFAULT_EDGE;
      if (!EDGE_KINDS.includes(kind)) throw new SceneError(n, `неизвестный смысл связи [${kind}]`);
      const edge = { from: a.from, to, dir: a.dir, kind, label: cut < 0 ? '' : a.rest.slice(cut + 3).trim() };
      if (tags['текст']) edge.text = tags['текст'];
      scene.edges.push(edge);
      last = edge;
    } else {
      if (text.startsWith('▶')) { run = { title: text.slice(1).trim(), seq: [] }; scene.runs.push(run); last = null; return; }
      if (!run) throw new SceneError(n, 'шаги сценария без названия (строка с ▶)');
      const steps = text.split(/\s+(?:→|->)\s+/).map((s) => s.trim()).filter(Boolean);
      for (const s of steps) if (!names.has(s)) throw new SceneError(n, `в сценарии «${run.title}» нет узла «${s}»`);
      run.seq.push(...steps);
    }
  });
  return scene;
}

/** Записывает модель схемы текстом. parseScene(serializeScene(x)) даёт ту же модель. */
function serializeScene(scene) {
  const out = [];
  const tagsOf = (o, kind, def) =>
    (kind && kind !== def ? ` [${kind}]` : '') + (o.inside ? ` {внутри: ${o.inside}}` : '') + (o.text ? ` {текст: ${o.text}}` : '');
  const walk = (parent, depth) => {
    for (const i of scene.items) {
      if ((i.parent || null) !== parent) continue;
      const pad = '  '.repeat(depth);
      out.push(pad + (i.group ? '▢ ' : '') + i.name + (!i.group && i.sub ? ' · ' + i.sub : '') + tagsOf(i, i.kind, DEFAULT_KIND));
      if (i.note) out.push(pad + '  ✎ ' + i.note);
      if (i.group) walk(i.name, depth + 1);
    }
  };
  walk(null, 0);
  if (scene.edges.length) {
    out.push('', 'связи:');
    for (const e of scene.edges) {
      out.push(`  ${e.from} ${e.dir || '→'} ${e.to}` + (e.label ? ' : ' + e.label : '') + tagsOf(e, e.kind, DEFAULT_EDGE));
      if (e.note) out.push('    ✎ ' + e.note);
    }
  }
  if (scene.runs.length) {
    out.push('', 'сценарии:');
    for (const r of scene.runs) out.push('  ▶ ' + r.title, '    ' + r.seq.join(' → '));
  }
  return out.join('\n');
}

const FENCE = /^```scene[ \t]*(.*)$/;

/** Находит все блоки ```scene в документе. Возвращает [{ title, body, start, end }], строки с нуля, end — строка с закрывающими ```. */
function findScenes(md) {
  const lines = md.split('\n');
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(FENCE);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && lines[j].trim() !== '```') j++;
    if (j >= lines.length) throw new SceneError(i + 1, 'блок scene не закрыт');
    found.push({ title: m[1].trim(), body: lines.slice(i + 1, j).join('\n'), start: i, end: j });
    i = j;
  }
  return found;
}

/** Заменяет в документе блок схемы с данным названием. Всё вне блока остаётся байт в байт. */
function replaceScene(md, title, scene) {
  const block = findScenes(md).find((b) => b.title === title);
  if (!block) throw new Error(`в документе нет схемы «${title}»`);
  const lines = md.split('\n');
  lines.splice(block.start + 1, block.end - block.start - 1, ...serializeScene(scene).split('\n'));
  return lines.join('\n');
}

module.exports = { NODE_KINDS, GROUP_KINDS, EDGE_KINDS, parseScene, serializeScene, findScenes, replaceScene };
