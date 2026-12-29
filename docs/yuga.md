# Check a Yuga recurrence round trip

[Project home](../README.md) · [简体中文](yuga.zh-CN.md)

[Yuga issue 761](https://github.com/igan-project/yuga/issues/761) concerns an extra date inside London's repeated hour. The probe gives each occurrence of 01:30 on 27 October 2024 its own rule and verifies the instant before and after serialization. The expected UTC instants are 00:30 and 01:30.

## Run

Use a disposable checkout of ChronoGuard. With Node.js 20 or newer, install the version you want to test next to this example. Replace `yugajs` with a pinned version if you are checking a specific release. If the dependencies already resolve from this folder, skip installation.

```sh
npm install --no-save --package-lock=false yugajs temporal-polyfill
npm ls yugajs temporal-polyfill
node examples/yuga.mjs
```

The script loads the polyfill only when native Temporal is missing. The required [Yuga API](https://github.com/igan-project/yuga/blob/main/README.md) includes the [recurrence addon](https://github.com/igan-project/yuga/blob/main/packages/yugajs/src/addons/recurrence/index.ts). These packages are optional and are separate from the core ChronoGuard checks.

## Interpret a run

- Exit 0 means both extra dates survived in this installation.
- Exit 1 means at least one changed. Look for `deltaMs: -3600000` in the later case. The script also tries storing only this one extra date in UTC when possible. Even if that trial passes, the original mismatch still fails the check.
- Exit 2 means the probe could not establish a result. Check dependencies, input construction and the number of occurrences.

The UTC trial requires the original instant. It only edits this fixture's single extra date. Keep the original zone for recurring wall-clock times. An ambiguous timestamp alone cannot recover a lost offset.

The API was checked against the upstream source. The optional packages were unavailable during packaging, so this example makes no claim about a particular installed release.
