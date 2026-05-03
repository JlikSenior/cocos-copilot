"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.methods = exports.getActionsInfo = void 0;
exports.load = load;
exports.unload = unload;
exports.showLog = showLog;
exports.toggleDebug = toggleDebug;
exports.reloadExtension = reloadExtension;
const mcp_host_1 = require("./mcp-host");
const bridge_state_1 = require("./bridge-state");
var actions_schema_1 = require("./actions-schema");
Object.defineProperty(exports, "getActionsInfo", { enumerable: true, get: function () { return actions_schema_1.getActionsInfo; } });
/** Bump when releasing or verifying the running build; printed to the console. */
const MCP_BRIDGE_BUILD = "20250321.2";
function load() {
    console.log("[MCP Bridge] loading...");
    console.log("[MCP Bridge] build: " + MCP_BRIDGE_BUILD + " (reload extension if this looks stale)");
    void (0, mcp_host_1.startMcpHost)().catch((err) => {
        console.error("[MCP Bridge] failed to start HTTP + MCP:", err);
    });
}
function unload() {
    void (0, mcp_host_1.stopMcpHost)().finally(() => {
        console.log("[MCP Bridge] HTTP server stopped");
    });
}
/** Extension menu: print URLs (must be exported for Cocos message contributions). */
function showLog() {
    const p = process.env.CC_MCP_PORT || "18888";
    console.log(`[MCP Bridge] http://127.0.0.1:${p}\n` +
        `  POST /command | GET /actions | GET /health\n` +
        `  Cursor MCP: http://127.0.0.1:${p}/mcp (CC_MCP_PORT; restart Creator after change)`);
}
/** Toggle verbose logging for set_component_property writes. */
function toggleDebug() {
    (0, bridge_state_1.setBridgeDebug)(!(0, bridge_state_1.getBridgeDebug)());
    console.log("[MCP Bridge] debug logs: " + ((0, bridge_state_1.getBridgeDebug)() ? "on" : "off"));
}
/** Hint to reload the extension from Extension Manager after code changes. */
function reloadExtension() {
    const msg = "Reload this extension from menu Extension -> Extension Manager -> cocos-mcp-bridge.";
    console.log("[MCP Bridge] " + msg);
}
/** Cocos requires these on the exported module for contributions.messages methods. */
exports.methods = {
    showLog,
    toggleDebug,
    reloadExtension,
};
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWFpbi5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uL3NvdXJjZS9tYWluLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7OztBQVFBLG9CQVNDO0FBRUQsd0JBSUM7QUErQlEsMEJBQU87QUFBRSxrQ0FBVztBQUFFLDBDQUFlO0FBdEQ5Qyx5Q0FBdUQ7QUFDdkQsaURBQWdFO0FBRWhFLG1EQUFrRDtBQUF6QyxnSEFBQSxjQUFjLE9BQUE7QUFFdkIsa0ZBQWtGO0FBQ2xGLE1BQU0sZ0JBQWdCLEdBQUcsWUFBWSxDQUFDO0FBRXRDLFNBQWdCLElBQUk7SUFDbEIsT0FBTyxDQUFDLEdBQUcsQ0FBQyx5QkFBeUIsQ0FBQyxDQUFDO0lBQ3ZDLE9BQU8sQ0FBQyxHQUFHLENBQ1Qsc0JBQXNCLEdBQUcsZ0JBQWdCLEdBQUcseUNBQXlDLENBQ3RGLENBQUM7SUFFRixLQUFLLElBQUEsdUJBQVksR0FBRSxDQUFDLEtBQUssQ0FBQyxDQUFDLEdBQUcsRUFBRSxFQUFFO1FBQ2hDLE9BQU8sQ0FBQyxLQUFLLENBQUMsMENBQTBDLEVBQUUsR0FBRyxDQUFDLENBQUM7SUFDakUsQ0FBQyxDQUFDLENBQUM7QUFDTCxDQUFDO0FBRUQsU0FBZ0IsTUFBTTtJQUNwQixLQUFLLElBQUEsc0JBQVcsR0FBRSxDQUFDLE9BQU8sQ0FBQyxHQUFHLEVBQUU7UUFDOUIsT0FBTyxDQUFDLEdBQUcsQ0FBQyxrQ0FBa0MsQ0FBQyxDQUFDO0lBQ2xELENBQUMsQ0FBQyxDQUFDO0FBQ0wsQ0FBQztBQUVELHFGQUFxRjtBQUNyRixTQUFTLE9BQU87SUFDZCxNQUFNLENBQUMsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLFdBQVcsSUFBSSxPQUFPLENBQUM7SUFDN0MsT0FBTyxDQUFDLEdBQUcsQ0FDVCxpQ0FBaUMsQ0FBQyxJQUFJO1FBQ3BDLGdEQUFnRDtRQUNoRCxrQ0FBa0MsQ0FBQyxrREFBa0QsQ0FDeEYsQ0FBQztBQUNKLENBQUM7QUFFRCxnRUFBZ0U7QUFDaEUsU0FBUyxXQUFXO0lBQ2xCLElBQUEsNkJBQWMsRUFBQyxDQUFDLElBQUEsNkJBQWMsR0FBRSxDQUFDLENBQUM7SUFDbEMsT0FBTyxDQUFDLEdBQUcsQ0FBQywyQkFBMkIsR0FBRyxDQUFDLElBQUEsNkJBQWMsR0FBRSxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUM7QUFDL0UsQ0FBQztBQUVELDhFQUE4RTtBQUM5RSxTQUFTLGVBQWU7SUFDdEIsTUFBTSxHQUFHLEdBQ1AscUZBQXFGLENBQUM7SUFDeEYsT0FBTyxDQUFDLEdBQUcsQ0FBQyxlQUFlLEdBQUcsR0FBRyxDQUFDLENBQUM7QUFDckMsQ0FBQztBQUVELHNGQUFzRjtBQUN6RSxRQUFBLE9BQU8sR0FBK0M7SUFDakUsT0FBTztJQUNQLFdBQVc7SUFDWCxlQUFlO0NBQ2hCLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBzdGFydE1jcEhvc3QsIHN0b3BNY3BIb3N0IH0gZnJvbSBcIi4vbWNwLWhvc3RcIjtcbmltcG9ydCB7IGdldEJyaWRnZURlYnVnLCBzZXRCcmlkZ2VEZWJ1ZyB9IGZyb20gXCIuL2JyaWRnZS1zdGF0ZVwiO1xuXG5leHBvcnQgeyBnZXRBY3Rpb25zSW5mbyB9IGZyb20gXCIuL2FjdGlvbnMtc2NoZW1hXCI7XG5cbi8qKiBCdW1wIHdoZW4gcmVsZWFzaW5nIG9yIHZlcmlmeWluZyB0aGUgcnVubmluZyBidWlsZDsgcHJpbnRlZCB0byB0aGUgY29uc29sZS4gKi9cbmNvbnN0IE1DUF9CUklER0VfQlVJTEQgPSBcIjIwMjUwMzIxLjJcIjtcblxuZXhwb3J0IGZ1bmN0aW9uIGxvYWQoKSB7XG4gIGNvbnNvbGUubG9nKFwiW01DUCBCcmlkZ2VdIGxvYWRpbmcuLi5cIik7XG4gIGNvbnNvbGUubG9nKFxuICAgIFwiW01DUCBCcmlkZ2VdIGJ1aWxkOiBcIiArIE1DUF9CUklER0VfQlVJTEQgKyBcIiAocmVsb2FkIGV4dGVuc2lvbiBpZiB0aGlzIGxvb2tzIHN0YWxlKVwiLFxuICApO1xuXG4gIHZvaWQgc3RhcnRNY3BIb3N0KCkuY2F0Y2goKGVycikgPT4ge1xuICAgIGNvbnNvbGUuZXJyb3IoXCJbTUNQIEJyaWRnZV0gZmFpbGVkIHRvIHN0YXJ0IEhUVFAgKyBNQ1A6XCIsIGVycik7XG4gIH0pO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gdW5sb2FkKCkge1xuICB2b2lkIHN0b3BNY3BIb3N0KCkuZmluYWxseSgoKSA9PiB7XG4gICAgY29uc29sZS5sb2coXCJbTUNQIEJyaWRnZV0gSFRUUCBzZXJ2ZXIgc3RvcHBlZFwiKTtcbiAgfSk7XG59XG5cbi8qKiBFeHRlbnNpb24gbWVudTogcHJpbnQgVVJMcyAobXVzdCBiZSBleHBvcnRlZCBmb3IgQ29jb3MgbWVzc2FnZSBjb250cmlidXRpb25zKS4gKi9cbmZ1bmN0aW9uIHNob3dMb2coKSB7XG4gIGNvbnN0IHAgPSBwcm9jZXNzLmVudi5DQ19NQ1BfUE9SVCB8fCBcIjE4ODg4XCI7XG4gIGNvbnNvbGUubG9nKFxuICAgIGBbTUNQIEJyaWRnZV0gaHR0cDovLzEyNy4wLjAuMToke3B9XFxuYCArXG4gICAgICBgICBQT1NUIC9jb21tYW5kIHwgR0VUIC9hY3Rpb25zIHwgR0VUIC9oZWFsdGhcXG5gICtcbiAgICAgIGAgIEN1cnNvciBNQ1A6IGh0dHA6Ly8xMjcuMC4wLjE6JHtwfS9tY3AgKENDX01DUF9QT1JUOyByZXN0YXJ0IENyZWF0b3IgYWZ0ZXIgY2hhbmdlKWAsXG4gICk7XG59XG5cbi8qKiBUb2dnbGUgdmVyYm9zZSBsb2dnaW5nIGZvciBzZXRfY29tcG9uZW50X3Byb3BlcnR5IHdyaXRlcy4gKi9cbmZ1bmN0aW9uIHRvZ2dsZURlYnVnKCkge1xuICBzZXRCcmlkZ2VEZWJ1ZyghZ2V0QnJpZGdlRGVidWcoKSk7XG4gIGNvbnNvbGUubG9nKFwiW01DUCBCcmlkZ2VdIGRlYnVnIGxvZ3M6IFwiICsgKGdldEJyaWRnZURlYnVnKCkgPyBcIm9uXCIgOiBcIm9mZlwiKSk7XG59XG5cbi8qKiBIaW50IHRvIHJlbG9hZCB0aGUgZXh0ZW5zaW9uIGZyb20gRXh0ZW5zaW9uIE1hbmFnZXIgYWZ0ZXIgY29kZSBjaGFuZ2VzLiAqL1xuZnVuY3Rpb24gcmVsb2FkRXh0ZW5zaW9uKCkge1xuICBjb25zdCBtc2cgPVxuICAgIFwiUmVsb2FkIHRoaXMgZXh0ZW5zaW9uIGZyb20gbWVudSBFeHRlbnNpb24gLT4gRXh0ZW5zaW9uIE1hbmFnZXIgLT4gY29jb3MtbWNwLWJyaWRnZS5cIjtcbiAgY29uc29sZS5sb2coXCJbTUNQIEJyaWRnZV0gXCIgKyBtc2cpO1xufVxuXG4vKiogQ29jb3MgcmVxdWlyZXMgdGhlc2Ugb24gdGhlIGV4cG9ydGVkIG1vZHVsZSBmb3IgY29udHJpYnV0aW9ucy5tZXNzYWdlcyBtZXRob2RzLiAqL1xuZXhwb3J0IGNvbnN0IG1ldGhvZHM6IHsgW2tleTogc3RyaW5nXTogKC4uLmFyZ3M6IGFueVtdKSA9PiBhbnkgfSA9IHtcbiAgc2hvd0xvZyxcbiAgdG9nZ2xlRGVidWcsXG4gIHJlbG9hZEV4dGVuc2lvbixcbn07XG5leHBvcnQgeyBzaG93TG9nLCB0b2dnbGVEZWJ1ZywgcmVsb2FkRXh0ZW5zaW9uIH07XG4iXX0=