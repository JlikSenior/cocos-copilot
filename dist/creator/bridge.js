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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYnJpZGdlLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc291cmNlL2NyZWF0b3IvYnJpZGdlLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUEsNkNBQXdEO0FBb0J4RCxNQUFhLGFBQWE7SUFHdEIsWUFBWSxVQUFnQyxFQUFFOztRQUMxQyxJQUFJLENBQUMsa0JBQWtCLEdBQUcsTUFBQSxPQUFPLENBQUMsa0JBQWtCLG1DQUFJLENBQUMsQ0FBQztJQUM5RCxDQUFDO0lBRUQsS0FBSyxDQUFDLE1BQU07UUFDUixPQUFPO1lBQ0gsY0FBYyxFQUFFLE9BQU8sTUFBTSxLQUFLLFdBQVcsSUFBSSxDQUFDLENBQUMsTUFBTSxDQUFDLE9BQU87U0FDcEUsQ0FBQztJQUNOLENBQUM7SUFFRCxLQUFLLENBQUMsWUFBWTtRQUNkLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEVBQUUsaUJBQWlCLENBQUMsQ0FBQztJQUNwRCxDQUFDO0lBRUQsS0FBSyxDQUFDLFFBQVEsQ0FBQyxJQUFZO1FBQ3ZCLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEVBQUUsb0JBQW9CLEVBQUUsSUFBSSxDQUFDLENBQUM7SUFDN0QsQ0FBQztJQUVELEtBQUssQ0FBQyxVQUFVLENBQUMsVUFBa0IsRUFBRSxRQUFnQjtRQUNqRCxPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLGFBQWEsRUFBRSxFQUFFLE1BQU0sRUFBRSxVQUFVLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxDQUFDLENBQUM7SUFDeEYsQ0FBQztJQUVELEtBQUssQ0FBQyxVQUFVLENBQUMsSUFBWSxFQUFFLEtBQWdCO1FBQzNDLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEVBQUUsYUFBYSxFQUFFLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxDQUFDLENBQUM7SUFDakUsQ0FBQztJQUVELEtBQUssQ0FBQyxVQUFVLENBQUMsSUFBWTtRQUN6QixPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLGFBQWEsRUFBRSxJQUFJLENBQUMsQ0FBQztJQUN0RCxDQUFDO0lBRUQsS0FBSyxDQUFDLFVBQVUsQ0FBQyxLQUF1QztRQUNwRCxPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLGFBQWEsRUFBRSxLQUFLLENBQUMsQ0FBQztJQUMxRCxDQUFDO0lBRUQsS0FBSyxDQUFDLFdBQVcsQ0FBQyxJQUFZO1FBQzFCLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxVQUFVLEVBQUUsY0FBYyxFQUFFLElBQUksQ0FBQyxDQUFDO0lBQzFELENBQUM7SUFFRCxLQUFLLENBQUMsYUFBYSxDQUFDLElBQVk7UUFDNUIsT0FBTyxJQUFJLENBQUMsT0FBTyxDQUFDLFVBQVUsRUFBRSxnQkFBZ0IsRUFBRSxJQUFJLENBQUMsQ0FBQztJQUM1RCxDQUFDO0lBRUQsS0FBSyxDQUFDLFNBQVMsQ0FBQyxJQUFZO1FBQ3hCLE9BQU8sSUFBSSxDQUFDLE9BQU8sQ0FBQyxVQUFVLEVBQUUsWUFBWSxFQUFFLElBQUksQ0FBQyxDQUFDO0lBQ3hELENBQUM7SUFFRCxLQUFLLENBQUMsdUJBQXVCLENBQUMsVUFBa0IsRUFBRSxTQUFpQjtRQUMvRCxNQUFNLE1BQU0sR0FBRztZQUNYLDZDQUE2QztZQUM3QyxpQ0FBaUM7WUFDakMsRUFBRTtZQUNGLGFBQWEsU0FBUyxJQUFJO1lBQzFCLGdCQUFnQixTQUFTLHNCQUFzQjtZQUMvQyxnQkFBZ0I7WUFDaEIsbUNBQW1DO1lBQ25DLEdBQUc7WUFDSCxFQUFFO1NBQ0wsQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDYixPQUFPLElBQUksQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLGVBQWUsRUFBRSxFQUFFLFVBQVUsRUFBRSxNQUFNLEVBQUUsQ0FBQyxDQUFDO0lBQzdFLENBQUM7SUFFTyxLQUFLLENBQUMsT0FBTyxDQUFDLE9BQWUsRUFBRSxNQUFjLEVBQUUsR0FBRyxJQUFlO1FBQ3JFLElBQUksT0FBTyxNQUFNLEtBQUssV0FBVyxJQUFJLENBQUMsTUFBTSxDQUFDLE9BQU8sRUFBRSxDQUFDO1lBQ25ELE1BQU0sSUFBSSxrQkFBUyxDQUFDLGtCQUFTLENBQUMsUUFBUSxFQUFFLGlDQUFpQyxDQUFDLENBQUM7UUFDL0UsQ0FBQztRQUNELE1BQU0sRUFBRSxXQUFXLEVBQUUsR0FBRyx3REFBYSxtQkFBbUIsR0FBQyxDQUFDO1FBQzFELE1BQU0sT0FBTyxHQUFHLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLE9BQU8sRUFBRSxNQUFNLEVBQUUsR0FBRyxJQUFJLENBQUMsQ0FBQztRQUNqRSxNQUFNLE9BQU8sR0FDVCxJQUFJLENBQUMsa0JBQWtCLEdBQUcsQ0FBQztZQUN2QixDQUFDLENBQUMsV0FBVyxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLEVBQUUsSUFBSSxDQUFDLGtCQUFrQixDQUFDO1lBQ2hFLENBQUMsQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQyxDQUFDO1FBQ25DLElBQUksQ0FBQztZQUNELE9BQU8sTUFBTSxPQUFPLENBQUM7UUFDekIsQ0FBQztRQUFDLE9BQU8sS0FBSyxFQUFFLENBQUM7WUFDYixJQUFJLEtBQUssWUFBWSxrQkFBUyxFQUFFLENBQUM7Z0JBQzdCLE1BQU0sS0FBSyxDQUFDO1lBQ2hCLENBQUM7WUFDRCxNQUFNLElBQUksa0JBQVMsQ0FBQyxrQkFBUyxDQUFDLFFBQVEsRUFBRSw0QkFBNEIsT0FBTyxJQUFJLE1BQU0sRUFBRSxFQUFFLEtBQUssQ0FBQyxDQUFDO1FBQ3BHLENBQUM7SUFDTCxDQUFDO0NBQ0o7QUFuRkQsc0NBbUZDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgQ21jcEVycm9yLCBFcnJvckNvZGUgfSBmcm9tICcuLi9zaGFyZWQvZXJyb3JzJztcclxuXHJcbmludGVyZmFjZSBDcmVhdG9yTWVzc2FnZUFwaSB7XHJcbiAgICByZXF1ZXN0KGNoYW5uZWw6IHN0cmluZywgbWV0aG9kOiBzdHJpbmcsIC4uLmFyZ3M6IHVua25vd25bXSk6IFByb21pc2U8dW5rbm93bj47XHJcbn1cclxuXHJcbmludGVyZmFjZSBFZGl0b3JMaWtlIHtcclxuICAgIE1lc3NhZ2U/OiBDcmVhdG9yTWVzc2FnZUFwaTtcclxufVxyXG5cclxuZGVjbGFyZSBjb25zdCBFZGl0b3I6IEVkaXRvckxpa2U7XHJcblxyXG5leHBvcnQgaW50ZXJmYWNlIE5vZGVQYXRjaCB7XHJcbiAgICBba2V5OiBzdHJpbmddOiB1bmtub3duO1xyXG59XHJcblxyXG5leHBvcnQgaW50ZXJmYWNlIENyZWF0b3JCcmlkZ2VPcHRpb25zIHtcclxuICAgIG9wZXJhdGlvblRpbWVvdXRNcz86IG51bWJlcjtcclxufVxyXG5cclxuZXhwb3J0IGNsYXNzIENyZWF0b3JCcmlkZ2Uge1xyXG4gICAgcHJpdmF0ZSByZWFkb25seSBvcGVyYXRpb25UaW1lb3V0TXM6IG51bWJlcjtcclxuXHJcbiAgICBjb25zdHJ1Y3RvcihvcHRpb25zOiBDcmVhdG9yQnJpZGdlT3B0aW9ucyA9IHt9KSB7XHJcbiAgICAgICAgdGhpcy5vcGVyYXRpb25UaW1lb3V0TXMgPSBvcHRpb25zLm9wZXJhdGlvblRpbWVvdXRNcyA/PyAwO1xyXG4gICAgfVxyXG5cclxuICAgIGFzeW5jIGhlYWx0aCgpOiBQcm9taXNlPHsgZWRpdG9yQXBpUmVhZHk6IGJvb2xlYW4gfT4ge1xyXG4gICAgICAgIHJldHVybiB7XHJcbiAgICAgICAgICAgIGVkaXRvckFwaVJlYWR5OiB0eXBlb2YgRWRpdG9yICE9PSAndW5kZWZpbmVkJyAmJiAhIUVkaXRvci5NZXNzYWdlLFxyXG4gICAgICAgIH07XHJcbiAgICB9XHJcblxyXG4gICAgYXN5bmMgZ2V0U2NlbmVUcmVlKCk6IFByb21pc2U8dW5rbm93bj4ge1xyXG4gICAgICAgIHJldHVybiB0aGlzLnJlcXVlc3QoJ3NjZW5lJywgJ3F1ZXJ5LW5vZGUtdHJlZScpO1xyXG4gICAgfVxyXG5cclxuICAgIGFzeW5jIGZpbmROb2RlKHBhdGg6IHN0cmluZyk6IFByb21pc2U8dW5rbm93bj4ge1xyXG4gICAgICAgIHJldHVybiB0aGlzLnJlcXVlc3QoJ3NjZW5lJywgJ3F1ZXJ5LW5vZGUtYnktcGF0aCcsIHBhdGgpO1xyXG4gICAgfVxyXG5cclxuICAgIGFzeW5jIGNyZWF0ZU5vZGUocGFyZW50UGF0aDogc3RyaW5nLCBub2RlTmFtZTogc3RyaW5nKTogUHJvbWlzZTx1bmtub3duPiB7XHJcbiAgICAgICAgcmV0dXJuIHRoaXMucmVxdWVzdCgnc2NlbmUnLCAnY3JlYXRlLW5vZGUnLCB7IHBhcmVudDogcGFyZW50UGF0aCwgbmFtZTogbm9kZU5hbWUgfSk7XHJcbiAgICB9XHJcblxyXG4gICAgYXN5bmMgdXBkYXRlTm9kZShwYXRoOiBzdHJpbmcsIHBhdGNoOiBOb2RlUGF0Y2gpOiBQcm9taXNlPHVua25vd24+IHtcclxuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdzY2VuZScsICd1cGRhdGUtbm9kZScsIHsgcGF0aCwgcGF0Y2ggfSk7XHJcbiAgICB9XHJcblxyXG4gICAgYXN5bmMgZGVsZXRlTm9kZShwYXRoOiBzdHJpbmcpOiBQcm9taXNlPHVua25vd24+IHtcclxuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdzY2VuZScsICdkZWxldGUtbm9kZScsIHBhdGgpO1xyXG4gICAgfVxyXG5cclxuICAgIGFzeW5jIHF1ZXJ5QXNzZXQocXVlcnk6IHsgdXVpZD86IHN0cmluZzsgcGF0aD86IHN0cmluZyB9KTogUHJvbWlzZTx1bmtub3duPiB7XHJcbiAgICAgICAgcmV0dXJuIHRoaXMucmVxdWVzdCgnYXNzZXQtZGInLCAncXVlcnktYXNzZXQnLCBxdWVyeSk7XHJcbiAgICB9XHJcblxyXG4gICAgYXN5bmMgaW1wb3J0QXNzZXQocGF0aDogc3RyaW5nKTogUHJvbWlzZTx1bmtub3duPiB7XHJcbiAgICAgICAgcmV0dXJuIHRoaXMucmVxdWVzdCgnYXNzZXQtZGInLCAnaW1wb3J0LWFzc2V0JywgcGF0aCk7XHJcbiAgICB9XHJcblxyXG4gICAgYXN5bmMgcmVpbXBvcnRBc3NldCh1dWlkOiBzdHJpbmcpOiBQcm9taXNlPHVua25vd24+IHtcclxuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdhc3NldC1kYicsICdyZWltcG9ydC1hc3NldCcsIHV1aWQpO1xyXG4gICAgfVxyXG5cclxuICAgIGFzeW5jIG9wZW5Bc3NldCh1dWlkOiBzdHJpbmcpOiBQcm9taXNlPHVua25vd24+IHtcclxuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdhc3NldC1kYicsICdvcGVuLWFzc2V0JywgdXVpZCk7XHJcbiAgICB9XHJcblxyXG4gICAgYXN5bmMgZ2VuZXJhdGVDb21wb25lbnRTY3JpcHQodGFyZ2V0UGF0aDogc3RyaW5nLCBjbGFzc05hbWU6IHN0cmluZyk6IFByb21pc2U8dW5rbm93bj4ge1xyXG4gICAgICAgIGNvbnN0IHNjcmlwdCA9IFtcclxuICAgICAgICAgICAgXCJpbXBvcnQgeyBfZGVjb3JhdG9yLCBDb21wb25lbnQgfSBmcm9tICdjYyc7XCIsXHJcbiAgICAgICAgICAgICdjb25zdCB7IGNjY2xhc3MgfSA9IF9kZWNvcmF0b3I7JyxcclxuICAgICAgICAgICAgJycsXHJcbiAgICAgICAgICAgIGBAY2NjbGFzcygnJHtjbGFzc05hbWV9JylgLFxyXG4gICAgICAgICAgICBgZXhwb3J0IGNsYXNzICR7Y2xhc3NOYW1lfSBleHRlbmRzIENvbXBvbmVudCB7YCxcclxuICAgICAgICAgICAgJyAgICBzdGFydCgpIHt9JyxcclxuICAgICAgICAgICAgJyAgICB1cGRhdGUoX2RlbHRhVGltZTogbnVtYmVyKSB7fScsXHJcbiAgICAgICAgICAgICd9JyxcclxuICAgICAgICAgICAgJycsXHJcbiAgICAgICAgXS5qb2luKCdcXG4nKTtcclxuICAgICAgICByZXR1cm4gdGhpcy5yZXF1ZXN0KCdhc3NldC1kYicsICdjcmVhdGUtc2NyaXB0JywgeyB0YXJnZXRQYXRoLCBzY3JpcHQgfSk7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBhc3luYyByZXF1ZXN0KGNoYW5uZWw6IHN0cmluZywgbWV0aG9kOiBzdHJpbmcsIC4uLmFyZ3M6IHVua25vd25bXSk6IFByb21pc2U8dW5rbm93bj4ge1xyXG4gICAgICAgIGlmICh0eXBlb2YgRWRpdG9yID09PSAndW5kZWZpbmVkJyB8fCAhRWRpdG9yLk1lc3NhZ2UpIHtcclxuICAgICAgICAgICAgdGhyb3cgbmV3IENtY3BFcnJvcihFcnJvckNvZGUuSW50ZXJuYWwsICdDb2NvcyBFZGl0b3IgQVBJIGlzIHVuYXZhaWxhYmxlJyk7XHJcbiAgICAgICAgfVxyXG4gICAgICAgIGNvbnN0IHsgd2l0aFRpbWVvdXQgfSA9IGF3YWl0IGltcG9ydCgnLi4vc2hhcmVkL3RpbWVvdXQnKTtcclxuICAgICAgICBjb25zdCBwcm9taXNlID0gRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChjaGFubmVsLCBtZXRob2QsIC4uLmFyZ3MpO1xyXG4gICAgICAgIGNvbnN0IHdyYXBwZWQgPVxyXG4gICAgICAgICAgICB0aGlzLm9wZXJhdGlvblRpbWVvdXRNcyA+IDBcclxuICAgICAgICAgICAgICAgID8gd2l0aFRpbWVvdXQoUHJvbWlzZS5yZXNvbHZlKHByb21pc2UpLCB0aGlzLm9wZXJhdGlvblRpbWVvdXRNcylcclxuICAgICAgICAgICAgICAgIDogUHJvbWlzZS5yZXNvbHZlKHByb21pc2UpO1xyXG4gICAgICAgIHRyeSB7XHJcbiAgICAgICAgICAgIHJldHVybiBhd2FpdCB3cmFwcGVkO1xyXG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XHJcbiAgICAgICAgICAgIGlmIChlcnJvciBpbnN0YW5jZW9mIENtY3BFcnJvcikge1xyXG4gICAgICAgICAgICAgICAgdGhyb3cgZXJyb3I7XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICAgICAgdGhyb3cgbmV3IENtY3BFcnJvcihFcnJvckNvZGUuSW50ZXJuYWwsIGBDcmVhdG9yIEFQSSBjYWxsIGZhaWxlZDogJHtjaGFubmVsfS4ke21ldGhvZH1gLCBlcnJvcik7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG59XHJcbiJdfQ==