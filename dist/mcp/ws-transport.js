"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWsTransport = createWsTransport;
/**
 * WebSocket transport implementing the MCP Transport interface.
 * Server sets onmessage when connect() is called; we invoke it when we receive a message.
 */
function createWsTransport(ws) {
    const transport = {
        sessionId: `ws-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        onclose: undefined,
        onerror: undefined,
        onmessage: undefined,
        async start() {
            ws.on('message', (data) => {
                var _a, _b;
                try {
                    const text = data.toString();
                    const message = JSON.parse(text);
                    (_a = transport.onmessage) === null || _a === void 0 ? void 0 : _a.call(transport, message);
                }
                catch (e) {
                    (_b = transport.onerror) === null || _b === void 0 ? void 0 : _b.call(transport, e instanceof Error ? e : new Error(String(e)));
                }
            });
            ws.on('close', () => {
                var _a;
                (_a = transport.onclose) === null || _a === void 0 ? void 0 : _a.call(transport);
            });
            ws.on('error', (err) => {
                var _a;
                (_a = transport.onerror) === null || _a === void 0 ? void 0 : _a.call(transport, err);
            });
        },
        async send(message) {
            if (ws.readyState !== 1)
                return;
            const text = JSON.stringify(message);
            ws.send(text);
        },
        async close() {
            var _a;
            ws.close();
            (_a = transport.onclose) === null || _a === void 0 ? void 0 : _a.call(transport);
        },
    };
    return transport;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoid3MtdHJhbnNwb3J0LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc291cmNlL21jcC93cy10cmFuc3BvcnQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFPQSw4Q0E4Q0M7QUFsREQ7OztHQUdHO0FBQ0gsU0FBZ0IsaUJBQWlCLENBQUMsRUFBYTtJQVMzQyxNQUFNLFNBQVMsR0FBRztRQUNkLFNBQVMsRUFBRSxNQUFNLElBQUksQ0FBQyxHQUFHLEVBQUUsSUFBSSxJQUFJLENBQUMsTUFBTSxFQUFFLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsRUFBRTtRQUNwRSxPQUFPLEVBQUUsU0FBcUM7UUFDOUMsT0FBTyxFQUFFLFNBQWlEO1FBQzFELFNBQVMsRUFBRSxTQUE0RDtRQUV2RSxLQUFLLENBQUMsS0FBSztZQUNQLEVBQUUsQ0FBQyxFQUFFLENBQUMsU0FBUyxFQUFFLENBQUMsSUFBSSxFQUFFLEVBQUU7O2dCQUN0QixJQUFJLENBQUM7b0JBQ0QsTUFBTSxJQUFJLEdBQUcsSUFBSSxDQUFDLFFBQVEsRUFBRSxDQUFDO29CQUM3QixNQUFNLE9BQU8sR0FBRyxJQUFJLENBQUMsS0FBSyxDQUFDLElBQUksQ0FBbUIsQ0FBQztvQkFDbkQsTUFBQSxTQUFTLENBQUMsU0FBUywwREFBRyxPQUFPLENBQUMsQ0FBQztnQkFDbkMsQ0FBQztnQkFBQyxPQUFPLENBQUMsRUFBRSxDQUFDO29CQUNULE1BQUEsU0FBUyxDQUFDLE9BQU8sMERBQUcsQ0FBQyxZQUFZLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxJQUFJLEtBQUssQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO2dCQUN2RSxDQUFDO1lBQ0wsQ0FBQyxDQUFDLENBQUM7WUFDSCxFQUFFLENBQUMsRUFBRSxDQUFDLE9BQU8sRUFBRSxHQUFHLEVBQUU7O2dCQUNoQixNQUFBLFNBQVMsQ0FBQyxPQUFPLHlEQUFJLENBQUM7WUFDMUIsQ0FBQyxDQUFDLENBQUM7WUFDSCxFQUFFLENBQUMsRUFBRSxDQUFDLE9BQU8sRUFBRSxDQUFDLEdBQUcsRUFBRSxFQUFFOztnQkFDbkIsTUFBQSxTQUFTLENBQUMsT0FBTywwREFBRyxHQUFHLENBQUMsQ0FBQztZQUM3QixDQUFDLENBQUMsQ0FBQztRQUNQLENBQUM7UUFFRCxLQUFLLENBQUMsSUFBSSxDQUFDLE9BQXVCO1lBQzlCLElBQUksRUFBRSxDQUFDLFVBQVUsS0FBSyxDQUFDO2dCQUFFLE9BQU87WUFDaEMsTUFBTSxJQUFJLEdBQUcsSUFBSSxDQUFDLFNBQVMsQ0FBQyxPQUFPLENBQUMsQ0FBQztZQUNyQyxFQUFFLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxDQUFDO1FBQ2xCLENBQUM7UUFFRCxLQUFLLENBQUMsS0FBSzs7WUFDUCxFQUFFLENBQUMsS0FBSyxFQUFFLENBQUM7WUFDWCxNQUFBLFNBQVMsQ0FBQyxPQUFPLHlEQUFJLENBQUM7UUFDMUIsQ0FBQztLQUNKLENBQUM7SUFFRixPQUFPLFNBQVMsQ0FBQztBQUNyQixDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHR5cGUgeyBXZWJTb2NrZXQgfSBmcm9tICd3cyc7XHJcbmltcG9ydCB0eXBlIHsgSlNPTlJQQ01lc3NhZ2UgfSBmcm9tICdAbW9kZWxjb250ZXh0cHJvdG9jb2wvc2RrL3R5cGVzLmpzJztcclxuXHJcbi8qKlxyXG4gKiBXZWJTb2NrZXQgdHJhbnNwb3J0IGltcGxlbWVudGluZyB0aGUgTUNQIFRyYW5zcG9ydCBpbnRlcmZhY2UuXHJcbiAqIFNlcnZlciBzZXRzIG9ubWVzc2FnZSB3aGVuIGNvbm5lY3QoKSBpcyBjYWxsZWQ7IHdlIGludm9rZSBpdCB3aGVuIHdlIHJlY2VpdmUgYSBtZXNzYWdlLlxyXG4gKi9cclxuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZVdzVHJhbnNwb3J0KHdzOiBXZWJTb2NrZXQpOiB7XHJcbiAgICBzdGFydCgpOiBQcm9taXNlPHZvaWQ+O1xyXG4gICAgc2VuZChtZXNzYWdlOiBKU09OUlBDTWVzc2FnZSk6IFByb21pc2U8dm9pZD47XHJcbiAgICBjbG9zZSgpOiBQcm9taXNlPHZvaWQ+O1xyXG4gICAgb25jbG9zZT86ICgpID0+IHZvaWQ7XHJcbiAgICBvbmVycm9yPzogKGVycm9yOiBFcnJvcikgPT4gdm9pZDtcclxuICAgIG9ubWVzc2FnZT86IChtZXNzYWdlOiBKU09OUlBDTWVzc2FnZSkgPT4gdm9pZDtcclxuICAgIHNlc3Npb25JZD86IHN0cmluZztcclxufSB7XHJcbiAgICBjb25zdCB0cmFuc3BvcnQgPSB7XHJcbiAgICAgICAgc2Vzc2lvbklkOiBgd3MtJHtEYXRlLm5vdygpfS0ke01hdGgucmFuZG9tKCkudG9TdHJpbmcoMzYpLnNsaWNlKDIpfWAsXHJcbiAgICAgICAgb25jbG9zZTogdW5kZWZpbmVkIGFzICgoKSA9PiB2b2lkKSB8IHVuZGVmaW5lZCxcclxuICAgICAgICBvbmVycm9yOiB1bmRlZmluZWQgYXMgKChlcnJvcjogRXJyb3IpID0+IHZvaWQpIHwgdW5kZWZpbmVkLFxyXG4gICAgICAgIG9ubWVzc2FnZTogdW5kZWZpbmVkIGFzICgobWVzc2FnZTogSlNPTlJQQ01lc3NhZ2UpID0+IHZvaWQpIHwgdW5kZWZpbmVkLFxyXG5cclxuICAgICAgICBhc3luYyBzdGFydCgpOiBQcm9taXNlPHZvaWQ+IHtcclxuICAgICAgICAgICAgd3Mub24oJ21lc3NhZ2UnLCAoZGF0YSkgPT4ge1xyXG4gICAgICAgICAgICAgICAgdHJ5IHtcclxuICAgICAgICAgICAgICAgICAgICBjb25zdCB0ZXh0ID0gZGF0YS50b1N0cmluZygpO1xyXG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IG1lc3NhZ2UgPSBKU09OLnBhcnNlKHRleHQpIGFzIEpTT05SUENNZXNzYWdlO1xyXG4gICAgICAgICAgICAgICAgICAgIHRyYW5zcG9ydC5vbm1lc3NhZ2U/LihtZXNzYWdlKTtcclxuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGUpIHtcclxuICAgICAgICAgICAgICAgICAgICB0cmFuc3BvcnQub25lcnJvcj8uKGUgaW5zdGFuY2VvZiBFcnJvciA/IGUgOiBuZXcgRXJyb3IoU3RyaW5nKGUpKSk7XHJcbiAgICAgICAgICAgICAgICB9XHJcbiAgICAgICAgICAgIH0pO1xyXG4gICAgICAgICAgICB3cy5vbignY2xvc2UnLCAoKSA9PiB7XHJcbiAgICAgICAgICAgICAgICB0cmFuc3BvcnQub25jbG9zZT8uKCk7XHJcbiAgICAgICAgICAgIH0pO1xyXG4gICAgICAgICAgICB3cy5vbignZXJyb3InLCAoZXJyKSA9PiB7XHJcbiAgICAgICAgICAgICAgICB0cmFuc3BvcnQub25lcnJvcj8uKGVycik7XHJcbiAgICAgICAgICAgIH0pO1xyXG4gICAgICAgIH0sXHJcblxyXG4gICAgICAgIGFzeW5jIHNlbmQobWVzc2FnZTogSlNPTlJQQ01lc3NhZ2UpOiBQcm9taXNlPHZvaWQ+IHtcclxuICAgICAgICAgICAgaWYgKHdzLnJlYWR5U3RhdGUgIT09IDEpIHJldHVybjtcclxuICAgICAgICAgICAgY29uc3QgdGV4dCA9IEpTT04uc3RyaW5naWZ5KG1lc3NhZ2UpO1xyXG4gICAgICAgICAgICB3cy5zZW5kKHRleHQpO1xyXG4gICAgICAgIH0sXHJcblxyXG4gICAgICAgIGFzeW5jIGNsb3NlKCk6IFByb21pc2U8dm9pZD4ge1xyXG4gICAgICAgICAgICB3cy5jbG9zZSgpO1xyXG4gICAgICAgICAgICB0cmFuc3BvcnQub25jbG9zZT8uKCk7XHJcbiAgICAgICAgfSxcclxuICAgIH07XHJcblxyXG4gICAgcmV0dXJuIHRyYW5zcG9ydDtcclxufVxyXG4iXX0=