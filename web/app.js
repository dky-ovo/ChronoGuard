'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const text = (id,value) => { $(id).textContent=value; };
  const add = (parent,tag,value='',cls='') => {
    const el = document.createElement(tag);
    if(cls) el.className=cls;
    el.textContent=value;
    parent.append(el);
    return el;
  };
  let zh = false;
  const t = (en,cn) => zh ? cn : en;
  let mode='matrix', data, cases=[], page=0, issuesOnly=false, recordType='', summary='';
  const fp = window.FoldProbe, audit = window.ChronoMatrix.audit;
  const headers = 'id,platform,zone,expected,actual,after';
  const sample = [
    headers,
    'alarm-1,Android,Europe/London,2024-10-27T01:30Z,2024-10-27T00:30Z,',
    'alarm-1,iOS,Europe/London,2024-10-27T01:30Z,2024-10-27T00:30Z,',
    'alarm-2,Android,Europe/London,2024-10-27T00:30Z,2024-10-27T00:30Z,',
    'alarm-2,iOS,Europe/London,2024-10-27T00:30Z,2024-10-27T00:30Z,'
  ].join('\n');
  const rerun = sample.split('\n').map((s,i) => i ? s+s.split(',')[3] : s).join('\n');
  const mixed = [headers,
    'booking-1,Web,America/New_York,1730615400,1730611800,1730615400',
    'booking-1,API,America/New_York,1730615400,1730615400,1730611800',
    'booking-2,API,Europe/Berlin,2024-10-27T01:30Z,2024-10-27T02:30,',
    'booking-3,Web,UTC,2024-08-02T12:00Z,,',
    'booking-4,iOS,Australia/Lord_Howe,2026-04-04T15:15Z,2026-04-04T14:45Z,2026-04-04T15:15Z',
    'booking-5,Android,America/New_York,2024-03-10T07:30Z,2024-03-10T02:30,'
  ].join('\n');
  const captured="id,platform,zone,expected,actual,after\nfirst,JS Date,Europe/London,2024-10-27T00:30:00Z,2024-10-27T00:30:00.000Z,2024-10-27T00:30:00.000Z\nfirst,SQLite,Europe/London,1729989000,1729992600,1729989000\nsecond,JS Date,Europe/London,2024-10-27T01:30:00Z,2024-10-27T00:30:00.000Z,2024-10-27T01:30:00.000Z\nsecond,SQLite,Europe/London,1729992600,1729992600,1729992600";
  const fixtures = {
    matrix:[['London rollback','伦敦 · 两端共同偏差',sample],['London retest','伦敦 · 修复后复测',rerun],['Mixed time zones','4 个时区 · 混合问题',mixed],['JS Date and SQLite','实测 · JS 与 SQLite',captured]],
    compare:[
      ['London · Yuga #761','伦敦 · Yuga #761','Europe/London','2024-10-27T01:30:00Z','2024-10-27T00:30:00Z'],
      ['New York · ClickHouse #137344','纽约 · ClickHouse #137344','America/New_York','1730615400','1730611800'],
      ['Berlin · Memgraph #5604','柏林 · Memgraph #5604','Europe/Berlin','2024-10-27T02:30+01:00[Europe/Berlin]','2024-10-27T02:30+02:00[Europe/Berlin]'],
      ['New York · Skipped time','纽约 · 不存在的时间','America/New_York','2024-03-10T02:30',''],
      ['Lord Howe · Two occurrences','豪勋爵岛 · 重复时刻','Australia/Lord_Howe','2026-04-05T01:45',''],
      ['Kathmandu · Exact match','加德满都 · 时刻一致','Asia/Kathmandu','2026-01-01T00:15+05:45','2025-12-31T18:30Z']
    ],
    elapsed:[['Berlin · Spring alarm','柏林 · 春季闹钟','Europe/Berlin','2025-03-29T20:00','2025-03-30T10:00'],
      ['Lord Howe · Fall alarm','豪勋爵岛 · 秋季闹钟','Australia/Lord_Howe','2026-04-04T20:00','2026-04-05T10:00']],
    scan:[['New York · 2027','纽约 · 2027','America/New_York','2027'],['Lord Howe · 2026','豪勋爵岛 · 2026','Australia/Lord_Howe','2026'],['Apia · 2011','阿皮亚 · 2011','Pacific/Apia','2011'],['Hong Kong · 2027','香港 · 2027','Asia/Hong_Kong','2027']]
  };
  const states={};
  let fromFile=false, selected=0, search='', uploadID=0, noteTimer, custom='', lastMode='', sourceLabel='';
  const names=()=>({matrix:t('Schedule audit','跨平台检测'),compare:t('Timestamp','单条诊断'),elapsed:t('Duration','时长核验'),scan:t('Transitions','时区扫描')});
  function loadPreset(n){
    const [, , a,b,c]=fixtures[mode][n];
    states[mode]={index:n,values:mode==='matrix'?[a]:[a,b,c||'']};
    restore();
  }
  function restore(resetFilters=true){
    const {values:v}=states[mode];
    if(mode==='matrix'){
      $('data').value=v[0];
      if(resetFilters){$('search').value=search='';issuesOnly=false;page=0;}
    }else [$('zone').value,$('first').value,$('second').value]=v;
    renderUI();run();
  }
  function getValues(){return (mode==='matrix'?['data']:['zone','first','second']).map(id=>$(id).value);}
  function switchMode(m){
    if(m===mode&&states[m])return;
    mode=m;lastMode='';
    if(states[m])restore(false);else loadPreset(0);
  }
  function changed(){
    states[mode]={index:-1,values:getValues()};renderUI();reset();
    headline(t('Ready to check','待检查'),t('Submit the updated values to see the result.','输入已更改，请运行检查。'),'info');
    $('exportBtn').disabled=true;$('export').hidden=true;
    text('scope',names()[mode]);text('zoneText',$('zone').value);
  }
  function renderUI(){
    const bulk=mode==='matrix', scan=mode==='scan', duration=mode==='elapsed';
    const idx=states[mode].index, captured=bulk&&idx===3;
    const kind=captured?'recorded':idx===-1?(bulk?'imported':'custom'):bulk?'synthetic':'example';
    sourceLabel=({recorded:t('Recorded run','实测记录'),synthetic:t('Sample data','模拟数据'),example:t('Example','示例'),custom:t('Custom','自定义'),imported:t('Imported','已导入')})[kind];
    recordType=captured?'recorded · Node 24.22.2 + SQLite 3.54.0':kind;
    $('status').dataset.source=kind;
    text('status',sourceLabel);text('modeName',names()[mode]);
    document.title='ChronoGuard · '+names()[mode];document.documentElement.lang=zh?'zh-CN':'en';
    text('language',t('中文','English'));text('guideText',t('Guide','指南'));
    $('helpButton').setAttribute('aria-label',t('Guide','指南'));
    document.querySelectorAll('nav button').forEach(b=>{
      text('nav-'+b.dataset.mode,names()[b.dataset.mode]);b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
    });
    $('preset').replaceChildren();
    fixtures[mode].forEach((v,i)=>{add($('preset'),'option',v[zh?1:0]).value=String(i);});
    const customName=bulk?t('My records','我的记录'):names()[mode];
    if(idx===-1||bulk&&custom){
      const opt=add($('preset'),'option',customName);opt.value='-1';opt.disabled=idx===-1;
    }
    $('preset').value=String(idx);
    text('title',idx>=0?fixtures[mode][idx][zh?1:0]:customName);
    $('preset').setAttribute('aria-label',t('Choose a dataset or example','切换数据集或示例'));
    $('bodygrid').className='bodygrid'+(bulk?'':' edit');
    $('editor').hidden=bulk;$('importBtn').hidden=!bulk;$('secondGroup').hidden=scan;
    text('importText',idx===-1?t('Edit records','编辑记录'):t('Import records','导入记录'));
    text('exportText',t('Export','导出'));text('exportTitle',t('Export results','导出结果'));
    text('tableLabel',t('Import records','导入记录'));text('template',t('Download template','下载模板'));
    text('upload',t('Choose a CSV or JSON file, or drop it here','选择 CSV 或 JSON 文件，或拖到这里'));
    text('paste',t('Paste or edit records','粘贴或编辑记录'));
    text('schema',t('Use id, platform, zone, expected, actual and optionally after. Each task and platform pair must be unique. Up to 2,000 rows and 1 MiB.','使用 id、platform、zone、expected、actual 和可选的 after 列。任务与平台组合必须唯一。最多 2,000 行且不超过 1 MiB。'));
    text('clear',t('Clear','清空'));text('auditNow',t('Run audit','开始检测'));
    text('editTitle',scan?t('Scan a year','按年扫描'):duration?t('Start and end','起止时刻'):t('Compare timestamps','比较时刻'));
    text('zoneLabel',t('IANA time zone','IANA 时区'));
    text('firstLabel',scan?t('Year','年份'):duration?t('Start','起点'):t('Expected time','目标时刻'));
    text('secondLabel',duration?t('End','终点'):t('Recorded time (optional)','读回时刻（选填）'));
    text('hint',scan?t('Use a year between 1970 and 2099. Times follow your browser’s zone rules.','支持 1970 至 2099 年，按浏览器的时区规则计算。'):t('Enter ISO, local time, or Unix seconds or milliseconds. Include an offset to select a repeated time.','可填 ISO、当地时间或 Unix 秒、毫秒值。用偏移量区分重复时刻。'));
    text('action',duration?t('Calculate duration','计算时长'):scan?t('Scan year','扫描时区'):t('Check time','检查时刻'));
    text('saveText',t('JSON report','JSON 报告'));text('planText',t('Proposed UTC targets','建议的 UTC 目标'));
    text('saveHint',t('Original inputs and results. Review before sharing.','包含原始输入与检测结果，分享前请检查。'));
    text('planHint',t('Review one-off corrections. No tasks will be rescheduled.','仅生成一次性任务的修正建议，不会自动重排。'));
    text('copyHint',t('Copy a short summary for a bug report.','复制可放进问题报告的摘要。'));
    text('testHint',t('Node.js test suite for your own read-back adapter.','使用你自己的读写适配器运行 Node.js 测试。'));
    text('copyText',t('Copy summary','复制摘要'));text('copyCmdLabel',t('Copy','复制'));
    $('copyCmd').setAttribute('aria-label',t('Copy CLI command','复制命令行'));
    $('search').placeholder=t('Find a record','搜索记录');$('search').setAttribute('aria-label',$('search').placeholder);
    text('helpLabel',t('Using ChronoGuard','使用指南'));
    $('help').replaceChildren();
    [
      t('Select the title to switch examples. Select a row to compare its timestamps. Import records accepts a file or pasted text. Editing an example creates a custom dataset.','点击标题切换示例，点击记录查看详情。可以选择文件或直接粘贴数据。修改示例后会创建自定义数据集。'),
      t('JS + SQLite is a saved run. The mobile examples are synthetic. No device is contacted. Record requested and registered times at the same stage on each platform. Keep delivery observations separate.','JS 与 SQLite 案例为留存的实测记录，手机案例为模拟数据，未连接设备。请在各平台的同一环节记录请求和登记时刻，通知实际送达时间应单独核对。'),
      t('CSV or JSON array · id, platform, zone, expected, actual, after (optional). Use a unique id + platform pair. Use Z, a numeric offset or Unix time. Empty actual means missing. An empty after is unverified.','CSV 或 JSON 数组的字段为 id、platform、zone、expected、actual 和可选的 after。id 与 platform 组合必须唯一。时间须带 Z、偏移量或为 Unix 时间。actual 留空表示记录缺失，after 留空表示未复测。'),
      t('A shared error means the same ID and expected instant on two or more platforms produced the same wrong instant. Counts refer to rows. Differences are read-back minus target, with zero tolerance.','共同偏差指同一任务、相同目标时刻在至少两个平台上得到同一个错误时刻。数量按行统计，偏差为读回值减目标值，按毫秒精确比较。'),
      t('The UTC plan lists proposed one-off targets for unresolved rows with explicit expected instants. It never writes to a device. Check that the request is current before using a suggestion.','修正建议仅包含仍有问题且目标明确的一次性任务。不会自动写入设备。请先核对任务是否仍然有效，切勿把一次性 UTC 目标用作每日重复规则。'),
      t('Run downloaded tests with node --test regression.test.cjs and Node 20+. Put adapter.cjs beside the test. Export an async function (iso, zone, {id, platform}) returning the real read-back as an ISO string with offset or a Date. Only resolved targets are exported.','用 Node 20+ 执行 node --test regression.test.cjs。同目录放置 adapter.cjs，导出异步函数 (iso, zone, {id, platform})，接入实际系统，返回带偏移的 ISO 字符串或 Date。仅导出能确定目标时刻的记录。'),
      t('Scans sample offsets every six hours. Closely spaced changes may be missed. Future rules can change. The report includes input data. Check it before sharing. Closing this file clears your work.','每六小时采样一次偏移量，可能漏掉密集变化。未来规则可能调整。导出报告包含输入记录，分享前请检查。关闭页面后不会保留数据。')
    ].forEach(v=>add($('help'),'p',v));
    text('foot',t('Local processing. No uploads.','本机处理 · 无追踪 · 不上传数据'));
  }
  const statuses = s => ({
    match:t('Match','一致'),drift:t('Drift','偏差'),missing:t('Missing','缺失'),gap:t('Gap','跳时缺口'),
    fold:t('Ambiguous','重复时刻'),conflict:t('Conflict','偏移冲突'),error:t('Invalid','格式错误'),resolved:t('Resolved','已定位')
  })[s] || '—';
  function seconds(ms){
    return ms==null?'—':(ms>0?'+':'')+String(ms/1000).replace('-','−')+t(' s',' 秒');
  }
  const clock=p=>p.iso.slice(11,19)+(p.epochMs%1000?p.iso.slice(19,23):'')+'Z';
  const short = p=>p.iso.replace('.000Z','Z');
  function clearPlot(){
    for(const id of ['diagram','options','plotFoot','zoneText','badge','scope']) $(id).replaceChildren();
  }
  function reset(){
    data=null;cases=[];summary='';
    clearPlot();$('notify').textContent='';
    for(const id of ['manual','tableArea','test','cmd','plan']) $(id).hidden=true;
    $('export').hidden=false;$('exportBtn').disabled=false;
  }
  function headline(title,description,cls=''){
    $('results').className=cls;text('headline',title);text('explain',description);
    summary=[title,description].join('\n');
  }
  function row(label,value){
    const r=add($('diagram'),'div','','row');
    add(r,'b',label);add(r,'span',value,'when');
  }
  function dial(a,b,l,r,join='→'){
    const d=add($('diagram'),'div','','dial');
    const left=add(d,'div');add(left,'small',l);add(left,'b',a);
    add(d,'span',join);const right=add(d,'div');add(right,'small',r);add(right,'b',b);
  }
  function foot(a,b){
    $('plotFoot').className='';
    $('plotFoot').replaceChildren();add($('plotFoot'),'span',a);add($('plotFoot'),'span',b);
  }
  function magnitude(ms){
    const n=Math.abs(ms);
    for(const [d,en,cn] of [[86400000,'d',' 天'],[3600000,'h',' 小时'],[60000,'m',' 分钟'],[1000,'s',' 秒']])
      if(n>=d&&n%d===0)return (n/d)+t(en,cn);
    return n>=1000?n/1000+t('s',' 秒'):n+t('ms',' 毫秒');
  }
  function drift(ms){
    if(ms===0)return t('Exact match','时刻一致');
    const x=magnitude(ms);
    return ms<0?t(x+' early','提前 '+x):t(x+' late','延后 '+x);
  }
  function track(actual,target,z){
    const a=actual.epochMs<target.epochMs?actual:target,b=a===actual?target:actual;
    const diff=b.epochMs-a.epochMs;
    text('zoneText',z);
    const day=p=>p.iso.slice(0,10);
    text('badge',day(a)===day(b)?day(a)+' · UTC':t('UTC timeline','UTC 时间轴'));
    if(diff===0){
      dial(clock(target),clock(actual),t('Expected','目标'),t('Recorded','读回'),'=');
      foot(t('Local time','当地时间'),a.local.replace('T',' ')+' '+a.offset);return;
    }
    if(day(a)!==day(b)||diff<1000||diff%1000!==0){
      row(t('Expected','目标'),short(target));row(t('Recorded','读回'),short(actual));
      row(t('Difference','差值'),seconds(actual.epochMs-target.epochMs));return;
    }
    const chart=add($('diagram'),'div','','chart'),ticks=add(chart,'div','','ticks');
    ticks.setAttribute('aria-hidden','true');
    for(let j=0;j<=100;j++)add(ticks,'span','',j%5===0?'tick major':'tick').style.left=j+'%';
    add(chart,'div','','band');
    for(const p of [a,b]){
      const marker=add(chart,'div','',p===target?'flag target':'flag');
      marker.style.left=p===a?'20%':'80%';
      add(marker,'b',p===target?t('Expected','目标'):t('Recorded','读回'));
      add(marker,'span',clock(p));
    }
    if(a.offset!==b.offset){
      const year=Number(a.local.slice(0,4));
      const change=year>=1970&&year<=2099?fp.scan(z,year).find(x=>Date.parse(x.at)>a.epochMs&&Date.parse(x.at)<=b.epochMs):null;
      if(change){
        const pos=20+60*(Date.parse(change.at)-a.epochMs)/diff;
        if(pos<78){
          const cut=add(chart,'div','','cut');cut.style.left=pos+'%';
          if(pos>39&&pos<61){
            add(cut,'span',change.kind==='fold'?t('Clock rollback','时钟回拨'):t('Clock advance','时钟前跳'));
            add(cut,'b',change.at.slice(11,19)+'Z');
          }
        }
      }
    }
    add(chart,'span',magnitude(diff),'interval');
    const local=p=>p.local.slice(11)+'  UTC'+p.offset;
    foot(local(a),local(b));
    $('plotFoot').className='aligned';
  }
  function button(label,click){
    const btn=add($('options'),'button',label);btn.type='button';btn.onclick=click;
  }
  function actions(title,fix,cmd){
    text('fixTitle',title);text('fix',fix);$('test').hidden=!cases.length;
    text('testText',t('Regression tests','回归测试')+' ('+cases.length+')');
    $('cmd').hidden=!cmd;text('command',cmd?'node bin/chronoguard.cjs '+cmd:'');
  }
  function pair(x,actual){
    try{return fp.check(x.zone,x.expected,actual);}catch{return null;}
  }
  function matrixView(x){
    clearPlot();
    if(!x){
      headline(t('No matching records','无匹配记录'),t('Clear the search or change the filter.','清除搜索内容或更改筛选条件。'),'info');
      text('scope',t('Filtered view','筛选结果'));text('zoneText',t('All loaded records','所有已载入记录'));
      row(t('Records','记录'),data.total);return;
    }
    const status=x.afterStatus||x.status, isAfter=!!x.afterStatus;
    const ms=isAfter?x.afterDeltaMs:x.deltaMs;
    const result=pair(x,isAfter?x.after:x.actual);
    const ok=status==='match', corrected=ok&&x.status!=='match';
    const original=states.matrix.index;
    text('scope',x.id+'  /  '+x.platform+(isAfter?t('  /  Retest','  /  复测'):''));
    text('zoneText',x.zone);
    let heading=corrected?t('Fixed','已修复'):ms==null?statuses(status):drift(ms);
    let note=({
      match:t('The recorded time matches the requested instant.','读回值与目标时刻相同。'),
      missing:t('This platform did not supply a read-back value.','该平台未提供读回记录。'),
      gap:t('This local time was skipped when the clock moved forward.','时钟前跳，跳过了这个当地时间。'),
      fold:t('This local time occurred twice. Include an offset to identify the intended instant.','当地时间重复，请补上偏移量确定是哪一次。'),
      conflict:t('The offset and time zone disagree. Check the original timestamp.','偏移量与时区不一致，请核对原始时间。'),
      error:x.error||t('Review this input.','请检查此项输入。'),
      drift:result?.sameWall?t('The local clock reads '+result.expected.local.slice(11,16)+' twice. The two values refer to different UTC instants.','当地钟面两次显示 '+result.expected.local.slice(11,16)+'，但对应不同的 UTC 时刻。'):
        t('The recorded instant differs from the requested time by '+magnitude(ms)+'.','记录与目标时刻相差 '+magnitude(ms)+'。')
    })[status];
    if(x.shared&&!isAfter){
      note=result?.sameWall?t('Multiple platforms recorded the same wrong instant. Both times display as '+result.expected.local.slice(11,16)+' locally.','多个平台记录了同一个错误时刻，两个时刻在当地均显示为 '+result.expected.local.slice(11,16)+'。'):t('Multiple platforms recorded the same incorrect timestamp for this task.','多个平台为此任务记录了相同的错误时刻。');
    }
    if(corrected)note=t('The first read was '+(x.deltaMs==null?statuses(x.status).toLowerCase():drift(x.deltaMs))+'. The retest matches the target.','原记录'+(x.deltaMs==null?statuses(x.status):drift(x.deltaMs))+'，复测结果与目标一致。');
    if(isAfter&&x.status==='match'&&!ok)note=t('This record originally matched. It failed on retest.','此记录首次通过，复测出现了新问题。');
    headline(heading,note,ok?'ok':'');
    if(ms!=null && result?.actual?.instant&&result.expected.instant){
      track(result.actual.instant,result.expected.instant,x.zone);
    }else{
      row(t('Expected','目标'),x.expected||'—');row(t('Recorded','实际'),(isAfter?x.after:x.actual)||'—');
      if(x.error)row(t('Input error','输入错误'),x.error);
    }
    if(original===0||original===1) button(original===0?t('View retest →','查看复测 →'):t('← Original run','← 修复前'),()=>loadPreset(1-original));
    if(x.actual&&x.status!=='error')button(isAfter?t('Inspect original','查看原始记录'):t('Inspect time','诊断时刻'),()=>inspectRecord(x));
    if(isAfter&&x.afterStatus!=='error')button(t('Inspect retest','诊断复测'),()=>inspectRecord(x,true));
  }
  function matrix(){
    const r=data=audit(states.matrix.values[0]);
    const bad=r.pending+r.regressed;
    if(selected>=r.rows.length)selected=0;
    const file=['shared.csv','retest.csv','mixed.csv','observed.csv'][states.matrix.index];
    for(const x of r.rows){
      try{
        if(!x.id||!x.platform||!/(?:Z|[+-]\d\d:\d\d(?::\d\d)?)(?:\[[^\]]+\])?$|^(?:(?:s|ms):)?\d+$/.test(x.expected))continue;
        cases.push({id:x.id,platform:x.platform,zone:x.zone,expected:fp.resolve(x.zone,x.expected).iso});
      }catch{/* Targets without a known instant cannot form an assertion. */}
    }
    const observed=states.matrix.index===3;
    actions(observed?t('Recorded run','实测环境'):t('Next step','下一步'),
      observed?t('Node 24.22.2 and SQLite 3.54.0 picked opposite occurrences of 01:30. UTC strings and Unix seconds preserved both instants.','Node 24.22.2 与 SQLite 3.54.0 分别选择了不同的 01:30。改存 UTC 字符串和 Unix 秒后两个时刻均正确。'):
      bad?t('Keep one-off deadlines in UTC. Rerun your application and put the measured result in the after column.','将一次性任务存为 UTC，重新运行应用，在 after 列填入新的实测结果。'):
      t('Export the test suite and run it against your own storage or scheduling code.','导出回归测试，接入你的存储或调度代码。'),
      'audit '+(file?'examples/'+file:'records.csv'));
    $('plan').hidden=!bad;
    refreshTable();
  }
  function inspectRecord(x,after=false){
    states.compare={index:-1,values:[x.zone,x.expected,after?x.after:x.actual]};
    lastMode='matrix';mode='compare';restore();
    $('editor').scrollIntoView({block:'nearest'});
  }
  function refreshTable(){
    $('tableArea').hidden=false;
    const q=search.trim().toLowerCase();
    const view=data.rows.map((r,i)=>({r,i})).filter(({r})=>
      (!issuesOnly||r.status!=='match'||r.afterStatus&&r.afterStatus!=='match')&&
      (!q||[r.id,r.zone,r.platform,r.expected,r.actual,r.after].some(v=>v.toLowerCase().includes(q))));
    text('detailsTitle',t('Records','记录')+' · '+view.length);
    const {total,passed,failed,shared,fixed,regressed,pending,rows}=data;
    const retested=rows.filter(x=>x.afterStatus).length;
    text('totals',retested?t(fixed+' fixed   /   '+regressed+' new   /   '+pending+' unresolved',fixed+' 条已修复 · '+regressed+' 条新增 · '+pending+' 条待解决'):
      t(passed+' matched   /   '+failed+' flagged'+(shared?'   /   '+shared+' shared':''),passed+' 条一致 · '+failed+' 条异常'+(shared?' · '+shared+' 条共同偏差':'')));
    text('filter',issuesOnly?t('Show all','显示全部'):t('Issues only','仅问题记录'));
    $('filter').setAttribute('aria-pressed',String(issuesOnly));
    $('thead').replaceChildren();$('tbody').replaceChildren();
    const tr=add($('thead'),'tr');
    [t('Task','任务'),t('Platform','平台'),t('Expected · UTC','目标 · UTC'),t('Recorded · UTC','读回 · UTC'),t('Result','初次结果'),t('Retest','复测')].forEach(h=>add(tr,'th',h));
    const labels=Array.from(tr.children,th=>th.textContent);
    const entries=view.slice(page*12,page*12+12);
    if(!entries.some(e=>e.i===selected))selected=entries[0]?.i??-1;
    const show=(row,p,v)=>{
      const cell=add(row,'td',p?clock(p):v||'—','mono');
      if(p){add(cell,'small',p.iso.slice(0,10));cell.title=v;}
      else if(v)add(cell,'small',t('Original input','原始输入'));
    };
    const choose=i=>{
      selected=i;
      for(const row of $('tbody').children){
        row.className=+row.dataset.key===i?'active':'';
        row.children[0].children[0].setAttribute('aria-pressed',String(+row.dataset.key===i));
      }
      matrixView(rows[i]);
    };
    for(const {r:x,i} of entries){
      const row=add($('tbody'),'tr');row.dataset.key=String(i);
      const btn=add(add(row,'td'),'button',x.id||'—','rowlink');
      btn.setAttribute('aria-label',t('Inspect ','诊断 ')+(x.id||'—')+' / '+(x.platform||'—'));
      row.onclick=()=>choose(i);
      add(add(row,'td',x.platform||'—'),'small',x.zone);
      const before=pair(x,x.actual);
      show(row,before?.expected?.instant,x.expected);show(row,before?.actual?.instant,x.actual);
      const result=add(row,'td');
      add(result,'strong',x.deltaMs?seconds(x.deltaMs):statuses(x.status),x.status==='match'?'pass':'');
      if(x.shared)add(result,'small',t('Shared drift','共同偏差'));
      const after=add(row,'td');
      if(x.afterStatus){
        const fixed=x.status!=='match'&&x.afterStatus==='match';
        const regression=x.status==='match'&&x.afterStatus!=='match';
        add(after,'strong',fixed?t('Fixed','已修复'):regression?t('Regression','新增问题'):statuses(x.afterStatus),x.afterStatus==='match'?'pass':'');
        add(after,'small',x.afterDeltaMs?seconds(x.afterDeltaMs):x.after);
      }else add(after,'strong',t('Not run','未复测'),'waiting');
      Array.from(row.children).forEach((cell,k)=>{cell.dataset.label=labels[k];});
    }
    choose(selected);
    $('empty').hidden=!!entries.length;text('empty',t('No records match this filter.','没有符合条件的记录。'));
    $('pagination').hidden=view.length<=12;
    $('prev').disabled=!page;$('next').disabled=(page+1)*12>=view.length;
    text('page',String(page+1)+' / '+Math.ceil(view.length/12));
  }
  const shell = value => /^[\w./:+-]+$/.test(value)? value : "'"+value.replace(/'/g,"'\\''")+"'";
  function compare(z,a,b){
    data=fp.check(z,a,b);
    const r=data, s=r.status;
    const title={
      match:t('Exact match','时刻一致'),drift:seconds(r.deltaMs),fold:t('Two possible instants','对应两个时刻'),
      gap:t('No such local time','当地时间不存在'),conflict:t('Offset conflict','偏移量不匹配'),resolved:t('One instant selected','已确定时刻')
    }[s];
    const desc={
      match:t('Both values identify the same instant.','两个值指向同一个绝对时刻。'),
      drift:r.sameWall?t('The clock looks identical. The UTC instants differ.','钟面时间完全相同，但实际对应不同的 UTC 时刻。'):t('The recorded instant differs from the requested one.','读回时刻与目标不一致。'),
      fold:t('The clock went back. Select the intended occurrence.','时钟发生回拨，请选择要使用的时刻。'),
      gap:t('The clock jumped past this time.','时钟跳过了这个当地时间。'),
      conflict:t('The offset does not apply at this wall time in the named zone.','该时区在这个当地时间不使用所填的偏移量。'),
      resolved:t('Enter a read-back value to compare it with this target.','输入读回值，即可与目标时刻进行比较。')
    }[s];
    text('scope',statuses(s));text('zoneText',z);headline(title,desc,s==='match'?'ok':s==='resolved'?'info':'');
    if(r.deltaMs)track(r.actual.instant,r.expected.instant,z);
    for (const [label,v] of [[t('Target','目标'),r.expected],[t('Read-back','读回'),r.actual]]) {
      if(!v)continue;
      if(v.instant){
        row(label,v.local+' '+v.instant.offset);row('UTC',short(v.instant));
      }else{
        row(label,v.local);
        v.candidates.forEach((p,i)=>{
          row('UTC'+p.offset,short(p));
          button(t('Use ','采用 ')+short(p),()=>{
            $(v===r.expected?'first':'second').value=p.iso;changed();run();
          });
        });
      }
    }
    const targets=r.expected.kind==='fold' ? r.expected.candidates : r.expected.instant ? [r.expected.instant] : [];
    if(r.expected.kind!=='conflict') cases=targets.map((p,i)=>({id:'case-'+(i+1),platform:'app',zone:z,expected:p.iso}));
    if(r.expected.instant) button(t('Copy target UTC','复制目标 UTC'),()=>copy(r.expected.instant.iso));
    let fix=t('Store absolute deadlines as UTC. Keep the IANA zone separately for display and future wall-clock rules.','一次性任务用 UTC 保存绝对时刻。另存 IANA 时区，用于展示和按当地时间重复的规则。');
    if(s==='gap')fix=t('Reject this local time or define how your product handles it. A shift or skip needs an explicit policy.','请拒绝这个时间，或明确规定遇到不存在的时间应跳过还是顺延。');
    if(s==='conflict')fix=t('Check which zone and offset the source intended. Do not silently discard either.','核对来源系统传入的时区与偏移量，不要默默丢弃任一信息。');
    if(s==='fold')fix=t('Use an explicit offset for each occurrence. Export both instants to test a round trip.','为每一次出现指定明确的偏移量。可导出两条测试，检查两个时刻是否被合并。');
    actions(t('What to check','核查建议'),fix,'check '+[z,a,b].filter(Boolean).map(shell).join(' '));
  }
  function duration(z,a,b){
    data=fp.elapsed(z,a,b);
    const r=data, hours=ms=>String(+(ms/3600000).toFixed(6))+t(' h',' 小时');
    text('scope',t('Elapsed time','实际经过'));text('zoneText',z);headline(hours(r.elapsedMs),
      t('The clock shows '+hours(r.wallMs)+'. Offset change accounts for '+seconds(r.differenceMs)+'.',
        '钟面相差 '+hours(r.wallMs)+'，时区偏移变化使实际时长相差 '+seconds(r.differenceMs)+'。'),r.differenceMs?'':'ok');
    dial(hours(r.wallMs),hours(r.elapsedMs),t('Wall clock','钟面时间'),t('Actual time','实际经过'));
    row(t('Start UTC','起点 UTC'),short(r.start));row(t('End UTC','终点 UTC'),short(r.end));
    row(t('Offset','偏移量'),r.start.offset+' → '+r.end.offset);
    row(t('Duration','实际时长'),seconds(r.elapsedMs));
    actions(t('Check your countdown','倒计时校验'),t('Build each endpoint on its own local date, resolve it to UTC, then subtract. For a running duration timer use a monotonic clock.','先按各自日期确定起止时刻，转换为 UTC 后相减。持续计时的倒计时器宜使用单调时钟。'),'elapsed '+[z,a,b].map(shell).join(' '));
  }
  function scan(z,y){
    if(!/^\d{4}$/.test(y))throw new Error(t("Enter a four-digit year.","请填写四位年份。"));
    const events=fp.scan(z,Number(y));
    data={zone:z,year:Number(y),events};
    for(const e of events) for(const p of e.cases) cases.push({id:'probe-'+(cases.length+1),platform:'app',zone:z,expected:p.iso});
    text('scope',t('Transitions','时区扫描'));text('zoneText',z);text('badge',y);headline(t(cases.length+' test inputs',cases.length+' 个测试输入'),
      t(events.length+' offset changes detected. Local intervals exclude the end.','共发现 '+events.length+' 次偏移变化。下方为当地时间区间，不含右端点。'),'info');
    for (const e of events) {
      row(statuses(e.kind)+' · '+seconds(e.changeSeconds*1000),e.localStart.replace('T',' ')+' → '+e.localEnd.replace('T',' '));
      button(t('Inspect ','诊断 ')+e.sampleLocal.replace('T',' '),()=>{
        lastMode='scan';
        states.compare={index:-1,values:[z,e.sampleLocal,'']};mode='compare';restore();
      });
    }
    if (!events.length)row(t('Coverage','覆盖范围'),t('No transition probes','无时钟切换测试点'));
    actions(t('Test your application','接入应用测试'),t('The generated suite checks exact instants around each change. Run it against your own adapter. JSON also contains unresolved local examples.','生成的测试会检查时钟变化前后的绝对时刻。请用实际应用的适配器运行。JSON 中还包括重复或不存在的当地时间。'),'scan '+shell(z)+' '+Number(y));
  }
  function run(){
    reset();
    try{
      const [z,a,b]=getValues().map(x=>x.trim());
      ({matrix,compare,elapsed:duration,scan})[mode](z,a,b);
    }catch(error){
      reset();$('exportBtn').disabled=true;$('export').hidden=true;
      text('scope',t('Check input','请检查输入'));
      headline(t('Cannot resolve','无法解析'),error.message);
      text('zoneText',t('Input requirements','输入要求'));
      row(t('Time zone','时区'),'Europe/London');
      row(t('Timestamp','时刻'),'2024-10-27T01:30:00Z');
    }
    if(mode==='compare'&&lastMode)button(t('← Back to ','← 返回')+names()[lastMode],()=>switchMode(lastMode));
  }
  function notify(message){
    clearTimeout(noteTimer);text('notify',message);
    noteTimer=setTimeout(()=>text('notify',''),5800);
  }
  function download(file,body,type){
    const url=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}));
    const a=add(document.body,'a');a.href=url;a.download=file;a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  async function copy(value){
    $('manual').hidden=true;
    try{
      await navigator.clipboard.writeText(value);notify(t('Copied.','已复制。'));
    }catch{
      $('manual').hidden=false;$('manual').value=value;$('manual').select();
      notify(t('Use ⌘C or Ctrl+C to copy the selected text.','请按 ⌘C 或 Ctrl+C 复制选中的文字。'));
    }
  }
  async function upload(file){
    if(!file)return;
    const ticket=++uploadID;
    text('fileError','');$('auditNow').disabled=true;
    try{
      if(file.size>1048576)throw new Error(t('File exceeds 1 MiB.','文件超过 1 MiB。'));
      let body;
      try{body=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
      catch{throw new Error(t('Use a UTF-8 file.','请使用 UTF-8 文件。'));}
      if(ticket!==uploadID||mode!=='matrix')return;
      $('data').value=body;fromFile=true;
      $('auditNow').disabled=false;
    }catch(e){if(ticket===uploadID)text('fileError',e.message);}
  }
  function report(){
    return {tool:'ChronoGuard',version:'0.2.0',mode,source:recordType,results:data};
  }
  function openImport(){
    fromFile=false;uploadID++;$('auditNow').disabled=false;
    $('data').value=states.matrix.values[0];text('fileError','');
    $('importDialog').showModal();
  }
  $('importBtn').onclick=openImport;
  $('exportBtn').onclick=()=>$('exportDialog').showModal();
  $('helpButton').onclick=()=>$('helpDialog').showModal();
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
  $('importDialog').onclose=()=>{uploadID++;$('data').value=states.matrix.values[0];};
  $('clear').onclick=()=>{$('data').value='';$('data').oninput();$('data').focus();};
  $('data').oninput=()=>{uploadID++;$('auditNow').disabled=false;text('fileError','');};
  $('auditNow').onclick=()=>{
    const body=$('data').value;
    try{ audit(body); }catch(e){text('fileError',e.message);return;}
    if(fromFile||body!==states.matrix.values[0]){
      custom=body;states.matrix={index:-1,values:[custom]};selected=0;
    }
    $('importDialog').close();restore();
  };
  $('template').onclick=()=>download('records.csv',sample+'\n','text/csv');
  $('file').onchange=e=>{upload(e.target.files[0]);e.target.value='';};
  $('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('drag');};
  $('drop').ondragleave=()=>$('drop').classList.remove('drag');
  $('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');upload(e.dataTransfer.files[0]);};
  $('search').oninput=()=>{search=$('search').value;page=0;refreshTable();};
  $('filter').onclick=()=>{issuesOnly=!issuesOnly;page=0;refreshTable();};
  $('prev').onclick=()=>{page--;refreshTable();};
  $('next').onclick=()=>{page++;refreshTable();};
  $('copyCmd').onclick=()=>copy($('command').textContent);
  $('save').onclick=()=>{$('exportDialog').close();download('chronoguard-'+mode+'.json',JSON.stringify(report(),null,2)+'\n','application/json');};
  $('copy').onclick=()=>{
    $('exportDialog').close();
    const rows=mode==='matrix'?[data.total+' records, '+data.failed+' original failures, '+data.pending+' pending, '+data.regressed+' regressions.','Selected: '+$('scope').textContent]:[];
    return copy(['ChronoGuard 0.2.0 · '+recordType,...rows,summary,$('fix').textContent,$('command').textContent].join('\n\n'));
  };
  $('plan').onclick=()=>{
    $('exportDialog').close();
    const plan=window.ChronoMatrix.plan(states.matrix.values[0]);
    plan.source=recordType;
    if(plan.count)download('proposed-targets.json',JSON.stringify(plan,null,2)+'\n','application/json');
    notify(t('Proposals: '+plan.count+'. No usable target: '+plan.unresolvedWithoutTarget+'. Review before use. No task has been rescheduled.', '生成 '+plan.count+' 条建议，另有 '+plan.unresolvedWithoutTarget+' 条缺少有效目标。请先核对，未自动重排任务。'));
  };
  $('test').onclick=()=>{
    try{
      $('exportDialog').close();
      download('regression.test.cjs',window.ChronoRegression.generate(cases),'text/javascript');
      notify(t('Put adapter.cjs beside the download and run node --test regression.test.cjs. Open Guide for setup.','将 adapter.cjs 放在下载的测试旁边，执行 node --test regression.test.cjs。接入说明见指南。'));
    }catch(e){notify(e.message);}
  };
  $('lang').onclick=()=>{zh=!zh;renderUI();run();};
  $('preset').onchange=()=>{
    lastMode='';const idx=Number($('preset').value);selected=0;
    if(idx===-1&&mode==='matrix'&&custom){states.matrix={index:-1,values:[custom]};restore();}
    else if(idx>=0)loadPreset(idx);
  };
  document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>switchMode(b.dataset.mode));
  for(const id of ['zone','first','second'])$(id).oninput=changed;
  $('editor').onsubmit=e=>{e.preventDefault();run();};
  for(const z of new Set(['UTC','Asia/Hong_Kong','Europe/London','America/New_York','Australia/Lord_Howe',...(Intl.supportedValuesOf?.('timeZone')||[])]))
    add($('zones'),'option',z).value=z;
  switchMode('matrix');
})();
