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
exports.getMcpHostStatus = getMcpHostStatus;
const http_1 = __importDefault(require("http"));
const ws_1 = require("ws");
const config_1 = require("./config");
const security_1 = require("./security");
const bridge_1 = require("../creator/bridge");
const tools_1 = require("./tools");
const logger_1 = require("../shared/logger");
let httpServer = null;
let wsServer = null;
let activeConnections = 0;
async function startMcpHost() {
    if (httpServer) {
        (0, logger_1.log)('info', 'MCP start skipped because it is already running');
        return { running: true, host: (0, config_1.loadConfig)().host, port: (0, config_1.loadConfig)().port, activeConnections };
    }
    const config = (0, config_1.loadConfig)();
    const bridge = new bridge_1.CreatorBridge({ operationTimeoutMs: config.operationTimeoutMs });
    const security = new security_1.SecurityPolicy(config);
    const { McpServer } = await Promise.resolve().then(() => __importStar(require('@modelcontextprotocol/sdk/server/mcp.js')));
    const { StreamableHTTPServerTransport } = await Promise.resolve().then(() => __importStar(require('@modelcontextprotocol/sdk/server/streamableHttp.js')));
    const server = new McpServer({ name: 'cocos-copilot', version: '0.1.0' });
    (0, tools_1.registerAllTools)(server, bridge, security);
    const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => `sse-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    });
    await server.connect(transport);
    httpServer = http_1.default.createServer(async (req, res) => {
        var _a, _b;
        if ((req.url === '/sse' || ((_a = req.url) === null || _a === void 0 ? void 0 : _a.startsWith('/sse?'))) && (req.method === 'GET' || req.method === 'POST')) {
            const sessionId = (_b = transport.sessionId) !== null && _b !== void 0 ? _b : `sse-${Date.now()}`;
            if (req.method === 'GET')
                (0, logger_1.log)('info', 'Streamable HTTP session initialized', { sessionId });
            try {
                await transport.handleRequest(req, res);
            }
            catch (e) {
                (0, logger_1.log)('error', 'Failed to handle MCP request: ' + (e instanceof Error ? e.message : String(e)));
                res.writeHead(500);
                res.end();
            }
            return;
        }
        res.writeHead(404);
        res.end();
    });
    wsServer = new ws_1.WebSocketServer({ noServer: true });
    httpServer.on('upgrade', (req, socket, head) => {
        var _a;
        const url = new URL((_a = req.url) !== null && _a !== void 0 ? _a : '', `http://${req.headers.host}`);
        if (url.pathname === '/mcp') {
            wsServer.handleUpgrade(req, socket, head, (ws) => {
                wsServer.emit('connection', ws, req);
            });
        }
        else {
            socket.destroy();
        }
    });
    wsServer.on('connection', async (ws, req) => {
        const sessionId = `ws-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        activeConnections++;
        (0, logger_1.log)('info', 'MCP client connected', { sessionId });
        ws.on('close', () => {
            activeConnections--;
            (0, logger_1.log)('info', 'MCP client disconnected', { sessionId });
        });
        try {
            const serverInstance = new McpServer({ name: 'cocos-copilot', version: '0.1.0' });
            (0, tools_1.registerAllTools)(serverInstance, bridge, security);
            const { createWsTransport } = await Promise.resolve().then(() => __importStar(require('./ws-transport.js')));
            const transport = createWsTransport(ws);
            await serverInstance.connect(transport);
        }
        catch (e) {
            (0, logger_1.log)('error', 'Failed to connect MCP client: ' + (e instanceof Error ? e.message : String(e)));
            ws.close();
        }
    });
    await new Promise((resolve, reject) => {
        httpServer.listen(config.port, config.host, () => resolve());
        httpServer.on('error', reject);
    });
    let sseHint = '';
    try {
        const { StreamableHTTPServerTransport } = await Promise.resolve().then(() => __importStar(require('@modelcontextprotocol/sdk/server/streamableHttp.js')));
        if (StreamableHTTPServerTransport)
            sseHint = ' and http://' + config.host + ':' + config.port + '/sse';
    }
    catch (_) { }
    (0, logger_1.log)('info', `MCP host started at ws://${config.host}:${config.port}/mcp${sseHint}`);
    try {
        const health = await bridge.health();
        if (health.editorApiReady)
            (0, logger_1.log)('info', 'Startup check: Editor API is ready');
    }
    catch (_) { }
    return { running: true, host: config.host, port: config.port, activeConnections };
}
function stopMcpHost() {
    if (wsServer) {
        wsServer.close();
        wsServer = null;
    }
    if (httpServer) {
        httpServer.close();
        httpServer = null;
    }
    (0, logger_1.log)('info', 'MCP host stopped');
}
function getMcpHostStatus() {
    const config = (0, config_1.loadConfig)();
    return {
        running: !!httpServer,
        host: config.host,
        port: config.port,
        activeConnections,
    };
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaG9zdC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL3NvdXJjZS9tY3AvaG9zdC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBcUJBLG9DQXVGQztBQUVELGtDQVVDO0FBRUQsNENBUUM7QUFsSUQsZ0RBQXdCO0FBQ3hCLDJCQUFxQztBQUNyQyxxQ0FBc0M7QUFDdEMseUNBQTRDO0FBQzVDLDhDQUFrRDtBQUNsRCxtQ0FBMkM7QUFDM0MsNkNBQXVDO0FBRXZDLElBQUksVUFBVSxHQUF1QixJQUFJLENBQUM7QUFDMUMsSUFBSSxRQUFRLEdBQTJCLElBQUksQ0FBQztBQVU1QyxJQUFJLGlCQUFpQixHQUFHLENBQUMsQ0FBQztBQUVuQixLQUFLLFVBQVUsWUFBWTtJQUM5QixJQUFJLFVBQVUsRUFBRSxDQUFDO1FBQ2IsSUFBQSxZQUFHLEVBQUMsTUFBTSxFQUFFLGlEQUFpRCxDQUFDLENBQUM7UUFDL0QsT0FBTyxFQUFFLE9BQU8sRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUEsbUJBQVUsR0FBRSxDQUFDLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBQSxtQkFBVSxHQUFFLENBQUMsSUFBSSxFQUFFLGlCQUFpQixFQUFFLENBQUM7SUFDbEcsQ0FBQztJQUVELE1BQU0sTUFBTSxHQUFHLElBQUEsbUJBQVUsR0FBRSxDQUFDO0lBQzVCLE1BQU0sTUFBTSxHQUFHLElBQUksc0JBQWEsQ0FBQyxFQUFFLGtCQUFrQixFQUFFLE1BQU0sQ0FBQyxrQkFBa0IsRUFBRSxDQUFDLENBQUM7SUFDcEYsTUFBTSxRQUFRLEdBQUcsSUFBSSx5QkFBYyxDQUFDLE1BQU0sQ0FBQyxDQUFDO0lBRTVDLE1BQU0sRUFBRSxTQUFTLEVBQUUsR0FBRyx3REFBYSx5Q0FBeUMsR0FBQyxDQUFDO0lBQzlFLE1BQU0sRUFBRSw2QkFBNkIsRUFBRSxHQUFHLHdEQUFhLG9EQUFvRCxHQUFDLENBQUM7SUFFN0csTUFBTSxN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QUUsSUFBSSxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsSUFBSSxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsaUJBQWlCLEVBQUUsQ0FBQztBQUN0RixDQUFDO0FBRUQsU0FBZ0IsV0FBVztJQUN2QixJQUFJLFFBQVEsRUFBRSxDQUFDO1FBQ1gsUUFBUSxDQUFDLEtBQUssRUFBRSxDQUFDO1FBQ2pCLFFBQVEsR0FBRyxJQUFJLENBQUM7SUFDcEIsQ0FBQztJQUNELElBQUksVUFBVSxFQUFFLENBQUM7UUFDYixVQUFVLENBQUMsS0FBSyxFQUFFLENBQUM7UUFDbkIsVUFBVSxHQUFHLElBQUksQ0FBQztJQUN0QixDQUFDO0lBQ0QsSUFBQSxZQUFHLEVBQUMsTUFBTSxFQUFFLGtCQUFrQixDQUFDLENBQUM7QUFDcEMsQ0FBQztBQUVELFNBQWdCLGdCQUFnQjtJQUM1QixNQUFNLE1BQU0sR0FBRyxJQUFBLG1CQUFVLEdBQUUsQ0FBQztJQUM1QixPQUFPO1FBQ0gsT0FBTyxFQUFFLENBQUMsQ0FBQyxVQUFVO1FBQ3JCLElBQUksRUFBRSxNQUFNLENBQUMsSUFBSTtRQUNqQixJQUFJLEVBQUUsTUFBTSxDQUFDLElBQUk7UUFDakIsaUJBQWlCO0tBQ3BCLENBQUM7QUFDTixDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IGh0dHAgZnJvbSAnaHR0cCc7XHJcbmltcG9ydCB7IFdlYlNvY2tldFNlcnZlciB9IGZyb20gJ3dzJztcclxuaW1wb3J0IHsgbG9hZENvbmZpZyB9IGZyb20gJy4vY29uZmlnJztcclxuaW1wb3J0IHsgU2VjdXJpdHlQb2xpY3kgfSBmcm9tICcuL3NlY3VyaXR5JztcclxuaW1wb3J0IHsgQ3JlYXRvckJyaWRnZSB9IGZyb20gJy4uL2NyZWF0b3IvYnJpZGdlJztcclxuaW1wb3J0IHsgcmVnaXN0ZXJBbGxUb29scyB9IGZyb20gJy4vdG9vbHMnO1xyXG5pbXBvcnQgeyBsb2cgfSBmcm9tICcuLi9zaGFyZWQvbG9nZ2VyJztcclxuXHJcbmxldCBodHRwU2VydmVyOiBodHRwLlNlcnZlciB8IG51bGwgPSBudWxsO1xyXG5sZXQgd3NTZXJ2ZXI6IFdlYlNvY2tldFNlcnZlciB8IG51bGwgPSBudWxsO1xyXG5cclxuZXhwb3J0IGludGVyZmFjZSBNY3BIb3N0U3RhdHVzIHtcclxuICAgIHJ1bm5pbmc6IGJvb2xlYW47XHJcbiAgICBob3N0OiBzdHJpbmc7XHJcbiAgICBwb3J0OiBudW1iZXI7XHJcbiAgICBhY3RpdmVDb25uZWN0aW9uczogbnVtYmVyO1xyXG4gICAgW2tleTogc3RyaW5nXTogdW5rbm93bjtcclxufVxyXG5cclxubGV0IGFjdGl2ZUNvbm5lY3Rpb25zID0gMDtcclxuXHJcbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzdGFydE1jcEhvc3QoKTogUHJvbWlzZTxNY3BIb3N0U3RhdHVzPiB7XHJcbiAgICBpZiAoaHR0cFNlcnZlcikge1xyXG4gICAgICAgIGxvZygnaW5mbycsICdNQ1Agc3RhcnQgc2tpcHBlZCBiZWNhdXNlIGl0IGlzIGFscmVhZHkgcnVubmluZycpO1xyXG4gICAgICAgIHJldHVybiB7IHJ1bm5pbmc6IHRydWUsIGhvc3Q6IGxvYWRDb25maWcoKS5ob3N0LCBwb3J0OiBsb2FkQ29uZmlnKCkucG9ydCwgYWN0aXZlQ29ubmVjdGlvbnMgfTtcclxuICAgIH1cclxuXHJcbiAgICBjb25zdCBjb25maWcgPSBsb2FkQ29uZmlnKCk7XHJcbiAgICBjb25zdCBicmlkZ2UgPSBuZXcgQ3JlYXRvckJyaWRnZSh7IG9wZXJhdGlvblRpbWVvdXRNczogY29uZmlnLm9wZXJhdGlvblRpbWVvdXRNcyB9KTtcclxuICAgIGNvbnN0IHNlY3VyaXR5ID0gbmV3IFNlY3VyaXR5UG9saWN5KGNvbmZpZyk7XHJcblxyXG4gICAgY29uc3QgeyBNY3BTZXJ2ZXIgfSA9IGF3YWl0IGltcG9ydCgnQG1vZGVsY29udGV4dHByb3RvY29sL3Nkay9zZXJ2ZXIvbWNwLmpzJyk7XHJcbiAgICBjb25zdCB7IFN0cmVhbWFibGVIVFRQU2VydmVyVHJhbnNwb3J0IH0gPSBhd2FpdCBpbXBvcnQoJ0Btb2RlbGNvbnRleHRwcm90b2NvbC9zZGsvc2VydmVyL3N0cmVhbWFibGVIdHRwLmpzJyk7XHJcblxyXG4gICAgY29uc3Qgc2VydmVyID0gbmV3IE1jcFNlcnZlcih7IG5hbWU6ICdjb2Nvcy1jb3BpbG90JywgdmVyc2lvbjogJzAuMS4wJyB9KTtcclxuICAgIHJlZ2lzdGVyQWxsVG9vbHMoc2VydmVyLCBicmlkZ2UsIHNlY3VyaXR5KTtcclxuICAgIGNvbnN0IHRyYW5zcG9ydCA9IG5ldyBTdHJlYW1hYmxlSFRUUFNlcnZlclRyYW5zcG9ydCh7XHJcbiAgICAgICAgc2Vzc2lvbklkR2VuZXJhdG9yOiAoKSA9PiBgc3NlLSR7RGF0ZS5ub3coKX0tJHtNYXRoLnJhbmRvbSgpLnRvU3RyaW5nKDM2KS5zbGljZSgyKX1gLFxyXG4gICAgfSk7XHJcbiAgICBhd2FpdCBzZXJ2ZXIuY29ubmVjdCh0cmFuc3BvcnQpO1xyXG5cclxuICAgIGh0dHBTZXJ2ZXIgPSBodHRwLmNyZWF0ZVNlcnZlcihhc3luYyAocmVxLCByZXMpID0+IHtcclxuICAgICAgICBpZiAoKHJlcS51cmwgPT09ICcvc3NlJyB8fCByZXEudXJsPy5zdGFydHNXaXRoKCcvc3NlPycpKSAmJiAocmVxLm1ldGhvZCA9PT0gJ0dFVCcgfHwgcmVxLm1ldGhvZCA9PT0gJ1BPU1QnKSkge1xyXG4gICAgICAgICAgICBjb25zdCBzZXNzaW9uSWQgPSB0cmFuc3BvcnQuc2Vzc2lvbklkID8/IGBzc2UtJHtEYXRlLm5vdygpfWA7XHJcbiAgICAgICAgICAgIGlmIChyZXEubWV0aG9kID09PSAnR0VUJykgbG9nKCdpbmZvJywgJ1N0cmVhbWFibGUgSFRUUCBzZXNzaW9uIGluaXRpYWxpemVkJywgeyBzZXNzaW9uSWQgfSk7XHJcbiAgICAgICAgICAgIHRyeSB7XHJcbiAgICAgICAgICAgICAgICBhd2FpdCB0cmFuc3BvcnQuaGFuZGxlUmVxdWVzdChyZXEgYXMgYW55LCByZXMpO1xyXG4gICAgICAgICAgICB9IGNhdGNoIChlKSB7XHJcbiAgICAgICAgICAgICAgICBsb2coJ2Vycm9yJywgJ0ZhaWxlZCB0byBoYW5kbGUgTUNQIHJlcXVlc3Q6ICcgKyAoZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpKSk7XHJcbiAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDUwMCk7XHJcbiAgICAgICAgICAgICAgICByZXMuZW5kKCk7XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICAgICAgcmV0dXJuO1xyXG4gICAgICAgIH1cclxuICAgICAgICByZXMud3JpdGVIZWFkKDQwNCk7XHJcbiAgICAgICAgcmVzLmVuZCgpO1xyXG4gICAgfSk7XHJcblxyXG4gICAgd3NTZXJ2ZXIgPSBuZXcgV2ViU29ja2V0U2VydmVyKHsgbm9TZXJ2ZXI6IHRydWUgfSk7XHJcbiAgICBodHRwU2VydmVyLm9uKCd1cGdyYWRlJywgKHJlcSwgc29ja2V0LCBoZWFkKSA9PiB7XHJcbiAgICAgICAgY29uc3QgdXJsID0gbmV3IFVSTChyZXEudXJsID8/ICcnLCBgaHR0cDovLyR7cmVxLmhlYWRlcnMuaG9zdH1gKTtcclxuICAgICAgICBpZiAodXJsLnBhdGhuYW1lID09PSAnL21jcCcpIHtcclxuICAgICAgICAgICAgd3NTZXJ2ZXIhLmhhbmRsZVVwZ3JhZGUocmVxLCBzb2NrZXQsIGhlYWQsICh3cykgPT4ge1xyXG4gICAgICAgICAgICAgICAgd3NTZXJ2ZXIhLmVtaXQoJ2Nvbm5lY3Rpb24nLCB3cywgcmVxKTtcclxuICAgICAgICAgICAgfSk7XHJcbiAgICAgICAgfSBlbHNlIHtcclxuICAgICAgICAgICAgc29ja2V0LmRlc3Ryb3koKTtcclxuICAgICAgICB9XHJcbiAgICB9KTtcclxuXHJcbiAgICB3c1NlcnZlci5vbignY29ubmVjdGlvbicsIGFzeW5jICh3cywgcmVxKSA9PiB7XHJcbiAgICAgICAgY29uc3Qgc2Vzc2lvbklkID0gYHdzLSR7RGF0ZS5ub3coKX0tJHtNYXRoLnJhbmRvbSgpLnRvU3RyaW5nKDM2KS5zbGljZSgyKX1gO1xyXG4gICAgICAgIGFjdGl2ZUNvbm5lY3Rpb25zKys7XHJcbiAgICAgICAgbG9nKCdpbmZvJywgJ01DUCBjbGllbnQgY29ubmVjdGVkJywgeyBzZXNzaW9uSWQgfSk7XHJcbiAgICAgICAgd3Mub24oJ2Nsb3NlJywgKCkgPT4ge1xyXG4gICAgICAgICAgICBhY3RpdmVDb25uZWN0aW9ucy0tO1xyXG4gICAgICAgICAgICBsb2coJ2luZm8nLCAnTUNQIGNsaWVudCBkaXNjb25uZWN0ZWQnLCB7IHNlc3Npb25JZCB9KTtcclxuICAgICAgICB9KTtcclxuICAgICAgICB0cnkge1xyXG4gICAgICAgICAgICBjb25zdCBzZXJ2ZXJJbnN0YW5jZSA9IG5ldyBNY3BTZXJ2ZXIoeyBuYW1lOiAnY29jb3MtY29waWxvdCcsIHZlcnNpb246ICcwLjEuMCcgfSk7XHJcbiAgICAgICAgICAgIHJlZ2lzdGVyQWxsVG9vbHMoc2VydmVySW5zdGFuY2UsIGJyaWRnZSwgc2VjdXJpdHkpO1xyXG4gICAgICAgICAgICBjb25zdCB7IGNyZWF0ZVdzVHJhbnNwb3J0IH0gPSBhd2FpdCBpbXBvcnQoJy4vd3MtdHJhbnNwb3J0LmpzJyk7XHJcbiAgICAgICAgICAgIGNvbnN0IHRyYW5zcG9ydCA9IGNyZWF0ZVdzVHJhbnNwb3J0KHdzKTtcclxuICAgICAgICAgICAgYXdhaXQgc2VydmVySW5zdGFuY2UuY29ubmVjdCh0cmFuc3BvcnQpO1xyXG4gICAgICAgIH0gY2F0Y2ggKGUpIHtcclxuICAgICAgICAgICAgbG9nKCdlcnJvcicsICdGYWlsZWQgdG8gY29ubmVjdCBNQ1AgY2xpZW50OiAnICsgKGUgaW5zdGFuY2VvZiBFcnJvciA/IGUubWVzc2FnZSA6IFN0cmluZyhlKSkpO1xyXG4gICAgICAgICAgICB3cy5jbG9zZSgpO1xyXG4gICAgICAgIH1cclxuICAgIH0pO1xyXG5cclxuICAgIGF3YWl0IG5ldyBQcm9taXNlPHZvaWQ+KChyZXNvbHZlLCByZWplY3QpID0+IHtcclxuICAgICAgICBodHRwU2VydmVyIS5saXN0ZW4oY29uZmlnLnBvcnQsIGNvbmZpZy5ob3N0LCAoKSA9PiByZXNvbHZlKCkpO1xyXG4gICAgICAgIGh0dHBTZXJ2ZXIhLm9uKCdlcnJvcicsIHJlamVjdCk7XHJcbiAgICB9KTtcclxuXHJcbiAgICBsZXQgc3NlSGludCA9ICcnO1xyXG4gICAgdHJ5IHtcclxuICAgICAgICBjb25zdCB7IFN0cmVhbWFibGVIVFRQU2VydmVyVHJhbnNwb3J0IH0gPSBhd2FpdCBpbXBvcnQoJ0Btb2RlbGNvbnRleHRwcm90b2NvbC9zZGsvc2VydmVyL3N0cmVhbWFibGVIdHRwLmpzJyk7XHJcbiAgICAgICAgaWYgKFN0cmVhbWFibGVIVFRQU2VydmVyVHJhbnNwb3J0KSBzc2VIaW50ID0gJyBhbmQgaHR0cDovLycgKyBjb25maWcuaG9zdCArICc6JyArIGNvbmZpZy5wb3J0ICsgJy9zc2UnO1xyXG4gICAgfSBjYXRjaCAoXykge31cclxuICAgIGxvZygnaW5mbycsIGBNQ1AgaG9zdCBzdGFydGVkIGF0IHdzOi8vJHtjb25maWcuaG9zdH06JHtjb25maWcucG9ydH0vbWNwJHtzc2VIaW50fWApO1xyXG5cclxuICAgIHRyeSB7XHJcbiAgICAgICAgY29uc3QgaGVhbHRoID0gYXdhaXQgYnJpZGdlLmhlYWx0aCgpO1xyXG4gICAgICAgIGlmIChoZWFsdGguZWRpdG9yQXBpUmVhZHkpIGxvZygnaW5mbycsICdTdGFydHVwIGNoZWNrOiBFZGl0b3IgQVBJIGlzIHJlYWR5Jyk7XHJcbiAgICB9IGNhdGNoIChfKSB7fVxyXG5cclxuICAgIHJldHVybiB7IHJ1bm5pbmc6IHRydWUsIGhvc3Q6IGNvbmZpZy5ob3N0LCBwb3J0OiBjb25maWcucG9ydCwgYWN0aXZlQ29ubmVjdGlvbnMgfTtcclxufVxyXG5cclxuZXhwb3J0IGZ1bmN0aW9uIHN0b3BNY3BIb3N0KCk6IHZvaWQge1xyXG4gICAgaWYgKHdzU2VydmVyKSB7XHJcbiAgICAgICAgd3NTZXJ2ZXIuY2xvc2UoKTtcclxuICAgICAgICB3c1NlcnZlciA9IG51bGw7XHJcbiAgICB9XHJcbiAgICBpZiAoaHR0cFNlcnZlcikge1xyXG4gICAgICAgIGh0dHBTZXJ2ZXIuY2xvc2UoKTtcclxuICAgICAgICBodHRwU2VydmVyID0gbnVsbDtcclxuICAgIH1cclxuICAgIGxvZygnaW5mbycsICdNQ1AgaG9zdCBzdG9wcGVkJyk7XHJcbn1cclxuXHJcbmV4cG9ydCBmdW5jdGlvbiBnZXRNY3BIb3N0U3RhdHVzKCk6IE1jcEhvc3RTdGF0dXMge1xyXG4gICAgY29uc3QgY29uZmlnID0gbG9hZENvbmZpZygpO1xyXG4gICAgcmV0dXJuIHtcclxuICAgICAgICBydW5uaW5nOiAhIWh0dHBTZXJ2ZXIsXHJcbiAgICAgICAgaG9zdDogY29uZmlnLmhvc3QsXHJcbiAgICAgICAgcG9ydDogY29uZmlnLnBvcnQsXHJcbiAgICAgICAgYWN0aXZlQ29ubmVjdGlvbnMsXHJcbiAgICB9O1xyXG59XHJcbiJdfQ==