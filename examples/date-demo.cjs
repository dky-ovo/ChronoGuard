'use strict';
// This is deliberately a real, lossy JavaScript Date round trip.
const {check} = require('../src/foldprobe.cjs');
const zone = 'Europe/London';
if (Intl.DateTimeFormat().resolvedOptions().timeZone !== zone)
  throw new Error('Run via the ChronoGuard demo command to set the time zone.');
const rows = ['2024-10-27T00:30:00Z','2024-10-27T01:30:00Z'].map(expected => {
  const d = new Date(expected);
  const pad = n => String(n).padStart(2,'0');
  const local = [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-') +
    'T' + [d.getHours(),d.getMinutes(),d.getSeconds()].map(pad).join(':');
  const reloaded = new Date(local).toISOString();
  const fixed = new Date(d.toISOString()).toISOString();
  return { expected, local, reloaded, deltaMs: check(zone,expected,reloaded).deltaMs,
    fixed, fixedDeltaMs: check(zone,expected,fixed).deltaMs };
});
console.log(JSON.stringify(rows));
