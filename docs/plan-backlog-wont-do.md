# Backlog · 明确不做（Won’t do）

> **效力**：下列条目 **禁止** 再作为发版必修、Agent 默认任务或「勾完 plan」目标。  
> 仅当用户在 issue/聊天中 **点名** 某一 ID 时，才可单独重开 ADR / 小版本。  
> 未勾且允许做的项只在 [plan-backlog.md](./plan-backlog.md)。本页是红线。

## 红线（跨版本，始终有效）

| 线 | 内容 |
| --- | --- |
| 平台 | Windows 桌面 zip/exe 是唯一功能线。Web / Linux / macOS 只修崩溃、白屏、数据丢失 |
| 数据 | 本地优先。不做云端多租户，不做文档中心自更新大包 |
| 熔炉 | 只托管本机官方 `grok agent stdio`（ACP）。不做自研 Chat API，不直连模型厂商，不再托管 `cursor-agent` |
| 自治 | L3 流程嵌入 + 人工闸门。不做 L4 无人值守全自治 |
| 编排 | 不做 BPMN，不做精确断点续跑 |
| 发布 | 桌面产物是解压即用的 zip/exe，不做 MSI 安装器 |
| 兼容 | `resolveAdaptFurnaceRole`、`POST /members/*/adapt/*` 的 410、设置里 `adapt.backup` 的**读**兼容：没人点名不得删 |
| 计划 | `plan-*.md` 与 archive 里的 `[ ]` 不是任务。任务只来自 `plan-backlog.md` 的未勾表 |

## 已点名不做的 ID

| ID / 范围 | 不做原因 |
| --- | --- |
| **TRM-06** | 6.1 已文本定格 + 只读卡；位图落盘需新 ADR，**默认不做**。 |
| **§F 历史大计划整表勾完** | 5.x / 4.x / 3.x 台账，多数已交付或已被 6.x 替代；**禁止**当欠债扫。 |
| **plan-refine-search-4x 余量** | 6.x 全局/成员搜索已替代 4.x 叙述。 |
| **plan-crucible-3x 封板前待决** | 3.x 已封板。 |
| **plan-tui-2x 验收全勾** | 交付已完成，表为历史记录。 |
| **NTF-T3/T4 实机 QA** | 非桌面发布主路径时不阻塞 Web 发版。 |
| **5.8 性能 HUD / transcript 真增量** | 优化项，无功能缺口。 |
| **Members/Prefs 全量拆至 &lt;400 行** | 已拆子组件；继续拆直至「美观」**非必修**。 |
| **grok inspect 多路径探测分支** | 当前 `.grok/skills` 约定稳定；CLI 大变再开。 |
| **resolveAdaptFurnaceRole 删除（兼容期满）** | 无用户可见收益前 **禁止**删只读兼容。 |
| **UPD-* 文档中心自更新大包** | 本地优先产品不承诺。 |

**仍建议维护（非禁止）**：`skills/**/SKILL.md` 单写（FSK-B）、自定义 workspace 同步确认、对外 CHANGELOG 口径。