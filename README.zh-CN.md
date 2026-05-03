# Cocos Copilot

**面向 Cocos Creator 的 MCP（Model Context Protocol）桥接扩展。** 在编辑器内运行后，Cursor、VS Code 或任意 HTTP/MCP 客户端可通过**同一套 action** 驱动场景、资源与项目设置。

---

## 工作原理

```mermaid
flowchart LR
  subgraph client [客户端]
    Cursor[Cursor MCP]
    Script[HTTP 脚本]
  end
  subgraph ext [扩展进程]
    HTTP["单一 HTTP 服务\n默认 :18888"]
  end
  subgraph editor [Cocos 编辑器]
    API["Editor.Message\nscene / asset-db / project / …"]
  end
  Cursor -->|/mcp| HTTP
  Script -->|/command| HTTP
  HTTP -->|内部请求 /command| HTTP
  HTTP --> API
```

1. **单端口**（默认 **`18888`**，用 **`CC_MCP_PORT`** 覆盖）：同一 Express 应用提供 **`GET /`、`/health`、`/actions`、`POST /command`** 与 **`/mcp`**（`@modelcontextprotocol/sdk` 的 Streamable HTTP）。
2. **Command API**：`GET /actions` 列出 action 与 `payload_schema`；`POST /command` 执行 `{ "action": "<名称>", "payload": { … } }`。
3. **MCP**：每个 action 对应**同名工具**；MCP 层通过本机 **`fetch` 调同端口的 `POST /command`**。兼容工具 **`execute_action`** 转发 `{ action, payload }`。  
   **在 Cursor 等 MCP 客户端里**：全部能力**已由 MCP 直接暴露**（工具列表 + 工作区 **`mcps/<server>/tools/*.json`**），**不必**再调 HTTP **仅为了查看有哪些 action**。

入口：`source/main.ts`（`load`/`unload`）。HTTP 与 MCP 挂载：`source/mcp-host.ts`。指令分发：`source/post-command.ts`。工具元数据：`source/actions-schema.ts`（`getActionsInfo()`）。

---

## 功能概览

| 领域 | 能力（代表性 action） |
|------|------------------------|
| **场景** | `query_tree`、`query_node`、`create_node`、`delete_node`、`duplicate_node`、`set_parent`、`set_node_order`、`move_node_order`、`select_node`、`clear_selection`、`open_scene`、`query_scenes`、`clear_scene`、`undo`、`redo` |
| **属性** | `query_node_inspector`、`query_node_info`、`update_node`、`update_node_properties`、`set_component_property`、`set_asset_reference`、`query_property_asset_options`、`widget_set_full_stretch` |
| **组件** | `add_component`（引擎 `cc.*`、脚本路径 / uuid / 唯一 `Foo.ts` 短名）、`instantiate_prefab`、`create_prefab` |
| **资源** | `query_assets`、`query_asset_info`、`refresh_assets`、`reimport_asset`、`create_asset`、`delete_asset`、`copy_asset`、`move_asset`、`open_asset`、`save_asset`、`clear_asset`、`query_asset_dependencies`、`query_asset_users` |
| **项目** | `query_project_config`、`set_project_config`、`save_project`、`build_project` |
| **编辑器** | `ping`、`get_console_logs`、`clear_console` / `clear_console_logs` |

**契约查阅**：**MCP 用户**以客户端工具列表与工作区 **`mcps/user-cocos-copilot/tools/*.json`** 为准；**纯 HTTP / 脚本**调用 `POST /command` 时，可用 **`GET http://127.0.0.1:<CC_MCP_PORT>/actions`**（默认 **18888**）拉取同一份元数据。

---

## 环境要求

- **Cocos Creator** >= 3.8.8（见 `package.json` → `editor`）
- **MCP 客户端**：如已启用 MCP 的 Cursor，或任意可访问 `/command` 的 HTTP 客户端

---

## 安装

### 从 Cocos 商城安装（推荐）

1. 在 Cocos Creator 中打开项目。
2. **扩展管理器** → 找到 **Cocos Copilot** → 安装 / 启用。
3. 在 **控制台** 中应看到类似：  
   `[MCP Bridge] 已启动 http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp …`  
   （具体文案可能随构建略有不同。）

### 从源码 / 克隆安装

```bash
cd cocos-copilot
npm install
npm run build
```

编译产物入口为 `dist/main.js`（见 `package.json` → `main`）。交给编辑器加载的目录必须是**本仓库根目录**（内含 `package.json`、`dist/`、`i18n/` 等）。

### 安装到某个 Cocos Creator 项目里

任选一种方式，效果相同。

**方式 A — 放进项目的 `extensions` 目录（适合团队与 Git 管理）**

1. 先在本仓库执行上面的构建，或复制到项目后再构建（见下）。
2. 将整个扩展目录复制或克隆到游戏工程下，例如：

   `你的游戏工程/extensions/cocos-copilot/`

   （中间这一层文件夹名可自定；扩展标识以目录内 `package.json` 为准，其中 `name` 为 `cocos-mcp-bridge`。）

3. 若是**先复制再构建**，在 `你的游戏工程/extensions/cocos-copilot` 下打开终端执行 `npm install` 与 `npm run build`。
4. 用 Cocos Creator **打开该游戏工程**。
5. 菜单 **扩展 → 扩展管理器** → 在 **项目**（或同等）扩展列表中找到 **cocos-mcp-bridge** / Cocos Copilot → **启用**。

**方式 B — 扩展管理器「从本地安装」**

1. 在本仓库根目录完成 `npm install` 与 `npm run build`。
2. 在 Creator 中打开 **扩展管理器** → **从本地路径安装** / **Install from disk**（不同版本文案可能略有差异）→ 选择 **包含 `package.json` 的仓库根目录**。
3. 若编辑器询问安装为**项目扩展**还是**全局扩展**，仅服务于当前工程时选**项目**即可。

启用后请在 **控制台** 确认出现 MCP Bridge 启动日志（默认端口 **18888**）。

---

## MCP 安装（Cursor）

MCP 端点由 **Creator 内的扩展进程**提供（与 `POST /command` 同一 HTTP 服务），**不需要**再单独 `npx` 装一个 MCP 服务端。只要在 Cursor（或其它 MCP 客户端）里配置 **`http://127.0.0.1:<端口>/mcp`**，且 **Creator 已打开并启用扩展**即可。

### 1. 前置条件

1. 在 **Cocos Creator** 中打开游戏工程。
2. 启用 **Cocos Copilot** / **cocos-mcp-bridge**（见上文 [安装](#安装)）。
3. 在 **控制台** 确认出现桥接启动日志，例如：  
   `[MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp …`  
   若没有此行，说明扩展未成功启动，Cursor 无法连上 MCP。

### 2. 在 Cursor 中注册 MCP

**通过界面**

1. 打开 **Cursor 设置** → **MCP**（部分版本在 **功能 → MCP**）。
2. 新增 MCP 服务器，选择支持 **HTTP URL** 的方式（Streamable HTTP / URL 等，**不要**选仅支持 stdio 的 `command` 类型）。
3. URL 填 **`http://127.0.0.1:18888/mcp`**。  
   - 必须带 **`/mcp`** 路径。  
   - **不要**填 `ws://`；本桥接在该路径上使用 HTTP Streamable MCP。

**通过 `mcp.json`**

直接编辑配置文件，在 `mcpServers` 下合并一项（具体路径以 Cursor 版本为准）：

| 范围 | 常见路径 |
|------|----------|
| 全局 | Windows：`%USERPROFILE%\.cursor\mcp.json` · macOS / Linux：`~/.cursor/mcp.json` |
| 仅当前工程 | `<工程根>/.cursor/mcp.json` |

示例：

```json
{
  "mcpServers": {
    "cocos-copilot": {
      "url": "http://127.0.0.1:18888/mcp"
    }
  }
}
```

保存后若未生效，可重启 Cursor 或按界面提示重载 MCP。

### 3. 自定义端口

若 **18888** 被占用，在启动 Creator **前**设置 **`CC_MCP_PORT`**（见下文 [配置](#配置)），重启编辑器后，将 Cursor 中的 URL 改为 **`http://127.0.0.1:<CC_MCP_PORT>/mcp`**。

### 4. 快速验证

在对话中让模型调用 **`ping`** 或 **`query_tree`**。若看不到工具或连接失败，请确认 Creator 已打开、扩展已启用，且本机 **`127.0.0.1:<端口>`** 未被拦截。

---

## HTTP 参考（Command API）

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/` 或 `/health` | 存活检测；JSON 含 `service`、`port`（监听端口）。 |
| `GET` | `/actions` | 全部 action、`payload_schema` 与示例。 |
| `POST` | `/command` | 请求体：`{ "action": string, "payload"?: object }`。 |

服务仅绑定 **`127.0.0.1`**。端口默认 **18888**，启动 Creator 前设置 **`CC_MCP_PORT`** 可修改。已设置 CORS，便于浏览器或工具调用。

---

## MCP 工具

- **每个 action 对应一个工具** — 工具名与 `action` 相同（如 `create_node`）。
- **参数** 即该 action 的 `payload` 字段（见 `/actions` 或 Cursor 内的工具 schema）。
- **`execute_action`**：`{ "action": "…", "payload": { … } }`，供旧客户端兼容。

---

## 配置

若需修改 MCP 监听端口，请在**启动 Cocos Creator 之前**设置：

| 变量 | 说明 |
|------|------|
| `CC_MCP_PORT` | **`POST /command`、`GET /actions` 与 `/mcp` 共用监听端口**（默认 **`18888`**）。须在启动 Creator 前设置。 |

---

## 扩展菜单

（菜单文案来自 `i18n`；条目定义见 `package.json` → `contributions.menu`。中文界面下一般为：）

- **输出日志** — 在控制台打印 Command API 与 MCP 地址。
- **切换 Debug 日志** — 为 `set_component_property` 底层写入增加调试输出。
- **重新加载扩展** — 提示在扩展管理器中重新加载以应用代码变更。

---

## 安全说明

- 合并后的 HTTP 服务监听 **`127.0.0.1`**，默认不向所有网卡暴露。
- **Command API 不校验 `authToken`**，请把本桥接视为**受信任的本机自动化**；勿将端口转发或暴露到不可信网络。
- `source/mcp/` 下另有遗留 MCP 实现（WebSocket、`CMCP_*`、`scene_*` 等工具名）**未**接入 `main.ts`；除非自行对接，否则可忽略。

---

## 文档

- [使用与验证说明 (TESTING.md)](docs/TESTING.md) — 可能滞后于当前桥接；**MCP 用户以 `mcps/.../tools/*.json` 为准**，纯 HTTP 集成可 **`GET /actions`**。
- [上架 Cocos 商城 (STORE.md)](docs/STORE.md) — 打包与商店提交

---

## 作者

**Jlik**

---

## 许可证

可自由使用与修改。分发请遵循 Cocos Creator 扩展相关条款。
