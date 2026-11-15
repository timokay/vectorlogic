// Проверка страницы канваса в браузере с подставным редактором. Нужен playwright.
// Запуск: node tools/check-webview.cjs [путь для снимка]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('assert');
const core = require('../extension/lib/host-core.cjs');
const root = path.join(__dirname, '..');
(async () => {
  let md = fs.readFileSync(path.join(root, 'examples/factory/00-карта-фабрики.md'), 'utf8');
  let layoutText = fs.readFileSync(path.join(root, 'examples/factory/00-карта-фабрики.layout.json'), 'utf8');
  const base = md;
  const html = fs.readFileSync(path.join(root, 'extension/media/canvas.html'), 'utf8').replace(/\{\{NONCE\}\}/g, 'n').replace('{{CSP}}', "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-n'; img-src data:");
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 820, height: 760 } });
  const errs = [], edits = []; let ready = false;
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const send = () => { const o = core.readScenes(md, layoutText, base); return p.evaluate((m) => window.postMessage(m, '*'), { type: 'doc', name: '00-карта-фабрики.md', scenes: o.scenes, errors: o.errors }); };
  await p.exposeFunction('__post', (m) => {
    if (m.type === 'ready') { ready = true; return; }
    if (m.type !== 'edit') return;
    edits.push(m);
    const e = core.sceneEdit(md, m.title, m.model);
    if (e) { const L = md.split('\n'); L.splice(e.startLine, e.endLine - e.startLine, ...e.text.split('\n').slice(0, -1)); md = L.join('\n'); }
    layoutText = core.layoutEdit(layoutText, m.title, m.layout) || layoutText;
  });
  await p.setContent(html.replace('<body>', '<body><script nonce="n">window.acquireVsCodeApi=()=>({postMessage:(m)=>window.__post(m)})</script>')); await p.waitForTimeout(300);
  assert.ok(ready, 'канвас сообщил о готовности'); await send(); await p.waitForTimeout(500);
  if(process.env.DBG)console.log('dbg',errs,await p.evaluate(()=>({docs:DOCS.length,sc:Object.keys(SCENES),emb:document.documentElement.className})));
  assert.equal(await p.locator('.node').count(), 22, 'все узлы на канвасе');
  assert.equal(await p.locator('#vlempty').isVisible(), false);
  const box = (s) => p.locator(s).boundingBox();
  const c = await box('.node[data-id="Кодер-исполнитель"]'), f = await box('.node[data-id="Проходная"]');
  await p.mouse.move(c.x + 40, c.y + c.height / 2); await p.mouse.down();
  await p.mouse.move(f.x + 60, f.y + f.height + 30, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(150);
  assert.equal(edits.length, 1, 'одна правка ушла в редактор');
  assert.ok(/▢ Фабрика — рабочий контур\n(    .*\n)*    Кодер-исполнитель · этап 1/.test(md), 'кодер записан внутри фабрики');
  assert.ok(md.startsWith(base.slice(0, base.indexOf('```scene'))), 'проза не изменилась');
  assert.match(await p.locator('#strip').innerText(), /Правок с последнего коммита: 1/);
  // правка текста снаружи: агент добавил узел
  md = md.replace('    Проходная · SSH-доступ\n', '    Проходная · SSH-доступ\n    Очередь задач\n'); await send(); await p.waitForTimeout(200);
  assert.equal(await p.locator('.node').count(), 23, 'узел из текста появился на канвасе');
  // ошибка в блоке: канвас показывает причину и держит прежнюю схему
  const good = md; md = md.replace('  Проходная → Рабочее пространство\n', '  Проходная → Склад\n'); await send(); await p.waitForTimeout(200);
  assert.match(await p.locator('#vlerr').innerText(), /нет «Склад»/); assert.equal(await p.locator('.node').count(), 23);
  md = good; await send(); await p.waitForTimeout(200);
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
  assert.deepEqual(errs, [], 'ошибок в консоли нет');
  console.log('канвас в порядке: правок', edits.length); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
