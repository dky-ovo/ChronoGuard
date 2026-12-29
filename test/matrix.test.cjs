'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {audit} = require('../src/matrix.cjs');

const header = 'id,platform,zone,expected,actual';
const a = '2024-11-03T06:30Z', b = '2024-11-03T05:30Z';
const base = {id:'one',platform:'Android',zone:'America/New_York',expected:a,actual:b};
function matrix(...patches) {
  return audit(JSON.stringify(patches.map(fields => ({...base,...fields}))));
}

test('shared means same case, same expected instant and same wrong instant across platforms', () => {
  const {rows,...counts} = matrix(
    {after:a},
    {platform:'iOS',zone:'UTC',expected:1730615400,actual:1730611800000},
    {platform:'web',expected:'2024-11-03T01:30-05:00',actual:'2024-11-03T01:30-04:00',after:b},
    {platform:'watch',actual:'2024-11-03T05:30:00.001Z'},
    {platform:'tablet',expected:'2024-11-03T06:30:00.001Z'},
    {id:'another'},
    {platform:'desktop',actual:a,after:b},
    {platform:'terminal',actual:a},
    {platform:'console',actual:a,after:a}
  );
  assert.deepEqual(counts,{total:9,passed:3,failed:6,shared:3,fixed:1,regressed:1,pending:5});
  assert.deepEqual(rows.map(r=>r.shared),[true,true,true,false,false,false,false,false,false]);
  assert.deepEqual(rows[0],{...base,after:a,status:'drift',deltaMs:-3600000,afterStatus:'match',
    afterDeltaMs:0,shared:true,error:''});
  assert.equal(rows[1].expected,'1730615400');
  assert.equal(rows[1].actual,'1730611800000');
  assert.equal(rows[1].after,'');
  assert.equal(rows[1].afterStatus,null);
  assert.equal(rows[1].afterDeltaMs,null);
  assert.equal(rows[6].afterDeltaMs,-3600000);
});

test('quoted CSV preserves escaped quotes, CRLF, embedded commas and multiline fields', () => {
  const input = '\uFEFF"platform","id",zone,actual,expected,after\r\n' +
    '"Android, ""beta""","case\r\n1",UTC,' + b + ',' + a + ',' + a + '\r\n' +
    'iOS,"case\r\n1",UTC,' + b + ',' + a + '\r\n\r\n';
  const r = audit(input);
  assert.equal(r.rows[0].platform,'Android, "beta"');
  assert.equal(r.rows[0].id,'case\r\n1');
  assert.equal(r.shared,2);
  assert.equal(r.fixed,1);
  assert.equal(r.pending,1);
  assert.equal(r.rows[1].afterStatus,null);
});

test('empty read-backs remain missing, including explicit nulls, until successfully retested', () => {
  const r = audit(header + ',after\nx,iOS,UTC,s:0,,ms:0\ny,iOS,UTC,s:0,"",');
  assert.deepEqual(r.rows.map(row=>row.status),['missing','missing']);
  assert.deepEqual(r.rows.map(row=>row.deltaMs),[null,null]);
  assert.equal(r.fixed,1);
  assert.equal(r.pending,1);
  assert.equal(r.shared,0);
  const j = audit('\uFEFF  ' + JSON.stringify([{...base,actual:null,after:null}]));
  assert.equal(j.rows[0].status,'missing');
  assert.equal(j.rows[0].afterStatus,null);
});

test('ambiguous, skipped, conflicting and offset-free values never silently match UTC', () => {
  const fold = '2024-11-03T01:30', gap = '2024-03-10T02:30';
  const conflict = fold + '-06:00[America/New_York]';
  const r = matrix(
    {id:'1',actual:fold,after:a},
    {id:'2',actual:gap,after:fold},
    {id:'3',actual:conflict,after:gap},
    {id:'4',expected:fold,actual:a,after:a},
    {id:'5',expected:gap,actual:a},
    {id:'6',expected:conflict,actual:a},
    {id:'7',zone:'UTC',expected:'2024-11-03T06:30',actual:a},
    {id:'8',zone:'UTC',actual:'2024-11-03T06:30[UTC]'},
    {id:'9',actual:a,after:conflict}
  );
  assert.deepEqual(r.rows.map(p=>p.status),
    ['fold','gap','conflict','fold','gap','conflict','error','error','match']);
  assert.deepEqual(r.rows.map(p=>p.afterStatus),
    ['match','fold','gap','fold',null,null,null,null,'conflict']);
  assert.ok(r.rows.slice(0,8).every(p=>p.deltaMs === null));
  assert.equal(r.shared,0);
  assert.equal(r.fixed,1);
  assert.equal(r.regressed,1);
  assert.equal(r.pending,7);
});

test('row errors stay local and an invalid retest cannot erase a baseline result', () => {
  const r = matrix(
    {id:'x',actual:'invalid',after:a},
    {id:'y',actual:a,after:{value:a}},
    {id:'z',zone:'No/Such_Zone'},
    {id:'bad',expected:''},
    {id:'empty',platform:''},
    {id:'',actual:a},
    {id:'object',actual:[]},
    {id:42,actual:a}
  );
  assert.deepEqual(r.rows.map(p=>p.status),['error','match','error','error','error','error','error','match']);
  assert.equal(r.rows[0].afterStatus,'match');
  assert.equal(r.rows[1].afterStatus,'error');
  assert.match(r.rows[1].error,/after/);
  assert.equal(r.rows[7].id,'42');
  assert.equal(r.fixed,1);
  assert.equal(r.regressed,1);
  assert.equal(r.pending,5);
});

test('duplicate identities fail in either format and map keys cannot collide via delimiters', () => {
  assert.throws(() => matrix({},{}),/Duplicate/);
  assert.throws(() => audit(header + '\na,p,UTC,s:0,s:1\na,p,UTC,s:0,s:2'),/Duplicate/);
  const r = matrix({id:'a|b',platform:'c'},{id:'a',platform:'b|c'},
    {id:'__proto__',platform:'constructor'},{id:'__proto__',platform:'toString'});
  assert.equal(r.shared,2);
  assert.deepEqual(r.rows.map(p=>p.shared),[false,false,true,true]);
});

test('reject invalid tables, mismatched columns and unsupported object keys', () => {
  for (const bad of ['',header,'[]','{}','[null]','[{}]','[[]]','[{','[1]',
    header + '\nx,phone,UTC,s:0',header + '\nx,phone,UTC,s:0,"oops',
    header + '\nx,ph"one,UTC,s:0,s:1',header + '\nx,"phone"oops,UTC,s:0,s:1',
    header + ',id\nx,phone,UTC,s:0,s:1,x','id,zone,expected,actual\nx,UTC,s:0,s:1',
    header + ',constructor\nx,phone,UTC,s:0,s:1,x',
    '[{"id":"x","platform":"iOS","zone":"UTC","expected":"s:0","actual":"s:1","__proto__":{"bad":true}}]'
  ]) assert.throws(() => audit(bad),Error,bad);
  assert.equal(Object.prototype.bad,undefined);
  assert.throws(() => audit(null),TypeError);
});

test('limits measure UTF-8 bytes and data row count in CSV and JSON', () => {
  const prefix = header + '\n';
  const content = 'x,phone,UTC,s:0,s:1';
  assert.equal(audit(prefix + content.padEnd(1048576-prefix.length)).total,1);
  assert.throws(() => audit(prefix + content + '时'.repeat(350000)),/1 MiB/);
  const csv = prefix + Array.from({length:2000},(_,i)=>i+',phone,UTC,,').join('\n');
  assert.equal(audit(csv).total,2000);
  assert.throws(() => audit(csv + '\n2000,phone,UTC,,'),/2000/);
  assert.throws(() => audit(JSON.stringify(Array(2001).fill(base))),/2000/);
});

test('browser globals yield the same serialized report as the Node module', () => {
  const context = vm.createContext({TextEncoder});
  for (const file of ['foldprobe.cjs','matrix.cjs']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src',file),'utf8'),context);
  }
  const data = JSON.stringify([base,{...base,platform:'iOS',after:a}]);
  assert.equal(JSON.stringify(context.ChronoMatrix.audit(data)),JSON.stringify(audit(data)));
});

test('duplicate JSON keys cannot hide an earlier mismatch, even with Unicode escapes', () => {
  const record = JSON.stringify(base).slice(0,-1);
  for (const key of ['actual','act\\u0075al']) {
    assert.throws(() => audit('[' + record + ',"' + key + '":"' + a + '"}]'),
      /JSON row 1.*duplicate/i);
  }
  const tricky = matrix({id:'escaped " : } { \\', actual:a},
    {id:'valid', actual:{value:a, other:[{test:123}]},after:a});
  assert.deepEqual(tricky.rows.map(r=>r.status),['match','error']);
  assert.equal(tricky.rows[1].afterStatus,'match');
});
