# ChronoGuard

**[下载 ChronoGuard.html](https://github.com/dky-ovo/ChronoGuard/releases/latest/download/ChronoGuard.html)** · [源码 ZIP](https://github.com/dky-ovo/ChronoGuard/archive/refs/tags/v0.2.0.zip) · [接入指南](docs/integration.zh-CN.md) · [English](README.md)

**保存时是 01:30，读回来也是 01:30，提醒却早了一小时。**

伦敦结束夏令时的那天，凌晨 01:30 会出现两次。在数据库、闹钟或 API 中传递时间时，丢失 UTC 偏移量就可能选错其中一次。两个平台即使结果一致，也可能一起出错。

ChronoGuard 把每条记录和原始请求逐一比对。点选记录即可在 UTC 时间轴查看偏差，复现问题，并把案例转为回归测试。

![ChronoGuard 在 UTC 时间轴上标出两个平台共同提前一小时的记录](docs/preview.zh-CN.png)

## 一分钟上手

1. [下载 ChronoGuard.html](https://github.com/dky-ovo/ChronoGuard/releases/latest/download/ChronoGuard.html)，双击后用浏览器打开。无需注册、安装依赖、启动服务器或联网。
2. 点击右上角「中文」。默认的「伦敦 · 两端共同偏差」包含四条模拟记录，两个平台都把同一闹钟登记早了一小时。点击任意一行，再选择「查看复测」。
3. 点击标题旁的下拉箭头，选择「实测 · JS 与 SQLite」查看[留存的实测记录](examples/observed.csv)。测试机上的两个解析流程分别选择了前后两次 01:30。JavaScript 改存 UTC，SQLite 改存 Unix 秒后，四条记录都正确读回。
4. 「导入记录」支持 CSV 文件、粘贴 JSON 或编辑示例。「导出」可保存报告、UTC 修正建议或独立的 Node.js 测试。分享前请核对标识符和记录内容。

## 测试自己的代码

解压[源码 ZIP](https://github.com/dky-ovo/ChronoGuard/archive/refs/tags/v0.2.0.zip)，在项目目录打开终端。使用带时区数据的 Node.js 20 或更高版本。命令行工具没有运行时依赖。

```sh
node bin/chronoguard.cjs demo
node bin/chronoguard.cjs test examples/lossy.cjs Europe/London 2024
node bin/chronoguard.cjs test examples/utc.cjs Europe/London 2024
```

第二条命令故意使用会丢失偏移量的示例，在八个测试点中有两个失败。第三条命令使用 UTC，八个测试点均通过。将示例适配器替换为实际的读写逻辑，即可验证自己的应用。

| 任务 | 接在 `node bin/chronoguard.cjs` 后面的命令 |
| --- | --- |
| 查找模拟手机记录中的共同偏差 | `audit examples/shared.csv` |
| 检查修复后的第二次观测 | `audit examples/retest.csv` |
| 查看同一当地时间对应的两个时刻 | `check Europe/London 2024-10-27T01:30` |
| 验证钟面相差 14 小时，实际经过 13 小时 | `elapsed Europe/Berlin 2025-03-29T20:00 2025-03-30T10:00` |
| 生成时钟调整 30 分钟的测试用例 | `scan Australia/Lord_Howe 2026 --json` |

## 导入自己的记录

```csv
id,platform,zone,expected,actual,after
alarm-1,Android,Europe/London,2024-10-27T01:30Z,2024-10-27T00:30Z,
alarm-1,iOS,Europe/London,2024-10-27T01:30Z,2024-10-27T00:30Z,
```

每个任务在每个平台各占一行。同一个请求使用相同 ID。在 `expected` 填写独立的目标时刻，在 `actual` 填写实测结果。修改代码后重新运行，将新测量值填入 `after`。修正建议不会自动计为复测结果。

- [接入真实适配器和持续集成](docs/integration.zh-CN.md)
- [复现 SQLite 与 JS Date 的对照实验](docs/sqlite.zh-CN.md)
- [运行可选的 Yuga 重复日期检查](docs/yuga.zh-CN.md)
- [查看验证范围和限制](docs/verification.zh-CN.md)

部分示例取自 [Yuga #761](https://github.com/igan-project/yuga/issues/761)、[ClickHouse #137344](https://github.com/ClickHouse/ClickHouse/issues/137344)、[Memgraph #5604](https://github.com/memgraph/memgraph/issues/5604) 和 [Chrono #435](https://github.com/vicolo-dev/chrono/issues/435) 的公开报告。重放这些时间值不能证明某个上游版本已经通过测试。

## 使用范围与开发

ChronoGuard 比较你提供的记录，无法扫描手机里的应用、测量用户收件时间或从重复的钟面时间推断原始偏移量。重复日程需要单独定义产品规则。引擎支持 1970 至 2099 年，精度为毫秒。每六小时采样一次可能漏掉密集的时区变化，未来时区规则也可能调整。

修改 `web/` 或 `src/` 后，重新构建并运行测试。

```sh
node build.cjs
node build.cjs --check
node --test
```

发现漏检案例时，欢迎[提交问题](https://github.com/dky-ovo/ChronoGuard/issues/new/choose)。请附最小模拟输入、目标 UTC 时刻和观测值，提前移除个人标识与私有日志。

## 许可协议

[MIT](LICENSE) © 2026 Kaiyu Du。允许使用、修改、分发和商用。在软件副本或包含软件实质性部分的副本中，请保留版权和许可声明。
