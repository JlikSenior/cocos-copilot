# Cocos Copilot

Supported languages: [简体中文](README.zh-CN.md)

[![Promoted on LINUX.DO](https://img.shields.io/badge/Promoted-LINUX.DO-blue)](https://linux.do)

> MCP bridge for Cocos Creator. Allows calling a set of actions via MCP or HTTP inside the editor to drive scenes, assets, components and project settings for local automation and integration tools such as Cursor or HTTP scripts.

---

## Summary
This extension starts a local HTTP + MCP service inside the Cocos Creator editor process (default 127.0.0.1:18888) and provides:

- GET /actions — lists available actions and payload schema
- POST /command — invoke a named action: { "action": string, "payload"?: object }
- /mcp — Streamable HTTP MCP endpoint for MCP clients such as Cursor

Each action is exposed as a tool in MCP and is implemented by calling the Editor API. The repository contains TypeScript source; the built extension entry point is dist/main.js.

---

## Limitations and security notes
- The service binds to 127.0.0.1 by default and is intended for local automation only.
- The Command API does not enforce authToken checks; treat this bridge as trusted local automation and do not expose the port to untrusted networks.
- There is a legacy MCP implementation under source/mcp/ that is not wired into the main entry point. You can ignore that directory unless you intend to integrate it yourself.

---

## Representative actions
- Scene: query_tree, query_node, create_node, delete_node, duplicate_node, set_parent
- Properties: query_node_inspector, update_node_properties, set_component_property, set_asset_reference
- Components & prefabs: add_component, instantiate_prefab, create_prefab
- Assets: query_assets, create_asset, reimport_asset, move_asset, save_asset
- Project & editor: query_project_config, set_project_config, save_project, build_project, ping, get_console_logs

Refer to GET /actions for the complete list and payload schema.

---

## Quick start
1. Clone and build:
```bash
git clone https://github.com/JlikSenior/cocos-copilot.git
cd cocos-copilot
npm install
npm run build
```

2. Install and enable in Cocos Creator:
- A. Copy or clone this repo into your project under extensions/, e.g. YourGameProject/extensions/cocos-copilot/, run npm install and npm run build in that directory, then enable the extension in the editor's Extension Manager.
- B. Use "Install from disk" in the Extension Manager and select the repository root folder (the directory that contains package.json), then enable the extension.

3. Verify:
- Open the editor with the extension enabled and check the Console for:
  [MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp
- To change the port, set CC_MCP_PORT before starting the editor.

---

## Development and build
- Source: source/ (key files: main.ts, mcp-host.ts, post-command.ts, actions-schema.ts)
- Build: npm run build (TypeScript → dist/)
- Runtime dependencies: @modelcontextprotocol/sdk, express

---

## Troubleshooting
- If you do not see the startup log in the Console: ensure the extension is enabled and the built dist/main.js exists and is up to date.
- If an MCP client cannot list tools: ensure the client is pointed to http://127.0.0.1:<port>/mcp and the port matches the extension's listen port.
- If POST /command returns an error: check the editor Console for the extension's logs; command implementations may produce errors that are logged by the editor.

---

## Docs and important files
- source/main.ts — extension lifecycle and menu methods
- source/mcp-host.ts — HTTP and MCP mounting (/actions, /command, /mcp)
- source/post-command.ts — dispatch logic that maps actions to Editor calls
- source/actions-schema.ts — action list and payload schema
- docs/TESTING.md, docs/STORE.md

---

## Author and license
Author: Jlik
License: MIT — see LICENSE file in repository root for details.

---

## Community / LINUX.DO
This project is promoted on the LINUX.DO community: https://linux.do

---

## Contributing and issues
File issues or suggestions via GitHub Issues. If you share this project on LINUX.DO, include the repository link and a screenshot of the community declaration above.
