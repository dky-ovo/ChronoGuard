'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {inspect, resolve, check, elapsed, scan} = require('../src/foldprobe.cjs');

// Independent fixtures: Python zoneinfo, trying both fold values, round-tripping
// through UTC and keeping only instants that restore every local field.
const cases = [
  ['America/New_York','2024-11-03T01:30:00',['2024-11-03T05:30:00Z','2024-11-03T06:30:00Z']],
  ['America/New_York','2024-03-10T02:30:00',[]],
  ['Europe/London','2024-10-27T01:30:00',['2024-10-27T00:30:00Z','2024-10-27T01:30:00Z']],
  ['Europe/Berlin','2024-10-27T02:30:00',['2024-10-27T00:30:00Z','2024-10-27T01:30:00Z']],
  ['Europe/Berlin','2025-03-30T02:00:00',[]],
  ['Australia/Lord_Howe','2026-04-05T01:45:00',['2026-04-04T14:45:00Z','2026-04-04T15:15:00Z']],
  ['Australia/Lord_Howe','2026-10-04T02:15:00',[]],
  ['Pacific/Apia','2011-12-30T12:00:00',[]],
  ['Asia/Kathmandu','2026-01-01T00:15:00',['2025-12-31T18:30:00Z']],
  ['Africa/Casablanca','2024-03-10T02:30:00',['2024-03-10T01:30:00Z','2024-03-10T02:30:00Z']],
  ['Africa/Casablanca','2024-04-14T02:30:00',[]],
  ['UTC','2024-02-29T23:59:59.123',['2024-02-29T23:59:59.123Z']]
];

for (const [zone, local, utc] of cases) {
  test(zone + ' ' + local + ' has ' + utc.length + ' valid instant(s)', () => {
    const r = inspect(zone, local);
    assert.equal(r.kind, ['gap','unique','fold'][utc.length]);
    assert.deepEqual(r.candidates.map(p => p.epochMs), utc.map(Date.parse));
    assert.equal(r.instant?.epochMs ?? null, utc.length === 1 ? Date.parse(utc[0]) : null);
    if (utc.length !== 1) assert.throws(() => resolve(zone,local), new RegExp(r.kind));
    if (!utc.length) assert.throws(() => resolve(zone,local,'later'), /gap/);
    for (const [i, p] of r.candidates.entries()) {
      assert.equal(p.local, local);
      assert.equal(resolve(zone, local, i ? 'later' : 'earlier').epochMs, Date.parse(utc[i]));
      assert.deepEqual(resolve(zone, utc[i]), p);
      assert.deepEqual(resolve(zone, local + p.offset + '[' + zone + ']'), p);
    }
  });
}

test('a matching wall clock can conceal a wrong instant and the sign matters', () => {
  const zone = 'America/New_York';
  const r = check(zone,1730615400,1730611800000);
  assert.equal(r.status,'drift');
  assert.equal(r.sameWall,true);
  assert.equal(r.deltaMs,-3600000);
  assert.equal(check(zone,1730611800,1730615400).deltaMs,3600000);
  assert.equal(check(zone,'2024-11-03T01:30-05:00',1730615400).status,'match');
  assert.equal(check(zone,'2024-11-03T06:30Z').status,'resolved');
  assert.equal(check(zone,'2024-11-03T06:30Z','2024-11-03T06:30:00.001Z').deltaMs,1);
});

test('unresolved values on either side cannot pass or produce a measured delta', () => {
  const zone = 'Europe/Berlin', exact = '2024-10-27T01:30Z';
  for (const [kind, input] of [
    ['fold','2024-10-27T02:30'],
    ['gap','2024-03-31T02:30'],
    ['conflict','2024-10-27T02:30+03:00[Europe/Berlin]'],
    ['conflict','2024-03-31T02:30+01:00[Europe/Berlin]']
  ]) {
    for (const [a,b] of [[input,exact],[exact,input],[input,input]]) {
      const r = check(zone,a,b);
      assert.equal(r.status,kind);
      assert.equal(r.deltaMs,null);
    }
  }
  assert.throws(() => resolve(zone,'2024-10-27T02:30+03:00[Europe/Berlin]','later'), /conflict/);
  // An unbracketed timestamp denotes an instant, even with a different source offset.
  assert.equal(check(zone,exact,'2024-10-27T04:30+03:00').status,'match');
  assert.throws(() => inspect(zone,'2024-10-27T01:30Z[Europe/London]'), /zone/);
});

test('explicit epoch units and fractional seconds preserve millisecond precision', () => {
  assert.equal(resolve('UTC','s:0').epochMs,0);
  assert.equal(resolve('UTC','ms:123').epochMs,123);
  assert.equal(resolve('UTC','1970-01-01 00:00:00.1').epochMs,100);
  assert.equal(resolve('UTC','ms:4102444799999').iso,'2099-12-31T23:59:59.999Z');
  assert.equal(resolve('Europe/London','2024-10-27T01:30:00.25+00:00','earlier').iso,
    '2024-10-27T01:30:00.250Z');
});

test('invalid calendar dates, offsets and ambiguous units fail instead of normalizing', () => {
  for (const input of [null,{},'','123','ms:4102444800000','1969-12-31T23:59Z',
    '2100-01-01T00:00','2023-02-29T12:00','2024-01-01T24:00','2024-01-01T12:00:60',
    '2024-01-01T12:00:00.0011','2024-01-01T12:00+24:00','2024-01-01T12:00+00:60']) {
    assert.throws(() => inspect('UTC',input), String(input));
  }
  for (const zone of ['','Mars/Olympus','+03:00']) assert.throws(() => inspect(zone,'s:0'));
  for (const year of [1969,2100,2024.5,NaN,'2024']) assert.throws(() => scan('UTC',year));
});

test('elapsed time tracks actual instants across spring, autumn and repeated local times', () => {
  for (const [zone,a,b,seconds,wallSeconds] of [
    ['Europe/Berlin','2025-03-29T20:00','2025-03-30T10:00',46800,50400],
    ['Australia/Lord_Howe','2026-04-04T20:00','2026-04-05T10:00',52200,50400],
    ['Europe/London','2024-10-27T01:30+01:00','2024-10-27T01:30+00:00',3600,0]
  ]) {
    const r = elapsed(zone,a,b);
    assert.equal(r.elapsedMs,seconds*1000);
    assert.equal(r.wallMs,wallSeconds*1000);
    assert.equal(r.differenceMs,(seconds-wallSeconds)*1000);
    assert.equal(elapsed(zone,b,a).elapsedMs,-r.elapsedMs);
  }
  assert.throws(() => elapsed('Europe/London','2024-10-27T01:30','2024-10-27T02:30'), /fold/);
});

test('scan uses the first changed second and half-open local intervals', () => {
  const zone = 'America/New_York', events = scan(zone,2024);
  assert.deepEqual(events.map(e => [e.kind,e.at,e.changeSeconds,e.localStart,e.localEnd]),[
    ['gap','2024-03-10T07:00:00.000Z',3600,'2024-03-10T02:00:00','2024-03-10T03:00:00'],
    ['fold','2024-11-03T06:00:00.000Z',-3600,'2024-11-03T01:00:00','2024-11-03T02:00:00']
  ]);
  for (const e of events) {
    assert.equal(inspect(zone,e.localStart).kind,e.kind);
    assert.equal(inspect(zone,e.localEnd).kind,'unique');
    assert.equal(inspect(zone,e.sampleLocal).kind,e.kind);
    const at = Date.parse(e.at);
    assert.deepEqual(e.cases.map(p => p.epochMs-at),[-1800000,-1000,0,1800000]);
    assert.equal(e.cases.filter(p => p.local === e.sampleLocal).length,e.kind === 'fold' ? 2 : 0);
    for (const p of e.cases) assert.deepEqual(resolve(zone,p.iso),p);
  }
});

test('scan respects the local year, quarter-hour changes, skipped days and fixed zones', () => {
  const [event] = scan('Asia/Kathmandu',1986);
  assert.equal(event.at,'1985-12-31T18:30:00.000Z');
  assert.equal(event.changeSeconds,900);
  assert.deepEqual(scan('Asia/Kathmandu',1985),[]);
  assert.deepEqual(scan('Australia/Lord_Howe',2026).map(e => e.changeSeconds),[-1800,1800]);
  const skipped = scan('Pacific/Apia',2011).find(e => e.changeSeconds === 86400);
  assert.equal(skipped.localStart,'2011-12-30T00:00:00');
  assert.equal(skipped.localEnd,'2011-12-31T00:00:00');
  assert.deepEqual(scan('UTC',1970),[]);
  assert.deepEqual(scan('UTC',2099),[]);
});
