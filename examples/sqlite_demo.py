#!/usr/bin/env python3
"""Replay a repeated London clock reading through two SQLite storage paths."""

import csv
import sys
import json
import os
import sqlite3
import subprocess
import time
from contextlib import closing
from pathlib import Path

CLI = Path(__file__).resolve().parents[1] / "bin" / "chronoguard.cjs"
ZONE = "Europe/London"
SECONDS = (1729989000, 1729992600)  # 2024-10-27 00:30Z and 01:30Z


def check(written, read):
    result = subprocess.run(
        ["node", str(CLI), "check", ZONE, f"s:{written}", f"s:{read}", "--json"],
        capture_output=True, text=True,
    )
    if result.returncode not in (0, 1):
        raise SystemExit(f"ChronoGuard failed: {result.stderr.strip()}")
    report = json.loads(result.stdout)
    drift = read - written
    if (report["status"] != ("drift" if drift else "match")
            or result.returncode != int(bool(drift))
            or report["deltaMs"] != drift * 1000
            or not report["sameWall"]):
        raise SystemExit(f"Unexpected ChronoGuard result: {result.stdout}")
    return drift


def main():
    if not hasattr(time, "tzset"):
        raise SystemExit("This demo requires time.tzset(). Try Linux, macOS or WSL.")
    os.environ["TZ"] = ZONE
    time.tzset()

    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE TABLE events (local_text TEXT, epoch_s INTEGER NOT NULL)")
        db.executemany(
            "INSERT INTO events VALUES (datetime(?1, 'unixepoch', 'localtime'), ?1)",
            [(s,) for s in SECONDS],
        )
        rows = db.execute("""
            SELECT local_text, CAST(strftime('%s', local_text, 'utc') AS INTEGER), epoch_s
            FROM events ORDER BY rowid
        """).fetchall()

    if sys.argv[1:] != ["--csv"]:
        print(f"SQLite {sqlite3.sqlite_version} | {ZONE} | 2024-10-27")
    if len(rows) != 2 or any(row[0] != "2024-10-27 01:30:00" for row in rows):
        raise SystemExit("London rollback unavailable. Check system tzdata and SQLite localtime support.")
    if rows[0][1] != rows[1][1] or rows[0][1] not in SECONDS:
        raise SystemExit(f"Unexpected SQLite conversion of the repeated hour: {rows}")

    if sys.argv[1:] == ['--csv']:
        demo = json.loads(subprocess.check_output(
            ["node", str(CLI), "demo", "--json"], text=True))
        out = csv.writer(sys.stdout, lineterminator="\n")
        out.writerow(["id","platform","zone","expected","actual","after"])
        for i, (epoch, (_, parsed, saved)) in enumerate(zip(SECONDS, rows)):
            key = ("first", "second")[i]
            js = demo[i]
            out.writerow([key, "JS Date", ZONE, js["expected"], js["reloaded"], js["fixed"]])
            out.writerow([key, "SQLite", ZONE, epoch, parsed, saved])
        return
    print("Written (s) | Local TEXT          | Read via utc | Delta    | INTEGER    | Delta")
    before, after = [], []
    for written, (local, parsed, saved) in zip(SECONDS, rows):
        before.append(check(written, parsed))
        after.append(check(written, saved))
        print(f"{written}  | {local} | {parsed}   | {before[-1]:+5d} s  | {saved} | {after[-1]:+d} s")
    if sorted(map(abs, before)) != [0, 3600] or any(after):
        raise SystemExit("Expected one hour of drift in one TEXT row and two exact INTEGER matches.")
    print("ChronoGuard confirmed 1/2 mismatches with local TEXT and 0/2 with INTEGER seconds.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, sqlite3.Error) as exc:
        raise SystemExit(f"Could not run the SQLite demo: {exc}") from exc
