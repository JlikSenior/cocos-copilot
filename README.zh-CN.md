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

每个 action 在 MCP 中对应一个同名工具，扩展通过调用 Editor API 实现具体行为。仓库包含 TypeScript 源码，构建后入口为 dist/main.js；该文件被打包成单文件自包含产物，发布版扩展无需 npm install，也不携带 node_modules。

当前构建共暴露 57 个 action，以编辑器运行后 GET /actions 的返回为准。

---

## 限制与安全说明
- 服务仅绑定 127.0.0.1，只用于本机自动化。
- 可选共享密钥：启动编辑器前设置 CC_MCP_TOKEN，即可要求所有会改变状态的操作携带凭证。客户端可用 Authorization: Bearer <token>，对无法设置请求头的工具可用 ?token=<token>。只读的 GET /health 与 GET /actions 保持开放，便于发现。未设置 CC_MCP_TOKEN 时行为与纯本机自动化一致，因此绝不要把端口暴露到不可信网络或多人共用机器。
- GET /health 会返回 "auth": "token" | "none"，当前鉴权模式始终可见。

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

### 用发布包安装（无需构建）
下载 cocos-mcp-bridge-<version>.zip，在 Cocos Creator 中打开「扩展 → 扩展管理器 → 从本地安装」，选择解压后的 cocos-mcp-bridge 目录；或直接解压到 YourGameProject/extensions/cocos-mcp-bridge/。在扩展管理器中启用即可。无需 npm install：dist/main.js 已内联全部依赖。

### 从源码构建
```bash
git clone https://github.com/JlikSenior/cocos-copilot.git
cd cocos-copilot
npm install
npm run build
```
然后按上面的方式从本地安装，选择仓库根目录（包含 package.json 的目录）。

### 验证
在编辑器控制台查找类似启动日志：
```
[MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp
```
如需修改端口，请在启动编辑器前设置环境变量 CC_MCP_PORT；如需强制凭证校验，同时设置 CC_MCP_TOKEN。

---

## 开发与构建
- 源码位置：source/（主要文件：main.ts、mcp-host.ts、post-command.ts、actions-schema.ts）
- `npm run build` —— 先 tsc 输出 dist/，再由 scripts/bundle.js 把 express 与 MCP SDK 内联，使 dist/main.js 自包含。若这两个依赖未被内联，构建会直接失败。
- `npm run build:store` —— 构建后生成 cocos-mcp-bridge-<version>.zip，包内仅含 package.json、dist/main.js、i18n/、LICENSE 与两份 README。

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
