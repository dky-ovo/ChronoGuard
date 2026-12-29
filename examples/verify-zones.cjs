'use strict';
// Internal consistency across the host's zone data. This is not an independent
// endorsement of the host's time-zone rules or any device's behavior.
const fp = require('../src/foldprobe.cjs');
const assert = require('node:assert/strict');
const zones = Intl.supportedValuesOf('timeZone');
const years = [2024,2026,2027];
let changes = 0, points = 0;
for (const zone of zones) {
  for (const year of years) {
    for (const e of fp.scan(zone,year)) {
      changes++;
      assert.equal(fp.inspect(zone,e.sampleLocal).kind,e.kind,zone+' '+e.at);
      for (const p of e.cases) {
        points++;
        const zoned = p.local+p.offset+'['+zone+']';
        assert.equal(fp.resolve(zone,zoned).epochMs,p.epochMs,zoned);
      }
    }
  }
}
console.log(JSON.stringify({node:process.version,tz:process.versions.tz,years,zones:zones.length,changes,points}));
