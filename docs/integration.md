# Connect a real system

[Project home](../README.md) · [简体中文](integration.zh-CN.md)

## Collect comparable observations

Use one independent target per task. For a notification, capture the exact instant the caller requested and the deadline registered with the scheduler. If you're checking a serializer, record the input and the parsed output. Keep device display, actual delivery and user interaction in separate experiments.

Supply UTF-8 CSV with a header or a JSON array. There are five required keys. The sixth, `after`, is optional. Use the same task ID for the same request across systems. Each ID and platform combination must be unique.

```json
[
  {
    "id": "booking-42",
    "platform": "api",
    "zone": "America/New_York",
    "expected": "2024-11-03T01:30:00-05:00",
    "actual": "2024-11-03T05:30:00Z",
    "after": "2024-11-03T06:30:00Z"
  }
]
```

Use a numeric offset or Z for absolute timestamps. A date and time with a numeric offset identify an instant. With an additional bracketed zone such as `2024-10-27T02:30:00+01:00[Europe/Berlin]`, the checker also validates that the zone and offset agree at that time. Unix seconds and milliseconds are accepted as 10 and 13 digits, respectively. For other lengths, specify units as `s:0` or `ms:123`.

- Blank `actual` is a missing observation. Blank `after` is untested. An unresolved original failure remains open until there is a matching second measurement.
- The difference is recorded minus expected, in milliseconds. Two platforms sharing an ID and the same expected instant are flagged if their wrong instants also match. Counts refer to rows, including for shared errors.
- `fixed` counts originally failed rows that now match. `regressed` counts original passes with a failing new measurement. A passing audit says no recorded failures remain. It does not imply every original pass was retested.
- Invalid headers, duplicates, malformed files and inputs exceeding 2,000 rows or 1 MiB fail the import. Per-row errors stay visible. Use a synthetic identifier instead of a phone number or personal name.

## Test a serializer or scheduler

The offline app exports a standalone `regression.test.cjs`. It uses only the built-in Node test runner. Write an `adapter.cjs` beside it. Route to the platform indicated by the metadata when your test covers multiple implementations.

```js
// Replace ./your-storage.cjs with your application test fixture.
const storage = require('./your-storage.cjs');
module.exports = async (iso, zone, {id, platform}) => {
  const key = await storage.write({id, platform, requestedAt: iso, zone});
  const record = await storage.read(key);
  return record.registeredAt;
};
```

Return a valid Date or an ISO timestamp with an explicit offset or Z, to millisecond precision. Use an isolated test environment. Loading an adapter executes its code with the current user's access. Do not point it at production notifications or credentials.

```sh
node --test regression.test.cjs
```

The exported test does not need ChronoGuard. It compares the expected and observed instants and reports signed drift. If no adapter is present, it stops with setup instructions. For an installation check, copy `examples/utc.cjs` beside the generated test as `adapter.cjs`. This exercises JSON round trips only. Replace it with your system to check your product.

For a trusted local JavaScript module, you can also run a full year of transition probes directly.

```sh
node bin/chronoguard.cjs test ./adapter.cjs America/New_York 2027 --json
```

The CLI supplies synthetic metadata for this command. To use other languages, export the JSON from Transitions or run `node bin/chronoguard.cjs scan Europe/London 2024 --json`. Each change has a half-open local interval, a skipped or repeated local example and absolute UTC cases. Feed the cases to your existing test system and import the captured records for comparison.

## CI and repairs

Once your test harness produces a fresh file, add this step after it runs. Replace the paths to match your checkout.

```yaml
- name: Verify scheduled instants
  run: node tools/chronoguard/bin/chronoguard.cjs audit build/records.csv
```

The CLI exits with 0 when its check passes, 1 when values differ or a check is unresolved, and 2 for invalid commands, malformed files or invalid elapsed endpoints. The adapter command returns 1 if the scan yields zero probes. A plain scan may legitimately find no changes.

In code, use `require('./src/foldprobe.cjs').resolve(zone, value)` for an unambiguous point with `iso` and `epochMs`. For a repeated local time supply a third argument, `'earlier'` or `'later'`, only after determining which the caller intended. Gaps and conflicting offsets throw. To inspect unresolved inputs without choosing, call `inspect(zone, value)`.

The UTC plan exported by the browser uses explicit expected values. It excludes resolved rows, original targets that cannot be interpreted and invalid identifiers. It never populates the after column. Review each proposal against the original request, verify that it is still active and avoid replaying an event twice. For recurring tasks, keep local time, zone and disambiguation policy. Run the same test again after your code change.

## Reporting an issue

Include the smallest sanitized CSV or JSON that reproduces the problem, runtime and time-zone database versions, independent target, observed read-back and which boundary you measured. Share an after measurement only if you actually ran the revised code. Never include user records, private logs or access tokens.
