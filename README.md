# ChronoGuard

**[Download ChronoGuard.html](https://github.com/dky-ovo/ChronoGuard/releases/latest/download/ChronoGuard.html)** · [Source ZIP](https://github.com/dky-ovo/ChronoGuard/archive/refs/tags/v0.2.0.zip) · [Integration guide](docs/integration.md) · [简体中文](README.zh-CN.md)

**Your app saved 01:30. It read back 01:30. It still lost an hour.**

On the day London turns its clocks back, 01:30 happens twice. A timestamp can lose its UTC offset on the way to a database, an alarm or an API. Even two platforms giving the same answer can both be wrong.

ChronoGuard checks each recorded timestamp against the original request. Select a row to see the difference on a UTC timeline, reproduce the failure and turn it into a regression test.

![ChronoGuard showing a shared one-hour scheduling error on a UTC timeline](docs/preview.png)

## Try it in a minute

1. [Download ChronoGuard.html](https://github.com/dky-ovo/ChronoGuard/releases/latest/download/ChronoGuard.html) and open it in your browser. It runs offline without an account or an installation.
2. **London rollback** opens with four synthetic records. Both platforms registered the same alarm an hour early. Click a row, then **View retest**.
3. Open the dataset selector beside the title and choose **JS Date and SQLite** for [recorded results](examples/observed.csv). On the test machine, the two local-time parsers selected opposite occurrences of 01:30. Keeping UTC in JavaScript and Unix seconds in SQLite preserved all four values.
4. Choose **Import records** to open a CSV, paste JSON or edit the example. **Export** saves a report, proposed UTC targets or a standalone Node.js test. Review identifiers before sharing files.

The app opens in English. Select **中文** for Simplified Chinese.

## Test your code

Unpack the [source ZIP](https://github.com/dky-ovo/ChronoGuard/archive/refs/tags/v0.2.0.zip) and open a terminal in the project folder. Use Node.js 20 or newer with time-zone data. The CLI has no runtime dependencies.

```sh
node bin/chronoguard.cjs demo
node bin/chronoguard.cjs test examples/lossy.cjs Europe/London 2024
node bin/chronoguard.cjs test examples/utc.cjs Europe/London 2024
```

The second command deliberately fails two of eight probes. The third preserves all eight. Replace the sample adapter with your real write and read operations to test your own system.

| Task | Command after `node bin/chronoguard.cjs` |
| --- | --- |
| Find a shared error in a synthetic mobile log | `audit examples/shared.csv` |
| Check a second set of observations | `audit examples/retest.csv` |
| Resolve both occurrences of a local time | `check Europe/London 2024-10-27T01:30` |
| Compare a 14-hour wall-clock interval with 13 hours elapsed | `elapsed Europe/Berlin 2025-03-29T20:00 2025-03-30T10:00` |
| Generate cases for a 30-minute clock change | `scan Australia/Lord_Howe 2026 --json` |

## Bring your logs

```csv
id,platform,zone,expected,actual,after
alarm-1,Android,Europe/London,2024-10-27T01:30Z,2024-10-27T00:30Z,
alarm-1,iOS,Europe/London,2024-10-27T01:30Z,2024-10-27T00:30Z,
```

Use one row per task and platform. Keep the same ID for the same request. Supply an independent target in `expected` and a measured result in `actual`. After a change, rerun the request and put the new observation in `after`. A proposed correction never counts as a measurement.

- [Connect an adapter and use CI](docs/integration.md)
- [Reproduce the SQLite and JS Date experiment](docs/sqlite.md)
- [Try the optional Yuga recurrence check](docs/yuga.md)
- [Review the test scope and limitations](docs/verification.md)

Examples draw on reports in [Yuga #761](https://github.com/igan-project/yuga/issues/761), [ClickHouse #137344](https://github.com/ClickHouse/ClickHouse/issues/137344), [Memgraph #5604](https://github.com/memgraph/memgraph/issues/5604) and [Chrono #435](https://github.com/vicolo-dev/chrono/issues/435). Replaying their timestamp values does not verify a particular upstream release.

## Scope and development

ChronoGuard compares records you provide. It cannot inspect apps on a phone, measure delivery or recover an unknown offset from an ambiguous clock reading. Use your own policy for recurring appointments. The engine supports 1970–2099 at millisecond precision. Six-hour samples can miss closely spaced offset changes. Future time-zone rules may change.

Edit `web/` or `src/`, then rebuild and test.

```sh
node build.cjs
node build.cjs --check
node --test
```

Found a case we missed? [Open an issue](https://github.com/dky-ovo/ChronoGuard/issues/new/choose) with a minimal synthetic input, the intended UTC instant and the observed result. Please remove personal identifiers and private logs.

## License

[MIT](LICENSE) © 2026 Kaiyu Du. You may use, modify, distribute and sell copies. Keep the copyright and permission notices in all copies or substantial portions of the software.
