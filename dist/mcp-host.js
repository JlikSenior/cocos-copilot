"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startMcpHost = startMcpHost;
exports.stopMcpHost = stopMcpHost;
/**
 * Single HTTP server in the extension process: Command API (/command, /actions, …) and MCP Streamable HTTP (/mcp) on one port.
 * MCP tools forward to POST /command on the same host via fetch (no duplicated business logic).
 *
 * The MCP SDK is required through static relative specifiers (not a bare specifier, not a computed
 * path) so that the emitted build can be bundled into one self-contained file. That removes the
 * requirement to ship a 50 MB node_modules folder with the extension.
 */
const crypto_1 = require("crypto");
const express_1 = __importDefault(require("express"));
const actions_schema_1 = require("./actions-schema");
const in_memory_event_store_1 = require("./in-memory-event-store");
const post_command_1 = require("./post-command");
/* eslint-disable @typescript-eslint/no-var-requires */
const sdkServer = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/server/index.js");
const streamableHttp = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/server/streamableHttp.js");
const expressHelper = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/server/express.js");
const types = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/types.js");
/* eslint-enable @typescript-eslint/no-var-requires */
const { Server } = sdkServer;
const { StreamableHTTPServerTransport } = streamableHttp;
const { createMcpExpressApp } = expressHelper;
const { CallToolRequestSchema, ListToolsRequestSchema, isInitializeRequest } = types;
/** Make failures obvious in MCP tool text (models often skim raw JSON). */
function formatMcpToolResultBody(action, httpRes, body) {
    let parsed = null;
    try {
        parsed = JSON.parse(body);
    }
    catch (_a) {
        /* not JSON */
    }
    if (!httpRes.ok) {
        const detail = parsed ? JSON.stringify(parsed, null, 2) : body;
        return [
            "!!! COMMAND HTTP ERROR (treat as failure) !!!",
            `action: ${action}`,
            `http_status: ${httpRes.status}`,
            detail ? `body:\n${detail}` : "",
        ]
            .filter(Boolean)
            .join("\n");
    }
    if (parsed && parsed.status === "error") {
        const act = typeof parsed.action === "string" ? parsed.action : action;
        const lines = [
            "!!! COMMAND FAILED — read engine/Cocos message before assuming success !!!",
            `action: ${act}`,
        ];
        if (typeof parsed.message === "string")
            lines.push(`message: ${parsed.message}`);
        if (typeof parsed.reason === "string")
            lines.push(`reason: ${parsed.reason}`);
        if (typeof parsed.set_status === "string")
            lines.push(`set_status: ${parsed.set_status}`);
        if (typeof parsed.hint === "string")
            lines.push(`hint: ${parsed.hint}`);
        if (parsed.failed != null)
            lines.push(`failed: ${JSON.stringify(parsed.failed)}`);
        if (parsed.failed_props != null)
            lines.push(`failed_props: ${JSON.stringify(parsed.failed_props)}`);
        if (parsed.updated != null)
            lines.push(`updated: ${JSON.stringify(parsed.updated)}`);
        lines.push("", "full_json:", body);
        return lines.join("\n");
    }
    return body;
}
const sessionTransports = {};
let mcpHttpServer;
/** Map actions-schema payload fields to MCP JSON Schema (inputSchema). */
function payloadFieldToProperty(field) {
    const desc = field.description;
    const t = field.type.trim().toLowerCase();
    const base = (extra) => (Object.assign({ description: desc }, extra));
    if (t === "string")
        return base({ type: "string" });
    if (t === "boolean")
        return base({ type: "boolean" });
    if (t === "number")
        return base({ type: "number" });
    if (t === "integer")
        return base({ type: "integer" });
    if (t === "object")
        return base({ type: "object", additionalProperties: true });
    if (t === "any")
        return { description: desc };
    if (t === "array" || t.startsWith("array"))
        return base({ type: "array", items: {} });
    return {
        description: `${desc} (declared type: ${field.type}; see GET /actions payload_schema)`,
    };
}
function buildToolInputSchema(payload_schema) {
    const properties = {};
    const required = [];
    for (const [key, field] of Object.entries(payload_schema)) {
        properties[key] = payloadFieldToProperty(field);
        if (field.required)
            required.push(key);
    }
    const schema = {
        type: "object",
        properties,
    };
    if (required.length)
        schema.required = required;
    return schema;
}
function createBridgeMcpServer(commandBaseUrl) {
    const mcp = new Server({ name: "cocos-mcp-bridge", version: "1.0.0" }, { capabilities: { tools: {} } });
    mcp.setRequestHandler(ListToolsRequestSchema, async () => {
        const info = (0, actions_schema_1.getActionsInfo)();
        const tools = info.actions.map((a) => ({
            name: a.name,
            description: a.description,
            inputSchema: buildToolInputSchema(a.payload_schema),
        }));
        tools.push({
            name: "execute_action",
            description: "Legacy dispatcher: send { action, payload } in one call, identical to POST /command. Prefer invoking each action as a dedicated tool.",
            inputSchema: {
                type: "object",
                properties: {
                    action: { type: "string", description: "Action name, e.g. ping or query_tree" },
                    payload: {
                        type: "object",
                        additionalProperties: true,
                        description: "Optional payload object for that action",
                    },
                },
                required: ["action"],
            },
        });
        return { tools };
    });
    mcp.setRequestHandler(CallToolRequestSchema, async (request) => {
        var _a, _b, _c;
        const toolName = request.params.name;
        const args = (_a = request.params.arguments) !== null && _a !== void 0 ? _a : {};
        let action;
        let payload;
        if (toolName === "execute_action") {
            const a = args;
            action = String((_b = a.action) !== null && _b !== void 0 ? _b : "").trim();
            payload = (_c = a.payload) !== null && _c !== void 0 ? _c : {};
            if (!action)
                throw new Error("execute_action: missing action");
        }
        else {
            const names = new Set((0, actions_schema_1.getActionsInfo)().actions.map((x) => x.name));
            if (!names.has(toolName)) {
                throw new Error(`Unknown tool: ${toolName}`);
            }
            action = toolName;
            payload = Object.assign({}, args);
        }
        const res = await fetch(`${commandBaseUrl}/command`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, payload }),
        });
        const text = await res.text();
        const out = formatMcpToolResultBody(action, res, text);
        return {
            content: [{ type: "text", text: out }],
        };
    });
    return mcp;
}
function getMcpSessionHeader(req) {
    const v = req.headers["mcp-session-id"];
    if (Array.isArray(v)) {
        return v[0];
    }
    return typeof v === "string" ? v : undefined;
}
/** Command API and MCP share one port (default 18888, env CC_MCP_PORT). */
async function startMcpHost() {
    if (mcpHttpServer) {
        return;
    }
    const port = parseInt(process.env.CC_MCP_PORT || "18888", 10);
    if (Number.isNaN(port) || port < 1 || port > 65535) {
        throw new Error(`Invalid CC_MCP_PORT: ${process.env.CC_MCP_PORT}`);
    }
    const commandBaseUrl = `http://127.0.0.1:${port}`;
    const app = createMcpExpressApp({ host: "127.0.0.1" });
    app.use((req, res, next) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        if (req.method === "OPTIONS") {
            res.status(200).end();
            return;
        }
        next();
    });
    // Optional shared-secret guard. Off by default so existing local setups keep working unchanged.
    // Set CC_MCP_TOKEN in the environment to require every state-changing request to present it
    // (Authorization: Bearer <token>, or ?token=<token> for clients that cannot set headers).
    const authToken = (process.env.CC_MCP_TOKEN || "").trim();
    if (authToken) {
        app.use((req, res, next) => {
            if (req.method === "GET" || req.method === "OPTIONS") {
                next();
                return;
            }
            const header = req.get("authorization") || "";
            const bearer = header.toLowerCase().startsWith("bearer ")
                ? header.slice(7).trim()
                : "";
            const fromQuery = typeof req.query.token === "string" ? req.query.token : "";
            if (bearer === authToken || fromQuery === authToken) {
                next();
                return;
            }
            res
                .status(401)
                .type("application/json")
                .send({
                status: "error",
                error: "unauthorized: missing or invalid CC_MCP_TOKEN",
            });
        });
    }
    app.get(["/", "/health"], (_req, res) => {
        res.type("application/json").send(JSON.stringify({
            status: "ok",
            service: "cocos-mcp-bridge",
            port,
            auth: authToken ? "token" : "none",
        }));
    });
    app.get("/actions", (_req, res) => {
        res.type("application/json").send(JSON.stringify(Object.assign({ status: "success" }, (0, actions_schema_1.getActionsInfo)())));
    });
    app.post("/command", express_1.default.json({ limit: "50mb" }), async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        try {
            const body = req.body && typeof req.body === "object"
                ? req.body
                : {};
            await (0, post_command_1.dispatchPostCommand)(res, body);
        }
        catch (err) {
            console.error("[MCP Bridge] /command unhandled error:", err);
            if (!res.headersSent) {
                res.status(500).json({
                    status: "error",
                    message: err instanceof Error ? err.message : String(err),
                });
            }
        }
    });
    app.all("/mcp", async (req, res) => {
        try {
            const sessionId = getMcpSessionHeader(req);
            let transport;
            if (sessionId && sessionTransports[sessionId]) {
                transport = sessionTransports[sessionId];
            }
            else if (!sessionId &&
                req.method === "POST" &&
                isInitializeRequest(req.body)) {
                const eventStore = new in_memory_event_store_1.InMemoryEventStore();
                transport = new StreamableHTTPServerTransport({
                    sessionIdGenerator: () => (0, crypto_1.randomUUID)(),
                    eventStore,
                    onsessioninitialized: (sid) => {
                        sessionTransports[sid] = transport;
                    },
                });
                transport.onclose = () => {
                    const sid = transport.sessionId;
                    if (sid && sessionTransports[sid]) {
                        delete sessionTransports[sid];
                    }
                };
                const mcpServer = createBridgeMcpServer(commandBaseUrl);
                await mcpServer.connect(transport);
            }
            else {
                res.status(400).json({
                    jsonrpc: "2.0",
                    error: {
                        code: -32000,
                        message: "Bad Request: need Mcp-Session-Id or POST initialize first (no session)",
                    },
                    id: null,
                });
                return;
            }
            await transport.handleRequest(req, res, req.body);
        }
        catch (err) {
            console.error("[MCP Bridge] MCP /mcp error:", err);
            if (!res.headersSent) {
                res.status(500).json({
                    jsonrpc: "2.0",
                    error: { code: -32603, message: "Internal server error" },
                    id: null,
                });
            }
        }
    });
    app.use((req, res) => {
        res.status(404).type("application/json").send(JSON.stringify({
            status: "error",
            message: `Not found: ${req.method} ${req.path}. Try GET /, /health, /actions, POST /command, or MCP POST /mcp (port ${port})`,
        }));
    });
    await new Promise((resolve, reject) => {
        const srv = app.listen(port, "127.0.0.1", () => resolve());
        mcpHttpServer = srv;
        srv.on("error", reject);
    });
    console.log(`[MCP Bridge] listening http://127.0.0.1:${port} — POST /command | GET /actions | MCP /mcp (set CC_MCP_PORT to change)`);
}
async function stopMcpHost() {
    for (const sid of Object.keys(sessionTransports)) {
        try {
            await sessionTransports[sid].close();
        }
        catch (_) {
            /* ignore */
        }
        delete sessionTransports[sid];
    }
    if (mcpHttpServer) {
        await new Promise((resolve) => {
            mcpHttpServer.close(() => resolve());
        });
        mcpHttpServer = undefined;
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWNwLWhvc3QuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvbWNwLWhvc3QudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7QUEyTUEsb0NBc0tDO0FBRUQsa0NBZUM7QUFsWUQ7Ozs7Ozs7R0FPRztBQUNILG1DQUFvQztBQUVwQyxzREFBOEI7QUFFOUIscURBQWtEO0FBQ2xELG1FQUE2RDtBQUM3RCxpREFBcUQ7QUFFckQsdURBQXVEO0FBQ3ZELE1BQU0sU0FBUyxHQUFHLE9BQU8sQ0FBQyxvRUFBb0UsQ0FBQyxDQUFDO0FBQ2hHLE1BQU0sY0FBYyxHQUFHLE9BQU8sQ0FBQyw2RUFBNkUsQ0FBQyxDQUFDO0FBQzlHLE1BQU0sYUFBYSxHQUFHLE9BQU8sQ0FBQyxzRUFBc0UsQ0FBQyxDQUFDO0FBQ3RHLE1BQU0sS0FBSyxHQUFHLE9BQU8sQ0FBQyw2REFBNkQsQ0FBQyxDQUFDO0FBQ3JGLHNEQUFzRDtBQUV0RCxNQUFNLEVBQUUsTUFBTSxFQUFFLEdBQUcsU0FBUyxDQUFDO0FBQzdCLE1BQU0sRUFBRSw2QkFBNkIsRUFBRSxHQUFHLGNBQWMsQ0FBQztBQUN6RCxNQUFNLEVBQUUsbUJBQW1CLEVBQUUsR0FBRyxhQUFhLENBQUM7QUFDOUMsTUFBTSxFQUFFLHFCQUFxQixFQUFFLHNCQUFzQixFQUFFLG1CQUFtQixFQUFFLEdBQzFFLEtBQUssQ0FBQztBQUtSLDJFQUEyRTtBQUMzRSxTQUFTLHVCQUF1QixDQUFDLE1BQWMsRUFBRSxPQUE0QixFQUFFLElBQVk7SUFDekYsSUFBSSxNQUFNLEdBQW1DLElBQUksQ0FBQztJQUNsRCxJQUFJLENBQUM7UUFDSCxNQUFNLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQTRCLENBQUM7SUFDdkQsQ0FBQztJQUFDLFdBQU0sQ0FBQztRQUNQLGNBQWM7SUFDaEIsQ0FBQztJQUVELElBQUksQ0FBQyxPQUFPLENBQUMsRUFBRSxFQUFFLENBQUM7UUFDaEIsTUFBTSxNQUFNLEdBQUcsTUFBTSxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLE1BQU0sRUFBRSxJQUFJLEVBQUUsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQztRQUMvRCxPQUFPO1lBQ0wsK0NBQStDO1lBQy9DLFdBQVcsTUFBTSxFQUFFO1lBQ25CLGdCQUFnQixPQUFPLENBQUMsTUFBTSxFQUFFO1lBQ2hDLE1BQU0sQ0FBQyxDQUFDLENBQUMsVUFBVSxNQUFNLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRTtTQUNqQzthQUNFLE1BQU0sQ0FBQyxPQUFPLENBQUM7YUFDZixJQUFJLENBQUMsSUFBSSxDQUFDLENBQUM7SUFDaEIsQ0FBQztJQUVELElBQUksTUFBTSxJQUFJLE1BQU0sQ0FBQyxNQUFNLEtBQUssT0FBTyxFQUFFLENBQUM7UUFDeEMsTUFBTSxHQUFHLEdBQUcsT0FBTyxNQUFNLENBQUMsTUFBTSxLQUFLLFFBQVEsQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDO1FBQ3ZFLE1BQU0sS0FBSyxHQUFhO1lBQ3RCLDRFQUE0RTtZQUM1RSxXQUFXLEdBQUcsRUFBRTtTQUNqQixDQUFDO1FBQ0YsSUFBSSxPQUFPLE1BQU0sQ0FBQyxPQUFPLEtBQUssUUFBUTtZQUFFLEtBQUssQ0FBQyxJQUFJLENBQUMsWUFBWSxNQUFNLENBQUMsT0FBTyxFQUFFLENBQUMsQ0FBQztRQUNqRixJQUFJLE9BQU8sTUFBTSxDQUFDLE1BQU0sS0FBSyxRQUFRO1lBQUUsS0FBSyxDQUFDLElBQUksQ0FBQyxXQUFXLE1BQU0sQ0FBQyxNQUFNLEVBQUUsQ0FBQyxDQUFDO1FBQzlFLElBQUksT0FBTyxNQUFNLENBQUMsVUFBVSxLQUFLLFFBQVE7WUFBRSxLQUFLLENBQUMsSUFBSSxDQUFDLGVBQWUsTUFBTSxDQUFDLFVBQVUsRUFBRSxDQUFDLENBQUM7UUFDMUYsSUFBSSxPQUFPLE1BQU0sQ0FBQyxJQUFJLEtBQUssUUFBUTtZQUFFLEtBQUssQ0FBQyxJQUFJLENBQUMsU0FBUyxNQUFNLENBQUMsSUFBSSxFQUFFLENBQUMsQ0FBQztRQUN4RSxJQUFJLE1BQU0sQ0FBQyxNQUFNLElBQUksSUFBSTtZQUFFLEtBQUssQ0FBQyxJQUFJLENBQUMsV0FBVyxJQUFJLENBQUMsU0FBUyxDQUFDLE1BQU0sQ0FBQyxNQUFNLENBQUMsRUFBRSxDQUFDLENBQUM7UUFDbEYsSUFBSSxNQUFNLENBQUMsWUFBWSxJQUFJLElBQUk7WUFBRSxLQUFLLENBQUMsSUFBSSxDQUFDLGlCQUFpQixJQUFJLENBQUMsU0FBUyxDQUFDLE1BQU0sQ0FBQyxZQUFZLENBQUMsRUFBRSxDQUFDLENBQUM7UUFDcEcsSUFBSSxNQUFNLENBQUMsT0FBTyxJQUFJLElBQUk7WUFBRSxLQUFLLENBQUMsSUFBSSxDQUFDLFlBQVksSUFBSSxDQUFDLFNBQVMsQ0FBQyxNQUFNLENBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQyxDQUFDO1FBQ3JGLEtBQUssQ0FBQyxJQUFJLENBQUMsRUFBRSxFQUFFLFlBQVksRUFBRSxJQUFJLENBQUMsQ0FBQztRQUNuQyxPQUFPLEtBQUssQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLENBQUM7SUFDMUIsQ0FBQztJQUVELE9BQU8sSUFBSSxDQUFDO0FBQ2QsQ0FBQztBQVFELE1BQU0saUJBQWlCLEdBQXdDLEVBQUUsQ0FBQztBQUVsRSxJQUFJLGFBQXFDLENBQUM7QUFFMUMsMEVBQTBFO0FBQzFFLFNBQVMsc0JBQXNCLENBQUMsS0FBbUI7SUFDakQsTUFBTSxJQUFJLEdBQUcsS0FBSyxDQUFDLFdBQVcsQ0FBQztJQUMvQixNQUFNLENBQUMsR0FBRyxLQUFLLENBQUMsSUFBSSxDQUFDLElBQUksRUFBRSxDQUFDLFdBQVcsRUFBRSxDQUFDO0lBQzFDLE1BQU0sSUFBSSxHQUFHLENBQUMsS0FBOEIsRUFBRSxFQUFFLENBQUMsaUJBQUcsV0FBVyxFQUFFLElBQUksSUFBSyxLQUFLLEVBQUcsQ0FBQztJQUNuRixJQUFJLENBQUMsS0FBSyxRQUFRO1FBQUUsT0FBTyxJQUFJLENBQUMsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLENBQUMsQ0FBQztJQUNwRCxJQUFJLENBQUMsS0FBSyxTQUFTO1FBQUUsT0FBTyxJQUFJLENBQUMsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLENBQUMsQ0FBQztJQUN0RCxJQUFJLENBQUMsS0FBSyxRQUFRO1FBQUUsT0FBTyxJQUFJLENBQUMsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLENBQUMsQ0FBQztJQUNwRCxJQUFJLENBQUMsS0FBSyxTQUFTO1FBQUUsT0FBTyxJQUFJLENBQUMsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLENBQUMsQ0FBQztJQUN0RCxJQUFJLENBQUMsS0FBSyxRQUFRO1FBQUUsT0FBTyxJQUFJLENBQUMsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLG9CQUFvQixFQUFFLElBQUksRUFBRSxDQUFDLENBQUM7SUFDaEYsSUFBSSxDQUFDLEtBQUssS0FBSztRQUFFLE9BQU8sRUFBRSxXQUFXLEVBQUUsSUFBSSxFQUFFLENBQUM7SUFDOUMsSUFBSSxDQUFDLEtBQUssT0FBTyxJQUFJLENBQUMsQ0FBQyxVQUFVLENBQUMsT0FBTyxDQUFDO1FBQ3hDLE9BQU8sSUFBSSxDQUFDLEVBQUUsSUFBSSxFQUFFLE9BQU8sRUFBRSxLQUFLLEVBQUUsRUFBRSxFQUFFLENBQUMsQ0FBQztJQUM1QyxPQUFPO1FBQ0wsV0FBVyxFQUFFLEdBQUcsSUFBSSxvQkFBb0IsS0FBSyxDQUFDLElBQUksb0NBQW9DO0tBQ3ZGLENBQUM7QUFDSixDQUFDO0FBRUQsU0FBUyxvQkFBb0IsQ0FDM0IsY0FBNEM7SUFFNUMsTUFBTSxVQUFVLEdBQTRCLEVBQUUsQ0FBQztJQUMvQyxNQUFNLFFBQVEsR0FBYSxFQUFFLENBQUM7SUFDOUIsS0FBSyxNQUFNLENBQUMsR0FBRyxFQUFFLEtBQUssQ0FBQyxJQUFJLE1BQU0sQ0FBQyxPQUFPLENBQUMsY0FBYyxDQUFDLEVBQUUsQ0FBQztRQUMxRCxVQUFVLENBQUMsR0FBRyxDQUFDLEdBQUcsc0JBQXNCLENBQUMsS0FBSyxDQUFDLENBQUM7UUFDaEQsSUFBSSxLQUFLLENBQUMsUUFBUTtZQUFFLFFBQVEsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUM7SUFDekMsQ0FBQztJQUNELE1BQU0sTUFBTSxHQUE0QjtRQUN0QyxJQUFJLEVBQUUsUUFBUTtRQUNkLFVBQVU7S0FDWCxDQUFDO0lBQ0YsSUFBSSxRQUFRLENBQUMsTUFBTTtRQUFFLE1BQU0sQ0FBQyxRQUFRLEdBQUcsUUFBUSxDQUFDO0lBQ2hELE9BQU8sTUFBTSxDQUFDO0FBQ2hCLENBQUM7QUFFRCxTQUFTLHFCQUFxQixDQUFDLGNBQXNCO0lBQ25ELE1BQU0sR0FBRyxHQUFHLElBQUksTUFBTSxDQUNwQixFQUFFLElBQUksRUFBRSxrQkFBa0IsRUFBRSxPQUFPLEVBQUUsT0FBTyxFQUFFLEVBQzlDLEVBQUUsWUFBWSxFQUFFLEVBQUUsS0FBSyxFQUFFLEVBQUUsRUFBRSxFQUFFLENBQ2hDLENBQUM7SUFFRixHQUFHLENBQUMsaUJBQWlCLENBQUMsc0JBQXNCLEVBQUUsS0FBSyxJQUFJLEVBQUU7UUFDdkQsTUFBTSxJQUFJLEdBQUcsSUFBQSwrQkFBYyxHQUFFLENBQUM7UUFDOUIsTUFBTSxLQUFLLEdBQUcsSUFBSSxDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLEVBQUUsRUFBRSxDQUFDLENBQUM7WUFDckMsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJO1lBQ1osV0FBVyxFQUFFLENBQUMsQ0FBQyxXQUFXO1lBQzFCLFdBQVcsRUFBRSxvQkFBb0IsQ0FDL0IsQ0FBQyxDQUFDLGNBQThDLENBQ2pEO1NBQ0YsQ0FBQyxDQUFDLENBQUM7UUFDSixLQUFLLENBQUMsSUFBSSxDQUFDO1lBQ1QsSUFBSSxFQUFFLGdCQUFnQjtZQUN0QixXQUFXLEVBQ1QsdUlBQXVJO1lBQ3pJLFdBQVcsRUFBRTtnQkFDWCxJQUFJLEVBQUUsUUFBUTtnQkFDZCxVQUFVLEVBQUU7b0JBQ1YsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxXQUFXLEVBQUUsc0NBQXNDLEVBQUU7b0JBQy9FLE9BQU8sRUFBRTt3QkFDUCxJQUFJLEVBQUUsUUFBUTt3QkFDZCxvQkFBb0IsRUFBRSxJQUFJO3dCQUMxQixXQUFXLEVBQUUseUNBQXlDO3FCQUN2RDtpQkFDRjtnQkFDRCxRQUFRLEVBQUUsQ0FBQyxRQUFRLENBQUM7YUFDckI7U0FDRixDQUFDLENBQUM7UUFDSCxPQUFPLEVBQUUsS0FBSyxFQUFFLENBQUM7SUFDbkIsQ0FBQyxDQUFDLENBQUM7SUFFSCxHQUFHLENBQUMsaUJBQWlCLENBQ25CLHFCQUFxQixFQUNyQixLQUFLLEVBQUUsT0FFTixFQUFFLEVBQUU7O1FBQ0gsTUFBTSxRQUFRLEdBQUcsT0FBTyxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUM7UUFDckMsTUFBTSxJQUFJLEdBQUcsTUFBQSxPQUFPLENBQUMsTUFBTSxDQUFDLFNBQVMsbUNBQUksRUFBRSxDQUFDO1FBRTVDLElBQUksTUFBYyxDQUFDO1FBQ25CLElBQUksT0FBZ0MsQ0FBQztRQUVyQyxJQUFJLFFBQVEsS0FBSyxnQkFBZ0IsRUFBRSxDQUFDO1lBQ2xDLE1BQU0sQ0FBQyxHQUFHLElBQThELENBQUM7WUFDekUsTUFBTSxHQUFHLE1BQU0sQ0FBQyxNQUFBLENBQUMsQ0FBQyxNQUFNLG1DQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO1lBQ3ZDLE9BQU8sR0FBRyxNQUFBLENBQUMsQ0FBQyxPQUFPLG1DQUFJLEVBQUUsQ0FBQztZQUMxQixJQUFJLENBQUMsTUFBTTtnQkFBRSxNQUFNLElBQUksS0FBSyxDQUFDLGdDQUFnQyxDQUFDLENBQUM7UUFDakUsQ0FBQzthQUFNLENBQUM7WUFDTixNQUFNLEtBQUssR0FBRyxJQUFJLEdBQUcsQ0FBQyxJQUFBLCtCQUFjLEdBQUUsQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQztZQUNuRSxJQUFJLENBQUMsS0FBSyxDQUFDLEdBQUcsQ0FBQyxRQUFRLENBQUMsRUFBRSxDQUFDO2dCQUN6QixNQUFNLElBQUksS0FBSyxDQUFDLGlCQUFpQixRQUFRLEVBQUUsQ0FBQyxDQUFDO1lBQy9DLENBQUM7WUFDRCxNQUFNLEdBQUcsUUFBUSxDQUFDO1lBQ2xCLE9BQU8sR0FBRyxrQkFBSyxJQUFJLENBQTZCLENBQUM7UUFDbkQsQ0FBQztRQUVELE1BQU0sR0FBRyxHQUFHLE1BQU0sS0FBSyxDQUFDLEdBQUcsY0FBYyxVQUFVLEVBQUU7WUFDbkQsTUFBTSxFQUFFLE1BQU07WUFDZCxPQUFPLEVBQUUsRUFBRSxjQUFjLEVBQUUsa0JBQWtCLEVBQUU7WUFDL0MsSUFBSSxFQUFFLElBQUksQ0FBQyxTQUFTLENBQUMsRUFBRSxNQUFNLEVBQUUsT0FBTyxFQUFFLENBQUM7U0FDMUMsQ0FBQyxDQUFDO1FBQ0gsTUFBTSxJQUFJLEdBQUcsTUFBTSxHQUFHLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDOUIsTUFBTSxHQUFHLEdBQUcsdUJBQXVCLENBQUMsTUFBTSxFQUFFLEdBQUcsRUFBRSxJQUFJLENBQUMsQ0FBQztRQUN2RCxPQUFPO1lBQ0wsT0FBTyxFQUFFLENBQUMsRUFBRSxJQUFJLEVBQUUsTUFBZSxFQUFFLElBQUksRUFBRSxHQUFHLEVBQUUsQ0FBQztTQUNoRCxDQUFDO0lBQ0osQ0FBQyxDQUNGLENBQUM7SUFFRixPQUFPLEdBQUcsQ0FBQztBQUNiLENBQUM7QUFFRCxTQUFTLG1CQUFtQixDQUFDLEdBQVk7SUFDdkMsTUFBTSxDQUFDLEdBQUcsR0FBRyxDQUFDLE9BQU8sQ0FBQyxnQkFBZ0IsQ0FBQyxDQUFDO0lBQ3hDLElBQUksS0FBSyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1FBQ3JCLE9BQU8sQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO0lBQ2QsQ0FBQztJQUNELE9BQU8sT0FBTyxDQUFDLEtBQUssUUFBUSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLFNBQVMsQ0FBQztBQUMvQyxDQUFDO0FBRUQsMkVBQTJFO0FBQ3BFLEtBQUssVUFBVSxZQUFZO0lBQ2hDLElBQUksYUFBYSxFQUFFLENBQUM7UUFDbEIsT0FBTztJQUNULENBQUM7SUFFRCxNQUFNLElBQUksR0FBRyxRQUFRLENBQUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxXQUFXLElBQUksT0FBTyxFQUFFLEVBQUUsQ0FBQyxDQUFDO0lBQzlELElBQUksTUFBTSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsSUFBSSxJQUFJLEdBQUcsQ0FBQyxJQUFJLElBQUksR0FBRyxLQUFLLEVBQUUsQ0FBQztRQUNuRCxNQUFNLElBQUksS0FBSyxDQUFDLHdCQUF3QixPQUFPLENBQUMsR0FBRyxDQUFDLFdBQVcsRUFBRSxDQUFDLENBQUM7SUFDckUsQ0FBQztJQUVELE1BQU0sY0FBYyxHQUFHLG9CQUFvQixJQUFJLEVBQUUsQ0FBQztJQUVsRCxNQUFNLEdBQUcsR0FBRyxtQkFBbUIsQ0FBQyxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsQ0FBQyxDQUFDO0lBRXZELEdBQUcsQ0FBQyxHQUFHLENBQUMsQ0FBQyxHQUFZLEVBQUUsR0FBYSxFQUFFLElBQWtCLEVBQUUsRUFBRTtRQUMxRCxHQUFHLENBQUMsU0FBUyxDQUFDLDZCQUE2QixFQUFFLEdBQUcsQ0FBQyxDQUFDO1FBQ2xELEdBQUcsQ0FBQyxTQUFTLENBQUMsOEJBQThCLEVBQUUsb0JBQW9CLENBQUMsQ0FBQztRQUNwRSxJQUFJLEdBQUcsQ0FBQyxNQUFNLEtBQUssU0FBUyxFQUFFLENBQUM7WUFDN0IsR0FBRyxDQUFDLE1BQU0sQ0FBQyxHQUFHLENBQUMsQ0FBQyxHQUFHLEVBQUUsQ0FBQztZQUN0QixPQUFPO1FBQ1QsQ0FBQztRQUNELElBQUksRUFBRSxDQUFDO0lBQ1QsQ0FBQyxDQUFDLENBQUM7SUFFSCxnR0FBZ0c7SUFDaEcsNEZBQTRGO0lBQzVGLDBGQUEwRjtJQUMxRixNQUFNLFNBQVMsR0FBRyxDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsWUFBWSxJQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQzFELElBQUksU0FBUyxFQUFFLENBQUM7UUFDZCxHQUFHLENBQUMsR0FBRyxDQUFDLENBQUMsR0FBWSxFQUFFLEdBQWEsRUFBRSxJQUFrQixFQUFFLEVBQUU7WUFDMUQsSUFBSSxHQUFHLENBQUMsTUFBTSxLQUFLLEtBQUssSUFBSSxHQUFHLENBQUMsTUFBTSxLQUFLLFNBQVMsRUFBRSxDQUFDO2dCQUNyRCxJQUFJLEVBQUUsQ0FBQztnQkFDUCxPQUFPO1lBQ1QsQ0FBQztZQUNELE1BQU0sTUFBTSxHQUFHLEdBQUcsQ0FBQyxHQUFHLENBQUMsZUFBZSxDQUFDLElBQUksRUFBRSxDQUFDO1lBQzlDLE1BQU0sTUFBTSxHQUFHLE1BQU0sQ0FBQyxXQUFXLEVBQUUsQ0FBQyxVQUFVLENBQUMsU0FBUyxDQUFDO2dCQUN2RCxDQUFDLENBQUMsTUFBTSxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUU7Z0JBQ3hCLENBQUMsQ0FBQyxFQUFFLENBQUM7WUFDUCxNQUFNLFNBQVMsR0FDYixPQUFPLEdBQUcsQ0FBQyxLQUFLLENBQUMsS0FBSyxLQUFLLFFBQVEsQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxLQUFLLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztZQUM3RCxJQUFJLE1BQU0sS0FBSyxTQUFTLElBQUksU0FBUyxLQUFLLFNBQVMsRUFBRSxDQUFDO2dCQUNwRCxJQUFJLEVBQUUsQ0FBQztnQkFDUCxPQUFPO1lBQ1QsQ0FBQztZQUNELEdBQUc7aUJBQ0EsTUFBTSxDQUFDLEdBQUcsQ0FBQztpQkFDWCxJQUFJLENBQUMsa0JBQWtCLENBQUM7aUJBQ3hCLElBQUksQ0FBQztnQkFDSixNQUFNLEVBQUUsT0FBTztnQkFDZixLQUFLLEVBQUUsK0NBQStDO2FBQ3ZELENBQUMsQ0FBQztRQUNQLENBQUMsQ0FBQyxDQUFDO0lBQ0wsQ0FBQztJQUVELEdBQUcsQ0FBQyxHQUFHLENBQUMsQ0FBQyxHQUFHLEVBQUUsU0FBUyxDQUFDLEVBQUUsQ0FBQyxJQUFhLEVBQUUsR0FBYSxFQUFFLEVBQUU7UUFDekQsR0FBRyxDQUFDLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxDQUFDLElBQUksQ0FDL0IsSUFBSSxDQUFDLFNBQVMsQ0FBQztZQUNiLE1BQU0sRUFBRSxJQUFJO1lBQ1osT0FBTyxFQUFFLGtCQUFrQjtZQUMzQixJQUFJO1lBQ0osSUFBSSxFQUFFLFNBQVMsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxNQUFNO1NBQ25DLENBQUMsQ0FDSCxDQUFDO0lBQ0osQ0FBQyxDQUFDLENBQUM7SUFFSCxHQUFHLENBQUMsR0FBRyxDQUFDLFVBQVUsRUFBRSxDQUFDLElBQWEsRUFBRSxHQUFhLEVBQUUsRUFBRTtRQUNuRCxHQUFHLENBQUMsSUFBSSxDQUFDLGtCQUFrQixDQUFDLENBQUMsSUFBSSxDQUMvQixJQUFJLENBQUMsU0FBUyxpQkFBRyxNQUFNLEVBQUUsU0FBUyxJQUFLLElBQUEsK0JBQWMsR0FBRSxFQUFHLENBQzNELENBQUM7SUFDSixDQUFDLENBQUMsQ0FBQztJQUVILEdBQUcsQ0FBQyxJQUFJLENBQ04sVUFBVSxFQUNWLGlCQUFPLENBQUMsSUFBSSxDQUFDLEVBQUUsS0FBSyxFQUFFLE1BQU0sRUFBRSxDQUFDLEVBQy9CLEtBQUssRUFBRSxHQUFZLEVBQUUsR0FBYSxFQUFFLEVBQUU7UUFDcEMsR0FBRyxDQUFDLFNBQVMsQ0FBQyxjQUFjLEVBQUUsa0JBQWtCLENBQUMsQ0FBQztRQUNsRCxJQUFJLENBQUM7WUFDSCxNQUFNLElBQUksR0FDUixHQUFHLENBQUMsSUFBSSxJQUFJLE9BQU8sR0FBRyxDQUFDLElBQUksS0FBSyxRQUFRO2dCQUN0QyxDQUFDLENBQUUsR0FBRyxDQUFDLElBQWdDO2dCQUN2QyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBQ1QsTUFBTSxJQUFBLGtDQUFtQixFQUFDLEdBQUcsRUFBRSxJQUFJLENBQUMsQ0FBQztRQUN2QyxDQUFDO1FBQUMsT0FBTyxHQUFHLEVBQUUsQ0FBQztZQUNiLE9BQU8sQ0FBQyxLQUFLLENBQUMsd0NBQXdDLEVBQUUsR0FBRyxDQUFDLENBQUM7WUFDN0QsSUFBSSxDQUFDLEdBQUcsQ0FBQyxXQUFXLEVBQUUsQ0FBQztnQkFDckIsR0FBRyxDQUFDLE1BQU0sQ0FBQyxHQUFHLENBQUMsQ0FBQyxJQUFJLENBQUM7b0JBQ25CLE1BQU0sRUFBRSxPQUFPO29CQUNmLE9BQU8sRUFBRSxHQUFHLFlBQVksS0FBSyxDQUFDLENBQUMsQ0FBQyxHQUFHLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDO2lCQUMxRCxDQUFDLENBQUM7WUFDTCxDQUFDO1FBQ0gsQ0FBQztJQUNILENBQUMsQ0FDRixDQUFDO0lBRUYsR0FBRyxDQUFDLEdBQUcsQ0FBQyxNQUFNLEVBQUUsS0FBSyxFQUFFLEdBQVksRUFBRSxHQUFhLEVBQUUsRUFBRTtRQUNwRCxJQUFJLENBQUM7WUFDSCxNQUFNLFNBQVMsR0FBRyxtQkFBbUIsQ0FBQyxHQUFHLENBQUMsQ0FBQztZQUMzQyxJQUFJLFNBQTBDLENBQUM7WUFFL0MsSUFBSSxTQUFTLElBQUksaUJBQWlCLENBQUMsU0FBUyxDQUFDLEVBQUUsQ0FBQztnQkFDOUMsU0FBUyxHQUFHLGlCQUFpQixDQUFDLFNBQVMsQ0FBQyxDQUFDO1lBQzNDLENBQUM7aUJBQU0sSUFDTCxDQUFDLFNBQVM7Z0JBQ1YsR0FBRyxDQUFDLE1BQU0sS0FBSyxNQUFNO2dCQUNyQixtQkFBbUIsQ0FBQyxHQUFHLENBQUMsSUFBSSxDQUFDLEVBQzdCLENBQUM7Z0JBQ0QsTUFBTSxVQUFVLEdBQUcsSUFBSSwwQ0FBa0IsRUFBRSxDQUFDO2dCQUM1QyxTQUFTLEdBQUcsSUFBSSw2QkFBNkIsQ0FBQztvQkFDNUMsa0JBQWtCLEVBQUUsR0FBRyxFQUFFLENBQUMsSUFBQSxtQkFBVSxHQUFFO29CQUN0QyxVQUFVO29CQUNWLG9CQUFvQixFQUFFLENBQUMsR0FBVyxFQUFFLEVBQUU7d0JBQ3BDLGlCQUFpQixDQUFDLEdBQUcsQ0FBQyxHQUFHLFNBQVUsQ0FBQztvQkFDdEMsQ0FBQztpQkFDRixDQUFDLENBQUM7Z0JBQ0gsU0FBUyxDQUFDLE9BQU8sR0FBRyxHQUFHLEVBQUU7b0JBQ3ZCLE1BQU0sR0FBRyxHQUFHLFNBQVUsQ0FBQyxTQUFTLENBQUM7b0JBQ2pDLElBQUksR0FBRyxJQUFJLGlCQUFpQixDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUM7d0JBQ2xDLE9BQU8saUJBQWlCLENBQUMsR0FBRyxDQUFDLENBQUM7b0JBQ2hDLENBQUM7Z0JBQ0gsQ0FBQyxDQUFDO2dCQUNGLE1BQU0sU0FBUyxHQUFHLHFCQUFxQixDQUFDLGNBQWMsQ0FBQyxDQUFDO2dCQUN4RCxNQUFNLFNBQVMsQ0FBQyxPQUFPLENBQUMsU0FBUyxDQUFDLENBQUM7WUFDckMsQ0FBQztpQkFBTSxDQUFDO2dCQUNOLEdBQUcsQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDLENBQUMsSUFBSSxDQUFDO29CQUNuQixPQUFPLEVBQUUsS0FBSztvQkFDZCxLQUFLLEVBQUU7d0JBQ0wsSUFBSSxFQUFFLENBQUMsS0FBSzt3QkFDWixPQUFPLEVBQ0wsd0VBQXdFO3FCQUMzRTtvQkFDRCxFQUFFLEVBQUUsSUFBSTtpQkFDVCxDQUFDLENBQUM7Z0JBQ0gsT0FBTztZQUNULENBQUM7WUFFRCxNQUFNLFNBQVMsQ0FBQyxhQUFhLENBQUMsR0FBRyxFQUFFLEdBQUcsRUFBRSxHQUFHLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDcEQsQ0FBQztRQUFDLE9BQU8sR0FBRyxFQUFFLENBQUM7WUFDYixPQUFPLENBQUMsS0FBSyxDQUFDLDhCQUE4QixFQUFFLEdBQUcsQ0FBQyxDQUFDO1lBQ25ELElBQUksQ0FBQyxHQUFHLENBQUMsV0FBVyxFQUFFLENBQUM7Z0JBQ3JCLEdBQUcsQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDLENBQUMsSUFBSSxDQUFDO29CQUNuQixPQUFPLEVBQUUsS0FBSztvQkFDZCxLQUFLLEVBQUUsRUFBRSxJQUFJLEVBQUUsQ0FBQyxLQUFLLEVBQUUsT0FBTyxFQUFFLHVCQUF1QixFQUFFO29CQUN6RCxFQUFFLEVBQUUsSUFBSTtpQkFDVCxDQUFDLENBQUM7WUFDTCxDQUFDO1FBQ0gsQ0FBQztJQUNILENBQUMsQ0FBQyxDQUFDO0lBRUgsR0FBRyxDQUFDLEdBQUcsQ0FBQyxDQUFDLEdBQVksRUFBRSxHQUFhLEVBQUUsRUFBRTtRQUN0QyxHQUFHLENBQUMsTUFBTSxDQUFDLEdBQUcsQ0FBQyxDQUFDLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxDQUFDLElBQUksQ0FDM0MsSUFBSSxDQUFDLFNBQVMsQ0FBQztZQUNiLE1BQU0sRUFBRSxPQUFPO1lBQ2YsT0FBTyxFQUFFLGNBQWMsR0FBRyxDQUFDLE1BQU0sSUFBSSxHQUFHLENBQUMsSUFBSSx5RUFBeUUsSUFBSSxHQUFHO1NBQzlILENBQUMsQ0FDSCxDQUFDO0lBQ0osQ0FBQyxDQUFDLENBQUM7SUFFSCxNQUFNLElBQUksT0FBTyxDQUFPLENBQUMsT0FBTyxFQUFFLE1BQU0sRUFBRSxFQUFFO1FBQzFDLE1BQU0sR0FBRyxHQUFHLEdBQUcsQ0FBQyxNQUFNLENBQUMsSUFBSSxFQUFFLFdBQVcsRUFBRSxHQUFHLEVBQUUsQ0FBQyxPQUFPLEVBQUUsQ0FBQyxDQUFDO1FBQzNELGFBQWEsR0FBRyxHQUFHLENBQUM7UUFDcEIsR0FBRyxDQUFDLEVBQUUsQ0FBQyxPQUFPLEVBQUUsTUFBTSxDQUFDLENBQUM7SUFDMUIsQ0FBQyxDQUFDLENBQUM7SUFFSCxPQUFPLENBQUMsR0FBRyxDQUNULDJDQUEyQyxJQUFJLHdFQUF3RSxDQUN4SCxDQUFDO0FBQ0osQ0FBQztBQUVNLEtBQUssVUFBVSxXQUFXO0lBQy9CLEtBQUssTUFBTSxHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxpQkFBaUIsQ0FBQyxFQUFFLENBQUM7UUFDakQsSUFBSSxDQUFDO1lBQ0gsTUFBTSxpQkFBaUIsQ0FBQyxHQUFHLENBQUUsQ0FBQyxLQUFLLEVBQUUsQ0FBQztRQUN4QyxDQUFDO1FBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNYLFlBQVk7UUFDZCxDQUFDO1FBQ0QsT0FBTyxpQkFBaUIsQ0FBQyxHQUFHLENBQUMsQ0FBQztJQUNoQyxDQUFDO0lBQ0QsSUFBSSxhQUFhLEVBQUUsQ0FBQztRQUNsQixNQUFNLElBQUksT0FBTyxDQUFPLENBQUMsT0FBTyxFQUFFLEVBQUU7WUFDbEMsYUFBYyxDQUFDLEtBQUssQ0FBQyxHQUFHLEVBQUUsQ0FBQyxPQUFPLEVBQUUsQ0FBQyxDQUFDO1FBQ3hDLENBQUMsQ0FBQyxDQUFDO1FBQ0gsYUFBYSxHQUFHLFNBQVMsQ0FBQztJQUM1QixDQUFDO0FBQ0gsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogU2luZ2xlIEhUVFAgc2VydmVyIGluIHRoZSBleHRlbnNpb24gcHJvY2VzczogQ29tbWFuZCBBUEkgKC9jb21tYW5kLCAvYWN0aW9ucywg4oCmKSBhbmQgTUNQIFN0cmVhbWFibGUgSFRUUCAoL21jcCkgb24gb25lIHBvcnQuXG4gKiBNQ1AgdG9vbHMgZm9yd2FyZCB0byBQT1NUIC9jb21tYW5kIG9uIHRoZSBzYW1lIGhvc3QgdmlhIGZldGNoIChubyBkdXBsaWNhdGVkIGJ1c2luZXNzIGxvZ2ljKS5cbiAqXG4gKiBUaGUgTUNQIFNESyBpcyByZXF1aXJlZCB0aHJvdWdoIHN0YXRpYyByZWxhdGl2ZSBzcGVjaWZpZXJzIChub3QgYSBiYXJlIHNwZWNpZmllciwgbm90IGEgY29tcHV0ZWRcbiAqIHBhdGgpIHNvIHRoYXQgdGhlIGVtaXR0ZWQgYnVpbGQgY2FuIGJlIGJ1bmRsZWQgaW50byBvbmUgc2VsZi1jb250YWluZWQgZmlsZS4gVGhhdCByZW1vdmVzIHRoZVxuICogcmVxdWlyZW1lbnQgdG8gc2hpcCBhIDUwIE1CIG5vZGVfbW9kdWxlcyBmb2xkZXIgd2l0aCB0aGUgZXh0ZW5zaW9uLlxuICovXG5pbXBvcnQgeyByYW5kb21VVUlEIH0gZnJvbSBcImNyeXB0b1wiO1xuaW1wb3J0IHR5cGUgeyBTZXJ2ZXIgYXMgSHR0cFNlcnZlciB9IGZyb20gXCJodHRwXCI7XG5pbXBvcnQgZXhwcmVzcyBmcm9tIFwiZXhwcmVzc1wiO1xuaW1wb3J0IHR5cGUgeyBOZXh0RnVuY3Rpb24sIFJlcXVlc3QsIFJlc3BvbnNlIH0gZnJvbSBcImV4cHJlc3NcIjtcbmltcG9ydCB7IGdldEFjdGlvbnNJbmZvIH0gZnJvbSBcIi4vYWN0aW9ucy1zY2hlbWFcIjtcbmltcG9ydCB7IEluTWVtb3J5RXZlbnRTdG9yZSB9IGZyb20gXCIuL2luLW1lbW9yeS1ldmVudC1zdG9yZVwiO1xuaW1wb3J0IHsgZGlzcGF0Y2hQb3N0Q29tbWFuZCB9IGZyb20gXCIuL3Bvc3QtY29tbWFuZFwiO1xuXG4vKiBlc2xpbnQtZGlzYWJsZSBAdHlwZXNjcmlwdC1lc2xpbnQvbm8tdmFyLXJlcXVpcmVzICovXG5jb25zdCBzZGtTZXJ2ZXIgPSByZXF1aXJlKFwiLi4vbm9kZV9tb2R1bGVzL0Btb2RlbGNvbnRleHRwcm90b2NvbC9zZGsvZGlzdC9janMvc2VydmVyL2luZGV4LmpzXCIpO1xuY29uc3Qgc3RyZWFtYWJsZUh0dHAgPSByZXF1aXJlKFwiLi4vbm9kZV9tb2R1bGVzL0Btb2RlbGNvbnRleHRwcm90b2NvbC9zZGsvZGlzdC9janMvc2VydmVyL3N0cmVhbWFibGVIdHRwLmpzXCIpO1xuY29uc3QgZXhwcmVzc0hlbHBlciA9IHJlcXVpcmUoXCIuLi9ub2RlX21vZHVsZXMvQG1vZGVsY29udGV4dHByb3RvY29sL3Nkay9kaXN0L2Nqcy9zZXJ2ZXIvZXhwcmVzcy5qc1wiKTtcbmNvbnN0IHR5cGVzID0gcmVxdWlyZShcIi4uL25vZGVfbW9kdWxlcy9AbW9kZWxjb250ZXh0cHJvdG9jb2wvc2RrL2Rpc3QvY2pzL3R5cGVzLmpzXCIpO1xuLyogZXNsaW50LWVuYWJsZSBAdHlwZXNjcmlwdC1lc2xpbnQvbm8tdmFyLXJlcXVpcmVzICovXG5cbmNvbnN0IHsgU2VydmVyIH0gPSBzZGtTZXJ2ZXI7XG5jb25zdCB7IFN0cmVhbWFibGVIVFRQU2VydmVyVHJhbnNwb3J0IH0gPSBzdHJlYW1hYmxlSHR0cDtcbmNvbnN0IHsgY3JlYXRlTWNwRXhwcmVzc0FwcCB9ID0gZXhwcmVzc0hlbHBlcjtcbmNvbnN0IHsgQ2FsbFRvb2xSZXF1ZXN0U2NoZW1hLCBMaXN0VG9vbHNSZXF1ZXN0U2NoZW1hLCBpc0luaXRpYWxpemVSZXF1ZXN0IH0gPVxuICB0eXBlcztcblxudHlwZSBNY3BTZXJ2ZXJJbnN0YW5jZSA9IEluc3RhbmNlVHlwZTx0eXBlb2YgU2VydmVyPjtcbnR5cGUgU3RyZWFtYWJsZVRyYW5zcG9ydCA9IEluc3RhbmNlVHlwZTx0eXBlb2YgU3RyZWFtYWJsZUhUVFBTZXJ2ZXJUcmFuc3BvcnQ+O1xuXG4vKiogTWFrZSBmYWlsdXJlcyBvYnZpb3VzIGluIE1DUCB0b29sIHRleHQgKG1vZGVscyBvZnRlbiBza2ltIHJhdyBKU09OKS4gKi9cbmZ1bmN0aW9uIGZvcm1hdE1jcFRvb2xSZXN1bHRCb2R5KGFjdGlvbjogc3RyaW5nLCBodHRwUmVzOiBnbG9iYWxUaGlzLlJlc3BvbnNlLCBib2R5OiBzdHJpbmcpOiBzdHJpbmcge1xuICBsZXQgcGFyc2VkOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IG51bGwgPSBudWxsO1xuICB0cnkge1xuICAgIHBhcnNlZCA9IEpTT04ucGFyc2UoYm9keSkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gIH0gY2F0Y2gge1xuICAgIC8qIG5vdCBKU09OICovXG4gIH1cblxuICBpZiAoIWh0dHBSZXMub2spIHtcbiAgICBjb25zdCBkZXRhaWwgPSBwYXJzZWQgPyBKU09OLnN0cmluZ2lmeShwYXJzZWQsIG51bGwsIDIpIDogYm9keTtcbiAgICByZXR1cm4gW1xuICAgICAgXCIhISEgQ09NTUFORCBIVFRQIEVSUk9SICh0cmVhdCBhcyBmYWlsdXJlKSAhISFcIixcbiAgICAgIGBhY3Rpb246ICR7YWN0aW9ufWAsXG4gICAgICBgaHR0cF9zdGF0dXM6ICR7aHR0cFJlcy5zdGF0dXN9YCxcbiAgICAgIGRldGFpbCA/IGBib2R5OlxcbiR7ZGV0YWlsfWAgOiBcIlwiLFxuICAgIF1cbiAgICAgIC5maWx0ZXIoQm9vbGVhbilcbiAgICAgIC5qb2luKFwiXFxuXCIpO1xuICB9XG5cbiAgaWYgKHBhcnNlZCAmJiBwYXJzZWQuc3RhdHVzID09PSBcImVycm9yXCIpIHtcbiAgICBjb25zdCBhY3QgPSB0eXBlb2YgcGFyc2VkLmFjdGlvbiA9PT0gXCJzdHJpbmdcIiA/IHBhcnNlZC5hY3Rpb24gOiBhY3Rpb247XG4gICAgY29uc3QgbGluZXM6IHN0cmluZ1tdID0gW1xuICAgICAgXCIhISEgQ09NTUFORCBGQUlMRUQg4oCUIHJlYWQgZW5naW5lL0NvY29zIG1lc3NhZ2UgYmVmb3JlIGFzc3VtaW5nIHN1Y2Nlc3MgISEhXCIsXG4gICAgICBgYWN0aW9uOiAke2FjdH1gLFxuICAgIF07XG4gICAgaWYgKHR5cGVvZiBwYXJzZWQubWVzc2FnZSA9PT0gXCJzdHJpbmdcIikgbGluZXMucHVzaChgbWVzc2FnZTogJHtwYXJzZWQubWVzc2FnZX1gKTtcbiAgICBpZiAodHlwZW9mIHBhcnNlZC5yZWFzb24gPT09IFwic3RyaW5nXCIpIGxpbmVzLnB1c2goYHJlYXNvbjogJHtwYXJzZWQucmVhc29ufWApO1xuICAgIGlmICh0eXBlb2YgcGFyc2VkLnNldF9zdGF0dXMgPT09IFwic3RyaW5nXCIpIGxpbmVzLnB1c2goYHNldF9zdGF0dXM6ICR7cGFyc2VkLnNldF9zdGF0dXN9YCk7XG4gICAgaWYgKHR5cGVvZiBwYXJzZWQuaGludCA9PT0gXCJzdHJpbmdcIikgbGluZXMucHVzaChgaGludDogJHtwYXJzZWQuaGludH1gKTtcbiAgICBpZiAocGFyc2VkLmZhaWxlZCAhPSBudWxsKSBsaW5lcy5wdXNoKGBmYWlsZWQ6ICR7SlNPTi5zdHJpbmdpZnkocGFyc2VkLmZhaWxlZCl9YCk7XG4gICAgaWYgKHBhcnNlZC5mYWlsZWRfcHJvcHMgIT0gbnVsbCkgbGluZXMucHVzaChgZmFpbGVkX3Byb3BzOiAke0pTT04uc3RyaW5naWZ5KHBhcnNlZC5mYWlsZWRfcHJvcHMpfWApO1xuICAgIGlmIChwYXJzZWQudXBkYXRlZCAhPSBudWxsKSBsaW5lcy5wdXNoKGB1cGRhdGVkOiAke0pTT04uc3RyaW5naWZ5KHBhcnNlZC51cGRhdGVkKX1gKTtcbiAgICBsaW5lcy5wdXNoKFwiXCIsIFwiZnVsbF9qc29uOlwiLCBib2R5KTtcbiAgICByZXR1cm4gbGluZXMuam9pbihcIlxcblwiKTtcbiAgfVxuXG4gIHJldHVybiBib2R5O1xufVxuXG50eXBlIFBheWxvYWRGaWVsZCA9IHtcbiAgdHlwZTogc3RyaW5nO1xuICByZXF1aXJlZD86IGJvb2xlYW47XG4gIGRlc2NyaXB0aW9uOiBzdHJpbmc7XG59O1xuXG5jb25zdCBzZXNzaW9uVHJhbnNwb3J0czogUmVjb3JkPHN0cmluZywgU3RyZWFtYWJsZVRyYW5zcG9ydD4gPSB7fTtcblxubGV0IG1jcEh0dHBTZXJ2ZXI6IEh0dHBTZXJ2ZXIgfCB1bmRlZmluZWQ7XG5cbi8qKiBNYXAgYWN0aW9ucy1zY2hlbWEgcGF5bG9hZCBmaWVsZHMgdG8gTUNQIEpTT04gU2NoZW1hIChpbnB1dFNjaGVtYSkuICovXG5mdW5jdGlvbiBwYXlsb2FkRmllbGRUb1Byb3BlcnR5KGZpZWxkOiBQYXlsb2FkRmllbGQpOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB7XG4gIGNvbnN0IGRlc2MgPSBmaWVsZC5kZXNjcmlwdGlvbjtcbiAgY29uc3QgdCA9IGZpZWxkLnR5cGUudHJpbSgpLnRvTG93ZXJDYXNlKCk7XG4gIGNvbnN0IGJhc2UgPSAoZXh0cmE6IFJlY29yZDxzdHJpbmcsIHVua25vd24+KSA9PiAoeyBkZXNjcmlwdGlvbjogZGVzYywgLi4uZXh0cmEgfSk7XG4gIGlmICh0ID09PSBcInN0cmluZ1wiKSByZXR1cm4gYmFzZSh7IHR5cGU6IFwic3RyaW5nXCIgfSk7XG4gIGlmICh0ID09PSBcImJvb2xlYW5cIikgcmV0dXJuIGJhc2UoeyB0eXBlOiBcImJvb2xlYW5cIiB9KTtcbiAgaWYgKHQgPT09IFwibnVtYmVyXCIpIHJldHVybiBiYXNlKHsgdHlwZTogXCJudW1iZXJcIiB9KTtcbiAgaWYgKHQgPT09IFwiaW50ZWdlclwiKSByZXR1cm4gYmFzZSh7IHR5cGU6IFwiaW50ZWdlclwiIH0pO1xuICBpZiAodCA9PT0gXCJvYmplY3RcIikgcmV0dXJuIGJhc2UoeyB0eXBlOiBcIm9iamVjdFwiLCBhZGRpdGlvbmFsUHJvcGVydGllczogdHJ1ZSB9KTtcbiAgaWYgKHQgPT09IFwiYW55XCIpIHJldHVybiB7IGRlc2NyaXB0aW9uOiBkZXNjIH07XG4gIGlmICh0ID09PSBcImFycmF5XCIgfHwgdC5zdGFydHNXaXRoKFwiYXJyYXlcIikpXG4gICAgcmV0dXJuIGJhc2UoeyB0eXBlOiBcImFycmF5XCIsIGl0ZW1zOiB7fSB9KTtcbiAgcmV0dXJuIHtcbiAgICBkZXNjcmlwdGlvbjogYCR7ZGVzY30gKGRlY2xhcmVkIHR5cGU6ICR7ZmllbGQudHlwZX07IHNlZSBHRVQgL2FjdGlvbnMgcGF5bG9hZF9zY2hlbWEpYCxcbiAgfTtcbn1cblxuZnVuY3Rpb24gYnVpbGRUb29sSW5wdXRTY2hlbWEoXG4gIHBheWxvYWRfc2NoZW1hOiBSZWNvcmQ8c3RyaW5nLCBQYXlsb2FkRmllbGQ+LFxuKTogUmVjb3JkPHN0cmluZywgdW5rbm93bj4ge1xuICBjb25zdCBwcm9wZXJ0aWVzOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiA9IHt9O1xuICBjb25zdCByZXF1aXJlZDogc3RyaW5nW10gPSBbXTtcbiAgZm9yIChjb25zdCBba2V5LCBmaWVsZF0gb2YgT2JqZWN0LmVudHJpZXMocGF5bG9hZF9zY2hlbWEpKSB7XG4gICAgcHJvcGVydGllc1trZXldID0gcGF5bG9hZEZpZWxkVG9Qcm9wZXJ0eShmaWVsZCk7XG4gICAgaWYgKGZpZWxkLnJlcXVpcmVkKSByZXF1aXJlZC5wdXNoKGtleSk7XG4gIH1cbiAgY29uc3Qgc2NoZW1hOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiA9IHtcbiAgICB0eXBlOiBcIm9iamVjdFwiLFxuICAgIHByb3BlcnRpZXMsXG4gIH07XG4gIGlmIChyZXF1aXJlZC5sZW5ndGgpIHNjaGVtYS5yZXF1aXJlZCA9IHJlcXVpcmVkO1xuICByZXR1cm4gc2NoZW1hO1xufVxuXG5mdW5jdGlvbiBjcmVhdGVCcmlkZ2VNY3BTZXJ2ZXIoY29tbWFuZEJhc2VVcmw6IHN0cmluZyk6IE1jcFNlcnZlckluc3RhbmNlIHtcbiAgY29uc3QgbWNwID0gbmV3IFNlcnZlcihcbiAgICB7IG5hbWU6IFwiY29jb3MtbWNwLWJyaWRnZVwiLCB2ZXJzaW9uOiBcIjEuMC4wXCIgfSxcbiAgICB7IGNhcGFiaWxpdGllczogeyB0b29sczoge30gfSB9LFxuICApO1xuXG4gIG1jcC5zZXRSZXF1ZXN0SGFuZGxlcihMaXN0VG9vbHNSZXF1ZXN0U2NoZW1hLCBhc3luYyAoKSA9PiB7XG4gICAgY29uc3QgaW5mbyA9IGdldEFjdGlvbnNJbmZvKCk7XG4gICAgY29uc3QgdG9vbHMgPSBpbmZvLmFjdGlvbnMubWFwKChhKSA9PiAoe1xuICAgICAgbmFtZTogYS5uYW1lLFxuICAgICAgZGVzY3JpcHRpb246IGEuZGVzY3JpcHRpb24sXG4gICAgICBpbnB1dFNjaGVtYTogYnVpbGRUb29sSW5wdXRTY2hlbWEoXG4gICAgICAgIGEucGF5bG9hZF9zY2hlbWEgYXMgUmVjb3JkPHN0cmluZywgUGF5bG9hZEZpZWxkPixcbiAgICAgICksXG4gICAgfSkpO1xuICAgIHRvb2xzLnB1c2goe1xuICAgICAgbmFtZTogXCJleGVjdXRlX2FjdGlvblwiLFxuICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgIFwiTGVnYWN5IGRpc3BhdGNoZXI6IHNlbmQgeyBhY3Rpb24sIHBheWxvYWQgfSBpbiBvbmUgY2FsbCwgaWRlbnRpY2FsIHRvIFBPU1QgL2NvbW1hbmQuIFByZWZlciBpbnZva2luZyBlYWNoIGFjdGlvbiBhcyBhIGRlZGljYXRlZCB0b29sLlwiLFxuICAgICAgaW5wdXRTY2hlbWE6IHtcbiAgICAgICAgdHlwZTogXCJvYmplY3RcIixcbiAgICAgICAgcHJvcGVydGllczoge1xuICAgICAgICAgIGFjdGlvbjogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJBY3Rpb24gbmFtZSwgZS5nLiBwaW5nIG9yIHF1ZXJ5X3RyZWVcIiB9LFxuICAgICAgICAgIHBheWxvYWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgICAgICBhZGRpdGlvbmFsUHJvcGVydGllczogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIHBheWxvYWQgb2JqZWN0IGZvciB0aGF0IGFjdGlvblwiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIHJlcXVpcmVkOiBbXCJhY3Rpb25cIl0sXG4gICAgICB9LFxuICAgIH0pO1xuICAgIHJldHVybiB7IHRvb2xzIH07XG4gIH0pO1xuXG4gIG1jcC5zZXRSZXF1ZXN0SGFuZGxlcihcbiAgICBDYWxsVG9vbFJlcXVlc3RTY2hlbWEsXG4gICAgYXN5bmMgKHJlcXVlc3Q6IHtcbiAgICAgIHBhcmFtczogeyBuYW1lOiBzdHJpbmc7IGFyZ3VtZW50cz86IFJlY29yZDxzdHJpbmcsIHVua25vd24+IH07XG4gICAgfSkgPT4ge1xuICAgICAgY29uc3QgdG9vbE5hbWUgPSByZXF1ZXN0LnBhcmFtcy5uYW1lO1xuICAgICAgY29uc3QgYXJncyA9IHJlcXVlc3QucGFyYW1zLmFyZ3VtZW50cyA/PyB7fTtcblxuICAgICAgbGV0IGFjdGlvbjogc3RyaW5nO1xuICAgICAgbGV0IHBheWxvYWQ6IFJlY29yZDxzdHJpbmcsIHVua25vd24+O1xuXG4gICAgICBpZiAodG9vbE5hbWUgPT09IFwiZXhlY3V0ZV9hY3Rpb25cIikge1xuICAgICAgICBjb25zdCBhID0gYXJncyBhcyB7IGFjdGlvbj86IHN0cmluZzsgcGF5bG9hZD86IFJlY29yZDxzdHJpbmcsIHVua25vd24+IH07XG4gICAgICAgIGFjdGlvbiA9IFN0cmluZyhhLmFjdGlvbiA/PyBcIlwiKS50cmltKCk7XG4gICAgICAgIHBheWxvYWQgPSBhLnBheWxvYWQgPz8ge307XG4gICAgICAgIGlmICghYWN0aW9uKSB0aHJvdyBuZXcgRXJyb3IoXCJleGVjdXRlX2FjdGlvbjogbWlzc2luZyBhY3Rpb25cIik7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBjb25zdCBuYW1lcyA9IG5ldyBTZXQoZ2V0QWN0aW9uc0luZm8oKS5hY3Rpb25zLm1hcCgoeCkgPT4geC5uYW1lKSk7XG4gICAgICAgIGlmICghbmFtZXMuaGFzKHRvb2xOYW1lKSkge1xuICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgVW5rbm93biB0b29sOiAke3Rvb2xOYW1lfWApO1xuICAgICAgICB9XG4gICAgICAgIGFjdGlvbiA9IHRvb2xOYW1lO1xuICAgICAgICBwYXlsb2FkID0geyAuLi5hcmdzIH0gYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IGZldGNoKGAke2NvbW1hbmRCYXNlVXJsfS9jb21tYW5kYCwge1xuICAgICAgICBtZXRob2Q6IFwiUE9TVFwiLFxuICAgICAgICBoZWFkZXJzOiB7IFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0sXG4gICAgICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KHsgYWN0aW9uLCBwYXlsb2FkIH0pLFxuICAgICAgfSk7XG4gICAgICBjb25zdCB0ZXh0ID0gYXdhaXQgcmVzLnRleHQoKTtcbiAgICAgIGNvbnN0IG91dCA9IGZvcm1hdE1jcFRvb2xSZXN1bHRCb2R5KGFjdGlvbiwgcmVzLCB0ZXh0KTtcbiAgICAgIHJldHVybiB7XG4gICAgICAgIGNvbnRlbnQ6IFt7IHR5cGU6IFwidGV4dFwiIGFzIGNvbnN0LCB0ZXh0OiBvdXQgfV0sXG4gICAgICB9O1xuICAgIH0sXG4gICk7XG5cbiAgcmV0dXJuIG1jcDtcbn1cblxuZnVuY3Rpb24gZ2V0TWNwU2Vzc2lvbkhlYWRlcihyZXE6IFJlcXVlc3QpOiBzdHJpbmcgfCB1bmRlZmluZWQge1xuICBjb25zdCB2ID0gcmVxLmhlYWRlcnNbXCJtY3Atc2Vzc2lvbi1pZFwiXTtcbiAgaWYgKEFycmF5LmlzQXJyYXkodikpIHtcbiAgICByZXR1cm4gdlswXTtcbiAgfVxuICByZXR1cm4gdHlwZW9mIHYgPT09IFwic3RyaW5nXCIgPyB2IDogdW5kZWZpbmVkO1xufVxuXG4vKiogQ29tbWFuZCBBUEkgYW5kIE1DUCBzaGFyZSBvbmUgcG9ydCAoZGVmYXVsdCAxODg4OCwgZW52IENDX01DUF9QT1JUKS4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzdGFydE1jcEhvc3QoKTogUHJvbWlzZTx2b2lkPiB7XG4gIGlmIChtY3BIdHRwU2VydmVyKSB7XG4gICAgcmV0dXJuO1xuICB9XG5cbiAgY29uc3QgcG9ydCA9IHBhcnNlSW50KHByb2Nlc3MuZW52LkNDX01DUF9QT1JUIHx8IFwiMTg4ODhcIiwgMTApO1xuICBpZiAoTnVtYmVyLmlzTmFOKHBvcnQpIHx8IHBvcnQgPCAxIHx8IHBvcnQgPiA2NTUzNSkge1xuICAgIHRocm93IG5ldyBFcnJvcihgSW52YWxpZCBDQ19NQ1BfUE9SVDogJHtwcm9jZXNzLmVudi5DQ19NQ1BfUE9SVH1gKTtcbiAgfVxuXG4gIGNvbnN0IGNvbW1hbmRCYXNlVXJsID0gYGh0dHA6Ly8xMjcuMC4wLjE6JHtwb3J0fWA7XG5cbiAgY29uc3QgYXBwID0gY3JlYXRlTWNwRXhwcmVzc0FwcCh7IGhvc3Q6IFwiMTI3LjAuMC4xXCIgfSk7XG5cbiAgYXBwLnVzZSgocmVxOiBSZXF1ZXN0LCByZXM6IFJlc3BvbnNlLCBuZXh0OiBOZXh0RnVuY3Rpb24pID0+IHtcbiAgICByZXMuc2V0SGVhZGVyKFwiQWNjZXNzLUNvbnRyb2wtQWxsb3ctT3JpZ2luXCIsIFwiKlwiKTtcbiAgICByZXMuc2V0SGVhZGVyKFwiQWNjZXNzLUNvbnRyb2wtQWxsb3ctTWV0aG9kc1wiLCBcIkdFVCwgUE9TVCwgT1BUSU9OU1wiKTtcbiAgICBpZiAocmVxLm1ldGhvZCA9PT0gXCJPUFRJT05TXCIpIHtcbiAgICAgIHJlcy5zdGF0dXMoMjAwKS5lbmQoKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgbmV4dCgpO1xuICB9KTtcblxuICAvLyBPcHRpb25hbCBzaGFyZWQtc2VjcmV0IGd1YXJkLiBPZmYgYnkgZGVmYXVsdCBzbyBleGlzdGluZyBsb2NhbCBzZXR1cHMga2VlcCB3b3JraW5nIHVuY2hhbmdlZC5cbiAgLy8gU2V0IENDX01DUF9UT0tFTiBpbiB0aGUgZW52aXJvbm1lbnQgdG8gcmVxdWlyZSBldmVyeSBzdGF0ZS1jaGFuZ2luZyByZXF1ZXN0IHRvIHByZXNlbnQgaXRcbiAgLy8gKEF1dGhvcml6YXRpb246IEJlYXJlciA8dG9rZW4+LCBvciA/dG9rZW49PHRva2VuPiBmb3IgY2xpZW50cyB0aGF0IGNhbm5vdCBzZXQgaGVhZGVycykuXG4gIGNvbnN0IGF1dGhUb2tlbiA9IChwcm9jZXNzLmVudi5DQ19NQ1BfVE9LRU4gfHwgXCJcIikudHJpbSgpO1xuICBpZiAoYXV0aFRva2VuKSB7XG4gICAgYXBwLnVzZSgocmVxOiBSZXF1ZXN0LCByZXM6IFJlc3BvbnNlLCBuZXh0OiBOZXh0RnVuY3Rpb24pID0+IHtcbiAgICAgIGlmIChyZXEubWV0aG9kID09PSBcIkdFVFwiIHx8IHJlcS5tZXRob2QgPT09IFwiT1BUSU9OU1wiKSB7XG4gICAgICAgIG5leHQoKTtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgICAgY29uc3QgaGVhZGVyID0gcmVxLmdldChcImF1dGhvcml6YXRpb25cIikgfHwgXCJcIjtcbiAgICAgIGNvbnN0IGJlYXJlciA9IGhlYWRlci50b0xvd2VyQ2FzZSgpLnN0YXJ0c1dpdGgoXCJiZWFyZXIgXCIpXG4gICAgICAgID8gaGVhZGVyLnNsaWNlKDcpLnRyaW0oKVxuICAgICAgICA6IFwiXCI7XG4gICAgICBjb25zdCBmcm9tUXVlcnkgPVxuICAgICAgICB0eXBlb2YgcmVxLnF1ZXJ5LnRva2VuID09PSBcInN0cmluZ1wiID8gcmVxLnF1ZXJ5LnRva2VuIDogXCJcIjtcbiAgICAgIGlmIChiZWFyZXIgPT09IGF1dGhUb2tlbiB8fCBmcm9tUXVlcnkgPT09IGF1dGhUb2tlbikge1xuICAgICAgICBuZXh0KCk7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICAgIHJlc1xuICAgICAgICAuc3RhdHVzKDQwMSlcbiAgICAgICAgLnR5cGUoXCJhcHBsaWNhdGlvbi9qc29uXCIpXG4gICAgICAgIC5zZW5kKHtcbiAgICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcbiAgICAgICAgICBlcnJvcjogXCJ1bmF1dGhvcml6ZWQ6IG1pc3Npbmcgb3IgaW52YWxpZCBDQ19NQ1BfVE9LRU5cIixcbiAgICAgICAgfSk7XG4gICAgfSk7XG4gIH1cblxuICBhcHAuZ2V0KFtcIi9cIiwgXCIvaGVhbHRoXCJdLCAoX3JlcTogUmVxdWVzdCwgcmVzOiBSZXNwb25zZSkgPT4ge1xuICAgIHJlcy50eXBlKFwiYXBwbGljYXRpb24vanNvblwiKS5zZW5kKFxuICAgICAgSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICBzdGF0dXM6IFwib2tcIixcbiAgICAgICAgc2VydmljZTogXCJjb2Nvcy1tY3AtYnJpZGdlXCIsXG4gICAgICAgIHBvcnQsXG4gICAgICAgIGF1dGg6IGF1dGhUb2tlbiA/IFwidG9rZW5cIiA6IFwibm9uZVwiLFxuICAgICAgfSksXG4gICAgKTtcbiAgfSk7XG5cbiAgYXBwLmdldChcIi9hY3Rpb25zXCIsIChfcmVxOiBSZXF1ZXN0LCByZXM6IFJlc3BvbnNlKSA9PiB7XG4gICAgcmVzLnR5cGUoXCJhcHBsaWNhdGlvbi9qc29uXCIpLnNlbmQoXG4gICAgICBKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIC4uLmdldEFjdGlvbnNJbmZvKCkgfSksXG4gICAgKTtcbiAgfSk7XG5cbiAgYXBwLnBvc3QoXG4gICAgXCIvY29tbWFuZFwiLFxuICAgIGV4cHJlc3MuanNvbih7IGxpbWl0OiBcIjUwbWJcIiB9KSxcbiAgICBhc3luYyAocmVxOiBSZXF1ZXN0LCByZXM6IFJlc3BvbnNlKSA9PiB7XG4gICAgICByZXMuc2V0SGVhZGVyKFwiQ29udGVudC1UeXBlXCIsIFwiYXBwbGljYXRpb24vanNvblwiKTtcbiAgICAgIHRyeSB7XG4gICAgICAgIGNvbnN0IGJvZHkgPVxuICAgICAgICAgIHJlcS5ib2R5ICYmIHR5cGVvZiByZXEuYm9keSA9PT0gXCJvYmplY3RcIlxuICAgICAgICAgICAgPyAocmVxLmJvZHkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pXG4gICAgICAgICAgICA6IHt9O1xuICAgICAgICBhd2FpdCBkaXNwYXRjaFBvc3RDb21tYW5kKHJlcywgYm9keSk7XG4gICAgICB9IGNhdGNoIChlcnIpIHtcbiAgICAgICAgY29uc29sZS5lcnJvcihcIltNQ1AgQnJpZGdlXSAvY29tbWFuZCB1bmhhbmRsZWQgZXJyb3I6XCIsIGVycik7XG4gICAgICAgIGlmICghcmVzLmhlYWRlcnNTZW50KSB7XG4gICAgICAgICAgcmVzLnN0YXR1cyg1MDApLmpzb24oe1xuICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICBtZXNzYWdlOiBlcnIgaW5zdGFuY2VvZiBFcnJvciA/IGVyci5tZXNzYWdlIDogU3RyaW5nKGVyciksXG4gICAgICAgICAgfSk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9LFxuICApO1xuXG4gIGFwcC5hbGwoXCIvbWNwXCIsIGFzeW5jIChyZXE6IFJlcXVlc3QsIHJlczogUmVzcG9uc2UpID0+IHtcbiAgICB0cnkge1xuICAgICAgY29uc3Qgc2Vzc2lvbklkID0gZ2V0TWNwU2Vzc2lvbkhlYWRlcihyZXEpO1xuICAgICAgbGV0IHRyYW5zcG9ydDogU3RyZWFtYWJsZVRyYW5zcG9ydCB8IHVuZGVmaW5lZDtcblxuICAgICAgaWYgKHNlc3Npb25JZCAmJiBzZXNzaW9uVHJhbnNwb3J0c1tzZXNzaW9uSWRdKSB7XG4gICAgICAgIHRyYW5zcG9ydCA9IHNlc3Npb25UcmFuc3BvcnRzW3Nlc3Npb25JZF07XG4gICAgICB9IGVsc2UgaWYgKFxuICAgICAgICAhc2Vzc2lvbklkICYmXG4gICAgICAgIHJlcS5tZXRob2QgPT09IFwiUE9TVFwiICYmXG4gICAgICAgIGlzSW5pdGlhbGl6ZVJlcXVlc3QocmVxLmJvZHkpXG4gICAgICApIHtcbiAgICAgICAgY29uc3QgZXZlbnRTdG9yZSA9IG5ldyBJbk1lbW9yeUV2ZW50U3RvcmUoKTtcbiAgICAgICAgdHJhbnNwb3J0ID0gbmV3IFN0cmVhbWFibGVIVFRQU2VydmVyVHJhbnNwb3J0KHtcbiAgICAgICAgICBzZXNzaW9uSWRHZW5lcmF0b3I6ICgpID0+IHJhbmRvbVVVSUQoKSxcbiAgICAgICAgICBldmVudFN0b3JlLFxuICAgICAgICAgIG9uc2Vzc2lvbmluaXRpYWxpemVkOiAoc2lkOiBzdHJpbmcpID0+IHtcbiAgICAgICAgICAgIHNlc3Npb25UcmFuc3BvcnRzW3NpZF0gPSB0cmFuc3BvcnQhO1xuICAgICAgICAgIH0sXG4gICAgICAgIH0pO1xuICAgICAgICB0cmFuc3BvcnQub25jbG9zZSA9ICgpID0+IHtcbiAgICAgICAgICBjb25zdCBzaWQgPSB0cmFuc3BvcnQhLnNlc3Npb25JZDtcbiAgICAgICAgICBpZiAoc2lkICYmIHNlc3Npb25UcmFuc3BvcnRzW3NpZF0pIHtcbiAgICAgICAgICAgIGRlbGV0ZSBzZXNzaW9uVHJhbnNwb3J0c1tzaWRdO1xuICAgICAgICAgIH1cbiAgICAgICAgfTtcbiAgICAgICAgY29uc3QgbWNwU2VydmVyID0gY3JlYXRlQnJpZGdlTWNwU2VydmVyKGNvbW1hbmRCYXNlVXJsKTtcbiAgICAgICAgYXdhaXQgbWNwU2VydmVyLmNvbm5lY3QodHJhbnNwb3J0KTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHJlcy5zdGF0dXMoNDAwKS5qc29uKHtcbiAgICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxuICAgICAgICAgIGVycm9yOiB7XG4gICAgICAgICAgICBjb2RlOiAtMzIwMDAsXG4gICAgICAgICAgICBtZXNzYWdlOlxuICAgICAgICAgICAgICBcIkJhZCBSZXF1ZXN0OiBuZWVkIE1jcC1TZXNzaW9uLUlkIG9yIFBPU1QgaW5pdGlhbGl6ZSBmaXJzdCAobm8gc2Vzc2lvbilcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGlkOiBudWxsLFxuICAgICAgICB9KTtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuXG4gICAgICBhd2FpdCB0cmFuc3BvcnQuaGFuZGxlUmVxdWVzdChyZXEsIHJlcywgcmVxLmJvZHkpO1xuICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgY29uc29sZS5lcnJvcihcIltNQ1AgQnJpZGdlXSBNQ1AgL21jcCBlcnJvcjpcIiwgZXJyKTtcbiAgICAgIGlmICghcmVzLmhlYWRlcnNTZW50KSB7XG4gICAgICAgIHJlcy5zdGF0dXMoNTAwKS5qc29uKHtcbiAgICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxuICAgICAgICAgIGVycm9yOiB7IGNvZGU6IC0zMjYwMywgbWVzc2FnZTogXCJJbnRlcm5hbCBzZXJ2ZXIgZXJyb3JcIiB9LFxuICAgICAgICAgIGlkOiBudWxsLFxuICAgICAgICB9KTtcbiAgICAgIH1cbiAgICB9XG4gIH0pO1xuXG4gIGFwcC51c2UoKHJlcTogUmVxdWVzdCwgcmVzOiBSZXNwb25zZSkgPT4ge1xuICAgIHJlcy5zdGF0dXMoNDA0KS50eXBlKFwiYXBwbGljYXRpb24vanNvblwiKS5zZW5kKFxuICAgICAgSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcbiAgICAgICAgbWVzc2FnZTogYE5vdCBmb3VuZDogJHtyZXEubWV0aG9kfSAke3JlcS5wYXRofS4gVHJ5IEdFVCAvLCAvaGVhbHRoLCAvYWN0aW9ucywgUE9TVCAvY29tbWFuZCwgb3IgTUNQIFBPU1QgL21jcCAocG9ydCAke3BvcnR9KWAsXG4gICAgICB9KSxcbiAgICApO1xuICB9KTtcblxuICBhd2FpdCBuZXcgUHJvbWlzZTx2b2lkPigocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XG4gICAgY29uc3Qgc3J2ID0gYXBwLmxpc3Rlbihwb3J0LCBcIjEyNy4wLjAuMVwiLCAoKSA9PiByZXNvbHZlKCkpO1xuICAgIG1jcEh0dHBTZXJ2ZXIgPSBzcnY7XG4gICAgc3J2Lm9uKFwiZXJyb3JcIiwgcmVqZWN0KTtcbiAgfSk7XG5cbiAgY29uc29sZS5sb2coXG4gICAgYFtNQ1AgQnJpZGdlXSBsaXN0ZW5pbmcgaHR0cDovLzEyNy4wLjAuMToke3BvcnR9IOKAlCBQT1NUIC9jb21tYW5kIHwgR0VUIC9hY3Rpb25zIHwgTUNQIC9tY3AgKHNldCBDQ19NQ1BfUE9SVCB0byBjaGFuZ2UpYCxcbiAgKTtcbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHN0b3BNY3BIb3N0KCk6IFByb21pc2U8dm9pZD4ge1xuICBmb3IgKGNvbnN0IHNpZCBvZiBPYmplY3Qua2V5cyhzZXNzaW9uVHJhbnNwb3J0cykpIHtcbiAgICB0cnkge1xuICAgICAgYXdhaXQgc2Vzc2lvblRyYW5zcG9ydHNbc2lkXSEuY2xvc2UoKTtcbiAgICB9IGNhdGNoIChfKSB7XG4gICAgICAvKiBpZ25vcmUgKi9cbiAgICB9XG4gICAgZGVsZXRlIHNlc3Npb25UcmFuc3BvcnRzW3NpZF07XG4gIH1cbiAgaWYgKG1jcEh0dHBTZXJ2ZXIpIHtcbiAgICBhd2FpdCBuZXcgUHJvbWlzZTx2b2lkPigocmVzb2x2ZSkgPT4ge1xuICAgICAgbWNwSHR0cFNlcnZlciEuY2xvc2UoKCkgPT4gcmVzb2x2ZSgpKTtcbiAgICB9KTtcbiAgICBtY3BIdHRwU2VydmVyID0gdW5kZWZpbmVkO1xuICB9XG59XG4iXX0=