# 熔炉改为 grok build GUI（ACP）

> 日期: 2026-12-11
> 对照: [oh-my-cursor](https://github.com/371684029/oh-my-cursor) 2.0 / 2.2 的 ACP 内核。页面仍用本仓库的熔炉对话皮，不搬 oh-my-cursor 的深色壳。

## 决定

| # | 主题 | 决定 |
|---|------|------|
| 1 | 开熔炉 | 就是 grok build 的 GUI。不再先铺满 TUI，也不再在 GUI / TUI 之间切换 |
| 2 | 协议 | 本机子进程 `grok agent stdio`。换行 JSON-RPC，协议版本 1。不用 `grok agent serve`，也不做自研 Chat API |
| 3 | 进程 | 一场会话一个 ACP 进程。返回群聊只关皮；「关闭熔炉 / 新开」才结束进程并 `session/new` |
| 4 | Cursor | 熔炉不再启动 `cursor-agent`。顶栏没有 Cursor 标签。设置里不再填 Cursor 命令。炼化跳进熔炉只进 grok |
| 5 | 权限 | 网关自动允许（`allow_always`，否则 `allow_once`）。对话里不加允许/拒绝卡片 |
| 6 | 能力 | 不向 grok 声明本机 `fs/*` 和 `terminal/*`。文件由 grok 自己的工具改 |
| 7 | 界面事件 | `agent_message_chunk` 写入现有气泡。工具开始记一行「工具 · 名字」。思考块不进正文。stderr 只留在服务端 |
| 8 | 图片 | 熔炉目录里小于 1.5MB 的 png/jpeg/gif/webp 作为 ACP 图片块和文字一起发送。其它附件仍是相对路径说明 |
| 9 | 不做 | 不问模式（计划 / 提问 / 审阅）。不接 Cursor、OpenCode、Claude、Codex。不恢复旧 PTY 对话上下文 |

## 代码落点

- `server/src/acp/jsonRpcStdio.js`：stdio 上的换行 JSON-RPC
- `server/src/acp/grokAcp.js`：`initialize`、`authenticate`、`session/new`、`session/prompt`、`session/cancel`
- `server/src/furnaceAcpHost.js`：按会话持有进程，并登记成 `transport: 'acp'` 的终端记录，这样现有「开着的熔炉」判断还能用
- 熔炉成员执行走 ACP，不再 `pty.spawn('grok')`
- 工作台发送走 `POST /sessions/:id/furnace/prompt`。回复经 `furnace.acp` 事件进现有 `FurnaceChatThread`

## 验收

- 假 ACP 进程：能完成 initialize、建会话、一段文字、一次权限自动允许、一次取消
- 请求开 Cursor 熔炉时，实际仍是 grok，argv 含 `agent stdio`，不含 `--model`、不含 `--always-approve`
- 熔炉顶栏没有 Cursor，也没有 TUI 开关。打开后是现有的对话皮
