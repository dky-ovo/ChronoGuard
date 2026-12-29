# Two instants, one SQLite timestamp

[Project home](../README.md) · [简体中文](sqlite.zh-CN.md)

Run the [in-memory example](../examples/sqlite_demo.py) from the repository root.

![Two occurrences of 01:30 and the measured read-back errors](london.svg)

```sh
python3 examples/sqlite_demo.py
```

Use Node.js and Python 3.7+ with `sqlite3`, [`time.tzset()`](https://docs.python.org/3/library/time.html#time.tzset) and system time zone data, for example on Linux, macOS or WSL. The script sets `TZ=Europe/London` for its process. It leaves your system clock and databases untouched.

On 27 October 2024, both 00:30 UTC and 01:30 UTC displayed as 01:30 in London. The demo stores both instants in two columns and reads them back.

| Storage | Read back | Result |
| --- | --- | --- |
| `datetime(?1, 'unixepoch', 'localtime')` as TEXT | `strftime('%s', local_text, 'utc')` | Both rows resolve to one instant. One is off by an hour. |
| Unix seconds as INTEGER | `epoch_s` | Both instants survive. |

The [SQLite date modifiers](https://www.sqlite.org/lang_datefunc.html#modifiers) use the host’s local time rules. Which occurrence SQLite selects can vary by platform or SQLite version. The lost offset cannot be recovered from the text alone.

Each read goes through `chronoguard check` with `--json`. The demo exits successfully only when it reproduces the drift and verifies the fix. For an event that already has a precise instant, keep the integer value and convert to local time for display. Use a finer unit if you need subsecond precision.

## Recorded input for the dashboard

The bundled [observed CSV](../examples/observed.csv) came from the commands below with Node.js 24.22.2 (tz 2026e), Python 3.9.6 and SQLite 3.54.0 on macOS. The original instants are controlled test inputs. JavaScript parsed both offset-free strings as the earlier occurrence, and SQLite returned the later one for both rows. One path lost an hour and the other gained one. Storing UTC in JavaScript and integer Unix seconds in SQLite preserved both inputs in both runtimes.

```sh
python3 examples/sqlite_demo.py --csv > my-run.csv
node bin/chronoguard.cjs audit my-run.csv
```

Keep your run under a new name to preserve the original example. Your local parser may make a different choice.
