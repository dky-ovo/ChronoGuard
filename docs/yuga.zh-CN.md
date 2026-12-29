# 检查 Yuga 重复规则在写入和读回后是否保留原时刻

[返回项目首页](../README.zh-CN.md) · [English](yuga.md)

[Yuga 问题 #761](https://github.com/igan-project/yuga/issues/761) 涉及伦敦时钟回拨期间的一次额外日程。2024 年 10 月 27 日，当地时间 01:30 出现了两次。脚本为每一次分别建立一条重复规则，检查序列化前后的时刻是否一致。两个预期的 UTC 时刻分别为 00:30 和 01:30。

## 运行

请使用 ChronoGuard 的临时工作副本。在该副本的根目录中，使用 Node.js 20 或更高版本安装待测依赖。若要核验特定版本，请将 `yugajs` 替换为带版本号的包名。若当前目录已能加载所需依赖，可跳过安装。

```sh
npm install --no-save --package-lock=false yugajs temporal-polyfill
npm ls yugajs temporal-polyfill
node examples/yuga.mjs
```

脚本仅在环境未原生支持 Temporal 时加载兼容实现。所需的 [Yuga API](https://github.com/igan-project/yuga/blob/main/README.md) 包括[重复规则扩展](https://github.com/igan-project/yuga/blob/main/packages/yugajs/src/addons/recurrence/index.ts)。这些包只用于此示例，ChronoGuard 核心检测无需安装。

## 解读结果

- 退出码 0 表示在当前安装环境中，两次额外日程都保留了原始时刻。
- 退出码 1 表示至少一个时刻发生变化。可检查较晚的 01:30 是否出现 `deltaMs: -3600000`。若条件允许，脚本还会尝试仅将这一次额外日程改为 UTC 保存。即使这项尝试成功，原始测试中的偏差仍会判为失败。
- 退出码 2 表示无法得出结论。请检查依赖、输入构造方式及生成的日程次数。

改存 UTC 需要已知原始时刻。脚本只修改本用例中的单次额外日程。按当地时间重复的规则仍需保留原时区。若只剩一个含义不明的当地时间，便无法据此恢复丢失的偏移量。

示例使用的 API 已对照上游源码核查。打包时未能安装可选依赖，因此尚未验证具体 Yuga 版本的运行结果。
