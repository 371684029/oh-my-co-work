# AGENTS.md — oh-my-co-work 项目协作指引

> 最后更新: 2026-12-10 · 适用于 oh-my-co-work **v6.14.1**（行为细节以 `package.json` 为准）

本文件面向所有在该仓库工作的贡献者和 AI Agent。阅读后再动手，能减少 80% 的格式和路径翻车。

---

## 1. 项目是什么

oh-my-co-work 是一个**本地优先的群聊式多智能体协同工作台**。

- 一个 Workflow = 一个群聊，一个 Agent / 脚本 = 一个成员
- 关键节点（启动、参数、审核）设人工闸门
- 执行端支持交互式 TUI（node-pty + xterm.js）和普通 pipe 两种模式
- 数据全部留在本机：SQLite + Markdown + 本地附件

版本现状：**6.14.1**（当前 main，以 `package.json` 为准）。**3.7** 熔炉已封板；**4.x～5.x** 文档中心、炼化、通知与打包已交付；**6.1～6.14.1** 搜索、炼化 diff、熔炉 Skill、ACTIVE 绑定工具、深色壳层已合入。未勾产品项只有 **`docs/plan-backlog.md`** 里的表；明确不做见 **`docs/plan-backlog-wont-do.md`**。历史 plan 的 `[ ]` 不是欠债。开发策略：**Windows 桌面端最小可用优先**，其它平台仅阻断性修复（见根目录 README「当前开发策略」）。

---

## 2. 目录结构

```text
.
├── web/                  # Vue 3 工作台（xterm 终端 / Element Plus UI）
│   ├── src/
│   │   ├── api.js        # 统一 API + WebSocket 入口
│   │   ├── components/   # 终端卡、终端视图、工作区
│   │   ├── views/        # 工作台、设置页
│   │   └── main.js
│   └── package.json
├── electron/             # Electron 桌面壳（main / preload / 托盘与通知）
├── skills/               # 熔炉 Grok Skills（同步至 .grok/skills）
├── server/               # Node.js + Express + Workflow 引擎
│   ├── src/
│   │   ├── index.js      # Express / WebSocket 入口
│   │   ├── routes.js     # REST 路由聚合
│   │   ├── engine/       # 会话与节点状态机（advance / gates / store …）
│   │   ├── runners.js    # 执行体抽象（pipe / terminal）
│   │   ├── processRegistry.js  # PTY / 子进程生命周期
│   │   ├── terminal/terminalService.js  # node-pty 封装
│   │   ├── db.js         # better-sqlite3 初始化与迁移
│   │   ├── bus.js        # WebSocket 广播
│   │   ├── journal.js    # Markdown 台账
│   │   ├── slashCommands.js    # / 指令
│   │   └── ...
│   └── test/             # Node test runner（node --test）
├── shared/               # @acw/shared：DTO、状态枚举、工具函数
├── scripts/              # 维护脚本（backup / pack / selftest）
├── data/                 # 运行时数据（gitignore；见 docs/tech-data-storage.md）
├── docs/                 # 产品、架构、数据与实施文档
├── packages/             # 本地 npm run pack 输出（gitignore；正式产物只发 GitHub Release）
├── start.mjs             # 开发 / 压缩包通用入口
├── start.bat             # Windows 双击入口
├── start.sh              # macOS / Linux 双击入口
└── package.json          # npm workspaces：shared | server | web
```

---

## 3. 技术栈与运行时

| 层 | 技术 |
|----|------|
| 前端框架 | Vue 3 + Element Plus + Element-Plus-X |
| 前端构建 | Vite |
| 终端前端 | xterm.js |
| 后端运行时 | Node.js >= 18（ESM only） |
| 后端框架 | Express + ws（WebSocket） |
| 交互终端 | node-pty（ConPTY / PTY） |
| 数据存储 | better-sqlite3 + Markdown 台账 + 本地附件 |
| 测试 | Node.js 内置 test runner（`node --test`） |

**npm workspaces**：`shared`、`server`、`web` 三个包共用一个 lockfile。修改 `shared` 后需要重新安装或 `npm run build` 让 workspace link 生效。

---

## 4. 启动方式

### 开发模式（推荐两个终端）

```powershell
# 终端 1：API + Workflow 引擎（带 watch）
npm run dev:server

# 终端 2：Vue 工作台（热更新）
npm run dev:web
```

浏览器访问 <http://127.0.0.1:5173>。

### 一键启动

```powershell
# 会检查 Node、npm install、构建前端、启动服务并打开浏览器
node start.mjs

# Windows 双击入口（同上的 CMD 包装）
start.bat
```

关键环境变量：

| 变量 | 默认 | 说明 |
|------|------|------|
| `ACW_PORT` | `3780` | 服务端口 |
| `ACW_AUTO_EXIT` | `0` | 设为 `1` 时，关闭浏览器后服务退出 |
| `ACW_HEADLESS_BROWSER` | `0` | 设为 `1` 时用 Playwright 无头加载页面 |

---

## 5. 编码约定

### 5.1 语言与格式

- **语言**：JS / TS 源码使用英文注释；面向用户的文案（错误信息、Markdown 台账）使用中文
- **缩进**：2 空格；字符串单引号优先
- **模块**：全项目 ESM（`"type": "module"`）。动态导入 `import()` 仅在可选依赖（如 playwright）处使用
- **文件命名**：server 源码小写驼峰（`appSettings.js`）；Vue 组件大写下划线（`TerminalView.vue`）

### 5.2 数据库与状态

- 数据库：`data/oh-my-co-work.sqlite`（生产）；迁移在 `server/src/db.js` 的 `initDb`
- 会话状态：`SESSION_STATUS`（`active | paused | waiting_human | interrupted | archived | failed`）
- 节点状态：`NODE_STATUS`（`pending | running | waiting_human | succeeded | failed | skipped`）
- 所有状态枚举来自 `@acw/shared`，禁止在业务代码里硬编码字符串

### 5.3 进程与终端

- PTY 子进程通过 `processRegistry.js` 统一管理，按 `sessionId` 或 `memberId` 聚合
- 停止会话时走 `killSessionProcesses` / `killMemberProcesses`，不要直接 `process.kill`
- `node-pty` 仅封装在 `server/src/terminal/terminalService.js`，不扩散到 engine

### 5.4 前端到后端的契约

- REST：`/api/health`（公开）、其余 `/api/*` 需要 Bearer 令牌
- WebSocket：同域 Origin 校验 + 令牌握手
- 统一错误格式：`{ ok: false, error: string }`
- 前端 API 调用集中在 `web/src/api.js`，新增路由时同步更新

### 5.5 测试

- 单元测试放在 `server/test/*.test.js`
- 运行：`npm run test`（workspace 委托到 server）
- 自愈 / 冒烟测试放在 `scripts/selftest-*.mjs`，不走 test runner
- 测试用 Node 内置 `assert` + `node:test`，不引入第三方测试库
- 套路与约定详见 `docs/spec-selftest.md`（隔离数据根 / 表征测试 / 依赖注入 / 轮询等待）

---

## 6. Git 工作流

- 主分支：`main`
- 提交信息使用 Conventional Commits（`feat:` / `fix:` / `docs:` / `refactor:` / `test:` / `chore:`）
- 行为变化必须同步更新 `docs/` 对应文档
- 新执行体 / Adapter 优先保持可插拔，不要把具体工具写死进 Workflow 内核
- **变更台账**：每个文件的增删改查记录在 `CODE_CHANGE.md`（见第 8 条）

---

## 7. AI Agent 特别规则

1. **不要假设环境**：启动前先检查 Node 版本、端口占用、依赖是否安装
2. **不要动运行时数据**：`data/`、`*.sqlite*`、`server/data/` 均为 gitignore，不要写入或提交
3. **不要泄露密钥**：`.env` 已 gitignore；代码里不要出现真实 token / 密码
4. **小步提交**：一个功能点一个 commit；一个 PR 不超过 400 行有效变更
5. **修改即文档**：改了路由、状态枚举、成员配置 schema，必须同步 README 或 docs
6. **先看 tests**：修改 engine / runners / routes 前，先读 `server/test/` 同名或相邻测试
7. **终端相关先看 terminalService.js**：不要直接在 engine 里拼 PTY 命令
8. **编码任务直接动手**：收到编码任务时直接写代码，第一响应必须是代码。禁止输出规划、拆解、步骤说明；除非用户明确要求「先规划再写」。
9. **图片一律走 `look_at`**：当前模型可能不支持图片输入（会报 `Cannot read ... does not support image input`）。遇到用户粘贴的图片、截图、PDF 或任何媒体文件，**不要**让用户转录文字、也不要用 base64 之类的变通，直接调用 `look_at`（必要时用 `multimodal-looker` 子代理）读取，再基于读出的内容回答。用户未给路径时，先问路径或去临时目录找；读回来的关键数字与路径要提示用户核对。

---

## 8. CODE_CHANGE.md 使用规则

- 位置：仓库根目录 `CODE_CHANGE.md`
- 状态：**随仓库提交**（与 AGENTS.md 一样不列入 .gitignore），作为团队可见的变更台账
- 记录时机：对任何文件执行新增 / 修改 / 删除 / 移动 / 重命名后，追加一条记录
- 记录内容：`日期 | 操作(A/M/D/R) | 路径 | 一句话说明`
- 示例格式见文件本身；保持按日期降序，最新在最上面

---

## 9. 常见任务速查

| 任务 | 命令 |
|------|------|
| 安装全部依赖 | `npm install` |
| 构建前端 | `npm run build` |
| 启动 API | `npm run dev:server` |
| 启动工作台 | `npm run dev:web` |
| 跑测试 | `npm run test` |
| 数据库迁移 | 修改 `server/src/db.js` 的 `initDb`，启动时自动执行 |
| 备份 | `npm run backup`（调用 `scripts/backup.mjs`） |
| 打包发布 | `npm run pack`（调用 `scripts/pack-release.mjs`） |
| 种子数据 | `npm run seed`（workspace 委托到 server） |

---

## 10. 参考文档

- 命名规范：`docs/` 下 Markdown 按类别前缀命名（`plan-` 版本类 / `tech-` 技术类 / `spec-` 规范类 / `guide-` 指南类 / `product-` 产品类），详见 `docs/README.md`
- `docs/product-ai-case-blog.md` — 对外案例单一事实源（痛点、场景、AI 层级、提效）；改产品叙事先改这里再同步 README
- `docs/tech-design.md` — Workflow、会话、节点、闸门设计
- `docs/tech-data-storage.md` — SQLite 与 Markdown 台账结构
- `docs/tech-tui-2x.md` — PTY 架构、协议与安全
- `docs/tech-crucible-3x.md` — 3.x 熔炉：Grok Agent、提示词适配、加人/加节点两条路径
- `docs/tech-crucible-3.7.md` — 3.x 最终封板口径
- `docs/tech-crucible-grok-client.md` — 熔炉如何托管本机 `grok` CLI（PTY，不是 Chat API）
- `docs/guide-script.md` — 脚本成员接入（BAT / PowerShell / CLI）
- `docs/guide-demo.md` — 演示流完整操作路径
- `docs/plan-6.9.0.md` — 6.9 熔炉炼化闭环（ACTIVE / 姿态 / 试跑信号）
- `docs/plan-backlog.md` — **绿线**：当前产品与未勾待办（新任务先查再开 plan）
- `docs/plan-backlog-wont-do.md` — **红线**：明确不做
- `docs/plan-6.14.1.md` — 本版补丁台账（P2 暗色余量）
- `docs/tech-architecture-map.md` — 新人读码第一张地图（版本脚注随 main）
