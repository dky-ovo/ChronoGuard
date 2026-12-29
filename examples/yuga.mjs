// Optional black-box regression for igan-project/yuga#761.
import fp from '../src/foldprobe.cjs';

const zone = 'Europe/London';
const local = '2024-10-27T01:30:00';

async function loadYuga() {
  if (Number(process.versions.node.split('.')[0]) < 20) {
    throw new Error('This optional example needs Node.js 20 or later.');
  }
  if (!globalThis.Temporal) await import('temporal-polyfill/global');
  const { yuga } = await import('yugajs');
  const { recurrence } = await import('yugajs/addons/recurrence');
  return yuga.with(recurrence);
}

// A one-occurrence rule starts on the preceding day. The extra date must
// stay distinct from that anchor and retain its exact instant.
function compare(rule, target) {
  const dates = rule.all();
  if (dates.length !== 2) throw new Error('Expected two occurrences, got ' + dates.length);
  return fp.check(zone, target, dates[1].toISOString());
}

async function run() {
  const candidates = fp.inspect(zone, local).candidates;
  if (candidates.length !== 2) throw new Error('The runtime lacks the expected London overlap.');
  const calendar = await loadYuga();
  const anchor = calendar.tz('2024-10-26T12:00', zone);
  let failures = 0;
  for (const { iso } of candidates) {
    const input = { count: 1, dates: [iso], frequency: 'daily' };
    const rule = calendar.recurrence(input, anchor);
    const before = compare(rule, iso);
    if (before.status !== 'match') {
      throw new Error('The input already changed before serialization: ' + iso);
    }
    const text = rule.toString();
    const after = compare(calendar.recurrence(text), iso);
    const result = { expected: iso, readBack: after.actual.input, deltaMs: after.deltaMs,
      status: after.status, serialized: text };
    if (after.status !== 'match') {
      failures++;
      // Only this fixture has one short, unfolded RDATE line and a known original instant.
      // Leave the recurring start in its original zone.
      const stamp = iso.replace(/[-:]/g, '').replace('.000Z', 'Z');
      const trial = text.replace(/^RDATE(?:;[^:\r\n]*)?:[^\r\n]+/m, 'RDATE:' + stamp);
      if (trial !== text) {
        try {
          result.utcRdateTrial = compare(calendar.recurrence(trial), iso).status;
        } catch (error) {
          result.utcRdateTrial = 'error: ' + error.message;
        }
      }
    }
    console.log(JSON.stringify(result));
  }
  console.log(failures ? 'FAIL: ' + failures + ' of 2 instants changed on read-back.' :
    'PASS: both London instants survived this round trip.');
  if (failures) process.exitCode = 1;
}

run().catch(error => {
  console.error('Cannot verify Yuga: ' + error.message);
  if (error.code === 'ERR_MODULE_NOT_FOUND' || error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
    console.error('From the ChronoGuard root, install the chosen yugajs version with its recurrence addon.');
    console.error('Example: npm install --no-save --package-lock=false yugajs temporal-polyfill');
    console.error('See docs/yuga.md for version and runtime requirements.');
  }
  process.exitCode = 2;
});
