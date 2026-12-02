// Собирает плагин из общих исходников:
//  - extension/lib/scene-format.cjs  из  src/scene-format.mjs
//  - extension/media/canvas.html     из  prototype/factory-desk.html + convert.js + bridge.js
// Канвас в плагине и прототип — один и тот же код; отличается только источник данных.
import { readFileSync, writeFileSync } from 'node:fs';

const at = (p) => new URL('../' + p, import.meta.url);
const read = (p) => readFileSync(at(p), 'utf8');
const must = (cond, what) => { if (!cond) throw new Error('сборка: не найдено место в исходнике — ' + what); };
const swap = (s, from, to, what) => { must(s.split(from).length === 2, what || from.slice(0, 50)); return s.replace(from, () => to); };

// --- формат записи схемы как модуль CommonJS
{
  let s = read('src/scene-format.mjs');
  const names = [...s.matchAll(/^export (?:const|function|class) (\w+)/gm)].map((m) => m[1]);
  must(names.includes('parseScene') && names.includes('replaceScene'), 'экспорты формата');
  s = s.replace(/^export (const|function|class) /gm, '$1 ');
  writeFileSync(at('extension/lib/scene-format.cjs'), '// Собрано из src/scene-format.mjs — не править руками.\n' + s + `\nmodule.exports = { ${names.join(', ')} };\n`);
}

// --- страница канваса
{
  const proto = read('prototype/factory-desk.html');
  const css = proto.slice(proto.indexOf('<style>') + 7, proto.indexOf('</style>'));
  const body = proto.slice(proto.indexOf('</style>') + 8, proto.lastIndexOf('<script>'));
  let js = proto.slice(proto.lastIndexOf('<script>') + 8, proto.lastIndexOf('</script>'));
  must(css && body.includes('id="stage"') && js.includes('function renderCanvas'), 'части прототипа');

  // Вшитые данные прототипа заменяются пустыми хранилищами, которые наполняет редактор.
  const a = js.indexOf('const SCENES={'), b = js.indexOf("let docId='map'");
  must(a > 0 && b > a, 'блок данных прототипа');
  js = js.slice(0, a) + `const SCENES={},DOCS=[],ST={};
function initDoc(d){d.md0=d.md=d.md||'';d.scenes=d.scenes||[];d.cur=0;Object.defineProperty(d,'scene',{configurable:true,get(){return this.scenes[this.cur]||null}})}
function initScene(k){const cur=JSON.parse(JSON.stringify({items:SCENES[k].items,edges:SCENES[k].edges}));
  ST[k]={cur,hist:[{snap:JSON.stringify(cur),ops:[],lay:'как при открытии'}],idx:0,base:null,view:null,lines:'o'}}
` + js.slice(b);
  js = swap(js, "\nopenDoc('map');", '\n', 'запуск прототипа');
  js = swap(js, '· как собрал агент</button>', '· как при открытии</button>', 'подпись истории');
  js = swap(js, 'По схеме правок нет: по смыслу она такая же, как собрал агент. Перестановки, изгибы линий и отменённые действия не считаются.',
    'По смыслу схема такая же, как в последнем коммите. Перестановки, изгибы линий и отменённые действия не считаются.', 'подпись пустого итога');
  js = swap(js, '<span>Агенту уйдёт: по схеме <b>${net.length}</b>, по тексту <b>${tn}</b></span>', '<span>Правок с последнего коммита: <b>${net.length}</b></span>', 'счётчик правок');

  const embedded = `
html.embedded,html.embedded body{height:100%;margin:0}
.embedded .app{height:100%;padding:0;gap:0;grid-template-rows:minmax(0,1fr)}
.embedded .top,.embedded .cols>nav,.embedded .cols>section:not(#stagePane),.embedded .split{display:none}
.embedded .cols,.embedded .cols.noscene{grid-template-columns:minmax(0,1fr);gap:0}
.embedded .cols.noscene #stagePane{display:grid}
.embedded .pane{border:0;border-radius:0}
.embedded .stage{height:auto}
.embedded .legend{display:flex}
.embedded .log{grid-template-columns:1.3fr 1fr 1fr;height:176px}
#vlerr{position:absolute;left:10px;right:10px;bottom:52px;z-index:6;background:var(--panel);border:1px solid var(--danger);color:var(--danger);border-radius:9px;padding:6px 10px;font-size:12.5px;box-shadow:var(--shadow)}
#vlempty{position:absolute;inset:0;z-index:7;display:grid;place-items:center;text-align:center;background:var(--canvas);color:var(--mute);padding:24px}
#vlempty p{margin:0 0 12px}
`;
  let html = swap(body, "title=\"Как было: вернуть схему, собранную агентом\"", 'title="Вернуть схему, какой она была при открытии"', 'кнопка сброса');
  const page = `<!doctype html>
<!-- Собрано из prototype/factory-desk.html — не править руками, см. tools/build-extension.mjs -->
<html lang="ru"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{{CSP}}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Схема</title>
<style>${css}${embedded}</style></head>
<body>${html}<script nonce="{{NONCE}}">${js}
${read('extension/media/convert.js')}
${read('extension/media/bridge.js')}
</script></body></html>
`;
  must(!page.includes('fonts.googleapis') && !page.includes('https://'), 'страница не должна ходить в сеть');
  writeFileSync(at('extension/media/canvas.html'), page);
}
// Лицензия едет внутри плагина.
writeFileSync(at('extension/LICENSE'), read('LICENSE'));
console.log('плагин собран: extension/lib/scene-format.cjs, extension/media/canvas.html, extension/LICENSE');
