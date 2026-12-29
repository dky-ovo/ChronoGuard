# Verification notes for 0.2.0

[简体中文](verification.zh-CN.md) · [Home](../README.md)

These observations come from controlled local runs on macOS. Runtime versions were Node.js 24.22.2 with tzdata 2026e, Python 3.9.6 and SQLite 3.54.0.

| Command | Local result | Interpretation |
| --- | --- | --- |
| `node --test` | 54 checks passed | Core, CSV/JSON audit, CLI, generated tests and interface logic. |
| `node bin/chronoguard.cjs demo` | 1 of 2 wrong with local text, 0 of 2 wrong with UTC | Native Date construction in a London subprocess. |
| `python3 examples/sqlite_demo.py` | 1 of 2 wrong with local text, 0 of 2 wrong with integer seconds | In-memory SQLite writes and reads. |
| `node bin/chronoguard.cjs audit examples/observed.csv` | 2 original failures, 2 fixed, 0 pending | Recorded JS and SQLite outputs. |
| `node examples/verify-zones.cjs` | 418 zones, 771 changes, 3,084 round trips | Internal consistency on the host for 2024, 2026 and 2027. |

The time-zone sweep uses the same runtime for both directions. Results can change with tzdata. The independent reference cases in the core tests include half-hour changes on Lord Howe Island, a full skipped day in Apia and a quarter-hour offset in Kathmandu.

The mobile CSVs are software fixtures. They do not establish a mobile platform defect. The issue-based examples use public input values. No upstream release was certified or patched. The optional Yuga integration was not run against an installed Yuga build.

The Node suite uses a DOM test double for interface logic. The [browser check](../scripts/browser-check.cjs) separately tests a built copy with Chrome. Check the [Actions runs](https://github.com/dky-ovo/ChronoGuard/actions) for results on each commit. To run it locally, install Chrome and playwright-core 1.56.1 in a development checkout and run `node scripts/browser-check.cjs`.
