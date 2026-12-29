'use strict';
// The browser and Node entry points share the parser, scoring and grouping rules.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./foldprobe.cjs'));
  else root.ChronoMatrix = factory(root.FoldProbe);
})(globalThis, function (fp) {
  const required = ['id','platform','zone','expected','actual'];
  const allowed = [...required,'after'];
  const maxRows = 2000, maxBytes = 1024 * 1024;
  const tooMany = () => new Error('A matrix can contain at most 2000 data rows.');

  function schema(keys, where) {
    if (keys.some(k => !allowed.includes(k)) || new Set(keys).size !== keys.length)
      throw new Error(where + ': unknown or duplicate column. Use ' + allowed.join(', ') + '.');
    for (const name of required) {
      if (!keys.includes(name)) throw new Error(where + ': missing required column ' + name + '.');
    }
  }

  function csv(text) {
    const rows = [];
    let header, fields = [], value = '', quoted = false, closed = false;
    const bad = () => new Error('Malformed CSV at record ' + (header ? rows.length + 2 : 1) + '.');
    function finishField() {
      if (fields.length >= allowed.length) throw bad();
      fields.push(value.trim());
      value = '';
      closed = false;
    }
    function finishRecord() {
      if (!fields.length && !closed && !value.trim()) { value = ''; return; }
      finishField();
      if (!header) {
        header = fields;
        schema(header,'CSV header');
      } else {
        if (rows.length >= maxRows) throw tooMany();
        if (fields.length === header.length - 1 && header[fields.length] === 'after') fields.push('');
        if (fields.length !== header.length) throw bad();
        // Only whitelisted headers reach this point.
        rows.push(Object.fromEntries(header.map((k,i) => [k,fields[i]])));
      }
      fields = [];
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') value += c;
        else if (text[i+1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === ',') finishField();
      else if (c === '\n' || c === '\r') {
        finishRecord();
        if (c === '\r' && text[i+1] === '\n') i++;
      } else if (c === '"' && !value && !closed) quoted = true;
      else if (closed || c === '"') throw bad();
      else value += c;
    }
    if (quoted) throw bad();
    finishRecord();
    return rows;
  }

  // JSON.parse retains only the last value of a repeated key. Check the number
  // of fields in each already-validated object, including escaped key spellings.
  function checkJSONFields(text,rows) {
    let depth = 0, row = 0, fields = 0;
    for (let i=0; i<text.length; i++) {
      const c = text[i];
      if (c === '"') {
        // The parser already validated string escapes and closing quotes.
        while (text[++i] !== '"') if (text[i] === '\\') i++;
      } else if (c === '{') {
        depth++;
      } else if (c === ':' && depth === 1) {
        fields++;
      } else if (c === '}' && --depth === 0) {
        if (fields !== Object.keys(rows[row]).length)
          throw new Error('JSON row ' + (row+1) + ': duplicate column.');
        row++;
        fields = 0;
      }
    }
  }

  function parse(text) {
    if (typeof text !== 'string') throw new TypeError('Expected CSV or JSON text.');
    if (text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes)
      throw new Error('Input exceeds the 1 MiB UTF-8 limit.');
    text = text.replace(/^\uFEFF/,'');
    let rows;
    if (/^\s*[\[{]/.test(text)) {
      try { rows = JSON.parse(text); } catch { throw new Error('Invalid JSON. Supply an array of records.'); }
      if (!Array.isArray(rows)) throw new Error('JSON input must be an array of records.');
      if (rows.length > maxRows) throw tooMany();
      rows.forEach((row,i) => {
        const where = 'JSON row ' + (i+1);
        if (row === null || typeof row !== 'object' || Array.isArray(row))
          throw new Error(where + ': expected a record.');
        schema(Object.keys(row),where);
      });
      checkJSONFields(text,rows);
    } else rows = csv(text);
    if (!rows.length) throw new Error('The matrix has no data rows.');
    return rows;
  }

  // A zone alone cannot document which instant a platform stored. Keep the
  // core's fold/gap/conflict diagnostics before requiring explicit instants.
  function explicit(value) {
    return /^(?:(?:s|ms):)?\d+$/.test(value) ||
      /(?:Z|[+-]\d\d:\d\d(?::\d\d)?)(?:\[[^\[\]]+\])?$/.test(value);
  }

  function audit(text) {
    const source = parse(text), rows = [], seen = new Set(), groups = new Map();
    let passed = 0, fixed = 0, regressed = 0;
    for (const record of source) {
      const row = {}, invalid = new Set();
      for (const field of allowed) {
        const val = Object.hasOwn(record,field) ? record[field] : null;
        if (val == null) row[field] = '';
        else if (typeof val === 'string') row[field] = val.trim();
        else if (Number.isSafeInteger(val) && field !== 'platform' && field !== 'zone')
          row[field] = String(val);
        else { row[field] = ''; invalid.add(field); }
      }
      const {id,platform,zone,expected} = row;
      const identity = JSON.stringify([id,platform]);
      if (id && platform) {
        if (seen.has(identity)) throw new Error('Duplicate id + platform at data row ' + (rows.length + 1) + '.');
        seen.add(identity);
      }
      const errors = [];
      function score(field) {
        try {
          for (const key of ['id','platform','zone','expected']) {
            if (!row[key]) throw new Error('Missing or invalid ' + key + '.');
          }
          if (invalid.has(field)) throw new Error('Invalid timestamp type.');
          const r = fp.check(zone,expected,row[field]);
          if (r.expected.instant && !explicit(expected))
            throw new Error('Expected timestamp needs Z, an offset or Unix time.');
          if (r.actual?.instant && !explicit(row[field]))
            throw new Error('Read-back needs Z, an offset or Unix time.');
          if (r.status === 'drift' && field === 'actual') {
            // Epoch values group equivalent ISO and Unix encodings across zones.
            const key = JSON.stringify([id,r.expected.instant.epochMs,r.actual.instant.epochMs]);
            if (!groups.has(key)) groups.set(key,[]);
            groups.get(key).push(row);
          }
          return {status: r.status === 'resolved' ? 'missing' : r.status, deltaMs:r.deltaMs};
        } catch (err) {
          errors.push(field + ': ' + err.message);
          return {status:'error',deltaMs:null};
        }
      }

      const before = score('actual');
      const after = row.after || invalid.has('after') ? score('after') : null;
      Object.assign(row,before,{afterStatus:after?.status ?? null, afterDeltaMs:after?.deltaMs ?? null,
        shared:false, error:errors.join(' ')});
      if (row.status === 'match') {
        passed++;
        if (after && row.afterStatus !== 'match') regressed++;
      } else if (row.afterStatus === 'match') fixed++;
      rows.push(row);
    }
    let shared = 0;
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      shared += group.length;
      for (const row of group) row.shared = true;
    }
    const total = rows.length, failed = total - passed;
    return {rows,total,passed,failed,shared,fixed,regressed,pending:failed-fixed};
  }
  // Only explicit, known targets can produce a proposed one-off retry.
  // Never fill in a retest value or replay work automatically.
  function plan(text) {
    const report = audit(text), suggestions = [];
    for (const r of report.rows) {
      const latest = r.afterStatus ?? r.status;
      if (latest === 'match' || !r.id || !r.platform || !explicit(r.expected)) continue;
      let target;
      try { target = fp.resolve(r.zone,r.expected); } catch { continue; }
      suggestions.push({
        id:r.id, platform:r.platform, zone:r.zone, reason:latest,
        targetUtc:target.iso, targetEpochMs:target.epochMs, localWithOffset:target.local+target.offset,
        priorReadBack:r.afterStatus ? r.after : r.actual
      });
    }
    return { kind:'proposed-one-off-targets', applyAutomatically:false, count:suggestions.length,
      unresolvedWithoutTarget:report.pending+report.regressed-suggestions.length,suggestions };
  }
  return {audit,plan};
});
