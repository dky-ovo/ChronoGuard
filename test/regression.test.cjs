'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { generate } = require('../src/regression.cjs');

const base = {
  id: 'earlier', platform: 'iOS', zone: 'Europe/London',
  expected: '2024-10-27T00:30:00.123Z'
};
const later = { ...base, id: 'later', platform: 'Android', expected: '2024-10-27T01:30:00.123Z' };

// Exercise the exported file in isolation, using only its sibling adapter and Node.
function run(code, adapter, exit = 0) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'chrono-regression-'));
  try {
    fs.writeFileSync(path.join(cwd, 'regression.test.cjs'), code);
    if (adapter !== undefined) fs.writeFileSync(path.join(cwd, 'adapter.cjs'), adapter);
    const env = { ...process.env, TZ: 'Pacific/Honolulu' };
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'regression.test.cjs'],
      { cwd, env, timeout: 15000, encoding: 'utf8' });
    assert.ifError(result.error);
    const log = result.stdout + result.stderr;
    assert.equal(result.status, exit, log);
    return log;
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

test('generation rejects missing rows, unknown zones and noncanonical or invalid instants', () => {
  for (const rows of [undefined, [], new Array(1), [null], [{ ...base, zone: 'Bad/Zone' }],
    [{ ...base, id: {} }], [{ ...base, platform: ' ' }]]) assert.throws(() => generate(rows));
  for (const expected of [null, 0, '2024-10-27T01:30:00', '2024-10-27T01:30:00+00:00',
    '2024-10-27T01:30:00Z', '2023-02-29T00:00:00.000Z', '2024-03-01T24:00:00.000Z']) {
    assert.throws(() => generate([base, { ...later, expected }]), /Row 2.*UTC/);
  }
});

test('browser and Node produce the same standalone suite, excluding unrelated input', () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/regression.cjs'), 'utf8'), context);
  const code = context.ChronoRegression.generate([{ ...base, actual: 'private' }, later]);
  assert.equal(code, generate([base, later]));
  const log = run(code, `
    const assert = require('node:assert/strict');
    module.exports = async (iso, zone, meta) => {
      assert.equal(zone, 'Europe/London');
      if (iso === '2024-10-27T00:30:00.123Z') {
        assert.deepEqual(meta, { id: 'earlier', platform: 'iOS' });
        return '2024-10-27T01:30:00.123+01:00';
      }
      assert.equal(iso, '2024-10-27T01:30:00.123Z');
      assert.deepEqual(meta, { id: 'later', platform: 'Android' });
      return new Date(1729992600123);
    };`);
  assert.match(log, /# pass 2\b/);
});

test('untrusted metadata stays data, including template syntax, controls and HTML', () => {
  const row = { ...base, id: 'a\n\r"\'\\`${process.exit(42)}\u2028\u2029</script>',
    platform: '<angle>&\x1b[31m' };
  const code = generate([row]);
  assert.doesNotMatch(code, /<\/script>|<angle>|[\u2028\u2029\x1b]/);
  run(code, `
    const assert = require('node:assert/strict');
    module.exports = async (_, __, meta) => {
      assert.deepEqual(meta, ${JSON.stringify({ id: row.id, platform: row.platform })});
      return '2024-10-27T00:30:00.123Z';
    };`);
});

test('the generated file fails with instructions when the adapter is missing or invalid', () => {
  for (const adapter of [undefined, 'module.exports = {};']) {
    const log = run(generate([base]), adapter, 1);
    assert.match(log, /Create .\/adapter\.cjs beside this test/);
  }
});

test('generated tests expose one-hour and one-millisecond loss', () => {
  const log = run(generate([base, later]), `
    module.exports = async (iso, zone, { id }) =>
      id === 'later' ? '2024-10-27T00:30:00.123Z' : '2024-10-27T00:30:00.122Z';`, 1);
  assert.match(log, /drift -3600000 ms/);
  assert.match(log, /drift -1 ms/);
  assert.match(log, /# fail 2\b/);
});

test('invalid dates, missing offsets, excess precision and adapter errors fail the suite', () => {
  const bad = [
    "'2024-02-30T00:00:00Z'", "'2024-02-29T24:00:00+00:00'", "'2024-03-01T00:00:00'",
    "'2024-03-01T00:00:00.0001Z'", "'2024-03-01T00:00:00+00:60'", 'new Date(NaN)',
    'null', '1709251200000', "Promise.reject(new Error('read-back failed'))"
  ];
  const rows = bad.map((_, id) => ({ ...base, id, expected: '2024-03-01T00:00:00.000Z' }));
  const log = run(generate(rows), `
    const calls = [${bad.map(x => '() => ' + x).join(',')}];
    module.exports = async (_, __, { id }) => calls[id]();`, 1);
  assert.match(log, /read-back failed/);
  assert.match(log, /# fail 9\b/);
});
