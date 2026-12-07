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

Each action is exposed as a tool in MCP and is implemented by calling the Editor API. The repository contains TypeScript source; the built extension entry point is dist/main.js, which is bundled into a single self-contained file — the shipped extension needs no `npm install` and ships no `node_modules`.

The current build exposes 57 actions; `GET /actions` on a running editor is the authoritative list.

---

## Limitations and security notes
- The service binds to 127.0.0.1 only and is intended for local automation.
- Optional shared secret: set `CC_MCP_TOKEN` before starting the editor to require a credential on every state-changing request. Clients may send `Authorization: Bearer <token>`, or `?token=<token>` for tools that cannot set headers. Read-only `GET /health` and `GET /actions` stay open so discovery keeps working. With `CC_MCP_TOKEN` unset the bridge behaves as plain local automation, which is why the port must never be exposed to an untrusted network or a shared machine.
- `GET /health` reports `"auth": "token" | "none"` so the active mode is always visible.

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

### Install from a release package (no build step)
Download the `cocos-mcp-bridge-<version>.zip`, then in Cocos Creator use **Extension → Extension Manager → Install from disk** and select the extracted `cocos-mcp-bridge` folder, or unzip it into `YourGameProject/extensions/cocos-mcp-bridge/`. Enable it in the Extension Manager. No `npm install` is required: `dist/main.js` already contains every dependency.

### Build from source
```bash
git clone https://github.com/JlikSenior/cocos-copilot.git
cd cocos-copilot
npm install
npm run build
```
Then install from disk as above, pointing at the repository root (the directory that contains `package.json`).

### Verify
- Open the editor with the extension enabled and check the Console for:
  `[MCP Bridge] listening http://127.0.0.1:18888 — POST /command | GET /actions | MCP /mcp`
- To change the port, set `CC_MCP_PORT` before starting the editor. To require a credential, also set `CC_MCP_TOKEN`.

---

## Development and build
- Source: source/ (key files: main.ts, mcp-host.ts, post-command.ts, actions-schema.ts)
- `npm run build` — `tsc` to `dist/`, then `scripts/bundle.js` inlines express and the MCP SDK so `dist/main.js` is self-contained. The bundle step fails the build if those dependencies were not inlined.
- `npm run build:store` — builds, then produces `cocos-mcp-bridge-<version>.zip` containing only `package.json`, `dist/main.js`, `i18n/`, `LICENSE` and the readmes.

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
- scripts/bundle.js — self-contained bundle step
- scripts/pack-for-store.js — store package builder

---

## Author and license
Author: Jlik
License: MIT — see LICENSE file in repository root for details.

---

## Community
This project is promoted on the LINUX.DO community: https://linux.do
