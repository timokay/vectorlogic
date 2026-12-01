// Собирает один самодостаточный документ для фабрики:
// docs/pilot-cursor.md + приложение А (docs/scene-format.md) + приложение Б (agent/scene-rule.md).
// Результат: dist/vectorlogic-проба-в-cursor.md. Его можно отдать агенту без доступа к репозиторию.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const at = (p) => new URL('../' + p, import.meta.url);
const read = (p) => readFileSync(at(p), 'utf8');
const swap = (s, from, to) => {
  if (s.split(from).length !== 2) throw new Error('сборка документа: не найдено место — ' + from.slice(0, 60));
  return s.replace(from, () => to);
};
// Заголовки приложений уходят на уровень ниже; строки внутри блоков кода не трогаем.
const demote = (t) => {
  let fence = false;
  return t.split('\n').map((l) => {
    if (l.trimStart().startsWith('```')) fence = !fence;
    return !fence && l.startsWith('#') ? '#' + l : l;
  }).join('\n');
};
const body = (t) => demote(t.slice(t.indexOf('\n') + 1).trim());

let main = read('docs/pilot-cursor.md');
main = swap(main, 'Формат частей 1 и 2 описан в `docs/scene-format.md`. Текст правила — `agent/scene-rule.md`.',
  'Формат частей 1 и 2 описан в приложении А. Текст правила — в приложении Б.');
main = swap(main, 'Текст из `agent/scene-rule.md`: десять пунктов', 'Текст из приложения Б: десять пунктов');

const fmt = swap(read('docs/scene-format.md'),
  'Разбор и запись: `src/scene-format.mjs`. Живой пример: `examples/factory/00-карта-фабрики.md`.',
  'Разбор и запись: файл `scene-format.mjs`. Живой пример: `00-карта-фабрики.md` с файлом раскладки.');
const rule = swap(read('agent/scene-rule.md'), 'Полное описание: `docs/scene-format.md`. Главное:', 'Полное описание — в приложении А. Главное:');

const out = main.trimEnd()
  + '\n\n---\n\n# Приложение А. Формат записи схемы\n\n' + body(fmt)
  + '\n\n---\n\n# Приложение Б. Правило для агентов\n\n' + body(rule) + '\n';
mkdirSync(at('dist'), { recursive: true });
writeFileSync(at('dist/vectorlogic-проба-в-cursor.md'), out);
console.log('документ собран: dist/vectorlogic-проба-в-cursor.md');
