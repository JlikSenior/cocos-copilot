# Cocos Copilot

支持中英文切换：英文版 README.md · 中文版 README.zh-CN.md

Promoted on LINUX.DO: https://linux.do

> 面向 Cocos Creator 的 MCP 桥接扩展。允许在编辑器内通过 MCP 或 HTTP 调用一组 action 来驱动场景、资源、组件与项目设置，用于本地自动化与集成工具（例如 Cursor 或 HTTP 脚本）。

---

## 简要说明
本扩展在 Cocos Creator 编辑器进程内启动一个本地 HTTP + MCP 服务（默认 127.0.0.1:18888），提供：

- GET /actions —— 列出可用的 action 与 payload schema
- POST /command —— 调用指定 action（{ "action": string, "payload"?: object }）
- /mcp —— Streamable HTTP MCP 端点，供像 Cursor 这样的 MCP 客户端使用

每个 action 在 MCP 中对应一个同名工具，扩展通过调用 Editor API 实现具体行为。仓库包含 TypeScript 源码，构建后入口为 dist/main.js。

---

## 限制与安全说明
- 服务默认仅绑定到 127.0.0.1，仅用于本机自动化。
- Command API 不强制校验 authToken；请把本桥接视为受信任的本机自动化，不要将端口转发或暴露到不可信网络。
- 仓库中存在一个未接入主入口的遗留实现目录 source/mcp/，通常可忽略。

---

## 代表性 action
- 场景：query_tree、query_node、create_node、delete_node、duplicate_node、set_parent
- 属性：query_node_inspector、update_node_properties、set_component_property、set_asset_reference
- 组件与预制体：add_component、instantiate_prefab、create_prefab
- 资源：query_assets、create_asset、reimport_asset、move_asset、save_asset
- 项目与编辑器：query_project_config、set_project_config、save_project、build_project、ping、get_console_logs

详见启用扩展后访问 GET /actions 获取完整列表与 payload schema。

---

## 快速上手
1. 克隆并构建：
```bash
git clone https://github.com/JlikSenior/cocos-copilot.git
cd cocos-copilot
npm install
npm run build
```

2. 在 Cocos Creator 中安装并启用扩展：
- 方法 A：将仓库复制或克隆到游戏工程的 extensions/ 目录，例如 YourGameProject/extensions/cocos-copilot/，在该目录运行 npm install && npm run build，然后在编辑器的扩展管理器中启用。
- 方法 B：在扩展管理器中使用“从本地安装（Install from disk）”，选择仓库根目录（包含 package.json 的目录），安装并启用。

3. 验证：在编辑器控制台查找类似启动日志：
```
[MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp
```
如需修改端口，请在启动编辑器前设置环境变量 CC_MCP_PORT。

---

## 开发与构建
- 源码位置：source/（主要文件：main.ts、mcp-host.ts、post-command.ts、actions-schema.ts）
- 构建命令：npm run build（TypeScript → dist/）
- 运行时依赖：@modelcontextprotocol/sdk、express

---

## 排查问题
- 未看到启动日志：确认扩展已启用且 dist/main.js 为最新构建产物。
- MCP 客户端无法列出工具：确认客户端使用的 URL 为 http://127.0.0.1:<port>/mcp，端口需与扩展监听端口一致。
- POST /command 返回错误：查看编辑器控制台日志以获取实现端的错误信息。

---

## 重要文件
- source/main.ts — 扩展生命周期与菜单方法
- source/mcp-host.ts — HTTP 与 MCP 挂载（/actions、/command、/mcp）
- source/post-command.ts — 指令分发实现
- source/actions-schema.ts — action 列表与 payload schema

---

## 作者与许可
作者：Jlik
许可：MIT — 详情见仓库根目录的 LICENSE 文件。

---

## 社区
本项目已在 LINUX.DO 社区做开源推广：https://linux.do
