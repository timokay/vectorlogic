// Local preview only. Never serve the workspace or accept edits over HTTP.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { copyFileSync, constants, mkdirSync, readFileSync, watchFile } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const require = createRequire(import.meta.url);
const fixture = 'examples/stress/vectorlogic-stress.md';
const sources = [fixture, 'prototype/factory-desk.html', 'src/scene-format.mjs',
  'extension/media/convert.js', 'extension/media/bridge.js', 'extension/lib/host-core.cjs',
  'tools/build-extension.mjs', 'LICENSE'];
const build = () => execFileSync(process.execPath, ['tools/build-extension.mjs'], {stdio:'inherit'});
const cursor = process.argv.includes('--cursor');
const prepare = process.argv.includes('--prepare');
let page, revision = Date.now(), timer;

function preview() {
  for (const name of ['host-core','scene-format']) delete require.cache[require.resolve('../extension/lib/'+name+'.cjs')];
  const core = require('../extension/lib/host-core.cjs');
  const md = readFileSync(fixture, 'utf8');
  const data = core.readScenes(md, '', md);
  if (!data.scenes.length || data.errors.length) throw Error(JSON.stringify(data.errors));
  const message = JSON.stringify({type:'doc', name:'stress', ...data}).replaceAll('<','\\u003c');
  const html = readFileSync('extension/media/canvas.html','utf8');
  const next = revision + 1;
  page = html.replaceAll('{{NONCE}}','localPreview')
    .replace('{{CSP}}',"default-src 'none'; script-src 'nonce-localPreview'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:")
    .replace('<body>', '<body class="vscode-dark">')
    .replace('</body>', () => `<script nonce="localPreview">
      document.title='VectorLogic · предпросмотр без сохранения';
      window.postMessage(${message},location.origin);
      setInterval(async()=>{try{
        const r=await fetch('/revision');
        if(r.ok && await r.text()!=='${next}')location.reload();
      }catch{}},800);
    </script></body>`);
  revision = next;
}
function refresh() {
  build();
  if (!cursor && !prepare) preview();
  else console.log('В окне разработки откройте «Vectorlogic: открыть схему рядом». После изменений перезагрузите окно.');
}
refresh();
if (cursor || prepare) {
  mkdirSync('.local',{recursive:true});
  const file = resolve('.local/vectorlogic-stress.md');
  try { copyFileSync(fixture,file,constants.COPYFILE_EXCL); }
  catch(e) { if(e.code!=='EEXIST') throw e; }
  if(cursor){
    const args=['--new-window','--extensionDevelopmentPath='+resolve('extension'),file];
    if(process.platform==='darwin') execFileSync('/usr/bin/open',['-n','-a','Cursor','--args',...args]);
    else execFileSync('cursor',args);
  }
} else {
  const server=createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.headers.host!=='127.0.0.1:'+server.address().port || req.method!=='GET'){
      res.writeHead(403);return res.end();
    }
    if(req.url==='/revision')return res.end(String(revision));
    if(req.url!=='/'){res.writeHead(404);return res.end()}
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(page);
  });
  server.listen(0,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+server.address().port+'/';
    console.log('Предпросмотр без сохранения. Ctrl+C для остановки. '+url);
    if(process.platform==='darwin' && !process.argv.includes('--no-open')){
      try { execFileSync('/usr/bin/open',[url]); } catch { console.warn('Откройте ссылку вручную.'); }
    }
  });
}
if(!prepare)for(const source of sources)watchFile(source,{interval:350},()=>{
  clearTimeout(timer);
  timer=setTimeout(()=>{try{refresh()}catch(e){console.error(e.message)}},150);
});
