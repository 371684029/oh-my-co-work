# 产品待办栏（backlog）

> **绿线 / 红线的唯一入口。** 版本以根目录 `package.json` 为准（当前 **6.14.1**）。
> 开工前只读本页未勾项，以及 [plan-backlog-wont-do.md](./plan-backlog-wont-do.md)。
> 各 `plan-*.md`、[archive/README.md](./archive/README.md)、以及本页以外的 `[ ]` **不是**默认任务。

最后对齐：2026-12-10。

## 绿线：当前就维护这些

行为以代码和 [README「已实现」](../README.md) 为准，不再按旧 plan 重做：

- 群聊 Workflow、人工闸门、脚本与 PTY 终端
- 熔炉：本机官方 `grok agent stdio`（ACP），打开即 grok build 对话。不托管 `cursor-agent`，不是自研 Chat API
- 文档中心、炼化 unified diff、备份恢复、Windows 桌面 zip/exe
- 6.11～6.14.1 已在 main：炼化备份键、全局搜索、patch 导出、Skill 单写、群报告用群聊名、深色壳层

**新功能默认只做 Windows 桌面端。** Web / Linux / macOS 只收阻断性修复（崩溃、白屏、数据丢失）。见 README「当前开发策略」。

## 现在可以做

都是 P2，不挡发版。细则在 [plan-6.14.1.md](./plan-6.14.1.md) §二。做完同时勾这里。

| 状态 | ID | 待办 |
| --- | --- | --- |
| [ ] | UI-DARK-05 | 熔炉 TUI/GUI 全量暗色审计（`FurnaceWorkspace*` 内联色） |
| [ ] | UI-DARK-06 | 文档顶栏独立模式按钮（`App.vue` docs topbar）统一 token |
| [ ] | UI-TOK-01 | `styles.css` 外 Vue 硬编码 rgba 渐进替换 |

## 红线

禁止把下列内容当欠债实现。点名某一 ID 才能重开。全文：[plan-backlog-wont-do.md](./plan-backlog-wont-do.md)。

- 历史计划整表勾完（2.x～5.x，以及 6.11 / 6.12 里已经交付或过期的 `[ ]`）
- TRM-06 终端位图、Grok CLI skills 多路径探测、文档中心自更新大包（UPD-*）
- 删除 `resolveAdaptFurnaceRole` 和 adapt 只读兼容
- 性能 HUD、把 Members / Prefs 继续拆到「行数好看」
- 自研 Chat API、云端多租户、L4 无人值守

## 历史计划

文件留在 `docs/` 以免断链，只读。索引：[archive/README.md](./archive/README.md)。
