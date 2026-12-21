const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
const core=require('../extension/lib/host-core.cjs');
// Run from the repository root with Playwright and its Chromium installed.
(async()=>{
const browser=await chromium.launch();
const p=await browser.newPage({viewport:{width:1250,height:850},reducedMotion:'reduce'});
p.on('pageerror',err=>{console.error(err);process.exitCode=1});
const html=fs.readFileSync('extension/media/canvas.html','utf8').replace(/\{\{NONCE\}\}/g,'test').replace('{{CSP}}',"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-test'; img-src data:").replace('<body>','<body><script nonce="test">window.log=[];window.acquireVsCodeApi=()=>({postMessage:m=>window.log.push(m)})</script>');
await p.setContent(html);
const md=fs.readFileSync('examples/stress/vectorlogic-stress.md','utf8');
const data=core.readScenes(md,'',md);
await p.evaluate(m=>window.postMessage(m,'*'),{type:'doc',name:'stress',...data});
await p.waitForSelector('.node');
await p.waitForFunction(()=>view.k<1);
const initial=await p.evaluate(()=>({...view}));
assert.equal(await p.inputValue('#scn'),'');
for(let i=0;i<6;i++){
  await p.selectOption('#scn',String(i));
  const result=await p.evaluate(()=>{
    const r=stage.getBoundingClientRect(),top=$('#cap').getBoundingClientRect().bottom,bottom=$('.fl.tr').getBoundingClientRect().top;
    const elements=[...stage.querySelectorAll('.node.onroute,.eg.onroute .ev,.eg.onroute text')];
    const out=elements.filter(el=>{const b=el.getBoundingClientRect();return b.left<r.left-1||b.right>r.right+1||b.top<top-1||b.bottom>bottom+1});
    return {zoom:view.k,step:flow.i,playing:flow.playing,clipped:out.length,dim:Number(getComputedStyle($('.node:not(.onroute)')).opacity),count:elements.length};
  });
  console.log(i,result);
  assert(result.dim<0.5&&result.step===0&&!result.playing&&result.count>2&&!result.clipped);
  if(i===4){

    await p.click('#zo');const k=await p.evaluate(()=>view.k);
    await p.click('#ff');await p.waitForFunction(()=>flow.i===1);
    assert.equal(await p.evaluate(()=>view.k),k);
  }
}
await p.keyboard.press('Escape');
assert.deepEqual(await p.evaluate(()=>({...view})),initial);
assert.equal(await p.inputValue('#scn'),'');
await p.selectOption('#scn','4');
await p.click('#run');
await p.waitForFunction(()=>flow.i===6&&!flow.playing);
await p.selectOption('#scn','');
assert.deepEqual(await p.evaluate(()=>({...view})),initial);
await p.emulateMedia({reducedMotion:'no-preference'});
await p.selectOption('#scn','4');await p.waitForFunction(()=>view.k>0.6);
await p.click('#zo');const interrupted=await p.evaluate(()=>view.k);
await p.waitForTimeout(550);assert.equal(await p.evaluate(()=>view.k),interrupted);
await p.selectOption('#scn','1');await p.selectOption('#scn','4');await p.waitForFunction(()=>cameraFrame===0);
assert(await p.evaluate(()=>view.k>1));
await p.keyboard.press('Escape');await p.waitForFunction(()=>cameraFrame===0);
assert.deepEqual(await p.evaluate(()=>({...view})),initial);
assert.equal(await p.evaluate(()=>window.log.filter(m=>m.type==='edit').length),0);
console.log('PASS');
await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
