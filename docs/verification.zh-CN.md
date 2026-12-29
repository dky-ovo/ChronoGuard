# 0.2.0 验证记录

[English](verification.md) · [返回首页](../README.zh-CN.md)

以下为 macOS 上的受控本机实验。环境为 Node.js 24.22.2、时区数据 2026e、Python 3.9.6、SQLite 3.54.0。

| 命令 | 本机结果 | 验证内容 |
| --- | --- | --- |
| `node --test` | 54 项通过 | 核心、批量检测、CLI、测试生成及界面逻辑 |
| `node bin/chronoguard.cjs demo` | 当地文本错 1/2，UTC 错 0/2 | 伦敦时区下的 JavaScript Date 子进程 |
| `python3 examples/sqlite_demo.py` | 当地文本错 1/2，整数秒错 0/2 | 真实 SQLite 内存数据库 |
| `node bin/chronoguard.cjs audit examples/observed.csv` | 原始失败 2 条，复测修复 2 条 | 留存的 JS 与 SQLite 记录 |
| `node examples/verify-zones.cjs` | 418 个时区、771 次切换、3,084 次往返 | 2024、2026、2027 年内部一致性 |

时区扫描的正反转换使用同一运行环境。不同版本的时区规则可能导致不同结果。单元测试还包含独立计算的豪勋爵岛半小时回拨、阿皮亚跳过一整天和加德满都 15 分钟变更等案例。

手机 CSV 是模拟样例，不能据此判断手机平台存在缺陷。公开问题的输入值来自相应报告。这里没有针对上游版本做认证或提交补丁。尚未在已安装的 Yuga 上执行可选集成脚本。

Node 测试使用模拟 DOM 验证交互逻辑。[浏览器检查](../scripts/browser-check.cjs) 另外用 Chrome 测试打包后的应用。每次提交的结果请查看 [Actions 运行记录](https://github.com/dky-ovo/ChronoGuard/actions)。本地复现时安装 Chrome，并在开发副本中安装 playwright-core 1.56.1，执行 `node scripts/browser-check.cjs`。
