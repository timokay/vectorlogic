// Связь канваса с редактором: получает схемы документа, отдаёт правки.
// Вставляется в конец скрипта канваса при сборке, поэтому видит его переменные.
(function () {
  const vs = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : { postMessage() {} };
  const root = document.documentElement;
  root.classList.add('embedded');
  const theme = () => { root.dataset.theme = /vscode-(dark|high-contrast)(?!-light)/.test(document.body.className) ? 'dark' : 'light'; };
  theme();
  new MutationObserver(theme).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  const stageEl = document.getElementById('stage');
  const errEl = document.createElement('div'); errEl.id = 'vlerr'; errEl.hidden = true; stageEl.appendChild(errEl);
  const emptyEl = document.createElement('div'); emptyEl.id = 'vlempty'; emptyEl.hidden = true;
  emptyEl.innerHTML = '<div><p id="vlemptyt"></p><button class="btn" id="vlcreate">Добавить схему в документ</button></div>';
  stageEl.appendChild(emptyEl);
  document.getElementById('vlcreate').onclick = () => vs.postMessage({ type: 'create' });

  const arrange = document.createElement('button');
  arrange.id = 'arrange';
  arrange.className = 'ib';
  arrange.title = 'Переразложить схему и сбросить изгибы и порты. Можно отменить';
  arrange.textContent = 'Переразложить';
  arrange.style.cssText = 'width:auto;padding:0 7px;font-size:12px';
  $('#fit').before(arrange);
  arrange.onclick = () => {
    if (!sc || !sc.items.length || !errEl.hidden) return;
    exitScenario(false); sel.clear(); pending = null;
    const before = JSON.stringify(sc);
    VLConvert.autoLayout(sc.items, sc.edges, SCENES[sceneOf()].runs);
    for (const e of sc.edges) for (const key of ['fa','ta','fo','to','pts']) delete e[key];
    if (JSON.stringify(sc) !== before) commitOps([], 'переразложил схему');
    else renderCanvas();
    fit();
  };

  let docName = null;

  function build(msg) {
    const same = docName === msg.name;
    if (st && sc) st.view = { ...(overviewView || view) };
    exitScenario(false);
    const views = {}, lines = {};
    for (const k in ST) { views[k] = ST[k].view; lines[k] = ST[k].lines; }
    const keep = same && DOCS[0] ? DOCS[0].scenes[DOCS[0].cur] : null;
    for (const k in SCENES) delete SCENES[k];
    for (const k in ST) delete ST[k];
    DOCS.length = 0;
    for (const s of msg.scenes) {
      const c = VLConvert.toInternal(s.model, s.layout);
      SCENES[s.title] = { title: s.title, items: c.items, edges: c.edges, runs: c.runs };
      initScene(s.title);
      if (s.base) { const b = VLConvert.toInternal(s.base, s.layout); ST[s.title].baseSnap = JSON.stringify({ items: b.items, edges: b.edges }); }
      if (same && views[s.title]) ST[s.title].view = views[s.title];
      if (same && lines[s.title]) ST[s.title].lines = lines[s.title];
    }
    const d = { id: 'doc', dir: '', name: msg.name, h: msg.name, scenes: msg.scenes.map((s) => s.title), md: '', md0: '' };
    initDoc(d);
    d.cur = Math.max(0, d.scenes.indexOf(keep));
    DOCS.push(d);
    docName = msg.name;
    st = null; sc = null; flow = null; sel.clear(); editing = null; pending = null; backStack = [];
    errEl.hidden = !(msg.errors && msg.errors.length);
    arrange.disabled = !errEl.hidden;
    errEl.textContent = (msg.errors || []).join(' · ');
    emptyEl.hidden = d.scenes.length > 0;
    document.getElementById('vlemptyt').textContent = msg.name ? `В документе «${msg.name}» пока нет схем.` : 'Открой документ Markdown, чтобы увидеть его схемы.';
    document.getElementById('vlcreate').hidden = !msg.name;
    if (!d.scenes.length) return;
    docId = 'doc';
    openDoc('doc');
  }

  function push(layoutOnly = false) {
    if (!sc || !DOCS[0] || !DOCS[0].scenes.length) return;
    const title = sceneOf();
    if (!layoutOnly && VLConvert.dedupe(sc)) renderAll();
    const out = VLConvert.toModel(sc, title, SCENES[title].runs);
    vs.postMessage({ type: 'edit', layoutOnly, title, model: out.model, layout: out.layout });
  }

  const commit0 = commitOps, jump0 = jump;
  commitOps = function (ops, lay) { const n = st.hist.length, i = st.idx; commit0(ops, lay); if (st.hist.length !== n || st.idx !== i) push(lay === 'переразложил схему'); };
  jump = function (i) { const was = st.idx; jump0(i); if (st.idx !== was) {
    const arranged = st.hist.slice(Math.min(was, i)+1, Math.max(was, i)+1).every(h => h.lay === 'переразложил схему');
    push(arranged);
    if (arranged) fit();
  } };

  // Переход во вложенную схему открывает другой документ в редакторе.
  document.addEventListener('click', (ev) => {
    const d = ev.target.closest('.dive,[data-dive]');
    if (!d) return;
    ev.stopPropagation(); ev.preventDefault();
    vs.postMessage({ type: 'open', path: d.dataset.doc });
  }, true);

  window.addEventListener('message', (ev) => { if (ev.data && ev.data.type === 'doc') build(ev.data); });
  build({ name: '', scenes: [] });
  vs.postMessage({ type: 'ready' });
})();
