# 历史计划归档（只读参考）

本目录用于标记 **已封板或已被更高版本计划取代** 的设计/实施文档。文件仍保留在 `docs/` 根目录（避免破坏链接），此处仅作索引与 REPO-02 治理说明。

## 当前开发线（活跃）

活跃任务不在历史 plan 里。看 [plan-backlog.md](../plan-backlog.md)（绿线）和 [plan-backlog-wont-do.md](../plan-backlog-wont-do.md)（红线）。版本以根 `package.json` 为准。

## 历史线（只读，勿再勾选验收）

| 文档 | 说明 |
|------|------|
| plan-tui-2x.md | 2.x 内嵌 TUI 实施计划（已合入主线能力） |
| plan-crucible-3x.md | 3.x 熔炉计划（已封板） |
| plan-refactor-3.8.md | 3.8 重构（已实施，人工冒烟待补） |
| plan-docs-4x.md | 4.x 文档中心/更新计划 |
| plan-refine-search-4x.md | 4.5 炼化 / 4.6 模糊搜索计划（已实施核心） |
| plan-4.7.0 / plan-4.8.0 / plan-4.9.0.md | 4.x 末段发布线 |
| plan-5.0.0 ～ plan-5.7.0.md | 5.x 已发布版本计划（性能、通知、打包）。NTF 实机 QA 见红线，不挡发版 |
| plan-6.1.0 ～ plan-6.14.1.md | 6.x 已交付计划。未勾余量只以 plan-backlog 为准 |

版本号单一来源：仓库根 `package.json` + `scripts/sync-docs-version.mjs` → `docs/README.md`。
