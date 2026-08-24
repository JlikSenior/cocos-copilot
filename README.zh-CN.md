# Cocos Copilot

> 面向 Cocos Creator 的 MCP 桥接扩展。允许在编辑器内通过 MCP 或 HTTP 调用一组 action 来驱动场景、资源、组件与项目设置，用于本地自动化与集成工具（例如 Cursor 或 HTTP 脚本）。

---

## 社区开源推广声明
- 本帖使用社区开源推广 标签： 是
- 我的开源项目完整开源，无未开源部分： 是
- 我的开源项目已链接认可 LINUX DO 社区： 是
- 我帖子内的项目介绍、AI 生成、润色内容部分已截图发出： 是
- 以上选择我承诺是永久有效的，接受社区和佬友监督： 是

---

## 简要说明
本扩展在 Cocos Creator 编辑器进程内启动一个本地 HTTP + MCP 服务（默认 127.0.0.1:18888），提供：

- GET /actions —— 列出所有可用 action 与 payload schema
- POST /command —— 调用指定 action（{ "action": string, "payload"?: object }）
- /mcp —— 支持 Streamable HTTP MCP（用于像 Cursor 这样的 MCP 客户端）

每个 action 在 MCP 层对应一个同名工具，扩展通过调用 Editor API 实现具体行为。仓库包含 TypeScript 源码，构建后产物为 dist/main.js。

---

## 功能与安全说明
- 服务默认仅绑定到 127.0.0.1，用于本地自动化。
- Command API 不对 authToken 做强校验；请把本桥接视为受信任的本机自动化，请勿将端口转发或暴露到不可信网络。
- 仓库内存在一个遗留的 MCP 子目录 source/mcp/，该实现未接入扩展主入口。

---

## 代表性 action
- 场景：query_tree、query_node、create_node、delete_node、duplicate_node、set_parent
- 属性：query_node_inspector、update_node_properties、set_component_property、set_asset_reference
- 组件与预制体：add_component、instantiate_prefab、create_prefab
- 资源：query_assets、create_asset、reimport_asset、move_asset、save_asset
- 项目与编辑器：query_project_config、set_project_config、save_project、build_project、ping、get_console_logs

请使用 GET /actions 查看完整列表与 payload schema。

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
- A. 将仓库复制或克隆到工程的 extensions/ 目录下，例如 YourGameProject/extensions/cocos-copilot/，在该目录运行 npm install 与 npm run build，然后在编辑器的扩展管理器中启用。
- B. 在扩展管理器中使用“从本地安装（Install from disk）”，选择仓库根目录（包含 package.json 的目录），然后启用扩展。

3. 验证：
- 启动编辑器并检查控制台是否出现：
  [MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp
- 如需修改端口，请在启动编辑器前设置 CC_MCP_PORT。

---

## 开发与构建
- 源码：source/（主要文件：main.ts, mcp-host.ts, post-command.ts, actions-schema.ts）
- 构建：npm run build（TypeScript → dist/）
- 运行时依赖：@modelcontextprotocol/sdk, express

---

## 排查问题
- 未看到启动日志：确认扩展已启用并且 dist/main.js 是否为最新构建产物。
- MCP 客户端无法列出工具：确认客户端使用的 URL 为 http://127.0.0.1:<port>/mcp，端口需与扩展监听端口一致。
- POST /command 返回错误：查看编辑器控制台，命令实现可能在 Editor 内部产生错误并记录在控制台。

---

## 重要文件
- source/main.ts — 扩展生命周期与菜单方法
- source/mcp-host.ts — HTTP 与 MCP 挂载（/actions、/command、/mcp）
- source/post-command.ts — 将 action 映射到 Editor 调用的分发逻辑
- source/actions-schema.ts — action 列表与 payload schema

---

## 作者与许可
作者：Jlik
许可：MIT — 详情请参见仓库根目录的 LICENSE 文件。

---

## 贡献与问题
通过 GitHub Issues 提交问题或建议。如果在 LINUX.DO 分享项目，请附上仓库链接并截图社区开源声明。

---

本项目已在 LINUX.DO 社区做开源推广： https://linux.do
