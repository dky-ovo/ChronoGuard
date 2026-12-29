'use strict';
// FoldProbe • the browser and CLI use the same clock rules. No host-local date parsing.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FoldProbe = api;
})(globalThis, function () {
  const HOUR = 3600000, DAY = 24 * HOUR;
  const fmts = new Map();
  function formatter(zone) {
    if (typeof zone !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_.+/-]{0,79}$/.test(zone))
      throw new Error('Use an IANA zone such as Europe/London.');
    if (!fmts.has(zone)) {
      let f;
      try {
        f = new Intl.DateTimeFormat('en-US-u-ca-iso8601-nu-latn', {
          timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
          day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
      } catch { throw new Error('Unknown time zone: ' + zone); }
      if (fmts.size >= 48) fmts.delete(fmts.keys().next().value);
      fmts.set(zone, f);
    }
    return fmts.get(zone);
  }
  // Represent local fields on a UTC scale only to do calendar arithmetic.
  function wall(f, ms) {
    const parts = {};
    for (const {type, value} of f.formatToParts(ms)) if (type !== 'literal') parts[type] = Number(value);
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute,
      parts.second, ((ms % 1000) + 1000) % 1000);
  }
  const pad = n => String(n).padStart(2, '0');
  const iso = ms => new Date(ms).toISOString();
  const civil = ms => iso(ms).slice(0,-1).replace(/\.000$/, '');
  function offsetText(ms) {
    const s = Math.abs(ms / 1000);
    return (ms < 0 ? '-' : '+') + pad(Math.floor(s / 3600)) + ':' +
      pad(Math.floor(s / 60) % 60) + (s % 60 ? ':' + pad(s % 60) : '');
  }
  function point(f, ms) {
    const w = wall(f, ms);
    return { iso: iso(ms), epochMs: ms, offset: offsetText(w - ms), local: civil(w) };
  }
  function possible(f, w) {
    // Sample offsets on both sides of the civil time, including full-day skips.
    // A candidate is admitted only after a full round trip to the supplied fields.
    const offsets = new Set();
    for (let i = -48; i <= 48; i += 6) {
      const t = w + i * HOUR;
      offsets.add(wall(f, t) - t);
    }
    return [...offsets].map(o => w - o).filter(t => wall(f,t) === w)
      .sort((a,b) => a-b).map(t => point(f,t));
  }
  function parseLocal(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?(Z|[+-]\d\d:\d\d(?::\d\d)?)?$/.exec(s);
    if (!m) throw new Error('Use YYYY-MM-DDTHH:mm[:ss[.SSS]] with optional Z or ±HH:MM, or Unix seconds/ms.');
    const [,y,mo,d,h,mi,sec='00',frac='',suffix] = m;
    const stamp = y+'-'+mo+'-'+d+'T'+h+':'+mi+':'+sec+'.'+frac.padEnd(3,'0')+'Z';
    const w = Date.parse(stamp);
    if (+y < 1970 || +y > 2099 || !Number.isFinite(w) || iso(w) !== stamp)
      throw new Error('Invalid calendar time or year outside 1970–2099.');
    if (!suffix) return { w, ms:null };
    let offset = 0;
    if (suffix !== 'Z') {
      const [a,b,c=0] = suffix.slice(1).split(':').map(Number);
      if (a > 23 || b > 59 || c > 59) throw new Error('Invalid UTC offset.');
      offset = (suffix[0] === '-' ? -1 : 1) * (a*3600 + b*60 + c) * 1000;
    }
    return { w, ms: w - offset };
  }
  function inspect(zone, value) {
    const f = formatter(zone);
    if (typeof value !== 'string' && typeof value !== 'number') throw new Error('Missing timestamp.');
    const input = String(value).trim();
    let ms, w, conflict = false;
    const unix = /^(?:(s|ms):)?(\d+)$/.exec(input);
    if (unix) {
      const unit = unix[1] || ({10:'s', 13:'ms'})[unix[2].length];
      if (!unit) throw new Error('Use s: or ms: for Unix values other than 10 or 13 digits.');
      ms = Number(unix[2]) * (unit === 's' ? 1000 : 1);
      if (!Number.isSafeInteger(ms) || ms < 0 || ms >= Date.UTC(2100,0,1))
        throw new Error('Unix value outside 1970–2099.');
      w = wall(f,ms);
    } else {
      const z = /^(.*)\[([^\[\]]+)\]$/.exec(input);
      if (z && formatter(z[2]).resolvedOptions().timeZone !== f.resolvedOptions().timeZone)
        throw new Error('The bracketed zone differs from the selected zone.');
      ({ ms, w } = parseLocal(z ? z[1] : input));
      if (ms !== null) {
        if (z) conflict = wall(f,ms) !== w;
        else w = wall(f,ms); // unbracketed absolute values may use any offset
      }
    }
    const candidates = possible(f,w);
    const kind = conflict ? 'conflict' : candidates.length === 0 ? 'gap' :
      candidates.length > 1 ? 'fold' : 'unique';
    const instant = conflict ? null : ms !== null ? point(f,ms) :
      candidates.length === 1 ? candidates[0] : null;
    return { input, zone, kind, local: civil(w), instant, candidates };
  }
  function resolve(zone, value, choice) {
    const a = inspect(zone, value);
    if (a.instant) return a.instant;
    if (a.kind === 'fold' && (choice === 'earlier' || choice === 'later'))
      return a.candidates[choice === 'earlier' ? 0 : a.candidates.length - 1];
    throw new Error(a.kind + ': ' + a.local + ' [' + zone + '] needs an explicit valid instant.');
  }
  function check(zone, expectedValue, actualValue) {
    const expected = inspect(zone, expectedValue);
    const actual = actualValue == null || actualValue === '' ? null : inspect(zone, actualValue);
    const deltaMs = expected.instant && actual?.instant ?
      actual.instant.epochMs - expected.instant.epochMs : null;
    const status = !expected.instant ? expected.kind : !actual ? 'resolved' :
      !actual.instant ? actual.kind : deltaMs === 0 ? 'match' : 'drift';
    const sameWall = !!actual && actual.local === expected.local;
    return { zone, expected, actual, status, sameWall, deltaMs };
  }
  function elapsed(zone, start, end) {
    const a = resolve(zone, start), b = resolve(zone, end);
    const elapsedMs = b.epochMs - a.epochMs;
    const wallMs = Date.parse(b.local+'Z') - Date.parse(a.local+'Z');
    return { zone, start:a, end:b, elapsedMs, wallMs, differenceMs: elapsedMs - wallMs };
  }
  function scan(zone, year) {
    const f = formatter(zone);
    if (!Number.isInteger(year) || year < 1970 || year > 2099)
      throw new Error('Year must be an integer from 1970 to 2099.');
    const offset = ms => wall(f,ms) - ms;
    const from = Date.UTC(year,0,1) - 2*DAY, to = Date.UTC(year+1,0,1) + 2*DAY;
    let prev = offset(from);
    const events = [];
    // Six-hour windows, then binary search for the first changed whole second.
    for (let t=from+6*HOUR; t<=to; t+=6*HOUR) {
      const next = offset(t);
      if (prev === next) continue;
      let lo = (t - 6*HOUR)/1000, hi = t/1000;
      while (hi-lo > 1) {
        const mid = Math.floor((lo+hi)/2);
        if (offset(mid*1000) === prev) lo = mid; else hi = mid;
      }
      const at = hi * 1000, width = Math.abs(next-prev);
      const localStart = civil(at+Math.min(next,prev)), localEnd = civil(at+Math.max(next,prev));
      if (Number(localStart.slice(0,4)) === year) {
        const half = Math.floor(width/2000)*1000;
        const probes = [at-width+half, at+half];
        const times = [...new Set([at-1000,at,...probes])].sort((a,b) => a-b);
        events.push({zone,kind: prev > next ? 'fold' : 'gap', at:iso(at),
          changeSeconds:(next-prev)/1000,localStart,localEnd,
          sampleLocal:civil(at+Math.min(next,prev)+half),
          cases: times.map(t => point(f,t))});
      }
      prev = next;
    }
    return events;
  }
  return { inspect, resolve, check, elapsed, scan };
});
