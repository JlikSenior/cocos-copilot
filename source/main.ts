import { startMcpHost, stopMcpHost } from "./mcp-host";
import { getBridgeDebug, setBridgeDebug } from "./bridge-state";

export { getActionsInfo } from "./actions-schema";

/** Bump when releasing or verifying the running build; printed to the console. */
const MCP_BRIDGE_BUILD = "20250321.2";

export function load() {
  console.log("[MCP Bridge] loading...");
  console.log(
    "[MCP Bridge] build: " + MCP_BRIDGE_BUILD + " (reload extension if this looks stale)",
  );

  void startMcpHost().catch((err) => {
    console.error("[MCP Bridge] failed to start HTTP + MCP:", err);
  });
}

export function unload() {
  void stopMcpHost().finally(() => {
    console.log("[MCP Bridge] HTTP server stopped");
  });
}

/** Extension menu: print URLs (must be exported for Cocos message contributions). */
function showLog() {
  const p = process.env.CC_MCP_PORT || "18888";
  console.log(
    `[MCP Bridge] http://127.0.0.1:${p}\n` +
      `  POST /command | GET /actions | GET /health\n` +
      `  Cursor MCP: http://127.0.0.1:${p}/mcp (CC_MCP_PORT; restart Creator after change)`,
  );
}

/** Toggle verbose logging for set_component_property writes. */
function toggleDebug() {
  setBridgeDebug(!getBridgeDebug());
  console.log("[MCP Bridge] debug logs: " + (getBridgeDebug() ? "on" : "off"));
}

/** Hint to reload the extension from Extension Manager after code changes. */
function reloadExtension() {
  const msg =
    "Reload this extension from menu Extension -> Extension Manager -> cocos-mcp-bridge.";
  console.log("[MCP Bridge] " + msg);
}

/** Cocos requires these on the exported module for contributions.messages methods. */
export const methods: { [key: string]: (...args: any[]) => any } = {
  showLog,
  toggleDebug,
  reloadExtension,
};
export { showLog, toggleDebug, reloadExtension };
