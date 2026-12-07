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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3ByaXRlLWZyYW1lLWFuaW0uanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2Uvc3ByaXRlLWZyYW1lLWFuaW0udHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7R0FNRzs7QUFzQkgsOEVBOERDO0FBdEVELCtEQUErRDtBQUMvRCxTQUFTLGNBQWMsQ0FBQyxJQUF5QjtJQUMvQyxPQUFPLElBQUksS0FBSyxRQUFRLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO0FBQ25DLENBQUM7QUFFRDs7R0FFRztBQUNILFNBQWdCLGlDQUFpQyxDQUFDLENBQTZCO0lBQzdFLE1BQU0sRUFBRSxRQUFRLEVBQUUsVUFBVSxFQUFFLEdBQUcsRUFBRSxRQUFRLEVBQUUsY0FBYyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQ2xFLElBQUksQ0FBQyxVQUFVLENBQUMsTUFBTSxFQUFFLENBQUM7UUFDdkIsTUFBTSxJQUFJLEtBQUssQ0FBQyw4QkFBOEIsQ0FBQyxDQUFDO0lBQ2xELENBQUM7SUFFRCxNQUFNLElBQUksR0FBRyxJQUFJLENBQUMsR0FBRyxDQUFDLE1BQU0sRUFBRSxHQUFHLENBQUMsQ0FBQztJQUNuQyxNQUFNLElBQUksR0FBRyxDQUFDLEdBQUcsSUFBSSxDQUFDO0lBQ3RCLE1BQU0sS0FBSyxHQUFHLFVBQVUsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLEdBQUcsSUFBSSxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztJQUN0RSxNQUFNLE1BQU0sR0FBRyxVQUFVLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxDQUFDLEVBQUUsUUFBUSxFQUFFLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQztJQUN4RCxNQUFNLFFBQVEsR0FBRyxVQUFVLENBQUMsTUFBTSxHQUFHLElBQUksQ0FBQztJQUUxQyxNQUFNLEtBQUssR0FBYyxFQUFFLENBQUM7SUFDNUIsTUFBTSxHQUFHLEdBQUcsY0FBYyxhQUFkLGNBQWMsdUJBQWQsY0FBYyxDQUFFLElBQUksR0FBRyxPQUFPLENBQUMsS0FBSyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQ3ZELElBQUksR0FBRyxFQUFFLENBQUM7UUFDUixLQUFLLENBQUMsSUFBSSxDQUFDLEVBQUUsUUFBUSxFQUFFLDRCQUE0QixFQUFFLElBQUksRUFBRSxHQUFHLEVBQUUsQ0FBQyxDQUFDO0lBQ3BFLENBQUM7SUFDRCxLQUFLLENBQUMsSUFBSSxDQUFDLEVBQUUsUUFBUSxFQUFFLDRCQUE0QixFQUFFLFNBQVMsRUFBRSxXQUFXLEVBQUUsQ0FBQyxDQUFDO0lBQy9FLEtBQUssQ0FBQyxJQUFJLENBQUMsYUFBYSxDQUFDLENBQUM7SUFFMUIsTUFBTSxXQUFXLEdBQUc7UUFDbEIsUUFBUSxFQUFFLDBCQUEwQjtRQUNwQyxRQUFRLEVBQUU7WUFDUixRQUFRLEVBQUUsMkJBQTJCO1lBQ3JDLElBQUksRUFBRTtnQkFDSixRQUFRLEVBQUUsd0JBQXdCO2dCQUNsQyxNQUFNLEVBQUUsS0FBSzthQUNkO1NBQ0Y7UUFDRCxRQUFRLEVBQUU7WUFDUixRQUFRLEVBQUUsc0JBQXNCO1lBQ2hDLE1BQU0sRUFBRTtnQkFDTixRQUFRLEVBQUUsZ0JBQWdCO2dCQUMxQixNQUFNLEVBQUUsS0FBSztnQkFDYixPQUFPLEVBQUUsTUFBTTthQUNoQjtTQUNGO0tBQ0YsQ0FBQztJQUVGLE1BQU0sSUFBSSxHQUE0QjtRQUNwQyxRQUFRLEVBQUUsa0JBQWtCO1FBQzVCLEtBQUssRUFBRSxRQUFRO1FBQ2YsU0FBUyxFQUFFLENBQUM7UUFDWixPQUFPLEVBQUUsRUFBRTtRQUNYLE1BQU0sRUFBRSxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUMsRUFBRSxJQUFJLENBQUMsS0FBSyxDQUFDLElBQUksQ0FBQyxDQUFDO1FBQ3JDLEtBQUssRUFBRSxDQUFDO1FBQ1IsUUFBUSxFQUFFLGNBQWMsQ0FBQyxRQUFRLENBQUM7UUFDbEMsaUJBQWlCLEVBQUUsS0FBSztRQUN4QixTQUFTLEVBQUUsUUFBUTtRQUNuQixLQUFLLEVBQUUsQ0FBQztRQUNSLE9BQU8sRUFBRSxDQUFDLFdBQVcsQ0FBQztRQUN0QixPQUFPLEVBQUUsRUFBRTtRQUNYLGdCQUFnQixFQUFFLEVBQUU7UUFDcEIsaUJBQWlCLEVBQUU7WUFDakIsUUFBUSxFQUFFLGtDQUFrQztZQUM1QyxPQUFPLEVBQUUsS0FBSztZQUNkLE9BQU8sRUFBRSxJQUFJO1NBQ2Q7UUFDRCxzQkFBc0IsRUFBRSxFQUFFO0tBQzNCLENBQUM7SUFFRixPQUFPLElBQUksQ0FBQyxTQUFTLENBQUMsSUFBSSxFQUFFLElBQUksRUFBRSxDQUFDLENBQUMsQ0FBQztBQUN2QyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBCdWlsZCBDb2NvcyBDcmVhdG9yIDMueCBBbmltYXRpb25DbGlwIEpTT04gZm9yIDJEIHNwcml0ZS1mcmFtZSBhbmltYXRpb24uXG4gKiBVc2VzIHRoZSBtb2Rlcm4gdHJhY2sgZm9ybWF0IChfdHJhY2tzICsgY2MuYW5pbWF0aW9uLk9iamVjdFRyYWNrICsgY2MuT2JqZWN0Q3VydmUpLFxuICogbWF0Y2hpbmcgQW5pbWF0aW9uQ2xpcC5jcmVhdGVXaXRoU3ByaXRlRnJhbWVzKCkgaW4gdGhlIGVuZ2luZSDigJQgbm90IGxlZ2FjeSBfY3VydmVzLlxuICpcbiAqIEBzZWUgaHR0cHM6Ly9naXRodWIuY29tL2NvY29zL2NvY29zLWVuZ2luZS9ibG9iL21hc3Rlci9jb2Nvcy9hbmltYXRpb24vYW5pbWF0aW9uLWNsaXAudHNcbiAqL1xuXG5leHBvcnQgdHlwZSBTcHJpdGVGcmFtZUFuaW1XcmFwID0gXCJsb29wXCIgfCBcIm5vcm1hbFwiO1xuXG5leHBvcnQgaW50ZXJmYWNlIEJ1aWxkU3ByaXRlRnJhbWVBbmltUGFyYW1zIHtcbiAgY2xpcE5hbWU6IHN0cmluZztcbiAgLyoqIFNwcml0ZUZyYW1lIGFzc2V0IHV1aWRzIChtYXkgaW5jbHVkZSBAc3ViLWFzc2V0IHN1ZmZpeCkuICovXG4gIGZyYW1lVXVpZHM6IHN0cmluZ1tdO1xuICBmcHM6IG51bWJlcjtcbiAgd3JhcE1vZGU6IFNwcml0ZUZyYW1lQW5pbVdyYXA7XG4gIC8qKiBQYXRoIGZyb20gQW5pbWF0aW9uIGhvc3Qgbm9kZSB0byB0aGUgbm9kZSB3aXRoIGNjLlNwcml0ZS4gT21pdCBpZiBTcHJpdGUgaXMgb24gdGhlIHNhbWUgbm9kZS4gKi9cbiAgc3ByaXRlTm9kZVBhdGg/OiBzdHJpbmc7XG59XG5cbi8qKiBXcmFwTW9kZTogTm9ybWFsID0gMSwgTG9vcCA9IDIgKGVuZ2luZSBhbmltYXRpb24gdHlwZXMpLiAqL1xuZnVuY3Rpb24gd3JhcE1vZGVOdW1iZXIobW9kZTogU3ByaXRlRnJhbWVBbmltV3JhcCk6IG51bWJlciB7XG4gIHJldHVybiBtb2RlID09PSBcIm5vcm1hbFwiID8gMSA6IDI7XG59XG5cbi8qKlxuICogUmV0dXJucyBKU09OIHN0cmluZyBmb3IgYSBgLmFuaW1gIGFzc2V0IGJvZHkgKHNpbmdsZSByb290IG9iamVjdCwgc2FtZSBhcyBlZGl0b3ItZXhwb3J0ZWQgY2xpcHMpLlxuICovXG5leHBvcnQgZnVuY3Rpb24gYnVpbGRTcHJpdGVGcmFtZUFuaW1hdGlvbkNsaXBKc29uKHA6IEJ1aWxkU3ByaXRlRnJhbWVBbmltUGFyYW1zKTogc3RyaW5nIHtcbiAgY29uc3QgeyBjbGlwTmFtZSwgZnJhbWVVdWlkcywgZnBzLCB3cmFwTW9kZSwgc3ByaXRlTm9kZVBhdGggfSA9IHA7XG4gIGlmICghZnJhbWVVdWlkcy5sZW5ndGgpIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoXCJmcmFtZVV1aWRzIG11c3QgYmUgbm9uLWVtcHR5XCIpO1xuICB9XG5cbiAgY29uc3QgcmF0ZSA9IE1hdGgubWF4KDAuMDAwMSwgZnBzKTtcbiAgY29uc3Qgc3RlcCA9IDEgLyByYXRlO1xuICBjb25zdCB0aW1lcyA9IGZyYW1lVXVpZHMubWFwKChfLCBpKSA9PiBOdW1iZXIoKGkgKiBzdGVwKS50b0ZpeGVkKDYpKSk7XG4gIGNvbnN0IHZhbHVlcyA9IGZyYW1lVXVpZHMubWFwKCh1KSA9PiAoeyBfX3V1aWRfXzogdSB9KSk7XG4gIGNvbnN0IGR1cmF0aW9uID0gZnJhbWVVdWlkcy5sZW5ndGggLyByYXRlO1xuXG4gIGNvbnN0IHBhdGhzOiB1bmtub3duW10gPSBbXTtcbiAgY29uc3QgcmVsID0gc3ByaXRlTm9kZVBhdGg/LnRyaW0oKS5yZXBsYWNlKC9cXFxcL2csIFwiL1wiKTtcbiAgaWYgKHJlbCkge1xuICAgIHBhdGhzLnB1c2goeyBfX3R5cGVfXzogXCJjYy5hbmltYXRpb24uSGllcmFyY2h5UGF0aFwiLCBwYXRoOiByZWwgfSk7XG4gIH1cbiAgcGF0aHMucHVzaCh7IF9fdHlwZV9fOiBcImNjLmFuaW1hdGlvbi5Db21wb25lbnRQYXRoXCIsIGNvbXBvbmVudDogXCJjYy5TcHJpdGVcIiB9KTtcbiAgcGF0aHMucHVzaChcInNwcml0ZUZyYW1lXCIpO1xuXG4gIGNvbnN0IG9iamVjdFRyYWNrID0ge1xuICAgIF9fdHlwZV9fOiBcImNjLmFuaW1hdGlvbi5PYmplY3RUcmFja1wiLFxuICAgIF9iaW5kaW5nOiB7XG4gICAgICBfX3R5cGVfXzogXCJjYy5hbmltYXRpb24uVHJhY2tCaW5kaW5nXCIsXG4gICAgICBwYXRoOiB7XG4gICAgICAgIF9fdHlwZV9fOiBcImNjLmFuaW1hdGlvbi5UcmFja1BhdGhcIixcbiAgICAgICAgX3BhdGhzOiBwYXRocyxcbiAgICAgIH0sXG4gICAgfSxcbiAgICBfY2hhbm5lbDoge1xuICAgICAgX190eXBlX186IFwiY2MuYW5pbWF0aW9uLkNoYW5uZWxcIixcbiAgICAgIF9jdXJ2ZToge1xuICAgICAgICBfX3R5cGVfXzogXCJjYy5PYmplY3RDdXJ2ZVwiLFxuICAgICAgICBfdGltZXM6IHRpbWVzLFxuICAgICAgICBfdmFsdWVzOiB2YWx1ZXMsXG4gICAgICB9LFxuICAgIH0sXG4gIH07XG5cbiAgY29uc3QgY2xpcDogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7XG4gICAgX190eXBlX186IFwiY2MuQW5pbWF0aW9uQ2xpcFwiLFxuICAgIF9uYW1lOiBjbGlwTmFtZSxcbiAgICBfb2JqRmxhZ3M6IDAsXG4gICAgX25hdGl2ZTogXCJcIixcbiAgICBzYW1wbGU6IE1hdGgubWF4KDEsIE1hdGgucm91bmQocmF0ZSkpLFxuICAgIHNwZWVkOiAxLFxuICAgIHdyYXBNb2RlOiB3cmFwTW9kZU51bWJlcih3cmFwTW9kZSksXG4gICAgZW5hYmxlVHJzQmxlbmRpbmc6IGZhbHNlLFxuICAgIF9kdXJhdGlvbjogZHVyYXRpb24sXG4gICAgX2hhc2g6IDAsXG4gICAgX3RyYWNrczogW29iamVjdFRyYWNrXSxcbiAgICBfZXZlbnRzOiBbXSxcbiAgICBfZW1iZWRkZWRQbGF5ZXJzOiBbXSxcbiAgICBfYWRkaXRpdmVTZXR0aW5nczoge1xuICAgICAgX190eXBlX186IFwiY2MuQW5pbWF0aW9uQ2xpcEFkZGl0aXZlU2V0dGluZ3NcIixcbiAgICAgIGVuYWJsZWQ6IGZhbHNlLFxuICAgICAgcmVmQ2xpcDogbnVsbCxcbiAgICB9LFxuICAgIF9hdXhpbGlhcnlDdXJ2ZUVudHJpZXM6IFtdLFxuICB9O1xuXG4gIHJldHVybiBKU09OLnN0cmluZ2lmeShjbGlwLCBudWxsLCAyKTtcbn1cbiJdfQ==