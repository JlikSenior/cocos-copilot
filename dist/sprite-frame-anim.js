"use strict";
/**
 * Build Cocos Creator 3.x AnimationClip JSON for 2D sprite-frame animation.
 * Uses the modern track format (_tracks + cc.animation.ObjectTrack + cc.ObjectCurve),
 * matching AnimationClip.createWithSpriteFrames() in the engine — not legacy _curves.
 *
 * @see https://github.com/cocos/cocos-engine/blob/master/cocos/animation/animation-clip.ts
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildSpriteFrameAnimationClipJson = buildSpriteFrameAnimationClipJson;
/** WrapMode: Normal = 1, Loop = 2 (engine animation types). */
function wrapModeNumber(mode) {
    return mode === "normal" ? 1 : 2;
}
/**
 * Returns JSON string for a `.anim` asset body (single root object, same as editor-exported clips).
 */
function buildSpriteFrameAnimationClipJson(p) {
    const { clipName, frameUuids, fps, wrapMode, spriteNodePath } = p;
    if (!frameUuids.length) {
        throw new Error("frameUuids must be non-empty");
    }
    const rate = Math.max(0.0001, fps);
    const step = 1 / rate;
    const times = frameUuids.map((_, i) => Number((i * step).toFixed(6)));
    const values = frameUuids.map((u) => ({ __uuid__: u }));
    const duration = frameUuids.length / rate;
    const paths = [];
    const rel = spriteNodePath === null || spriteNodePath === void 0 ? void 0 : spriteNodePath.trim().replace(/\\/g, "/");
    if (rel) {
        paths.push({ __type__: "cc.animation.HierarchyPath", path: rel });
    }
    paths.push({ __type__: "cc.animation.ComponentPath", component: "cc.Sprite" });
    paths.push("spriteFrame");
    const objectTrack = {
        __type__: "cc.animation.ObjectTrack",
        _binding: {
            __type__: "cc.animation.TrackBinding",
            path: {
                __type__: "cc.animation.TrackPath",
                _paths: paths,
            },
        },
        _channel: {
            __type__: "cc.animation.Channel",
            _curve: {
                __type__: "cc.ObjectCurve",
                _times: times,
                _values: values,
            },
        },
    };
    const clip = {
        __type__: "cc.AnimationClip",
        _name: clipName,
        _objFlags: 0,
        _native: "",
        sample: Math.max(1, Math.round(rate)),
        speed: 1,
        wrapMode: wrapModeNumber(wrapMode),
        enableTrsBlending: false,
        _duration: duration,
        _hash: 0,
        _tracks: [objectTrack],
        _events: [],
        _embeddedPlayers: [],
        _additiveSettings: {
            __type__: "cc.AnimationClipAdditiveSettings",
            enabled: false,
            refClip: null,
        },
        _auxiliaryCurveEntries: [],
    };
    return JSON.stringify(clip, null, 2);
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3ByaXRlLWZyYW1lLWFuaW0uanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2Uvc3ByaXRlLWZyYW1lLWFuaW0udHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7R0FNRzs7QUFzQkgsOEVBOERDO0FBdEVELCtEQUErRDtBQUMvRCxTQUFTLGNBQWMsQ0FBQyxJQUF5QjtJQUMvQyxPQUFPLElBQUksS0FBSyxRQUFRLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO0FBQ25DLENBQUM7QUFFRDs7R0FFRztBQUNILFNBQWdCLGlDQUFpQyxDQUFDLENBQTZCO0lBQzdFLE1BQU0sRUFBRSxRQUFRLEVBQUUsVUFBVSxFQUFFLEdBQUcsRUFBRSxRQUFRLEVBQUUsY0FBYyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQ2xFLElBQUksQ0FBQyxVQUFVLENBQUMsTUFBTSxFQUFFLENBQUM7UUFDdkIsTUFBTSxJQUFJLEtBQUssQ0FBQyw4QkFBOEIsQ0FBQyxDQUFDO0lBQ2xELENBQUM7SUFFRCxNQUFNLElBQUksR0FBRyxJQUFJLENBQUMsR0FBRyxDQUFDLE1BQU0sRUFBRSxHQUFHLENBQUMsQ0FBQztJQUNuQyxNQUFNLElBQUksR0FBRyxDQUFDLEdBQUcsSUFBSSxDQUFDO0lBQ3RCLE1BQU0sS0FBSyxHQUFHLFVBQVUsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLEdBQUcsSUFBSSxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztJQUN0RSxNQUFNLE1BQU0sR0FBRyxVQUFVLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxDQUFDLEVBQUUsUUFBUSxFQUFFLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQztJQUN4RCxNQUFNLFFBQVEsR0FBRyxVQUFVLENBQUMsTUFBTSxHQUFHLElBQUksQ0FBQztJQUUxQyxNQUFNLEtBQUssR0FBYyxFQUFFLENBQUM7SUFDNUIsTUFBTSxHQUFHLEdBQUcsY0FBYyxhQUFkLGNBQWMsdUJBQWQsY0FBYyxDQUFFLElBQUksR0FBRyxPQUFPLENBQUMsS0FBSyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQ3ZELElBQUksR0FBRyxFQUFFLENBQUM7UUFDUixLQUFLLENBQUMsSUFBSSxDQUFDLEVBQUUsUUFBUSxFQUFFLDRCQUE0QixFQUFFLElBQUksRUFBRSxHQUFHLEVBQUUsQ0FBQyxDQUFDO0lBQ3BFLENBQUM7SUFDRCxLQUFLLENBQUMsSUFBSSxDQUFDLEVBQUUsUUFBUSxFQUFFLDRCQUE0QixFQUFFLFNBQVMsRUFBRSxXQUFXLEVBQUUsQ0FBQyxDQUFDO0lBQy9FLEtBQUssQ0FBQyxJQUFJLENBQUMsYUFBYSxDQUFDLENBQUM7SUFFMUIsTUFBTSxXQUFXLEdBQUc7UUFDbEIsUUFBUSxFQUFFLDBCQUEwQjtRQUNwQyxRQUFRLEVBQUU7WUFDUixRQUFRLEVBQUUsMkJBQTJCO1lBQ3JDLElBQUksRUFBRTtnQkFDSixRQUFRLEVBQUUsd0JBQXdCO2dCQUNsQyxNQUFNLEVBQUUsS0FBSzthQUNkO1NBQ0Y7UUFDRCxRQUFRLEVBQUU7WUFDUixRQUFRLEVBQUUsc0JBQXNCO1lBQ2hDLE1BQU0sRUFBRTtnQkFDTixRQUFRLEVBQUUsZ0JBQWdCO2dCQUMxQixNQUFNLEVBQUUsS0FBSztnQkFDYixPQUFPLEVBQUUsTUFBTTthQUNoQjtTQUNGO0tBQ0YsQ0FBQztJQUVGLE1BQU0sSUFBSSxHQUE0QjtRQUNwQyxRQUFRLEVBQUUsa0JBQWtCO1FBQzVCLEtBQUssRUFBRSxRQUFRO1FBQ2YsU0FBUyxFQUFFLENBQUM7UUFDWixPQUFPLEVBQUUsRUFBRTtRQUNYLE1BQU0sRUFBRSxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUMsRUFBRSxJQUFJLENBQUMsS0FBSyxDQUFDLElBQUksQ0FBQyxDQUFDO1FBQ3JDLEtBQUssRUFBRSxDQUFDO1FBQ1IsUUFBUSxFQUFFLGNBQWMsQ0FBQyxRQUFRLENBQUM7UUFDbEMsaUJBQWlCLEVBQUUsS0FBSztRQUN4QixTQUFTLEVBQUUsUUFBUTtRQUNuQixLQUFLLEVBQUUsQ0FBQztRQUNSLE9BQU8sRUFBRSxDQUFDLFdBQVcsQ0FBQztRQUN0QixPQUFPLEVBQUUsRUFBRTtRQUNYLGdCQUFnQixFQUFFLEVBQUU7UUFDcEIsaUJBQWlCLEVBQUU7WUFDakIsUUFBUSxFQUFFLGtDQUFrQztZQUM1QyxPQUFPLEVBQUUsS0FBSztZQUNkLE9BQU8sRUFBRSxJQUFJO1NBQ2Q7UUFDRCxzQkFBc0IsRUFBRSxFQUFFO0tBQzNCLENBQUM7SUFFRixPQUFPLElBQUksQ0FBQyxTQUFTLENBQUMsSUFBSSxFQUFFLElBQUksRUFBRSxDQUFDLENBQUMsQ0FBQztBQUN2QyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXHJcbiAqIEJ1aWxkIENvY29zIENyZWF0b3IgMy54IEFuaW1hdGlvbkNsaXAgSlNPTiBmb3IgMkQgc3ByaXRlLWZyYW1lIGFuaW1hdGlvbi5cclxuICogVXNlcyB0aGUgbW9kZXJuIHRyYWNrIGZvcm1hdCAoX3RyYWNrcyArIGNjLmFuaW1hdGlvbi5PYmplY3RUcmFjayArIGNjLk9iamVjdEN1cnZlKSxcclxuICogbWF0Y2hpbmcgQW5pbWF0aW9uQ2xpcC5jcmVhdGVXaXRoU3ByaXRlRnJhbWVzKCkgaW4gdGhlIGVuZ2luZSDigJQgbm90IGxlZ2FjeSBfY3VydmVzLlxyXG4gKlxyXG4gKiBAc2VlIGh0dHBzOi8vZ2l0aHViLmNvbS9jb2Nvcy9jb2Nvcy1lbmdpbmUvYmxvYi9tYXN0ZXIvY29jb3MvYW5pbWF0aW9uL2FuaW1hdGlvbi1jbGlwLnRzXHJcbiAqL1xyXG5cclxuZXhwb3J0IHR5cGUgU3ByaXRlRnJhbWVBbmltV3JhcCA9IFwibG9vcFwiIHwgXCJub3JtYWxcIjtcclxuXHJcbmV4cG9ydCBpbnRlcmZhY2UgQnVpbGRTcHJpdGVGcmFtZUFuaW1QYXJhbXMge1xyXG4gIGNsaXBOYW1lOiBzdHJpbmc7XHJcbiAgLyoqIFNwcml0ZUZyYW1lIGFzc2V0IHV1aWRzIChtYXkgaW5jbHVkZSBAc3ViLWFzc2V0IHN1ZmZpeCkuICovXHJcbiAgZnJhbWVVdWlkczogc3RyaW5nW107XHJcbiAgZnBzOiBudW1iZXI7XHJcbiAgd3JhcE1vZGU6IFNwcml0ZUZyYW1lQW5pbVdyYXA7XHJcbiAgLyoqIFBhdGggZnJvbSBBbmltYXRpb24gaG9zdCBub2RlIHRvIHRoZSBub2RlIHdpdGggY2MuU3ByaXRlLiBPbWl0IGlmIFNwcml0ZSBpcyBvbiB0aGUgc2FtZSBub2RlLiAqL1xyXG4gIHNwcml0ZU5vZGVQYXRoPzogc3RyaW5nO1xyXG59XHJcblxyXG4vKiogV3JhcE1vZGU6IE5vcm1hbCA9IDEsIExvb3AgPSAyIChlbmdpbmUgYW5pbWF0aW9uIHR5cGVzKS4gKi9cclxuZnVuY3Rpb24gd3JhcE1vZGVOdW1iZXIobW9kZTogU3ByaXRlRnJhbWVBbmltV3JhcCk6IG51bWJlciB7XHJcbiAgcmV0dXJuIG1vZGUgPT09IFwibm9ybWFsXCIgPyAxIDogMjtcclxufVxyXG5cclxuLyoqXHJcbiAqIFJldHVybnMgSlNPTiBzdHJpbmcgZm9yIGEgYC5hbmltYCBhc3NldCBib2R5IChzaW5nbGUgcm9vdCBvYmplY3QsIHNhbWUgYXMgZWRpdG9yLWV4cG9ydGVkIGNsaXBzKS5cclxuICovXHJcbmV4cG9ydCBmdW5jdGlvbiBidWlsZFNwcml0ZUZyYW1lQW5pbWF0aW9uQ2xpcEpzb24ocDogQnVpbGRTcHJpdGVGcmFtZUFuaW1QYXJhbXMpOiBzdHJpbmcge1xyXG4gIGNvbnN0IHsgY2xpcE5hbWUsIGZyYW1lVXVpZHMsIGZwcywgd3JhcE1vZGUsIHNwcml0ZU5vZGVQYXRoIH0gPSBwO1xyXG4gIGlmICghZnJhbWVVdWlkcy5sZW5ndGgpIHtcclxuICAgIHRocm93IG5ldyBFcnJvcihcImZyYW1lVXVpZHMgbXVzdCBiZSBub24tZW1wdHlcIik7XHJcbiAgfVxyXG5cclxuICBjb25zdCByYXRlID0gTWF0aC5tYXgoMC4wMDAxLCBmcHMpO1xyXG4gIGNvbnN0IHN0ZXAgPSAxIC8gcmF0ZTtcclxuICBjb25zdCB0aW1lcyA9IGZyYW1lVXVpZHMubWFwKChfLCBpKSA9PiBOdW1iZXIoKGkgKiBzdGVwKS50b0ZpeGVkKDYpKSk7XHJcbiAgY29uc3QgdmFsdWVzID0gZnJhbWVVdWlkcy5tYXAoKHUpID0+ICh7IF9fdXVpZF9fOiB1IH0pKTtcclxuICBjb25zdCBkdXJhdGlvbiA9IGZyYW1lVXVpZHMubGVuZ3RoIC8gcmF0ZTtcclxuXHJcbiAgY29uc3QgcGF0aHM6IHVua25vd25bXSA9IFtdO1xyXG4gIGNvbnN0IHJlbCA9IHNwcml0ZU5vZGVQYXRoPy50cmltKCkucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XHJcbiAgaWYgKHJlbCkge1xyXG4gICAgcGF0aHMucHVzaCh7IF9fdHlwZV9fOiBcImNjLmFuaW1hdGlvbi5IaWVyYXJjaHlQYXRoXCIsIHBhdGg6IHJlbCB9KTtcclxuICB9XHJcbiAgcGF0aHMucHVzaCh7IF9fdHlwZV9fOiBcImNjLmFuaW1hdGlvbi5Db21wb25lbnRQYXRoXCIsIGNvbXBvbmVudDogXCJjYy5TcHJpdGVcIiB9KTtcclxuICBwYXRocy5wdXNoKFwic3ByaXRlRnJhbWVcIik7XHJcblxyXG4gIGNvbnN0IG9iamVjdFRyYWNrID0ge1xyXG4gICAgX190eXBlX186IFwiY2MuYW5pbWF0aW9uLk9iamVjdFRyYWNrXCIsXHJcbiAgICBfYmluZGluZzoge1xyXG4gICAgICBfX3R5cGVfXzogXCJjYy5hbmltYXRpb24uVHJhY2tCaW5kaW5nXCIsXHJcbiAgICAgIHBhdGg6IHtcclxuICAgICAgICBfX3R5cGVfXzogXCJjYy5hbmltYXRpb24uVHJhY2tQYXRoXCIsXHJcbiAgICAgICAgX3BhdGhzOiBwYXRocyxcclxuICAgICAgfSxcclxuICAgIH0sXHJcbiAgICBfY2hhbm5lbDoge1xyXG4gICAgICBfX3R5cGVfXzogXCJjYy5hbmltYXRpb24uQ2hhbm5lbFwiLFxyXG4gICAgICBfY3VydmU6IHtcclxuICAgICAgICBfX3R5cGVfXzogXCJjYy5PYmplY3RDdXJ2ZVwiLFxyXG4gICAgICAgIF90aW1lczogdGltZXMsXHJcbiAgICAgICAgX3ZhbHVlczogdmFsdWVzLFxyXG4gICAgICB9LFxyXG4gICAgfSxcclxuICB9O1xyXG5cclxuICBjb25zdCBjbGlwOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiA9IHtcclxuICAgIF9fdHlwZV9fOiBcImNjLkFuaW1hdGlvbkNsaXBcIixcclxuICAgIF9uYW1lOiBjbGlwTmFtZSxcclxuICAgIF9vYmpGbGFnczogMCxcclxuICAgIF9uYXRpdmU6IFwiXCIsXHJcbiAgICBzYW1wbGU6IE1hdGgubWF4KDEsIE1hdGgucm91bmQocmF0ZSkpLFxyXG4gICAgc3BlZWQ6IDEsXHJcbiAgICB3cmFwTW9kZTogd3JhcE1vZGVOdW1iZXIod3JhcE1vZGUpLFxyXG4gICAgZW5hYmxlVHJzQmxlbmRpbmc6IGZhbHNlLFxyXG4gICAgX2R1cmF0aW9uOiBkdXJhdGlvbixcclxuICAgIF9oYXNoOiAwLFxyXG4gICAgX3RyYWNrczogW29iamVjdFRyYWNrXSxcclxuICAgIF9ldmVudHM6IFtdLFxyXG4gICAgX2VtYmVkZGVkUGxheWVyczogW10sXHJcbiAgICBfYWRkaXRpdmVTZXR0aW5nczoge1xyXG4gICAgICBfX3R5cGVfXzogXCJjYy5BbmltYXRpb25DbGlwQWRkaXRpdmVTZXR0aW5nc1wiLFxyXG4gICAgICBlbmFibGVkOiBmYWxzZSxcclxuICAgICAgcmVmQ2xpcDogbnVsbCxcclxuICAgIH0sXHJcbiAgICBfYXV4aWxpYXJ5Q3VydmVFbnRyaWVzOiBbXSxcclxuICB9O1xyXG5cclxuICByZXR1cm4gSlNPTi5zdHJpbmdpZnkoY2xpcCwgbnVsbCwgMik7XHJcbn1cclxuIl19