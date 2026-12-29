# 两个时刻为何在 SQLite 里显示为同一个时间

[返回项目首页](../README.zh-CN.md) · [English](sqlite.md)

在仓库根目录运行[内存数据库示例](../examples/sqlite_demo.py)。

![两个 01:30 对应的时间戳和实测偏差](london.svg)

```sh
python3 examples/sqlite_demo.py
```

需要 Node.js 和 Python 3.7 或更高版本。请确保 Python 支持 `sqlite3` 和 [`time.tzset()`](https://docs.python.org/3/library/time.html#time.tzset)，并且操作系统提供时区数据。可使用 Linux、macOS 或 WSL。脚本只为当前进程设置 `TZ=Europe/London`，不会修改系统时钟或已有数据库。

2024 年 10 月 27 日，UTC 00:30 和 UTC 01:30 在伦敦都显示为当地时间 01:30。示例把这两个时刻分别写进两列，再读回比较。

| 保存方式 | 读回方式 | 结果 |
| --- | --- | --- |
| 用 `datetime(?1, 'unixepoch', 'localtime')` 生成当地时间，保存为 TEXT | `strftime('%s', local_text, 'utc')` | 两条记录解析为同一时刻，其中一条相差一小时 |
| 将 Unix 秒数保存为 INTEGER | 读取 `epoch_s` | 两个时刻均准确保留 |

[SQLite 日期修饰符](https://www.sqlite.org/lang_datefunc.html#modifiers)使用主机的当地时间规则。SQLite 具体选中哪一次 01:30，可能因平台或 SQLite 版本而异。仅凭当地时间文本无法恢复已经丢失的偏移量。

每次读回都会调用带 `--json` 参数的 `chronoguard check`。只有复现偏差并验证修复后，示例才会成功退出。对于已经确定绝对时刻的事件，可保存整数时间戳，显示时再转换为当地时间。若需要亚秒精度，请改用毫秒等更细的单位。

## 检测页面中的实测记录

随附的[实测 CSV](../examples/observed.csv) 来自在 macOS 上执行下方命令的结果。运行环境为 Node.js 24.22.2（时区数据 2026e）、Python 3.9.6 和 SQLite 3.54.0。原始时刻是预先指定的测试输入。JavaScript 将两条不带偏移量的时间文本都解析为较早的 01:30，SQLite 则都解析为较晚的 01:30。前者使一条记录早了一小时，后者使另一条记录晚了一小时。JavaScript 改存 UTC、SQLite 改存整数 Unix 秒数后，两种实现都准确保留了两个时刻。

```sh
python3 examples/sqlite_demo.py --csv > my-run.csv
node bin/chronoguard.cjs audit my-run.csv
```

请用新文件名保存自己的结果，保留原始示例。你的本地环境可能会选中另一次 01:30。
