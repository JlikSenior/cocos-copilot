/**
 * Single HTTP server in the extension process: Command API (/command, /actions, …) and MCP Streamable HTTP (/mcp) on one port.
 * MCP tools forward to POST /command on the same host via fetch (no duplicated business logic).
 *
 * The MCP SDK is required through static relative specifiers (not a bare specifier, not a computed
 * path) so that the emitted build can be bundled into one self-contained file. That removes the
 * requirement to ship a 50 MB node_modules folder with the extension.
 */
import { randomUUID } from "crypto";
import type { Server as HttpServer } from "http";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { getActionsInfo } from "./actions-schema";
import { InMemoryEventStore } from "./in-memory-event-store";
import { dispatchPostCommand } from "./post-command";

/* eslint-disable @typescript-eslint/no-var-requires */
const sdkServer = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/server/index.js");
const streamableHttp = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/server/streamableHttp.js");
const expressHelper = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/server/express.js");
const types = require("../node_modules/@modelcontextprotocol/sdk/dist/cjs/types.js");
/* eslint-enable @typescript-eslint/no-var-requires */

const { Server } = sdkServer;
const { StreamableHTTPServerTransport } = streamableHttp;
const { createMcpExpressApp } = expressHelper;
const { CallToolRequestSchema, ListToolsRequestSchema, isInitializeRequest } =
  types;

type McpServerInstance = InstanceType<typeof Server>;
type StreamableTransport = InstanceType<typeof StreamableHTTPServerTransport>;

/** Make failures obvious in MCP tool text (models often skim raw JSON). */
function formatMcpToolResultBody(action: string, httpRes: globalThis.Response, body: string): string {
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(body) as Record<string, unknown>;
  } catch {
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
    const lines: string[] = [
      "!!! COMMAND FAILED — read engine/Cocos message before assuming success !!!",
      `action: ${act}`,
    ];
    if (typeof parsed.message === "string") lines.push(`message: ${parsed.message}`);
    if (typeof parsed.reason === "string") lines.push(`reason: ${parsed.reason}`);
    if (typeof parsed.set_status === "string") lines.push(`set_status: ${parsed.set_status}`);
    if (typeof parsed.hint === "string") lines.push(`hint: ${parsed.hint}`);
    if (parsed.failed != null) lines.push(`failed: ${JSON.stringify(parsed.failed)}`);
    if (parsed.failed_props != null) lines.push(`failed_props: ${JSON.stringify(parsed.failed_props)}`);
    if (parsed.updated != null) lines.push(`updated: ${JSON.stringify(parsed.updated)}`);
    lines.push("", "full_json:", body);
    return lines.join("\n");
  }

  return body;
}

type PayloadField = {
  type: string;
  required?: boolean;
  description: string;
};

const sessionTransports: Record<string, StreamableTransport> = {};

let mcpHttpServer: HttpServer | undefined;

/** Map actions-schema payload fields to MCP JSON Schema (inputSchema). */
function payloadFieldToProperty(field: PayloadField): Record<string, unknown> {
  const desc = field.description;
  const t = field.type.trim().toLowerCase();
  const base = (extra: Record<string, unknown>) => ({ description: desc, ...extra });
  if (t === "string") return base({ type: "string" });
  if (t === "boolean") return base({ type: "boolean" });
  if (t === "number") return base({ type: "number" });
  if (t === "integer") return base({ type: "integer" });
  if (t === "object") return base({ type: "object", additionalProperties: true });
  if (t === "any") return { description: desc };
  if (t === "array" || t.startsWith("array"))
    return base({ type: "array", items: {} });
  return {
    description: `${desc} (declared type: ${field.type}; see GET /actions payload_schema)`,
  };
}

function buildToolInputSchema(
  payload_schema: Record<string, PayloadField>,
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, field] of Object.entries(payload_schema)) {
    properties[key] = payloadFieldToProperty(field);
    if (field.required) required.push(key);
  }
  const schema: Record<string, unknown> = {
    type: "object",
    properties,
  };
  if (required.length) schema.required = required;
  return schema;
}

function createBridgeMcpServer(commandBaseUrl: string): McpServerInstance {
  const mcp = new Server(
    { name: "cocos-mcp-bridge", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );

  mcp.setRequestHandler(ListToolsRequestSchema, async () => {
    const info = getActionsInfo();
    const tools = info.actions.map((a) => ({
      name: a.name,
      description: a.description,
      inputSchema: buildToolInputSchema(
        a.payload_schema as Record<string, PayloadField>,
      ),
    }));
    tools.push({
      name: "execute_action",
      description:
        "Legacy dispatcher: send { action, payload } in one call, identical to POST /command. Prefer invoking each action as a dedicated tool.",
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

  mcp.setRequestHandler(
    CallToolRequestSchema,
    async (request: {
      params: { name: string; arguments?: Record<string, unknown> };
    }) => {
      const toolName = request.params.name;
      const args = request.params.arguments ?? {};

      let action: string;
      let payload: Record<string, unknown>;

      if (toolName === "execute_action") {
        const a = args as { action?: string; payload?: Record<string, unknown> };
        action = String(a.action ?? "").trim();
        payload = a.payload ?? {};
        if (!action) throw new Error("execute_action: missing action");
      } else {
        const names = new Set(getActionsInfo().actions.map((x) => x.name));
        if (!names.has(toolName)) {
          throw new Error(`Unknown tool: ${toolName}`);
        }
        action = toolName;
        payload = { ...args } as Record<string, unknown>;
      }

      const res = await fetch(`${commandBaseUrl}/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, payload }),
      });
      const text = await res.text();
      const out = formatMcpToolResultBody(action, res, text);
      return {
        content: [{ type: "text" as const, text: out }],
      };
    },
  );

  return mcp;
}

function getMcpSessionHeader(req: Request): string | undefined {
  const v = req.headers["mcp-session-id"];
  if (Array.isArray(v)) {
    return v[0];
  }
  return typeof v === "string" ? v : undefined;
}

/** Command API and MCP share one port (default 18888, env CC_MCP_PORT). */
export async function startMcpHost(): Promise<void> {
  if (mcpHttpServer) {
    return;
  }

  const port = parseInt(process.env.CC_MCP_PORT || "18888", 10);
  if (Number.isNaN(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid CC_MCP_PORT: ${process.env.CC_MCP_PORT}`);
  }

  const commandBaseUrl = `http://127.0.0.1:${port}`;

  const app = createMcpExpressApp({ host: "127.0.0.1" });

  app.use((req: Request, res: Response, next: NextFunction) => {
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
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === "GET" || req.method === "OPTIONS") {
        next();
        return;
      }
      const header = req.get("authorization") || "";
      const bearer = header.toLowerCase().startsWith("bearer ")
        ? header.slice(7).trim()
        : "";
      const fromQuery =
        typeof req.query.token === "string" ? req.query.token : "";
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

  app.get(["/", "/health"], (_req: Request, res: Response) => {
    res.type("application/json").send(
      JSON.stringify({
        status: "ok",
        service: "cocos-mcp-bridge",
        port,
        auth: authToken ? "token" : "none",
      }),
    );
  });

  app.get("/actions", (_req: Request, res: Response) => {
    res.type("application/json").send(
      JSON.stringify({ status: "success", ...getActionsInfo() }),
    );
  });

  app.post(
    "/command",
    express.json({ limit: "50mb" }),
    async (req: Request, res: Response) => {
      res.setHeader("Content-Type", "application/json");
      try {
        const body =
          req.body && typeof req.body === "object"
            ? (req.body as Record<string, unknown>)
            : {};
        await dispatchPostCommand(res, body);
      } catch (err) {
        console.error("[MCP Bridge] /command unhandled error:", err);
        if (!res.headersSent) {
          res.status(500).json({
            status: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    },
  );

  app.all("/mcp", async (req: Request, res: Response) => {
    try {
      const sessionId = getMcpSessionHeader(req);
      let transport: StreamableTransport | undefined;

      if (sessionId && sessionTransports[sessionId]) {
        transport = sessionTransports[sessionId];
      } else if (
        !sessionId &&
        req.method === "POST" &&
        isInitializeRequest(req.body)
      ) {
        const eventStore = new InMemoryEventStore();
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          eventStore,
          onsessioninitialized: (sid: string) => {
            sessionTransports[sid] = transport!;
          },
        });
        transport.onclose = () => {
          const sid = transport!.sessionId;
          if (sid && sessionTransports[sid]) {
            delete sessionTransports[sid];
          }
        };
        const mcpServer = createBridgeMcpServer(commandBaseUrl);
        await mcpServer.connect(transport);
      } else {
        res.status(400).json({
          jsonrpc: "2.0",
          error: {
            code: -32000,
            message:
              "Bad Request: need Mcp-Session-Id or POST initialize first (no session)",
          },
          id: null,
        });
        return;
      }

      await transport.handleRequest(req, res, req.body);
    } catch (err) {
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

  app.use((req: Request, res: Response) => {
    res.status(404).type("application/json").send(
      JSON.stringify({
        status: "error",
        message: `Not found: ${req.method} ${req.path}. Try GET /, /health, /actions, POST /command, or MCP POST /mcp (port ${port})`,
      }),
    );
  });

  await new Promise<void>((resolve, reject) => {
    const srv = app.listen(port, "127.0.0.1", () => resolve());
    mcpHttpServer = srv;
    srv.on("error", reject);
  });

  console.log(
    `[MCP Bridge] listening http://127.0.0.1:${port} — POST /command | GET /actions | MCP /mcp (set CC_MCP_PORT to change)`,
  );
}

export async function stopMcpHost(): Promise<void> {
  for (const sid of Object.keys(sessionTransports)) {
    try {
      await sessionTransports[sid]!.close();
    } catch (_) {
      /* ignore */
    }
    delete sessionTransports[sid];
  }
  if (mcpHttpServer) {
    await new Promise<void>((resolve) => {
      mcpHttpServer!.close(() => resolve());
    });
    mcpHttpServer = undefined;
  }
}
