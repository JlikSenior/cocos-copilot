# Cocos Copilot

**MCP (Model Context Protocol) bridge for Cocos Creator.** Run the extension inside the editor so Cursor, VS Code, or any HTTP/MCP client can drive the scene, assets, and project settings through the same action set.

---

## How it works

```mermaid
flowchart LR
  subgraph client [Client]
    Cursor[Cursor MCP]
    Script[HTTP scripts]
  end
  subgraph ext [Extension process]
    HTTP["One HTTP server\n:18888 default"]
  end
  subgraph editor [Cocos Editor]
    API["Editor.Message\nscene / asset-db / project / …"]
  end
  Cursor -->|/mcp| HTTP
  Script -->|/command| HTTP
  HTTP -->|internal fetch to /command| HTTP
  HTTP --> API
```

1. **Single port** (default **`18888`**, override with **`CC_MCP_PORT`**): one Express app serves **`GET /`**, **`/health`**, **`/actions`**, **`POST /command`**, and **`/mcp`** (MCP Streamable HTTP from `@modelcontextprotocol/sdk`).
2. **Command API**: `GET /actions` lists every action and `payload_schema`; `POST /command` runs `{ "action": "<name>", "payload": { … } }`.
3. **MCP**: each action is a **tool with the same name** as `action`; the MCP layer `fetch`es `POST /command` on the same host/port. Compatibility tool **`execute_action`** forwards `{ action, payload }` to `/command`.  
   **In Cursor (and similar MCP clients)**: the full tool surface is **already exposed by MCP** (tool list + workspace **`mcps/<server>/tools/*.json`**). You **do not** need to call HTTP **just to enumerate actions**.

Entry point: `source/main.ts` (`load` / `unload`). HTTP + MCP wiring: `source/mcp-host.ts`. Command dispatch: `source/post-command.ts`. Tool metadata: `source/actions-schema.ts` (`getActionsInfo()`).

---

## Features

| Area | What you can do (representative actions) |
|------|------------------------------------------|
| **Scene** | `query_tree`, `query_node`, `create_node`, `delete_node`, `duplicate_node`, `set_parent`, `set_node_order`, `move_node_order`, `select_node`, `clear_selection`, `open_scene`, `query_scenes`, `clear_scene`, `undo`, `redo` |
| **Properties** | `query_node_inspector`, `query_node_info`, `update_node`, `update_node_properties`, `set_component_property`, `set_asset_reference`, `query_property_asset_options`, `widget_set_full_stretch` |
| **Components** | `add_component` (engine `cc.*`, script path / uuid / unique `Foo.ts` basename), `instantiate_prefab`, `create_prefab` |
| **Assets** | `query_assets`, `query_asset_info`, `refresh_assets`, `reimport_asset`, `create_asset`, `delete_asset`, `copy_asset`, `move_asset`, `open_asset`, `save_asset`, `clear_asset`, `query_asset_dependencies`, `query_asset_users` |
| **Project** | `query_project_config`, `set_project_config`, `save_project`, `build_project` |
| **Editor** | `ping`, `get_console_logs`, `clear_console` / `clear_console_logs` |

**Contract**: **MCP users** — use the client tool list and **`mcps/user-cocos-copilot/tools/*.json`**. **HTTP-only** clients calling `POST /command` may use **`GET http://127.0.0.1:<CC_MCP_PORT>/actions`** (default **18888**) for the same metadata.

---

## Requirements

- **Cocos Creator** >= 3.8.8 (see `package.json` → `editor`)
- **MCP client**: e.g. Cursor with MCP enabled, or any HTTP client for `/command`

---

## Install

### From Cocos Store (recommended)

1. Open your project in Cocos Creator.
2. **Extension Manager** → find **Cocos Copilot** → Install / Enable.
3. In **Console**, expect a line similar to:  
   `[MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp …`

### From source / clone

```bash
cd cocos-copilot
npm install
npm run build
```

The compiled entry is `dist/main.js` (`package.json` → `main`). **The folder you give to Creator must be the repo root** (the directory that contains `package.json`, `dist/`, `i18n/`, etc.).

### Install into a Cocos Creator project

Use either approach; both load the same extension.

**A — Project `extensions` folder (good for teams / version control)**

1. Build once (see above), or build **after** copying.
2. Copy or clone this repo into your game project:

   `YourGameProject/extensions/cocos-copilot/`

   (The inner folder name is arbitrary; Creator reads `package.json` inside it. Package id in `package.json` is `cocos-mcp-bridge`.)

3. If you copied **before** `npm run build`, open a terminal in `YourGameProject/extensions/cocos-copilot` and run `npm install` and `npm run build` there.
4. Open **your game project** in Cocos Creator.
5. **Extension Manager** (menu **Extension** / **扩展**) → open the **Project** (or equivalent) list → find **cocos-mcp-bridge** / Cocos Copilot → **Enable**.

**B — Install from disk via Extension Manager**

1. Build in the repo (`npm install` && `npm run build`).
2. In Creator, **Extension Manager** → use **Install from disk** / **从本地路径安装** (wording varies by version) → select the **repo root folder** (the one containing `package.json`).
3. Choose whether to install as a **project** or **global** extension when the editor asks; for one repo only, project-scoped is usually enough.

After enabling, check the **Console** for the MCP Bridge startup line (default port **18888**).

---

## MCP installation (Cursor)

The MCP endpoint is **served by the Creator extension** (same process as `POST /command`). There is no separate `npx` MCP server to install—only Cursor (or another MCP client) needs to be configured to talk to **`http://127.0.0.1:<port>/mcp`** while Creator is running.

### 1. Prerequisites

1. Open your game project in **Cocos Creator**.
2. Enable **Cocos Copilot** / **cocos-mcp-bridge** (see [Install](#install) above).
3. In **Console**, confirm the bridge line, e.g.  
   `[MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp …`  
   If it never appears, Cursor cannot connect until the extension starts successfully.

### 2. Register the server in Cursor

**From the UI**

1. Open **Cursor Settings** → **MCP** (or **Features → MCP**, depending on your Cursor version).
2. Add a new MCP server and pick the option that accepts an **HTTP URL** (Streamable HTTP / URL — not stdio-only `command` servers).
3. Set the URL to **`http://127.0.0.1:18888/mcp`**.  
   - Keep the **`/mcp`** path.  
   - Do **not** use `ws://`; this bridge uses HTTP Streamable MCP on that path.

**From `mcp.json`**

Edit the MCP config and merge a server entry (paths may vary slightly by Cursor version):

| Scope | Typical path |
|-------|----------------|
| All workspaces | Windows: `%USERPROFILE%\.cursor\mcp.json` · macOS / Linux: `~/.cursor/mcp.json` |
| Current project only | `<project-root>/.cursor/mcp.json` |

Example (add or merge under `mcpServers`):

```json
{
  "mcpServers": {
    "cocos-copilot": {
      "url": "http://127.0.0.1:18888/mcp"
    }
  }
}
```

Restart Cursor or reload MCP if the UI does not pick up the file immediately.

### 3. Custom port

If **18888** is in use, set **`CC_MCP_PORT`** **before** starting Creator (see [Configuration](#configuration)), restart the editor, then use **`http://127.0.0.1:<CC_MCP_PORT>/mcp`** in Cursor.

### 4. Quick check

In chat, ask the agent to call **`ping`** or **`query_tree`**. If tools are missing or the connection fails, confirm Creator is open, the extension is enabled, and nothing is blocking **`127.0.0.1:<port>`**.

---

## HTTP reference (Command API)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/` or `/health` | Liveness; JSON includes `service`, `port` (listen port). |
| `GET` | `/actions` | All actions + `payload_schema` + examples. |
| `POST` | `/command` | Body: `{ "action": string, "payload"?: object }`. |

The server binds to **`127.0.0.1` only**. Port defaults to **18888**; set **`CC_MCP_PORT`** before starting Creator to change it. CORS headers are set for simple browser/tooling use.

---

## MCP tools

- **One tool per action** — tool name equals `action` (e.g. `create_node`).
- **Arguments** = that action’s `payload` fields (see `/actions` or Cursor’s tool schema).
- **`execute_action`**: `{ "action": "…", "payload": { … } }` for older clients.

---

## Configuration

Set **before** starting Cocos Creator if you need to change the MCP listen port:

| Variable | Description |
|----------|-------------|
| `CC_MCP_PORT` | Listen port for **both** `POST /command`, `GET /actions`, and **`/mcp`** (default **`18888`**). Set before starting Creator. |

---

## Extension menu

(Labels come from `i18n`; keys in `package.json` → `contributions.menu`.)

- **Output log** — prints Command API and MCP URLs to the Console.
- **Toggle Debug log** — extra logging for `set_component_property` low-level writes.
- **Reload extension** — reminder to reload via Extension Manager after code changes.

---

## Security

- The combined HTTP server listens on **`127.0.0.1` only** — it is not exposed on all interfaces by default.
- The **Command API does not validate `authToken`**; treat the bridge as **trusted local automation**. Do not port-forward or expose this port to untrusted networks.
- A separate legacy MCP implementation under `source/mcp/` (WebSocket / `CMCP_*` / `scene_*` tool names) is **not** wired into `main.ts`; ignore it unless you integrate it yourself.

---

## Docs

- [Usage & verification (TESTING.md)](docs/TESTING.md) — may lag the current bridge; **MCP users**: prefer **`mcps/.../tools/*.json`**; **HTTP-only**: **`GET /actions`**.
- [Publish to Cocos Store (STORE.md)](docs/STORE.md) — packaging and store submission

---

## Author

**Jlik**

---

## License

Use and modify as needed. See Cocos Creator extension terms for distribution.
