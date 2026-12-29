'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');

function run(args, code = 0, zone = 'UTC') {
  const r = spawnSync(process.execPath, ['bin/chronoguard.cjs', ...args], {
    cwd: path.resolve(__dirname,'..'), encoding: 'utf8', timeout: 15000,
    env: {...process.env, TZ: zone}
  });
  assert.ifError(r.error);
  assert.equal(r.status,code,args.join(' ') + '\n' + r.stdout + r.stderr);
  if (code === 2) {
    assert.equal(r.stdout,'');
    return r.stderr;
  }
  assert.equal(r.stderr,'');
  return r.stdout;
}

function json(args, code, zone) {
  return JSON.parse(run([...args,'--json'],code,zone));
}

test('demo observes the Date round trip in London independently of the caller', () => {
  const rows = json(['demo'],0,'Pacific/Honolulu');
  assert.deepEqual(rows.map(p => p.local),['2024-10-27T01:30:00','2024-10-27T01:30:00']);
  assert.deepEqual(rows.map(p => p.deltaMs),[0,-3600000]);
  assert.deepEqual(rows.map(p => p.fixedDeltaMs),[0,0]);
  assert.equal(rows[0].reloaded,rows[1].reloaded);
  assert.notEqual(rows[0].fixed,rows[1].fixed);
});

test('check distinguishes inspecting a single timestamp from comparing a pair', () => {
  const args = ['check','Europe/London','2024-10-27T01:30Z'];
  assert.equal(json(args).status,'resolved');
  assert.equal(json([...args,'2024-10-27T01:30+00:00[Europe/London]']).status,'match');
  const mismatch = [...args,'2024-10-27T00:30Z'];
  const r = json(mismatch,1);
  assert.equal(r.status,'drift');
  assert.equal(r.deltaMs,-3600000);
  assert.equal(r.sameWall,true);
  assert.match(run(mismatch,1),/-3600 s/);
});

test('check fails on unresolved expected values and unresolved read-backs', () => {
  for (const [status,expected,actual] of [
    ['fold','2024-10-27T02:30','2024-10-27T01:30Z'],
    ['gap','2024-03-31T00:30Z','2024-03-31T02:30'],
    ['conflict','2024-10-27T01:30Z','2024-10-27T02:30+03:00[Europe/Berlin]']
  ]) {
    const r = json(['check','Europe/Berlin',expected,actual],1);
    assert.equal(r.status,status);
    assert.equal(r.deltaMs,null);
  }
});

test('host time zone does not change elapsed time or its serialized output', () => {
  const args = ['elapsed','Europe/Berlin','2025-03-29T20:00','2025-03-30T10:00'];
  const berlin = json(args,0,'Europe/Berlin');
  assert.deepEqual(berlin,json(args,0,'Asia/Tokyo'));
  assert.deepEqual(berlin,json(args,0,'America/New_York'));
  assert.equal(berlin.elapsedMs,46800000);
  assert.equal(berlin.wallMs,50400000);
  assert.equal(berlin.differenceMs,-3600000);
});

test('scan emits machine-readable probes with the real offset change width', () => {
  const events = json(['scan','Australia/Lord_Howe','2026']);
  assert.deepEqual(events.map(e => [e.kind,e.changeSeconds]),[['fold',-1800],['gap',1800]]);
  assert.deepEqual(json(['scan','UTC','2024']),[]);
});

test('test catches a lossy adapter and passes the async UTC adapter', () => {
  const args = ['Europe/London','2024'];
  const bad = json(['test','examples/lossy.cjs',...args],1);
  const good = json(['test','examples/utc.cjs',...args]);
  assert.equal(bad.total,8);
  assert.equal(bad.failed,2);
  assert.deepEqual(bad.rows.filter(r => r.status !== 'match').map(r => [r.expected,r.deltaMs]),[
    ['2024-10-27T01:00:00.000Z',-3600000],['2024-10-27T01:30:00.000Z',-3600000]
  ]);
  assert.equal(good.total,bad.total);
  assert.equal(good.failed,0);
  assert.deepEqual(good.rows.map(r => r.expected),bad.rows.map(r => r.expected));
  assert.ok(good.rows.every(r => r.status === 'match' && r.deltaMs === 0));
});

test('an adapter run with zero probes never goes green', () => {
  const r = json(['test','examples/utc.cjs','UTC','2024'],1);
  assert.equal(r.total,0);
  assert.deepEqual(r.rows,[]);
});

test('bad arguments and invalid adapter exports return diagnostic JSON on stderr', () => {
  for (const args of [
    ['check','UTC'], ['check','UTC','2024-02-31T00:00'],
    ['check','UTC','2024-10-27T01:30Z',''],
    ['elapsed','Europe/London','2024-10-27T01:30','2024-10-27T02:30'],
    ['scan','Invalid/Zone','2024'], ['scan','UTC','not-a-year'],
    ['test','src/chronoguard.cjs','Europe/London','2024'],
    ['test','examples/does-not-exist.cjs','Europe/London','2024']
  ]) {
    assert.ok(json(args,2).error);
  }
});

test('scan and test accept only four decimal year digits', () => {
  for (const yr of ['0x7e8','2.024e3','2024.0']) {
    assert.match(json(['scan','UTC',yr],2).error,/year/i);
  }
  assert.match(json(['test','examples/utc.cjs','Europe/London','0x7e8'],2).error,/year/i);
});

test('an unsettled adapter cannot silently end a CI run with a success code', () => {
  const fs = require('node:fs');
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'chrono-pending-'));
  try {
    const script = path.join(cwd,'pending.cjs');
    fs.writeFileSync(script,'module.exports = () => new Promise(() => {});\n');
    assert.match(json(['test',script,'Europe/London','2024'],2).error,/settle|finish|pending/i);
  } finally {
    fs.rmSync(cwd,{recursive:true,force:true});
  }
});

test('invalid UTF-8 audit data and oversized stdin are rejected before checking rows', () => {
  const header = 'id,platform,zone,expected,actual\n';
  const bad = Buffer.concat([Buffer.from(header),Buffer.from([255]),Buffer.from(',app,UTC,s:0,s:0\n')]);
  for(const [input,msg] of [[bad,/UTF-8/],[Buffer.alloc(1048577,32),/1 MiB/]]){
    const p=spawnSync(process.execPath,['bin/chronoguard.cjs','audit','-','--json'],{
      cwd:path.resolve(__dirname,'..'),encoding:'utf8',input
    });
    assert.ifError(p.error);
    assert.equal(p.status,2,p.stdout);
    assert.match(JSON.parse(p.stderr).error,msg);
  }
});
