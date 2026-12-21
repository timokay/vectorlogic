// Плагин для Cursor и VS Code: канвас со схемами рядом с документом Markdown.
// Работает там же, где открыта папка: при Remote SSH — на удалённой машине, с правами того же пользователя.
const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const cp = require('child_process');
const core = require('./lib/host-core.cjs');

let panel = null;     // окно канваса
let doc = null;       // документ, чьи схемы показаны
let cache = {};       // последний удачный разбор каждой схемы документа
let selfText = null;  // текст документа после нашей собственной правки
let timer = null;
let layoutTimer = null;
let pendingLayout = null;

const isMd = (d) => d && d.languageId === 'markdown' && d.uri.scheme !== 'git';
const layoutUri = (d) => d.uri.with({ path: core.layoutPath(d.uri.path) });

async function readText(uri) {
  try { return Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8'); } catch { return ''; }
}

/** Версия документа в последнем коммите; null, если документ не в git. */
function headText(d) {
  return new Promise((resolve) => {
    if (d.uri.scheme !== 'file') return resolve(null);
    cp.execFile('git', ['show', 'HEAD:./' + path.basename(d.uri.fsPath)], { cwd: path.dirname(d.uri.fsPath), maxBuffer: 16 * 1024 * 1024 },
      (err, out) => resolve(err ? null : out));
  });
}

async function send() {
  if (!panel) return;
  if (!doc) { panel.webview.postMessage({ type: 'doc', name: '', scenes: [], errors: [] }); return; }
  const d = doc;
  const [layoutText, base] = await Promise.all([readText(layoutUri(d)), headText(d)]);
  if (d !== doc || !panel) return;
  const out = core.readScenes(d.getText(), layoutText, base, cache);
  panel.title = 'Схема · ' + path.basename(d.uri.path);
  panel.webview.postMessage({ type: 'doc', name: path.basename(d.uri.path), scenes: out.scenes, errors: out.errors });
}

function schedule(ms = 200) { clearTimeout(timer); timer = setTimeout(send, ms); }

function follow(d) {
  if (!isMd(d) || d === doc) return;
  doc = d; cache = {}; selfText = null;
  schedule(0);
}

async function flushLayout() {
  const p = pendingLayout; pendingLayout = null;
  if (!p) return;
  const uri = layoutUri(p.doc);
  const next = core.layoutEdit(await readText(uri), p.title, p.layout);
  if (next != null) await vscode.workspace.fs.writeFile(uri, Buffer.from(next, 'utf8'));
}

async function onEdit(msg) {
  if (!doc) return;
  const d = doc;
  const edit = msg.layoutOnly ? null : core.sceneEdit(d.getText(), msg.title, msg.model);
  if (edit) {
    const we = new vscode.WorkspaceEdit();
    we.replace(d.uri, new vscode.Range(edit.startLine, 0, edit.endLine, 0), edit.text);
    const lines = d.getText().split('\n');
    lines.splice(edit.startLine, edit.endLine - edit.startLine, ...edit.text.split('\n').slice(0, -1));
    selfText = lines.join('\n').replace(/\r/g, '');
    if (!(await vscode.workspace.applyEdit(we))) { selfText = null; vscode.window.showWarningMessage('Vectorlogic: не удалось записать схему в документ'); schedule(0); return; }
    core.readScenes(d.getText(), '', null, cache); // запомнить новый разбор как последний удачный
  }
  if (pendingLayout && (pendingLayout.doc !== d || pendingLayout.title !== msg.title)) await flushLayout();
  pendingLayout = { doc: d, title: msg.title, layout: msg.layout };
  clearTimeout(layoutTimer); layoutTimer = setTimeout(() => flushLayout().catch(() => {}), 250);
}

async function onCreate() {
  if (!doc) return;
  const we = new vscode.WorkspaceEdit();
  const text = doc.getText();
  we.insert(doc.uri, doc.positionAt(text.length), core.newSceneBlock(text));
  await vscode.workspace.applyEdit(we);
}

async function onOpen(msg) {
  if (!doc || !msg.path) return;
  const rel = String(msg.path).split('#')[0];
  const target = doc.uri.with({ path: path.posix.join(path.posix.dirname(doc.uri.path), rel) });
  try {
    const d = await vscode.workspace.openTextDocument(target);
    await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.One, preserveFocus: false });
    follow(d);
  } catch { vscode.window.showWarningMessage('Vectorlogic: не найден документ ' + rel); }
}

function html(ctx) {
  const nonce = Array.from({ length: 32 }, () => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 62)]).join('');
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src data:; font-src data:`;
  return fs.readFileSync(path.join(ctx.extensionPath, 'media', 'canvas.html'), 'utf8').replace(/\{\{NONCE\}\}/g, nonce).replace('{{CSP}}', csp);
}

function open(ctx) {
  const ed = vscode.window.activeTextEditor;
  if (ed && isMd(ed.document)) { doc = ed.document; cache = {}; selfText = null; }
  if (panel) { panel.reveal(vscode.ViewColumn.Beside, true); schedule(0); return; }
  panel = vscode.window.createWebviewPanel('vectorlogic.canvas', 'Схема', { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
  panel.webview.html = html(ctx);
  panel.webview.onDidReceiveMessage((m) => {
    if (m.type === 'ready') schedule(0);
    else if (m.type === 'edit') onEdit(m).catch((e) => vscode.window.showErrorMessage('Vectorlogic: ' + e.message));
    else if (m.type === 'create') onCreate();
    else if (m.type === 'open') onOpen(m);
  });
  panel.onDidDispose(() => { panel = null; flushLayout().catch(() => {}); });
}

function activate(ctx) {
  ctx.subscriptions.push(
    vscode.commands.registerCommand('vectorlogic.open', () => open(ctx)),
    vscode.window.onDidChangeActiveTextEditor((ed) => { if (panel && ed) follow(ed.document); }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (!panel || e.document !== doc || !e.contentChanges.length) return;
      if (selfText != null && e.document.getText().replace(/\r/g, '') === selfText) { selfText = null; return; }
      selfText = null;
      schedule();
    }),
    vscode.workspace.onDidSaveTextDocument((d) => { if (panel && d === doc) schedule(); }),
    vscode.workspace.onDidCloseTextDocument((d) => { if (d === doc) { doc = null; schedule(0); } }),
  );
}

function deactivate() { return flushLayout().catch(() => {}); }

module.exports = { activate, deactivate };
