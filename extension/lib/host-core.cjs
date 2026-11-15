// Логика плагина без обращения к редактору: что показать канвасу и что записать в документ.
const F = require('./scene-format.cjs');

/** Путь файла раскладки рядом с документом. */
function layoutPath(mdPath) {
  return mdPath.replace(/\.(md|markdown|mdx)$/i, '') + '.layout.json';
}

function parseLayout(text) {
  if (!text) return {};
  try { const o = JSON.parse(text); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; }
}

/** Запись раскладки: один объект на строку, чтобы diff был читаемым. */
function stringifyLayout(obj) {
  const flat = (v) => Array.isArray(v) ? '[' + v.map(flat).join(', ') + ']'
    : v && typeof v === 'object' ? '{' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + flat(x)).join(', ') + '}'
    : JSON.stringify(v);
  const scenes = Object.entries(obj).map(([title, sc]) => {
    const parts = Object.entries(sc || {}).map(([part, items]) => {
      const rows = Object.entries(items || {}).map(([k, v]) => '   ' + JSON.stringify(k) + ': ' + flat(v));
      return '  ' + JSON.stringify(part) + ': {' + (rows.length ? '\n' + rows.join(',\n') + '\n  ' : '') + '}';
    });
    return ' ' + JSON.stringify(title) + ': {' + (parts.length ? '\n' + parts.join(',\n') + '\n ' : '') + '}';
  });
  return '{' + (scenes.length ? '\n' + scenes.join(',\n') + '\n' : '') + '}\n';
}

/**
 * Что отдать канвасу: схемы документа, их раскладка и вид на последнем коммите.
 * cache хранит последний удачный разбор каждой схемы: пока в блоке ошибка, канвас показывает его.
 */
function readScenes(text, layoutText, baseText, cache = {}) {
  const out = { scenes: [], errors: [] };
  let blocks;
  try { blocks = F.findScenes(text); } catch (e) { out.errors.push(e.message); return out; }
  const layout = parseLayout(layoutText);
  const base = {};
  if (baseText != null) {
    try { for (const b of F.findScenes(baseText)) { try { base[b.title] = F.parseScene(b.body, b.title); } catch { /* в коммите был битый блок */ } } } catch { /* нет закрывающих ``` */ }
  }
  const seen = new Set();
  for (const b of blocks) {
    if (seen.has(b.title)) { out.errors.push(`Две схемы с названием «${b.title}»: показана первая`); continue; }
    seen.add(b.title);
    let model;
    try { model = F.parseScene(b.body, b.title); cache[b.title] = model; }
    catch (e) {
      out.errors.push(`Схема «${b.title}», строка ${b.start + 1 + (e.line || 0)} документа: ${e.message.replace(/^строка \d+: /, '')}`);
      model = cache[b.title];
      if (!model) continue;
    }
    out.scenes.push({ title: b.title, model, layout: layout[b.title] || {}, base: base[b.title] || null });
  }
  return out;
}

/**
 * Правка блока схемы. Возвращает { startLine, endLine, text } — какие строки документа заменить
 * (с нуля, endLine не включается), или null, если по смыслу ничего не изменилось.
 */
function sceneEdit(text, title, model) {
  const block = F.findScenes(text).find((b) => b.title === title);
  if (!block) return null;
  const body = F.serializeScene(model);
  if (body === block.body.replace(/\r/g, '')) return null;
  return { startLine: block.start + 1, endLine: block.end, text: body ? body + '\n' : '' };
}

/** Обновляет раскладку одной схемы. Возвращает новый текст файла или null, если он не изменился. */
function layoutEdit(layoutText, title, layout) {
  const obj = parseLayout(layoutText);
  obj[title] = layout;
  const next = stringifyLayout(obj);
  return next === layoutText ? null : next;
}

/** Пустой блок схемы для документа, где схем ещё нет. */
function newSceneBlock(text, title = 'Схема') {
  const titles = new Set();
  try { for (const b of F.findScenes(text)) titles.add(b.title); } catch { /* незакрытый блок */ }
  let t = title, k = 2;
  while (titles.has(t)) t = title + ' ' + k++;
  return (text.endsWith('\n') || !text ? '' : '\n') + '\n```scene ' + t + '\nНовый узел\n```\n';
}

module.exports = { layoutPath, parseLayout, stringifyLayout, readScenes, sceneEdit, layoutEdit, newSceneBlock };
