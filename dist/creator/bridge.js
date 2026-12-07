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
Object.defineProperty(exports, "__esModule", { value: true });
exports.CreatorBridge = void 0;
const errors_1 = require("../shared/errors");
class CreatorBridge {
    constructor(options = {}) {
        var _a;
        this.operationTimeoutMs = (_a = options.operationTimeoutMs) !== null && _a !== void 0 ? _a : 0;
    }
    async health() {
        return {
            editorApiReady: typeof Editor !== 'undefined' && !!Editor.Message,
        };
    }
    async getSceneTree() {
        return this.request('scene', 'query-node-tree');
    }
    async findNode(path) {
        return this.request('scene', 'query-node-by-path', path);
    }
    async createNode(parentPath, nodeName) {
        return this.request('scene', 'create-node', { parent: parentPath, name: nodeName });
    }
    async updateNode(path, patch) {
        return this.request('scene', 'update-node', { path, patch });
    }
    async deleteNode(path) {
        return this.request('scene', 'delete-node', path);
    }
    async queryAsset(query) {
        return this.request('asset-db', 'query-asset', query);
    }
    async importAsset(path) {
        return this.request('asset-db', 'import-asset', path);
    }
    async reimportAsset(uuid) {
        return this.request('asset-db', 'reimport-asset', uuid);
    }
    async openAsset(uuid) {
        return this.request('asset-db', 'open-asset', uuid);
    }
    async generateComponentScript(targetPath, className) {
        const script = [
            "import { _decorator, Component } from 'cc';",
            'const { ccclass } = _decorator;',
            '',
            `@ccclass('${className}')`,
            `export class ${className} extends Component {`,
            '    start() {}',
            '    update(_deltaTime: number) {}',
            '}',
            '',
        ].join('\n');
        return this.request('asset-db', 'create-script', { targetPath, script });
    }
    async request(channel, method, ...args) {
        if (typeof Editor === 'undefined' || !Editor.Message) {
            throw new errors_1.CmcpError(errors_1.ErrorCode.Internal, 'Cocos Editor API is unavailable');
        }
        const { withTimeout } = await Promise.resolve().then(() => __importStar(require('../shared/timeout')));
        const promise = Editor.Message.request(channel, method, ...args);
        const wrapped = this.operationTimeoutMs > 0
            ? withTimeout(Promise.resolve(promise), this.operationTimeoutMs)
            : Promise.resolve(promise);
        try {
            return await wrapped;
        }
        catch (error) {
            if (error instanceof errors_1.CmcpError) {
                throw error;
            }
            throw new errors_1.CmcpError(errors_1.ErrorCode.Internal, `Creator API call failed: ${channel}.${method}`, error);
        }
    }
}
exports.CreatorBridge = CreatorBridge;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYnJpZGdlLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc291cmNlL2NyZWF0b3IvYnJpZGdlLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUEsNkNBQXdEO0FBb0J4RCxNQUFhLGFBQWE7SUFHdEIsWUFBWSxVQUFnQyxFQUFFOztRQUMxQyxJQUFJLENBQUMsa0JBQWtCLEdBQUcsTUFBQSxPQUFPLENBQUMsa0JBQWtCLG1DQUFJLENBQUMsQ0FBQztJQUM5RCxDQUFDO0lBRUQsS0FBSyxDQUFDLE1BQU07UUFDUixPQUFPO1lBQ0gsY0FBYyxFQUFFLE9BQU8sTUFBTSxLQUFLLFdBQVcsSUFBSSxDQUFDLENBQUMsTUFBTSxDQUFDLE9BQU87U0FDcEUsQ0FBQztJQUNOLENBQUM7SUFFRCxLQUFLLENBQUMsWUFBWTtRQUNkLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEVBQUUsaUJBQWlCLENBQUMsQ0FBQztJQUNwRCxDQUFDO0lBRUQsS0FBSyxDQUFDLFFBQVEsQ0FBQyxJQUFZO1FBQ3ZCLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEVBQUUsb0JBQW9CLEVBQUUsSUFBSSxDQUFDLENBQUM7SUFDN0QsQ0FBQztJQUVELEtBQUssQ0FBQyxVQUFVLENBQUMsVUFBa0IsRUFBRSxRQUFnQjtRQUNqRCxPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLGFBQWEsRUFBRSxFQUFFLE1BQU0sRUFBRSxVQUFVLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxDQUFDLENBQUM7SUFDeEYsQ0FBQztJQUVELEtBQUssQ0FBQyxVQUFVLENBQUMsSUFBWSxFQUFFLEtBQWdCO1FBQzNDLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEVBQUUsYUFBYSxFQUFFLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxDQUFDLENBQUM7SUFDakUsQ0FBQztJQUVELEtBQUssQ0FBQyxVQUFVLENBQUMsSUFBWTtRQUN6QixPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLGFBQWEsRUFBRSxJQUFJLENBQUMsQ0FBQztJQUN0RCxDQUFDO0lBRUQsS0FBSyxDQUFDLFVBQVUsQ0FBQyxLQUF1QztRQUNwRCxPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLGFBQWEsRUFBRSxLQUFLLENBQUMsQ0FBQztJQUMxRCxDQUFDO0lBRUQsS0FBSyxDQUFDLFdBQVcsQ0FBQyxJQUFZO1FBQzFCLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxVQUFVLEVBQUUsY0FBYyxFQUFFLElBQUksQ0FBQyxDQUFDO0lBQzFELENBQUM7SUFFRCxLQUFLLENBQUMsYUFBYSxDQUFDLElBQVk7UUFDNUIsT0FBTyxJQUFJLENBQUMsT0FBTyxDQUFDLFVBQVUsRUFBRSxnQkFBZ0IsRUFBRSxJQUFJLENBQUMsQ0FBQztJQUM1RCxDQUFDO0lBRUQsS0FBSyxDQUFDLFNBQVMsQ0FBQyxJQUFZO1FBQ3hCLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxVQUFVLEVBQUUsWUFBWSxFQUFFLElBQUksQ0FBQyxDQUFDO0lBQ3hELENBQUM7SUFFRCxLQUFLLENBQUMsdUJBQXVCLENBQUMsVUFBa0IsRUFBRSxTQUFpQjtRQUMvRCxNQUFNLE1BQU0sR0FBRztZQUNYLDZDQUE2QztZQUM3QyxpQ0FBaUM7WUFDakMsRUFBRTtZQUNGLGFBQWEsU0FBUyxJQUFJO1lBQzFCLGdCQUFnQixTQUFTLHNCQUFzQjtZQUMvQyxnQkFBZ0I7WUFDaEIsbUNBQW1DO1lBQ25DLEdBQUc7WUFDSCxFQUFFO1NBQ0wsQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDYixPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLGVBQWUsRUFBRSxFQUFFLFVBQVUsRUFBRSxNQUFNLEVBQUUsQ0FBQyxDQUFDO0lBQzdFLENBQUM7SUFFTyxLQUFLLENBQUMsT0FBTyxDQUFDLE9BQWUsRUFBRSxNQUFjLEVBQUUsR0FBRyxJQUFlO1FBQ3JFLElBQUksT0FBTyxNQUFNLEtBQUssV0FBVyxJQUFJLENBQUMsTUFBTSxDQUFDLE9BQU8sRUFBRSxDQUFDO1lBQ25ELE1BQU0sSUFBSSxrQkFBUyxDQUFDLGtCQUFTLENBQUMsUUFBUSxFQUFFLGlDQUFpQyxDQUFDLENBQUM7UUFDL0UsQ0FBQztRQUNELE1BQU0sRUFBRSxXQUFXLEVBQUUsR0FBRyx3REFBYSxtQkFBbUIsR0FBQyxDQUFDO1FBQzFELE1BQU0sT0FBTyxHQUFHLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLE9BQU8sRUFBRSxNQUFNLEVBQUUsR0FBRyxJQUFJLENBQUMsQ0FBQztRQUNqRSxNQUFNLE9BQU8sR0FDVCxJQUFJLENBQUMsa0JBQWtCLEdBQUcsQ0FBQztZQUN2QixDQUFDLENBQUMsV0FBVyxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLEVBQUUsSUFBSSxDQUFDLGtCQUFrQixDQUFDO1lBQ2hFLENBQUMsQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQyxDQUFDO1FBQ25DLElBQUksQ0FBQztZQUNELE9BQU8sTUFBTSxPQUFPLENBQUM7UUFDekIsQ0FBQztRQUFDLE9BQU8sS0FBSyxFQUFFLENBQUM7WUFDYixJQUFJLEtBQUssWUFBWSxrQkFBUyxFQUFFLENBQUM7Z0JBQzdCLE1BQU0sS0FBSyxDQUFDO1lBQ2hCLENBQUM7WUFDRCxNQUFNLElBQUksa0JBQVMsQ0FBQyxrQkFBUyxDQUFDLFFBQVEsRUFBRSw0QkFBNEIsT0FBTyxJQUFJLE1BQU0sRUFBRSxFQUFFLEtBQUssQ0FBQyxDQUFDO1FBQ3BHLENBQUM7SUFDTCxDQUFDO0NBQ0o7QUFuRkQsc0NBbUZDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgQ21jcEVycm9yLCBFcnJvckNvZGUgfSBmcm9tICcuLi9zaGFyZWQvZXJyb3JzJztcblxuaW50ZXJmYWNlIENyZWF0b3JNZXNzYWdlQXBpIHtcbiAgICByZXF1ZXN0KGNoYW5uZWw6IHN0cmluZywgbWV0aG9kOiBzdHJpbmcsIC4uLmFyZ3M6IHVua25vd25bXSk6IFByb21pc2U8dW5rbm93bj47XG59XG5cbmludGVyZmFjZSBFZGl0b3JMaWtlIHtcbiAgICBNZXNzYWdlPzogQ3JlYXRvck1lc3NhZ2VBcGk7XG59XG5cbmRlY2xhcmUgY29uc3QgRWRpdG9yOiBFZGl0b3JMaWtlO1xuXG5leHBvcnQgaW50ZXJmYWNlIE5vZGVQYXRjaCB7XG4gICAgW2tleTogc3RyaW5nXTogdW5rbm93bjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBDcmVhdG9yQnJpZGdlT3B0aW9ucyB7XG4gICAgb3BlcmF0aW9uVGltZW91dE1zPzogbnVtYmVyO1xufVxuXG5leHBvcnQgY2xhc3MgQ3JlYXRvckJyaWRnZSB7XG4gICAgcHJpdmF0ZSByZWFkb25seSBvcGVyYXRpb25UaW1lb3V0TXM6IG51bWJlcjtcblxuICAgIGNvbnN0cnVjdG9yKG9wdGlvbnM6IENyZWF0b3JCcmlkZ2VPcHRpb25zID0ge30pIHtcbiAgICAgICAgdGhpcy5vcGVyYXRpb25UaW1lb3V0TXMgPSBvcHRpb25zLm9wZXJhdGlvblRpbWVvdXRNcyA/PyAwO1xuICAgIH1cblxuICAgIGFzeW5jIGhlYWx0aCgpOiBQcm9taXNlPHsgZWRpdG9yQXBpUmVhZHk6IGJvb2xlYW4gfT4ge1xuICAgICAgICByZXR1cm4ge1xuICAgICAgICAgICAgZWRpdG9yQXBpUmVhZHk6IHR5cGVvZiBFZGl0b3IgIT09ICd1bmRlZmluZWQnICYmICEhRWRpdG9yLk1lc3NhZ2UsXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgYXN5bmMgZ2V0U2NlbmVUcmVlKCk6IFByb21pc2U8dW5rbm93bj4ge1xuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdzY2VuZScsICdxdWVyeS1ub2RlLXRyZWUnKTtcbiAgICB9XG5cbiAgICBhc3luYyBmaW5kTm9kZShwYXRoOiBzdHJpbmcpOiBQcm9taXNlPHVua25vd24+IHtcbiAgICAgICAgcmV0dXJuIHRoaXMucmVxdWVzdCgnc2NlbmUnLCAncXVlcnktbm9kZS1ieS1wYXRoJywgcGF0aCk7XG4gICAgfVxuXG4gICAgYXN5bmMgY3JlYXRlTm9kZShwYXJlbnRQYXRoOiBzdHJpbmcsIG5vZGVOYW1lOiBzdHJpbmcpOiBQcm9taXNlPHVua25vd24+IHtcbiAgICAgICAgcmV0dXJuIHRoaXMucmVxdWVzdCgnc2NlbmUnLCAnY3JlYXRlLW5vZGUnLCB7IHBhcmVudDogcGFyZW50UGF0aCwgbmFtZTogbm9kZU5hbWUgfSk7XG4gICAgfVxuXG4gICAgYXN5bmMgdXBkYXRlTm9kZShwYXRoOiBzdHJpbmcsIHBhdGNoOiBOb2RlUGF0Y2gpOiBQcm9taXNlPHVua25vd24+IHtcbiAgICAgICAgcmV0dXJuIHRoaXMucmVxdWVzdCgnc2NlbmUnLCAndXBkYXRlLW5vZGUnLCB7IHBhdGgsIHBhdGNoIH0pO1xuICAgIH1cblxuICAgIGFzeW5jIGRlbGV0ZU5vZGUocGF0aDogc3RyaW5nKTogUHJvbWlzZTx1bmtub3duPiB7XG4gICAgICAgIHJldHVybiB0aGlzLnJlcXVlc3QoJ3NjZW5lJywgJ2RlbGV0ZS1ub2RlJywgcGF0aCk7XG4gICAgfVxuXG4gICAgYXN5bmMgcXVlcnlBc3NldChxdWVyeTogeyB1dWlkPzogc3RyaW5nOyBwYXRoPzogc3RyaW5nIH0pOiBQcm9taXNlPHVua25vd24+IHtcbiAgICAgICAgcmV0dXJuIHRoaXMucmVxdWVzdCgnYXNzZXQtZGInLCAncXVlcnktYXNzZXQnLCBxdWVyeSk7XG4gICAgfVxuXG4gICAgYXN5bmMgaW1wb3J0QXNzZXQocGF0aDogc3RyaW5nKTogUHJvbWlzZTx1bmtub3duPiB7XG4gICAgICAgIHJldHVybiB0aGlzLnJlcXVlc3QoJ2Fzc2V0LWRiJywgJ2ltcG9ydC1hc3NldCcsIHBhdGgpO1xuICAgIH1cblxuICAgIGFzeW5jIHJlaW1wb3J0QXNzZXQodXVpZDogc3RyaW5nKTogUHJvbWlzZTx1bmtub3duPiB7XG4gICAgICAgIHJldHVybiB0aGlzLnJlcXVlc3QoJ2Fzc2V0LWRiJywgJ3JlaW1wb3J0LWFzc2V0JywgdXVpZCk7XG4gICAgfVxuXG4gICAgYXN5bmMgb3BlbkFzc2V0KHV1aWQ6IHN0cmluZyk6IFByb21pc2U8dW5rbm93bj4ge1xuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdhc3NldC1kYicsICdvcGVuLWFzc2V0JywgdXVpZCk7XG4gICAgfVxuXG4gICAgYXN5bmMgZ2VuZXJhdGVDb21wb25lbnRTY3JpcHQodGFyZ2V0UGF0aDogc3RyaW5nLCBjbGFzc05hbWU6IHN0cmluZyk6IFByb21pc2U8dW5rbm93bj4ge1xuICAgICAgICBjb25zdCBzY3JpcHQgPSBbXG4gICAgICAgICAgICBcImltcG9ydCB7IF9kZWNvcmF0b3IsIENvbXBvbmVudCB9IGZyb20gJ2NjJztcIixcbiAgICAgICAgICAgICdjb25zdCB7IGNjY2xhc3MgfSA9IF9kZWNvcmF0b3I7JyxcbiAgICAgICAgICAgICcnLFxuICAgICAgICAgICAgYEBjY2NsYXNzKCcke2NsYXNzTmFtZX0nKWAsXG4gICAgICAgICAgICBgZXhwb3J0IGNsYXNzICR7Y2xhc3NOYW1lfSBleHRlbmRzIENvbXBvbmVudCB7YCxcbiAgICAgICAgICAgICcgICAgc3RhcnQoKSB7fScsXG4gICAgICAgICAgICAnICAgIHVwZGF0ZShfZGVsdGFUaW1lOiBudW1iZXIpIHt9JyxcbiAgICAgICAgICAgICd9JyxcbiAgICAgICAgICAgICcnLFxuICAgICAgICBdLmpvaW4oJ1xcbicpO1xuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdhc3NldC1kYicsICdjcmVhdGUtc2NyaXB0JywgeyB0YXJnZXRQYXRoLCBzY3JpcHQgfSk7XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBhc3luYyByZXF1ZXN0KGNoYW5uZWw6IHN0cmluZywgbWV0aG9kOiBzdHJpbmcsIC4uLmFyZ3M6IHVua25vd25bXSk6IFByb21pc2U8dW5rbm93bj4ge1xuICAgICAgICBpZiAodHlwZW9mIEVkaXRvciA9PT0gJ3VuZGVmaW5lZCcgfHwgIUVkaXRvci5NZXNzYWdlKSB7XG4gICAgICAgICAgICB0aHJvdyBuZXcgQ21jcEVycm9yKEVycm9yQ29kZS5JbnRlcm5hbCwgJ0NvY29zIEVkaXRvciBBUEkgaXMgdW5hdmFpbGFibGUnKTtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCB7IHdpdGhUaW1lb3V0IH0gPSBhd2FpdCBpbXBvcnQoJy4uL3NoYXJlZC90aW1lb3V0Jyk7XG4gICAgICAgIGNvbnN0IHByb21pc2UgPSBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KGNoYW5uZWwsIG1ldGhvZCwgLi4uYXJncyk7XG4gICAgICAgIGNvbnN0IHdyYXBwZWQgPVxuICAgICAgICAgICAgdGhpcy5vcGVyYXRpb25UaW1lb3V0TXMgPiAwXG4gICAgICAgICAgICAgICAgPyB3aXRoVGltZW91dChQcm9taXNlLnJlc29sdmUocHJvbWlzZSksIHRoaXMub3BlcmF0aW9uVGltZW91dE1zKVxuICAgICAgICAgICAgICAgIDogUHJvbWlzZS5yZXNvbHZlKHByb21pc2UpO1xuICAgICAgICB0cnkge1xuICAgICAgICAgICAgcmV0dXJuIGF3YWl0IHdyYXBwZWQ7XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBpZiAoZXJyb3IgaW5zdGFuY2VvZiBDbWNwRXJyb3IpIHtcbiAgICAgICAgICAgICAgICB0aHJvdyBlcnJvcjtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHRocm93IG5ldyBDbWNwRXJyb3IoRXJyb3JDb2RlLkludGVybmFsLCBgQ3JlYXRvciBBUEkgY2FsbCBmYWlsZWQ6ICR7Y2hhbm5lbH0uJHttZXRob2R9YCwgZXJyb3IpO1xuICAgICAgICB9XG4gICAgfVxufVxuIl19