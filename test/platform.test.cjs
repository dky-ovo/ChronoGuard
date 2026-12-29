'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.resolve(root,name),'utf8');

// Exercise the packaged JavaScript with a small DOM test double. No layout engine.
function start(language='en') {
  const html = read('ChronoGuard.html');
  const downloads = [];
  class Element {
    constructor() { this.children=[];this.style={};this.dataset={}; this.value=''; this.hidden=false; }
    append(x){this.children.push(x);}
    replaceChildren(){this.children=[];}
    setAttribute(k,v){this[k]=v;}
    scrollIntoView(){}
    focus(){}
    showModal(){this.open=true;}
    close(){this.open=false;if(this.onclose)this.onclose();}
    remove(){}
    select(){}
    click(){if(this.onclick)this.onclick();}
  }
  const els = Object.fromEntries(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>[m[1],new Element()]));
  const nav = Object.fromEntries(Array.from(html.matchAll(/data-mode="([^"]+)"/g),m=>{
    const b=new Element();b.dataset.mode=m[1];return [m[1],b];
  }));
  const document = {documentElement:{},body:new Element(),getElementById:id=>els[id],
    createElement:()=>new Element(),querySelectorAll:key=>key==='nav button'?Object.values(nav):[]};
  const context = vm.createContext({
    navigator:{language},document,TextEncoder,TextDecoder,Blob,clearTimeout(){},
    URL:{createObjectURL: blob=>downloads.push(blob)},setTimeout(){}
  });
  context.window=context;
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,4);
  for(const m of scripts)vm.runInContext(m[1],context,{timeout:3000});
  const preset=i=>{els.preset.value=String(i);els.preset.onchange();};
  const run=()=>els.editor.onsubmit({preventDefault(){}});
  return {els,nav,preset,run,downloads};
}

test('English first across locales, with switchable reports and real records',async()=>{
  const {els:e,preset,downloads}=start('zh-CN');
  assert.equal(e.headline.textContent,'1h early');
  assert.equal(e.title.textContent,'London rollback');
  assert.match(e.explain.textContent,/01:30/);
  assert.equal(e.tbody.children.length,4);
  e.filter.click();assert.equal(e.tbody.children.length,2);
  e.options.children[0].click();assert.equal(e.headline.textContent,'Fixed');
  e.lang.click();assert.equal(e.headline.textContent,'已修复');
  e.lang.click();
  preset(3);assert.match(e.status.textContent,/Recorded/);
  assert.equal(e.data.value.trim(),read('examples/observed.csv').trim());
  e.exportBtn.click();assert.equal(e.exportDialog.open,true);
  e.save.click();
  const report=JSON.parse(await downloads.pop().text());
  assert.equal(report.results.fixed,2);
  assert.match(report.source,/SQLite/);
  e.test.click();
  const code=await downloads.pop().text();
  assert.match(code,/adapter\.cjs/);assert.match(code,/SQLite/);
  assert.doesNotMatch(code,/1729992600/);
  preset(2);assert.equal(e.tbody.children.length,6);
  assert.match(e.totals.textContent,/1 new/);
  await e.copy.onclick();assert.equal(e.manual.hidden,false);
  assert.match(e.manual.value,/ChronoGuard/);
});
test('single case, unresolved times, durations and probes retain state between modes',()=>{
  const {els:e,nav,preset,run}=start();
  nav.compare.click();
  assert.match(e.headline.textContent,/3600/);
  preset(1);assert.match(e.headline.textContent,/3600/);
  preset(2);assert.match(e.headline.textContent,/3600/);
  preset(3);assert.equal(e.test.hidden,true);assert.match(e.headline.textContent,/No such/);
  preset(4);assert.match(e.headline.textContent,/Two possible/);
  e.options.children[1].click();
  assert.equal(e.first.value,'2026-04-04T15:15:00.000Z');
  assert.equal(e.headline.textContent,'One instant selected');
  nav.elapsed.click();assert.equal(e.headline.textContent,'13 h');
  preset(1);assert.equal(e.headline.textContent,'14.5 h');
  nav.scan.click();assert.match(e.headline.textContent,/8 test/);
  preset(3);assert.match(e.headline.textContent,/0 test/);assert.equal(e.test.hidden,true);
  e.first.value='2027junk';e.first.oninput();run();assert.equal(e.export.hidden,true);
  nav.compare.click();assert.equal(e.first.value,'2026-04-04T15:15:00.000Z');
});
test('an invalid import leaves the previous audit intact, and custom records survive example switches',()=>{
  const {els:e,preset}=start();
  e.importBtn.click();e.data.value='broken';e.data.oninput();e.auditNow.click();
  assert.match(e.fileError.textContent,/CSV/);assert.equal(e.importDialog.open,true);
  assert.equal(e.tbody.children.length,4);
  e.data.value=JSON.stringify(Array.from({length:14},(_,i)=>({
    id:i,platform:'my application',zone:'UTC',expected:'2026-01-01T00:00Z',actual:'2026-01-01T00:00Z'
  })));
  e.data.oninput();e.auditNow.click();
  assert.equal(e.importDialog.open,false);
  assert.equal(e.tbody.children.length,12);e.next.click();
  assert.equal(e.tbody.children.length,2);
  e.prev.click();assert.equal(e.tbody.children.length,12);
  e.tbody.children[1].click();assert.match(e.scope.textContent,/1  \/  my application/);
  e.options.children[0].click();
  assert.equal(e.headline.textContent,'Exact match');
  e.options.children.at(-1).click();assert.equal(e.tbody.children.length,12);
  preset(0);preset(-1);assert.equal(e.tbody.children.length,12);
  e.search.value='no-such-platform';e.search.oninput();assert.equal(e.empty.hidden,false);
  e.search.value='';e.search.oninput();assert.equal(e.empty.hidden,true);
});
test('selected row updates chart and table search, retest and filters work together',()=>{
  const {els:e,preset}=start();
  e.tbody.children[2].click();assert.equal(e.headline.textContent,'Exact match');
  e.search.value='ios';e.search.oninput();assert.equal(e.tbody.children.length,2);
  e.filter.click();assert.equal(e.tbody.children.length,1);assert.equal(e.headline.textContent,'1h early');
  preset(2);e.tbody.children[1].click();assert.match(e.explain.textContent,/failed on retest/);
  e.tbody.children[3].click();assert.equal(e.headline.textContent,'Missing');
  e.tbody.children[5].click();assert.equal(e.headline.textContent,'Gap');
});
test('clearing or cancelling a draft never mutates the exported audit', async()=>{
  const {els:e,downloads}=start();
  e.importBtn.click();e.clear.click();e.importDialog.close();
  e.save.click();
  const first=JSON.parse(await downloads.pop().text());
  assert.equal(first.results.total,4);
  assert.equal(first.version,'0.2.0');
  e.importBtn.click();e.data.value='id,platform,zone,expected,actual\nt1,js,UTC,s:0,s:1';
  e.auditNow.click();assert.equal(e.headline.textContent,'1s late');
});
test('CLI audit uses pending failures and regressions for exit status',()=>{
  for(const [fixture,code] of [['shared',1],['mixed',1],['observed',0],['retest',0]]){
    const p=spawnSync(process.execPath,['bin/chronoguard.cjs','audit','-','--json'],
      {cwd:root,input:read('examples/'+fixture+'.csv'),encoding:'utf8'});
    assert.equal(p.status,code,p.stderr);
    const r=JSON.parse(p.stdout);
    assert.equal(Boolean(r.regressed || r.pending),!!code);
  }
});

test('UTC proposals exclude resolved, ambiguous and corrected targets, and never invent a retest',()=>{
  const {plan}=require('../src/matrix.cjs');
  const before=plan(read('examples/shared.csv'));
  assert.equal(before.count,2);
  assert.equal(before.suggestions[0].targetUtc,'2024-10-27T01:30:00.000Z');
  assert.equal(before.applyAutomatically,false);
  assert.equal(plan(read('examples/retest.csv')).count,0);
  const mixed=plan(read('examples/mixed.csv'));
  assert.equal(mixed.count,4);
  assert.ok(mixed.suggestions.some(x=>x.priorReadBack==='1730611800'));
  const uncertain=plan('id,platform,zone,expected,actual\na,web,Europe/London,2024-10-27T01:30,');
  assert.equal(uncertain.count,0);
  assert.equal(uncertain.unresolvedWithoutTarget,1);
});
test('offline export contains proposals, never fabricated remeasurements',async()=>{
  const {els:e,downloads}=start();
  assert.equal(e.plan.hidden,false);
  e.plan.click();
  const draft=JSON.parse(await downloads.pop().text());
  assert.equal(draft.source,'synthetic');
  assert.equal(draft.count,2);
  assert.equal(draft.suggestions[0].after,undefined);
  e.options.children[0].click();
  assert.equal(e.plan.hidden,true);
});
