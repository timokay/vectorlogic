#!/usr/bin/env node
// Проверка схем в документе: разбирается ли блок и проходят ли сценарии.
// Запуск: node tools/check-scene.mjs путь/к/документу.md [ещё.md …]
// Код выхода 1, если есть ошибки. Замечания на код выхода не влияют.
import { readFileSync } from 'node:fs';
import { findScenes, parseScene } from '../src/scene-format.mjs';

/** Возвращает { errors, warnings } для одного документа. */
export function checkDocument(md) {
  const errors = [], warnings = [];
  let blocks;
  try { blocks = findScenes(md); } catch (e) { return { errors: [e.message], warnings }; }
  for (const b of blocks) {
    const at = `схема «${b.title}»`;
    let s;
    try { s = parseScene(b.body, b.title); }
    catch (e) { errors.push(`${at}, строка ${b.start + 1 + (e.line || 0)} документа: ${e.message.replace(/^строка \d+: /, '')}`); continue; }
    const linked = (a, c) => s.edges.some((e) => (e.from === a && e.to === c) || (e.dir !== '→' && e.from === c && e.to === a));
    for (const r of s.runs) {
      for (let i = 0; i + 1 < r.seq.length; i++) {
        if (!linked(r.seq[i], r.seq[i + 1])) { errors.push(`${at}: сценарий «${r.title}» не проходит — из «${r.seq[i]}» нет пути в «${r.seq[i + 1]}»`); break; }
      }
    }
    const parentKind = (i, kind) => { for (let p = i.parent; p; p = s.items.find((x) => x.name === p)?.parent) if (s.items.find((x) => x.name === p)?.kind === kind) return true; return false; };
    for (const n of s.items.filter((i) => !i.group)) {
      const out = s.edges.some((e) => e.from === n.name), inn = s.edges.some((e) => e.to === n.name);
      if (!out && !inn) { warnings.push(`${at}: «${n.name}» ни с чем не связан`); continue; }
      if (n.kind === 'шлюз' && !out) warnings.push(`${at}: у шлюза «${n.name}» нет выхода`);
      if (n.kind === 'шлюз' && !inn) warnings.push(`${at}: в шлюз «${n.name}» ничего не приходит`);
    }
    for (const e of s.edges) {
      const a = s.items.find((i) => i.name === e.from), c = s.items.find((i) => i.name === e.to);
      if (parentKind(c, 'prod') && !parentKind(a, 'prod') && a.kind !== 'шлюз' && a.parent) warnings.push(`${at}: путь в prod в обход шлюза — «${a.name}» → «${c.name}»`);
    }
  }
  return { errors, warnings };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error('Укажи документ: node tools/check-scene.mjs путь.md'); process.exit(2); }
  let bad = false;
  for (const f of files) {
    const { errors, warnings } = checkDocument(readFileSync(f, 'utf8'));
    for (const e of errors) console.log(`ОШИБКА  ${f}: ${e}`);
    for (const w of warnings) console.log(`замечание  ${f}: ${w}`);
    if (!errors.length && !warnings.length) console.log(`в порядке  ${f}`);
    bad = bad || errors.length > 0;
  }
  process.exit(bad ? 1 : 0);
}
