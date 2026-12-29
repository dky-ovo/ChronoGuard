#!/usr/bin/env node
'use strict';
const fp = require('../src/foldprobe.cjs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const argv = process.argv.slice(2);
const json = argv.includes('--json');
const [cmd, ...args] = argv.filter(x => x !== '--json');
const usage = [
  'ChronoGuard 0.2.0  |  Did your timestamp survive the round trip?',
  '',
  '  chronoguard demo',
  '  chronoguard audit CSV_OR_JSON_FILE   (use - for standard input)',
  '  chronoguard check ZONE EXPECTED [ACTUAL]',
  '  chronoguard elapsed ZONE START END',
  '  chronoguard scan ZONE YEAR',
  '  chronoguard test ADAPTER ZONE YEAR',
  '',
  'Add --json for machine-readable output. ADAPTER is a trusted JS file.',
  'Example: chronoguard check Europe/London 2024-10-27T01:30Z 2024-10-27T00:30Z',
  'Exit 0 = passed, 1 = mismatch/unresolved check/no probes, 2 = invalid request or elapsed endpoint.'
].join('\n');
function print(data, lines) {
  console.log(json ? JSON.stringify(data, null, 2) : lines.join('\n'));
}
const stamp = p => p.local + p.offset + '  →  ' + p.iso;
const delta = ms => (ms > 0 ? '+' : '') + ms/1000 + ' s';
const linesFor = value => value.instant ? [stamp(value.instant)] :
  [value.kind.toUpperCase() + '  ' + value.local, ...value.candidates.map(p => '  ' + stamp(p))];
function advice(status) {
  return ({
    fold:'Keep the offset or select the occurrence explicitly. A local time alone has multiple answers.',
    gap:'No instant exists here. Reject it or supply a policy for the skipped interval.',
    conflict:'Offset and bracketed zone disagree. Verify the original instant and zone rules.',
    drift:'Store UTC or epoch milliseconds. Check the read-back value before formatting it.',
  })[status] || '';
}
function yearNumber(value) {
  if (!/^\d{4}$/.test(value)) throw new Error('Use a four-digit year from 1970 to 2099.');
  return Number(value);
}

// Apply the same byte limit to piped records and files. Decode strictly so
// invalid byte sequences cannot silently change task IDs or platform names.
async function readRecords(file) {
  const input = file === '-' ? process.stdin : require('node:fs').createReadStream(file);
  const bytes = [];
  let size = 0;
  for await (const chunk of input) {
    size += chunk.length;
    if (size > 1048576) throw new Error('Input exceeds the 1 MiB UTF-8 limit.');
    bytes.push(chunk);
  }
  try { return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(bytes)); }
  catch { throw new Error('Invalid UTF-8. Save the records as UTF-8 and try again.'); }
}

async function main() {
  if (!cmd || ['-h','--help','help'].includes(cmd)) {
    console.log(usage); return;
  }
  if (cmd === '--version') { console.log('0.2.0'); return; }
  if (cmd === 'audit' && args.length===1) {
    const {audit} = require('../src/matrix.cjs');
    const report = audit(await readRecords(args[0]));
    const lines = [
      report.total+' rows • '+report.passed+' original matches • '+report.shared+' rows share drift',
      report.fixed+' fixed • '+report.pending+' unresolved • '+report.regressed+' regressions'
    ];
    const printable = s => JSON.stringify(s).replace(/[\u007f-\u009f]/g,'?');
    for (const r of report.rows) if (r.status!=='match'||r.afterStatus&&r.afterStatus!=='match')
      lines.push(printable([r.id,r.platform])+'  '+r.status+
        (r.deltaMs==null?'':' '+delta(r.deltaMs))+(r.shared?' [shared]':'')+
        (r.afterStatus?' → '+r.afterStatus:'')+(r.error?' '+printable(r.error):''));
    print(report,lines);
    if (report.pending || report.regressed) process.exitCode=1;
    return;
  }
  if (cmd === 'demo' && !args.length) {
    // Use a separate process to avoid changing the caller's time zone.
    const child = spawnSync(process.execPath, [path.join(__dirname,'../examples/date-demo.cjs')],
      { env:{...process.env,TZ:'Europe/London'},encoding:'utf8' });
    if (child.status !== 0) throw new Error(child.stderr || child.error?.message || 'Demo failed');
    const data = JSON.parse(child.stdout);
    const lines = ['Europe/London • local Date reconstruction → UTC storage', ''];
    for (const row of data) lines.push(row.expected + ' → ' + row.local +
      ' → ' + row.reloaded + '   ' + delta(row.deltaMs));
    const caught = data.filter(r => r.deltaMs).length, fixed = data.filter(r => r.fixedDeltaMs).length;
    lines.push('', 'Local text: ' + caught + ' mismatch(es) / 2.  UTC: ' + fixed + ' mismatch(es) / 2.',
      'Keep the instant with date.toISOString(). Use a zone only for display.');
    print(data,lines);
    if (caught !== 1 || fixed) process.exitCode = 1;
    return;
  }
  if (cmd === 'check' && [2,3].includes(args.length)) {
    if (args.length === 3 && !args[2].trim()) throw new Error('Empty read-back timestamp.');
    const r = fp.check(...args);
    const out = [r.status.toUpperCase() + '  ' + r.zone, ...linesFor(r.expected)];
    if (r.actual) out.push(...linesFor(r.actual));
    if (r.deltaMs != null) out.push('Read − written: ' + delta(r.deltaMs));
    if (r.status === 'drift' && r.sameWall) out.push('Identical local time. Different instants.');
    if (advice(r.status)) out.push(advice(r.status));
    print(r, out);
    if (!['resolved','match'].includes(r.status)) process.exitCode = 1;
    return;
  }
  if (cmd === 'elapsed' && args.length === 3) {
    const r = fp.elapsed(...args);
    print(r, [stamp(r.start),stamp(r.end),'Elapsed: ' + r.elapsedMs/1000 +
      ' s   Wall: ' + r.wallMs/1000 + ' s   Difference: ' + delta(r.differenceMs)]);
    return;
  }
  if (cmd === 'scan' && args.length === 2) {
    const events = fp.scan(args[0], yearNumber(args[1]));
    const lines = [args.join(' ') + ' • ' + events.length + ' offset change(s)'];
    for (const e of events) lines.push('', e.kind.toUpperCase() + '  [' + e.localStart +
      ', ' + e.localEnd + ')  ' + delta(e.changeSeconds*1000), ...e.cases.map(p => '  ' + stamp(p)));
    print(events, lines);
    return;
  }
  if (cmd === 'test' && args.length === 3) {
    const [file,zone,year] = args, events = fp.scan(zone, yearNumber(year));
    const adapter = (await import(pathToFileURL(path.resolve(file)).href)).default;
    if (typeof adapter !== 'function') throw new Error('Export a function as module.exports or export default.');
    const rows = [];
    for (const e of events) for (const p of e.cases) {
      const row = {zone, expected:p.iso, local:p.local, offset:p.offset};
      try {
        const returned = await adapter(p.iso,zone,{id:'probe-'+(rows.length+1),platform:'app'});
        const actual = returned instanceof Date ? returned.toISOString() : returned;
        if (actual == null || actual === '') throw new Error('Adapter returned no value.');
        const r = fp.check(zone,p.iso,actual);
        if (r.actual?.instant && !/(?:Z|[+-]\d\d:\d\d(?::\d\d)?)(?:\[[^\]]+\])?$|^(?:(?:s|ms):)?\d+$/.test(String(actual).trim()))
          throw new Error('Adapter must return an explicit instant.');
        Object.assign(row,{actual:r.actual.input,status:r.status,deltaMs:r.deltaMs});
      } catch (err) { Object.assign(row,{status:'error',error:String(err?.message ?? err)}); }
      rows.push(row);
    }
    const failures = rows.filter(r => r.status !== 'match');
    const lines = [zone + ' ' + year + ' • ' + rows.length + ' probes, ' + failures.length + ' failures'];
    for (const r of failures) lines.push(r.status.toUpperCase() + '  ' + r.expected + ' → ' +
      (r.error ?? r.actual) + (r.deltaMs == null ? '' : '  ' + delta(r.deltaMs)));
    if (!rows.length) lines.push('No offset changes detected. Select another zone or year.');
    print({zone,year:Number(year),total:rows.length,failed:failures.length,rows}, lines);
    if (failures.length || !rows.length) process.exitCode = 1;
    return;
  }
  throw new Error(usage);
}
function fail(error) {
  const message = String(error?.message ?? error);
  console.error(json ? JSON.stringify({error:message}) : message);
  process.exitCode = 2;
}

// A pending promise alone does not keep Node alive. Never let a stalled
// adapter return a successful exit code without completing the checks.
const unfinished = () => fail(new Error('The operation did not finish. Check for unsettled promises.'));
process.once('beforeExit',unfinished);
main().catch(fail).finally(() => process.removeListener('beforeExit',unfinished));
