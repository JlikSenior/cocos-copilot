"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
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
 * Load MCP SDK via absolute paths under node_modules/*.js (not bare require) to avoid Electron ESM / exports issues.
 */
const crypto_1 = require("crypto");
const path = __importStar(require("path"));
const express_1 = __importDefault(require("express"));
const actions_schema_1 = require("./actions-schema");
const in_memory_event_store_1 = require("./in-memory-event-store");
const post_command_1 = require("./post-command");
const mcpSdkRoot = path.join(__dirname, "..", "node_modules", "@modelcontextprotocol", "sdk");
/* eslint-disable @typescript-eslint/no-var-requires */
const sdkServer = require(path.join(mcpSdkRoot, "dist", "cjs", "server", "index.js"));
const streamableHttp = require(path.join(mcpSdkRoot, "dist", "cjs", "server", "streamableHttp.js"));
const expressHelper = require(path.join(mcpSdkRoot, "dist", "cjs", "server", "express.js"));
const types = require(path.join(mcpSdkRoot, "dist", "cjs", "types.js"));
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
    app.get(["/", "/health"], (_req, res) => {
        res.type("application/json").send(JSON.stringify({
            status: "ok",
            service: "cocos-mcp-bridge",
            port,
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWNwLWhvc3QuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvbWNwLWhvc3QudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQTZOQSxvQ0F1SUM7QUFFRCxrQ0FlQztBQXJYRDs7Ozs7R0FLRztBQUNILG1DQUFvQztBQUNwQywyQ0FBNkI7QUFFN0Isc0RBQThCO0FBRTlCLHFEQUFrRDtBQUNsRCxtRUFBNkQ7QUFDN0QsaURBQXFEO0FBRXJELE1BQU0sVUFBVSxHQUFHLElBQUksQ0FBQyxJQUFJLENBQzFCLFNBQVMsRUFDVCxJQUFJLEVBQ0osY0FBYyxFQUNkLHVCQUF1QixFQUN2QixLQUFLLENBQ04sQ0FBQztBQUNGLHVEQUF1RDtBQUN2RCxNQUFNLFNBQVMsR0FBRyxPQUFPLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxVQUFVLEVBQUUsTUFBTSxFQUFFLEtBQUssRUFBRSxRQUFRLEVBQUUsVUFBVSxDQUFDLENBQUMsQ0FBQztBQUN0RixNQUFNLGNBQWMsR0FBRyxPQUFPLENBQUMsSUFBSSxDQUFDLElBQUksQ0FDdEMsVUFBVSxFQUNWLE1BQU0sRUFDTixLQUFLLEVBQ0wsUUFBUSxFQUNSLG1CQUFtQixDQUNwQixDQUFDLENBQUM7QUFDSCxNQUFNLGFBQWEsR0FBRyxPQUFPLENBQUMsSUFBSSxDQUFDLElBQUksQ0FDckMsVUFBVSxFQUNWLE1BQU0sRUFDTixLQUFLLEVBQ0wsUUFBUSxFQUNSLFlBQVksQ0FDYixDQUFDLENBQUM7QUFDSCxNQUFNLEtBQUssR0FBRyxPQUFPLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxVQUFVLEVBQUUsTUFBTSxFQUFFLEtBQUssRUFBRSxVQUFVLENBQUMsQ0FBQyxDQUFDO0FBQ3hFLHNEQUFzRDtBQUV0RCxNQUFNLEVBQUUsTUFBTSxFQUFFLEdBQUcsU0FBUyxDQUFDO0FBQzdCLE1BQU0sRUFBRSw2QkFBNkIsRUFBRSxHQUFHLGNBQWMsQ0FBQztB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VUFBVSxXQUFXO0lBQy9CLEtBQUssTUFBTSxHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxpQkFBaUIsQ0FBQyxFQUFFLENBQUM7UUFDakQsSUFBSSxDQUFDO1lBQ0gsTUFBTSxpQkFBaUIsQ0FBQyxHQUFHLENBQUUsQ0FBQyxLQUFLLEVBQUUsQ0FBQztRQUN4QyxDQUFDO1FBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNYLFlBQVk7UUFDZCxDQUFDO1FBQ0QsT0FBTyxpQkFBaUIsQ0FBQyxHQUFHLENBQUMsQ0FBQztJQUNoQyxDQUFDO0lBQ0QsSUFBSSxhQUFhLEVBQUUsQ0FBQztRQUNsQixNQUFNLElBQUksT0FBTyxDQUFPLENBQUMsT0FBTyxFQUFFLEVBQUU7WUFDbEMsYUFBYyxDQUFDLEtBQUssQ0FBQyxHQUFHLEVBQUUsQ0FBQyxPQUFPLEVBQUUsQ0FBQyxDQUFDO1FBQ3hDLENBQUMsQ0FBQyxDQUFDO1FBQ0gsYUFBYSxHQUFHLFNBQVMsQ0FBQztJQUM1QixDQUFDO0FBQ0gsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxyXG4gKiBTaW5nbGUgSFRUUCBzZXJ2ZXIgaW4gdGhlIGV4dGVuc2lvbiBwcm9jZXNzOiBDb21tYW5kIEFQSSAoL2NvbW1hbmQsIC9hY3Rpb25zLCDigKYpIGFuZCBNQ1AgU3RyZWFtYWJsZSBIVFRQICgvbWNwKSBvbiBvbmUgcG9ydC5cclxuICogTUNQIHRvb2xzIGZvcndhcmQgdG8gUE9TVCAvY29tbWFuZCBvbiB0aGUgc2FtZSBob3N0IHZpYSBmZXRjaCAobm8gZHVwbGljYXRlZCBidXNpbmVzcyBsb2dpYykuXHJcbiAqXHJcbiAqIExvYWQgTUNQIFNESyB2aWEgYWJzb2x1dGUgcGF0aHMgdW5kZXIgbm9kZV9tb2R1bGVzLyouanMgKG5vdCBiYXJlIHJlcXVpcmUpIHRvIGF2b2lkIEVsZWN0cm9uIEVTTSAvIGV4cG9ydHMgaXNzdWVzLlxyXG4gKi9cclxuaW1wb3J0IHsgcmFuZG9tVVVJRCB9IGZyb20gXCJjcnlwdG9cIjtcclxuaW1wb3J0ICogYXMgcGF0aCBmcm9tIFwicGF0aFwiO1xyXG5pbXBvcnQgdHlwZSB7IFNlcnZlciBhcyBIdHRwU2VydmVyIH0gZnJvbSBcImh0dHBcIjtcclxuaW1wb3J0IGV4cHJlc3MgZnJvbSBcImV4cHJlc3NcIjtcclxuaW1wb3J0IHR5cGUgeyBOZXh0RnVuY3Rpb24sIFJlcXVlc3QsIFJlc3BvbnNlIH0gZnJvbSBcImV4cHJlc3NcIjtcclxuaW1wb3J0IHsgZ2V0QWN0aW9uc0luZm8gfSBmcm9tIFwiLi9hY3Rpb25zLXNjaGVtYVwiO1xyXG5pbXBvcnQgeyBJbk1lbW9yeUV2ZW50U3RvcmUgfSBmcm9tIFwiLi9pbi1tZW1vcnktZXZlbnQtc3RvcmVcIjtcclxuaW1wb3J0IHsgZGlzcGF0Y2hQb3N0Q29tbWFuZCB9IGZyb20gXCIuL3Bvc3QtY29tbWFuZFwiO1xyXG5cclxuY29uc3QgbWNwU2RrUm9vdCA9IHBhdGguam9pbihcclxuICBfX2Rpcm5hbWUsXHJcbiAgXCIuLlwiLFxyXG4gIFwibm9kZV9tb2R1bGVzXCIsXHJcbiAgXCJAbW9kZWxjb250ZXh0cHJvdG9jb2xcIixcclxuICBcInNka1wiLFxyXG4pO1xyXG4vKiBlc2xpbnQtZGlzYWJsZSBAdHlwZXNjcmlwdC1lc2xpbnQvbm8tdmFyLXJlcXVpcmVzICovXHJcbmNvbnN0IHNka1NlcnZlciA9IHJlcXVpcmUocGF0aC5qb2luKG1jcFNka1Jvb3QsIFwiZGlzdFwiLCBcImNqc1wiLCBcInNlcnZlclwiLCBcImluZGV4LmpzXCIpKTtcclxuY29uc3Qgc3RyZWFtYWJsZUh0dHAgPSByZXF1aXJlKHBhdGguam9pbihcclxuICBtY3BTZGtSb290LFxyXG4gIFwiZGlzdFwiLFxyXG4gIFwiY2pzXCIsXHJcbiAgXCJzZXJ2ZXJcIixcclxuICBcInN0cmVhbWFibGVIdHRwLmpzXCIsXHJcbikpO1xyXG5jb25zdCBleHByZXNzSGVscGVyID0gcmVxdWlyZShwYXRoLmpvaW4oXHJcbiAgbWNwU2RrUm9vdCxcclxuICBcImRpc3RcIixcclxuICBcImNqc1wiLFxyXG4gIFwic2VydmVyXCIsXHJcbiAgXCJleHByZXNzLmpzXCIsXHJcbikpO1xyXG5jb25zdCB0eXBlcyA9IHJlcXVpcmUocGF0aC5qb2luKG1jcFNka1Jvb3QsIFwiZGlzdFwiLCBcImNqc1wiLCBcInR5cGVzLmpzXCIpKTtcclxuLyogZXNsaW50LWVuYWJsZSBAdHlwZXNjcmlwdC1lc2xpbnQvbm8tdmFyLXJlcXVpcmVzICovXHJcblxyXG5jb25zdCB7IFNlcnZlciB9ID0gc2RrU2VydmVyO1xyXG5jb25zdCB7IFN0cmVhbWFibGVIVFRQU2VydmVyVHJhbnNwb3J0IH0gPSBzdHJlYW1hYmxlSHR0cDtcclxuY29uc3QgeyBjcmVhdGVNY3BFeHByZXNzQXBwIH0gPSBleHByZXNzSGVscGVyO1xyXG5jb25zdCB7IENhbGxUb29sUmVxdWVzdFNjaGVtYSwgTGlzdFRvb2xzUmVxdWVzdFNjaGVtYSwgaXNJbml0aWFsaXplUmVxdWVzdCB9ID1cclxuICB0eXBlcztcclxuXHJcbnR5cGUgTWNwU2VydmVySW5zdGFuY2UgPSBJbnN0YW5jZVR5cGU8dHlwZW9mIFNlcnZlcj47XHJcbnR5cGUgU3RyZWFtYWJsZVRyYW5zcG9ydCA9IEluc3RhbmNlVHlwZTx0eXBlb2YgU3RyZWFtYWJsZUhUVFBTZXJ2ZXJUcmFuc3BvcnQ+O1xyXG5cclxuLyoqIE1ha2UgZmFpbHVyZXMgb2J2aW91cyBpbiBNQ1AgdG9vbCB0ZXh0IChtb2RlbHMgb2Z0ZW4gc2tpbSByYXcgSlNPTikuICovXHJcbmZ1bmN0aW9uIGZvcm1hdE1jcFRvb2xSZXN1bHRCb2R5KGFjdGlvbjogc3RyaW5nLCBodHRwUmVzOiBnbG9iYWxUaGlzLlJlc3BvbnNlLCBib2R5OiBzdHJpbmcpOiBzdHJpbmcge1xyXG4gIGxldCBwYXJzZWQ6IFJlY29yZDxzdHJpbmcsIHVua25vd24+IHwgbnVsbCA9IG51bGw7XHJcbiAgdHJ5IHtcclxuICAgIHBhcnNlZCA9IEpTT04ucGFyc2UoYm9keSkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XHJcbiAgfSBjYXRjaCB7XHJcbiAgICAvKiBub3QgSlNPTiAqL1xyXG4gIH1cclxuXHJcbiAgaWYgKCFodHRwUmVzLm9rKSB7XHJcbiAgICBjb25zdCBkZXRhaWwgPSBwYXJzZWQgPyBKU09OLnN0cmluZ2lmeShwYXJzZWQsIG51bGwsIDIpIDogYm9keTtcclxuICAgIHJldHVybiBbXHJcbiAgICAgIFwiISEhIENPTU1BTkQgSFRUUCBFUlJPUiAodHJlYXQgYXMgZmFpbHVyZSkgISEhXCIsXHJcbiAgICAgIGBhY3Rpb246ICR7YWN0aW9ufWAsXHJcbiAgICAgIGBodHRwX3N0YXR1czogJHtodHRwUmVzLnN0YXR1c31gLFxyXG4gICAgICBkZXRhaWwgPyBgYm9keTpcXG4ke2RldGFpbH1gIDogXCJcIixcclxuICAgIF1cclxuICAgICAgLmZpbHRlcihCb29sZWFuKVxyXG4gICAgICAuam9pbihcIlxcblwiKTtcclxuICB9XHJcblxyXG4gIGlmIChwYXJzZWQgJiYgcGFyc2VkLnN0YXR1cyA9PT0gXCJlcnJvclwiKSB7XHJcbiAgICBjb25zdCBhY3QgPSB0eXBlb2YgcGFyc2VkLmFjdGlvbiA9PT0gXCJzdHJpbmdcIiA/IHBhcnNlZC5hY3Rpb24gOiBhY3Rpb247XHJcbiAgICBjb25zdCBsaW5lczogc3RyaW5nW10gPSBbXHJcbiAgICAgIFwiISEhIENPTU1BTkQgRkFJTEVEIOKAlCByZWFkIGVuZ2luZS9Db2NvcyBtZXNzYWdlIGJlZm9yZSBhc3N1bWluZyBzdWNjZXNzICEhIVwiLFxyXG4gICAgICBgYWN0aW9uOiAke2FjdH1gLFxyXG4gICAgXTtcclxuICAgIGlmICh0eXBlb2YgcGFyc2VkLm1lc3NhZ2UgPT09IFwic3RyaW5nXCIpIGxpbmVzLnB1c2goYG1lc3NhZ2U6ICR7cGFyc2VkLm1lc3NhZ2V9YCk7XHJcbiAgICBpZiAodHlwZW9mIHBhcnNlZC5yZWFzb24gPT09IFwic3RyaW5nXCIpIGxpbmVzLnB1c2goYHJlYXNvbjogJHtwYXJzZWQucmVhc29ufWApO1xyXG4gICAgaWYgKHR5cGVvZiBwYXJzZWQuc2V0X3N0YXR1cyA9PT0gXCJzdHJpbmdcIikgbGluZXMucHVzaChgc2V0X3N0YXR1czogJHtwYXJzZWQuc2V0X3N0YXR1c31gKTtcclxuICAgIGlmICh0eXBlb2YgcGFyc2VkLmhpbnQgPT09IFwic3RyaW5nXCIpIGxpbmVzLnB1c2goYGhpbnQ6ICR7cGFyc2VkLmhpbnR9YCk7XHJcbiAgICBpZiAocGFyc2VkLmZhaWxlZCAhPSBudWxsKSBsaW5lcy5wdXNoKGBmYWlsZWQ6ICR7SlNPTi5zdHJpbmdpZnkocGFyc2VkLmZhaWxlZCl9YCk7XHJcbiAgICBpZiAocGFyc2VkLmZhaWxlZF9wcm9wcyAhPSBudWxsKSBsaW5lcy5wdXNoKGBmYWlsZWRfcHJvcHM6ICR7SlNPTi5zdHJpbmdpZnkocGFyc2VkLmZhaWxlZF9wcm9wcyl9YCk7XHJcbiAgICBpZiAocGFyc2VkLnVwZGF0ZWQgIT0gbnVsbCkgbGluZXMucHVzaChgdXBkYXRlZDogJHtKU09OLnN0cmluZ2lmeShwYXJzZWQudXBkYXRlZCl9YCk7XHJcbiAgICBsaW5lcy5wdXNoKFwiXCIsIFwiZnVsbF9qc29uOlwiLCBib2R5KTtcclxuICAgIHJldHVybiBsaW5lcy5qb2luKFwiXFxuXCIpO1xyXG4gIH1cclxuXHJcbiAgcmV0dXJuIGJvZHk7XHJcbn1cclxuXHJcbnR5cGUgUGF5bG9hZEZpZWxkID0ge1xyXG4gIHR5cGU6IHN0cmluZztcclxuICByZXF1aXJlZD86IGJvb2xlYW47XHJcbiAgZGVzY3JpcHRpb246IHN0cmluZztcclxufTtcclxuXHJcbmNvbnN0IHNlc3Npb25UcmFuc3BvcnRzOiBSZWNvcmQ8c3RyaW5nLCBTdHJlYW1hYmxlVHJhbnNwb3J0PiA9IHt9O1xyXG5cclxubGV0IG1jcEh0dHBTZXJ2ZXI6IEh0dHBTZXJ2ZXIgfCB1bmRlZmluZWQ7XHJcblxyXG4vKiogTWFwIGFjdGlvbnMtc2NoZW1hIHBheWxvYWQgZmllbGRzIHRvIE1DUCBKU09OIFNjaGVtYSAoaW5wdXRTY2hlbWEpLiAqL1xyXG5mdW5jdGlvbiBwYXlsb2FkRmllbGRUb1Byb3BlcnR5KGZpZWxkOiBQYXlsb2FkRmllbGQpOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB7XHJcbiAgY29uc3QgZGVzYyA9IGZpZWxkLmRlc2NyaXB0aW9uO1xyXG4gIGNvbnN0IHQgPSBmaWVsZC50eXBlLnRyaW0oKS50b0xvd2VyQ2FzZSgpO1xyXG4gIGNvbnN0IGJhc2UgPSAoZXh0cmE6IFJlY29yZDxzdHJpbmcsIHVua25vd24+KSA9PiAoeyBkZXNjcmlwdGlvbjogZGVzYywgLi4uZXh0cmEgfSk7XHJcbiAgaWYgKHQgPT09IFwic3RyaW5nXCIpIHJldHVybiBiYXNlKHsgdHlwZTogXCJzdHJpbmdcIiB9KTtcclxuICBpZiAodCA9PT0gXCJib29sZWFuXCIpIHJldHVybiBiYXNlKHsgdHlwZTogXCJib29sZWFuXCIgfSk7XHJcbiAgaWYgKHQgPT09IFwibnVtYmVyXCIpIHJldHVybiBiYXNlKHsgdHlwZTogXCJudW1iZXJcIiB9KTtcclxuICBpZiAodCA9PT0gXCJpbnRlZ2VyXCIpIHJldHVybiBiYXNlKHsgdHlwZTogXCJpbnRlZ2VyXCIgfSk7XHJcbiAgaWYgKHQgPT09IFwib2JqZWN0XCIpIHJldHVybiBiYXNlKHsgdHlwZTogXCJvYmplY3RcIiwgYWRkaXRpb25hbFByb3BlcnRpZXM6IHRydWUgfSk7XHJcbiAgaWYgKHQgPT09IFwiYW55XCIpIHJldHVybiB7IGRlc2NyaXB0aW9uOiBkZXNjIH07XHJcbiAgaWYgKHQgPT09IFwiYXJyYXlcIiB8fCB0LnN0YXJ0c1dpdGgoXCJhcnJheVwiKSlcclxuICAgIHJldHVybiBiYXNlKHsgdHlwZTogXCJhcnJheVwiLCBpdGVtczoge30gfSk7XHJcbiAgcmV0dXJuIHtcclxuICAgIGRlc2NyaXB0aW9uOiBgJHtkZXNjfSAoZGVjbGFyZWQgdHlwZTogJHtmaWVsZC50eXBlfTsgc2VlIEdFVCAvYWN0aW9ucyBwYXlsb2FkX3NjaGVtYSlgLFxyXG4gIH07XHJcbn1cclxuXHJcbmZ1bmN0aW9uIGJ1aWxkVG9vbElucHV0U2NoZW1hKFxyXG4gIHBheWxvYWRfc2NoZW1hOiBSZWNvcmQ8c3RyaW5nLCBQYXlsb2FkRmllbGQ+LFxyXG4pOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB7XHJcbiAgY29uc3QgcHJvcGVydGllczogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7fTtcclxuICBjb25zdCByZXF1aXJlZDogc3RyaW5nW10gPSBbXTtcclxuICBmb3IgKGNvbnN0IFtrZXksIGZpZWxkXSBvZiBPYmplY3QuZW50cmllcyhwYXlsb2FkX3NjaGVtYSkpIHtcclxuICAgIHByb3BlcnRpZXNba2V5XSA9IHBheWxvYWRGaWVsZFRvUHJvcGVydHkoZmllbGQpO1xyXG4gICAgaWYgKGZpZWxkLnJlcXVpcmVkKSByZXF1aXJlZC5wdXNoKGtleSk7XHJcbiAgfVxyXG4gIGNvbnN0IHNjaGVtYTogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7XHJcbiAgICB0eXBlOiBcIm9iamVjdFwiLFxyXG4gICAgcHJvcGVydGllcyxcclxuICB9O1xyXG4gIGlmIChyZXF1aXJlZC5sZW5ndGgpIHNjaGVtYS5yZXF1aXJlZCA9IHJlcXVpcmVkO1xyXG4gIHJldHVybiBzY2hlbWE7XHJcbn1cclxuXHJcbmZ1bmN0aW9uIGNyZWF0ZUJyaWRnZU1jcFNlcnZlcihjb21tYW5kQmFzZVVybDogc3RyaW5nKTogTWNwU2VydmVySW5zdGFuY2Uge1xyXG4gIGNvbnN0IG1jcCA9IG5ldyBTZXJ2ZXIoXHJcbiAgICB7IG5hbWU6IFwiY29jb3MtbWNwLWJyaWRnZVwiLCB2ZXJzaW9uOiBcIjEuMC4wXCIgfSxcclxuICAgIHsgY2FwYWJpbGl0aWVzOiB7IHRvb2xzOiB7fSB9IH0sXHJcbiAgKTtcclxuXHJcbiAgbWNwLnNldFJlcXVlc3RIYW5kbGVyKExpc3RUb29sc1JlcXVlc3RTY2hlbWEsIGFzeW5jICgpID0+IHtcclxuICAgIGNvbnN0IGluZm8gPSBnZXRBY3Rpb25zSW5mbygpO1xyXG4gICAgY29uc3QgdG9vbHMgPSBpbmZvLmFjdGlvbnMubWFwKChhKSA9PiAoe1xyXG4gICAgICBuYW1lOiBhLm5hbWUsXHJcbiAgICAgIGRlc2NyaXB0aW9uOiBhLmRlc2NyaXB0aW9uLFxyXG4gICAgICBpbnB1dFNjaGVtYTogYnVpbGRUb29sSW5wdXRTY2hlbWEoXHJcbiAgICAgICAgYS5wYXlsb2FkX3NjaGVtYSBhcyBSZWNvcmQ8c3RyaW5nLCBQYXlsb2FkRmllbGQ+LFxyXG4gICAgICApLFxyXG4gICAgfSkpO1xyXG4gICAgdG9vbHMucHVzaCh7XHJcbiAgICAgIG5hbWU6IFwiZXhlY3V0ZV9hY3Rpb25cIixcclxuICAgICAgZGVzY3JpcHRpb246XHJcbiAgICAgICAgXCJMZWdhY3kgZGlzcGF0Y2hlcjogc2VuZCB7IGFjdGlvbiwgcGF5bG9hZCB9IGluIG9uZSBjYWxsLCBpZGVudGljYWwgdG8gUE9TVCAvY29tbWFuZC4gUHJlZmVyIGludm9raW5nIGVhY2ggYWN0aW9uIGFzIGEgZGVkaWNhdGVkIHRvb2wuXCIsXHJcbiAgICAgIGlucHV0U2NoZW1hOiB7XHJcbiAgICAgICAgdHlwZTogXCJvYmplY3RcIixcclxuICAgICAgICBwcm9wZXJ0aWVzOiB7XHJcbiAgICAgICAgICBhY3Rpb246IHsgdHlwZTogXCJzdHJpbmdcIiwgZGVzY3JpcHRpb246IFwiQWN0aW9uIG5hbWUsIGUuZy4gcGluZyBvciBxdWVyeV90cmVlXCIgfSxcclxuICAgICAgICAgIHBheWxvYWQ6IHtcclxuICAgICAgICAgICAgdHlwZTogXCJvYmplY3RcIixcclxuICAgICAgICAgICAgYWRkaXRpb25hbFByb3BlcnRpZXM6IHRydWUsXHJcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIHBheWxvYWQgb2JqZWN0IGZvciB0aGF0IGFjdGlvblwiLFxyXG4gICAgICAgICAgfSxcclxuICAgICAgICB9LFxyXG4gICAgICAgIHJlcXVpcmVkOiBbXCJhY3Rpb25cIl0sXHJcbiAgICAgIH0sXHJcbiAgICB9KTtcclxuICAgIHJldHVybiB7IHRvb2xzIH07XHJcbiAgfSk7XHJcblxyXG4gIG1jcC5zZXRSZXF1ZXN0SGFuZGxlcihcclxuICAgIENhbGxUb29sUmVxdWVzdFNjaGVtYSxcclxuICAgIGFzeW5jIChyZXF1ZXN0OiB7XHJcbiAgICAgIHBhcmFtczogeyBuYW1lOiBzdHJpbmc7IGFyZ3VtZW50cz86IFJlY29yZDxzdHJpbmcsIHVua25vd24+IH07XHJcbiAgICB9KSA9PiB7XHJcbiAgICAgIGNvbnN0IHRvb2xOYW1lID0gcmVxdWVzdC5wYXJhbXMubmFtZTtcclxuICAgICAgY29uc3QgYXJncyA9IHJlcXVlc3QucGFyYW1zLmFyZ3VtZW50cyA/PyB7fTtcclxuXHJcbiAgICAgIGxldCBhY3Rpb246IHN0cmluZztcclxuICAgICAgbGV0IHBheWxvYWQ6IFJlY29yZDxzdHJpbmcsIHVua25vd24+O1xyXG5cclxuICAgICAgaWYgKHRvb2xOYW1lID09PSBcImV4ZWN1dGVfYWN0aW9uXCIpIHtcclxuICAgICAgICBjb25zdCBhID0gYXJncyBhcyB7IGFjdGlvbj86IHN0cmluZzsgcGF5bG9hZD86IFJlY29yZDxzdHJpbmcsIHVua25vd24+IH07XHJcbiAgICAgICAgYWN0aW9uID0gU3RyaW5nKGEuYWN0aW9uID8/IFwiXCIpLnRyaW0oKTtcclxuICAgICAgICBwYXlsb2FkID0gYS5wYXlsb2FkID8/IHt9O1xyXG4gICAgICAgIGlmICghYWN0aW9uKSB0aHJvdyBuZXcgRXJyb3IoXCJleGVjdXRlX2FjdGlvbjogbWlzc2luZyBhY3Rpb25cIik7XHJcbiAgICAgIH0gZWxzZSB7XHJcbiAgICAgICAgY29uc3QgbmFtZXMgPSBuZXcgU2V0KGdldEFjdGlvbnNJbmZvKCkuYWN0aW9ucy5tYXAoKHgpID0+IHgubmFtZSkpO1xyXG4gICAgICAgIGlmICghbmFtZXMuaGFzKHRvb2xOYW1lKSkge1xyXG4gICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBVbmtub3duIHRvb2w6ICR7dG9vbE5hbWV9YCk7XHJcbiAgICAgICAgfVxyXG4gICAgICAgIGFjdGlvbiA9IHRvb2xOYW1lO1xyXG4gICAgICAgIHBheWxvYWQgPSB7IC4uLmFyZ3MgfSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcclxuICAgICAgfVxyXG5cclxuICAgICAgY29uc3QgcmVzID0gYXdhaXQgZmV0Y2goYCR7Y29tbWFuZEJhc2VVcmx9L2NvbW1hbmRgLCB7XHJcbiAgICAgICAgbWV0aG9kOiBcIlBPU1RcIixcclxuICAgICAgICBoZWFkZXJzOiB7IFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0sXHJcbiAgICAgICAgYm9keTogSlNPTi5zdHJpbmdpZnkoeyBhY3Rpb24sIHBheWxvYWQgfSksXHJcbiAgICAgIH0pO1xyXG4gICAgICBjb25zdCB0ZXh0ID0gYXdhaXQgcmVzLnRleHQoKTtcclxuICAgICAgY29uc3Qgb3V0ID0gZm9ybWF0TWNwVG9vbFJlc3VsdEJvZHkoYWN0aW9uLCByZXMsIHRleHQpO1xyXG4gICAgICByZXR1cm4ge1xyXG4gICAgICAgIGNvbnRlbnQ6IFt7IHR5cGU6IFwidGV4dFwiIGFzIGNvbnN0LCB0ZXh0OiBvdXQgfV0sXHJcbiAgICAgIH07XHJcbiAgICB9LFxyXG4gICk7XHJcblxyXG4gIHJldHVybiBtY3A7XHJcbn1cclxuXHJcbmZ1bmN0aW9uIGdldE1jcFNlc3Npb25IZWFkZXIocmVxOiBSZXF1ZXN0KTogc3RyaW5nIHwgdW5kZWZpbmVkIHtcclxuICBjb25zdCB2ID0gcmVxLmhlYWRlcnNbXCJtY3Atc2Vzc2lvbi1pZFwiXTtcclxuICBpZiAoQXJyYXkuaXNBcnJheSh2KSkge1xyXG4gICAgcmV0dXJuIHZbMF07XHJcbiAgfVxyXG4gIHJldHVybiB0eXBlb2YgdiA9PT0gXCJzdHJpbmdcIiA/IHYgOiB1bmRlZmluZWQ7XHJcbn1cclxuXHJcbi8qKiBDb21tYW5kIEFQSSBhbmQgTUNQIHNoYXJlIG9uZSBwb3J0IChkZWZhdWx0IDE4ODg4LCBlbnYgQ0NfTUNQX1BPUlQpLiAqL1xyXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gc3RhcnRNY3BIb3N0KCk6IFByb21pc2U8dm9pZD4ge1xyXG4gIGlmIChtY3BIdHRwU2VydmVyKSB7XHJcbiAgICByZXR1cm47XHJcbiAgfVxyXG5cclxuICBjb25zdCBwb3J0ID0gcGFyc2VJbnQocHJvY2Vzcy5lbnYuQ0NfTUNQX1BPUlQgfHwgXCIxODg4OFwiLCAxMCk7XHJcbiAgaWYgKE51bWJlci5pc05hTihwb3J0KSB8fCBwb3J0IDwgMSB8fCBwb3J0ID4gNjU1MzUpIHtcclxuICAgIHRocm93IG5ldyBFcnJvcihgSW52YWxpZCBDQ19NQ1BfUE9SVDogJHtwcm9jZXNzLmVudi5DQ19NQ1BfUE9SVH1gKTtcclxuICB9XHJcblxyXG4gIGNvbnN0IGNvbW1hbmRCYXNlVXJsID0gYGh0dHA6Ly8xMjcuMC4wLjE6JHtwb3J0fWA7XHJcblxyXG4gIGNvbnN0IGFwcCA9IGNyZWF0ZU1jcEV4cHJlc3NBcHAoeyBob3N0OiBcIjEyNy4wLjAuMVwiIH0pO1xyXG5cclxuICBhcHAudXNlKChyZXE6IFJlcXVlc3QsIHJlczogUmVzcG9uc2UsIG5leHQ6IE5leHRGdW5jdGlvbikgPT4ge1xyXG4gICAgcmVzLnNldEhlYWRlcihcIkFjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpblwiLCBcIipcIik7XHJcbiAgICByZXMuc2V0SGVhZGVyKFwiQWNjZXNzLUNvbnRyb2wtQWxsb3ctTWV0aG9kc1wiLCBcIkdFVCwgUE9TVCwgT1BUSU9OU1wiKTtcclxuICAgIGlmIChyZXEubWV0aG9kID09PSBcIk9QVElPTlNcIikge1xyXG4gICAgICByZXMuc3RhdHVzKDIwMCkuZW5kKCk7XHJcbiAgICAgIHJldHVybjtcclxuICAgIH1cclxuICAgIG5leHQoKTtcclxuICB9KTtcclxuXHJcbiAgYXBwLmdldChbXCIvXCIsIFwiL2hlYWx0aFwiXSwgKF9yZXE6IFJlcXVlc3QsIHJlczogUmVzcG9uc2UpID0+IHtcclxuICAgIHJlcy50eXBlKFwiYXBwbGljYXRpb24vanNvblwiKS5zZW5kKFxyXG4gICAgICBKU09OLnN0cmluZ2lmeSh7XHJcbiAgICAgICAgc3RhdHVzOiBcIm9rXCIsXHJcbiAgICAgICAgc2VydmljZTogXCJjb2Nvcy1tY3AtYnJpZGdlXCIsXHJcbiAgICAgICAgcG9ydCxcclxuICAgICAgfSksXHJcbiAgICApO1xyXG4gIH0pO1xyXG5cclxuICBhcHAuZ2V0KFwiL2FjdGlvbnNcIiwgKF9yZXE6IFJlcXVlc3QsIHJlczogUmVzcG9uc2UpID0+IHtcclxuICAgIHJlcy50eXBlKFwiYXBwbGljYXRpb24vanNvblwiKS5zZW5kKFxyXG4gICAgICBKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIC4uLmdldEFjdGlvbnNJbmZvKCkgfSksXHJcbiAgICApO1xyXG4gIH0pO1xyXG5cclxuICBhcHAucG9zdChcclxuICAgIFwiL2NvbW1hbmRcIixcclxuICAgIGV4cHJlc3MuanNvbih7IGxpbWl0OiBcIjUwbWJcIiB9KSxcclxuICAgIGFzeW5jIChyZXE6IFJlcXVlc3QsIHJlczogUmVzcG9uc2UpID0+IHtcclxuICAgICAgcmVzLnNldEhlYWRlcihcIkNvbnRlbnQtVHlwZVwiLCBcImFwcGxpY2F0aW9uL2pzb25cIik7XHJcbiAgICAgIHRyeSB7XHJcbiAgICAgICAgY29uc3QgYm9keSA9XHJcbiAgICAgICAgICByZXEuYm9keSAmJiB0eXBlb2YgcmVxLmJvZHkgPT09IFwib2JqZWN0XCJcclxuICAgICAgICAgICAgPyAocmVxLmJvZHkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pXHJcbiAgICAgICAgICAgIDoge307XHJcbiAgICAgICAgYXdhaXQgZGlzcGF0Y2hQb3N0Q29tbWFuZChyZXMsIGJvZHkpO1xyXG4gICAgICB9IGNhdGNoIChlcnIpIHtcclxuICAgICAgICBjb25zb2xlLmVycm9yKFwiW01DUCBCcmlkZ2VdIC9jb21tYW5kIHVuaGFuZGxlZCBlcnJvcjpcIiwgZXJyKTtcclxuICAgICAgICBpZiAoIXJlcy5oZWFkZXJzU2VudCkge1xyXG4gICAgICAgICAgcmVzLnN0YXR1cyg1MDApLmpzb24oe1xyXG4gICAgICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcclxuICAgICAgICAgICAgbWVzc2FnZTogZXJyIGluc3RhbmNlb2YgRXJyb3IgPyBlcnIubWVzc2FnZSA6IFN0cmluZyhlcnIpLFxyXG4gICAgICAgICAgfSk7XHJcbiAgICAgICAgfVxyXG4gICAgICB9XHJcbiAgICB9LFxyXG4gICk7XHJcblxyXG4gIGFwcC5hbGwoXCIvbWNwXCIsIGFzeW5jIChyZXE6IFJlcXVlc3QsIHJlczogUmVzcG9uc2UpID0+IHtcclxuICAgIHRyeSB7XHJcbiAgICAgIGNvbnN0IHNlc3Npb25JZCA9IGdldE1jcFNlc3Npb25IZWFkZXIocmVxKTtcclxuICAgICAgbGV0IHRyYW5zcG9ydDogU3RyZWFtYWJsZVRyYW5zcG9ydCB8IHVuZGVmaW5lZDtcclxuXHJcbiAgICAgIGlmIChzZXNzaW9uSWQgJiYgc2Vzc2lvblRyYW5zcG9ydHNbc2Vzc2lvbklkXSkge1xyXG4gICAgICAgIHRyYW5zcG9ydCA9IHNlc3Npb25UcmFuc3BvcnRzW3Nlc3Npb25JZF07XHJcbiAgICAgIH0gZWxzZSBpZiAoXHJcbiAgICAgICAgIXNlc3Npb25JZCAmJlxyXG4gICAgICAgIHJlcS5tZXRob2QgPT09IFwiUE9TVFwiICYmXHJcbiAgICAgICAgaXNJbml0aWFsaXplUmVxdWVzdChyZXEuYm9keSlcclxuICAgICAgKSB7XHJcbiAgICAgICAgY29uc3QgZXZlbnRTdG9yZSA9IG5ldyBJbk1lbW9yeUV2ZW50U3RvcmUoKTtcclxuICAgICAgICB0cmFuc3BvcnQgPSBuZXcgU3RyZWFtYWJsZUhUVFBTZXJ2ZXJUcmFuc3BvcnQoe1xyXG4gICAgICAgICAgc2Vzc2lvbklkR2VuZXJhdG9yOiAoKSA9PiByYW5kb21VVUlEKCksXHJcbiAgICAgICAgICBldmVudFN0b3JlLFxyXG4gICAgICAgICAgb25zZXNzaW9uaW5pdGlhbGl6ZWQ6IChzaWQ6IHN0cmluZykgPT4ge1xyXG4gICAgICAgICAgICBzZXNzaW9uVHJhbnNwb3J0c1tzaWRdID0gdHJhbnNwb3J0ITtcclxuICAgICAgICAgIH0sXHJcbiAgICAgICAgfSk7XHJcbiAgICAgICAgdHJhbnNwb3J0Lm9uY2xvc2UgPSAoKSA9PiB7XHJcbiAgICAgICAgICBjb25zdCBzaWQgPSB0cmFuc3BvcnQhLnNlc3Npb25JZDtcclxuICAgICAgICAgIGlmIChzaWQgJiYgc2Vzc2lvblRyYW5zcG9ydHNbc2lkXSkge1xyXG4gICAgICAgICAgICBkZWxldGUgc2Vzc2lvblRyYW5zcG9ydHNbc2lkXTtcclxuICAgICAgICAgIH1cclxuICAgICAgICB9O1xyXG4gICAgICAgIGNvbnN0IG1jcFNlcnZlciA9IGNyZWF0ZUJyaWRnZU1jcFNlcnZlcihjb21tYW5kQmFzZVVybCk7XHJcbiAgICAgICAgYXdhaXQgbWNwU2VydmVyLmNvbm5lY3QodHJhbnNwb3J0KTtcclxuICAgICAgfSBlbHNlIHtcclxuICAgICAgICByZXMuc3RhdHVzKDQwMCkuanNvbih7XHJcbiAgICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxyXG4gICAgICAgICAgZXJyb3I6IHtcclxuICAgICAgICAgICAgY29kZTogLTMyMDAwLFxyXG4gICAgICAgICAgICBtZXNzYWdlOlxyXG4gICAgICAgICAgICAgIFwiQmFkIFJlcXVlc3Q6IG5lZWQgTWNwLVNlc3Npb24tSWQgb3IgUE9TVCBpbml0aWFsaXplIGZpcnN0IChubyBzZXNzaW9uKVwiLFxyXG4gICAgICAgICAgfSxcclxuICAgICAgICAgIGlkOiBudWxsLFxyXG4gICAgICAgIH0pO1xyXG4gICAgICAgIHJldHVybjtcclxuICAgICAgfVxyXG5cclxuICAgICAgYXdhaXQgdHJhbnNwb3J0LmhhbmRsZVJlcXVlc3QocmVxLCByZXMsIHJlcS5ib2R5KTtcclxuICAgIH0gY2F0Y2ggKGVycikge1xyXG4gICAgICBjb25zb2xlLmVycm9yKFwiW01DUCBCcmlkZ2VdIE1DUCAvbWNwIGVycm9yOlwiLCBlcnIpO1xyXG4gICAgICBpZiAoIXJlcy5oZWFkZXJzU2VudCkge1xyXG4gICAgICAgIHJlcy5zdGF0dXMoNTAwKS5qc29uKHtcclxuICAgICAgICAgIGpzb25ycGM6IFwiMi4wXCIsXHJcbiAgICAgICAgICBlcnJvcjogeyBjb2RlOiAtMzI2MDMsIG1lc3NhZ2U6IFwiSW50ZXJuYWwgc2VydmVyIGVycm9yXCIgfSxcclxuICAgICAgICAgIGlkOiBudWxsLFxyXG4gICAgICAgIH0pO1xyXG4gICAgICB9XHJcbiAgICB9XHJcbiAgfSk7XHJcblxyXG4gIGFwcC51c2UoKHJlcTogUmVxdWVzdCwgcmVzOiBSZXNwb25zZSkgPT4ge1xyXG4gICAgcmVzLnN0YXR1cyg0MDQpLnR5cGUoXCJhcHBsaWNhdGlvbi9qc29uXCIpLnNlbmQoXHJcbiAgICAgIEpTT04uc3RyaW5naWZ5KHtcclxuICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcclxuICAgICAgICBtZXNzYWdlOiBgTm90IGZvdW5kOiAke3JlcS5tZXRob2R9ICR7cmVxLnBhdGh9LiBUcnkgR0VUIC8sIC9oZWFsdGgsIC9hY3Rpb25zLCBQT1NUIC9jb21tYW5kLCBvciBNQ1AgUE9TVCAvbWNwIChwb3J0ICR7cG9ydH0pYCxcclxuICAgICAgfSksXHJcbiAgICApO1xyXG4gIH0pO1xyXG5cclxuICBhd2FpdCBuZXcgUHJvbWlzZTx2b2lkPigocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XHJcbiAgICBjb25zdCBzcnYgPSBhcHAubGlzdGVuKHBvcnQsIFwiMTI3LjAuMC4xXCIsICgpID0+IHJlc29sdmUoKSk7XHJcbiAgICBtY3BIdHRwU2VydmVyID0gc3J2O1xyXG4gICAgc3J2Lm9uKFwiZXJyb3JcIiwgcmVqZWN0KTtcclxuICB9KTtcclxuXHJcbiAgY29uc29sZS5sb2coXHJcbiAgICBgW01DUCBCcmlkZ2VdIGxpc3RlbmluZyBodHRwOi8vMTI3LjAuMC4xOiR7cG9ydH0g4oCUIFBPU1QgL2NvbW1hbmQgfCBHRVQgL2FjdGlvbnMgfCBNQ1AgL21jcCAoc2V0IENDX01DUF9QT1JUIHRvIGNoYW5nZSlgLFxyXG4gICk7XHJcbn1cclxuXHJcbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzdG9wTWNwSG9zdCgpOiBQcm9taXNlPHZvaWQ+IHtcclxuICBmb3IgKGNvbnN0IHNpZCBvZiBPYmplY3Qua2V5cyhzZXNzaW9uVHJhbnNwb3J0cykpIHtcclxuICAgIHRyeSB7XHJcbiAgICAgIGF3YWl0IHNlc3Npb25UcmFuc3BvcnRzW3NpZF0hLmNsb3NlKCk7XHJcbiAgICB9IGNhdGNoIChfKSB7XHJcbiAgICAgIC8qIGlnbm9yZSAqL1xyXG4gICAgfVxyXG4gICAgZGVsZXRlIHNlc3Npb25UcmFuc3BvcnRzW3NpZF07XHJcbiAgfVxyXG4gIGlmIChtY3BIdHRwU2VydmVyKSB7XHJcbiAgICBhd2FpdCBuZXcgUHJvbWlzZTx2b2lkPigocmVzb2x2ZSkgPT4ge1xyXG4gICAgICBtY3BIdHRwU2VydmVyIS5jbG9zZSgoKSA9PiByZXNvbHZlKCkpO1xyXG4gICAgfSk7XHJcbiAgICBtY3BIdHRwU2VydmVyID0gdW5kZWZpbmVkO1xyXG4gIH1cclxufVxyXG4iXX0=