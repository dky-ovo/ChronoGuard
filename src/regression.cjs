'use strict';
// This module also runs in the offline report. The generated suite only needs Node.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChronoRegression = api;
})(globalThis, function () {
  function normalize(row, i) {
    const { id, platform, zone, expected } = row || {};
    const text = x => typeof x === 'string' && x.trim().length > 0;
    if ((!text(id) && !Number.isSafeInteger(id)) || !text(platform) || !text(zone)) {
      throw new TypeError('Row ' + (i + 1) + ' needs an id, platform and zone.');
    }
    if (typeof expected !== 'string' ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(expected) ||
        !Number.isFinite(Date.parse(expected)) || new Date(expected).toISOString() !== expected) {
      throw new TypeError('Row ' + (i + 1) + ' needs a valid UTC expected value (YYYY-MM-DDTHH:mm:ss.sssZ).');
    }
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
    } catch {
      throw new TypeError('Row ' + (i + 1) + ' has an unknown time zone.');
    }
    // Leave read-back values, notes and other input fields out of the download.
    return { id, platform, zone, expected };
  }

  function generate(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      throw new TypeError('Select at least one resolved timestamp for regression testing.');
    }
    // Only interpolate JSON data. Escape HTML delimiters and JavaScript line separators.
    const data = JSON.stringify(Array.from(rows, normalize), null, 2)
      .replace(/[<>&\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    return String.raw`'use strict';
// ChronoGuard • node --test regression.test.cjs
// Save adapter.cjs beside this file. Call your real write/read path in the adapter.
// Export an async function (iso, zone, { id, platform }) returning a Date or an ISO
// timestamp with Z or a numeric offset. Use millisecond precision or coarser.
const test = require('node:test');
const assert = require('node:assert/strict');
const setup = 'Create ./adapter.cjs beside this test and export ' +
  'module.exports = async (iso, zone, { id, platform }) => { /* return your actual read-back */ };';
try {
  require.resolve('./adapter.cjs');
} catch {
  throw new Error(setup);
}
const adapter = require('./adapter.cjs');
assert.equal(typeof adapter, 'function', setup);

const cases = ${data};

function milliseconds(value) {
  if (value instanceof Date) {
    const ms = Date.prototype.getTime.call(value);
    assert.ok(Number.isFinite(ms), 'Adapter returned an invalid Date');
    return ms;
  }
  assert.equal(typeof value, 'string', 'Adapter must return an ISO string or Date');
  const parts = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(?::(\d\d)(?:\.(\d{1,3})0*)?)?(Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/.exec(value);
  assert.ok(parts, 'Return an ISO timestamp with Z or an offset and at most millisecond precision');
  const [, minute, second = '00', fraction = '', offset] = parts;
  // Date.parse can silently roll February 30 into March. Validate the fields first.
  const stamp = minute + ':' + second + '.' + fraction.padEnd(3, '0');
  const civil = Date.parse(stamp + 'Z');
  assert.ok(Number.isFinite(civil) && new Date(civil).toISOString() === stamp + 'Z',
    'Adapter returned an invalid calendar date or time');
  const ms = Date.parse(stamp + offset);
  assert.ok(Number.isFinite(ms), 'Adapter returned an invalid timestamp');
  return ms;
}

for (const [i, { id, platform, zone, expected }] of cases.entries()) {
  const label = JSON.stringify([id, platform, zone]).replace(/[\u2028\u2029]/g, ' ');
  test((i + 1) + ' ' + label + ' ' + expected, async () => {
    const written = Date.parse(expected);
    const actual = await adapter(expected, zone, { id, platform });
    const read = milliseconds(actual);
    assert.equal(read, written, 'Expected ' + expected + ', got ' +
      new Date(read).toISOString() + ' (drift ' + (read - written) + ' ms)');
  });
}
`;
  }

  return { generate };
});
