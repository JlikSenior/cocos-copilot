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
exports.sendErrorRes = sendErrorRes;
exports.dispatchPostCommand = dispatchPostCommand;
const fs_1 = require("fs");
const path = __importStar(require("path"));
const bridge_state_1 = require("./bridge-state");
const sprite_frame_anim_1 = require("./sprite-frame-anim");
const utils_1 = require("./utils");
let mcpBridgeVersionCache;
/** Last scene opened via MCP open_scene / query_tree(scene_asset_uuid); drives save_project implicit target. */
let lastOpenedSceneAssetUuid;
let lastOpenedSceneDbUrl;
async function resolveImplicitSaveSceneDbUrl() {
    if (lastOpenedSceneDbUrl && lastOpenedSceneDbUrl.startsWith("db://")) {
        return { dbUrl: lastOpenedSceneDbUrl, source: "last_open_scene_mcp" };
    }
    try {
        const sel = Editor.Selection.getSelected("scene");
        const id = Array.isArray(sel) && sel.length ? String(sel[0]).trim() : "";
        if (id) {
            const url = (await Editor.Message.request("asset-db", "query-url", id));
            if (url && url.startsWith("db://"))
                return { dbUrl: url, source: "editor_selection_scene" };
        }
    }
    catch (_) { }
    try {
        const last = Editor.Selection.getLastSelected("scene");
        if (typeof last === "string" && last.trim()) {
            const url = (await Editor.Message.request("asset-db", "query-url", last.trim()));
            if (url && url.startsWith("db://"))
                return { dbUrl: url, source: "editor_last_selected_scene" };
        }
    }
    catch (_) { }
    return null;
}
function getMcpBridgeVersion() {
    if (mcpBridgeVersionCache)
        return mcpBridgeVersionCache;
    try {
        const pkgPath = path.join(__dirname, "..", "package.json");
        mcpBridgeVersionCache = JSON.parse((0, fs_1.readFileSync)(pkgPath, "utf8")).version;
    }
    catch (_a) {
        mcpBridgeVersionCache = "unknown";
    }
    return mcpBridgeVersionCache;
}
/** Prefab asset uuid from prefabUuid / prefabPath / assetPath (not the generic `uuid` key — avoids clashing with node ids). */
async function resolvePrefabAssetInput(payload) {
    var _a, _b, _c, _d, _e;
    const u = (_c = (_b = (_a = payload.prefabUuid) !== null && _a !== void 0 ? _a : payload.prefab_uuid) !== null && _b !== void 0 ? _b : payload.assetUuid) !== null && _c !== void 0 ? _c : payload.prefabAssetUuid;
    const p = (_e = (_d = payload.prefabPath) !== null && _d !== void 0 ? _d : payload.prefab_path) !== null && _e !== void 0 ? _e : payload.assetPath;
    if (u != null && String(u).trim())
        return String(u).trim();
    if (p != null && String(p).trim())
        return (0, utils_1.resolveAssetPathToUuid)(String(p).trim());
    throw new Error("Missing prefab asset: pass prefabUuid or prefabPath / assetPath (e.g. assets/prefabs/Hero.prefab)");
}
async function assertLooksLikePrefabAsset(uuid) {
    var _a, _b, _c, _d;
    try {
        const info = (await Editor.Message.request("asset-db", "query-asset-info", uuid));
        if (!info || typeof info !== "object")
            return;
        const t = String((_c = (_b = (_a = info.type) !== null && _a !== void 0 ? _a : info.ctor) !== null && _b !== void 0 ? _b : info.__type__) !== null && _c !== void 0 ? _c : "").trim();
        if (t && !/prefab/i.test(t)) {
            throw new Error("Resolved asset is not a Prefab. Use query_assets with extname [\".prefab\"] or pass a .prefab path.");
        }
    }
    catch (e) {
        if ((_d = e === null || e === void 0 ? void 0 : e.message) === null || _d === void 0 ? void 0 : _d.includes("not a Prefab"))
            throw e;
    }
}
/**
 * Prefab asset reference for query/delete (do not use node uuid here).
 * Accepts prefabUuid / assetUuid, or path / prefabPath / assetPath.
 */
function resolvePrefabRefPayload(payload) {
    var _a, _b, _c, _d, _e, _f;
    const u = (_c = (_b = (_a = payload.prefabUuid) !== null && _a !== void 0 ? _a : payload.prefab_uuid) !== null && _b !== void 0 ? _b : payload.assetUuid) !== null && _c !== void 0 ? _c : payload.asset_uuid;
    const p = (_f = (_e = (_d = payload.prefabPath) !== null && _d !== void 0 ? _d : payload.prefab_path) !== null && _e !== void 0 ? _e : payload.path) !== null && _f !== void 0 ? _f : payload.assetPath;
    if (u != null && String(u).trim())
        return String(u).trim();
    if (p != null && String(p).trim())
        return String(p).trim();
    throw new Error("Missing prefab reference: prefabUuid (or assetUuid), or path / prefabPath");
}
/** Existing prefab target for update_prefab (node uuid lives in uuid / nodeUuid). */
function resolvePrefabTargetForUpdate(payload) {
    var _a, _b, _c, _d, _e, _f, _g;
    const u = (_c = (_b = (_a = payload.prefabUuid) !== null && _a !== void 0 ? _a : payload.prefab_uuid) !== null && _b !== void 0 ? _b : payload.targetPrefabUuid) !== null && _c !== void 0 ? _c : payload.target_prefab_uuid;
    const p = (_g = (_f = (_e = (_d = payload.prefabPath) !== null && _d !== void 0 ? _d : payload.prefab_path) !== null && _e !== void 0 ? _e : payload.targetPath) !== null && _f !== void 0 ? _f : payload.target_path) !== null && _g !== void 0 ? _g : payload.target_prefab_path;
    if (u != null && String(u).trim())
        return String(u).trim();
    if (p != null && String(p).trim())
        return String(p).trim();
    throw new Error("Missing prefab target: prefabUuid or prefabPath / targetPath for the existing .prefab asset");
}
async function queryPrefabAssetStrict(ref) {
    var _a, _b, _c, _d;
    const r = (0, utils_1.toAssetDbUrlIfPathLike)(ref);
    const info = (await Editor.Message.request("asset-db", "query-asset-info", r));
    if (!info || typeof info !== "object")
        throw new Error("Prefab asset not found");
    const uuid = String((_b = (_a = info.uuid) !== null && _a !== void 0 ? _a : info.__uuid__) !== null && _b !== void 0 ? _b : "").trim();
    if (!uuid)
        throw new Error("Prefab asset has no uuid");
    const t = String((_d = (_c = info.type) !== null && _c !== void 0 ? _c : info.ctor) !== null && _d !== void 0 ? _d : "").trim();
    if (!t || !/prefab/i.test(t)) {
        throw new Error(`Asset is not a Prefab (type=${t || "unknown"})`);
    }
    return { uuid, info };
}
function prefabDbUrlFromAssetInfo(info, fallbackRef) {
    const url = info.url != null ? String(info.url) : "";
    if (url.startsWith("db://"))
        return url;
    const p = info.path != null ? String(info.path).replace(/\\/g, "/") : "";
    if (p.startsWith("db://"))
        return p;
    if (p.startsWith("assets/"))
        return (0, utils_1.toAssetDbUrl)(p);
    return fallbackRef.startsWith("db://") ? fallbackRef : (0, utils_1.toAssetDbUrlIfPathLike)(fallbackRef);
}
async function createPrefabFromNodeCore(nodeUuid, savePathInput) {
    let savePath = savePathInput.trim().replace(/\\/g, "/");
    if (!savePath.endsWith(".prefab"))
        savePath += ".prefab";
    const dbUrl = savePath.startsWith("db://") ? savePath : (0, utils_1.toAssetDbUrl)(savePath);
    let assetInfo;
    try {
        assetInfo = await Editor.Message.request("scene", "create-prefab", nodeUuid, dbUrl);
    }
    catch (errDb) {
        try {
            assetInfo = await Editor.Message.request("scene", "create-prefab", nodeUuid, savePath);
        }
        catch (_a) {
            throw errDb;
        }
    }
    try {
        const folder = dbUrl.replace(/\/[^/]+$/, "");
        if (folder.startsWith("db://") && folder.length > "db://x".length) {
            await Editor.Message.request("asset-db", "refresh-asset", folder);
        }
    }
    catch (_) { }
    return { dbUrl, assetInfo };
}
/** Try Creator editor create-node option shapes for “drop prefab in hierarchy”. */
async function instantiatePrefabRootNode(prefabUuid, parent) {
    const p = (parent === null || parent === void 0 ? void 0 : parent.trim()) || undefined;
    const strategies = [
        { name: "assetUuid", opts: { parent: p, assetUuid: prefabUuid } },
        { name: "prefab", opts: { parent: p, prefab: prefabUuid } },
        { name: "prefabUuid", opts: { parent: p, prefabUuid: prefabUuid } },
        { name: "type_uuid_legacy", opts: { parent: p, type: prefabUuid } },
    ];
    let lastErr = "";
    for (const { name, opts } of strategies) {
        try {
            const id = (await Editor.Message.request("scene", "create-node", opts));
            if (typeof id === "string" && id.length > 8)
                return { nodeUuid: id, strategy: name };
        }
        catch (e) {
            lastErr = (e === null || e === void 0 ? void 0 : e.message) || String(e);
        }
    }
    throw new Error(lastErr
        ? `Editor rejected all prefab create-node strategies: ${lastErr}`
        : "Editor rejected all prefab create-node strategies");
}
function nodeDumpLooksPrefabLinked(dump) {
    var _a;
    if (!dump || typeof dump !== "object")
        return false;
    const v = dump.value !== undefined && typeof dump.value === "object" ? dump.value : dump;
    for (const k of ["_prefab", "prefab", "__prefab__"]) {
        const x = (_a = dump[k]) !== null && _a !== void 0 ? _a : v[k];
        if (x != null && typeof x === "object")
            return true;
    }
    const ch = dump.children;
    return Array.isArray(ch) && ch.length > 0;
}
/** Fallback when create-node did not expand the template — link PrefabInfo on root. */
async function trySetNodePrefabInfo(nodeUuid, prefabUuid) {
    const attempts = [
        { path: "prefab", dump: { type: "cc.PrefabInfo", value: { __uuid__: prefabUuid } } },
        {
            path: "_prefab",
            dump: {
                type: "cc.PrefabInfo",
                value: {
                    __uuid__: prefabUuid,
                    fileId: "",
                    instance: null,
                    targetOverrides: null,
                    nestedPrefabInstanceRoots: null,
                },
            },
        },
    ];
    for (const { path, dump } of attempts) {
        try {
            const ok = await Editor.Message.request("scene", "set-property", {
                uuid: nodeUuid,
                path,
                dump: dump,
                record: true,
            });
            if (ok === true)
                return true;
        }
        catch (_) { }
    }
    return false;
}
/**
 * JSON error for POST /command. Default HTTP 200 so MCP `fetch` always returns a body
 * models can parse; use non-200 only for invalid request envelope (e.g. unknown action).
 */
function sendErrorRes(res, message, code = 200, extras) {
    console.error("[MCP Bridge Error] " + message);
    res.setHeader("Content-Type", "application/json");
    res.writeHead(code);
    res.end(JSON.stringify(Object.assign({ status: "error", message }, extras)));
}
async function dispatchPostCommand(res, data) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0, _1, _2, _3, _4, _5, _6, _7, _8, _9, _10, _11, _12, _13, _14, _15, _16, _17, _18, _19, _20, _21, _22, _23, _24, _25, _26;
    try {
        const action = data.action != null ? String(data.action).trim() : "";
        const payload = (data.payload || {});
        if (!action) {
            res.writeHead(200);
            res.end(JSON.stringify({
                status: "success",
                message: "No action",
                hint: "Pass action and payload; see GET /actions for available commands",
            }));
            return;
        }
        console.log("[MCP Bridge] Command: " + action + " | Payload: " + JSON.stringify(payload));
        // --- ping ---
        if (action === "ping") {
            res.writeHead(200);
            res.end(JSON.stringify({
                status: "success",
                message: "Cocos Editor OK",
                editorVersion: Editor.App.version,
                bridgeVersion: getMcpBridgeVersion(),
            }));
            return;
        }
        // --- Read-only editor context (project path, scene root, selection) ---
        if (action === "query_editor_context") {
            try {
                const context = await (0, utils_1.queryEditorContextMcp)(getMcpBridgeVersion());
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign({ status: "success" }, context)));
            }
            catch (err) {
                sendErrorRes(res, `query_editor_context failed: ${err.message}`);
            }
            return;
        }
        // --- Read-only uuid ↔ db url ↔ fs path (asset-db) ---
        if (action === "resolve_asset_location") {
            try {
                const out = await (0, utils_1.resolveAssetLocationForMcp)({
                    uuid: payload.uuid,
                    url: payload.url,
                    path: payload.path,
                });
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", asset: out }));
            }
            catch (err) {
                sendErrorRes(res, `resolve_asset_location failed: ${err.message}`);
            }
            return;
        }
        // --- Console errors only (structured) ---
        if (action === "get_console_error_summary") {
            try {
                let list = Editor.Logger.query();
                const since = typeof payload.since === "number" ? payload.since : undefined;
                if (since !== undefined) {
                    list = list.filter((e) => e.time > since);
                }
                list = list.filter((e) => e.type === "error");
                const total = list.length;
                const defaultLimit = 50;
                const lim = typeof payload.limit === "number" && payload.limit > 0
                    ? Math.min(Math.floor(payload.limit), 500)
                    : defaultLimit;
                const slice = list.slice(-lim);
                const includeStack = payload.includeStack === true;
                const errors = slice.map((e) => (Object.assign({ time: e.time, type: e.type, message: e.message }, (includeStack && e.stack ? { stack: e.stack } : {}))));
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "success",
                    errors,
                    count: errors.length,
                    totalErrorsMatching: total,
                }));
            }
            catch (err) {
                sendErrorRes(res, `get_console_error_summary failed: ${err.message}`);
            }
            return;
        }
        // --- 1. Create node ---
        if (action === "create_node") {
            try {
                const nodeName = payload.name || "AI_Node";
                const parentUuid = payload.parent || undefined;
                // Create node
                const nodeUuid = await Editor.Message.request("scene", "create-node", {
                    parent: parentUuid,
                });
                // Set node name immediately
                await Editor.Message.request("scene", "set-property", {
                    uuid: nodeUuid,
                    path: "name",
                    dump: { type: "string", value: nodeName }
                });
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", uuid: nodeUuid, message: `Node [${nodeName}] created` }));
            }
            catch (err) {
                sendErrorRes(res, `Create failed: ${err.message}`);
            }
            return;
        }
        // --- 2. Delete node ---
        if (action === "delete_node") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing uuid");
                const uuids = Array.isArray(payload.uuid) ? payload.uuid : [payload.uuid];
                const ids = uuids.map((id) => String(id).trim()).filter(Boolean);
                if (!ids.length)
                    throw new Error("Invalid uuid");
                await Editor.Message.request("scene", "remove-node", { uuid: ids.length === 1 ? ids[0] : ids });
                for (const id of ids) {
                    try {
                        Editor.Message.broadcast("scene:notify-node-changed", id);
                    }
                    catch (_) { }
                }
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Node(s) removed" }));
            }
            catch (err) {
                sendErrorRes(res, `Delete failed: ${err.message}`);
            }
            return;
        }
        // --- Universal property writer: use native paths from query_node_inspector; do not replace dots with slashes ---
        if (action === "update_node") {
            try {
                const { uuid, path, type, value } = payload;
                if (!uuid || !path || value === undefined)
                    throw new Error("Missing uuid, path, or value");
                const nodeUuid = String(uuid).trim();
                const pathStr = String(path).trim();
                let dumpType = type;
                if (!dumpType) {
                    if (typeof value === "number")
                        dumpType = "cc.Float";
                    else if (typeof value === "boolean")
                        dumpType = "cc.Boolean";
                    else if (typeof value === "string")
                        dumpType = "cc.String";
                    else if (value && typeof value === "object") {
                        const v = value;
                        if (v.uuid != null || v.__uuid__ != null)
                            dumpType = pathStr.toLowerCase().includes("spriteframe") ? "cc.SpriteFrame" : "cc.Asset";
                        else if ("r" in v && "g" in v && "b" in v)
                            dumpType = "cc.Color";
                        else if ("width" in v && "height" in v)
                            dumpType = "cc.Size";
                        else if ("x" in v && "y" in v && "z" in v)
                            dumpType = "cc.Vec3";
                        else if ("x" in v && "y" in v && !("z" in v) && !("width" in v))
                            dumpType = "cc.Vec2";
                        else
                            dumpType = "cc.Object";
                    }
                    else {
                        dumpType = "cc.String";
                    }
                }
                let dumpValue = value;
                if (value && typeof value === "object") {
                    const u = (_a = value.uuid) !== null && _a !== void 0 ? _a : value.__uuid__;
                    if (u != null) {
                        let resolvedUuid = String(u).trim();
                        if (dumpType === "cc.SpriteFrame" && !resolvedUuid.includes("@")) {
                            try {
                                resolvedUuid = await (0, utils_1.resolveSpriteFrameUuid)(resolvedUuid);
                            }
                            catch (e) {
                                res.writeHead(200);
                                res.end(JSON.stringify({
                                    status: "error",
                                    action: "update_node",
                                    message: e.message || "SpriteFrame resolve failed",
                                    set_status: "failed",
                                    reason: "resource_not_found_or_invalid",
                                }));
                                return;
                            }
                        }
                        dumpValue = { uuid: resolvedUuid, __uuid__: resolvedUuid };
                    }
                }
                const dump = { type: dumpType, value: dumpValue };
                const ok = await Editor.Message.request("scene", "set-property", {
                    uuid: nodeUuid,
                    path: pathStr,
                    dump: dump,
                    record: true,
                });
                if (ok === false) {
                    res.writeHead(200);
                    res.end(JSON.stringify({
                        status: "error",
                        action: "update_node",
                        message: `Property [${pathStr}] rejected by engine; check type (${dumpType}) or value`,
                        set_status: "failed",
                        reason: "engine_rejected",
                        hint: "Use query_node_inspector for exact path and dump types.",
                    }));
                    return;
                }
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: `Property [${pathStr}] updated with type ${dumpType}`, set_status: "success" }));
            }
            catch (err) {
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "error",
                    action: "update_node",
                    message: `update_node failed: ${err.message}`,
                    set_status: "failed",
                    reason: err.message && /\u4e0d\u5b58\u5728|undefined|width/.test(err.message) ? "resource_not_found_or_invalid" : "engine_error",
                }));
            }
            return;
        }
        // --- Select node(s) for Inspector---
        if (action === "select_node") {
            try {
                const uuid = payload.uuid;
                if (uuid == null)
                    throw new Error("Missing uuid");
                const uuids = Array.isArray(uuid) ? uuid : [uuid];
                const valid = uuids.filter((id) => id != null && String(id).trim() !== "");
                if (!valid.length)
                    throw new Error("Invalid uuid");
                Editor.Selection.select("node", valid.length === 1 ? valid[0] : valid);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Node(s) selected; Inspector updated", count: valid.length }));
            }
            catch (err) {
                sendErrorRes(res, `Select failed: ${err.message}`);
            }
            return;
        }
        // --- Batch set-property calls with same type inference as update_node ---
        if (action === "update_node_properties") {
            try {
                const nodeUuid = payload.uuid != null ? String(payload.uuid).trim() : "";
                const properties = payload.properties;
                const types = (payload.types || {});
                if (!nodeUuid)
                    throw new Error("Missing uuid");
                if (!properties || typeof properties !== "object" || Array.isArray(properties))
                    throw new Error("Missing properties object");
                const entries = Object.entries(properties);
                if (!entries.length)
                    throw new Error("properties is empty");
                const updated = [];
                const failed = [];
                for (const [path, value] of entries) {
                    if (path === "" || value === undefined)
                        continue;
                    const pathStr = String(path).trim();
                    let dumpType = types[pathStr];
                    if (!dumpType) {
                        if (typeof value === "number")
                            dumpType = "cc.Float";
                        else if (typeof value === "boolean")
                            dumpType = "cc.Boolean";
                        else if (typeof value === "string")
                            dumpType = "cc.String";
                        else if (value && typeof value === "object") {
                            const v = value;
                            if (v.uuid != null || v.__uuid__ != null)
                                dumpType = pathStr.toLowerCase().includes("spriteframe") ? "cc.SpriteFrame" : "cc.Asset";
                            else if ("r" in v && "g" in v && "b" in v)
                                dumpType = "cc.Color";
                            else if ("width" in v && "height" in v)
                                dumpType = "cc.Size";
                            else if ("x" in v && "y" in v && "z" in v)
                                dumpType = "cc.Vec3";
                            else if ("x" in v && "y" in v && !("z" in v) && !("width" in v))
                                dumpType = "cc.Vec2";
                            else
                                dumpType = "cc.Object";
                        }
                        else {
                            dumpType = "cc.String";
                        }
                    }
                    let dumpValue = value;
                    if (value && typeof value === "object") {
                        const u = (_b = value.uuid) !== null && _b !== void 0 ? _b : value.__uuid__;
                        if (u != null) {
                            let resolvedUuid = String(u).trim();
                            if (dumpType === "cc.SpriteFrame" && !resolvedUuid.includes("@")) {
                                try {
                                    resolvedUuid = await (0, utils_1.resolveSpriteFrameUuid)(resolvedUuid);
                                }
                                catch (e) {
                                    failed.push({ path: pathStr, reason: e.message || "resource_not_found_or_invalid" });
                                    continue;
                                }
                            }
                            dumpValue = { uuid: resolvedUuid, __uuid__: resolvedUuid };
                        }
                    }
                    const dump = { type: dumpType, value: dumpValue };
                    try {
                        const ok = await Editor.Message.request("scene", "set-property", {
                            uuid: nodeUuid,
                            path: pathStr,
                            dump: dump,
                            record: true,
                        });
                        if (ok === true) {
                            updated.push(pathStr);
                        }
                        else {
                            failed.push({ path: pathStr, reason: "engine_rejected" });
                        }
                    }
                    catch (e) {
                        failed.push({ path: pathStr, reason: e.message || "engine_error" });
                    }
                }
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                const setStatus = failed.length === 0 ? "success" : (updated.length > 0 ? "partial" : "failed");
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: failed.length === 0 ? "success" : "error",
                    action: "update_node_properties",
                    message: failed.length === 0 ? `Updated ${updated.length} properties` : `Updated ${updated.length} properties, ${failed.length} failed`,
                    set_status: setStatus,
                    updated,
                    failed: failed.length ? failed : undefined,
                    hint: failed.length > 0
                        ? "Inspect failed[].reason; fix paths/types with query_node_inspector, then retry failed keys only."
                        : undefined,
                }));
            }
            catch (err) {
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "error",
                    action: "update_node_properties",
                    message: `update_node_properties failed: ${err.message}`,
                    set_status: "failed",
                    reason: "validation_or_internal_error",
                }));
            }
            return;
        }
        // --- add_component (Graphics vs Sprite guard) ---
        if (action === "add_component") {
            try {
                const { uuid, componentName } = payload;
                if (!uuid || !componentName)
                    throw new Error("Missing uuid or componentName");
                const nodeUuid = String(uuid).trim();
                const rawName = String(componentName).trim();
                const { component: compName, resolvedFrom } = await (0, utils_1.resolveComponentForAddComponent)(rawName);
                if (compName === "cc.Graphics") {
                    const dump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const rawComps = dump === null || dump === void 0 ? void 0 : dump.__comps__;
                    const compsArr = Array.isArray(rawComps) ? rawComps : (rawComps && typeof rawComps === "object" ? Object.keys(rawComps).filter((k) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k) => rawComps[k]) : []);
                    const hasSprite = compsArr.some((c) => String((0, utils_1.getCompType)(c)).toLowerCase().includes("sprite"));
                    if (hasSprite) {
                        sendErrorRes(res, "Node already has cc.Sprite; only one renderer per node. Remove Sprite before adding Graphics.", 400);
                        return;
                    }
                }
                if (compName.toLowerCase() === "cc.uitransform") {
                    const dump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const rawComps = dump === null || dump === void 0 ? void 0 : dump.__comps__;
                    const compsArr = Array.isArray(rawComps) ? rawComps : (rawComps && typeof rawComps === "object" ? Object.keys(rawComps).filter((k) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k) => rawComps[k]) : []);
                    const hasUi = compsArr.some((c) => String((0, utils_1.getCompType)(c)).toLowerCase().includes("uitransform"));
                    if (hasUi) {
                        res.writeHead(200);
                        res.end(JSON.stringify({
                            status: "success",
                            message: "Node already has cc.UITransform (Creator adds it on new UI nodes); skipped",
                            skipped: true,
                        }));
                        return;
                    }
                }
                const skipVerify = payload.skip_verify === true;
                const beforeDump = skipVerify ? null : await Editor.Message.request("scene", "query-node", nodeUuid);
                await Editor.Message.request("scene", "create-component", {
                    uuid: nodeUuid,
                    component: compName,
                });
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                if (!skipVerify && beforeDump != null) {
                    const afterDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const check = (0, utils_1.verifyCreateComponentEffect)(beforeDump, afterDump, compName, resolvedFrom);
                    if (!check.ok) {
                        res.writeHead(200);
                        res.end(JSON.stringify({
                            status: "error",
                            action: "add_component",
                            message: check.reason,
                            reason: "component_not_visible_in_scene_dump",
                            set_status: "failed",
                            componentCountBefore: check.componentCountBefore,
                            componentCountAfter: check.componentCountAfter,
                            create_component_arg: compName,
                            resolved_from: resolvedFrom,
                            hint: "Fix compilation / script extends Component / uuid; or pass skip_verify=true to force legacy success (not recommended). query_node_info(__comps__) and get_console_error_summary.",
                        }));
                        return;
                    }
                }
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign(Object.assign({ status: "success", message: `Component [${compName}] added`, create_component_arg: compName }, (resolvedFrom !== "engine" && rawName !== compName
                    ? { resolved_from: resolvedFrom, component_input: rawName }
                    : resolvedFrom !== "engine"
                        ? { resolved_from: resolvedFrom }
                        : {})), (skipVerify ? { skip_verify: true } : {}))));
            }
            catch (err) {
                const msg = (err === null || err === void 0 ? void 0 : err.message) || "";
                if (/ctor\s+with\s+name\s+.*is\s+not\s+child\s+class\s+of\s+Component/i.test(msg) || /not\s+child\s+class\s+of\s+Component/i.test(msg)) {
                    sendErrorRes(res, "Scripts compiling; retry in a few seconds", 503);
                    return;
                }
                sendErrorRes(res, `Add component failed (scripts may still be compiling): ${msg}`);
            }
            return;
        }
        // --- remove_component (Editor scene.remove-component uses component instance uuid) ---
        if (action === "remove_component") {
            try {
                const nodeUuid = ((_d = (_c = payload.uuid) !== null && _c !== void 0 ? _c : payload.nodeUuid) !== null && _d !== void 0 ? _d : "").toString().trim();
                const componentUuid = payload.componentUuid != null ? String(payload.componentUuid).trim() : "";
                const componentIndex = payload.componentIndex !== undefined && payload.componentIndex !== null
                    ? Math.floor(Number(payload.componentIndex))
                    : undefined;
                let instanceUuid = componentUuid;
                if (!instanceUuid) {
                    if (!nodeUuid)
                        throw new Error("Missing uuid (node)");
                    if (componentIndex === undefined || Number.isNaN(componentIndex)) {
                        throw new Error("Provide componentUuid (from query_node dump) or componentIndex (0-based)");
                    }
                    const dump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const comps = (0, utils_1.normalizeNodeCompsArray)(dump);
                    if (componentIndex < 0 || componentIndex >= comps.length) {
                        throw new Error(`componentIndex ${componentIndex} out of range (${comps.length} components)`);
                    }
                    instanceUuid = (0, utils_1.extractComponentInstanceUuid)(comps[componentIndex]) || "";
                    if (!instanceUuid) {
                        throw new Error("Could not read component instance uuid from dump; pass componentUuid from query_node_info __comps__ entry");
                    }
                }
                await Editor.Message.request("scene", "remove-component", { uuid: instanceUuid });
                if (nodeUuid)
                    (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Component removed", componentUuid: instanceUuid }));
            }
            catch (err) {
                sendErrorRes(res, `remove_component failed: ${err.message}`);
            }
            return;
        }
        // --- 5. Find node by name ---
        if (action === "query_node") {
            try {
                const tree = await Editor.Message.request("scene", "query-node-tree");
                let foundUuid = null;
                const search = (nodes) => {
                    for (const n of nodes) {
                        if (n.name === payload.name) {
                            foundUuid = n.uuid;
                            return true;
                        }
                        if (n.children && search(n.children))
                            return true;
                    }
                };
                search(Array.isArray(tree) ? tree : [tree]);
                if (foundUuid) {
                    res.writeHead(200);
                    res.end(JSON.stringify({ status: "success", uuid: foundUuid }));
                }
                else {
                    res.writeHead(404);
                    res.end(JSON.stringify({ status: "error", message: "Node not found" }));
                }
            }
            catch (err) {
                sendErrorRes(res, `Query failed: ${err.message}`);
            }
            return;
        }
        // --- 6. Full scene tree ---
        if (action === "query_tree") {
            try {
                const sceneAssetUuid = payload.scene_asset_uuid != null ? String(payload.scene_asset_uuid).trim() : "";
                let sceneOpened;
                if (sceneAssetUuid) {
                    await Editor.Message.request("scene", "open-scene", sceneAssetUuid);
                    lastOpenedSceneAssetUuid = sceneAssetUuid;
                    try {
                        lastOpenedSceneDbUrl =
                            (await Editor.Message.request("asset-db", "query-url", sceneAssetUuid)) ||
                                undefined;
                    }
                    catch (_27) {
                        lastOpenedSceneDbUrl = undefined;
                    }
                    sceneOpened = sceneAssetUuid;
                }
                const tree = await Editor.Message.request("scene", "query-node-tree");
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign({ status: "success", tree }, (sceneOpened
                    ? {
                        scene_opened: sceneOpened,
                        hint: "scene_asset_uuid triggers open-scene first; the editor active scene is now this asset.",
                    }
                    : {}))));
            }
            catch (err) {
                sendErrorRes(res, `Get scene tree failed: ${err.message}`);
            }
            return;
        }
        if (action === "query_node_info") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing uuid");
                const uuid = String(payload.uuid).trim();
                const dump = await Editor.Message.request("scene", "query-node", uuid);
                const result = { status: "success", dump };
                if (payload.inspector === true) {
                    result.inspector = (0, utils_1.buildNodeInspectorSummary)(dump, uuid);
                }
                res.writeHead(200);
                res.end(JSON.stringify(result));
            }
            catch (err) {
                sendErrorRes(res, `query_node_info failed: ${err.message}`);
            }
            return;
        }
        if (action === "query_node_inspector") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing uuid");
                const uuid = String(payload.uuid).trim();
                const dump = await Editor.Message.request("scene", "query-node", uuid);
                const inspector = (0, utils_1.buildNodeInspectorSummary)(dump, uuid);
                const result = { status: "success", inspector };
                if (payload.includeDump === true)
                    result.dump = dump;
                res.writeHead(200);
                res.end(JSON.stringify(result));
            }
            catch (err) {
                sendErrorRes(res, `query_node_inspector failed: ${err.message}`);
            }
            return;
        }
        // --- Get console logs ---
        if (action === "get_console_logs") {
            try {
                let list = Editor.Logger.query();
                const typeFilter = payload.type;
                if (typeFilter && ["log", "info", "warn", "error"].includes(typeFilter)) {
                    list = list.filter((e) => e.type === typeFilter);
                }
                const since = payload.since;
                if (typeof since === "number") {
                    list = list.filter((e) => e.time > since);
                }
                const limit = payload.limit;
                if (typeof limit === "number" && limit > 0) {
                    list = list.slice(-limit);
                }
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", logs: list, count: list.length }));
            }
            catch (err) {
                sendErrorRes(res, `Get logs failed: ${err.message}`);
            }
            return;
        }
        // --- Query assets (fallback patterns if empty)---
        if (action === "query_assets") {
            try {
                const options = {};
                if (payload.pattern != null)
                    options.pattern = payload.pattern;
                if (payload.extname != null) {
                    options.extname = Array.isArray(payload.extname) ? payload.extname : [payload.extname];
                }
                if (payload.ccType != null) {
                    options.ccType = Array.isArray(payload.ccType) ? payload.ccType : [payload.ccType];
                }
                let list = await Editor.Message.request("asset-db", "query-assets", options);
                if (!Array.isArray(list))
                    list = [];
                if (list.length === 0 && payload.pattern != null) {
                    const fallbacks = ["db://assets/**", "assets/**", "**"];
                    for (const fp of fallbacks) {
                        const opt = Object.assign(Object.assign({}, options), { pattern: fp });
                        const next = await Editor.Message.request("asset-db", "query-assets", opt);
                        if (Array.isArray(next) && next.length > 0) {
                            list = next;
                            break;
                        }
                    }
                }
                const limit = payload.limit;
                if (typeof limit === "number" && limit > 0) {
                    list = list.slice(0, limit);
                }
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", assets: list, count: list.length }));
            }
            catch (err) {
                sendErrorRes(res, `query_assets failed: ${err.message}`);
            }
            return;
        }
        // --- Set parent ---
        if (action === "set_parent") {
            try {
                const raw = Array.isArray(payload.uuids) ? payload.uuids : [payload.uuids];
                const uuids = raw.filter((id) => id != null && String(id).trim() !== "");
                if (!uuids.length || !payload.parent)
                    throw new Error("Missing uuids or parent");
                const result = await Editor.Message.request("scene", "set-parent", {
                    parent: payload.parent,
                    uuids,
                    keepWorldTransform: payload.keepWorldTransform === true,
                });
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", uuids: result, message: "Parent updated" }));
            }
            catch (err) {
                sendErrorRes(res, `set_parent failed: ${err.message}`);
            }
            return;
        }
        // --- Set sibling index under parent ---
        if (action === "set_node_order") {
            try {
                const nodeUuid = ((_f = (_e = payload.uuid) !== null && _e !== void 0 ? _e : payload.nodeUuid) !== null && _f !== void 0 ? _f : "").toString().trim();
                let parentUuid = ((_h = (_g = payload.parent) !== null && _g !== void 0 ? _g : payload.parentUuid) !== null && _h !== void 0 ? _h : "").toString().trim();
                const toIndex = typeof payload.index === "number" ? Math.max(0, Math.floor(payload.index)) : NaN;
                if (!nodeUuid)
                    throw new Error("Missing uuid");
                if (Number.isNaN(toIndex))
                    throw new Error("Missing index (number)");
                const getChildUuid = (c) => {
                    var _a, _b, _c;
                    if (c == null)
                        return "";
                    if (typeof c === "string")
                        return c.trim();
                    if (typeof c === "object") {
                        const u = (_b = (_a = c.uuid) !== null && _a !== void 0 ? _a : c.__uuid__) !== null && _b !== void 0 ? _b : (c.value && ((_c = c.value.uuid) !== null && _c !== void 0 ? _c : c.value.__uuid__));
                        return u != null ? String(u).trim() : "";
                    }
                    return "";
                };
                const getParentChildren = (dump) => {
                    if (dump && Array.isArray(dump.children))
                        return { children: dump.children, path: "children" };
                    if (dump && dump.value && Array.isArray(dump.value.children))
                        return { children: dump.value.children, path: "value.children" };
                    return { children: [], path: "children" };
                };
                let parentDump = parentUuid ? await Editor.Message.request("scene", "query-node", parentUuid) : null;
                let { children: rawChildren, path } = parentDump ? getParentChildren(parentDump) : { children: [], path: "children" };
                let fromIndex = rawChildren.findIndex((c) => getChildUuid(c) === nodeUuid);
                if (fromIndex < 0) {
                    const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const resolvedParent = nodeDump && ((_j = nodeDump.parent) !== null && _j !== void 0 ? _j : (_k = nodeDump.value) === null || _k === void 0 ? void 0 : _k.parent);
                    const parentId = resolvedParent != null ? (typeof resolvedParent === "string" ? resolvedParent : ((_o = (_l = resolvedParent.uuid) !== null && _l !== void 0 ? _l : (_m = resolvedParent.value) === null || _m === void 0 ? void 0 : _m.uuid) !== null && _o !== void 0 ? _o : resolvedParent.__uuid__)) : "";
                    if (parentId) {
                        parentUuid = String(parentId).trim();
                        parentDump = await Editor.Message.request("scene", "query-node", parentUuid);
                        const next = getParentChildren(parentDump);
                        rawChildren = next.children;
                        path = next.path;
                        fromIndex = rawChildren.findIndex((c) => getChildUuid(c) === nodeUuid);
                    }
                }
                if (fromIndex < 0)
                    throw new Error(`Node not under parent or no children: uuid=${nodeUuid} (resolved parent from node)`);
                const offset = toIndex - fromIndex;
                if (offset === 0) {
                    res.writeHead(200);
                    res.end(JSON.stringify({ status: "success", message: "Order unchanged", index: fromIndex }));
                    return;
                }
                const ok = await Editor.Message.request("scene", "move-array-element", {
                    uuid: parentUuid,
                    path,
                    target: fromIndex,
                    offset,
                });
                if (ok !== true)
                    throw new Error("move-array-element returned false");
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: `Order set to index ${toIndex}`, fromIndex, toIndex }));
            }
            catch (err) {
                sendErrorRes(res, `set_node_order failed: ${err.message}`);
            }
            return;
        }
        // --- Move node order among siblings ---
        if (action === "move_node_order") {
            try {
                const nodeUuid = ((_q = (_p = payload.uuid) !== null && _p !== void 0 ? _p : payload.nodeUuid) !== null && _q !== void 0 ? _q : "").toString().trim();
                let parentUuid = ((_s = (_r = payload.parent) !== null && _r !== void 0 ? _r : payload.parentUuid) !== null && _s !== void 0 ? _s : "").toString().trim();
                const offset = typeof payload.offset === "number" ? Math.floor(payload.offset) : NaN;
                if (!nodeUuid)
                    throw new Error("Missing uuid");
                if (Number.isNaN(offset) || offset === 0)
                    throw new Error("Missing offset (non-zero integer, e.g. -1 or 1)");
                const getChildUuidM = (c) => {
                    var _a, _b, _c;
                    if (c == null)
                        return "";
                    if (typeof c === "string")
                        return c.trim();
                    if (typeof c === "object") {
                        const u = (_b = (_a = c.uuid) !== null && _a !== void 0 ? _a : c.__uuid__) !== null && _b !== void 0 ? _b : (c.value && ((_c = c.value.uuid) !== null && _c !== void 0 ? _c : c.value.__uuid__));
                        return u != null ? String(u).trim() : "";
                    }
                    return "";
                };
                const getParentChildrenM = (dump) => {
                    if (dump && Array.isArray(dump.children))
                        return { children: dump.children, path: "children" };
                    if (dump && dump.value && Array.isArray(dump.value.children))
                        return { children: dump.value.children, path: "value.children" };
                    return { children: [], path: "children" };
                };
                let parentDump = parentUuid ? await Editor.Message.request("scene", "query-node", parentUuid) : null;
                let { children: rawChildrenM, path: pathM } = parentDump ? getParentChildrenM(parentDump) : { children: [], path: "children" };
                let fromIndex = rawChildrenM.findIndex((c) => getChildUuidM(c) === nodeUuid);
                if (fromIndex < 0) {
                    const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const resolvedParent = nodeDump && ((_t = nodeDump.parent) !== null && _t !== void 0 ? _t : (_u = nodeDump.value) === null || _u === void 0 ? void 0 : _u.parent);
                    const parentId = resolvedParent != null ? (typeof resolvedParent === "string" ? resolvedParent : ((_x = (_v = resolvedParent.uuid) !== null && _v !== void 0 ? _v : (_w = resolvedParent.value) === null || _w === void 0 ? void 0 : _w.uuid) !== null && _x !== void 0 ? _x : resolvedParent.__uuid__)) : "";
                    if (parentId) {
                        parentUuid = String(parentId).trim();
                        parentDump = await Editor.Message.request("scene", "query-node", parentUuid);
                        const next = getParentChildrenM(parentDump);
                        rawChildrenM = next.children;
                        pathM = next.path;
                        fromIndex = rawChildrenM.findIndex((c) => getChildUuidM(c) === nodeUuid);
                    }
                }
                if (fromIndex < 0)
                    throw new Error(`Node not under parent: uuid=${nodeUuid} (resolved parent from node)`);
                const toIndex = Math.max(0, Math.min(rawChildrenM.length - 1, fromIndex + offset));
                if (toIndex === fromIndex) {
                    res.writeHead(200);
                    res.end(JSON.stringify({ status: "success", message: "Already at boundary; order unchanged", index: fromIndex }));
                    return;
                }
                const ok = await Editor.Message.request("scene", "move-array-element", {
                    uuid: parentUuid,
                    path: pathM,
                    target: fromIndex,
                    offset: toIndex - fromIndex,
                });
                if (ok !== true)
                    throw new Error("move-array-element returned false");
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: offset < 0 ? "Moved up" : "Moved down", fromIndex, toIndex }));
            }
            catch (err) {
                sendErrorRes(res, `move_node_order failed: ${err.message}`);
            }
            return;
        }
        // --- Widget full stretch (alignFlags, margins)---
        if (action === "widget_set_full_stretch") {
            try {
                const nodeUuid = ((_z = (_y = payload.uuid) !== null && _y !== void 0 ? _y : payload.nodeUuid) !== null && _z !== void 0 ? _z : "").toString().trim();
                if (!nodeUuid)
                    throw new Error("Missing uuid");
                const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                let comps = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.__comps__;
                if (!Array.isArray(comps))
                    comps = comps ? Object.keys(comps).filter((k) => /^\d+$/.test(k)).map((k) => comps[k]) : [];
                let widgetIdx = -1;
                for (let i = 0; i < comps.length; i++) {
                    const t = (0, utils_1.getCompType)(comps[i]);
                    if (/widget|uiwidget/i.test(t)) {
                        widgetIdx = i;
                        break;
                    }
                }
                if (widgetIdx < 0) {
                    sendErrorRes(res, "widget_set_full_stretch failed: No cc.Widget on node", 200, {
                        action: "widget_set_full_stretch",
                        reason: "precondition_missing",
                        set_status: "failed",
                        hint: 'Add cc.Widget first: add_component with componentName "cc.Widget", then call widget_set_full_stretch again.',
                    });
                    return;
                }
                const base = `components/${widgetIdx}/__value__`;
                const left = typeof payload.left === "number" ? payload.left : 0;
                const right = typeof payload.right === "number" ? payload.right : 0;
                const top = typeof payload.top === "number" ? payload.top : 0;
                const bottom = typeof payload.bottom === "number" ? payload.bottom : 0;
                const setOne = async (pathSuffix, type, value) => {
                    const pathSlash = `${base}/${pathSuffix}`;
                    const dump = { type, value };
                    let ok = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathSlash, dump: dump, record: true });
                    if (ok === false)
                        ok = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathSlash.replace(/\//g, ".").replace("components.", "__comps__.").replace(".__value__.", ".value."), dump: dump, record: true });
                    return ok === true;
                };
                const props = [
                    ["alignFlags", "cc.Integer", 45],
                    ["left", "cc.Float", left],
                    ["right", "cc.Float", right],
                    ["top", "cc.Float", top],
                    ["bottom", "cc.Float", bottom],
                    ["isStretchWidth", "cc.Boolean", true],
                    ["isStretchHeight", "cc.Boolean", true],
                ];
                let allOk = true;
                const failedProps = [];
                for (const [name, typ, val] of props) {
                    const ok = await setOne(name, typ, val);
                    if (!ok) {
                        allOk = false;
                        failedProps.push(name);
                    }
                }
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                if (!allOk) {
                    sendErrorRes(res, `widget_set_full_stretch failed: engine rejected one or more Widget properties (${failedProps.join(", ")})`, 200, {
                        action: "widget_set_full_stretch",
                        reason: "engine_rejected",
                        set_status: "failed",
                        failed_props: failedProps,
                        hint: "Use query_node_inspector to confirm Widget paths; try set_component_property per field or add_component cc.Widget on a UI node.",
                    });
                    return;
                }
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Widget set to full stretch with margins", set: props.length }));
            }
            catch (err) {
                sendErrorRes(res, `widget_set_full_stretch failed: ${err.message}`, 200, {
                    action: "widget_set_full_stretch",
                    reason: "engine_error",
                    set_status: "failed",
                });
            }
            return;
        }
        // --- Duplicate node ---
        if (action === "duplicate_node") {
            try {
                const raw = Array.isArray(payload.uuids) ? payload.uuids : [payload.uuids];
                const uuids = raw.filter((id) => id != null && String(id).trim() !== "");
                if (!uuids.length)
                    throw new Error("Missing uuids");
                const result = await Editor.Message.request("scene", "duplicate-node", uuids.length === 1 ? uuids[0] : uuids);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", uuids: result, message: "Node(s) duplicated" }));
            }
            catch (err) {
                sendErrorRes(res, `duplicate_node failed: ${err.message}`);
            }
            return;
        }
        // --- Open scene ---
        if (action === "open_scene") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing scene uuid");
                const sid = String(payload.uuid).trim();
                await Editor.Message.request("scene", "open-scene", sid);
                lastOpenedSceneAssetUuid = sid;
                try {
                    lastOpenedSceneDbUrl =
                        (await Editor.Message.request("asset-db", "query-url", sid)) || undefined;
                }
                catch (_28) {
                    lastOpenedSceneDbUrl = undefined;
                }
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Scene opened", scene_asset_uuid: sid }));
            }
            catch (err) {
                sendErrorRes(res, `open_scene failed: ${err.message}`);
            }
            return;
        }
        // --- List scenes ---
        if (action === "query_scenes") {
            try {
                const list = await Editor.Message.request("asset-db", "query-assets", {
                    extname: [".scene"],
                });
                const arr = Array.isArray(list) ? list : [];
                const limit = payload.limit;
                const out = typeof limit === "number" && limit > 0 ? arr.slice(0, limit) : arr;
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", scenes: out, count: out.length }));
            }
            catch (err) {
                sendErrorRes(res, `query_scenes failed: ${err.message}`);
            }
            return;
        }
        // --- List valid assets for a resource property---
        if (action === "query_property_asset_options") {
            try {
                const nodeUuid = ((_1 = (_0 = payload.uuid) !== null && _0 !== void 0 ? _0 : payload.nodeUuid) !== null && _1 !== void 0 ? _1 : "").toString().trim();
                const component = (_2 = payload.component) !== null && _2 !== void 0 ? _2 : payload.comp;
                const property = ((_4 = (_3 = payload.property) !== null && _3 !== void 0 ? _3 : payload.prop) !== null && _4 !== void 0 ? _4 : "").toString().trim();
                const limit = typeof payload.limit === "number" && payload.limit > 0 ? Math.min(500, Math.floor(payload.limit)) : 200;
                if (!nodeUuid || !property)
                    throw new Error("Missing uuid or property");
                const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                let resolved = component !== undefined && component !== null && component !== ""
                    ? (0, utils_1.resolveComponentPropertyPath)(nodeDump, component, property)
                    : null;
                if (!resolved)
                    resolved = (0, utils_1.resolveComponentPropertyPathByPropertyOnly)(nodeDump, property);
                if (!resolved) {
                    const comps = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.__comps__;
                    const compList = Array.isArray(comps) ? comps : (comps && typeof comps === "object" ? Object.keys(comps).filter((k) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k) => comps[k]) : []);
                    const compSummary = compList.map((c, i) => `${i}:${(0, utils_1.getCompType)(c) || "?"}`).join(", ") || "none";
                    throw new Error(`No component/property: component=${component}, property=${property}. Components: ${compSummary}. Try property name only.`);
                }
                const dumpType = resolved.dumpType || "cc.Asset";
                const queryOpts = (0, utils_1.getAssetQueryOptionsByDumpType)(dumpType);
                const options = {};
                if (queryOpts.extname)
                    options.extname = queryOpts.extname;
                if (queryOpts.ccType)
                    options.ccType = queryOpts.ccType;
                let list = await Editor.Message.request("asset-db", "query-assets", options);
                if (!Array.isArray(list))
                    list = [];
                list = list.slice(0, limit);
                const optionsList = list.map((item, index) => {
                    var _a, _b, _c, _d;
                    const path = (_b = (_a = item.path) !== null && _a !== void 0 ? _a : item.url) !== null && _b !== void 0 ? _b : "";
                    const name = path ? path.replace(/^.*[/\\]/, "").replace(/\.[^.]+$/, "") : `item_${index}`;
                    return { index, uuid: (_c = item.uuid) !== null && _c !== void 0 ? _c : (_d = item.value) === null || _d === void 0 ? void 0 : _d.uuid, path, name };
                });
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "success",
                    propertyType: dumpType,
                    hint: "Use assetUuid / { __uuid__ } from query_assets or assetIndex (0-based) from this list when setting",
                    options: optionsList,
                    count: optionsList.length,
                }));
            }
            catch (err) {
                sendErrorRes(res, `query_property_asset_options failed: ${err.message}`);
            }
            return;
        }
        // --- Set asset reference on component property---
        if (action === "set_asset_reference") {
            try {
                const nodeUuid = ((_6 = (_5 = payload.uuid) !== null && _5 !== void 0 ? _5 : payload.nodeUuid) !== null && _6 !== void 0 ? _6 : "").toString().trim();
                const propPath = ((_8 = (_7 = payload.path) !== null && _7 !== void 0 ? _7 : payload.propertyPath) !== null && _8 !== void 0 ? _8 : "").toString().trim();
                let assetRef = payload.assetRef != null && typeof payload.assetRef === "object" ? payload.assetRef : null;
                const assetRefJson = typeof payload.assetRefJson === "string" && payload.assetRefJson.trim() ? payload.assetRefJson.trim() : "";
                if (assetRefJson) {
                    try {
                        const parsed = JSON.parse(assetRefJson);
                        if (parsed && typeof parsed === "object" && "__uuid__" in parsed)
                            assetRef = parsed;
                        else
                            throw new Error("assetRefJson must parse to object with __uuid__");
                    }
                    catch (e) {
                        throw new Error(`assetRefJson parse failed: ${e.message || String(e)}`);
                    }
                }
                const assetUuidStr = payload.assetUuid != null ? String(payload.assetUuid).trim() : "";
                const assetPathStr = payload.assetPath != null ? String(payload.assetPath).trim() : "";
                const assetIndexNum = typeof payload.assetIndex === "number" ? payload.assetIndex : undefined;
                if (assetPathStr) {
                    throw new Error("assetPath is not supported for set_asset_reference; use assetUuid, assetRef/assetRefJson, or assetIndex from query_property_asset_options");
                }
                if (!nodeUuid || !propPath)
                    throw new Error("Missing uuid or path");
                let dumpValue;
                if (assetRef !== null && ("__uuid__" in assetRef || "uuid" in assetRef)) {
                    const uuid = (0, utils_1.parseAndValidateUuid)(assetRef, "assetRef.uuid/__uuid__");
                    dumpValue = Object.assign(Object.assign({}, assetRef), { uuid, __uuid__: uuid });
                }
                else if (assetUuidStr) {
                    const uuid = (0, utils_1.parseAndValidateUuid)(assetUuidStr, "assetUuid");
                    dumpValue = { uuid, __uuid__: uuid };
                }
                else if (assetIndexNum !== undefined) {
                    const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const comps = nodeDump && nodeDump.__comps__;
                    const m = propPath.match(/components\/(\d+)\/__value__\/(.+)/) || propPath.match(/__comps__\.(\d+)\.value\.(.+)/) || propPath.match(/__comps__\.(\d+)\.(.+)/);
                    let dumpTypeForQuery = "cc.Asset";
                    if (Array.isArray(comps) && m) {
                        const comp = comps[parseInt(m[1], 10)];
                        const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
                        const existing = valueObj && valueObj[m[2].trim()];
                        if (existing && typeof existing === "object" && existing.type)
                            dumpTypeForQuery = existing.type;
                    }
                    const queryOpts = (0, utils_1.getAssetQueryOptionsByDumpType)(dumpTypeForQuery);
                    let list = await Editor.Message.request("asset-db", "query-assets", queryOpts);
                    if (!Array.isArray(list))
                        list = [];
                    const optionsList = list.map((item) => { var _a, _b, _c; return ({ uuid: (_a = item.uuid) !== null && _a !== void 0 ? _a : (_b = item.value) === null || _b === void 0 ? void 0 : _b.uuid, path: (_c = item.path) !== null && _c !== void 0 ? _c : item.url }); });
                    const uuid = await (0, utils_1.resolveAssetPathToUuid)(assetIndexNum, { optionsList });
                    dumpValue = { uuid, __uuid__: uuid };
                }
                else {
                    throw new Error("Provide one of assetRef, assetRefJson, assetUuid, or assetIndex");
                }
                if (propPath.toLowerCase().includes("spriteframe") && !dumpValue.__uuid__.includes("@")) {
                    try {
                        const resolved = await (0, utils_1.resolveSpriteFrameUuid)(dumpValue.__uuid__);
                        dumpValue = { uuid: resolved, __uuid__: resolved };
                    }
                    catch (e) {
                        res.writeHead(200);
                        res.end(JSON.stringify({
                            status: "error",
                            action: "set_asset_reference",
                            message: e.message || "SpriteFrame resolve failed",
                            set_status: "failed",
                            reason: "resource_not_found_or_invalid",
                        }));
                        return;
                    }
                }
                let dumpType = "cc.Asset";
                try {
                    const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                    const comps = nodeDump && nodeDump.__comps__;
                    const m = propPath.match(/components\/(\d+)\/__value__\/(.+)/) || propPath.match(/__comps__\.(\d+)\.value\.(.+)/) || propPath.match(/__comps__\.(\d+)\.(.+)/);
                    if (Array.isArray(comps) && m) {
                        const compIdx = parseInt(m[1], 10);
                        const propName = m[2].trim();
                        const comp = comps[compIdx];
                        const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
                        const existing = valueObj && valueObj[propName];
                        if (existing && typeof existing === "object" && existing.type)
                            dumpType = existing.type;
                    }
                }
                catch (_) { }
                const dump = { type: dumpType, value: dumpValue };
                const pathsToTry = [];
                const pathMatch = propPath.match(/components\/(\d+)\/__value__\/(.+)/);
                if (pathMatch) {
                    pathsToTry.push(`__comps__.${pathMatch[1]}.${pathMatch[2]}`); // prefer native path
                    pathsToTry.push(`__comps__.${pathMatch[1]}.value.${pathMatch[2]}`);
                    pathsToTry.push(propPath);
                }
                else {
                    const dotMatch = propPath.match(/__comps__\.(\d+)\.value\.(.+)/);
                    if (dotMatch) {
                        pathsToTry.push(`__comps__.${dotMatch[1]}.${dotMatch[2]}`);
                        pathsToTry.push(propPath);
                    }
                    else {
                        pathsToTry.push(propPath); // native or other path format
                    }
                }
                let ok = false;
                for (const p of pathsToTry) {
                    ok = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: p, dump, record: true });
                    if (ok === true)
                        break;
                }
                if (ok !== true)
                    throw new Error("set-property failed after path attempts; for Sprite use set_component_property with value { __uuid__ }");
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Asset reference set", set_status: "success", dumpType, path_used: pathsToTry[0] }));
            }
            catch (err) {
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "error",
                    action: "set_asset_reference",
                    message: `set_asset_reference failed: ${err.message}`,
                    set_status: "failed",
                    reason: /\u4e0d\u5b58\u5728|undefined|width|resource/.test(String(err.message)) ? "resource_not_found_or_invalid" : "engine_error",
                }));
            }
            return;
        }
        // --- Set component property by index or type---
        if (action === "set_component_property") {
            try {
                const nodeUuid = ((_12 = (_11 = (_10 = (_9 = payload.uuid) !== null && _9 !== void 0 ? _9 : payload.nodeUuid) !== null && _10 !== void 0 ? _10 : payload.node_uuid) !== null && _11 !== void 0 ? _11 : payload.nodeId) !== null && _12 !== void 0 ? _12 : "").toString().trim();
                const component = (_13 = payload.component) !== null && _13 !== void 0 ? _13 : payload.comp;
                const property = ((_16 = (_15 = (_14 = payload.property) !== null && _14 !== void 0 ? _14 : payload.prop) !== null && _15 !== void 0 ? _15 : payload.name) !== null && _16 !== void 0 ? _16 : "").toString().trim();
                let value = payload.value;
                console.log("[MCP Bridge] set_component_property: component=" + String(component) + " property=" + property + " value=" + JSON.stringify(value));
                const valueJson = typeof payload.valueJson === "string" && payload.valueJson.trim() ? payload.valueJson.trim() : "";
                if (valueJson) {
                    try {
                        const parsed = JSON.parse(valueJson);
                        if (parsed != null && typeof parsed === "object" && "type" in parsed && "value" in parsed) {
                            value = parsed;
                        }
                        else {
                            value = parsed;
                        }
                    }
                    catch (e) {
                        throw new Error(`valueJson parse failed: ${e.message || String(e)}`);
                    }
                }
                const explicitType = payload.type != null ? String(payload.type).trim() : undefined;
                const assetPathStr = payload.assetPath != null ? String(payload.assetPath).trim() : "";
                const assetIndexNum = typeof payload.assetIndex === "number" ? payload.assetIndex : undefined;
                if (assetPathStr) {
                    throw new Error("assetPath is not supported for set_component_property; use value or valueJson with a UUID / { __uuid__ }, or assetIndex from query_property_asset_options");
                }
                if (!nodeUuid)
                    throw new Error("Missing uuid (nodeUuid/nodeId)");
                if (property === "")
                    throw new Error("Missing property (e.g. spriteFrame, color)");
                if (component === undefined)
                    throw new Error("Missing component (index or type e.g. cc.Sprite)");
                const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                const resolved = (0, utils_1.resolveComponentPropertyPath)(nodeDump, component, property);
                if (!resolved) {
                    const comps = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.__comps__;
                    const compList = Array.isArray(comps) ? comps : (comps && typeof comps === "object" ? Object.keys(comps).filter((k) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k) => comps[k]) : []);
                    const compSummary = compList.map((c, i) => `${i}:${(0, utils_1.getCompType)(c) || "?"}`).join(", ") || "none";
                    throw new Error(`No component/property: component=${component}, property=${property}. Components: ${compSummary}. Use component index or add_component first.`);
                }
                // Resolve asset from assetIndex when value omitted (project file paths are not supported)
                const assetHint = `For ${property} pass value or valueJson as asset uuid string or { __uuid__ } (from query_assets), or assetIndex into query_property_asset_options list`;
                const targetDumpType = explicitType || resolved.dumpType || "cc.Asset";
                if (value === undefined && assetIndexNum !== undefined) {
                    const treatAsAsset = resolved.isAsset || /spriteframe|sprite_frame|texture|image|prefab|clip|font|material|atlas/i.test(property);
                    if (treatAsAsset) {
                        const queryOpts = (0, utils_1.getAssetQueryOptionsByDumpType)(resolved.dumpType || "cc.Asset");
                        let list = await Editor.Message.request("asset-db", "query-assets", queryOpts);
                        if (!Array.isArray(list))
                            list = [];
                        const optionsList = list.map((item) => { var _a, _b, _c; return ({ uuid: (_a = item.uuid) !== null && _a !== void 0 ? _a : (_b = item.value) === null || _b === void 0 ? void 0 : _b.uuid, path: (_c = item.path) !== null && _c !== void 0 ? _c : item.url }); });
                        try {
                            value = await (0, utils_1.resolveAssetPathToUuid)(assetIndexNum, { optionsList, assetType: targetDumpType });
                        }
                        catch (e) {
                            throw new Error(`assetIndex ${assetIndexNum} invalid. ${e.message || ""}. ${assetHint}`);
                        }
                    }
                }
                if (value === undefined)
                    throw new Error(`Missing value, valueJson, or assetIndex. ${assetHint}`);
                const comp = (_17 = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.__comps__) === null || _17 === void 0 ? void 0 : _17[resolved.index];
                const compType = (0, utils_1.getCompType)(comp || null);
                const isWidgetAlign = /widget|uiwidget/i.test(String(compType)) && /^isAlign$/i.test(String(property).trim());
                const isLabelString = (property.toLowerCase() === "string" && /label/i.test(compType)) ||
                    (property.toLowerCase() === "string" && typeof value === "string");
                const isFullDump = value != null && typeof value === "object" && "type" in value && "value" in value;
                let dump;
                if (isFullDump) {
                    const v = value.value;
                    if (v != null && typeof v === "object" && "__uuid__" in v)
                        (0, utils_1.parseAndValidateUuid)(v, "valueJson.value.__uuid__");
                    dump = value;
                }
                else {
                    const isAssetByObject = typeof value === "object" && value !== null && ("__uuid__" in value || "uuid" in value);
                    const isAssetByString = typeof value === "string" && value.length >= 22 && /^[a-f0-9\-+\/_@]+$/i.test(value);
                    const isAssetValue = !isLabelString && (resolved.isAsset || isAssetByObject || isAssetByString);
                    const dumpType = (0, utils_1.toCocosDumpType)(value, explicitType || resolved.dumpType, property);
                    let dumpValue;
                    if (isAssetValue) {
                        let uuid = (0, utils_1.parseAndValidateUuid)(value, `value for [${property}] (uuid string or object)`);
                        if (dumpType === "cc.SpriteFrame" && !uuid.includes("@")) {
                            try {
                                uuid = await (0, utils_1.resolveSpriteFrameUuid)(uuid);
                            }
                            catch (e) {
                                res.writeHead(200);
                                res.end(JSON.stringify({
                                    status: "error",
                                    action: "set_component_property",
                                    message: e.message || "SpriteFrame resolve failed",
                                    set_status: "failed",
                                    reason: "resource_not_found_or_invalid",
                                }));
                                return;
                            }
                        }
                        if (isAssetByObject && value !== null && typeof value === "object") {
                            dumpValue = Object.assign(Object.assign({}, value), { uuid, __uuid__: uuid });
                        }
                        else {
                            dumpValue = { uuid, __uuid__: uuid };
                        }
                    }
                    else {
                        dumpValue = value;
                    }
                    dump = { type: dumpType, value: dumpValue };
                }
                const setOne = async (pathSlash, d) => {
                    const pathDirect = pathSlash.replace("components/", "__comps__.").replace("/__value__/", ".");
                    const pathDot = pathSlash.replace(/\//g, ".").replace("components.", "__comps__.").replace(".__value__.", ".value.");
                    if ((0, bridge_state_1.getBridgeDebug)()) {
                        console.log(`\n[MCP Bridge Debug] === set-property write ===`);
                        console.log(`[MCP Bridge Debug] node uuid: ${nodeUuid}`);
                        console.log(`[MCP Bridge Debug] dump:`, JSON.stringify(d));
                    }
                    let ok1 = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathDirect, dump: d, record: true });
                    if ((0, bridge_state_1.getBridgeDebug)())
                        console.log(`[MCP Bridge Debug] path1 [${pathDirect}] => ${ok1}`);
                    if (ok1 === true)
                        return true;
                    let ok2 = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathSlash, dump: d, record: true });
                    if ((0, bridge_state_1.getBridgeDebug)())
                        console.log(`[MCP Bridge Debug] path2 [${pathSlash}] => ${ok2}`);
                    if (ok2 === true)
                        return true;
                    let ok3 = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathDot, dump: d, record: true });
                    if ((0, bridge_state_1.getBridgeDebug)())
                        console.log(`[MCP Bridge Debug] path3 [${pathDot}] => ${ok3}`);
                    return ok3 === true;
                };
                if (isWidgetAlign && (value === true || value === false)) {
                    const base = `components/${resolved.index}/__value__`;
                    const boolDump = { type: "cc.Boolean", value };
                    const props = ["isAlignLeft", "isAlignRight", "isAlignTop", "isAlignBottom"];
                    let allOk = true;
                    for (const prop of props) {
                        const ok = await setOne(`${base}/${prop}`, boolDump);
                        if (!ok)
                            allOk = false;
                    }
                    if (!allOk)
                        throw new Error("Widget align partially failed; set isAlign* individually");
                    (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                    res.writeHead(200);
                    res.end(JSON.stringify({ status: "success", message: "Widget edge align flags set" }));
                    return;
                }
                let ok = await setOne(resolved.pathSlash, dump);
                if (!ok)
                    throw new Error(`Set failed; inspect node dump with query_node_info`);
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                const val = (_18 = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.value) !== null && _18 !== void 0 ? _18 : nodeDump;
                const nodeName = ((val === null || val === void 0 ? void 0 : val.name) != null) ? (typeof val.name === "object" && ((_19 = val.name) === null || _19 === void 0 ? void 0 : _19.value) != null ? val.name.value : val.name) : ((_20 = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.name) !== null && _20 !== void 0 ? _20 : "");
                const isCanvasContentSize = resolved.index === 0 && /contentSize/i.test(property) && /^canvas$/i.test(String(nodeName).trim());
                const warning = isCanvasContentSize
                    ? "Canvas contentSize may be overridden by design resolution; persist via set_project_config"
                    : undefined;
                const isSpriteFrame = /spriteframe|sprite_frame/i.test(property);
                const refreshHint = isSpriteFrame
                    ? "After setting spriteFrame, call select_node on this node to refresh preview"
                    : undefined;
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign(Object.assign({ status: "success", message: `Component property [${property}] set`, set_status: "success", path: resolved.pathSlash }, (warning ? { warning } : {})), (refreshHint ? { refreshHint } : {}))));
            }
            catch (err) {
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "error",
                    action: "set_component_property",
                    message: `set_component_property failed: ${err.message}`,
                    set_status: "failed",
                    reason: /\u4e0d\u5b58\u5728|undefined|width|resource/.test(String(err.message)) ? "resource_not_found_or_invalid" : "engine_error",
                    hint: "Use query_node_inspector / query_property_asset_options; ensure component exists (add_component if needed).",
                }));
            }
            return;
        }
        // --- List known project config package keys (static; use query_project_config per key) ---
        if (action === "list_project_config_packages") {
            res.writeHead(200);
            res.end(JSON.stringify({
                status: "success",
                packages: [...utils_1.PROJECT_CONFIG_PACKAGE_KEYS],
                hint: "Call query_project_config with payload.key set to one package id; path optional for subtree.",
            }));
            return;
        }
        // --- Read project config ---
        if (action === "query_project_config") {
            try {
                const key = payload.key != null ? String(payload.key).trim() : "";
                if (!key) {
                    throw new Error("Missing key (required). Use list_project_config_packages for common package ids, then query_project_config per key.");
                }
                const path = payload.path != null ? String(payload.path).trim() : undefined;
                const result = await Editor.Message.request("project", "query-config", key, ...(path ? [path] : []));
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", config: result }));
            }
            catch (err) {
                sendErrorRes(res, `query_project_config failed: ${err.message}`);
            }
            return;
        }
        // --- Write project config (flatten nested objects)---
        if (action === "set_project_config") {
            try {
                const key = payload.key != null ? String(payload.key).trim() : "";
                const path = payload.path != null ? String(payload.path).trim() : "";
                if (!key || !path)
                    throw new Error("Missing key or path");
                if (payload.value === undefined)
                    throw new Error("Missing value");
                const value = payload.value;
                const entries = (value !== null && typeof value === "object" && !Array.isArray(value) && value.constructor === Object)
                    ? (0, utils_1.flattenConfigValue)(path, value)
                    : [{ path, value }];
                const results = [];
                for (const { path: p, value: v } of entries) {
                    await Editor.Message.request("project", "set-config", key, p, v);
                    results.push(p);
                }
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "success",
                    message: entries.length > 1 ? `Project config updated (${entries.length} keys)` : "Project config updated",
                    paths: results,
                }));
            }
            catch (err) {
                sendErrorRes(res, `set_project_config failed: ${err.message}`);
            }
            return;
        }
        // --- Save scene (snapshot then save)---
        // Never call save-scene with no path: that opens a native Save-As dialog and blocks automation.
        if (action === "save_project") {
            try {
                try {
                    await Editor.Message.request("scene", "snapshot");
                }
                catch (_) { }
                let savePathRel;
                let implicitSaveSource;
                if (payload.path && typeof payload.path === "string") {
                    const p = payload.path.trim().replace(/\\/g, "/");
                    let sp = p.endsWith(".scene") ? p : `${p}.scene`;
                    if (!sp.startsWith("db://") && !sp.startsWith("assets/")) {
                        sp = `assets/scenes/${sp.replace(/^\/+/, "")}`;
                    }
                    savePathRel = sp;
                }
                else if (payload.name && typeof payload.name === "string") {
                    const name = payload.name.trim().replace(/\.scene$/i, "");
                    savePathRel = `assets/scenes/${name}.scene`;
                }
                else {
                    const implicit = await resolveImplicitSaveSceneDbUrl();
                    if (implicit) {
                        savePathRel = implicit.dbUrl.replace(/^db:\/\//, "");
                        implicitSaveSource = implicit.source;
                    }
                    else {
                        savePathRel = "assets/scenes/main.scene";
                        implicitSaveSource = "main_scene_fallback";
                    }
                }
                const dbUrl = savePathRel.startsWith("db://") ? savePathRel : (0, utils_1.toAssetDbUrl)(savePathRel);
                let result;
                try {
                    result = await Editor.Message.request("scene", "save-scene", false, dbUrl);
                }
                catch (_) {
                    try {
                        result = await Editor.Message.request("scene", "save-scene", dbUrl);
                    }
                    catch (_) {
                        try {
                            result = await Editor.Message.request("scene", "save-scene", false, savePathRel);
                        }
                        catch (_) {
                            result = await Editor.Message.request("scene", "save-scene", savePathRel);
                        }
                    }
                }
                if (result === undefined)
                    result = dbUrl;
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign({ status: "success", message: implicitSaveSource === "main_scene_fallback"
                        ? `Scene saved to ${dbUrl} (no path/name; no MCP open_scene / editor scene selection — fell back to assets/scenes/main.scene; pass path or name to be explicit)`
                        : implicitSaveSource
                            ? `Scene saved to ${dbUrl} (implicit target: ${implicitSaveSource})`
                            : `Scene saved to ${dbUrl}`, path: result !== null && result !== void 0 ? result : dbUrl, save_url: dbUrl }, (implicitSaveSource ? { implicit_save_source: implicitSaveSource } : {}))));
            }
            catch (err) {
                sendErrorRes(res, `save_project failed: ${err.message}`, 200, {
                    action: "save_project",
                    set_status: "failed",
                    hint: "Pass path (e.g. db://assets/scenes/Hub.scene or assets/scenes/My.scene) or name. With no path/name, bridge saves last MCP open_scene / editor scene selection when available, else main.scene.",
                });
            }
            return;
        }
        // --- Clear scene (remove root children)---
        if (action === "clear_scene") {
            try {
                const tree = await Editor.Message.request("scene", "query-node-tree");
                const children = tree && Array.isArray(tree.children) ? tree.children : [];
                const uuids = children.map((c) => c && c.uuid).filter(Boolean);
                for (const uuid of uuids) {
                    await Editor.Message.request("scene", "remove-node", { uuid });
                }
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: `Scene cleared; removed ${uuids.length}  root child node(s)`, removed: uuids.length }));
            }
            catch (err) {
                sendErrorRes(res, `clear_scene failed: ${err.message}`);
            }
            return;
        }
        // --- Clear selection ---
        if (action === "clear_selection") {
            try {
                Editor.Selection.clear("node");
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Selection cleared" }));
            }
            catch (err) {
                sendErrorRes(res, `clear_selection failed: ${err.message}`);
            }
            return;
        }
        // --- Clear console logs---
        if (action === "clear_console" || action === "clear_console_logs") {
            try {
                if (payload.regex != null && String(payload.regex).trim() !== "") {
                    try {
                        Editor.Logger.clear(new RegExp(String(payload.regex)));
                    }
                    catch (_) {
                        Editor.Logger.clear();
                    }
                }
                else {
                    Editor.Logger.clear();
                }
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Console cleared" }));
            }
            catch (err) {
                sendErrorRes(res, `clear console failed: ${err.message}`);
            }
            return;
        }
        // --- Refresh assets ---
        if (action === "refresh_assets") {
            try {
                const path = payload.path != null ? String(payload.path).trim() : "";
                await Editor.Message.request("asset-db", "refresh-asset", path || "/");
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: path ? `Refreshed: ${path}` : "Asset library refreshed" }));
            }
            catch (err) {
                sendErrorRes(res, `refresh_assets failed: ${err.message}`);
            }
            return;
        }
        // --- Reimport asset ---
        if (action === "reimport_asset") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing uuid");
                await Editor.Message.request("asset-db", "reimport-asset", String(payload.uuid).trim());
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Asset reimported" }));
            }
            catch (err) {
                sendErrorRes(res, `reimport failed: ${err.message}`);
            }
            return;
        }
        // --- Create asset file ---
        if (action === "create_asset") {
            try {
                const path = payload.path != null ? String(payload.path).trim() : "";
                const content = payload.content != null ? (typeof payload.content === "string" ? payload.content : JSON.stringify(payload.content)) : "";
                if (!path)
                    throw new Error("Missing path");
                const dbUrl = (0, utils_1.toAssetDbUrl)(path);
                const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
                const result = await Editor.Message.request("asset-db", "create-asset", dbUrl, content, opts);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Asset created", asset: result }));
            }
            catch (err) {
                sendErrorRes(res, `create_asset failed: ${err.message}`);
            }
            return;
        }
        // --- Delete asset ---
        if (action === "delete_asset") {
            try {
                const id = payload.uuid != null ? String(payload.uuid).trim() : (payload.path != null ? String(payload.path).trim() : "");
                if (!id)
                    throw new Error("Missing uuid or path");
                const ref = (0, utils_1.toAssetDbUrlIfPathLike)(id);
                const result = await Editor.Message.request("asset-db", "delete-asset", ref);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Asset deleted", asset: result }));
            }
            catch (err) {
                sendErrorRes(res, `delete_asset failed: ${err.message}`);
            }
            return;
        }
        // --- Copy asset ---
        if (action === "copy_asset") {
            try {
                const src = payload.src != null ? String(payload.src).trim() : "";
                const dest = payload.dest != null ? String(payload.dest).trim() : "";
                if (!src || !dest)
                    throw new Error("Missing src or dest");
                const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
                const result = await Editor.Message.request("asset-db", "copy-asset", (0, utils_1.toAssetDbUrlIfPathLike)(src), (0, utils_1.toAssetDbUrlIfPathLike)(dest), opts);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Asset copied", asset: result }));
            }
            catch (err) {
                sendErrorRes(res, `copy_asset failed: ${err.message}`);
            }
            return;
        }
        // --- Move asset ---
        if (action === "move_asset") {
            try {
                const src = payload.src != null ? String(payload.src).trim() : "";
                const dest = payload.dest != null ? String(payload.dest).trim() : "";
                if (!src || !dest)
                    throw new Error("Missing src or dest");
                const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
                const result = await Editor.Message.request("asset-db", "move-asset", (0, utils_1.toAssetDbUrlIfPathLike)(src), (0, utils_1.toAssetDbUrlIfPathLike)(dest), opts);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Asset moved", asset: result }));
            }
            catch (err) {
                sendErrorRes(res, `move_asset failed: ${err.message}`);
            }
            return;
        }
        // --- Query asset info ---
        if (action === "query_asset_info") {
            try {
                const id = payload.uuid != null ? String(payload.uuid).trim() : (payload.path != null ? String(payload.path).trim() : "");
                if (!id)
                    throw new Error("Missing uuid or path");
                const ref = (0, utils_1.toAssetDbUrlIfPathLike)(id);
                const result = await Editor.Message.request("asset-db", "query-asset-info", ref);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", asset: result }));
            }
            catch (err) {
                sendErrorRes(res, `query_asset_info failed: ${err.message}`);
            }
            return;
        }
        // --- Open asset in editor ---
        if (action === "open_asset") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing uuid");
                await Editor.Message.request("asset-db", "open-asset", String(payload.uuid).trim());
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Opened in editor" }));
            }
            catch (err) {
                sendErrorRes(res, `open_asset failed: ${err.message}`);
            }
            return;
        }
        // --- Save asset content ---
        if (action === "save_asset") {
            try {
                let id = payload.uuid != null ? String(payload.uuid).trim() : "";
                if (!id && payload.path != null)
                    id = String(payload.path).trim();
                if (!id)
                    throw new Error("Missing uuid or path");
                if (payload.content === undefined)
                    throw new Error("Missing content");
                const content = typeof payload.content === "string" ? payload.content : JSON.stringify(payload.content);
                const result = await Editor.Message.request("asset-db", "save-asset", id, content);
                let serialization_warning;
                try {
                    const info = (await Editor.Message.request("asset-db", "query-asset-info", id));
                    const pathStr = String((_22 = (_21 = info === null || info === void 0 ? void 0 : info.path) !== null && _21 !== void 0 ? _21 : info === null || info === void 0 ? void 0 : info.url) !== null && _22 !== void 0 ? _22 : id)
                        .replace(/\\/g, "/")
                        .toLowerCase();
                    if (pathStr.endsWith(".prefab") || pathStr.endsWith(".scene")) {
                        serialization_warning =
                            "Manual JSON on .prefab/.scene can yield MissingScript for custom components. Prefer add_component (script path / uuid / unique Foo.ts basename), set_component_property / query_node_inspector, or apply changes in Creator.";
                    }
                }
                catch (_29) {
                    /* optional hint only */
                }
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign({ status: "success", message: "Asset saved", asset: result }, (serialization_warning ? { serialization_warning } : {}))));
            }
            catch (err) {
                sendErrorRes(res, `save_asset failed: ${err.message}`);
            }
            return;
        }
        // --- Clear asset file content ---
        if (action === "clear_asset") {
            try {
                let id = payload.uuid != null ? String(payload.uuid).trim() : "";
                if (!id && payload.path != null)
                    id = String(payload.path).trim();
                if (!id)
                    throw new Error("Missing uuid or path");
                const content = payload.content != null
                    ? (typeof payload.content === "string" ? payload.content : JSON.stringify(payload.content))
                    : "";
                const result = await Editor.Message.request("asset-db", "save-asset", id, content);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Asset file cleared", asset: result }));
            }
            catch (err) {
                sendErrorRes(res, `clear_asset failed: ${err.message}`);
            }
            return;
        }
        // --- Query asset dependencies ---
        if (action === "query_asset_dependencies") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing uuid");
                const type = payload.type;
                const result = await Editor.Message.request("asset-db", "query-asset-dependencies", String(payload.uuid).trim(), ...(type ? [type] : []));
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", dependencies: Array.isArray(result) ? result : [] }));
            }
            catch (err) {
                sendErrorRes(res, `query dependencies failed: ${err.message}`);
            }
            return;
        }
        // --- Query asset users ---
        if (action === "query_asset_users") {
            try {
                if (!payload.uuid)
                    throw new Error("Missing uuid");
                const type = payload.type;
                const result = await Editor.Message.request("asset-db", "query-asset-users", String(payload.uuid).trim(), ...(type ? [type] : []));
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", users: Array.isArray(result) ? result : [] }));
            }
            catch (err) {
                sendErrorRes(res, `query users failed: ${err.message}`);
            }
            return;
        }
        // --- Undo ---
        if (action === "undo") {
            try {
                await Editor.Message.request("scene", "undo");
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Undone" }));
            }
            catch (err) {
                sendErrorRes(res, `undo failed: ${err.message}`);
            }
            return;
        }
        // --- Redo ---
        if (action === "redo") {
            try {
                await Editor.Message.request("scene", "redo");
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Redone" }));
            }
            catch (err) {
                sendErrorRes(res, `redo failed: ${err.message}`);
            }
            return;
        }
        // --- Instantiate prefab ---
        if (action === "instantiate_prefab") {
            try {
                const parent = payload.parent != null ? String(payload.parent).trim() : undefined;
                const prefabUuid = await resolvePrefabAssetInput(payload);
                await assertLooksLikePrefabAsset(prefabUuid);
                const { nodeUuid, strategy } = await instantiatePrefabRootNode(prefabUuid, parent);
                let linkedOk = nodeDumpLooksPrefabLinked((await Editor.Message.request("scene", "query-node", nodeUuid)));
                if (!linkedOk) {
                    linkedOk = await trySetNodePrefabInfo(nodeUuid, prefabUuid);
                }
                const nodeName = payload.name != null ? String(payload.name).trim() : "";
                if (nodeName) {
                    await Editor.Message.request("scene", "set-property", {
                        uuid: nodeUuid,
                        path: "name",
                        dump: { type: "string", value: nodeName },
                        record: true,
                    });
                }
                const pos = (_23 = payload.position) !== null && _23 !== void 0 ? _23 : payload.worldPosition;
                if (pos && typeof pos === "object" && "x" in pos && "y" in pos) {
                    const pv = pos;
                    const z = typeof pv.z === "number" ? pv.z : 0;
                    await Editor.Message.request("scene", "set-property", {
                        uuid: nodeUuid,
                        path: "position",
                        dump: {
                            type: "cc.Vec3",
                            value: { x: Number(pv.x) || 0, y: Number(pv.y) || 0, z },
                        },
                        record: true,
                    });
                }
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign({ status: "success", uuid: nodeUuid, prefabUuid, instantiate_strategy: strategy, prefab_link_ok: linkedOk, message: linkedOk
                        ? "Prefab instantiated"
                        : "Prefab root node created but prefab link was not verified; use query_node_inspector on the new uuid" }, (linkedOk
                    ? {}
                    : {
                        warning: "If the hierarchy is empty, your Creator version may need a different create-node API; try dragging the prefab once in the editor to confirm it works.",
                    }))));
            }
            catch (err) {
                sendErrorRes(res, `instantiate_prefab failed: ${err.message}`, 200, {
                    action: "instantiate_prefab",
                    set_status: "failed",
                    hint: "Pass prefabUuid or prefabPath (assets/.../X.prefab). Parent must be a valid node uuid or omit for root.",
                });
            }
            return;
        }
        // --- Build project ---
        if (action === "build_project") {
            try {
                const platform = payload.platform || "web-mobile";
                Editor.Message.send("builder", "build", { platform });
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: `Build triggered for ${platform}; check get_console_logs for progress` }));
            }
            catch (err) {
                sendErrorRes(res, `build_project failed: ${err.message}`);
            }
            return;
        }
        // --- List prefab assets ---
        if (action === "query_prefabs") {
            try {
                const options = { extname: [".prefab"] };
                if (payload.pattern != null && String(payload.pattern).trim()) {
                    options.pattern = String(payload.pattern).trim();
                }
                let list = (await Editor.Message.request("asset-db", "query-assets", options));
                if (!Array.isArray(list))
                    list = [];
                const lim = typeof payload.limit === "number" && payload.limit > 0 ? Math.min(2000, Math.floor(payload.limit)) : undefined;
                if (lim !== undefined)
                    list = list.slice(0, lim);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", prefabs: list, count: list.length }));
            }
            catch (err) {
                sendErrorRes(res, `query_prefabs failed: ${err.message}`);
            }
            return;
        }
        // --- Read one prefab asset (metadata + optional deps/users) ---
        if (action === "query_prefab") {
            try {
                const ref = resolvePrefabRefPayload(payload);
                const { uuid, info } = await queryPrefabAssetStrict(ref);
                const out = { uuid, asset: info };
                if (payload.include_dependencies === true) {
                    try {
                        out.dependencies = await Editor.Message.request("asset-db", "query-asset-dependencies", uuid, payload.dep_type != null ? String(payload.dep_type).trim() : "asset");
                    }
                    catch (_30) {
                        out.dependencies = undefined;
                    }
                }
                if (payload.include_users === true) {
                    try {
                        out.users = await Editor.Message.request("asset-db", "query-asset-users", uuid, payload.users_type != null ? String(payload.users_type).trim() : "asset");
                    }
                    catch (_31) {
                        out.users = undefined;
                    }
                }
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign({ status: "success" }, out)));
            }
            catch (err) {
                sendErrorRes(res, `query_prefab failed: ${err.message}`);
            }
            return;
        }
        // --- Update existing prefab from scene node (overwrite serialized prefab) ---
        if (action === "update_prefab") {
            try {
                const nodeUuid = payload.uuid != null
                    ? String(payload.uuid).trim()
                    : payload.nodeUuid != null
                        ? String(payload.nodeUuid).trim()
                        : payload.node_uuid != null
                            ? String(payload.node_uuid).trim()
                            : "";
                if (!nodeUuid)
                    throw new Error("Missing source node: pass uuid or nodeUuid (from query_tree)");
                const targetRef = resolvePrefabTargetForUpdate(payload);
                const { info } = await queryPrefabAssetStrict(targetRef);
                const dbUrl = prefabDbUrlFromAssetInfo(info, targetRef);
                const { dbUrl: savedUrl, assetInfo } = await createPrefabFromNodeCore(nodeUuid, dbUrl);
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "success",
                    message: `Prefab updated from node: ${savedUrl}`,
                    path: savedUrl,
                    asset: assetInfo,
                    hint: "Call save_project if the edited scene should be persisted.",
                }));
            }
            catch (err) {
                sendErrorRes(res, `update_prefab failed: ${err.message}`, 200, {
                    action: "update_prefab",
                    set_status: "failed",
                    hint: "Target must be an existing .prefab (uuid or path). Node must be the hierarchy subtree root to serialize.",
                });
            }
            return;
        }
        // --- Delete prefab asset (validated type) ---
        if (action === "delete_prefab") {
            try {
                const ref = resolvePrefabRefPayload(payload);
                const { uuid } = await queryPrefabAssetStrict(ref);
                const delRef = (0, utils_1.toAssetDbUrlIfPathLike)(uuid);
                const result = await Editor.Message.request("asset-db", "delete-asset", delRef);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Prefab deleted", uuid, asset: result }));
            }
            catch (err) {
                sendErrorRes(res, `delete_prefab failed: ${err.message}`);
            }
            return;
        }
        // --- Create prefab from node ---
        if (action === "create_prefab") {
            try {
                const nodeUuid = payload.uuid != null
                    ? String(payload.uuid).trim()
                    : payload.nodeUuid != null
                        ? String(payload.nodeUuid).trim()
                        : payload.node_uuid != null
                            ? String(payload.node_uuid).trim()
                            : "";
                let savePath = payload.path != null ? String(payload.path).trim() : "";
                if (!savePath) {
                    throw new Error("Missing path");
                }
                if (!nodeUuid) {
                    throw new Error("Missing source node: pass uuid or nodeUuid (from query_tree / query_node)");
                }
                const { dbUrl, assetInfo } = await createPrefabFromNodeCore(nodeUuid, savePath);
                res.writeHead(200);
                res.end(JSON.stringify({
                    status: "success",
                    message: `Prefab created: ${dbUrl}`,
                    path: dbUrl,
                    asset: assetInfo,
                    hint: "Call save_project so the scene and new .prefab stay on disk.",
                }));
            }
            catch (err) {
                sendErrorRes(res, `create_prefab failed: ${err.message}`, 200, {
                    action: "create_prefab",
                    set_status: "failed",
                    hint: "Use a scene node uuid (query_tree). Path must be under assets/, e.g. assets/prefabs/My.prefab (saved as db://…).",
                });
            }
            return;
        }
        // --- 2D sprite frame animation (.anim) ---
        if (action === "create_sprite_frame_animation") {
            try {
                const framesRaw = payload.frames;
                if (!Array.isArray(framesRaw) || framesRaw.length === 0) {
                    throw new Error("Missing or empty frames array (paths or SpriteFrame uuids)");
                }
                let outPath = payload.path != null ? String(payload.path).trim() : "";
                if (!outPath)
                    throw new Error("Missing path for .anim asset (e.g. assets/animations/run.anim)");
                outPath = outPath.replace(/\\/g, "/");
                if (!outPath.endsWith(".anim"))
                    outPath += ".anim";
                const fps = typeof payload.fps === "number" && Number.isFinite(payload.fps)
                    ? Math.min(120, Math.max(0.1, payload.fps))
                    : 12;
                const wrapMode = payload.wrapMode === "normal" ? "normal" : "loop";
                const spriteNodePath = payload.spriteNodePath != null
                    ? String(payload.spriteNodePath).trim()
                    : payload.spriteChildPath != null
                        ? String(payload.spriteChildPath).trim()
                        : "";
                const clipName = payload.clipName != null && String(payload.clipName).trim()
                    ? String(payload.clipName).trim()
                    : outPath.replace(/^.*\//, "").replace(/\.anim$/i, "") || "sprite_anim";
                const frameUuids = [];
                for (let i = 0; i < framesRaw.length; i++) {
                    const entry = framesRaw[i];
                    const s = entry != null ? String(entry).trim() : "";
                    if (!s)
                        throw new Error(`frames[${i}] is empty`);
                    if (s.includes("/") || s.startsWith("assets/") || s.startsWith("db://")) {
                        frameUuids.push(await (0, utils_1.resolveAssetPathToUuid)(s, { assetType: "cc.SpriteFrame" }));
                    }
                    else {
                        try {
                            frameUuids.push(s.includes("@") ? s : await (0, utils_1.resolveSpriteFrameUuid)(s));
                        }
                        catch (_32) {
                            frameUuids.push(s);
                        }
                    }
                }
                const animJson = (0, sprite_frame_anim_1.buildSpriteFrameAnimationClipJson)({
                    clipName,
                    frameUuids,
                    fps,
                    wrapMode,
                    spriteNodePath: spriteNodePath || undefined,
                });
                const dbUrl = (0, utils_1.toAssetDbUrl)(outPath);
                const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
                const created = await Editor.Message.request("asset-db", "create-asset", dbUrl, animJson, opts);
                const clipUuid = (_26 = (_24 = created === null || created === void 0 ? void 0 : created.uuid) !== null && _24 !== void 0 ? _24 : (_25 = created === null || created === void 0 ? void 0 : created.value) === null || _25 === void 0 ? void 0 : _25.uuid) !== null && _26 !== void 0 ? _26 : (typeof created === "string" ? created : undefined);
                if (clipUuid) {
                    try {
                        await Editor.Message.request("asset-db", "reimport-asset", String(clipUuid).trim());
                    }
                    catch (_) {
                        /* reimport is best-effort; clip may still parse on refresh */
                    }
                }
                try {
                    const folder = dbUrl.replace(/\/[^/]+$/, "");
                    if (folder.startsWith("db://") && folder.length > "db://x".length) {
                        await Editor.Message.request("asset-db", "refresh-asset", folder);
                    }
                }
                catch (_) { }
                const wireUuid = payload.nodeUuid != null
                    ? String(payload.nodeUuid).trim()
                    : payload.uuid != null
                        ? String(payload.uuid).trim()
                        : "";
                let wireResult;
                if (wireUuid && clipUuid) {
                    const playOn = payload.playOnLoad !== false;
                    const compsArray = (d) => {
                        let comps = d === null || d === void 0 ? void 0 : d.__comps__;
                        if (!comps)
                            return [];
                        if (Array.isArray(comps))
                            return comps;
                        return Object.keys(comps)
                            .filter((k) => /^\d+$/.test(k))
                            .map((k) => parseInt(k, 10))
                            .sort((a, b) => a - b)
                            .map((k) => comps[String(k)]);
                    };
                    let dump = (await Editor.Message.request("scene", "query-node", wireUuid));
                    let comps = compsArray(dump);
                    let animIdx = comps.findIndex((c) => (0, utils_1.getCompType)(c) === "cc.Animation");
                    if (animIdx < 0) {
                        await Editor.Message.request("scene", "create-component", {
                            uuid: wireUuid,
                            component: "cc.Animation",
                        });
                        dump = (await Editor.Message.request("scene", "query-node", wireUuid));
                        comps = compsArray(dump);
                        animIdx = comps.findIndex((c) => (0, utils_1.getCompType)(c) === "cc.Animation");
                    }
                    if (animIdx < 0) {
                        wireResult = { ok: false, message: "cc.Animation missing after create-component" };
                    }
                    else {
                        const clipDump = {
                            type: "cc.AnimationClip",
                            value: { uuid: clipUuid, __uuid__: clipUuid },
                        };
                        const pathsTry = [
                            `components/${animIdx}/__value__/defaultClip`,
                            `__comps__.${animIdx}.value.defaultClip`,
                            `__comps__.${animIdx}.defaultClip`,
                        ];
                        let setOk = false;
                        for (const pth of pathsTry) {
                            const ok = await Editor.Message.request("scene", "set-property", {
                                uuid: wireUuid,
                                path: pth,
                                dump: clipDump,
                                record: true,
                            });
                            if (ok === true) {
                                setOk = true;
                                break;
                            }
                        }
                        if (!setOk) {
                            wireResult = { ok: false, message: "Could not set Animation.defaultClip" };
                        }
                        else {
                            if (playOn) {
                                for (const pth of [
                                    `components/${animIdx}/__value__/playOnLoad`,
                                    `__comps__.${animIdx}.value.playOnLoad`,
                                ]) {
                                    await Editor.Message.request("scene", "set-property", {
                                        uuid: wireUuid,
                                        path: pth,
                                        dump: { type: "cc.Boolean", value: true },
                                        record: true,
                                    });
                                }
                            }
                            (0, utils_1.notifySceneNodeChanged)(wireUuid);
                            wireResult = { ok: true, message: "Animation.defaultClip set" };
                        }
                    }
                }
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign(Object.assign({ status: "success", message: `Sprite frame animation written to ${dbUrl}`, path: dbUrl, clip_uuid: clipUuid, frames: frameUuids.length, fps,
                    wrapMode }, (wireResult ? { wire: wireResult } : {})), { hint: "Node must have cc.Sprite (same node or spriteNodePath). If wire failed, add cc.Animation and assign defaultClip manually. Call save_project to persist." })));
            }
            catch (err) {
                sendErrorRes(res, `create_sprite_frame_animation failed: ${err.message}`, 200, {
                    action: "create_sprite_frame_animation",
                    set_status: "failed",
                    hint: "frames: project paths to images/SpriteFrames or SpriteFrame uuids; path: assets/.../name.anim; optional nodeUuid + same node as Sprite for auto Animation.defaultClip.",
                });
            }
            return;
        }
        sendErrorRes(res, `Unknown action: ${action}`, 404);
    }
    catch (e) {
        sendErrorRes(res, "Invalid JSON or request handling error", 400);
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicG9zdC1jb21tYW5kLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vc291cmNlL3Bvc3QtY29tbWFuZC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBOE9BLG9DQVVDO0FBRUQsa0RBdWpFQztBQWp6RUQsMkJBQWtDO0FBQ2xDLDJDQUE2QjtBQUU3QixpREFBZ0Q7QUFDaEQsMkRBQXdFO0FBQ3hFLG1DQXFCaUI7QUFFakIsSUFBSSxxQkFBeUMsQ0FBQztBQUM5QyxnSEFBZ0g7QUFDaEgsSUFBSSx3QkFBNEMsQ0FBQztBQUNqRCxJQUFJLG9CQUF3QyxDQUFDO0FBRTdDLEtBQUssVUFBVSw2QkFBNkI7SUFDMUMsSUFBSSxvQkFBb0IsSUFBSSxvQkFBb0IsQ0FBQyxVQUFVLENBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztRQUNyRSxPQUFPLEVBQUUsS0FBSyxFQUFFLG9CQUFvQixFQUFFLE1BQU0sRUFBRSxxQkFBcUIsRUFBRSxDQUFDO0lBQ3hFLENBQUM7SUFDRCxJQUFJLENBQUM7UUFDSCxNQUFNLEdBQUcsR0FBRyxNQUFNLENBQUMsU0FBUyxDQUFDLFdBQVcsQ0FBQyxPQUFPLENBQUMsQ0FBQztRQUNsRCxNQUFNLEVBQUUsR0FBRyxLQUFLLENBQUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1FBQ3pFLElBQUksRUFBRSxFQUFFLENBQUM7WUFDUCxNQUFNLEdBQUcsR0FBRyxDQUFDLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLFdBQVcsRUFBRSxFQUFFLENBQUMsQ0FBa0IsQ0FBQztZQUN6RixJQUFJLEdBQUcsSUFBSSxHQUFHLENBQUMsVUFBVSxDQUFDLE9BQU8sQ0FBQztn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QUFFLEdBQUcsRUFBRTtvQkFDN0UsTUFBTSxFQUFFLCtCQUErQjtvQkFDdkMsVUFBVSxFQUFFLFFBQVE7b0JBQ3BCLElBQUksRUFBRSx3S0FBd0s7aUJBQy9LLENBQUMsQ0FBQztZQUNMLENBQUM7WUFDRCxPQUFPO1FBQ1QsQ0FBQztRQUVELFlBQVksQ0FBQyxHQUFHLEVBQUUsbUJBQW1CLE1BQU0sRUFBRSxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQzVELENBQUM7SUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1FBQ1gsWUFBWSxDQUFDLEdBQUcsRUFBRSx3Q0FBd0MsRUFBRSxHQUFHLENBQUMsQ0FBQztJQUNuRSxDQUFDO0FBQ0gsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbImltcG9ydCB7IHJlYWRGaWxlU3luYyB9IGZyb20gXCJmc1wiO1xuaW1wb3J0ICogYXMgcGF0aCBmcm9tIFwicGF0aFwiO1xuaW1wb3J0IHR5cGUgeyBSZXNwb25zZSB9IGZyb20gXCJleHByZXNzXCI7XG5pbXBvcnQgeyBnZXRCcmlkZ2VEZWJ1ZyB9IGZyb20gXCIuL2JyaWRnZS1zdGF0ZVwiO1xuaW1wb3J0IHsgYnVpbGRTcHJpdGVGcmFtZUFuaW1hdGlvbkNsaXBKc29uIH0gZnJvbSBcIi4vc3ByaXRlLWZyYW1lLWFuaW1cIjtcbmltcG9ydCB7XG4gIG5vdGlmeVNjZW5lTm9kZUNoYW5nZWQsXG4gIHJlc29sdmVDb21wb25lbnRQcm9wZXJ0eVBhdGgsXG4gIHJlc29sdmVDb21wb25lbnRQcm9wZXJ0eVBhdGhCeVByb3BlcnR5T25seSxcbiAgYnVpbGROb2RlSW5zcGVjdG9yU3VtbWFyeSxcbiAgZ2V0QXNzZXRRdWVyeU9wdGlvbnNCeUR1bXBUeXBlLFxuICByZXNvbHZlQXNzZXRQYXRoVG9VdWlkLFxuICByZXNvbHZlU3ByaXRlRnJhbWVVdWlkLFxuICBwYXJzZUFuZFZhbGlkYXRlVXVpZCxcbiAgdG9Db2Nvc0R1bXBUeXBlLFxuICBnZXRDb21wVHlwZSxcbiAgZmxhdHRlbkNvbmZpZ1ZhbHVlLFxuICB0b0Fzc2V0RGJVcmwsXG4gIHRvQXNzZXREYlVybElmUGF0aExpa2UsXG4gIHF1ZXJ5RWRpdG9yQ29udGV4dE1jcCxcbiAgcmVzb2x2ZUFzc2V0TG9jYXRpb25Gb3JNY3AsXG4gIHJlc29sdmVDb21wb25lbnRGb3JBZGRDb21wb25lbnQsXG4gIHZlcmlmeUNyZWF0ZUNvbXBvbmVudEVmZmVjdCxcbiAgbm9ybWFsaXplTm9kZUNvbXBzQXJyYXksXG4gIGV4dHJhY3RDb21wb25lbnRJbnN0YW5jZVV1aWQsXG4gIFBST0pFQ1RfQ09ORklHX1BBQ0tBR0VfS0VZUyxcbn0gZnJvbSBcIi4vdXRpbHNcIjtcblxubGV0IG1jcEJyaWRnZVZlcnNpb25DYWNoZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuLyoqIExhc3Qgc2NlbmUgb3BlbmVkIHZpYSBNQ1Agb3Blbl9zY2VuZSAvIHF1ZXJ5X3RyZWUoc2NlbmVfYXNzZXRfdXVpZCk7IGRyaXZlcyBzYXZlX3Byb2plY3QgaW1wbGljaXQgdGFyZ2V0LiAqL1xubGV0IGxhc3RPcGVuZWRTY2VuZUFzc2V0VXVpZDogc3RyaW5nIHwgdW5kZWZpbmVkO1xubGV0IGxhc3RPcGVuZWRTY2VuZURiVXJsOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG5cbmFzeW5jIGZ1bmN0aW9uIHJlc29sdmVJbXBsaWNpdFNhdmVTY2VuZURiVXJsKCk6IFByb21pc2U8eyBkYlVybDogc3RyaW5nOyBzb3VyY2U6IHN0cmluZyB9IHwgbnVsbD4ge1xuICBpZiAobGFzdE9wZW5lZFNjZW5lRGJVcmwgJiYgbGFzdE9wZW5lZFNjZW5lRGJVcmwuc3RhcnRzV2l0aChcImRiOi8vXCIpKSB7XG4gICAgcmV0dXJuIHsgZGJVcmw6IGxhc3RPcGVuZWRTY2VuZURiVXJsLCBzb3VyY2U6IFwibGFzdF9vcGVuX3NjZW5lX21jcFwiIH07XG4gIH1cbiAgdHJ5IHtcbiAgICBjb25zdCBzZWwgPSBFZGl0b3IuU2VsZWN0aW9uLmdldFNlbGVjdGVkKFwic2NlbmVcIik7XG4gICAgY29uc3QgaWQgPSBBcnJheS5pc0FycmF5KHNlbCkgJiYgc2VsLmxlbmd0aCA/IFN0cmluZyhzZWxbMF0pLnRyaW0oKSA6IFwiXCI7XG4gICAgaWYgKGlkKSB7XG4gICAgICBjb25zdCB1cmwgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktdXJsXCIsIGlkKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgICAgIGlmICh1cmwgJiYgdXJsLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSkgcmV0dXJuIHsgZGJVcmw6IHVybCwgc291cmNlOiBcImVkaXRvcl9zZWxlY3Rpb25fc2NlbmVcIiB9O1xuICAgIH1cbiAgfSBjYXRjaCAoXykge31cbiAgdHJ5IHtcbiAgICBjb25zdCBsYXN0ID0gRWRpdG9yLlNlbGVjdGlvbi5nZXRMYXN0U2VsZWN0ZWQoXCJzY2VuZVwiKTtcbiAgICBpZiAodHlwZW9mIGxhc3QgPT09IFwic3RyaW5nXCIgJiYgbGFzdC50cmltKCkpIHtcbiAgICAgIGNvbnN0IHVybCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11cmxcIiwgbGFzdC50cmltKCkpKSBhcyBzdHJpbmcgfCBudWxsO1xuICAgICAgaWYgKHVybCAmJiB1cmwuc3RhcnRzV2l0aChcImRiOi8vXCIpKSByZXR1cm4geyBkYlVybDogdXJsLCBzb3VyY2U6IFwiZWRpdG9yX2xhc3Rfc2VsZWN0ZWRfc2NlbmVcIiB9O1xuICAgIH1cbiAgfSBjYXRjaCAoXykge31cbiAgcmV0dXJuIG51bGw7XG59XG5mdW5jdGlvbiBnZXRNY3BCcmlkZ2VWZXJzaW9uKCk6IHN0cmluZyB7XG4gIGlmIChtY3BCcmlkZ2VWZXJzaW9uQ2FjaGUpIHJldHVybiBtY3BCcmlkZ2VWZXJzaW9uQ2FjaGU7XG4gIHRyeSB7XG4gICAgY29uc3QgcGtnUGF0aCA9IHBhdGguam9pbihfX2Rpcm5hbWUsIFwiLi5cIiwgXCJwYWNrYWdlLmpzb25cIik7XG4gICAgbWNwQnJpZGdlVmVyc2lvbkNhY2hlID0gSlNPTi5wYXJzZShyZWFkRmlsZVN5bmMocGtnUGF0aCwgXCJ1dGY4XCIpKS52ZXJzaW9uIGFzIHN0cmluZztcbiAgfSBjYXRjaCB7XG4gICAgbWNwQnJpZGdlVmVyc2lvbkNhY2hlID0gXCJ1bmtub3duXCI7XG4gIH1cbiAgcmV0dXJuIG1jcEJyaWRnZVZlcnNpb25DYWNoZTtcbn1cblxuLyoqIFByZWZhYiBhc3NldCB1dWlkIGZyb20gcHJlZmFiVXVpZCAvIHByZWZhYlBhdGggLyBhc3NldFBhdGggKG5vdCB0aGUgZ2VuZXJpYyBgdXVpZGAga2V5IOKAlCBhdm9pZHMgY2xhc2hpbmcgd2l0aCBub2RlIGlkcykuICovXG5hc3luYyBmdW5jdGlvbiByZXNvbHZlUHJlZmFiQXNzZXRJbnB1dChwYXlsb2FkOiBSZWNvcmQ8c3RyaW5nLCBhbnk+KTogUHJvbWlzZTxzdHJpbmc+IHtcbiAgY29uc3QgdSA9IHBheWxvYWQucHJlZmFiVXVpZCA/PyBwYXlsb2FkLnByZWZhYl91dWlkID8/IHBheWxvYWQuYXNzZXRVdWlkID8/IHBheWxvYWQucHJlZmFiQXNzZXRVdWlkO1xuICBjb25zdCBwID0gcGF5bG9hZC5wcmVmYWJQYXRoID8/IHBheWxvYWQucHJlZmFiX3BhdGggPz8gcGF5bG9hZC5hc3NldFBhdGg7XG4gIGlmICh1ICE9IG51bGwgJiYgU3RyaW5nKHUpLnRyaW0oKSkgcmV0dXJuIFN0cmluZyh1KS50cmltKCk7XG4gIGlmIChwICE9IG51bGwgJiYgU3RyaW5nKHApLnRyaW0oKSkgcmV0dXJuIHJlc29sdmVBc3NldFBhdGhUb1V1aWQoU3RyaW5nKHApLnRyaW0oKSk7XG4gIHRocm93IG5ldyBFcnJvcihcbiAgICBcIk1pc3NpbmcgcHJlZmFiIGFzc2V0OiBwYXNzIHByZWZhYlV1aWQgb3IgcHJlZmFiUGF0aCAvIGFzc2V0UGF0aCAoZS5nLiBhc3NldHMvcHJlZmFicy9IZXJvLnByZWZhYilcIixcbiAgKTtcbn1cblxuYXN5bmMgZnVuY3Rpb24gYXNzZXJ0TG9va3NMaWtlUHJlZmFiQXNzZXQodXVpZDogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gIHRyeSB7XG4gICAgY29uc3QgaW5mbyA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldC1pbmZvXCIsIHV1aWQpKSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IG51bGw7XG4gICAgaWYgKCFpbmZvIHx8IHR5cGVvZiBpbmZvICE9PSBcIm9iamVjdFwiKSByZXR1cm47XG4gICAgY29uc3QgdCA9IFN0cmluZygoaW5mbyBhcyBhbnkpLnR5cGUgPz8gKGluZm8gYXMgYW55KS5jdG9yID8/IChpbmZvIGFzIGFueSkuX190eXBlX18gPz8gXCJcIikudHJpbSgpO1xuICAgIGlmICh0ICYmICEvcHJlZmFiL2kudGVzdCh0KSkge1xuICAgICAgdGhyb3cgbmV3IEVycm9yKFxuICAgICAgICBcIlJlc29sdmVkIGFzc2V0IGlzIG5vdCBhIFByZWZhYi4gVXNlIHF1ZXJ5X2Fzc2V0cyB3aXRoIGV4dG5hbWUgW1xcXCIucHJlZmFiXFxcIl0gb3IgcGFzcyBhIC5wcmVmYWIgcGF0aC5cIixcbiAgICAgICk7XG4gICAgfVxuICB9IGNhdGNoIChlOiBhbnkpIHtcbiAgICBpZiAoZT8ubWVzc2FnZT8uaW5jbHVkZXMoXCJub3QgYSBQcmVmYWJcIikpIHRocm93IGU7XG4gIH1cbn1cblxuLyoqXG4gKiBQcmVmYWIgYXNzZXQgcmVmZXJlbmNlIGZvciBxdWVyeS9kZWxldGUgKGRvIG5vdCB1c2Ugbm9kZSB1dWlkIGhlcmUpLlxuICogQWNjZXB0cyBwcmVmYWJVdWlkIC8gYXNzZXRVdWlkLCBvciBwYXRoIC8gcHJlZmFiUGF0aCAvIGFzc2V0UGF0aC5cbiAqL1xuZnVuY3Rpb24gcmVzb2x2ZVByZWZhYlJlZlBheWxvYWQocGF5bG9hZDogUmVjb3JkPHN0cmluZywgYW55Pik6IHN0cmluZyB7XG4gIGNvbnN0IHUgPVxuICAgIHBheWxvYWQucHJlZmFiVXVpZCA/P1xuICAgIHBheWxvYWQucHJlZmFiX3V1aWQgPz9cbiAgICBwYXlsb2FkLmFzc2V0VXVpZCA/P1xuICAgIHBheWxvYWQuYXNzZXRfdXVpZDtcbiAgY29uc3QgcCA9IHBheWxvYWQucHJlZmFiUGF0aCA/PyBwYXlsb2FkLnByZWZhYl9wYXRoID8/IHBheWxvYWQucGF0aCA/PyBwYXlsb2FkLmFzc2V0UGF0aDtcbiAgaWYgKHUgIT0gbnVsbCAmJiBTdHJpbmcodSkudHJpbSgpKSByZXR1cm4gU3RyaW5nKHUpLnRyaW0oKTtcbiAgaWYgKHAgIT0gbnVsbCAmJiBTdHJpbmcocCkudHJpbSgpKSByZXR1cm4gU3RyaW5nKHApLnRyaW0oKTtcbiAgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwcmVmYWIgcmVmZXJlbmNlOiBwcmVmYWJVdWlkIChvciBhc3NldFV1aWQpLCBvciBwYXRoIC8gcHJlZmFiUGF0aFwiKTtcbn1cblxuLyoqIEV4aXN0aW5nIHByZWZhYiB0YXJnZXQgZm9yIHVwZGF0ZV9wcmVmYWIgKG5vZGUgdXVpZCBsaXZlcyBpbiB1dWlkIC8gbm9kZVV1aWQpLiAqL1xuZnVuY3Rpb24gcmVzb2x2ZVByZWZhYlRhcmdldEZvclVwZGF0ZShwYXlsb2FkOiBSZWNvcmQ8c3RyaW5nLCBhbnk+KTogc3RyaW5nIHtcbiAgY29uc3QgdSA9IHBheWxvYWQucHJlZmFiVXVpZCA/PyBwYXlsb2FkLnByZWZhYl91dWlkID8/IHBheWxvYWQudGFyZ2V0UHJlZmFiVXVpZCA/PyBwYXlsb2FkLnRhcmdldF9wcmVmYWJfdXVpZDtcbiAgY29uc3QgcCA9XG4gICAgcGF5bG9hZC5wcmVmYWJQYXRoID8/XG4gICAgcGF5bG9hZC5wcmVmYWJfcGF0aCA/P1xuICAgIHBheWxvYWQudGFyZ2V0UGF0aCA/P1xuICAgIHBheWxvYWQudGFyZ2V0X3BhdGggPz9cbiAgICBwYXlsb2FkLnRhcmdldF9wcmVmYWJfcGF0aDtcbiAgaWYgKHUgIT0gbnVsbCAmJiBTdHJpbmcodSkudHJpbSgpKSByZXR1cm4gU3RyaW5nKHUpLnRyaW0oKTtcbiAgaWYgKHAgIT0gbnVsbCAmJiBTdHJpbmcocCkudHJpbSgpKSByZXR1cm4gU3RyaW5nKHApLnRyaW0oKTtcbiAgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwcmVmYWIgdGFyZ2V0OiBwcmVmYWJVdWlkIG9yIHByZWZhYlBhdGggLyB0YXJnZXRQYXRoIGZvciB0aGUgZXhpc3RpbmcgLnByZWZhYiBhc3NldFwiKTtcbn1cblxuYXN5bmMgZnVuY3Rpb24gcXVlcnlQcmVmYWJBc3NldFN0cmljdChyZWY6IHN0cmluZyk6IFByb21pc2U8eyB1dWlkOiBzdHJpbmc7IGluZm86IFJlY29yZDxzdHJpbmcsIHVua25vd24+IH0+IHtcbiAgY29uc3QgciA9IHRvQXNzZXREYlVybElmUGF0aExpa2UocmVmKTtcbiAgY29uc3QgaW5mbyA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldC1pbmZvXCIsIHIpKSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IG51bGw7XG4gIGlmICghaW5mbyB8fCB0eXBlb2YgaW5mbyAhPT0gXCJvYmplY3RcIikgdGhyb3cgbmV3IEVycm9yKFwiUHJlZmFiIGFzc2V0IG5vdCBmb3VuZFwiKTtcbiAgY29uc3QgdXVpZCA9IFN0cmluZygoaW5mbyBhcyBhbnkpLnV1aWQgPz8gKGluZm8gYXMgYW55KS5fX3V1aWRfXyA/PyBcIlwiKS50cmltKCk7XG4gIGlmICghdXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiUHJlZmFiIGFzc2V0IGhhcyBubyB1dWlkXCIpO1xuICBjb25zdCB0ID0gU3RyaW5nKChpbmZvIGFzIGFueSkudHlwZSA/PyAoaW5mbyBhcyBhbnkpLmN0b3IgPz8gXCJcIikudHJpbSgpO1xuICBpZiAoIXQgfHwgIS9wcmVmYWIvaS50ZXN0KHQpKSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKGBBc3NldCBpcyBub3QgYSBQcmVmYWIgKHR5cGU9JHt0IHx8IFwidW5rbm93blwifSlgKTtcbiAgfVxuICByZXR1cm4geyB1dWlkLCBpbmZvIH07XG59XG5cbmZ1bmN0aW9uIHByZWZhYkRiVXJsRnJvbUFzc2V0SW5mbyhpbmZvOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiwgZmFsbGJhY2tSZWY6IHN0cmluZyk6IHN0cmluZyB7XG4gIGNvbnN0IHVybCA9IGluZm8udXJsICE9IG51bGwgPyBTdHJpbmcoaW5mby51cmwpIDogXCJcIjtcbiAgaWYgKHVybC5zdGFydHNXaXRoKFwiZGI6Ly9cIikpIHJldHVybiB1cmw7XG4gIGNvbnN0IHAgPSBpbmZvLnBhdGggIT0gbnVsbCA/IFN0cmluZyhpbmZvLnBhdGgpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpIDogXCJcIjtcbiAgaWYgKHAuc3RhcnRzV2l0aChcImRiOi8vXCIpKSByZXR1cm4gcDtcbiAgaWYgKHAuc3RhcnRzV2l0aChcImFzc2V0cy9cIikpIHJldHVybiB0b0Fzc2V0RGJVcmwocCk7XG4gIHJldHVybiBmYWxsYmFja1JlZi5zdGFydHNXaXRoKFwiZGI6Ly9cIikgPyBmYWxsYmFja1JlZiA6IHRvQXNzZXREYlVybElmUGF0aExpa2UoZmFsbGJhY2tSZWYpO1xufVxuXG5hc3luYyBmdW5jdGlvbiBjcmVhdGVQcmVmYWJGcm9tTm9kZUNvcmUobm9kZVV1aWQ6IHN0cmluZywgc2F2ZVBhdGhJbnB1dDogc3RyaW5nKTogUHJvbWlzZTx7IGRiVXJsOiBzdHJpbmc7IGFzc2V0SW5mbzogdW5rbm93biB9PiB7XG4gIGxldCBzYXZlUGF0aCA9IHNhdmVQYXRoSW5wdXQudHJpbSgpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpO1xuICBpZiAoIXNhdmVQYXRoLmVuZHNXaXRoKFwiLnByZWZhYlwiKSkgc2F2ZVBhdGggKz0gXCIucHJlZmFiXCI7XG4gIGNvbnN0IGRiVXJsID0gc2F2ZVBhdGguc3RhcnRzV2l0aChcImRiOi8vXCIpID8gc2F2ZVBhdGggOiB0b0Fzc2V0RGJVcmwoc2F2ZVBhdGgpO1xuICBsZXQgYXNzZXRJbmZvOiB1bmtub3duO1xuICB0cnkge1xuICAgIGFzc2V0SW5mbyA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcImNyZWF0ZS1wcmVmYWJcIiwgbm9kZVV1aWQsIGRiVXJsKTtcbiAgfSBjYXRjaCAoZXJyRGI6IGFueSkge1xuICAgIHRyeSB7XG4gICAgICBhc3NldEluZm8gPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJjcmVhdGUtcHJlZmFiXCIsIG5vZGVVdWlkLCBzYXZlUGF0aCk7XG4gICAgfSBjYXRjaCB7XG4gICAgICB0aHJvdyBlcnJEYjtcbiAgICB9XG4gIH1cbiAgdHJ5IHtcbiAgICBjb25zdCBmb2xkZXIgPSBkYlVybC5yZXBsYWNlKC9cXC9bXi9dKyQvLCBcIlwiKTtcbiAgICBpZiAoZm9sZGVyLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSAmJiBmb2xkZXIubGVuZ3RoID4gXCJkYjovL3hcIi5sZW5ndGgpIHtcbiAgICAgIGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInJlZnJlc2gtYXNzZXRcIiwgZm9sZGVyKTtcbiAgICB9XG4gIH0gY2F0Y2ggKF8pIHt9XG4gIHJldHVybiB7IGRiVXJsLCBhc3NldEluZm8gfTtcbn1cblxuLyoqIFRyeSBDcmVhdG9yIGVkaXRvciBjcmVhdGUtbm9kZSBvcHRpb24gc2hhcGVzIGZvciDigJxkcm9wIHByZWZhYiBpbiBoaWVyYXJjaHnigJ0uICovXG5hc3luYyBmdW5jdGlvbiBpbnN0YW50aWF0ZVByZWZhYlJvb3ROb2RlKHByZWZhYlV1aWQ6IHN0cmluZywgcGFyZW50Pzogc3RyaW5nKTogUHJvbWlzZTx7IG5vZGVVdWlkOiBzdHJpbmc7IHN0cmF0ZWd5OiBzdHJpbmcgfT4ge1xuICBjb25zdCBwID0gcGFyZW50Py50cmltKCkgfHwgdW5kZWZpbmVkO1xuICBjb25zdCBzdHJhdGVnaWVzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgb3B0czogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfT4gPSBbXG4gICAgeyBuYW1lOiBcImFzc2V0VXVpZFwiLCBvcHRzOiB7IHBhcmVudDogcCwgYXNzZXRVdWlkOiBwcmVmYWJVdWlkIH0gfSxcbiAgICB7IG5hbWU6IFwicHJlZmFiXCIsIG9wdHM6IHsgcGFyZW50OiBwLCBwcmVmYWI6IHByZWZhYlV1aWQgfSB9LFxuICAgIHsgbmFtZTogXCJwcmVmYWJVdWlkXCIsIG9wdHM6IHsgcGFyZW50OiBwLCBwcmVmYWJVdWlkOiBwcmVmYWJVdWlkIH0gfSxcbiAgICB7IG5hbWU6IFwidHlwZV91dWlkX2xlZ2FjeVwiLCBvcHRzOiB7IHBhcmVudDogcCwgdHlwZTogcHJlZmFiVXVpZCB9IH0sXG4gIF07XG4gIGxldCBsYXN0RXJyID0gXCJcIjtcbiAgZm9yIChjb25zdCB7IG5hbWUsIG9wdHMgfSBvZiBzdHJhdGVnaWVzKSB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGlkID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcImNyZWF0ZS1ub2RlXCIsIG9wdHMpKSBhcyB1bmtub3duO1xuICAgICAgaWYgKHR5cGVvZiBpZCA9PT0gXCJzdHJpbmdcIiAmJiBpZC5sZW5ndGggPiA4KSByZXR1cm4geyBub2RlVXVpZDogaWQsIHN0cmF0ZWd5OiBuYW1lIH07XG4gICAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgICBsYXN0RXJyID0gZT8ubWVzc2FnZSB8fCBTdHJpbmcoZSk7XG4gICAgfVxuICB9XG4gIHRocm93IG5ldyBFcnJvcihcbiAgICBsYXN0RXJyXG4gICAgICA/IGBFZGl0b3IgcmVqZWN0ZWQgYWxsIHByZWZhYiBjcmVhdGUtbm9kZSBzdHJhdGVnaWVzOiAke2xhc3RFcnJ9YFxuICAgICAgOiBcIkVkaXRvciByZWplY3RlZCBhbGwgcHJlZmFiIGNyZWF0ZS1ub2RlIHN0cmF0ZWdpZXNcIixcbiAgKTtcbn1cblxuZnVuY3Rpb24gbm9kZUR1bXBMb29rc1ByZWZhYkxpbmtlZChkdW1wOiBhbnkpOiBib29sZWFuIHtcbiAgaWYgKCFkdW1wIHx8IHR5cGVvZiBkdW1wICE9PSBcIm9iamVjdFwiKSByZXR1cm4gZmFsc2U7XG4gIGNvbnN0IHYgPSBkdW1wLnZhbHVlICE9PSB1bmRlZmluZWQgJiYgdHlwZW9mIGR1bXAudmFsdWUgPT09IFwib2JqZWN0XCIgPyBkdW1wLnZhbHVlIDogZHVtcDtcbiAgZm9yIChjb25zdCBrIG9mIFtcIl9wcmVmYWJcIiwgXCJwcmVmYWJcIiwgXCJfX3ByZWZhYl9fXCJdKSB7XG4gICAgY29uc3QgeCA9IChkdW1wIGFzIGFueSlba10gPz8gKHYgYXMgYW55KVtrXTtcbiAgICBpZiAoeCAhPSBudWxsICYmIHR5cGVvZiB4ID09PSBcIm9iamVjdFwiKSByZXR1cm4gdHJ1ZTtcbiAgfVxuICBjb25zdCBjaCA9IGR1bXAuY2hpbGRyZW47XG4gIHJldHVybiBBcnJheS5pc0FycmF5KGNoKSAmJiBjaC5sZW5ndGggPiAwO1xufVxuXG4vKiogRmFsbGJhY2sgd2hlbiBjcmVhdGUtbm9kZSBkaWQgbm90IGV4cGFuZCB0aGUgdGVtcGxhdGUg4oCUIGxpbmsgUHJlZmFiSW5mbyBvbiByb290LiAqL1xuYXN5bmMgZnVuY3Rpb24gdHJ5U2V0Tm9kZVByZWZhYkluZm8obm9kZVV1aWQ6IHN0cmluZywgcHJlZmFiVXVpZDogc3RyaW5nKTogUHJvbWlzZTxib29sZWFuPiB7XG4gIGNvbnN0IGF0dGVtcHRzOiBBcnJheTx7IHBhdGg6IHN0cmluZzsgZHVtcDogeyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duIH0gfT4gPSBbXG4gICAgeyBwYXRoOiBcInByZWZhYlwiLCBkdW1wOiB7IHR5cGU6IFwiY2MuUHJlZmFiSW5mb1wiLCB2YWx1ZTogeyBfX3V1aWRfXzogcHJlZmFiVXVpZCB9IH0gfSxcbiAgICB7XG4gICAgICBwYXRoOiBcIl9wcmVmYWJcIixcbiAgICAgIGR1bXA6IHtcbiAgICAgICAgdHlwZTogXCJjYy5QcmVmYWJJbmZvXCIsXG4gICAgICAgIHZhbHVlOiB7XG4gICAgICAgICAgX191dWlkX186IHByZWZhYlV1aWQsXG4gICAgICAgICAgZmlsZUlkOiBcIlwiLFxuICAgICAgICAgIGluc3RhbmNlOiBudWxsLFxuICAgICAgICAgIHRhcmdldE92ZXJyaWRlczogbnVsbCxcbiAgICAgICAgICBuZXN0ZWRQcmVmYWJJbnN0YW5jZVJvb3RzOiBudWxsLFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICB9LFxuICBdO1xuICBmb3IgKGNvbnN0IHsgcGF0aCwgZHVtcCB9IG9mIGF0dGVtcHRzKSB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IG9rID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHtcbiAgICAgICAgdXVpZDogbm9kZVV1aWQsXG4gICAgICAgIHBhdGgsXG4gICAgICAgIGR1bXA6IGR1bXAgYXMgYW55LFxuICAgICAgICByZWNvcmQ6IHRydWUsXG4gICAgICB9KTtcbiAgICAgIGlmIChvayA9PT0gdHJ1ZSkgcmV0dXJuIHRydWU7XG4gICAgfSBjYXRjaCAoXykge31cbiAgfVxuICByZXR1cm4gZmFsc2U7XG59XG5cbi8qKlxuICogSlNPTiBlcnJvciBmb3IgUE9TVCAvY29tbWFuZC4gRGVmYXVsdCBIVFRQIDIwMCBzbyBNQ1AgYGZldGNoYCBhbHdheXMgcmV0dXJucyBhIGJvZHlcbiAqIG1vZGVscyBjYW4gcGFyc2U7IHVzZSBub24tMjAwIG9ubHkgZm9yIGludmFsaWQgcmVxdWVzdCBlbnZlbG9wZSAoZS5nLiB1bmtub3duIGFjdGlvbikuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBzZW5kRXJyb3JSZXMoXG4gIHJlczogUmVzcG9uc2UsXG4gIG1lc3NhZ2U6IHN0cmluZyxcbiAgY29kZTogbnVtYmVyID0gMjAwLFxuICBleHRyYXM/OiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPixcbik6IHZvaWQge1xuICBjb25zb2xlLmVycm9yKFwiW01DUCBCcmlkZ2UgRXJyb3JdIFwiICsgbWVzc2FnZSk7XG4gIHJlcy5zZXRIZWFkZXIoXCJDb250ZW50LVR5cGVcIiwgXCJhcHBsaWNhdGlvbi9qc29uXCIpO1xuICByZXMud3JpdGVIZWFkKGNvZGUpO1xuICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcImVycm9yXCIsIG1lc3NhZ2UsIC4uLmV4dHJhcyB9KSk7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBkaXNwYXRjaFBvc3RDb21tYW5kKFxuICByZXM6IFJlc3BvbnNlLFxuICBkYXRhOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPixcbik6IFByb21pc2U8dm9pZD4ge1xuICB0cnkge1xuICAgICAgICAgIGNvbnN0IGFjdGlvbiA9IGRhdGEuYWN0aW9uICE9IG51bGwgPyBTdHJpbmcoZGF0YS5hY3Rpb24pLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgY29uc3QgcGF5bG9hZCA9IChkYXRhLnBheWxvYWQgfHwge30pIGFzIFJlY29yZDxzdHJpbmcsIGFueT47XG4gICAgICAgICAgaWYgKCFhY3Rpb24pIHtcbiAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICBtZXNzYWdlOiBcIk5vIGFjdGlvblwiLFxuICAgICAgICAgICAgICBoaW50OiBcIlBhc3MgYWN0aW9uIGFuZCBwYXlsb2FkOyBzZWUgR0VUIC9hY3Rpb25zIGZvciBhdmFpbGFibGUgY29tbWFuZHNcIixcbiAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG4gICAgICAgICAgY29uc29sZS5sb2coXCJbTUNQIEJyaWRnZV0gQ29tbWFuZDogXCIgKyBhY3Rpb24gKyBcIiB8IFBheWxvYWQ6IFwiICsgSlNPTi5zdHJpbmdpZnkocGF5bG9hZCkpO1xuXG4gICAgICAgICAgLy8gLS0tIHBpbmcgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJwaW5nXCIpIHtcbiAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgIHJlcy5lbmQoXG4gICAgICAgICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IFwiQ29jb3MgRWRpdG9yIE9LXCIsXG4gICAgICAgICAgICAgICAgZWRpdG9yVmVyc2lvbjogRWRpdG9yLkFwcC52ZXJzaW9uLFxuICAgICAgICAgICAgICAgIGJyaWRnZVZlcnNpb246IGdldE1jcEJyaWRnZVZlcnNpb24oKSxcbiAgICAgICAgICAgICAgfSksXG4gICAgICAgICAgICApO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBSZWFkLW9ubHkgZWRpdG9yIGNvbnRleHQgKHByb2plY3QgcGF0aCwgc2NlbmUgcm9vdCwgc2VsZWN0aW9uKSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInF1ZXJ5X2VkaXRvcl9jb250ZXh0XCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IGNvbnRleHQgPSBhd2FpdCBxdWVyeUVkaXRvckNvbnRleHRNY3AoZ2V0TWNwQnJpZGdlVmVyc2lvbigpKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgLi4uY29udGV4dCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnlfZWRpdG9yX2NvbnRleHQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBSZWFkLW9ubHkgdXVpZCDihpQgZGIgdXJsIOKGlCBmcyBwYXRoIChhc3NldC1kYikgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJyZXNvbHZlX2Fzc2V0X2xvY2F0aW9uXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG91dCA9IGF3YWl0IHJlc29sdmVBc3NldExvY2F0aW9uRm9yTWNwKHtcbiAgICAgICAgICAgICAgICB1dWlkOiBwYXlsb2FkLnV1aWQsXG4gICAgICAgICAgICAgICAgdXJsOiBwYXlsb2FkLnVybCxcbiAgICAgICAgICAgICAgICBwYXRoOiBwYXlsb2FkLnBhdGgsXG4gICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBhc3NldDogb3V0IH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGByZXNvbHZlX2Fzc2V0X2xvY2F0aW9uIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gQ29uc29sZSBlcnJvcnMgb25seSAoc3RydWN0dXJlZCkgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJnZXRfY29uc29sZV9lcnJvcl9zdW1tYXJ5XCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGxldCBsaXN0ID0gRWRpdG9yLkxvZ2dlci5xdWVyeSgpO1xuICAgICAgICAgICAgICBjb25zdCBzaW5jZSA9IHR5cGVvZiBwYXlsb2FkLnNpbmNlID09PSBcIm51bWJlclwiID8gcGF5bG9hZC5zaW5jZSA6IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgaWYgKHNpbmNlICE9PSB1bmRlZmluZWQpIHtcbiAgICAgICAgICAgICAgICBsaXN0ID0gbGlzdC5maWx0ZXIoKGU6IHsgdGltZTogbnVtYmVyIH0pID0+IGUudGltZSA+IHNpbmNlKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBsaXN0ID0gbGlzdC5maWx0ZXIoKGU6IHsgdHlwZTogc3RyaW5nIH0pID0+IGUudHlwZSA9PT0gXCJlcnJvclwiKTtcbiAgICAgICAgICAgICAgY29uc3QgdG90YWwgPSBsaXN0Lmxlbmd0aDtcbiAgICAgICAgICAgICAgY29uc3QgZGVmYXVsdExpbWl0ID0gNTA7XG4gICAgICAgICAgICAgIGNvbnN0IGxpbSA9XG4gICAgICAgICAgICAgICAgdHlwZW9mIHBheWxvYWQubGltaXQgPT09IFwibnVtYmVyXCIgJiYgcGF5bG9hZC5saW1pdCA+IDBcbiAgICAgICAgICAgICAgICAgID8gTWF0aC5taW4oTWF0aC5mbG9vcihwYXlsb2FkLmxpbWl0KSwgNTAwKVxuICAgICAgICAgICAgICAgICAgOiBkZWZhdWx0TGltaXQ7XG4gICAgICAgICAgICAgIGNvbnN0IHNsaWNlID0gbGlzdC5zbGljZSgtbGltKTtcbiAgICAgICAgICAgICAgY29uc3QgaW5jbHVkZVN0YWNrID0gcGF5bG9hZC5pbmNsdWRlU3RhY2sgPT09IHRydWU7XG4gICAgICAgICAgICAgIGNvbnN0IGVycm9ycyA9IHNsaWNlLm1hcCgoZTogeyB0aW1lOiBudW1iZXI7IHR5cGU6IHN0cmluZzsgbWVzc2FnZTogc3RyaW5nOyBzdGFjaz86IHN0cmluZyB9KSA9PiAoe1xuICAgICAgICAgICAgICAgIHRpbWU6IGUudGltZSxcbiAgICAgICAgICAgICAgICB0eXBlOiBlLnR5cGUsXG4gICAgICAgICAgICAgICAgbWVzc2FnZTogZS5tZXNzYWdlLFxuICAgICAgICAgICAgICAgIC4uLihpbmNsdWRlU3RhY2sgJiYgZS5zdGFjayA/IHsgc3RhY2s6IGUuc3RhY2sgfSA6IHt9KSxcbiAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoXG4gICAgICAgICAgICAgICAgSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICAgIGVycm9ycyxcbiAgICAgICAgICAgICAgICAgIGNvdW50OiBlcnJvcnMubGVuZ3RoLFxuICAgICAgICAgICAgICAgICAgdG90YWxFcnJvcnNNYXRjaGluZzogdG90YWwsXG4gICAgICAgICAgICAgICAgfSksXG4gICAgICAgICAgICAgICk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgZ2V0X2NvbnNvbGVfZXJyb3Jfc3VtbWFyeSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIDEuIENyZWF0ZSBub2RlIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiY3JlYXRlX25vZGVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZU5hbWUgPSBwYXlsb2FkLm5hbWUgfHwgXCJBSV9Ob2RlXCI7XG4gICAgICAgICAgICAgIGNvbnN0IHBhcmVudFV1aWQgPSBwYXlsb2FkLnBhcmVudCB8fCB1bmRlZmluZWQ7IFxuICAgICAgICAgICAgICBcbiAgICAgICAgICAgICAgLy8gQ3JlYXRlIG5vZGVcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJjcmVhdGUtbm9kZVwiLCB7XG4gICAgICAgICAgICAgICAgcGFyZW50OiBwYXJlbnRVdWlkLFxuICAgICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgICAvLyBTZXQgbm9kZSBuYW1lIGltbWVkaWF0ZWx5XG4gICAgICAgICAgICAgIGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7XG4gICAgICAgICAgICAgICAgdXVpZDogbm9kZVV1aWQsXG4gICAgICAgICAgICAgICAgcGF0aDogXCJuYW1lXCIsXG4gICAgICAgICAgICAgICAgZHVtcDogeyB0eXBlOiBcInN0cmluZ1wiLCB2YWx1ZTogbm9kZU5hbWUgfVxuICAgICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCB1dWlkOiBub2RlVXVpZCwgbWVzc2FnZTogYE5vZGUgWyR7bm9kZU5hbWV9XSBjcmVhdGVkYCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgQ3JlYXRlIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gMi4gRGVsZXRlIG5vZGUgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJkZWxldGVfbm9kZVwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBpZiAoIXBheWxvYWQudXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBjb25zdCB1dWlkcyA9IEFycmF5LmlzQXJyYXkocGF5bG9hZC51dWlkKSA/IHBheWxvYWQudXVpZCA6IFtwYXlsb2FkLnV1aWRdO1xuICAgICAgICAgICAgICBjb25zdCBpZHMgPSB1dWlkcy5tYXAoKGlkOiB1bmtub3duKSA9PiBTdHJpbmcoaWQpLnRyaW0oKSkuZmlsdGVyKEJvb2xlYW4pO1xuICAgICAgICAgICAgICBpZiAoIWlkcy5sZW5ndGgpIHRocm93IG5ldyBFcnJvcihcIkludmFsaWQgdXVpZFwiKTtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicmVtb3ZlLW5vZGVcIiwgeyB1dWlkOiBpZHMubGVuZ3RoID09PSAxID8gaWRzWzBdIDogaWRzIH0pO1xuICAgICAgICAgICAgICBmb3IgKGNvbnN0IGlkIG9mIGlkcykge1xuICAgICAgICAgICAgICAgIHRyeSB7IEVkaXRvci5NZXNzYWdlLmJyb2FkY2FzdChcInNjZW5lOm5vdGlmeS1ub2RlLWNoYW5nZWRcIiwgaWQpOyB9IGNhdGNoIChfKSB7fVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiTm9kZShzKSByZW1vdmVkXCIgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYERlbGV0ZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFVuaXZlcnNhbCBwcm9wZXJ0eSB3cml0ZXI6IHVzZSBuYXRpdmUgcGF0aHMgZnJvbSBxdWVyeV9ub2RlX2luc3BlY3RvcjsgZG8gbm90IHJlcGxhY2UgZG90cyB3aXRoIHNsYXNoZXMgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJ1cGRhdGVfbm9kZVwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCB7IHV1aWQsIHBhdGgsIHR5cGUsIHZhbHVlIH0gPSBwYXlsb2FkO1xuICAgICAgICAgICAgICBpZiAoIXV1aWQgfHwgIXBhdGggfHwgdmFsdWUgPT09IHVuZGVmaW5lZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkLCBwYXRoLCBvciB2YWx1ZVwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPSBTdHJpbmcodXVpZCkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCBwYXRoU3RyID0gU3RyaW5nKHBhdGgpLnRyaW0oKTtcblxuICAgICAgICAgICAgICBsZXQgZHVtcFR5cGUgPSB0eXBlO1xuICAgICAgICAgICAgICBpZiAoIWR1bXBUeXBlKSB7XG4gICAgICAgICAgICAgICAgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJudW1iZXJcIikgZHVtcFR5cGUgPSBcImNjLkZsb2F0XCI7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAodHlwZW9mIHZhbHVlID09PSBcImJvb2xlYW5cIikgZHVtcFR5cGUgPSBcImNjLkJvb2xlYW5cIjtcbiAgICAgICAgICAgICAgICBlbHNlIGlmICh0eXBlb2YgdmFsdWUgPT09IFwic3RyaW5nXCIpIGR1bXBUeXBlID0gXCJjYy5TdHJpbmdcIjtcbiAgICAgICAgICAgICAgICBlbHNlIGlmICh2YWx1ZSAmJiB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIpIHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHYgPSB2YWx1ZSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgICBpZiAodi51dWlkICE9IG51bGwgfHwgdi5fX3V1aWRfXyAhPSBudWxsKSBkdW1wVHlwZSA9IHBhdGhTdHIudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpID8gXCJjYy5TcHJpdGVGcmFtZVwiIDogXCJjYy5Bc3NldFwiO1xuICAgICAgICAgICAgICAgICAgZWxzZSBpZiAoXCJyXCIgaW4gdiAmJiBcImdcIiBpbiB2ICYmIFwiYlwiIGluIHYpIGR1bXBUeXBlID0gXCJjYy5Db2xvclwiO1xuICAgICAgICAgICAgICAgICAgZWxzZSBpZiAoXCJ3aWR0aFwiIGluIHYgJiYgXCJoZWlnaHRcIiBpbiB2KSBkdW1wVHlwZSA9IFwiY2MuU2l6ZVwiO1xuICAgICAgICAgICAgICAgICAgZWxzZSBpZiAoXCJ4XCIgaW4gdiAmJiBcInlcIiBpbiB2ICYmIFwielwiIGluIHYpIGR1bXBUeXBlID0gXCJjYy5WZWMzXCI7XG4gICAgICAgICAgICAgICAgICBlbHNlIGlmIChcInhcIiBpbiB2ICYmIFwieVwiIGluIHYgJiYgIShcInpcIiBpbiB2KSAmJiAhKFwid2lkdGhcIiBpbiB2KSkgZHVtcFR5cGUgPSBcImNjLlZlYzJcIjtcbiAgICAgICAgICAgICAgICAgIGVsc2UgZHVtcFR5cGUgPSBcImNjLk9iamVjdFwiO1xuICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICBkdW1wVHlwZSA9IFwiY2MuU3RyaW5nXCI7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgbGV0IGR1bXBWYWx1ZSA9IHZhbHVlO1xuICAgICAgICAgICAgICBpZiAodmFsdWUgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgdSA9ICh2YWx1ZSBhcyBhbnkpLnV1aWQgPz8gKHZhbHVlIGFzIGFueSkuX191dWlkX187XG4gICAgICAgICAgICAgICAgaWYgKHUgIT0gbnVsbCkge1xuICAgICAgICAgICAgICAgICAgbGV0IHJlc29sdmVkVXVpZCA9IFN0cmluZyh1KS50cmltKCk7XG4gICAgICAgICAgICAgICAgICBpZiAoZHVtcFR5cGUgPT09IFwiY2MuU3ByaXRlRnJhbWVcIiAmJiAhcmVzb2x2ZWRVdWlkLmluY2x1ZGVzKFwiQFwiKSkge1xuICAgICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICAgIHJlc29sdmVkVXVpZCA9IGF3YWl0IHJlc29sdmVTcHJpdGVGcmFtZVV1aWQocmVzb2x2ZWRVdWlkKTtcbiAgICAgICAgICAgICAgICAgICAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgICAgICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgICAgICAgICBhY3Rpb246IFwidXBkYXRlX25vZGVcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGUubWVzc2FnZSB8fCBcIlNwcml0ZUZyYW1lIHJlc29sdmUgZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgICAgICAgICAgcmVhc29uOiBcInJlc291cmNlX25vdF9mb3VuZF9vcl9pbnZhbGlkXCIsXG4gICAgICAgICAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgZHVtcFZhbHVlID0geyB1dWlkOiByZXNvbHZlZFV1aWQsIF9fdXVpZF9fOiByZXNvbHZlZFV1aWQgfTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICBjb25zdCBkdW1wID0geyB0eXBlOiBkdW1wVHlwZSwgdmFsdWU6IGR1bXBWYWx1ZSB9O1xuICAgICAgICAgICAgICBjb25zdCBvayA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7XG4gICAgICAgICAgICAgICAgdXVpZDogbm9kZVV1aWQsXG4gICAgICAgICAgICAgICAgcGF0aDogcGF0aFN0cixcbiAgICAgICAgICAgICAgICBkdW1wOiBkdW1wIGFzIGFueSxcbiAgICAgICAgICAgICAgICByZWNvcmQ6IHRydWUsXG4gICAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICAgIGlmIChvayA9PT0gZmFsc2UpIHtcbiAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcbiAgICAgICAgICAgICAgICAgIGFjdGlvbjogXCJ1cGRhdGVfbm9kZVwiLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogYFByb3BlcnR5IFske3BhdGhTdHJ9XSByZWplY3RlZCBieSBlbmdpbmU7IGNoZWNrIHR5cGUgKCR7ZHVtcFR5cGV9KSBvciB2YWx1ZWAsXG4gICAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgICAgcmVhc29uOiBcImVuZ2luZV9yZWplY3RlZFwiLFxuICAgICAgICAgICAgICAgICAgaGludDogXCJVc2UgcXVlcnlfbm9kZV9pbnNwZWN0b3IgZm9yIGV4YWN0IHBhdGggYW5kIGR1bXAgdHlwZXMuXCIsXG4gICAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBub3RpZnlTY2VuZU5vZGVDaGFuZ2VkKG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogYFByb3BlcnR5IFske3BhdGhTdHJ9XSB1cGRhdGVkIHdpdGggdHlwZSAke2R1bXBUeXBlfWAsIHNldF9zdGF0dXM6IFwic3VjY2Vzc1wiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgYWN0aW9uOiBcInVwZGF0ZV9ub2RlXCIsXG4gICAgICAgICAgICAgICAgbWVzc2FnZTogYHVwZGF0ZV9ub2RlIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLFxuICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgcmVhc29uOiBlcnIubWVzc2FnZSAmJiAvXFx1NGUwZFxcdTViNThcXHU1NzI4fHVuZGVmaW5lZHx3aWR0aC8udGVzdChlcnIubWVzc2FnZSkgPyBcInJlc291cmNlX25vdF9mb3VuZF9vcl9pbnZhbGlkXCIgOiBcImVuZ2luZV9lcnJvclwiLFxuICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFNlbGVjdCBub2RlKHMpIGZvciBJbnNwZWN0b3ItLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInNlbGVjdF9ub2RlXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IHV1aWQgPSBwYXlsb2FkLnV1aWQ7XG4gICAgICAgICAgICAgIGlmICh1dWlkID09IG51bGwpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgdXVpZHMgPSBBcnJheS5pc0FycmF5KHV1aWQpID8gdXVpZCA6IFt1dWlkXTtcbiAgICAgICAgICAgICAgY29uc3QgdmFsaWQgPSB1dWlkcy5maWx0ZXIoKGlkOiB1bmtub3duKSA9PiBpZCAhPSBudWxsICYmIFN0cmluZyhpZCkudHJpbSgpICE9PSBcIlwiKTtcbiAgICAgICAgICAgICAgaWYgKCF2YWxpZC5sZW5ndGgpIHRocm93IG5ldyBFcnJvcihcIkludmFsaWQgdXVpZFwiKTtcbiAgICAgICAgICAgICAgRWRpdG9yLlNlbGVjdGlvbi5zZWxlY3QoXCJub2RlXCIsIHZhbGlkLmxlbmd0aCA9PT0gMSA/IHZhbGlkWzBdIDogdmFsaWQpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIk5vZGUocykgc2VsZWN0ZWQ7IEluc3BlY3RvciB1cGRhdGVkXCIsIGNvdW50OiB2YWxpZC5sZW5ndGggfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYFNlbGVjdCBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIEJhdGNoIHNldC1wcm9wZXJ0eSBjYWxscyB3aXRoIHNhbWUgdHlwZSBpbmZlcmVuY2UgYXMgdXBkYXRlX25vZGUgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJ1cGRhdGVfbm9kZV9wcm9wZXJ0aWVzXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gcGF5bG9hZC51dWlkICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBwcm9wZXJ0aWVzID0gcGF5bG9hZC5wcm9wZXJ0aWVzO1xuICAgICAgICAgICAgICBjb25zdCB0eXBlcyA9IChwYXlsb2FkLnR5cGVzIHx8IHt9KSBhcyBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+O1xuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGlmICghcHJvcGVydGllcyB8fCB0eXBlb2YgcHJvcGVydGllcyAhPT0gXCJvYmplY3RcIiB8fCBBcnJheS5pc0FycmF5KHByb3BlcnRpZXMpKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHByb3BlcnRpZXMgb2JqZWN0XCIpO1xuICAgICAgICAgICAgICBjb25zdCBlbnRyaWVzID0gT2JqZWN0LmVudHJpZXMocHJvcGVydGllcyk7XG4gICAgICAgICAgICAgIGlmICghZW50cmllcy5sZW5ndGgpIHRocm93IG5ldyBFcnJvcihcInByb3BlcnRpZXMgaXMgZW1wdHlcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHVwZGF0ZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICAgICAgICAgIGNvbnN0IGZhaWxlZDogQXJyYXk8eyBwYXRoOiBzdHJpbmc7IHJlYXNvbj86IHN0cmluZyB9PiA9IFtdO1xuICAgICAgICAgICAgICBmb3IgKGNvbnN0IFtwYXRoLCB2YWx1ZV0gb2YgZW50cmllcykge1xuICAgICAgICAgICAgICAgIGlmIChwYXRoID09PSBcIlwiIHx8IHZhbHVlID09PSB1bmRlZmluZWQpIGNvbnRpbnVlO1xuICAgICAgICAgICAgICAgIGNvbnN0IHBhdGhTdHIgPSBTdHJpbmcocGF0aCkudHJpbSgpO1xuICAgICAgICAgICAgICAgIGxldCBkdW1wVHlwZSA9IHR5cGVzW3BhdGhTdHJdO1xuICAgICAgICAgICAgICAgIGlmICghZHVtcFR5cGUpIHtcbiAgICAgICAgICAgICAgICAgIGlmICh0eXBlb2YgdmFsdWUgPT09IFwibnVtYmVyXCIpIGR1bXBUeXBlID0gXCJjYy5GbG9hdFwiO1xuICAgICAgICAgICAgICAgICAgZWxzZSBpZiAodHlwZW9mIHZhbHVlID09PSBcImJvb2xlYW5cIikgZHVtcFR5cGUgPSBcImNjLkJvb2xlYW5cIjtcbiAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJzdHJpbmdcIikgZHVtcFR5cGUgPSBcImNjLlN0cmluZ1wiO1xuICAgICAgICAgICAgICAgICAgZWxzZSBpZiAodmFsdWUgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHYgPSB2YWx1ZSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgICAgIGlmICh2LnV1aWQgIT0gbnVsbCB8fCB2Ll9fdXVpZF9fICE9IG51bGwpIGR1bXBUeXBlID0gcGF0aFN0ci50b0xvd2VyQ2FzZSgpLmluY2x1ZGVzKFwic3ByaXRlZnJhbWVcIikgPyBcImNjLlNwcml0ZUZyYW1lXCIgOiBcImNjLkFzc2V0XCI7XG4gICAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKFwiclwiIGluIHYgJiYgXCJnXCIgaW4gdiAmJiBcImJcIiBpbiB2KSBkdW1wVHlwZSA9IFwiY2MuQ29sb3JcIjtcbiAgICAgICAgICAgICAgICAgICAgZWxzZSBpZiAoXCJ3aWR0aFwiIGluIHYgJiYgXCJoZWlnaHRcIiBpbiB2KSBkdW1wVHlwZSA9IFwiY2MuU2l6ZVwiO1xuICAgICAgICAgICAgICAgICAgICBlbHNlIGlmIChcInhcIiBpbiB2ICYmIFwieVwiIGluIHYgJiYgXCJ6XCIgaW4gdikgZHVtcFR5cGUgPSBcImNjLlZlYzNcIjtcbiAgICAgICAgICAgICAgICAgICAgZWxzZSBpZiAoXCJ4XCIgaW4gdiAmJiBcInlcIiBpbiB2ICYmICEoXCJ6XCIgaW4gdikgJiYgIShcIndpZHRoXCIgaW4gdikpIGR1bXBUeXBlID0gXCJjYy5WZWMyXCI7XG4gICAgICAgICAgICAgICAgICAgIGVsc2UgZHVtcFR5cGUgPSBcImNjLk9iamVjdFwiO1xuICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgZHVtcFR5cGUgPSBcImNjLlN0cmluZ1wiO1xuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBsZXQgZHVtcFZhbHVlID0gdmFsdWU7XG4gICAgICAgICAgICAgICAgaWYgKHZhbHVlICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIikge1xuICAgICAgICAgICAgICAgICAgY29uc3QgdSA9ICh2YWx1ZSBhcyBhbnkpLnV1aWQgPz8gKHZhbHVlIGFzIGFueSkuX191dWlkX187XG4gICAgICAgICAgICAgICAgICBpZiAodSAhPSBudWxsKSB7XG4gICAgICAgICAgICAgICAgICAgIGxldCByZXNvbHZlZFV1aWQgPSBTdHJpbmcodSkudHJpbSgpO1xuICAgICAgICAgICAgICAgICAgICBpZiAoZHVtcFR5cGUgPT09IFwiY2MuU3ByaXRlRnJhbWVcIiAmJiAhcmVzb2x2ZWRVdWlkLmluY2x1ZGVzKFwiQFwiKSkge1xuICAgICAgICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgICAgICByZXNvbHZlZFV1aWQgPSBhd2FpdCByZXNvbHZlU3ByaXRlRnJhbWVVdWlkKHJlc29sdmVkVXVpZCk7XG4gICAgICAgICAgICAgICAgICAgICAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBmYWlsZWQucHVzaCh7IHBhdGg6IHBhdGhTdHIsIHJlYXNvbjogZS5tZXNzYWdlIHx8IFwicmVzb3VyY2Vfbm90X2ZvdW5kX29yX2ludmFsaWRcIiB9KTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB7IHV1aWQ6IHJlc29sdmVkVXVpZCwgX191dWlkX186IHJlc29sdmVkVXVpZCB9O1xuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBjb25zdCBkdW1wID0geyB0eXBlOiBkdW1wVHlwZSwgdmFsdWU6IGR1bXBWYWx1ZSB9O1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCBvayA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7XG4gICAgICAgICAgICAgICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICAgICAgICAgICAgICBwYXRoOiBwYXRoU3RyLFxuICAgICAgICAgICAgICAgICAgICBkdW1wOiBkdW1wIGFzIGFueSxcbiAgICAgICAgICAgICAgICAgICAgcmVjb3JkOiB0cnVlLFxuICAgICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgICAgICBpZiAob2sgPT09IHRydWUpIHtcbiAgICAgICAgICAgICAgICAgICAgdXBkYXRlZC5wdXNoKHBhdGhTdHIpO1xuICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgZmFpbGVkLnB1c2goeyBwYXRoOiBwYXRoU3RyLCByZWFzb246IFwiZW5naW5lX3JlamVjdGVkXCIgfSk7XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgICAgICAgICAgICAgICBmYWlsZWQucHVzaCh7IHBhdGg6IHBhdGhTdHIsIHJlYXNvbjogZS5tZXNzYWdlIHx8IFwiZW5naW5lX2Vycm9yXCIgfSk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIG5vdGlmeVNjZW5lTm9kZUNoYW5nZWQobm9kZVV1aWQpO1xuICAgICAgICAgICAgICBjb25zdCBzZXRTdGF0dXMgPSBmYWlsZWQubGVuZ3RoID09PSAwID8gXCJzdWNjZXNzXCIgOiAodXBkYXRlZC5sZW5ndGggPiAwID8gXCJwYXJ0aWFsXCIgOiBcImZhaWxlZFwiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IGZhaWxlZC5sZW5ndGggPT09IDAgPyBcInN1Y2Nlc3NcIiA6IFwiZXJyb3JcIixcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwidXBkYXRlX25vZGVfcHJvcGVydGllc1wiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGZhaWxlZC5sZW5ndGggPT09IDAgPyBgVXBkYXRlZCAke3VwZGF0ZWQubGVuZ3RofSBwcm9wZXJ0aWVzYCA6IGBVcGRhdGVkICR7dXBkYXRlZC5sZW5ndGh9IHByb3BlcnRpZXMsICR7ZmFpbGVkLmxlbmd0aH0gZmFpbGVkYCxcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBzZXRTdGF0dXMsXG4gICAgICAgICAgICAgICAgdXBkYXRlZCxcbiAgICAgICAgICAgICAgICBmYWlsZWQ6IGZhaWxlZC5sZW5ndGggPyBmYWlsZWQgOiB1bmRlZmluZWQsXG4gICAgICAgICAgICAgICAgaGludDpcbiAgICAgICAgICAgICAgICAgIGZhaWxlZC5sZW5ndGggPiAwXG4gICAgICAgICAgICAgICAgICAgID8gXCJJbnNwZWN0IGZhaWxlZFtdLnJlYXNvbjsgZml4IHBhdGhzL3R5cGVzIHdpdGggcXVlcnlfbm9kZV9pbnNwZWN0b3IsIHRoZW4gcmV0cnkgZmFpbGVkIGtleXMgb25seS5cIlxuICAgICAgICAgICAgICAgICAgICA6IHVuZGVmaW5lZCxcbiAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwidXBkYXRlX25vZGVfcHJvcGVydGllc1wiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGB1cGRhdGVfbm9kZV9wcm9wZXJ0aWVzIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLFxuICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgcmVhc29uOiBcInZhbGlkYXRpb25fb3JfaW50ZXJuYWxfZXJyb3JcIixcbiAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBhZGRfY29tcG9uZW50IChHcmFwaGljcyB2cyBTcHJpdGUgZ3VhcmQpIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiYWRkX2NvbXBvbmVudFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCB7IHV1aWQsIGNvbXBvbmVudE5hbWUgfSA9IHBheWxvYWQ7XG4gICAgICAgICAgICAgIGlmICghdXVpZCB8fCAhY29tcG9uZW50TmFtZSkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkIG9yIGNvbXBvbmVudE5hbWVcIik7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gU3RyaW5nKHV1aWQpLnRyaW0oKTtcbiAgICAgICAgICAgICAgY29uc3QgcmF3TmFtZSA9IFN0cmluZyhjb21wb25lbnROYW1lKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IHsgY29tcG9uZW50OiBjb21wTmFtZSwgcmVzb2x2ZWRGcm9tIH0gPSBhd2FpdCByZXNvbHZlQ29tcG9uZW50Rm9yQWRkQ29tcG9uZW50KHJhd05hbWUpO1xuICAgICAgICAgICAgICBpZiAoY29tcE5hbWUgPT09IFwiY2MuR3JhcGhpY3NcIikge1xuICAgICAgICAgICAgICAgIGNvbnN0IGR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgY29uc3QgcmF3Q29tcHMgPSBkdW1wPy5fX2NvbXBzX187XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcHNBcnIgPSBBcnJheS5pc0FycmF5KHJhd0NvbXBzKSA/IHJhd0NvbXBzIDogKHJhd0NvbXBzICYmIHR5cGVvZiByYXdDb21wcyA9PT0gXCJvYmplY3RcIiA/IE9iamVjdC5rZXlzKHJhd0NvbXBzKS5maWx0ZXIoKGs6IHN0cmluZykgPT4gL15cXGQrJC8udGVzdChrKSkuc29ydCgoYSwgYikgPT4gcGFyc2VJbnQoYSwgMTApIC0gcGFyc2VJbnQoYiwgMTApKS5tYXAoKGs6IHN0cmluZykgPT4gKHJhd0NvbXBzIGFzIGFueSlba10pIDogW10pO1xuICAgICAgICAgICAgICAgIGNvbnN0IGhhc1Nwcml0ZSA9IGNvbXBzQXJyLnNvbWUoKGM6IGFueSkgPT4gU3RyaW5nKGdldENvbXBUeXBlKGMpKS50b0xvd2VyQ2FzZSgpLmluY2x1ZGVzKFwic3ByaXRlXCIpKTtcbiAgICAgICAgICAgICAgICBpZiAoaGFzU3ByaXRlKSB7XG4gICAgICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBcIk5vZGUgYWxyZWFkeSBoYXMgY2MuU3ByaXRlOyBvbmx5IG9uZSByZW5kZXJlciBwZXIgbm9kZS4gUmVtb3ZlIFNwcml0ZSBiZWZvcmUgYWRkaW5nIEdyYXBoaWNzLlwiLCA0MDApO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBpZiAoY29tcE5hbWUudG9Mb3dlckNhc2UoKSA9PT0gXCJjYy51aXRyYW5zZm9ybVwiKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgZHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgbm9kZVV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgICBjb25zdCByYXdDb21wcyA9IGR1bXA/Ll9fY29tcHNfXztcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wc0FyciA9IEFycmF5LmlzQXJyYXkocmF3Q29tcHMpID8gcmF3Q29tcHMgOiAocmF3Q29tcHMgJiYgdHlwZW9mIHJhd0NvbXBzID09PSBcIm9iamVjdFwiID8gT2JqZWN0LmtleXMocmF3Q29tcHMpLmZpbHRlcigoazogc3RyaW5nKSA9PiAvXlxcZCskLy50ZXN0KGspKS5zb3J0KChhLCBiKSA9PiBwYXJzZUludChhLCAxMCkgLSBwYXJzZUludChiLCAxMCkpLm1hcCgoazogc3RyaW5nKSA9PiAocmF3Q29tcHMgYXMgYW55KVtrXSkgOiBbXSk7XG4gICAgICAgICAgICAgICAgY29uc3QgaGFzVWkgPSBjb21wc0Fyci5zb21lKChjOiBhbnkpID0+IFN0cmluZyhnZXRDb21wVHlwZShjKSkudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhcInVpdHJhbnNmb3JtXCIpKTtcbiAgICAgICAgICAgICAgICBpZiAoaGFzVWkpIHtcbiAgICAgICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgICAgIHJlcy5lbmQoXG4gICAgICAgICAgICAgICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgICAgIG1lc3NhZ2U6IFwiTm9kZSBhbHJlYWR5IGhhcyBjYy5VSVRyYW5zZm9ybSAoQ3JlYXRvciBhZGRzIGl0IG9uIG5ldyBVSSBub2Rlcyk7IHNraXBwZWRcIixcbiAgICAgICAgICAgICAgICAgICAgICBza2lwcGVkOiB0cnVlLFxuICAgICAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IHNraXBWZXJpZnkgPSBwYXlsb2FkLnNraXBfdmVyaWZ5ID09PSB0cnVlO1xuICAgICAgICAgICAgICBjb25zdCBiZWZvcmVEdW1wID0gc2tpcFZlcmlmeSA/IG51bGwgOiBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwiY3JlYXRlLWNvbXBvbmVudFwiLCB7XG4gICAgICAgICAgICAgICAgdXVpZDogbm9kZVV1aWQsXG4gICAgICAgICAgICAgICAgY29tcG9uZW50OiBjb21wTmFtZSxcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIG5vdGlmeVNjZW5lTm9kZUNoYW5nZWQobm9kZVV1aWQpO1xuICAgICAgICAgICAgICBpZiAoIXNraXBWZXJpZnkgJiYgYmVmb3JlRHVtcCAhPSBudWxsKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYWZ0ZXJEdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBub2RlVXVpZCk7XG4gICAgICAgICAgICAgICAgY29uc3QgY2hlY2sgPSB2ZXJpZnlDcmVhdGVDb21wb25lbnRFZmZlY3QoXG4gICAgICAgICAgICAgICAgICBiZWZvcmVEdW1wLFxuICAgICAgICAgICAgICAgICAgYWZ0ZXJEdW1wLFxuICAgICAgICAgICAgICAgICAgY29tcE5hbWUsXG4gICAgICAgICAgICAgICAgICByZXNvbHZlZEZyb20sXG4gICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgICBpZiAoIWNoZWNrLm9rKSB7XG4gICAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgICAgICByZXMuZW5kKFxuICAgICAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgICAgICAgYWN0aW9uOiBcImFkZF9jb21wb25lbnRcIixcbiAgICAgICAgICAgICAgICAgICAgICBtZXNzYWdlOiBjaGVjay5yZWFzb24sXG4gICAgICAgICAgICAgICAgICAgICAgcmVhc29uOiBcImNvbXBvbmVudF9ub3RfdmlzaWJsZV9pbl9zY2VuZV9kdW1wXCIsXG4gICAgICAgICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgICAgICBjb21wb25lbnRDb3VudEJlZm9yZTogY2hlY2suY29tcG9uZW50Q291bnRCZWZvcmUsXG4gICAgICAgICAgICAgICAgICAgICAgY29tcG9uZW50Q291bnRBZnRlcjogY2hlY2suY29tcG9uZW50Q291bnRBZnRlcixcbiAgICAgICAgICAgICAgICAgICAgICBjcmVhdGVfY29tcG9uZW50X2FyZzogY29tcE5hbWUsXG4gICAgICAgICAgICAgICAgICAgICAgcmVzb2x2ZWRfZnJvbTogcmVzb2x2ZWRGcm9tLFxuICAgICAgICAgICAgICAgICAgICAgIGhpbnQ6IFwiRml4IGNvbXBpbGF0aW9uIC8gc2NyaXB0IGV4dGVuZHMgQ29tcG9uZW50IC8gdXVpZDsgb3IgcGFzcyBza2lwX3ZlcmlmeT10cnVlIHRvIGZvcmNlIGxlZ2FjeSBzdWNjZXNzIChub3QgcmVjb21tZW5kZWQpLiBxdWVyeV9ub2RlX2luZm8oX19jb21wc19fKSBhbmQgZ2V0X2NvbnNvbGVfZXJyb3Jfc3VtbWFyeS5cIixcbiAgICAgICAgICAgICAgICAgICAgfSksXG4gICAgICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoXG4gICAgICAgICAgICAgICAgSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGBDb21wb25lbnQgWyR7Y29tcE5hbWV9XSBhZGRlZGAsXG4gICAgICAgICAgICAgICAgICBjcmVhdGVfY29tcG9uZW50X2FyZzogY29tcE5hbWUsXG4gICAgICAgICAgICAgICAgICAuLi4ocmVzb2x2ZWRGcm9tICE9PSBcImVuZ2luZVwiICYmIHJhd05hbWUgIT09IGNvbXBOYW1lXG4gICAgICAgICAgICAgICAgICAgID8geyByZXNvbHZlZF9mcm9tOiByZXNvbHZlZEZyb20sIGNvbXBvbmVudF9pbnB1dDogcmF3TmFtZSB9XG4gICAgICAgICAgICAgICAgICAgIDogcmVzb2x2ZWRGcm9tICE9PSBcImVuZ2luZVwiXG4gICAgICAgICAgICAgICAgICAgICAgPyB7IHJlc29sdmVkX2Zyb206IHJlc29sdmVkRnJvbSB9XG4gICAgICAgICAgICAgICAgICAgICAgOiB7fSksXG4gICAgICAgICAgICAgICAgICAuLi4oc2tpcFZlcmlmeSA/IHsgc2tpcF92ZXJpZnk6IHRydWUgfSA6IHt9KSxcbiAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIGNvbnN0IG1zZyA9IGVycj8ubWVzc2FnZSB8fCBcIlwiO1xuICAgICAgICAgICAgICBpZiAoL2N0b3JcXHMrd2l0aFxccytuYW1lXFxzKy4qaXNcXHMrbm90XFxzK2NoaWxkXFxzK2NsYXNzXFxzK29mXFxzK0NvbXBvbmVudC9pLnRlc3QobXNnKSB8fCAvbm90XFxzK2NoaWxkXFxzK2NsYXNzXFxzK29mXFxzK0NvbXBvbmVudC9pLnRlc3QobXNnKSkge1xuICAgICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIFwiU2NyaXB0cyBjb21waWxpbmc7IHJldHJ5IGluIGEgZmV3IHNlY29uZHNcIiwgNTAzKTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYEFkZCBjb21wb25lbnQgZmFpbGVkIChzY3JpcHRzIG1heSBzdGlsbCBiZSBjb21waWxpbmcpOiAke21zZ31gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gcmVtb3ZlX2NvbXBvbmVudCAoRWRpdG9yIHNjZW5lLnJlbW92ZS1jb21wb25lbnQgdXNlcyBjb21wb25lbnQgaW5zdGFuY2UgdXVpZCkgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJyZW1vdmVfY29tcG9uZW50XCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gKHBheWxvYWQudXVpZCA/PyBwYXlsb2FkLm5vZGVVdWlkID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCBjb21wb25lbnRVdWlkID0gcGF5bG9hZC5jb21wb25lbnRVdWlkICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5jb21wb25lbnRVdWlkKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBjb21wb25lbnRJbmRleCA9XG4gICAgICAgICAgICAgICAgcGF5bG9hZC5jb21wb25lbnRJbmRleCAhPT0gdW5kZWZpbmVkICYmIHBheWxvYWQuY29tcG9uZW50SW5kZXggIT09IG51bGxcbiAgICAgICAgICAgICAgICAgID8gTWF0aC5mbG9vcihOdW1iZXIocGF5bG9hZC5jb21wb25lbnRJbmRleCkpXG4gICAgICAgICAgICAgICAgICA6IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgbGV0IGluc3RhbmNlVXVpZCA9IGNvbXBvbmVudFV1aWQ7XG4gICAgICAgICAgICAgIGlmICghaW5zdGFuY2VVdWlkKSB7XG4gICAgICAgICAgICAgICAgaWYgKCFub2RlVXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkIChub2RlKVwiKTtcbiAgICAgICAgICAgICAgICBpZiAoY29tcG9uZW50SW5kZXggPT09IHVuZGVmaW5lZCB8fCBOdW1iZXIuaXNOYU4oY29tcG9uZW50SW5kZXgpKSB7XG4gICAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoXCJQcm92aWRlIGNvbXBvbmVudFV1aWQgKGZyb20gcXVlcnlfbm9kZSBkdW1wKSBvciBjb21wb25lbnRJbmRleCAoMC1iYXNlZClcIik7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGNvbnN0IGR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcHMgPSBub3JtYWxpemVOb2RlQ29tcHNBcnJheShkdW1wKTtcbiAgICAgICAgICAgICAgICBpZiAoY29tcG9uZW50SW5kZXggPCAwIHx8IGNvbXBvbmVudEluZGV4ID49IGNvbXBzLmxlbmd0aCkge1xuICAgICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBjb21wb25lbnRJbmRleCAke2NvbXBvbmVudEluZGV4fSBvdXQgb2YgcmFuZ2UgKCR7Y29tcHMubGVuZ3RofSBjb21wb25lbnRzKWApO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBpbnN0YW5jZVV1aWQgPSBleHRyYWN0Q29tcG9uZW50SW5zdGFuY2VVdWlkKGNvbXBzW2NvbXBvbmVudEluZGV4XSkgfHwgXCJcIjtcbiAgICAgICAgICAgICAgICBpZiAoIWluc3RhbmNlVXVpZCkge1xuICAgICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFxuICAgICAgICAgICAgICAgICAgICBcIkNvdWxkIG5vdCByZWFkIGNvbXBvbmVudCBpbnN0YW5jZSB1dWlkIGZyb20gZHVtcDsgcGFzcyBjb21wb25lbnRVdWlkIGZyb20gcXVlcnlfbm9kZV9pbmZvIF9fY29tcHNfXyBlbnRyeVwiLFxuICAgICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicmVtb3ZlLWNvbXBvbmVudFwiLCB7IHV1aWQ6IGluc3RhbmNlVXVpZCB9KTtcbiAgICAgICAgICAgICAgaWYgKG5vZGVVdWlkKSBub3RpZnlTY2VuZU5vZGVDaGFuZ2VkKG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJDb21wb25lbnQgcmVtb3ZlZFwiLCBjb21wb25lbnRVdWlkOiBpbnN0YW5jZVV1aWQgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHJlbW92ZV9jb21wb25lbnQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSA1LiBGaW5kIG5vZGUgYnkgbmFtZSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInF1ZXJ5X25vZGVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgdHJlZSA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGUtdHJlZVwiKTtcbiAgICAgICAgICAgICAgbGV0IGZvdW5kVXVpZCA9IG51bGw7XG4gICAgICAgICAgICAgIGNvbnN0IHNlYXJjaCA9IChub2RlczogYW55W10pID0+IHtcbiAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IG4gb2Ygbm9kZXMpIHtcbiAgICAgICAgICAgICAgICAgIGlmIChuLm5hbWUgPT09IHBheWxvYWQubmFtZSkgeyBmb3VuZFV1aWQgPSBuLnV1aWQ7IHJldHVybiB0cnVlOyB9XG4gICAgICAgICAgICAgICAgICBpZiAobi5jaGlsZHJlbiAmJiBzZWFyY2gobi5jaGlsZHJlbikpIHJldHVybiB0cnVlO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgc2VhcmNoKEFycmF5LmlzQXJyYXkodHJlZSkgPyB0cmVlIDogW3RyZWVdKTtcbiAgICAgICAgICAgICAgXG4gICAgICAgICAgICAgIGlmIChmb3VuZFV1aWQpIHtcbiAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHV1aWQ6IGZvdW5kVXVpZCB9KSk7XG4gICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCg0MDQpO1xuICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwiZXJyb3JcIiwgbWVzc2FnZTogXCJOb2RlIG5vdCBmb3VuZFwiIH0pKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYFF1ZXJ5IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gNi4gRnVsbCBzY2VuZSB0cmVlIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicXVlcnlfdHJlZVwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBzY2VuZUFzc2V0VXVpZCA9XG4gICAgICAgICAgICAgICAgcGF5bG9hZC5zY2VuZV9hc3NldF91dWlkICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5zY2VuZV9hc3NldF91dWlkKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBsZXQgc2NlbmVPcGVuZWQ6IHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgaWYgKHNjZW5lQXNzZXRVdWlkKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwib3Blbi1zY2VuZVwiLCBzY2VuZUFzc2V0VXVpZCk7XG4gICAgICAgICAgICAgICAgbGFzdE9wZW5lZFNjZW5lQXNzZXRVdWlkID0gc2NlbmVBc3NldFV1aWQ7XG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgIGxhc3RPcGVuZWRTY2VuZURiVXJsID1cbiAgICAgICAgICAgICAgICAgICAgKChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11cmxcIiwgc2NlbmVBc3NldFV1aWQpKSBhcyBzdHJpbmcgfCBudWxsKSB8fFxuICAgICAgICAgICAgICAgICAgICB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgICBsYXN0T3BlbmVkU2NlbmVEYlVybCA9IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgc2NlbmVPcGVuZWQgPSBzY2VuZUFzc2V0VXVpZDtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCB0cmVlID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZS10cmVlXCIpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoXG4gICAgICAgICAgICAgICAgSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICAgIHRyZWUsXG4gICAgICAgICAgICAgICAgICAuLi4oc2NlbmVPcGVuZWRcbiAgICAgICAgICAgICAgICAgICAgPyB7XG4gICAgICAgICAgICAgICAgICAgICAgICBzY2VuZV9vcGVuZWQ6IHNjZW5lT3BlbmVkLFxuICAgICAgICAgICAgICAgICAgICAgICAgaGludDogXCJzY2VuZV9hc3NldF91dWlkIHRyaWdnZXJzIG9wZW4tc2NlbmUgZmlyc3Q7IHRoZSBlZGl0b3IgYWN0aXZlIHNjZW5lIGlzIG5vdyB0aGlzIGFzc2V0LlwiLFxuICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgOiB7fSksXG4gICAgICAgICAgICAgICAgfSksXG4gICAgICAgICAgICAgICk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgR2V0IHNjZW5lIHRyZWUgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicXVlcnlfbm9kZV9pbmZvXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGlmICghcGF5bG9hZC51dWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHV1aWQgPSBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IGR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHV1aWQpO1xuICAgICAgICAgICAgICBjb25zdCByZXN1bHQ6IGFueSA9IHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgZHVtcCB9O1xuICAgICAgICAgICAgICBpZiAocGF5bG9hZC5pbnNwZWN0b3IgPT09IHRydWUpIHtcbiAgICAgICAgICAgICAgICByZXN1bHQuaW5zcGVjdG9yID0gYnVpbGROb2RlSW5zcGVjdG9yU3VtbWFyeShkdW1wIGFzIGFueSwgdXVpZCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHJlc3VsdCkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHF1ZXJ5X25vZGVfaW5mbyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9ub2RlX2luc3BlY3RvclwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBpZiAoIXBheWxvYWQudXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBjb25zdCB1dWlkID0gU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCBkdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCB1dWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgIGNvbnN0IGluc3BlY3RvciA9IGJ1aWxkTm9kZUluc3BlY3RvclN1bW1hcnkoZHVtcCwgdXVpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdDogYW55ID0geyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBpbnNwZWN0b3IgfTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQuaW5jbHVkZUR1bXAgPT09IHRydWUpIHJlc3VsdC5kdW1wID0gZHVtcDtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHJlc3VsdCkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHF1ZXJ5X25vZGVfaW5zcGVjdG9yIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gR2V0IGNvbnNvbGUgbG9ncyAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImdldF9jb25zb2xlX2xvZ3NcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgbGV0IGxpc3QgPSBFZGl0b3IuTG9nZ2VyLnF1ZXJ5KCk7XG4gICAgICAgICAgICAgIGNvbnN0IHR5cGVGaWx0ZXIgPSBwYXlsb2FkLnR5cGUgYXMgc3RyaW5nIHwgdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBpZiAodHlwZUZpbHRlciAmJiBbXCJsb2dcIiwgXCJpbmZvXCIsIFwid2FyblwiLCBcImVycm9yXCJdLmluY2x1ZGVzKHR5cGVGaWx0ZXIpKSB7XG4gICAgICAgICAgICAgICAgbGlzdCA9IGxpc3QuZmlsdGVyKChlOiB7IHR5cGU6IHN0cmluZyB9KSA9PiBlLnR5cGUgPT09IHR5cGVGaWx0ZXIpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IHNpbmNlID0gcGF5bG9hZC5zaW5jZSBhcyBudW1iZXIgfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGlmICh0eXBlb2Ygc2luY2UgPT09IFwibnVtYmVyXCIpIHtcbiAgICAgICAgICAgICAgICBsaXN0ID0gbGlzdC5maWx0ZXIoKGU6IHsgdGltZTogbnVtYmVyIH0pID0+IGUudGltZSA+IHNpbmNlKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCBsaW1pdCA9IHBheWxvYWQubGltaXQgYXMgbnVtYmVyIHwgdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBpZiAodHlwZW9mIGxpbWl0ID09PSBcIm51bWJlclwiICYmIGxpbWl0ID4gMCkge1xuICAgICAgICAgICAgICAgIGxpc3QgPSBsaXN0LnNsaWNlKC1saW1pdCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbG9nczogbGlzdCwgY291bnQ6IGxpc3QubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBHZXQgbG9ncyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFF1ZXJ5IGFzc2V0cyAoZmFsbGJhY2sgcGF0dGVybnMgaWYgZW1wdHkpLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9hc3NldHNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgb3B0aW9uczogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7fTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQucGF0dGVybiAhPSBudWxsKSBvcHRpb25zLnBhdHRlcm4gPSBwYXlsb2FkLnBhdHRlcm47XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLmV4dG5hbWUgIT0gbnVsbCkge1xuICAgICAgICAgICAgICAgIG9wdGlvbnMuZXh0bmFtZSA9IEFycmF5LmlzQXJyYXkocGF5bG9hZC5leHRuYW1lKSA/IHBheWxvYWQuZXh0bmFtZSA6IFtwYXlsb2FkLmV4dG5hbWVdO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLmNjVHlwZSAhPSBudWxsKSB7XG4gICAgICAgICAgICAgICAgb3B0aW9ucy5jY1R5cGUgPSBBcnJheS5pc0FycmF5KHBheWxvYWQuY2NUeXBlKSA/IHBheWxvYWQuY2NUeXBlIDogW3BheWxvYWQuY2NUeXBlXTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBsZXQgbGlzdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCBvcHRpb25zKSBhcyBhbnlbXTtcbiAgICAgICAgICAgICAgaWYgKCFBcnJheS5pc0FycmF5KGxpc3QpKSBsaXN0ID0gW107XG4gICAgICAgICAgICAgIGlmIChsaXN0Lmxlbmd0aCA9PT0gMCAmJiBwYXlsb2FkLnBhdHRlcm4gIT0gbnVsbCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGZhbGxiYWNrcyA9IFtcImRiOi8vYXNzZXRzLyoqXCIsIFwiYXNzZXRzLyoqXCIsIFwiKipcIl07XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBmcCBvZiBmYWxsYmFja3MpIHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IG9wdCA9IHsgLi4ub3B0aW9ucywgcGF0dGVybjogZnAgfTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IG5leHQgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwgb3B0KSBhcyBhbnlbXTtcbiAgICAgICAgICAgICAgICAgIGlmIChBcnJheS5pc0FycmF5KG5leHQpICYmIG5leHQubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgICAgICAgICBsaXN0ID0gbmV4dDtcbiAgICAgICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IGxpbWl0ID0gcGF5bG9hZC5saW1pdCBhcyBudW1iZXIgfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGlmICh0eXBlb2YgbGltaXQgPT09IFwibnVtYmVyXCIgJiYgbGltaXQgPiAwKSB7XG4gICAgICAgICAgICAgICAgbGlzdCA9IGxpc3Quc2xpY2UoMCwgbGltaXQpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIGFzc2V0czogbGlzdCwgY291bnQ6IGxpc3QubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBxdWVyeV9hc3NldHMgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBTZXQgcGFyZW50IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwic2V0X3BhcmVudFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCByYXcgPSBBcnJheS5pc0FycmF5KHBheWxvYWQudXVpZHMpID8gcGF5bG9hZC51dWlkcyA6IFtwYXlsb2FkLnV1aWRzXTtcbiAgICAgICAgICAgICAgY29uc3QgdXVpZHMgPSByYXcuZmlsdGVyKChpZDogdW5rbm93bikgPT4gaWQgIT0gbnVsbCAmJiBTdHJpbmcoaWQpLnRyaW0oKSAhPT0gXCJcIik7XG4gICAgICAgICAgICAgIGlmICghdXVpZHMubGVuZ3RoIHx8ICFwYXlsb2FkLnBhcmVudCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkcyBvciBwYXJlbnRcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wYXJlbnRcIiwge1xuICAgICAgICAgICAgICAgIHBhcmVudDogcGF5bG9hZC5wYXJlbnQsXG4gICAgICAgICAgICAgICAgdXVpZHMsXG4gICAgICAgICAgICAgICAga2VlcFdvcmxkVHJhbnNmb3JtOiBwYXlsb2FkLmtlZXBXb3JsZFRyYW5zZm9ybSA9PT0gdHJ1ZSxcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHV1aWRzOiByZXN1bHQsIG1lc3NhZ2U6IFwiUGFyZW50IHVwZGF0ZWRcIiB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgc2V0X3BhcmVudCBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFNldCBzaWJsaW5nIGluZGV4IHVuZGVyIHBhcmVudCAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInNldF9ub2RlX29yZGVyXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gKHBheWxvYWQudXVpZCA/PyBwYXlsb2FkLm5vZGVVdWlkID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBsZXQgcGFyZW50VXVpZCA9IChwYXlsb2FkLnBhcmVudCA/PyBwYXlsb2FkLnBhcmVudFV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IHRvSW5kZXggPSB0eXBlb2YgcGF5bG9hZC5pbmRleCA9PT0gXCJudW1iZXJcIiA/IE1hdGgubWF4KDAsIE1hdGguZmxvb3IocGF5bG9hZC5pbmRleCkpIDogTmFOO1xuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGlmIChOdW1iZXIuaXNOYU4odG9JbmRleCkpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgaW5kZXggKG51bWJlcilcIik7XG4gICAgICAgICAgICAgIGNvbnN0IGdldENoaWxkVXVpZCA9IChjOiBhbnkpOiBzdHJpbmcgPT4ge1xuICAgICAgICAgICAgICAgIGlmIChjID09IG51bGwpIHJldHVybiBcIlwiO1xuICAgICAgICAgICAgICAgIGlmICh0eXBlb2YgYyA9PT0gXCJzdHJpbmdcIikgcmV0dXJuIGMudHJpbSgpO1xuICAgICAgICAgICAgICAgIGlmICh0eXBlb2YgYyA9PT0gXCJvYmplY3RcIikge1xuICAgICAgICAgICAgICAgICAgY29uc3QgdSA9IGMudXVpZCA/PyBjLl9fdXVpZF9fID8/IChjLnZhbHVlICYmIChjLnZhbHVlLnV1aWQgPz8gYy52YWx1ZS5fX3V1aWRfXykpO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuIHUgIT0gbnVsbCA/IFN0cmluZyh1KS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICByZXR1cm4gXCJcIjtcbiAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgY29uc3QgZ2V0UGFyZW50Q2hpbGRyZW4gPSAoZHVtcDogYW55KTogeyBjaGlsZHJlbjogYW55W107IHBhdGg6IHN0cmluZyB9ID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZHVtcCAmJiBBcnJheS5pc0FycmF5KGR1bXAuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC5jaGlsZHJlbiwgcGF0aDogXCJjaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgaWYgKGR1bXAgJiYgZHVtcC52YWx1ZSAmJiBBcnJheS5pc0FycmF5KGR1bXAudmFsdWUuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC52YWx1ZS5jaGlsZHJlbiwgcGF0aDogXCJ2YWx1ZS5jaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgcmV0dXJuIHsgY2hpbGRyZW46IFtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgbGV0IHBhcmVudER1bXAgPSBwYXJlbnRVdWlkID8gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBwYXJlbnRVdWlkKSBhcyBhbnkgOiBudWxsO1xuICAgICAgICAgICAgICBsZXQgeyBjaGlsZHJlbjogcmF3Q2hpbGRyZW4sIHBhdGggfSA9IHBhcmVudER1bXAgPyBnZXRQYXJlbnRDaGlsZHJlbihwYXJlbnREdW1wKSA6IHsgY2hpbGRyZW46IFtdIGFzIGFueVtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgbGV0IGZyb21JbmRleCA9IHJhd0NoaWxkcmVuLmZpbmRJbmRleCgoYzogYW55KSA9PiBnZXRDaGlsZFV1aWQoYykgPT09IG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgaWYgKGZyb21JbmRleCA8IDApIHtcbiAgICAgICAgICAgICAgICBjb25zdCBub2RlRHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgbm9kZVV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgICBjb25zdCByZXNvbHZlZFBhcmVudCA9IG5vZGVEdW1wICYmIChub2RlRHVtcC5wYXJlbnQgPz8gbm9kZUR1bXAudmFsdWU/LnBhcmVudCk7XG4gICAgICAgICAgICAgICAgY29uc3QgcGFyZW50SWQgPSByZXNvbHZlZFBhcmVudCAhPSBudWxsID8gKHR5cGVvZiByZXNvbHZlZFBhcmVudCA9PT0gXCJzdHJpbmdcIiA/IHJlc29sdmVkUGFyZW50IDogKHJlc29sdmVkUGFyZW50LnV1aWQgPz8gcmVzb2x2ZWRQYXJlbnQudmFsdWU/LnV1aWQgPz8gcmVzb2x2ZWRQYXJlbnQuX191dWlkX18pKSA6IFwiXCI7XG4gICAgICAgICAgICAgICAgaWYgKHBhcmVudElkKSB7XG4gICAgICAgICAgICAgICAgICBwYXJlbnRVdWlkID0gU3RyaW5nKHBhcmVudElkKS50cmltKCk7XG4gICAgICAgICAgICAgICAgICBwYXJlbnREdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBwYXJlbnRVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgICBjb25zdCBuZXh0ID0gZ2V0UGFyZW50Q2hpbGRyZW4ocGFyZW50RHVtcCk7XG4gICAgICAgICAgICAgICAgICByYXdDaGlsZHJlbiA9IG5leHQuY2hpbGRyZW47XG4gICAgICAgICAgICAgICAgICBwYXRoID0gbmV4dC5wYXRoO1xuICAgICAgICAgICAgICAgICAgZnJvbUluZGV4ID0gcmF3Q2hpbGRyZW4uZmluZEluZGV4KChjOiBhbnkpID0+IGdldENoaWxkVXVpZChjKSA9PT0gbm9kZVV1aWQpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBpZiAoZnJvbUluZGV4IDwgMCkgdGhyb3cgbmV3IEVycm9yKGBOb2RlIG5vdCB1bmRlciBwYXJlbnQgb3Igbm8gY2hpbGRyZW46IHV1aWQ9JHtub2RlVXVpZH0gKHJlc29sdmVkIHBhcmVudCBmcm9tIG5vZGUpYCk7XG4gICAgICAgICAgICAgIGNvbnN0IG9mZnNldCA9IHRvSW5kZXggLSBmcm9tSW5kZXg7XG4gICAgICAgICAgICAgIGlmIChvZmZzZXQgPT09IDApIHtcbiAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiT3JkZXIgdW5jaGFuZ2VkXCIsIGluZGV4OiBmcm9tSW5kZXggfSkpO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCBvayA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcIm1vdmUtYXJyYXktZWxlbWVudFwiLCB7XG4gICAgICAgICAgICAgICAgdXVpZDogcGFyZW50VXVpZCxcbiAgICAgICAgICAgICAgICBwYXRoLFxuICAgICAgICAgICAgICAgIHRhcmdldDogZnJvbUluZGV4LFxuICAgICAgICAgICAgICAgIG9mZnNldCxcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIGlmIChvayAhPT0gdHJ1ZSkgdGhyb3cgbmV3IEVycm9yKFwibW92ZS1hcnJheS1lbGVtZW50IHJldHVybmVkIGZhbHNlXCIpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBgT3JkZXIgc2V0IHRvIGluZGV4ICR7dG9JbmRleH1gLCBmcm9tSW5kZXgsIHRvSW5kZXggfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHNldF9ub2RlX29yZGVyIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gTW92ZSBub2RlIG9yZGVyIGFtb25nIHNpYmxpbmdzIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwibW92ZV9ub2RlX29yZGVyXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gKHBheWxvYWQudXVpZCA/PyBwYXlsb2FkLm5vZGVVdWlkID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBsZXQgcGFyZW50VXVpZCA9IChwYXlsb2FkLnBhcmVudCA/PyBwYXlsb2FkLnBhcmVudFV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IG9mZnNldCA9IHR5cGVvZiBwYXlsb2FkLm9mZnNldCA9PT0gXCJudW1iZXJcIiA/IE1hdGguZmxvb3IocGF5bG9hZC5vZmZzZXQpIDogTmFOO1xuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGlmIChOdW1iZXIuaXNOYU4ob2Zmc2V0KSB8fCBvZmZzZXQgPT09IDApIHRocm93IG5ldyBFcnJvcihcIk1pc3Npbmcgb2Zmc2V0IChub24temVybyBpbnRlZ2VyLCBlLmcuIC0xIG9yIDEpXCIpO1xuICAgICAgICAgICAgICBjb25zdCBnZXRDaGlsZFV1aWRNID0gKGM6IGFueSk6IHN0cmluZyA9PiB7XG4gICAgICAgICAgICAgICAgaWYgKGMgPT0gbnVsbCkgcmV0dXJuIFwiXCI7XG4gICAgICAgICAgICAgICAgaWYgKHR5cGVvZiBjID09PSBcInN0cmluZ1wiKSByZXR1cm4gYy50cmltKCk7XG4gICAgICAgICAgICAgICAgaWYgKHR5cGVvZiBjID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCB1ID0gYy51dWlkID8/IGMuX191dWlkX18gPz8gKGMudmFsdWUgJiYgKGMudmFsdWUudXVpZCA/PyBjLnZhbHVlLl9fdXVpZF9fKSk7XG4gICAgICAgICAgICAgICAgICByZXR1cm4gdSAhPSBudWxsID8gU3RyaW5nKHUpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIHJldHVybiBcIlwiO1xuICAgICAgICAgICAgICB9O1xuICAgICAgICAgICAgICBjb25zdCBnZXRQYXJlbnRDaGlsZHJlbk0gPSAoZHVtcDogYW55KTogeyBjaGlsZHJlbjogYW55W107IHBhdGg6IHN0cmluZyB9ID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZHVtcCAmJiBBcnJheS5pc0FycmF5KGR1bXAuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC5jaGlsZHJlbiwgcGF0aDogXCJjaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgaWYgKGR1bXAgJiYgZHVtcC52YWx1ZSAmJiBBcnJheS5pc0FycmF5KGR1bXAudmFsdWUuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC52YWx1ZS5jaGlsZHJlbiwgcGF0aDogXCJ2YWx1ZS5jaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgcmV0dXJuIHsgY2hpbGRyZW46IFtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgbGV0IHBhcmVudER1bXAgPSBwYXJlbnRVdWlkID8gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBwYXJlbnRVdWlkKSBhcyBhbnkgOiBudWxsO1xuICAgICAgICAgICAgICBsZXQgeyBjaGlsZHJlbjogcmF3Q2hpbGRyZW5NLCBwYXRoOiBwYXRoTSB9ID0gcGFyZW50RHVtcCA/IGdldFBhcmVudENoaWxkcmVuTShwYXJlbnREdW1wKSA6IHsgY2hpbGRyZW46IFtdIGFzIGFueVtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgbGV0IGZyb21JbmRleCA9IHJhd0NoaWxkcmVuTS5maW5kSW5kZXgoKGM6IGFueSkgPT4gZ2V0Q2hpbGRVdWlkTShjKSA9PT0gbm9kZVV1aWQpO1xuICAgICAgICAgICAgICBpZiAoZnJvbUluZGV4IDwgMCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IG5vZGVEdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBub2RlVXVpZCkgYXMgYW55O1xuICAgICAgICAgICAgICAgIGNvbnN0IHJlc29sdmVkUGFyZW50ID0gbm9kZUR1bXAgJiYgKG5vZGVEdW1wLnBhcmVudCA/PyBub2RlRHVtcC52YWx1ZT8ucGFyZW50KTtcbiAgICAgICAgICAgICAgICBjb25zdCBwYXJlbnRJZCA9IHJlc29sdmVkUGFyZW50ICE9IG51bGwgPyAodHlwZW9mIHJlc29sdmVkUGFyZW50ID09PSBcInN0cmluZ1wiID8gcmVzb2x2ZWRQYXJlbnQgOiAocmVzb2x2ZWRQYXJlbnQudXVpZCA/PyByZXNvbHZlZFBhcmVudC52YWx1ZT8udXVpZCA/PyByZXNvbHZlZFBhcmVudC5fX3V1aWRfXykpIDogXCJcIjtcbiAgICAgICAgICAgICAgICBpZiAocGFyZW50SWQpIHtcbiAgICAgICAgICAgICAgICAgIHBhcmVudFV1aWQgPSBTdHJpbmcocGFyZW50SWQpLnRyaW0oKTtcbiAgICAgICAgICAgICAgICAgIHBhcmVudER1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHBhcmVudFV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IG5leHQgPSBnZXRQYXJlbnRDaGlsZHJlbk0ocGFyZW50RHVtcCk7XG4gICAgICAgICAgICAgICAgICByYXdDaGlsZHJlbk0gPSBuZXh0LmNoaWxkcmVuO1xuICAgICAgICAgICAgICAgICAgcGF0aE0gPSBuZXh0LnBhdGg7XG4gICAgICAgICAgICAgICAgICBmcm9tSW5kZXggPSByYXdDaGlsZHJlbk0uZmluZEluZGV4KChjOiBhbnkpID0+IGdldENoaWxkVXVpZE0oYykgPT09IG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgaWYgKGZyb21JbmRleCA8IDApIHRocm93IG5ldyBFcnJvcihgTm9kZSBub3QgdW5kZXIgcGFyZW50OiB1dWlkPSR7bm9kZVV1aWR9IChyZXNvbHZlZCBwYXJlbnQgZnJvbSBub2RlKWApO1xuICAgICAgICAgICAgICBjb25zdCB0b0luZGV4ID0gTWF0aC5tYXgoMCwgTWF0aC5taW4ocmF3Q2hpbGRyZW5NLmxlbmd0aCAtIDEsIGZyb21JbmRleCArIG9mZnNldCkpO1xuICAgICAgICAgICAgICBpZiAodG9JbmRleCA9PT0gZnJvbUluZGV4KSB7XG4gICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIkFscmVhZHkgYXQgYm91bmRhcnk7IG9yZGVyIHVuY2hhbmdlZFwiLCBpbmRleDogZnJvbUluZGV4IH0pKTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgY29uc3Qgb2sgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJtb3ZlLWFycmF5LWVsZW1lbnRcIiwge1xuICAgICAgICAgICAgICAgIHV1aWQ6IHBhcmVudFV1aWQsXG4gICAgICAgICAgICAgICAgcGF0aDogcGF0aE0sXG4gICAgICAgICAgICAgICAgdGFyZ2V0OiBmcm9tSW5kZXgsXG4gICAgICAgICAgICAgICAgb2Zmc2V0OiB0b0luZGV4IC0gZnJvbUluZGV4LFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgaWYgKG9rICE9PSB0cnVlKSB0aHJvdyBuZXcgRXJyb3IoXCJtb3ZlLWFycmF5LWVsZW1lbnQgcmV0dXJuZWQgZmFsc2VcIik7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IG9mZnNldCA8IDAgPyBcIk1vdmVkIHVwXCIgOiBcIk1vdmVkIGRvd25cIiwgZnJvbUluZGV4LCB0b0luZGV4IH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBtb3ZlX25vZGVfb3JkZXIgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBXaWRnZXQgZnVsbCBzdHJldGNoIChhbGlnbkZsYWdzLCBtYXJnaW5zKS0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwid2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2hcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPSAocGF5bG9hZC51dWlkID8/IHBheWxvYWQubm9kZVV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGlmICghbm9kZVV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgIGxldCBjb21wcyA9IG5vZGVEdW1wPy5fX2NvbXBzX187XG4gICAgICAgICAgICAgIGlmICghQXJyYXkuaXNBcnJheShjb21wcykpIGNvbXBzID0gY29tcHMgPyBPYmplY3Qua2V5cyhjb21wcykuZmlsdGVyKChrKSA9PiAvXlxcZCskLy50ZXN0KGspKS5tYXAoKGspID0+IChjb21wcyBhcyBhbnkpW2tdKSA6IFtdO1xuICAgICAgICAgICAgICBsZXQgd2lkZ2V0SWR4ID0gLTE7XG4gICAgICAgICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgY29tcHMubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgICAgICAgICBjb25zdCB0ID0gZ2V0Q29tcFR5cGUoY29tcHNbaV0pO1xuICAgICAgICAgICAgICAgIGlmICgvd2lkZ2V0fHVpd2lkZ2V0L2kudGVzdCh0KSkgeyB3aWRnZXRJZHggPSBpOyBicmVhazsgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmICh3aWRnZXRJZHggPCAwKSB7XG4gICAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgXCJ3aWRnZXRfc2V0X2Z1bGxfc3RyZXRjaCBmYWlsZWQ6IE5vIGNjLldpZGdldCBvbiBub2RlXCIsIDIwMCwge1xuICAgICAgICAgICAgICAgICAgYWN0aW9uOiBcIndpZGdldF9zZXRfZnVsbF9zdHJldGNoXCIsXG4gICAgICAgICAgICAgICAgICByZWFzb246IFwicHJlY29uZGl0aW9uX21pc3NpbmdcIixcbiAgICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgICBoaW50OiAnQWRkIGNjLldpZGdldCBmaXJzdDogYWRkX2NvbXBvbmVudCB3aXRoIGNvbXBvbmVudE5hbWUgXCJjYy5XaWRnZXRcIiwgdGhlbiBjYWxsIHdpZGdldF9zZXRfZnVsbF9zdHJldGNoIGFnYWluLicsXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IGJhc2UgPSBgY29tcG9uZW50cy8ke3dpZGdldElkeH0vX192YWx1ZV9fYDtcbiAgICAgICAgICAgICAgY29uc3QgbGVmdCA9IHR5cGVvZiBwYXlsb2FkLmxlZnQgPT09IFwibnVtYmVyXCIgPyBwYXlsb2FkLmxlZnQgOiAwO1xuICAgICAgICAgICAgICBjb25zdCByaWdodCA9IHR5cGVvZiBwYXlsb2FkLnJpZ2h0ID09PSBcIm51bWJlclwiID8gcGF5bG9hZC5yaWdodCA6IDA7XG4gICAgICAgICAgICAgIGNvbnN0IHRvcCA9IHR5cGVvZiBwYXlsb2FkLnRvcCA9PT0gXCJudW1iZXJcIiA/IHBheWxvYWQudG9wIDogMDtcbiAgICAgICAgICAgICAgY29uc3QgYm90dG9tID0gdHlwZW9mIHBheWxvYWQuYm90dG9tID09PSBcIm51bWJlclwiID8gcGF5bG9hZC5ib3R0b20gOiAwO1xuICAgICAgICAgICAgICBjb25zdCBzZXRPbmUgPSBhc3luYyAocGF0aFN1ZmZpeDogc3RyaW5nLCB0eXBlOiBzdHJpbmcsIHZhbHVlOiB1bmtub3duKSA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgcGF0aFNsYXNoID0gYCR7YmFzZX0vJHtwYXRoU3VmZml4fWA7XG4gICAgICAgICAgICAgICAgY29uc3QgZHVtcCA9IHsgdHlwZSwgdmFsdWUgfTtcbiAgICAgICAgICAgICAgICBsZXQgb2sgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzZXQtcHJvcGVydHlcIiwgeyB1dWlkOiBub2RlVXVpZCwgcGF0aDogcGF0aFNsYXNoLCBkdW1wOiBkdW1wIGFzIGFueSwgcmVjb3JkOiB0cnVlIH0pO1xuICAgICAgICAgICAgICAgIGlmIChvayA9PT0gZmFsc2UpIG9rID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHsgdXVpZDogbm9kZVV1aWQsIHBhdGg6IHBhdGhTbGFzaC5yZXBsYWNlKC9cXC8vZywgXCIuXCIpLnJlcGxhY2UoXCJjb21wb25lbnRzLlwiLCBcIl9fY29tcHNfXy5cIikucmVwbGFjZShcIi5fX3ZhbHVlX18uXCIsIFwiLnZhbHVlLlwiKSwgZHVtcDogZHVtcCBhcyBhbnksIHJlY29yZDogdHJ1ZSB9KTtcbiAgICAgICAgICAgICAgICByZXR1cm4gb2sgPT09IHRydWU7XG4gICAgICAgICAgICAgIH07XG4gICAgICAgICAgICAgIGNvbnN0IHByb3BzOiBBcnJheTxbc3RyaW5nLCBzdHJpbmcsIHVua25vd25dPiA9IFtcbiAgICAgICAgICAgICAgICBbXCJhbGlnbkZsYWdzXCIsIFwiY2MuSW50ZWdlclwiLCA0NV0sXG4gICAgICAgICAgICAgICAgW1wibGVmdFwiLCBcImNjLkZsb2F0XCIsIGxlZnRdLFxuICAgICAgICAgICAgICAgIFtcInJpZ2h0XCIsIFwiY2MuRmxvYXRcIiwgcmlnaHRdLFxuICAgICAgICAgICAgICAgIFtcInRvcFwiLCBcImNjLkZsb2F0XCIsIHRvcF0sXG4gICAgICAgICAgICAgICAgW1wiYm90dG9tXCIsIFwiY2MuRmxvYXRcIiwgYm90dG9tXSxcbiAgICAgICAgICAgICAgICBbXCJpc1N0cmV0Y2hXaWR0aFwiLCBcImNjLkJvb2xlYW5cIiwgdHJ1ZV0sXG4gICAgICAgICAgICAgICAgW1wiaXNTdHJldGNoSGVpZ2h0XCIsIFwiY2MuQm9vbGVhblwiLCB0cnVlXSxcbiAgICAgICAgICAgICAgXTtcbiAgICAgICAgICAgICAgbGV0IGFsbE9rID0gdHJ1ZTtcbiAgICAgICAgICAgICAgY29uc3QgZmFpbGVkUHJvcHM6IHN0cmluZ1tdID0gW107XG4gICAgICAgICAgICAgIGZvciAoY29uc3QgW25hbWUsIHR5cCwgdmFsXSBvZiBwcm9wcykge1xuICAgICAgICAgICAgICAgIGNvbnN0IG9rID0gYXdhaXQgc2V0T25lKG5hbWUsIHR5cCwgdmFsKTtcbiAgICAgICAgICAgICAgICBpZiAoIW9rKSB7XG4gICAgICAgICAgICAgICAgICBhbGxPayA9IGZhbHNlO1xuICAgICAgICAgICAgICAgICAgZmFpbGVkUHJvcHMucHVzaChuYW1lKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIGlmICghYWxsT2spIHtcbiAgICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgd2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2ggZmFpbGVkOiBlbmdpbmUgcmVqZWN0ZWQgb25lIG9yIG1vcmUgV2lkZ2V0IHByb3BlcnRpZXMgKCR7ZmFpbGVkUHJvcHMuam9pbihcIiwgXCIpfSlgLCAyMDAsIHtcbiAgICAgICAgICAgICAgICAgIGFjdGlvbjogXCJ3aWRnZXRfc2V0X2Z1bGxfc3RyZXRjaFwiLFxuICAgICAgICAgICAgICAgICAgcmVhc29uOiBcImVuZ2luZV9yZWplY3RlZFwiLFxuICAgICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgIGZhaWxlZF9wcm9wczogZmFpbGVkUHJvcHMsXG4gICAgICAgICAgICAgICAgICBoaW50OiBcIlVzZSBxdWVyeV9ub2RlX2luc3BlY3RvciB0byBjb25maXJtIFdpZGdldCBwYXRoczsgdHJ5IHNldF9jb21wb25lbnRfcHJvcGVydHkgcGVyIGZpZWxkIG9yIGFkZF9jb21wb25lbnQgY2MuV2lkZ2V0IG9uIGEgVUkgbm9kZS5cIixcbiAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJXaWRnZXQgc2V0IHRvIGZ1bGwgc3RyZXRjaCB3aXRoIG1hcmdpbnNcIiwgc2V0OiBwcm9wcy5sZW5ndGggfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHdpZGdldF9zZXRfZnVsbF9zdHJldGNoIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLCAyMDAsIHtcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwid2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2hcIixcbiAgICAgICAgICAgICAgICByZWFzb246IFwiZW5naW5lX2Vycm9yXCIsXG4gICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIER1cGxpY2F0ZSBub2RlIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiZHVwbGljYXRlX25vZGVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcmF3ID0gQXJyYXkuaXNBcnJheShwYXlsb2FkLnV1aWRzKSA/IHBheWxvYWQudXVpZHMgOiBbcGF5bG9hZC51dWlkc107XG4gICAgICAgICAgICAgIGNvbnN0IHV1aWRzID0gcmF3LmZpbHRlcigoaWQ6IHVua25vd24pID0+IGlkICE9IG51bGwgJiYgU3RyaW5nKGlkKS50cmltKCkgIT09IFwiXCIpO1xuICAgICAgICAgICAgICBpZiAoIXV1aWRzLmxlbmd0aCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkc1wiKTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwiZHVwbGljYXRlLW5vZGVcIiwgdXVpZHMubGVuZ3RoID09PSAxID8gdXVpZHNbMF0gOiB1dWlkcyk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHV1aWRzOiByZXN1bHQsIG1lc3NhZ2U6IFwiTm9kZShzKSBkdXBsaWNhdGVkXCIgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGR1cGxpY2F0ZV9ub2RlIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gT3BlbiBzY2VuZSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcIm9wZW5fc2NlbmVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgaWYgKCFwYXlsb2FkLnV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3Npbmcgc2NlbmUgdXVpZFwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgc2lkID0gU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpO1xuICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJvcGVuLXNjZW5lXCIsIHNpZCk7XG4gICAgICAgICAgICAgIGxhc3RPcGVuZWRTY2VuZUFzc2V0VXVpZCA9IHNpZDtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBsYXN0T3BlbmVkU2NlbmVEYlVybCA9XG4gICAgICAgICAgICAgICAgICAoKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LXVybFwiLCBzaWQpKSBhcyBzdHJpbmcgfCBudWxsKSB8fCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgIGxhc3RPcGVuZWRTY2VuZURiVXJsID0gdW5kZWZpbmVkO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiU2NlbmUgb3BlbmVkXCIsIHNjZW5lX2Fzc2V0X3V1aWQ6IHNpZCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgb3Blbl9zY2VuZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIExpc3Qgc2NlbmVzIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicXVlcnlfc2NlbmVzXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IGxpc3QgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwge1xuICAgICAgICAgICAgICAgIGV4dG5hbWU6IFtcIi5zY2VuZVwiXSxcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIGNvbnN0IGFyciA9IEFycmF5LmlzQXJyYXkobGlzdCkgPyBsaXN0IDogW107XG4gICAgICAgICAgICAgIGNvbnN0IGxpbWl0ID0gcGF5bG9hZC5saW1pdCBhcyBudW1iZXIgfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGNvbnN0IG91dCA9IHR5cGVvZiBsaW1pdCA9PT0gXCJudW1iZXJcIiAmJiBsaW1pdCA+IDAgPyBhcnIuc2xpY2UoMCwgbGltaXQpIDogYXJyO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBzY2VuZXM6IG91dCwgY291bnQ6IG91dC5sZW5ndGggfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHF1ZXJ5X3NjZW5lcyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIExpc3QgdmFsaWQgYXNzZXRzIGZvciBhIHJlc291cmNlIHByb3BlcnR5LS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gKHBheWxvYWQudXVpZCA/PyBwYXlsb2FkLm5vZGVVdWlkID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCBjb21wb25lbnQgPSBwYXlsb2FkLmNvbXBvbmVudCA/PyBwYXlsb2FkLmNvbXA7XG4gICAgICAgICAgICAgIGNvbnN0IHByb3BlcnR5ID0gKHBheWxvYWQucHJvcGVydHkgPz8gcGF5bG9hZC5wcm9wID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCBsaW1pdCA9IHR5cGVvZiBwYXlsb2FkLmxpbWl0ID09PSBcIm51bWJlclwiICYmIHBheWxvYWQubGltaXQgPiAwID8gTWF0aC5taW4oNTAwLCBNYXRoLmZsb29yKHBheWxvYWQubGltaXQpKSA6IDIwMDtcbiAgICAgICAgICAgICAgaWYgKCFub2RlVXVpZCB8fCAhcHJvcGVydHkpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZCBvciBwcm9wZXJ0eVwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgIGxldCByZXNvbHZlZCA9IGNvbXBvbmVudCAhPT0gdW5kZWZpbmVkICYmIGNvbXBvbmVudCAhPT0gbnVsbCAmJiBjb21wb25lbnQgIT09IFwiXCJcbiAgICAgICAgICAgICAgICA/IHJlc29sdmVDb21wb25lbnRQcm9wZXJ0eVBhdGgobm9kZUR1bXAsIGNvbXBvbmVudCwgcHJvcGVydHkpXG4gICAgICAgICAgICAgICAgOiBudWxsO1xuICAgICAgICAgICAgICBpZiAoIXJlc29sdmVkKSByZXNvbHZlZCA9IHJlc29sdmVDb21wb25lbnRQcm9wZXJ0eVBhdGhCeVByb3BlcnR5T25seShub2RlRHVtcCwgcHJvcGVydHkpO1xuICAgICAgICAgICAgICBpZiAoIXJlc29sdmVkKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcHMgPSBub2RlRHVtcD8uX19jb21wc19fO1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBMaXN0ID0gQXJyYXkuaXNBcnJheShjb21wcykgPyBjb21wcyA6IChjb21wcyAmJiB0eXBlb2YgY29tcHMgPT09IFwib2JqZWN0XCIgPyBPYmplY3Qua2V5cyhjb21wcykuZmlsdGVyKChrOiBzdHJpbmcpID0+IC9eXFxkKyQvLnRlc3QoaykpLnNvcnQoKGEsIGIpID0+IHBhcnNlSW50KGEsIDEwKSAtIHBhcnNlSW50KGIsIDEwKSkubWFwKChrOiBzdHJpbmcpID0+IChjb21wcyBhcyBhbnkpW2tdKSA6IFtdKTtcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wU3VtbWFyeSA9IGNvbXBMaXN0Lm1hcCgoYzogYW55LCBpOiBudW1iZXIpID0+IGAke2l9OiR7Z2V0Q29tcFR5cGUoYykgfHwgXCI/XCJ9YCkuam9pbihcIiwgXCIpIHx8IFwibm9uZVwiO1xuICAgICAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgTm8gY29tcG9uZW50L3Byb3BlcnR5OiBjb21wb25lbnQ9JHtjb21wb25lbnR9LCBwcm9wZXJ0eT0ke3Byb3BlcnR5fS4gQ29tcG9uZW50czogJHtjb21wU3VtbWFyeX0uIFRyeSBwcm9wZXJ0eSBuYW1lIG9ubHkuYCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgY29uc3QgZHVtcFR5cGUgPSByZXNvbHZlZC5kdW1wVHlwZSB8fCBcImNjLkFzc2V0XCI7XG4gICAgICAgICAgICAgIGNvbnN0IHF1ZXJ5T3B0cyA9IGdldEFzc2V0UXVlcnlPcHRpb25zQnlEdW1wVHlwZShkdW1wVHlwZSk7XG4gICAgICAgICAgICAgIGNvbnN0IG9wdGlvbnM6IFJlY29yZDxzdHJpbmcsIHVua25vd24+ID0ge307XG4gICAgICAgICAgICAgIGlmIChxdWVyeU9wdHMuZXh0bmFtZSkgb3B0aW9ucy5leHRuYW1lID0gcXVlcnlPcHRzLmV4dG5hbWU7XG4gICAgICAgICAgICAgIGlmIChxdWVyeU9wdHMuY2NUeXBlKSBvcHRpb25zLmNjVHlwZSA9IHF1ZXJ5T3B0cy5jY1R5cGU7XG4gICAgICAgICAgICAgIGxldCBsaXN0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXRzXCIsIG9wdGlvbnMpIGFzIGFueVtdO1xuICAgICAgICAgICAgICBpZiAoIUFycmF5LmlzQXJyYXkobGlzdCkpIGxpc3QgPSBbXTtcbiAgICAgICAgICAgICAgbGlzdCA9IGxpc3Quc2xpY2UoMCwgbGltaXQpO1xuICAgICAgICAgICAgICBjb25zdCBvcHRpb25zTGlzdCA9IGxpc3QubWFwKChpdGVtOiBhbnksIGluZGV4OiBudW1iZXIpID0+IHtcbiAgICAgICAgICAgICAgICBjb25zdCBwYXRoID0gaXRlbS5wYXRoID8/IGl0ZW0udXJsID8/IFwiXCI7XG4gICAgICAgICAgICAgICAgY29uc3QgbmFtZSA9IHBhdGggPyBwYXRoLnJlcGxhY2UoL14uKlsvXFxcXF0vLCBcIlwiKS5yZXBsYWNlKC9cXC5bXi5dKyQvLCBcIlwiKSA6IGBpdGVtXyR7aW5kZXh9YDtcbiAgICAgICAgICAgICAgICByZXR1cm4geyBpbmRleCwgdXVpZDogaXRlbS51dWlkID8/IGl0ZW0udmFsdWU/LnV1aWQsIHBhdGgsIG5hbWUgfTtcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICBwcm9wZXJ0eVR5cGU6IGR1bXBUeXBlLFxuICAgICAgICAgICAgICAgIGhpbnQ6IFwiVXNlIGFzc2V0VXVpZCAvIHsgX191dWlkX18gfSBmcm9tIHF1ZXJ5X2Fzc2V0cyBvciBhc3NldEluZGV4ICgwLWJhc2VkKSBmcm9tIHRoaXMgbGlzdCB3aGVuIHNldHRpbmdcIixcbiAgICAgICAgICAgICAgICBvcHRpb25zOiBvcHRpb25zTGlzdCxcbiAgICAgICAgICAgICAgICBjb3VudDogb3B0aW9uc0xpc3QubGVuZ3RoLFxuICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9ucyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFNldCBhc3NldCByZWZlcmVuY2Ugb24gY29tcG9uZW50IHByb3BlcnR5LS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJzZXRfYXNzZXRfcmVmZXJlbmNlXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gKHBheWxvYWQudXVpZCA/PyBwYXlsb2FkLm5vZGVVdWlkID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCBwcm9wUGF0aCA9IChwYXlsb2FkLnBhdGggPz8gcGF5bG9hZC5wcm9wZXJ0eVBhdGggPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGxldCBhc3NldFJlZiA9IHBheWxvYWQuYXNzZXRSZWYgIT0gbnVsbCAmJiB0eXBlb2YgcGF5bG9hZC5hc3NldFJlZiA9PT0gXCJvYmplY3RcIiA/IHBheWxvYWQuYXNzZXRSZWYgOiBudWxsO1xuICAgICAgICAgICAgICBjb25zdCBhc3NldFJlZkpzb24gPSB0eXBlb2YgcGF5bG9hZC5hc3NldFJlZkpzb24gPT09IFwic3RyaW5nXCIgJiYgcGF5bG9hZC5hc3NldFJlZkpzb24udHJpbSgpID8gcGF5bG9hZC5hc3NldFJlZkpzb24udHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgaWYgKGFzc2V0UmVmSnNvbikge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCBwYXJzZWQgPSBKU09OLnBhcnNlKGFzc2V0UmVmSnNvbikgYXMgYW55O1xuICAgICAgICAgICAgICAgICAgaWYgKHBhcnNlZCAmJiB0eXBlb2YgcGFyc2VkID09PSBcIm9iamVjdFwiICYmIFwiX191dWlkX19cIiBpbiBwYXJzZWQpIGFzc2V0UmVmID0gcGFyc2VkO1xuICAgICAgICAgICAgICAgICAgZWxzZSB0aHJvdyBuZXcgRXJyb3IoXCJhc3NldFJlZkpzb24gbXVzdCBwYXJzZSB0byBvYmplY3Qgd2l0aCBfX3V1aWRfX1wiKTtcbiAgICAgICAgICAgICAgICB9IGNhdGNoIChlOiBhbnkpIHtcbiAgICAgICAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgYXNzZXRSZWZKc29uIHBhcnNlIGZhaWxlZDogJHtlLm1lc3NhZ2UgfHwgU3RyaW5nKGUpfWApO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCBhc3NldFV1aWRTdHIgPSBwYXlsb2FkLmFzc2V0VXVpZCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuYXNzZXRVdWlkKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBhc3NldFBhdGhTdHIgPSBwYXlsb2FkLmFzc2V0UGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuYXNzZXRQYXRoKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBhc3NldEluZGV4TnVtID0gdHlwZW9mIHBheWxvYWQuYXNzZXRJbmRleCA9PT0gXCJudW1iZXJcIiA/IHBheWxvYWQuYXNzZXRJbmRleCA6IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgaWYgKGFzc2V0UGF0aFN0cikge1xuICAgICAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihcbiAgICAgICAgICAgICAgICAgIFwiYXNzZXRQYXRoIGlzIG5vdCBzdXBwb3J0ZWQgZm9yIHNldF9hc3NldF9yZWZlcmVuY2U7IHVzZSBhc3NldFV1aWQsIGFzc2V0UmVmL2Fzc2V0UmVmSnNvbiwgb3IgYXNzZXRJbmRleCBmcm9tIHF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnNcIixcbiAgICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmICghbm9kZVV1aWQgfHwgIXByb3BQYXRoKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgbGV0IGR1bXBWYWx1ZTogeyB1dWlkOiBzdHJpbmc7IF9fdXVpZF9fOiBzdHJpbmc7IFtrOiBzdHJpbmddOiBhbnkgfTtcbiAgICAgICAgICAgICAgaWYgKGFzc2V0UmVmICE9PSBudWxsICYmIChcIl9fdXVpZF9fXCIgaW4gYXNzZXRSZWYgfHwgXCJ1dWlkXCIgaW4gYXNzZXRSZWYpKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgdXVpZCA9IHBhcnNlQW5kVmFsaWRhdGVVdWlkKGFzc2V0UmVmLCBcImFzc2V0UmVmLnV1aWQvX191dWlkX19cIik7XG4gICAgICAgICAgICAgICAgZHVtcFZhbHVlID0geyAuLi5hc3NldFJlZiwgdXVpZCwgX191dWlkX186IHV1aWQgfTtcbiAgICAgICAgICAgICAgfSBlbHNlIGlmIChhc3NldFV1aWRTdHIpIHtcbiAgICAgICAgICAgICAgICBjb25zdCB1dWlkID0gcGFyc2VBbmRWYWxpZGF0ZVV1aWQoYXNzZXRVdWlkU3RyLCBcImFzc2V0VXVpZFwiKTtcbiAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB7IHV1aWQsIF9fdXVpZF9fOiB1dWlkIH07XG4gICAgICAgICAgICAgIH0gZWxzZSBpZiAoYXNzZXRJbmRleE51bSAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICAgICAgICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcHMgPSBub2RlRHVtcCAmJiBub2RlRHVtcC5fX2NvbXBzX187XG4gICAgICAgICAgICAgICAgY29uc3QgbSA9IHByb3BQYXRoLm1hdGNoKC9jb21wb25lbnRzXFwvKFxcZCspXFwvX192YWx1ZV9fXFwvKC4rKS8pIHx8IHByb3BQYXRoLm1hdGNoKC9fX2NvbXBzX19cXC4oXFxkKylcXC52YWx1ZVxcLiguKykvKSB8fCBwcm9wUGF0aC5tYXRjaCgvX19jb21wc19fXFwuKFxcZCspXFwuKC4rKS8pO1xuICAgICAgICAgICAgICAgIGxldCBkdW1wVHlwZUZvclF1ZXJ5ID0gXCJjYy5Bc3NldFwiO1xuICAgICAgICAgICAgICAgIGlmIChBcnJheS5pc0FycmF5KGNvbXBzKSAmJiBtKSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCBjb21wID0gY29tcHNbcGFyc2VJbnQobVsxXSwgMTApXTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHZhbHVlT2JqID0gY29tcCAmJiAoY29tcC5fX3ZhbHVlX18gIT09IHVuZGVmaW5lZCA/IGNvbXAuX192YWx1ZV9fIDogY29tcC52YWx1ZSk7XG4gICAgICAgICAgICAgICAgICBjb25zdCBleGlzdGluZyA9IHZhbHVlT2JqICYmIHZhbHVlT2JqW21bMl0udHJpbSgpXTtcbiAgICAgICAgICAgICAgICAgIGlmIChleGlzdGluZyAmJiB0eXBlb2YgZXhpc3RpbmcgPT09IFwib2JqZWN0XCIgJiYgZXhpc3RpbmcudHlwZSkgZHVtcFR5cGVGb3JRdWVyeSA9IGV4aXN0aW5nLnR5cGU7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGNvbnN0IHF1ZXJ5T3B0cyA9IGdldEFzc2V0UXVlcnlPcHRpb25zQnlEdW1wVHlwZShkdW1wVHlwZUZvclF1ZXJ5KTtcbiAgICAgICAgICAgICAgICBsZXQgbGlzdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCBxdWVyeU9wdHMpIGFzIGFueVtdO1xuICAgICAgICAgICAgICAgIGlmICghQXJyYXkuaXNBcnJheShsaXN0KSkgbGlzdCA9IFtdO1xuICAgICAgICAgICAgICAgIGNvbnN0IG9wdGlvbnNMaXN0ID0gbGlzdC5tYXAoKGl0ZW06IGFueSkgPT4gKHsgdXVpZDogaXRlbS51dWlkID8/IGl0ZW0udmFsdWU/LnV1aWQsIHBhdGg6IGl0ZW0ucGF0aCA/PyBpdGVtLnVybCB9KSk7XG4gICAgICAgICAgICAgICAgY29uc3QgdXVpZCA9IGF3YWl0IHJlc29sdmVBc3NldFBhdGhUb1V1aWQoYXNzZXRJbmRleE51bSwgeyBvcHRpb25zTGlzdCB9KTtcbiAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB7IHV1aWQsIF9fdXVpZF9fOiB1dWlkIH07XG4gICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiUHJvdmlkZSBvbmUgb2YgYXNzZXRSZWYsIGFzc2V0UmVmSnNvbiwgYXNzZXRVdWlkLCBvciBhc3NldEluZGV4XCIpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmIChwcm9wUGF0aC50b0xvd2VyQ2FzZSgpLmluY2x1ZGVzKFwic3ByaXRlZnJhbWVcIikgJiYgIWR1bXBWYWx1ZS5fX3V1aWRfXy5pbmNsdWRlcyhcIkBcIikpIHtcbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgY29uc3QgcmVzb2x2ZWQgPSBhd2FpdCByZXNvbHZlU3ByaXRlRnJhbWVVdWlkKGR1bXBWYWx1ZS5fX3V1aWRfXyk7XG4gICAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB7IHV1aWQ6IHJlc29sdmVkLCBfX3V1aWRfXzogcmVzb2x2ZWQgfTtcbiAgICAgICAgICAgICAgICB9IGNhdGNoIChlOiBhbnkpIHtcbiAgICAgICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcbiAgICAgICAgICAgICAgICAgICAgYWN0aW9uOiBcInNldF9hc3NldF9yZWZlcmVuY2VcIixcbiAgICAgICAgICAgICAgICAgICAgbWVzc2FnZTogZS5tZXNzYWdlIHx8IFwiU3ByaXRlRnJhbWUgcmVzb2x2ZSBmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgICAgcmVhc29uOiBcInJlc291cmNlX25vdF9mb3VuZF9vcl9pbnZhbGlkXCIsXG4gICAgICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGxldCBkdW1wVHlwZSA9IFwiY2MuQXNzZXRcIjtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBjb25zdCBub2RlRHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgbm9kZVV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wcyA9IG5vZGVEdW1wICYmIG5vZGVEdW1wLl9fY29tcHNfXztcbiAgICAgICAgICAgICAgICBjb25zdCBtID0gcHJvcFBhdGgubWF0Y2goL2NvbXBvbmVudHNcXC8oXFxkKylcXC9fX3ZhbHVlX19cXC8oLispLykgfHwgcHJvcFBhdGgubWF0Y2goL19fY29tcHNfX1xcLihcXGQrKVxcLnZhbHVlXFwuKC4rKS8pIHx8IHByb3BQYXRoLm1hdGNoKC9fX2NvbXBzX19cXC4oXFxkKylcXC4oLispLyk7XG4gICAgICAgICAgICAgICAgaWYgKEFycmF5LmlzQXJyYXkoY29tcHMpICYmIG0pIHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBJZHggPSBwYXJzZUludChtWzFdLCAxMCk7XG4gICAgICAgICAgICAgICAgICBjb25zdCBwcm9wTmFtZSA9IG1bMl0udHJpbSgpO1xuICAgICAgICAgICAgICAgICAgY29uc3QgY29tcCA9IGNvbXBzW2NvbXBJZHhdO1xuICAgICAgICAgICAgICAgICAgY29uc3QgdmFsdWVPYmogPSBjb21wICYmIChjb21wLl9fdmFsdWVfXyAhPT0gdW5kZWZpbmVkID8gY29tcC5fX3ZhbHVlX18gOiBjb21wLnZhbHVlKTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IGV4aXN0aW5nID0gdmFsdWVPYmogJiYgdmFsdWVPYmpbcHJvcE5hbWVdO1xuICAgICAgICAgICAgICAgICAgaWYgKGV4aXN0aW5nICYmIHR5cGVvZiBleGlzdGluZyA9PT0gXCJvYmplY3RcIiAmJiBleGlzdGluZy50eXBlKSBkdW1wVHlwZSA9IGV4aXN0aW5nLnR5cGU7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9IGNhdGNoIChfKSB7fVxuICAgICAgICAgICAgICBjb25zdCBkdW1wID0geyB0eXBlOiBkdW1wVHlwZSwgdmFsdWU6IGR1bXBWYWx1ZSB9IGFzIGFueTtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aHNUb1RyeTogc3RyaW5nW10gPSBbXTtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aE1hdGNoID0gcHJvcFBhdGgubWF0Y2goL2NvbXBvbmVudHNcXC8oXFxkKylcXC9fX3ZhbHVlX19cXC8oLispLyk7XG4gICAgICAgICAgICAgIGlmIChwYXRoTWF0Y2gpIHtcbiAgICAgICAgICAgICAgICBwYXRoc1RvVHJ5LnB1c2goYF9fY29tcHNfXy4ke3BhdGhNYXRjaFsxXX0uJHtwYXRoTWF0Y2hbMl19YCk7IC8vIHByZWZlciBuYXRpdmUgcGF0aFxuICAgICAgICAgICAgICAgIHBhdGhzVG9UcnkucHVzaChgX19jb21wc19fLiR7cGF0aE1hdGNoWzFdfS52YWx1ZS4ke3BhdGhNYXRjaFsyXX1gKTtcbiAgICAgICAgICAgICAgICBwYXRoc1RvVHJ5LnB1c2gocHJvcFBhdGgpO1xuICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIGNvbnN0IGRvdE1hdGNoID0gcHJvcFBhdGgubWF0Y2goL19fY29tcHNfX1xcLihcXGQrKVxcLnZhbHVlXFwuKC4rKS8pO1xuICAgICAgICAgICAgICAgIGlmIChkb3RNYXRjaCkge1xuICAgICAgICAgICAgICAgICAgcGF0aHNUb1RyeS5wdXNoKGBfX2NvbXBzX18uJHtkb3RNYXRjaFsxXX0uJHtkb3RNYXRjaFsyXX1gKTtcbiAgICAgICAgICAgICAgICAgIHBhdGhzVG9UcnkucHVzaChwcm9wUGF0aCk7XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgIHBhdGhzVG9UcnkucHVzaChwcm9wUGF0aCk7IC8vIG5hdGl2ZSBvciBvdGhlciBwYXRoIGZvcm1hdFxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBsZXQgb2sgPSBmYWxzZTtcbiAgICAgICAgICAgICAgZm9yIChjb25zdCBwIG9mIHBhdGhzVG9UcnkpIHtcbiAgICAgICAgICAgICAgICBvayA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7IHV1aWQ6IG5vZGVVdWlkLCBwYXRoOiBwLCBkdW1wLCByZWNvcmQ6IHRydWUgfSk7XG4gICAgICAgICAgICAgICAgaWYgKG9rID09PSB0cnVlKSBicmVhaztcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBpZiAob2sgIT09IHRydWUpIHRocm93IG5ldyBFcnJvcihcInNldC1wcm9wZXJ0eSBmYWlsZWQgYWZ0ZXIgcGF0aCBhdHRlbXB0czsgZm9yIFNwcml0ZSB1c2Ugc2V0X2NvbXBvbmVudF9wcm9wZXJ0eSB3aXRoIHZhbHVlIHsgX191dWlkX18gfVwiKTtcbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiQXNzZXQgcmVmZXJlbmNlIHNldFwiLCBzZXRfc3RhdHVzOiBcInN1Y2Nlc3NcIiwgZHVtcFR5cGUsIHBhdGhfdXNlZDogcGF0aHNUb1RyeVswXSB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgIHN0YXR1czogXCJlcnJvclwiLFxuICAgICAgICAgICAgICAgIGFjdGlvbjogXCJzZXRfYXNzZXRfcmVmZXJlbmNlXCIsXG4gICAgICAgICAgICAgICAgbWVzc2FnZTogYHNldF9hc3NldF9yZWZlcmVuY2UgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWAsXG4gICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICByZWFzb246IC9cXHU0ZTBkXFx1NWI1OFxcdTU3Mjh8dW5kZWZpbmVkfHdpZHRofHJlc291cmNlLy50ZXN0KFN0cmluZyhlcnIubWVzc2FnZSkpID8gXCJyZXNvdXJjZV9ub3RfZm91bmRfb3JfaW52YWxpZFwiIDogXCJlbmdpbmVfZXJyb3JcIixcbiAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBTZXQgY29tcG9uZW50IHByb3BlcnR5IGJ5IGluZGV4IG9yIHR5cGUtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInNldF9jb21wb25lbnRfcHJvcGVydHlcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPSAocGF5bG9hZC51dWlkID8/IHBheWxvYWQubm9kZVV1aWQgPz8gcGF5bG9hZC5ub2RlX3V1aWQgPz8gcGF5bG9hZC5ub2RlSWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IGNvbXBvbmVudCA9IHBheWxvYWQuY29tcG9uZW50ID8/IHBheWxvYWQuY29tcDtcbiAgICAgICAgICAgICAgY29uc3QgcHJvcGVydHkgPSAocGF5bG9hZC5wcm9wZXJ0eSA/PyBwYXlsb2FkLnByb3AgPz8gcGF5bG9hZC5uYW1lID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBsZXQgdmFsdWUgPSBwYXlsb2FkLnZhbHVlO1xuICAgICAgICAgICAgICBjb25zb2xlLmxvZyhcIltNQ1AgQnJpZGdlXSBzZXRfY29tcG9uZW50X3Byb3BlcnR5OiBjb21wb25lbnQ9XCIgKyBTdHJpbmcoY29tcG9uZW50KSArIFwiIHByb3BlcnR5PVwiICsgcHJvcGVydHkgKyBcIiB2YWx1ZT1cIiArIEpTT04uc3RyaW5naWZ5KHZhbHVlKSk7XG4gICAgICAgICAgICAgIGNvbnN0IHZhbHVlSnNvbiA9IHR5cGVvZiBwYXlsb2FkLnZhbHVlSnNvbiA9PT0gXCJzdHJpbmdcIiAmJiBwYXlsb2FkLnZhbHVlSnNvbi50cmltKCkgPyBwYXlsb2FkLnZhbHVlSnNvbi50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAodmFsdWVKc29uKSB7XG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHBhcnNlZCA9IEpTT04ucGFyc2UodmFsdWVKc29uKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgICBpZiAocGFyc2VkICE9IG51bGwgJiYgdHlwZW9mIHBhcnNlZCA9PT0gXCJvYmplY3RcIiAmJiBcInR5cGVcIiBpbiBwYXJzZWQgJiYgXCJ2YWx1ZVwiIGluIHBhcnNlZCkge1xuICAgICAgICAgICAgICAgICAgICB2YWx1ZSA9IHBhcnNlZDtcbiAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIHZhbHVlID0gcGFyc2VkO1xuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGU6IGFueSkge1xuICAgICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGB2YWx1ZUpzb24gcGFyc2UgZmFpbGVkOiAke2UubWVzc2FnZSB8fCBTdHJpbmcoZSl9YCk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IGV4cGxpY2l0VHlwZSA9IHBheWxvYWQudHlwZSAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQudHlwZSkudHJpbSgpIDogdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBjb25zdCBhc3NldFBhdGhTdHIgPSBwYXlsb2FkLmFzc2V0UGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuYXNzZXRQYXRoKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBhc3NldEluZGV4TnVtID0gdHlwZW9mIHBheWxvYWQuYXNzZXRJbmRleCA9PT0gXCJudW1iZXJcIiA/IHBheWxvYWQuYXNzZXRJbmRleCA6IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgaWYgKGFzc2V0UGF0aFN0cikge1xuICAgICAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihcbiAgICAgICAgICAgICAgICAgIFwiYXNzZXRQYXRoIGlzIG5vdCBzdXBwb3J0ZWQgZm9yIHNldF9jb21wb25lbnRfcHJvcGVydHk7IHVzZSB2YWx1ZSBvciB2YWx1ZUpzb24gd2l0aCBhIFVVSUQgLyB7IF9fdXVpZF9fIH0sIG9yIGFzc2V0SW5kZXggZnJvbSBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zXCIsXG4gICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgKG5vZGVVdWlkL25vZGVJZClcIik7XG4gICAgICAgICAgICAgIGlmIChwcm9wZXJ0eSA9PT0gXCJcIikgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwcm9wZXJ0eSAoZS5nLiBzcHJpdGVGcmFtZSwgY29sb3IpXCIpO1xuICAgICAgICAgICAgICBpZiAoY29tcG9uZW50ID09PSB1bmRlZmluZWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgY29tcG9uZW50IChpbmRleCBvciB0eXBlIGUuZy4gY2MuU3ByaXRlKVwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc29sdmVkID0gcmVzb2x2ZUNvbXBvbmVudFByb3BlcnR5UGF0aChub2RlRHVtcCwgY29tcG9uZW50LCBwcm9wZXJ0eSk7XG4gICAgICAgICAgICAgIGlmICghcmVzb2x2ZWQpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wcyA9IG5vZGVEdW1wPy5fX2NvbXBzX187XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcExpc3QgPSBBcnJheS5pc0FycmF5KGNvbXBzKSA/IGNvbXBzIDogKGNvbXBzICYmIHR5cGVvZiBjb21wcyA9PT0gXCJvYmplY3RcIiA/IE9iamVjdC5rZXlzKGNvbXBzKS5maWx0ZXIoKGs6IHN0cmluZykgPT4gL15cXGQrJC8udGVzdChrKSkuc29ydCgoYSwgYikgPT4gcGFyc2VJbnQoYSwgMTApIC0gcGFyc2VJbnQoYiwgMTApKS5tYXAoKGs6IHN0cmluZykgPT4gKGNvbXBzIGFzIGFueSlba10pIDogW10pO1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBTdW1tYXJ5ID0gY29tcExpc3QubWFwKChjOiBhbnksIGk6IG51bWJlcikgPT4gYCR7aX06JHtnZXRDb21wVHlwZShjKSB8fCBcIj9cIn1gKS5qb2luKFwiLCBcIikgfHwgXCJub25lXCI7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBObyBjb21wb25lbnQvcHJvcGVydHk6IGNvbXBvbmVudD0ke2NvbXBvbmVudH0sIHByb3BlcnR5PSR7cHJvcGVydHl9LiBDb21wb25lbnRzOiAke2NvbXBTdW1tYXJ5fS4gVXNlIGNvbXBvbmVudCBpbmRleCBvciBhZGRfY29tcG9uZW50IGZpcnN0LmApO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIC8vIFJlc29sdmUgYXNzZXQgZnJvbSBhc3NldEluZGV4IHdoZW4gdmFsdWUgb21pdHRlZCAocHJvamVjdCBmaWxlIHBhdGhzIGFyZSBub3Qgc3VwcG9ydGVkKVxuICAgICAgICAgICAgICBjb25zdCBhc3NldEhpbnQgPSBgRm9yICR7cHJvcGVydHl9IHBhc3MgdmFsdWUgb3IgdmFsdWVKc29uIGFzIGFzc2V0IHV1aWQgc3RyaW5nIG9yIHsgX191dWlkX18gfSAoZnJvbSBxdWVyeV9hc3NldHMpLCBvciBhc3NldEluZGV4IGludG8gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9ucyBsaXN0YDtcbiAgICAgICAgICAgICAgY29uc3QgdGFyZ2V0RHVtcFR5cGUgPSBleHBsaWNpdFR5cGUgfHwgcmVzb2x2ZWQuZHVtcFR5cGUgfHwgXCJjYy5Bc3NldFwiO1xuICAgICAgICAgICAgICBpZiAodmFsdWUgPT09IHVuZGVmaW5lZCAmJiBhc3NldEluZGV4TnVtICE9PSB1bmRlZmluZWQpIHtcbiAgICAgICAgICAgICAgICBjb25zdCB0cmVhdEFzQXNzZXQgPSByZXNvbHZlZC5pc0Fzc2V0IHx8IC9zcHJpdGVmcmFtZXxzcHJpdGVfZnJhbWV8dGV4dHVyZXxpbWFnZXxwcmVmYWJ8Y2xpcHxmb250fG1hdGVyaWFsfGF0bGFzL2kudGVzdChwcm9wZXJ0eSk7XG4gICAgICAgICAgICAgICAgaWYgKHRyZWF0QXNBc3NldCkge1xuICAgICAgICAgICAgICAgICAgY29uc3QgcXVlcnlPcHRzID0gZ2V0QXNzZXRRdWVyeU9wdGlvbnNCeUR1bXBUeXBlKHJlc29sdmVkLmR1bXBUeXBlIHx8IFwiY2MuQXNzZXRcIik7XG4gICAgICAgICAgICAgICAgICBsZXQgbGlzdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCBxdWVyeU9wdHMpIGFzIGFueVtdO1xuICAgICAgICAgICAgICAgICAgaWYgKCFBcnJheS5pc0FycmF5KGxpc3QpKSBsaXN0ID0gW107XG4gICAgICAgICAgICAgICAgICBjb25zdCBvcHRpb25zTGlzdCA9IGxpc3QubWFwKChpdGVtOiBhbnkpID0+ICh7IHV1aWQ6IGl0ZW0udXVpZCA/PyBpdGVtLnZhbHVlPy51dWlkLCBwYXRoOiBpdGVtLnBhdGggPz8gaXRlbS51cmwgfSkpO1xuICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgdmFsdWUgPSBhd2FpdCByZXNvbHZlQXNzZXRQYXRoVG9VdWlkKGFzc2V0SW5kZXhOdW0hLCB7IG9wdGlvbnNMaXN0LCBhc3NldFR5cGU6IHRhcmdldER1bXBUeXBlIH0pO1xuICAgICAgICAgICAgICAgICAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgICAgICAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgYXNzZXRJbmRleCAke2Fzc2V0SW5kZXhOdW19IGludmFsaWQuICR7ZS5tZXNzYWdlIHx8IFwiXCJ9LiAke2Fzc2V0SGludH1gKTtcbiAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgaWYgKHZhbHVlID09PSB1bmRlZmluZWQpIHRocm93IG5ldyBFcnJvcihgTWlzc2luZyB2YWx1ZSwgdmFsdWVKc29uLCBvciBhc3NldEluZGV4LiAke2Fzc2V0SGludH1gKTtcbiAgICAgICAgICAgICAgY29uc3QgY29tcCA9IG5vZGVEdW1wPy5fX2NvbXBzX18/LltyZXNvbHZlZC5pbmRleF07XG4gICAgICAgICAgICAgIGNvbnN0IGNvbXBUeXBlID0gZ2V0Q29tcFR5cGUoY29tcCB8fCBudWxsKTtcbiAgICAgICAgICAgICAgY29uc3QgaXNXaWRnZXRBbGlnbiA9IC93aWRnZXR8dWl3aWRnZXQvaS50ZXN0KFN0cmluZyhjb21wVHlwZSkpICYmIC9eaXNBbGlnbiQvaS50ZXN0KFN0cmluZyhwcm9wZXJ0eSkudHJpbSgpKTtcbiAgICAgICAgICAgICAgY29uc3QgaXNMYWJlbFN0cmluZyA9XG4gICAgICAgICAgICAgICAgKHByb3BlcnR5LnRvTG93ZXJDYXNlKCkgPT09IFwic3RyaW5nXCIgJiYgL2xhYmVsL2kudGVzdChjb21wVHlwZSkpIHx8XG4gICAgICAgICAgICAgICAgKHByb3BlcnR5LnRvTG93ZXJDYXNlKCkgPT09IFwic3RyaW5nXCIgJiYgdHlwZW9mIHZhbHVlID09PSBcInN0cmluZ1wiKTtcbiAgICAgICAgICAgICAgY29uc3QgaXNGdWxsRHVtcCA9IHZhbHVlICE9IG51bGwgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIFwidHlwZVwiIGluIHZhbHVlICYmIFwidmFsdWVcIiBpbiB2YWx1ZTtcbiAgICAgICAgICAgICAgbGV0IGR1bXA6IHsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93biB9O1xuICAgICAgICAgICAgICBpZiAoaXNGdWxsRHVtcCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IHYgPSAodmFsdWUgYXMgYW55KS52YWx1ZTtcbiAgICAgICAgICAgICAgICBpZiAodiAhPSBudWxsICYmIHR5cGVvZiB2ID09PSBcIm9iamVjdFwiICYmIFwiX191dWlkX19cIiBpbiB2KSBwYXJzZUFuZFZhbGlkYXRlVXVpZCh2LCBcInZhbHVlSnNvbi52YWx1ZS5fX3V1aWRfX1wiKTtcbiAgICAgICAgICAgICAgICBkdW1wID0gdmFsdWUgYXMgeyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duIH07XG4gICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgY29uc3QgaXNBc3NldEJ5T2JqZWN0ID0gdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIHZhbHVlICE9PSBudWxsICYmIChcIl9fdXVpZF9fXCIgaW4gdmFsdWUgfHwgXCJ1dWlkXCIgaW4gdmFsdWUpO1xuICAgICAgICAgICAgICAgIGNvbnN0IGlzQXNzZXRCeVN0cmluZyA9IHR5cGVvZiB2YWx1ZSA9PT0gXCJzdHJpbmdcIiAmJiB2YWx1ZS5sZW5ndGggPj0gMjIgJiYgL15bYS1mMC05XFwtK1xcL19AXSskL2kudGVzdCh2YWx1ZSk7XG4gICAgICAgICAgICAgICAgY29uc3QgaXNBc3NldFZhbHVlID0gIWlzTGFiZWxTdHJpbmcgJiYgKHJlc29sdmVkLmlzQXNzZXQgfHwgaXNBc3NldEJ5T2JqZWN0IHx8IGlzQXNzZXRCeVN0cmluZyk7XG4gICAgICAgICAgICAgICAgY29uc3QgZHVtcFR5cGUgPSB0b0NvY29zRHVtcFR5cGUodmFsdWUsIGV4cGxpY2l0VHlwZSB8fCByZXNvbHZlZC5kdW1wVHlwZSwgcHJvcGVydHkpO1xuICAgICAgICAgICAgICAgIGxldCBkdW1wVmFsdWU6IHVua25vd247XG4gICAgICAgICAgICAgICAgaWYgKGlzQXNzZXRWYWx1ZSkge1xuICAgICAgICAgICAgICAgICAgbGV0IHV1aWQgPSBwYXJzZUFuZFZhbGlkYXRlVXVpZCh2YWx1ZSwgYHZhbHVlIGZvciBbJHtwcm9wZXJ0eX1dICh1dWlkIHN0cmluZyBvciBvYmplY3QpYCk7XG4gICAgICAgICAgICAgICAgICBpZiAoZHVtcFR5cGUgPT09IFwiY2MuU3ByaXRlRnJhbWVcIiAmJiAhdXVpZC5pbmNsdWRlcyhcIkBcIikpIHtcbiAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICB1dWlkID0gYXdhaXQgcmVzb2x2ZVNwcml0ZUZyYW1lVXVpZCh1dWlkKTtcbiAgICAgICAgICAgICAgICAgICAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgICAgICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgICAgICAgICBhY3Rpb246IFwic2V0X2NvbXBvbmVudF9wcm9wZXJ0eVwiLFxuICAgICAgICAgICAgICAgICAgICAgICAgbWVzc2FnZTogZS5tZXNzYWdlIHx8IFwiU3ByaXRlRnJhbWUgcmVzb2x2ZSBmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgICAgICAgICByZWFzb246IFwicmVzb3VyY2Vfbm90X2ZvdW5kX29yX2ludmFsaWRcIixcbiAgICAgICAgICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICBpZiAoaXNBc3NldEJ5T2JqZWN0ICYmIHZhbHVlICE9PSBudWxsICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIikge1xuICAgICAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB7IC4uLnZhbHVlLCB1dWlkLCBfX3V1aWRfXzogdXVpZCB9O1xuICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgZHVtcFZhbHVlID0geyB1dWlkLCBfX3V1aWRfXzogdXVpZCB9O1xuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgZHVtcCA9IHsgdHlwZTogZHVtcFR5cGUsIHZhbHVlOiBkdW1wVmFsdWUgfSBhcyBhbnk7XG4gICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICBjb25zdCBzZXRPbmUgPSBhc3luYyAocGF0aFNsYXNoOiBzdHJpbmcsIGQ6IHsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93biB9KSA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgcGF0aERpcmVjdCA9IHBhdGhTbGFzaC5yZXBsYWNlKFwiY29tcG9uZW50cy9cIiwgXCJfX2NvbXBzX18uXCIpLnJlcGxhY2UoXCIvX192YWx1ZV9fL1wiLCBcIi5cIik7XG4gICAgICAgICAgICAgICAgY29uc3QgcGF0aERvdCA9IHBhdGhTbGFzaC5yZXBsYWNlKC9cXC8vZywgXCIuXCIpLnJlcGxhY2UoXCJjb21wb25lbnRzLlwiLCBcIl9fY29tcHNfXy5cIikucmVwbGFjZShcIi5fX3ZhbHVlX18uXCIsIFwiLnZhbHVlLlwiKTtcblxuICAgICAgICAgICAgICAgIGlmIChnZXRCcmlkZ2VEZWJ1ZygpKSB7XG4gICAgICAgICAgICAgICAgICBjb25zb2xlLmxvZyhgXFxuW01DUCBCcmlkZ2UgRGVidWddID09PSBzZXQtcHJvcGVydHkgd3JpdGUgPT09YCk7XG4gICAgICAgICAgICAgICAgICBjb25zb2xlLmxvZyhgW01DUCBCcmlkZ2UgRGVidWddIG5vZGUgdXVpZDogJHtub2RlVXVpZH1gKTtcbiAgICAgICAgICAgICAgICAgIGNvbnNvbGUubG9nKGBbTUNQIEJyaWRnZSBEZWJ1Z10gZHVtcDpgLCBKU09OLnN0cmluZ2lmeShkKSk7XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgbGV0IG9rMSA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7IHV1aWQ6IG5vZGVVdWlkLCBwYXRoOiBwYXRoRGlyZWN0LCBkdW1wOiBkIGFzIGFueSwgcmVjb3JkOiB0cnVlIH0pO1xuICAgICAgICAgICAgICAgIGlmIChnZXRCcmlkZ2VEZWJ1ZygpKSBjb25zb2xlLmxvZyhgW01DUCBCcmlkZ2UgRGVidWddIHBhdGgxIFske3BhdGhEaXJlY3R9XSA9PiAke29rMX1gKTtcbiAgICAgICAgICAgICAgICBpZiAob2sxID09PSB0cnVlKSByZXR1cm4gdHJ1ZTtcblxuICAgICAgICAgICAgICAgIGxldCBvazIgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzZXQtcHJvcGVydHlcIiwgeyB1dWlkOiBub2RlVXVpZCwgcGF0aDogcGF0aFNsYXNoLCBkdW1wOiBkIGFzIGFueSwgcmVjb3JkOiB0cnVlIH0pO1xuICAgICAgICAgICAgICAgIGlmIChnZXRCcmlkZ2VEZWJ1ZygpKSBjb25zb2xlLmxvZyhgW01DUCBCcmlkZ2UgRGVidWddIHBhdGgyIFske3BhdGhTbGFzaH1dID0+ICR7b2syfWApO1xuICAgICAgICAgICAgICAgIGlmIChvazIgPT09IHRydWUpIHJldHVybiB0cnVlO1xuXG4gICAgICAgICAgICAgICAgbGV0IG9rMyA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7IHV1aWQ6IG5vZGVVdWlkLCBwYXRoOiBwYXRoRG90LCBkdW1wOiBkIGFzIGFueSwgcmVjb3JkOiB0cnVlIH0pO1xuICAgICAgICAgICAgICAgIGlmIChnZXRCcmlkZ2VEZWJ1ZygpKSBjb25zb2xlLmxvZyhgW01DUCBCcmlkZ2UgRGVidWddIHBhdGgzIFske3BhdGhEb3R9XSA9PiAke29rM31gKTtcbiAgICAgICAgICAgICAgICByZXR1cm4gb2szID09PSB0cnVlO1xuICAgICAgICAgICAgICB9O1xuXG4gICAgICAgICAgICAgIGlmIChpc1dpZGdldEFsaWduICYmICh2YWx1ZSA9PT0gdHJ1ZSB8fCB2YWx1ZSA9PT0gZmFsc2UpKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYmFzZSA9IGBjb21wb25lbnRzLyR7cmVzb2x2ZWQuaW5kZXh9L19fdmFsdWVfX2A7XG4gICAgICAgICAgICAgICAgY29uc3QgYm9vbER1bXAgPSB7IHR5cGU6IFwiY2MuQm9vbGVhblwiLCB2YWx1ZSB9IGFzIGNvbnN0O1xuICAgICAgICAgICAgICAgIGNvbnN0IHByb3BzID0gW1wiaXNBbGlnbkxlZnRcIiwgXCJpc0FsaWduUmlnaHRcIiwgXCJpc0FsaWduVG9wXCIsIFwiaXNBbGlnbkJvdHRvbVwiXTtcbiAgICAgICAgICAgICAgICBsZXQgYWxsT2sgPSB0cnVlO1xuICAgICAgICAgICAgICAgIGZvciAoY29uc3QgcHJvcCBvZiBwcm9wcykge1xuICAgICAgICAgICAgICAgICAgY29uc3Qgb2sgPSBhd2FpdCBzZXRPbmUoYCR7YmFzZX0vJHtwcm9wfWAsIGJvb2xEdW1wKTtcbiAgICAgICAgICAgICAgICAgIGlmICghb2spIGFsbE9rID0gZmFsc2U7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGlmICghYWxsT2spIHRocm93IG5ldyBFcnJvcihcIldpZGdldCBhbGlnbiBwYXJ0aWFsbHkgZmFpbGVkOyBzZXQgaXNBbGlnbiogaW5kaXZpZHVhbGx5XCIpO1xuICAgICAgICAgICAgICAgIG5vdGlmeVNjZW5lTm9kZUNoYW5nZWQobm9kZVV1aWQpO1xuICAgICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJXaWRnZXQgZWRnZSBhbGlnbiBmbGFncyBzZXRcIiB9KSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgbGV0IG9rID0gYXdhaXQgc2V0T25lKHJlc29sdmVkLnBhdGhTbGFzaCwgZHVtcCk7XG4gICAgICAgICAgICAgIGlmICghb2spIHRocm93IG5ldyBFcnJvcihgU2V0IGZhaWxlZDsgaW5zcGVjdCBub2RlIGR1bXAgd2l0aCBxdWVyeV9ub2RlX2luZm9gKTtcbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHZhbCA9IG5vZGVEdW1wPy52YWx1ZSA/PyBub2RlRHVtcDtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZU5hbWUgPSAodmFsPy5uYW1lICE9IG51bGwpID8gKHR5cGVvZiB2YWwubmFtZSA9PT0gXCJvYmplY3RcIiAmJiB2YWwubmFtZT8udmFsdWUgIT0gbnVsbCA/IHZhbC5uYW1lLnZhbHVlIDogdmFsLm5hbWUpIDogKG5vZGVEdW1wPy5uYW1lID8/IFwiXCIpO1xuICAgICAgICAgICAgICBjb25zdCBpc0NhbnZhc0NvbnRlbnRTaXplID0gcmVzb2x2ZWQuaW5kZXggPT09IDAgJiYgL2NvbnRlbnRTaXplL2kudGVzdChwcm9wZXJ0eSkgJiYgL15jYW52YXMkL2kudGVzdChTdHJpbmcobm9kZU5hbWUpLnRyaW0oKSk7XG4gICAgICAgICAgICAgIGNvbnN0IHdhcm5pbmcgPSBpc0NhbnZhc0NvbnRlbnRTaXplXG4gICAgICAgICAgICAgICAgPyBcIkNhbnZhcyBjb250ZW50U2l6ZSBtYXkgYmUgb3ZlcnJpZGRlbiBieSBkZXNpZ24gcmVzb2x1dGlvbjsgcGVyc2lzdCB2aWEgc2V0X3Byb2plY3RfY29uZmlnXCJcbiAgICAgICAgICAgICAgICA6IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgY29uc3QgaXNTcHJpdGVGcmFtZSA9IC9zcHJpdGVmcmFtZXxzcHJpdGVfZnJhbWUvaS50ZXN0KHByb3BlcnR5KTtcbiAgICAgICAgICAgICAgY29uc3QgcmVmcmVzaEhpbnQgPSBpc1Nwcml0ZUZyYW1lXG4gICAgICAgICAgICAgICAgPyBcIkFmdGVyIHNldHRpbmcgc3ByaXRlRnJhbWUsIGNhbGwgc2VsZWN0X25vZGUgb24gdGhpcyBub2RlIHRvIHJlZnJlc2ggcHJldmlld1wiXG4gICAgICAgICAgICAgICAgOiB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICBtZXNzYWdlOiBgQ29tcG9uZW50IHByb3BlcnR5IFske3Byb3BlcnR5fV0gc2V0YCxcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICBwYXRoOiByZXNvbHZlZC5wYXRoU2xhc2gsXG4gICAgICAgICAgICAgICAgLi4uKHdhcm5pbmcgPyB7IHdhcm5pbmcgfSA6IHt9KSxcbiAgICAgICAgICAgICAgICAuLi4ocmVmcmVzaEhpbnQgPyB7IHJlZnJlc2hIaW50IH0gOiB7fSksXG4gICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgYWN0aW9uOiBcInNldF9jb21wb25lbnRfcHJvcGVydHlcIixcbiAgICAgICAgICAgICAgICBtZXNzYWdlOiBgc2V0X2NvbXBvbmVudF9wcm9wZXJ0eSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCxcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgIHJlYXNvbjogL1xcdTRlMGRcXHU1YjU4XFx1NTcyOHx1bmRlZmluZWR8d2lkdGh8cmVzb3VyY2UvLnRlc3QoU3RyaW5nKGVyci5tZXNzYWdlKSkgPyBcInJlc291cmNlX25vdF9mb3VuZF9vcl9pbnZhbGlkXCIgOiBcImVuZ2luZV9lcnJvclwiLFxuICAgICAgICAgICAgICAgIGhpbnQ6IFwiVXNlIHF1ZXJ5X25vZGVfaW5zcGVjdG9yIC8gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9uczsgZW5zdXJlIGNvbXBvbmVudCBleGlzdHMgKGFkZF9jb21wb25lbnQgaWYgbmVlZGVkKS5cIixcbiAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBMaXN0IGtub3duIHByb2plY3QgY29uZmlnIHBhY2thZ2Uga2V5cyAoc3RhdGljOyB1c2UgcXVlcnlfcHJvamVjdF9jb25maWcgcGVyIGtleSkgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJsaXN0X3Byb2plY3RfY29uZmlnX3BhY2thZ2VzXCIpIHtcbiAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgIHJlcy5lbmQoXG4gICAgICAgICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgIHBhY2thZ2VzOiBbLi4uUFJPSkVDVF9DT05GSUdfUEFDS0FHRV9LRVlTXSxcbiAgICAgICAgICAgICAgICBoaW50OiBcIkNhbGwgcXVlcnlfcHJvamVjdF9jb25maWcgd2l0aCBwYXlsb2FkLmtleSBzZXQgdG8gb25lIHBhY2thZ2UgaWQ7IHBhdGggb3B0aW9uYWwgZm9yIHN1YnRyZWUuXCIsXG4gICAgICAgICAgICAgIH0pLFxuICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUmVhZCBwcm9qZWN0IGNvbmZpZyAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInF1ZXJ5X3Byb2plY3RfY29uZmlnXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IGtleSA9IHBheWxvYWQua2V5ICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5rZXkpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICgha2V5KSB7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFxuICAgICAgICAgICAgICAgICAgXCJNaXNzaW5nIGtleSAocmVxdWlyZWQpLiBVc2UgbGlzdF9wcm9qZWN0X2NvbmZpZ19wYWNrYWdlcyBmb3IgY29tbW9uIHBhY2thZ2UgaWRzLCB0aGVuIHF1ZXJ5X3Byb2plY3RfY29uZmlnIHBlciBrZXkuXCIsXG4gICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCBwYXRoID0gcGF5bG9hZC5wYXRoICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5wYXRoKS50cmltKCkgOiB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXG4gICAgICAgICAgICAgICAgXCJwcm9qZWN0XCIsXG4gICAgICAgICAgICAgICAgXCJxdWVyeS1jb25maWdcIixcbiAgICAgICAgICAgICAgICBrZXksXG4gICAgICAgICAgICAgICAgLi4uKHBhdGggPyBbcGF0aF0gOiBbXSlcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgY29uZmlnOiByZXN1bHQgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHF1ZXJ5X3Byb2plY3RfY29uZmlnIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gV3JpdGUgcHJvamVjdCBjb25maWcgKGZsYXR0ZW4gbmVzdGVkIG9iamVjdHMpLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJzZXRfcHJvamVjdF9jb25maWdcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qga2V5ID0gcGF5bG9hZC5rZXkgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLmtleSkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgaWYgKCFrZXkgfHwgIXBhdGgpIHRocm93IG5ldyBFcnJvcihcIk1pc3Npbmcga2V5IG9yIHBhdGhcIik7XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLnZhbHVlID09PSB1bmRlZmluZWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdmFsdWVcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHZhbHVlID0gcGF5bG9hZC52YWx1ZTtcbiAgICAgICAgICAgICAgY29uc3QgZW50cmllcyA9ICh2YWx1ZSAhPT0gbnVsbCAmJiB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgIUFycmF5LmlzQXJyYXkodmFsdWUpICYmICh2YWx1ZSBhcyBvYmplY3QpLmNvbnN0cnVjdG9yID09PSBPYmplY3QpXG4gICAgICAgICAgICAgICAgPyBmbGF0dGVuQ29uZmlnVmFsdWUocGF0aCwgdmFsdWUpXG4gICAgICAgICAgICAgICAgOiBbeyBwYXRoLCB2YWx1ZSB9XTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0czogc3RyaW5nW10gPSBbXTtcbiAgICAgICAgICAgICAgZm9yIChjb25zdCB7IHBhdGg6IHAsIHZhbHVlOiB2IH0gb2YgZW50cmllcykge1xuICAgICAgICAgICAgICAgIGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJwcm9qZWN0XCIsIFwic2V0LWNvbmZpZ1wiLCBrZXksIHAsIHYpO1xuICAgICAgICAgICAgICAgIHJlc3VsdHMucHVzaChwKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgIHN0YXR1czogXCJzdWNjZXNzXCIsXG4gICAgICAgICAgICAgICAgbWVzc2FnZTogZW50cmllcy5sZW5ndGggPiAxID8gYFByb2plY3QgY29uZmlnIHVwZGF0ZWQgKCR7ZW50cmllcy5sZW5ndGh9IGtleXMpYCA6IFwiUHJvamVjdCBjb25maWcgdXBkYXRlZFwiLFxuICAgICAgICAgICAgICAgIHBhdGhzOiByZXN1bHRzLFxuICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgc2V0X3Byb2plY3RfY29uZmlnIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gU2F2ZSBzY2VuZSAoc25hcHNob3QgdGhlbiBzYXZlKS0tLVxuICAgICAgICAgIC8vIE5ldmVyIGNhbGwgc2F2ZS1zY2VuZSB3aXRoIG5vIHBhdGg6IHRoYXQgb3BlbnMgYSBuYXRpdmUgU2F2ZS1BcyBkaWFsb2cgYW5kIGJsb2NrcyBhdXRvbWF0aW9uLlxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwic2F2ZV9wcm9qZWN0XCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic25hcHNob3RcIik7XG4gICAgICAgICAgICAgIH0gY2F0Y2ggKF8pIHt9XG5cbiAgICAgICAgICAgICAgbGV0IHNhdmVQYXRoUmVsOiBzdHJpbmc7XG4gICAgICAgICAgICAgIGxldCBpbXBsaWNpdFNhdmVTb3VyY2U6IHN0cmluZyB8IHVuZGVmaW5lZDtcblxuICAgICAgICAgICAgICBpZiAocGF5bG9hZC5wYXRoICYmIHR5cGVvZiBwYXlsb2FkLnBhdGggPT09IFwic3RyaW5nXCIpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBwID0gcGF5bG9hZC5wYXRoLnRyaW0oKS5yZXBsYWNlKC9cXFxcL2csIFwiL1wiKTtcbiAgICAgICAgICAgICAgICBsZXQgc3AgPSBwLmVuZHNXaXRoKFwiLnNjZW5lXCIpID8gcCA6IGAke3B9LnNjZW5lYDtcbiAgICAgICAgICAgICAgICBpZiAoIXNwLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSAmJiAhc3Auc3RhcnRzV2l0aChcImFzc2V0cy9cIikpIHtcbiAgICAgICAgICAgICAgICAgIHNwID0gYGFzc2V0cy9zY2VuZXMvJHtzcC5yZXBsYWNlKC9eXFwvKy8sIFwiXCIpfWA7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIHNhdmVQYXRoUmVsID0gc3A7XG4gICAgICAgICAgICAgIH0gZWxzZSBpZiAocGF5bG9hZC5uYW1lICYmIHR5cGVvZiBwYXlsb2FkLm5hbWUgPT09IFwic3RyaW5nXCIpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBuYW1lID0gKHBheWxvYWQubmFtZSBhcyBzdHJpbmcpLnRyaW0oKS5yZXBsYWNlKC9cXC5zY2VuZSQvaSwgXCJcIik7XG4gICAgICAgICAgICAgICAgc2F2ZVBhdGhSZWwgPSBgYXNzZXRzL3NjZW5lcy8ke25hbWV9LnNjZW5lYDtcbiAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBjb25zdCBpbXBsaWNpdCA9IGF3YWl0IHJlc29sdmVJbXBsaWNpdFNhdmVTY2VuZURiVXJsKCk7XG4gICAgICAgICAgICAgICAgaWYgKGltcGxpY2l0KSB7XG4gICAgICAgICAgICAgICAgICBzYXZlUGF0aFJlbCA9IGltcGxpY2l0LmRiVXJsLnJlcGxhY2UoL15kYjpcXC9cXC8vLCBcIlwiKTtcbiAgICAgICAgICAgICAgICAgIGltcGxpY2l0U2F2ZVNvdXJjZSA9IGltcGxpY2l0LnNvdXJjZTtcbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgc2F2ZVBhdGhSZWwgPSBcImFzc2V0cy9zY2VuZXMvbWFpbi5zY2VuZVwiO1xuICAgICAgICAgICAgICAgICAgaW1wbGljaXRTYXZlU291cmNlID0gXCJtYWluX3NjZW5lX2ZhbGxiYWNrXCI7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgY29uc3QgZGJVcmwgPSBzYXZlUGF0aFJlbC5zdGFydHNXaXRoKFwiZGI6Ly9cIikgPyBzYXZlUGF0aFJlbCA6IHRvQXNzZXREYlVybChzYXZlUGF0aFJlbCk7XG5cbiAgICAgICAgICAgICAgbGV0IHJlc3VsdDogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIHJlc3VsdCA9IGF3YWl0IChFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0IGFzICguLi5hcmdzOiB1bmtub3duW10pID0+IFByb21pc2U8c3RyaW5nIHwgdW5kZWZpbmVkPikoXG4gICAgICAgICAgICAgICAgICBcInNjZW5lXCIsIFwic2F2ZS1zY2VuZVwiLCBmYWxzZSwgZGJVcmwsXG4gICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgfSBjYXRjaCAoXykge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICByZXN1bHQgPSBhd2FpdCAoRWRpdG9yLk1lc3NhZ2UucmVxdWVzdCBhcyAoLi4uYXJnczogdW5rbm93bltdKSA9PiBQcm9taXNlPHN0cmluZyB8IHVuZGVmaW5lZD4pKFxuICAgICAgICAgICAgICAgICAgICBcInNjZW5lXCIsIFwic2F2ZS1zY2VuZVwiLCBkYlVybCxcbiAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoXykge1xuICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgcmVzdWx0ID0gYXdhaXQgKEVkaXRvci5NZXNzYWdlLnJlcXVlc3QgYXMgKC4uLmFyZ3M6IHVua25vd25bXSkgPT4gUHJvbWlzZTxzdHJpbmcgfCB1bmRlZmluZWQ+KShcbiAgICAgICAgICAgICAgICAgICAgICBcInNjZW5lXCIsIFwic2F2ZS1zY2VuZVwiLCBmYWxzZSwgc2F2ZVBhdGhSZWwsXG4gICAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgICB9IGNhdGNoIChfKSB7XG4gICAgICAgICAgICAgICAgICAgIHJlc3VsdCA9IGF3YWl0IChFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0IGFzICguLi5hcmdzOiB1bmtub3duW10pID0+IFByb21pc2U8c3RyaW5nIHwgdW5kZWZpbmVkPikoXG4gICAgICAgICAgICAgICAgICAgICAgXCJzY2VuZVwiLCBcInNhdmUtc2NlbmVcIiwgc2F2ZVBhdGhSZWwsXG4gICAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmIChyZXN1bHQgPT09IHVuZGVmaW5lZCkgcmVzdWx0ID0gZGJVcmw7XG5cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6XG4gICAgICAgICAgICAgICAgICBpbXBsaWNpdFNhdmVTb3VyY2UgPT09IFwibWFpbl9zY2VuZV9mYWxsYmFja1wiXG4gICAgICAgICAgICAgICAgICAgID8gYFNjZW5lIHNhdmVkIHRvICR7ZGJVcmx9IChubyBwYXRoL25hbWU7IG5vIE1DUCBvcGVuX3NjZW5lIC8gZWRpdG9yIHNjZW5lIHNlbGVjdGlvbiDigJQgZmVsbCBiYWNrIHRvIGFzc2V0cy9zY2VuZXMvbWFpbi5zY2VuZTsgcGFzcyBwYXRoIG9yIG5hbWUgdG8gYmUgZXhwbGljaXQpYFxuICAgICAgICAgICAgICAgICAgICA6IGltcGxpY2l0U2F2ZVNvdXJjZVxuICAgICAgICAgICAgICAgICAgICAgID8gYFNjZW5lIHNhdmVkIHRvICR7ZGJVcmx9IChpbXBsaWNpdCB0YXJnZXQ6ICR7aW1wbGljaXRTYXZlU291cmNlfSlgXG4gICAgICAgICAgICAgICAgICAgICAgOiBgU2NlbmUgc2F2ZWQgdG8gJHtkYlVybH1gLFxuICAgICAgICAgICAgICAgIHBhdGg6IHJlc3VsdCA/PyBkYlVybCxcbiAgICAgICAgICAgICAgICBzYXZlX3VybDogZGJVcmwsXG4gICAgICAgICAgICAgICAgLi4uKGltcGxpY2l0U2F2ZVNvdXJjZSA/IHsgaW1wbGljaXRfc2F2ZV9zb3VyY2U6IGltcGxpY2l0U2F2ZVNvdXJjZSB9IDoge30pLFxuICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgc2F2ZV9wcm9qZWN0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLCAyMDAsIHtcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwic2F2ZV9wcm9qZWN0XCIsXG4gICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICBoaW50OiBcIlBhc3MgcGF0aCAoZS5nLiBkYjovL2Fzc2V0cy9zY2VuZXMvSHViLnNjZW5lIG9yIGFzc2V0cy9zY2VuZXMvTXkuc2NlbmUpIG9yIG5hbWUuIFdpdGggbm8gcGF0aC9uYW1lLCBicmlkZ2Ugc2F2ZXMgbGFzdCBNQ1Agb3Blbl9zY2VuZSAvIGVkaXRvciBzY2VuZSBzZWxlY3Rpb24gd2hlbiBhdmFpbGFibGUsIGVsc2UgbWFpbi5zY2VuZS5cIixcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIENsZWFyIHNjZW5lIChyZW1vdmUgcm9vdCBjaGlsZHJlbiktLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNsZWFyX3NjZW5lXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IHRyZWUgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlLXRyZWVcIikgYXMgYW55O1xuICAgICAgICAgICAgICBjb25zdCBjaGlsZHJlbiA9IHRyZWUgJiYgQXJyYXkuaXNBcnJheSh0cmVlLmNoaWxkcmVuKSA/IHRyZWUuY2hpbGRyZW4gOiBbXTtcbiAgICAgICAgICAgICAgY29uc3QgdXVpZHMgPSBjaGlsZHJlbi5tYXAoKGM6IGFueSkgPT4gYyAmJiBjLnV1aWQpLmZpbHRlcihCb29sZWFuKTtcbiAgICAgICAgICAgICAgZm9yIChjb25zdCB1dWlkIG9mIHV1aWRzKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicmVtb3ZlLW5vZGVcIiwgeyB1dWlkIH0pO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IGBTY2VuZSBjbGVhcmVkOyByZW1vdmVkICR7dXVpZHMubGVuZ3RofSAgcm9vdCBjaGlsZCBub2RlKHMpYCwgcmVtb3ZlZDogdXVpZHMubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjbGVhcl9zY2VuZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIENsZWFyIHNlbGVjdGlvbiAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNsZWFyX3NlbGVjdGlvblwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBFZGl0b3IuU2VsZWN0aW9uLmNsZWFyKFwibm9kZVwiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJTZWxlY3Rpb24gY2xlYXJlZFwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjbGVhcl9zZWxlY3Rpb24gZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBDbGVhciBjb25zb2xlIGxvZ3MtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNsZWFyX2NvbnNvbGVcIiB8fCBhY3Rpb24gPT09IFwiY2xlYXJfY29uc29sZV9sb2dzXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLnJlZ2V4ICE9IG51bGwgJiYgU3RyaW5nKHBheWxvYWQucmVnZXgpLnRyaW0oKSAhPT0gXCJcIikge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICBFZGl0b3IuTG9nZ2VyLmNsZWFyKG5ldyBSZWdFeHAoU3RyaW5nKHBheWxvYWQucmVnZXgpKSk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoXykge1xuICAgICAgICAgICAgICAgICAgRWRpdG9yLkxvZ2dlci5jbGVhcigpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBFZGl0b3IuTG9nZ2VyLmNsZWFyKCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJDb25zb2xlIGNsZWFyZWRcIiB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgY2xlYXIgY29uc29sZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFJlZnJlc2ggYXNzZXRzIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicmVmcmVzaF9hc3NldHNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicmVmcmVzaC1hc3NldFwiLCBwYXRoIHx8IFwiL1wiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogcGF0aCA/IGBSZWZyZXNoZWQ6ICR7cGF0aH1gIDogXCJBc3NldCBsaWJyYXJ5IHJlZnJlc2hlZFwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGByZWZyZXNoX2Fzc2V0cyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFJlaW1wb3J0IGFzc2V0IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicmVpbXBvcnRfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgaWYgKCFwYXlsb2FkLnV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicmVpbXBvcnQtYXNzZXRcIiwgU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJBc3NldCByZWltcG9ydGVkXCIgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHJlaW1wb3J0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gQ3JlYXRlIGFzc2V0IGZpbGUgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJjcmVhdGVfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IHBheWxvYWQuY29udGVudCAhPSBudWxsID8gKHR5cGVvZiBwYXlsb2FkLmNvbnRlbnQgPT09IFwic3RyaW5nXCIgPyBwYXlsb2FkLmNvbnRlbnQgOiBKU09OLnN0cmluZ2lmeShwYXlsb2FkLmNvbnRlbnQpKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICghcGF0aCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwYXRoXCIpO1xuICAgICAgICAgICAgICBjb25zdCBkYlVybCA9IHRvQXNzZXREYlVybChwYXRoKTtcbiAgICAgICAgICAgICAgY29uc3Qgb3B0cyA9IHsgb3ZlcndyaXRlOiAhIXBheWxvYWQub3ZlcndyaXRlLCByZW5hbWU6ICEhcGF5bG9hZC5yZW5hbWUgfTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcbiAgICAgICAgICAgICAgICBcImFzc2V0LWRiXCIsIFwiY3JlYXRlLWFzc2V0XCIsIGRiVXJsLCBjb250ZW50LCBvcHRzXG4gICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiQXNzZXQgY3JlYXRlZFwiLCBhc3NldDogcmVzdWx0IH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjcmVhdGVfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBEZWxldGUgYXNzZXQgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJkZWxldGVfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IChwYXlsb2FkLnBhdGggIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnBhdGgpLnRyaW0oKSA6IFwiXCIpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgcmVmID0gdG9Bc3NldERiVXJsSWZQYXRoTGlrZShpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcImRlbGV0ZS1hc3NldFwiLCByZWYpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIkFzc2V0IGRlbGV0ZWRcIiwgYXNzZXQ6IHJlc3VsdCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgZGVsZXRlX2Fzc2V0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gQ29weSBhc3NldCAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNvcHlfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgc3JjID0gcGF5bG9hZC5zcmMgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnNyYykudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgY29uc3QgZGVzdCA9IHBheWxvYWQuZGVzdCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuZGVzdCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgaWYgKCFzcmMgfHwgIWRlc3QpIHRocm93IG5ldyBFcnJvcihcIk1pc3Npbmcgc3JjIG9yIGRlc3RcIik7XG4gICAgICAgICAgICAgIGNvbnN0IG9wdHMgPSB7IG92ZXJ3cml0ZTogISFwYXlsb2FkLm92ZXJ3cml0ZSwgcmVuYW1lOiAhIXBheWxvYWQucmVuYW1lIH07XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXG4gICAgICAgICAgICAgICAgXCJhc3NldC1kYlwiLFxuICAgICAgICAgICAgICAgIFwiY29weS1hc3NldFwiLFxuICAgICAgICAgICAgICAgIHRvQXNzZXREYlVybElmUGF0aExpa2Uoc3JjKSxcbiAgICAgICAgICAgICAgICB0b0Fzc2V0RGJVcmxJZlBhdGhMaWtlKGRlc3QpLFxuICAgICAgICAgICAgICAgIG9wdHMsXG4gICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiQXNzZXQgY29waWVkXCIsIGFzc2V0OiByZXN1bHQgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGNvcHlfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBNb3ZlIGFzc2V0IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwibW92ZV9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBzcmMgPSBwYXlsb2FkLnNyYyAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuc3JjKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBkZXN0ID0gcGF5bG9hZC5kZXN0ICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5kZXN0KS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAoIXNyYyB8fCAhZGVzdCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBzcmMgb3IgZGVzdFwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgb3B0cyA9IHsgb3ZlcndyaXRlOiAhIXBheWxvYWQub3ZlcndyaXRlLCByZW5hbWU6ICEhcGF5bG9hZC5yZW5hbWUgfTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcbiAgICAgICAgICAgICAgICBcImFzc2V0LWRiXCIsXG4gICAgICAgICAgICAgICAgXCJtb3ZlLWFzc2V0XCIsXG4gICAgICAgICAgICAgICAgdG9Bc3NldERiVXJsSWZQYXRoTGlrZShzcmMpLFxuICAgICAgICAgICAgICAgIHRvQXNzZXREYlVybElmUGF0aExpa2UoZGVzdCksXG4gICAgICAgICAgICAgICAgb3B0cyxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJBc3NldCBtb3ZlZFwiLCBhc3NldDogcmVzdWx0IH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBtb3ZlX2Fzc2V0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUXVlcnkgYXNzZXQgaW5mbyAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInF1ZXJ5X2Fzc2V0X2luZm9cIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IChwYXlsb2FkLnBhdGggIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnBhdGgpLnRyaW0oKSA6IFwiXCIpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgcmVmID0gdG9Bc3NldERiVXJsSWZQYXRoTGlrZShpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWluZm9cIiwgcmVmKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgYXNzZXQ6IHJlc3VsdCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnlfYXNzZXRfaW5mbyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIE9wZW4gYXNzZXQgaW4gZWRpdG9yIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwib3Blbl9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBpZiAoIXBheWxvYWQudXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJvcGVuLWFzc2V0XCIsIFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiT3BlbmVkIGluIGVkaXRvclwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBvcGVuX2Fzc2V0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gU2F2ZSBhc3NldCBjb250ZW50IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwic2F2ZV9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBsZXQgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICghaWQgJiYgcGF5bG9hZC5wYXRoICE9IG51bGwpIGlkID0gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQuY29udGVudCA9PT0gdW5kZWZpbmVkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIGNvbnRlbnRcIik7XG4gICAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSB0eXBlb2YgcGF5bG9hZC5jb250ZW50ID09PSBcInN0cmluZ1wiID8gcGF5bG9hZC5jb250ZW50IDogSlNPTi5zdHJpbmdpZnkocGF5bG9hZC5jb250ZW50KTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwic2F2ZS1hc3NldFwiLCBpZCwgY29udGVudCk7XG4gICAgICAgICAgICAgIGxldCBzZXJpYWxpemF0aW9uX3dhcm5pbmc6IHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBjb25zdCBpbmZvID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWluZm9cIiwgaWQpKSBhcyB7XG4gICAgICAgICAgICAgICAgICBwYXRoPzogc3RyaW5nO1xuICAgICAgICAgICAgICAgICAgdXJsPzogc3RyaW5nO1xuICAgICAgICAgICAgICAgIH0gfCBudWxsO1xuICAgICAgICAgICAgICAgIGNvbnN0IHBhdGhTdHIgPSBTdHJpbmcoaW5mbz8ucGF0aCA/PyBpbmZvPy51cmwgPz8gaWQpXG4gICAgICAgICAgICAgICAgICAucmVwbGFjZSgvXFxcXC9nLCBcIi9cIilcbiAgICAgICAgICAgICAgICAgIC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgICAgICAgIGlmIChwYXRoU3RyLmVuZHNXaXRoKFwiLnByZWZhYlwiKSB8fCBwYXRoU3RyLmVuZHNXaXRoKFwiLnNjZW5lXCIpKSB7XG4gICAgICAgICAgICAgICAgICBzZXJpYWxpemF0aW9uX3dhcm5pbmcgPVxuICAgICAgICAgICAgICAgICAgICBcIk1hbnVhbCBKU09OIG9uIC5wcmVmYWIvLnNjZW5lIGNhbiB5aWVsZCBNaXNzaW5nU2NyaXB0IGZvciBjdXN0b20gY29tcG9uZW50cy4gUHJlZmVyIGFkZF9jb21wb25lbnQgKHNjcmlwdCBwYXRoIC8gdXVpZCAvIHVuaXF1ZSBGb28udHMgYmFzZW5hbWUpLCBzZXRfY29tcG9uZW50X3Byb3BlcnR5IC8gcXVlcnlfbm9kZV9pbnNwZWN0b3IsIG9yIGFwcGx5IGNoYW5nZXMgaW4gQ3JlYXRvci5cIjtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgIC8qIG9wdGlvbmFsIGhpbnQgb25seSAqL1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogXCJBc3NldCBzYXZlZFwiLFxuICAgICAgICAgICAgICAgICAgYXNzZXQ6IHJlc3VsdCxcbiAgICAgICAgICAgICAgICAgIC4uLihzZXJpYWxpemF0aW9uX3dhcm5pbmcgPyB7IHNlcmlhbGl6YXRpb25fd2FybmluZyB9IDoge30pLFxuICAgICAgICAgICAgICAgIH0pLFxuICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHNhdmVfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBDbGVhciBhc3NldCBmaWxlIGNvbnRlbnQgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJjbGVhcl9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBsZXQgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICghaWQgJiYgcGF5bG9hZC5wYXRoICE9IG51bGwpIGlkID0gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IHBheWxvYWQuY29udGVudCAhPSBudWxsXG4gICAgICAgICAgICAgICAgPyAodHlwZW9mIHBheWxvYWQuY29udGVudCA9PT0gXCJzdHJpbmdcIiA/IHBheWxvYWQuY29udGVudCA6IEpTT04uc3RyaW5naWZ5KHBheWxvYWQuY29udGVudCkpXG4gICAgICAgICAgICAgICAgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJzYXZlLWFzc2V0XCIsIGlkLCBjb250ZW50KTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJBc3NldCBmaWxlIGNsZWFyZWRcIiwgYXNzZXQ6IHJlc3VsdCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgY2xlYXJfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBRdWVyeSBhc3NldCBkZXBlbmRlbmNpZXMgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9hc3NldF9kZXBlbmRlbmNpZXNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgaWYgKCFwYXlsb2FkLnV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgdHlwZSA9IHBheWxvYWQudHlwZSBhcyBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWRlcGVuZGVuY2llc1wiLCBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKCksIC4uLih0eXBlID8gW3R5cGVdIDogW10pKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgZGVwZW5kZW5jaWVzOiBBcnJheS5pc0FycmF5KHJlc3VsdCkgPyByZXN1bHQgOiBbXSB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnkgZGVwZW5kZW5jaWVzIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUXVlcnkgYXNzZXQgdXNlcnMgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9hc3NldF91c2Vyc1wiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBpZiAoIXBheWxvYWQudXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBjb25zdCB0eXBlID0gcGF5bG9hZC50eXBlIGFzIHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtdXNlcnNcIiwgU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpLCAuLi4odHlwZSA/IFt0eXBlXSA6IFtdKSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHVzZXJzOiBBcnJheS5pc0FycmF5KHJlc3VsdCkgPyByZXN1bHQgOiBbXSB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnkgdXNlcnMgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBVbmRvIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwidW5kb1wiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJ1bmRvXCIpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIlVuZG9uZVwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGB1bmRvIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUmVkbyAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInJlZG9cIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicmVkb1wiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJSZWRvbmVcIiB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcmVkbyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIEluc3RhbnRpYXRlIHByZWZhYiAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImluc3RhbnRpYXRlX3ByZWZhYlwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBwYXJlbnQgPSBwYXlsb2FkLnBhcmVudCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGFyZW50KS50cmltKCkgOiB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGNvbnN0IHByZWZhYlV1aWQgPSBhd2FpdCByZXNvbHZlUHJlZmFiQXNzZXRJbnB1dChwYXlsb2FkKTtcbiAgICAgICAgICAgICAgYXdhaXQgYXNzZXJ0TG9va3NMaWtlUHJlZmFiQXNzZXQocHJlZmFiVXVpZCk7XG5cbiAgICAgICAgICAgICAgY29uc3QgeyBub2RlVXVpZCwgc3RyYXRlZ3kgfSA9IGF3YWl0IGluc3RhbnRpYXRlUHJlZmFiUm9vdE5vZGUocHJlZmFiVXVpZCwgcGFyZW50KTtcblxuICAgICAgICAgICAgICBsZXQgbGlua2VkT2sgPSBub2RlRHVtcExvb2tzUHJlZmFiTGlua2VkKFxuICAgICAgICAgICAgICAgIChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSkgYXMgYW55LFxuICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICBpZiAoIWxpbmtlZE9rKSB7XG4gICAgICAgICAgICAgICAgbGlua2VkT2sgPSBhd2FpdCB0cnlTZXROb2RlUHJlZmFiSW5mbyhub2RlVXVpZCwgcHJlZmFiVXVpZCk7XG4gICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICBjb25zdCBub2RlTmFtZSA9IHBheWxvYWQubmFtZSAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQubmFtZSkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgaWYgKG5vZGVOYW1lKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHtcbiAgICAgICAgICAgICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICAgICAgICAgICAgcGF0aDogXCJuYW1lXCIsXG4gICAgICAgICAgICAgICAgICBkdW1wOiB7IHR5cGU6IFwic3RyaW5nXCIsIHZhbHVlOiBub2RlTmFtZSB9LFxuICAgICAgICAgICAgICAgICAgcmVjb3JkOiB0cnVlLFxuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgY29uc3QgcG9zID0gcGF5bG9hZC5wb3NpdGlvbiA/PyBwYXlsb2FkLndvcmxkUG9zaXRpb247XG4gICAgICAgICAgICAgIGlmIChwb3MgJiYgdHlwZW9mIHBvcyA9PT0gXCJvYmplY3RcIiAmJiBcInhcIiBpbiBwb3MgJiYgXCJ5XCIgaW4gcG9zKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgcHYgPSBwb3MgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gICAgICAgICAgICAgICAgY29uc3QgeiA9IHR5cGVvZiBwdi56ID09PSBcIm51bWJlclwiID8gcHYueiA6IDA7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHtcbiAgICAgICAgICAgICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICAgICAgICAgICAgcGF0aDogXCJwb3NpdGlvblwiLFxuICAgICAgICAgICAgICAgICAgZHVtcDoge1xuICAgICAgICAgICAgICAgICAgICB0eXBlOiBcImNjLlZlYzNcIixcbiAgICAgICAgICAgICAgICAgICAgdmFsdWU6IHsgeDogTnVtYmVyKHB2LngpIHx8IDAsIHk6IE51bWJlcihwdi55KSB8fCAwLCB6IH0sXG4gICAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgICAgcmVjb3JkOiB0cnVlLFxuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgdXVpZDogbm9kZVV1aWQsXG4gICAgICAgICAgICAgICAgICBwcmVmYWJVdWlkLFxuICAgICAgICAgICAgICAgICAgaW5zdGFudGlhdGVfc3RyYXRlZ3k6IHN0cmF0ZWd5LFxuICAgICAgICAgICAgICAgICAgcHJlZmFiX2xpbmtfb2s6IGxpbmtlZE9rLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogbGlua2VkT2tcbiAgICAgICAgICAgICAgICAgICAgPyBcIlByZWZhYiBpbnN0YW50aWF0ZWRcIlxuICAgICAgICAgICAgICAgICAgICA6IFwiUHJlZmFiIHJvb3Qgbm9kZSBjcmVhdGVkIGJ1dCBwcmVmYWIgbGluayB3YXMgbm90IHZlcmlmaWVkOyB1c2UgcXVlcnlfbm9kZV9pbnNwZWN0b3Igb24gdGhlIG5ldyB1dWlkXCIsXG4gICAgICAgICAgICAgICAgICAuLi4obGlua2VkT2tcbiAgICAgICAgICAgICAgICAgICAgPyB7fVxuICAgICAgICAgICAgICAgICAgICA6IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHdhcm5pbmc6XG4gICAgICAgICAgICAgICAgICAgICAgICAgIFwiSWYgdGhlIGhpZXJhcmNoeSBpcyBlbXB0eSwgeW91ciBDcmVhdG9yIHZlcnNpb24gbWF5IG5lZWQgYSBkaWZmZXJlbnQgY3JlYXRlLW5vZGUgQVBJOyB0cnkgZHJhZ2dpbmcgdGhlIHByZWZhYiBvbmNlIGluIHRoZSBlZGl0b3IgdG8gY29uZmlybSBpdCB3b3Jrcy5cIixcbiAgICAgICAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBpbnN0YW50aWF0ZV9wcmVmYWIgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWAsIDIwMCwge1xuICAgICAgICAgICAgICAgIGFjdGlvbjogXCJpbnN0YW50aWF0ZV9wcmVmYWJcIixcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgIGhpbnQ6IFwiUGFzcyBwcmVmYWJVdWlkIG9yIHByZWZhYlBhdGggKGFzc2V0cy8uLi4vWC5wcmVmYWIpLiBQYXJlbnQgbXVzdCBiZSBhIHZhbGlkIG5vZGUgdXVpZCBvciBvbWl0IGZvciByb290LlwiLFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gQnVpbGQgcHJvamVjdCAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImJ1aWxkX3Byb2plY3RcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcGxhdGZvcm0gPSBwYXlsb2FkLnBsYXRmb3JtIHx8IFwid2ViLW1vYmlsZVwiO1xuICAgICAgICAgICAgICBFZGl0b3IuTWVzc2FnZS5zZW5kKFwiYnVpbGRlclwiLCBcImJ1aWxkXCIsIHsgcGxhdGZvcm0gfSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IGBCdWlsZCB0cmlnZ2VyZWQgZm9yICR7cGxhdGZvcm19OyBjaGVjayBnZXRfY29uc29sZV9sb2dzIGZvciBwcm9ncmVzc2AgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGJ1aWxkX3Byb2plY3QgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBMaXN0IHByZWZhYiBhc3NldHMgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9wcmVmYWJzXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG9wdGlvbnM6IFJlY29yZDxzdHJpbmcsIHVua25vd24+ID0geyBleHRuYW1lOiBbXCIucHJlZmFiXCJdIH07XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLnBhdHRlcm4gIT0gbnVsbCAmJiBTdHJpbmcocGF5bG9hZC5wYXR0ZXJuKS50cmltKCkpIHtcbiAgICAgICAgICAgICAgICBvcHRpb25zLnBhdHRlcm4gPSBTdHJpbmcocGF5bG9hZC5wYXR0ZXJuKS50cmltKCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgbGV0IGxpc3QgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXRzXCIsIG9wdGlvbnMpKSBhcyB1bmtub3duW107XG4gICAgICAgICAgICAgIGlmICghQXJyYXkuaXNBcnJheShsaXN0KSkgbGlzdCA9IFtdO1xuICAgICAgICAgICAgICBjb25zdCBsaW0gPVxuICAgICAgICAgICAgICAgIHR5cGVvZiBwYXlsb2FkLmxpbWl0ID09PSBcIm51bWJlclwiICYmIHBheWxvYWQubGltaXQgPiAwID8gTWF0aC5taW4oMjAwMCwgTWF0aC5mbG9vcihwYXlsb2FkLmxpbWl0KSkgOiB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGlmIChsaW0gIT09IHVuZGVmaW5lZCkgbGlzdCA9IGxpc3Quc2xpY2UoMCwgbGltKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgcHJlZmFiczogbGlzdCwgY291bnQ6IGxpc3QubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBxdWVyeV9wcmVmYWJzIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUmVhZCBvbmUgcHJlZmFiIGFzc2V0IChtZXRhZGF0YSArIG9wdGlvbmFsIGRlcHMvdXNlcnMpIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicXVlcnlfcHJlZmFiXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IHJlZiA9IHJlc29sdmVQcmVmYWJSZWZQYXlsb2FkKHBheWxvYWQpO1xuICAgICAgICAgICAgICBjb25zdCB7IHV1aWQsIGluZm8gfSA9IGF3YWl0IHF1ZXJ5UHJlZmFiQXNzZXRTdHJpY3QocmVmKTtcbiAgICAgICAgICAgICAgY29uc3Qgb3V0OiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiA9IHsgdXVpZCwgYXNzZXQ6IGluZm8gfTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQuaW5jbHVkZV9kZXBlbmRlbmNpZXMgPT09IHRydWUpIHtcbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgb3V0LmRlcGVuZGVuY2llcyA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXG4gICAgICAgICAgICAgICAgICAgIFwiYXNzZXQtZGJcIixcbiAgICAgICAgICAgICAgICAgICAgXCJxdWVyeS1hc3NldC1kZXBlbmRlbmNpZXNcIixcbiAgICAgICAgICAgICAgICAgICAgdXVpZCxcbiAgICAgICAgICAgICAgICAgICAgcGF5bG9hZC5kZXBfdHlwZSAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuZGVwX3R5cGUpLnRyaW0oKSA6IFwiYXNzZXRcIixcbiAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgICBvdXQuZGVwZW5kZW5jaWVzID0gdW5kZWZpbmVkO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBpZiAocGF5bG9hZC5pbmNsdWRlX3VzZXJzID09PSB0cnVlKSB7XG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgIG91dC51c2VycyA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXG4gICAgICAgICAgICAgICAgICAgIFwiYXNzZXQtZGJcIixcbiAgICAgICAgICAgICAgICAgICAgXCJxdWVyeS1hc3NldC11c2Vyc1wiLFxuICAgICAgICAgICAgICAgICAgICB1dWlkLFxuICAgICAgICAgICAgICAgICAgICBwYXlsb2FkLnVzZXJzX3R5cGUgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnVzZXJzX3R5cGUpLnRyaW0oKSA6IFwiYXNzZXRcIixcbiAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgICBvdXQudXNlcnMgPSB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIC4uLm91dCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnlfcHJlZmFiIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gVXBkYXRlIGV4aXN0aW5nIHByZWZhYiBmcm9tIHNjZW5lIG5vZGUgKG92ZXJ3cml0ZSBzZXJpYWxpemVkIHByZWZhYikgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJ1cGRhdGVfcHJlZmFiXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID1cbiAgICAgICAgICAgICAgICBwYXlsb2FkLnV1aWQgIT0gbnVsbFxuICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKClcbiAgICAgICAgICAgICAgICAgIDogcGF5bG9hZC5ub2RlVXVpZCAhPSBudWxsXG4gICAgICAgICAgICAgICAgICAgID8gU3RyaW5nKHBheWxvYWQubm9kZVV1aWQpLnRyaW0oKVxuICAgICAgICAgICAgICAgICAgICA6IHBheWxvYWQubm9kZV91dWlkICE9IG51bGxcbiAgICAgICAgICAgICAgICAgICAgICA/IFN0cmluZyhwYXlsb2FkLm5vZGVfdXVpZCkudHJpbSgpXG4gICAgICAgICAgICAgICAgICAgICAgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHNvdXJjZSBub2RlOiBwYXNzIHV1aWQgb3Igbm9kZVV1aWQgKGZyb20gcXVlcnlfdHJlZSlcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHRhcmdldFJlZiA9IHJlc29sdmVQcmVmYWJUYXJnZXRGb3JVcGRhdGUocGF5bG9hZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHsgaW5mbyB9ID0gYXdhaXQgcXVlcnlQcmVmYWJBc3NldFN0cmljdCh0YXJnZXRSZWYpO1xuICAgICAgICAgICAgICBjb25zdCBkYlVybCA9IHByZWZhYkRiVXJsRnJvbUFzc2V0SW5mbyhpbmZvLCB0YXJnZXRSZWYpO1xuICAgICAgICAgICAgICBjb25zdCB7IGRiVXJsOiBzYXZlZFVybCwgYXNzZXRJbmZvIH0gPSBhd2FpdCBjcmVhdGVQcmVmYWJGcm9tTm9kZUNvcmUobm9kZVV1aWQsIGRiVXJsKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKFxuICAgICAgICAgICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICAgIHN0YXR1czogXCJzdWNjZXNzXCIsXG4gICAgICAgICAgICAgICAgICBtZXNzYWdlOiBgUHJlZmFiIHVwZGF0ZWQgZnJvbSBub2RlOiAke3NhdmVkVXJsfWAsXG4gICAgICAgICAgICAgICAgICBwYXRoOiBzYXZlZFVybCxcbiAgICAgICAgICAgICAgICAgIGFzc2V0OiBhc3NldEluZm8sXG4gICAgICAgICAgICAgICAgICBoaW50OiBcIkNhbGwgc2F2ZV9wcm9qZWN0IGlmIHRoZSBlZGl0ZWQgc2NlbmUgc2hvdWxkIGJlIHBlcnNpc3RlZC5cIixcbiAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGB1cGRhdGVfcHJlZmFiIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLCAyMDAsIHtcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwidXBkYXRlX3ByZWZhYlwiLFxuICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgaGludDogXCJUYXJnZXQgbXVzdCBiZSBhbiBleGlzdGluZyAucHJlZmFiICh1dWlkIG9yIHBhdGgpLiBOb2RlIG11c3QgYmUgdGhlIGhpZXJhcmNoeSBzdWJ0cmVlIHJvb3QgdG8gc2VyaWFsaXplLlwiLFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gRGVsZXRlIHByZWZhYiBhc3NldCAodmFsaWRhdGVkIHR5cGUpIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiZGVsZXRlX3ByZWZhYlwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCByZWYgPSByZXNvbHZlUHJlZmFiUmVmUGF5bG9hZChwYXlsb2FkKTtcbiAgICAgICAgICAgICAgY29uc3QgeyB1dWlkIH0gPSBhd2FpdCBxdWVyeVByZWZhYkFzc2V0U3RyaWN0KHJlZik7XG4gICAgICAgICAgICAgIGNvbnN0IGRlbFJlZiA9IHRvQXNzZXREYlVybElmUGF0aExpa2UodXVpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcImRlbGV0ZS1hc3NldFwiLCBkZWxSZWYpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIlByZWZhYiBkZWxldGVkXCIsIHV1aWQsIGFzc2V0OiByZXN1bHQgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGRlbGV0ZV9wcmVmYWIgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBDcmVhdGUgcHJlZmFiIGZyb20gbm9kZSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNyZWF0ZV9wcmVmYWJcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPVxuICAgICAgICAgICAgICAgIHBheWxvYWQudXVpZCAhPSBudWxsXG4gICAgICAgICAgICAgICAgICA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKVxuICAgICAgICAgICAgICAgICAgOiBwYXlsb2FkLm5vZGVVdWlkICE9IG51bGxcbiAgICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC5ub2RlVXVpZCkudHJpbSgpXG4gICAgICAgICAgICAgICAgICAgIDogcGF5bG9hZC5ub2RlX3V1aWQgIT0gbnVsbFxuICAgICAgICAgICAgICAgICAgICAgID8gU3RyaW5nKHBheWxvYWQubm9kZV91dWlkKS50cmltKClcbiAgICAgICAgICAgICAgICAgICAgICA6IFwiXCI7XG4gICAgICAgICAgICAgIGxldCBzYXZlUGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcblxuICAgICAgICAgICAgICBpZiAoIXNhdmVQYXRoKSB7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwYXRoXCIpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmICghbm9kZVV1aWQpIHtcbiAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHNvdXJjZSBub2RlOiBwYXNzIHV1aWQgb3Igbm9kZVV1aWQgKGZyb20gcXVlcnlfdHJlZSAvIHF1ZXJ5X25vZGUpXCIpO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgY29uc3QgeyBkYlVybCwgYXNzZXRJbmZvIH0gPSBhd2FpdCBjcmVhdGVQcmVmYWJGcm9tTm9kZUNvcmUobm9kZVV1aWQsIHNhdmVQYXRoKTtcblxuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoXG4gICAgICAgICAgICAgICAgSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGBQcmVmYWIgY3JlYXRlZDogJHtkYlVybH1gLFxuICAgICAgICAgICAgICAgICAgcGF0aDogZGJVcmwsXG4gICAgICAgICAgICAgICAgICBhc3NldDogYXNzZXRJbmZvLFxuICAgICAgICAgICAgICAgICAgaGludDogXCJDYWxsIHNhdmVfcHJvamVjdCBzbyB0aGUgc2NlbmUgYW5kIG5ldyAucHJlZmFiIHN0YXkgb24gZGlzay5cIixcbiAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjcmVhdGVfcHJlZmFiIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLCAyMDAsIHtcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwiY3JlYXRlX3ByZWZhYlwiLFxuICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgaGludDogXCJVc2UgYSBzY2VuZSBub2RlIHV1aWQgKHF1ZXJ5X3RyZWUpLiBQYXRoIG11c3QgYmUgdW5kZXIgYXNzZXRzLywgZS5nLiBhc3NldHMvcHJlZmFicy9NeS5wcmVmYWIgKHNhdmVkIGFzIGRiOi8v4oCmKS5cIixcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIDJEIHNwcml0ZSBmcmFtZSBhbmltYXRpb24gKC5hbmltKSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNyZWF0ZV9zcHJpdGVfZnJhbWVfYW5pbWF0aW9uXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IGZyYW1lc1JhdyA9IHBheWxvYWQuZnJhbWVzO1xuICAgICAgICAgICAgICBpZiAoIUFycmF5LmlzQXJyYXkoZnJhbWVzUmF3KSB8fCBmcmFtZXNSYXcubGVuZ3RoID09PSAwKSB7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBvciBlbXB0eSBmcmFtZXMgYXJyYXkgKHBhdGhzIG9yIFNwcml0ZUZyYW1lIHV1aWRzKVwiKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBsZXQgb3V0UGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgaWYgKCFvdXRQYXRoKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHBhdGggZm9yIC5hbmltIGFzc2V0IChlLmcuIGFzc2V0cy9hbmltYXRpb25zL3J1bi5hbmltKVwiKTtcbiAgICAgICAgICAgICAgb3V0UGF0aCA9IG91dFBhdGgucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gICAgICAgICAgICAgIGlmICghb3V0UGF0aC5lbmRzV2l0aChcIi5hbmltXCIpKSBvdXRQYXRoICs9IFwiLmFuaW1cIjtcblxuICAgICAgICAgICAgICBjb25zdCBmcHMgPVxuICAgICAgICAgICAgICAgIHR5cGVvZiBwYXlsb2FkLmZwcyA9PT0gXCJudW1iZXJcIiAmJiBOdW1iZXIuaXNGaW5pdGUocGF5bG9hZC5mcHMpXG4gICAgICAgICAgICAgICAgICA/IE1hdGgubWluKDEyMCwgTWF0aC5tYXgoMC4xLCBwYXlsb2FkLmZwcykpXG4gICAgICAgICAgICAgICAgICA6IDEyO1xuICAgICAgICAgICAgICBjb25zdCB3cmFwTW9kZSA9IHBheWxvYWQud3JhcE1vZGUgPT09IFwibm9ybWFsXCIgPyBcIm5vcm1hbFwiIDogXCJsb29wXCI7XG4gICAgICAgICAgICAgIGNvbnN0IHNwcml0ZU5vZGVQYXRoID1cbiAgICAgICAgICAgICAgICBwYXlsb2FkLnNwcml0ZU5vZGVQYXRoICE9IG51bGxcbiAgICAgICAgICAgICAgICAgID8gU3RyaW5nKHBheWxvYWQuc3ByaXRlTm9kZVBhdGgpLnRyaW0oKVxuICAgICAgICAgICAgICAgICAgOiBwYXlsb2FkLnNwcml0ZUNoaWxkUGF0aCAhPSBudWxsXG4gICAgICAgICAgICAgICAgICAgID8gU3RyaW5nKHBheWxvYWQuc3ByaXRlQ2hpbGRQYXRoKS50cmltKClcbiAgICAgICAgICAgICAgICAgICAgOiBcIlwiO1xuXG4gICAgICAgICAgICAgIGNvbnN0IGNsaXBOYW1lID1cbiAgICAgICAgICAgICAgICBwYXlsb2FkLmNsaXBOYW1lICE9IG51bGwgJiYgU3RyaW5nKHBheWxvYWQuY2xpcE5hbWUpLnRyaW0oKVxuICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC5jbGlwTmFtZSkudHJpbSgpXG4gICAgICAgICAgICAgICAgICA6IG91dFBhdGgucmVwbGFjZSgvXi4qXFwvLywgXCJcIikucmVwbGFjZSgvXFwuYW5pbSQvaSwgXCJcIikgfHwgXCJzcHJpdGVfYW5pbVwiO1xuXG4gICAgICAgICAgICAgIGNvbnN0IGZyYW1lVXVpZHM6IHN0cmluZ1tdID0gW107XG4gICAgICAgICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgZnJhbWVzUmF3Lmxlbmd0aDsgaSsrKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgZW50cnkgPSBmcmFtZXNSYXdbaV07XG4gICAgICAgICAgICAgICAgY29uc3QgcyA9IGVudHJ5ICE9IG51bGwgPyBTdHJpbmcoZW50cnkpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgICAgaWYgKCFzKSB0aHJvdyBuZXcgRXJyb3IoYGZyYW1lc1ske2l9XSBpcyBlbXB0eWApO1xuICAgICAgICAgICAgICAgIGlmIChzLmluY2x1ZGVzKFwiL1wiKSB8fCBzLnN0YXJ0c1dpdGgoXCJhc3NldHMvXCIpIHx8IHMuc3RhcnRzV2l0aChcImRiOi8vXCIpKSB7XG4gICAgICAgICAgICAgICAgICBmcmFtZVV1aWRzLnB1c2goXG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IHJlc29sdmVBc3NldFBhdGhUb1V1aWQocywgeyBhc3NldFR5cGU6IFwiY2MuU3ByaXRlRnJhbWVcIiB9KSxcbiAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgIGZyYW1lVXVpZHMucHVzaChzLmluY2x1ZGVzKFwiQFwiKSA/IHMgOiBhd2FpdCByZXNvbHZlU3ByaXRlRnJhbWVVdWlkKHMpKTtcbiAgICAgICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgICAgICBmcmFtZVV1aWRzLnB1c2gocyk7XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgY29uc3QgYW5pbUpzb24gPSBidWlsZFNwcml0ZUZyYW1lQW5pbWF0aW9uQ2xpcEpzb24oe1xuICAgICAgICAgICAgICAgIGNsaXBOYW1lLFxuICAgICAgICAgICAgICAgIGZyYW1lVXVpZHMsXG4gICAgICAgICAgICAgICAgZnBzLFxuICAgICAgICAgICAgICAgIHdyYXBNb2RlLFxuICAgICAgICAgICAgICAgIHNwcml0ZU5vZGVQYXRoOiBzcHJpdGVOb2RlUGF0aCB8fCB1bmRlZmluZWQsXG4gICAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICAgIGNvbnN0IGRiVXJsID0gdG9Bc3NldERiVXJsKG91dFBhdGgpO1xuICAgICAgICAgICAgICBjb25zdCBvcHRzID0geyBvdmVyd3JpdGU6ICEhcGF5bG9hZC5vdmVyd3JpdGUsIHJlbmFtZTogISFwYXlsb2FkLnJlbmFtZSB9O1xuICAgICAgICAgICAgICBjb25zdCBjcmVhdGVkID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcbiAgICAgICAgICAgICAgICBcImFzc2V0LWRiXCIsXG4gICAgICAgICAgICAgICAgXCJjcmVhdGUtYXNzZXRcIixcbiAgICAgICAgICAgICAgICBkYlVybCxcbiAgICAgICAgICAgICAgICBhbmltSnNvbixcbiAgICAgICAgICAgICAgICBvcHRzLFxuICAgICAgICAgICAgICApO1xuXG4gICAgICAgICAgICAgIGNvbnN0IGNsaXBVdWlkID1cbiAgICAgICAgICAgICAgICAoY3JlYXRlZCBhcyBhbnkpPy51dWlkID8/XG4gICAgICAgICAgICAgICAgKGNyZWF0ZWQgYXMgYW55KT8udmFsdWU/LnV1aWQgPz9cbiAgICAgICAgICAgICAgICAodHlwZW9mIGNyZWF0ZWQgPT09IFwic3RyaW5nXCIgPyBjcmVhdGVkIDogdW5kZWZpbmVkKTtcblxuICAgICAgICAgICAgICBpZiAoY2xpcFV1aWQpIHtcbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicmVpbXBvcnQtYXNzZXRcIiwgU3RyaW5nKGNsaXBVdWlkKS50cmltKCkpO1xuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKF8pIHtcbiAgICAgICAgICAgICAgICAgIC8qIHJlaW1wb3J0IGlzIGJlc3QtZWZmb3J0OyBjbGlwIG1heSBzdGlsbCBwYXJzZSBvbiByZWZyZXNoICovXG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBjb25zdCBmb2xkZXIgPSBkYlVybC5yZXBsYWNlKC9cXC9bXi9dKyQvLCBcIlwiKTtcbiAgICAgICAgICAgICAgICBpZiAoZm9sZGVyLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSAmJiBmb2xkZXIubGVuZ3RoID4gXCJkYjovL3hcIi5sZW5ndGgpIHtcbiAgICAgICAgICAgICAgICAgIGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInJlZnJlc2gtYXNzZXRcIiwgZm9sZGVyKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH0gY2F0Y2ggKF8pIHt9XG5cbiAgICAgICAgICAgICAgY29uc3Qgd2lyZVV1aWQgPVxuICAgICAgICAgICAgICAgIHBheWxvYWQubm9kZVV1aWQgIT0gbnVsbFxuICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC5ub2RlVXVpZCkudHJpbSgpXG4gICAgICAgICAgICAgICAgICA6IHBheWxvYWQudXVpZCAhPSBudWxsXG4gICAgICAgICAgICAgICAgICAgID8gU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpXG4gICAgICAgICAgICAgICAgICAgIDogXCJcIjtcbiAgICAgICAgICAgICAgbGV0IHdpcmVSZXN1bHQ6IHsgb2s6IGJvb2xlYW47IG1lc3NhZ2U6IHN0cmluZyB9IHwgdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBpZiAod2lyZVV1aWQgJiYgY2xpcFV1aWQpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBwbGF5T24gPSBwYXlsb2FkLnBsYXlPbkxvYWQgIT09IGZhbHNlO1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBzQXJyYXkgPSAoZDogYW55KTogYW55W10gPT4ge1xuICAgICAgICAgICAgICAgICAgbGV0IGNvbXBzID0gZD8uX19jb21wc19fO1xuICAgICAgICAgICAgICAgICAgaWYgKCFjb21wcykgcmV0dXJuIFtdO1xuICAgICAgICAgICAgICAgICAgaWYgKEFycmF5LmlzQXJyYXkoY29tcHMpKSByZXR1cm4gY29tcHM7XG4gICAgICAgICAgICAgICAgICByZXR1cm4gT2JqZWN0LmtleXMoY29tcHMpXG4gICAgICAgICAgICAgICAgICAgIC5maWx0ZXIoKGspID0+IC9eXFxkKyQvLnRlc3QoaykpXG4gICAgICAgICAgICAgICAgICAgIC5tYXAoKGspID0+IHBhcnNlSW50KGssIDEwKSlcbiAgICAgICAgICAgICAgICAgICAgLnNvcnQoKGEsIGIpID0+IGEgLSBiKVxuICAgICAgICAgICAgICAgICAgICAubWFwKChrKSA9PiAoY29tcHMgYXMgYW55KVtTdHJpbmcoayldKTtcbiAgICAgICAgICAgICAgICB9O1xuICAgICAgICAgICAgICAgIGxldCBkdW1wID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgd2lyZVV1aWQpKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgbGV0IGNvbXBzID0gY29tcHNBcnJheShkdW1wKTtcbiAgICAgICAgICAgICAgICBsZXQgYW5pbUlkeCA9IGNvbXBzLmZpbmRJbmRleCgoYykgPT4gZ2V0Q29tcFR5cGUoYykgPT09IFwiY2MuQW5pbWF0aW9uXCIpO1xuICAgICAgICAgICAgICAgIGlmIChhbmltSWR4IDwgMCkge1xuICAgICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwiY3JlYXRlLWNvbXBvbmVudFwiLCB7XG4gICAgICAgICAgICAgICAgICAgIHV1aWQ6IHdpcmVVdWlkLFxuICAgICAgICAgICAgICAgICAgICBjb21wb25lbnQ6IFwiY2MuQW5pbWF0aW9uXCIsXG4gICAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgICAgIGR1bXAgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCB3aXJlVXVpZCkpIGFzIGFueTtcbiAgICAgICAgICAgICAgICAgIGNvbXBzID0gY29tcHNBcnJheShkdW1wKTtcbiAgICAgICAgICAgICAgICAgIGFuaW1JZHggPSBjb21wcy5maW5kSW5kZXgoKGMpID0+IGdldENvbXBUeXBlKGMpID09PSBcImNjLkFuaW1hdGlvblwiKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgaWYgKGFuaW1JZHggPCAwKSB7XG4gICAgICAgICAgICAgICAgICB3aXJlUmVzdWx0ID0geyBvazogZmFsc2UsIG1lc3NhZ2U6IFwiY2MuQW5pbWF0aW9uIG1pc3NpbmcgYWZ0ZXIgY3JlYXRlLWNvbXBvbmVudFwiIH07XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IGNsaXBEdW1wID0ge1xuICAgICAgICAgICAgICAgICAgICB0eXBlOiBcImNjLkFuaW1hdGlvbkNsaXBcIixcbiAgICAgICAgICAgICAgICAgICAgdmFsdWU6IHsgdXVpZDogY2xpcFV1aWQsIF9fdXVpZF9fOiBjbGlwVXVpZCB9LFxuICAgICAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHBhdGhzVHJ5ID0gW1xuICAgICAgICAgICAgICAgICAgICBgY29tcG9uZW50cy8ke2FuaW1JZHh9L19fdmFsdWVfXy9kZWZhdWx0Q2xpcGAsXG4gICAgICAgICAgICAgICAgICAgIGBfX2NvbXBzX18uJHthbmltSWR4fS52YWx1ZS5kZWZhdWx0Q2xpcGAsXG4gICAgICAgICAgICAgICAgICAgIGBfX2NvbXBzX18uJHthbmltSWR4fS5kZWZhdWx0Q2xpcGAsXG4gICAgICAgICAgICAgICAgICBdO1xuICAgICAgICAgICAgICAgICAgbGV0IHNldE9rID0gZmFsc2U7XG4gICAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IHB0aCBvZiBwYXRoc1RyeSkge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCBvayA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7XG4gICAgICAgICAgICAgICAgICAgICAgdXVpZDogd2lyZVV1aWQsXG4gICAgICAgICAgICAgICAgICAgICAgcGF0aDogcHRoLFxuICAgICAgICAgICAgICAgICAgICAgIGR1bXA6IGNsaXBEdW1wIGFzIGFueSxcbiAgICAgICAgICAgICAgICAgICAgICByZWNvcmQ6IHRydWUsXG4gICAgICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICAgICAgICBpZiAob2sgPT09IHRydWUpIHtcbiAgICAgICAgICAgICAgICAgICAgICBzZXRPayA9IHRydWU7XG4gICAgICAgICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgIGlmICghc2V0T2spIHtcbiAgICAgICAgICAgICAgICAgICAgd2lyZVJlc3VsdCA9IHsgb2s6IGZhbHNlLCBtZXNzYWdlOiBcIkNvdWxkIG5vdCBzZXQgQW5pbWF0aW9uLmRlZmF1bHRDbGlwXCIgfTtcbiAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIGlmIChwbGF5T24pIHtcbiAgICAgICAgICAgICAgICAgICAgICBmb3IgKGNvbnN0IHB0aCBvZiBbXG4gICAgICAgICAgICAgICAgICAgICAgICBgY29tcG9uZW50cy8ke2FuaW1JZHh9L19fdmFsdWVfXy9wbGF5T25Mb2FkYCxcbiAgICAgICAgICAgICAgICAgICAgICAgIGBfX2NvbXBzX18uJHthbmltSWR4fS52YWx1ZS5wbGF5T25Mb2FkYCxcbiAgICAgICAgICAgICAgICAgICAgICBdKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzZXQtcHJvcGVydHlcIiwge1xuICAgICAgICAgICAgICAgICAgICAgICAgICB1dWlkOiB3aXJlVXVpZCxcbiAgICAgICAgICAgICAgICAgICAgICAgICAgcGF0aDogcHRoLFxuICAgICAgICAgICAgICAgICAgICAgICAgICBkdW1wOiB7IHR5cGU6IFwiY2MuQm9vbGVhblwiLCB2YWx1ZTogdHJ1ZSB9LFxuICAgICAgICAgICAgICAgICAgICAgICAgICByZWNvcmQ6IHRydWUsXG4gICAgICAgICAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZCh3aXJlVXVpZCk7XG4gICAgICAgICAgICAgICAgICAgIHdpcmVSZXN1bHQgPSB7IG9rOiB0cnVlLCBtZXNzYWdlOiBcIkFuaW1hdGlvbi5kZWZhdWx0Q2xpcCBzZXRcIiB9O1xuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogYFNwcml0ZSBmcmFtZSBhbmltYXRpb24gd3JpdHRlbiB0byAke2RiVXJsfWAsXG4gICAgICAgICAgICAgICAgICBwYXRoOiBkYlVybCxcbiAgICAgICAgICAgICAgICAgIGNsaXBfdXVpZDogY2xpcFV1aWQsXG4gICAgICAgICAgICAgICAgICBmcmFtZXM6IGZyYW1lVXVpZHMubGVuZ3RoLFxuICAgICAgICAgICAgICAgICAgZnBzLFxuICAgICAgICAgICAgICAgICAgd3JhcE1vZGUsXG4gICAgICAgICAgICAgICAgICAuLi4od2lyZVJlc3VsdCA/IHsgd2lyZTogd2lyZVJlc3VsdCB9IDoge30pLFxuICAgICAgICAgICAgICAgICAgaGludDpcbiAgICAgICAgICAgICAgICAgICAgXCJOb2RlIG11c3QgaGF2ZSBjYy5TcHJpdGUgKHNhbWUgbm9kZSBvciBzcHJpdGVOb2RlUGF0aCkuIElmIHdpcmUgZmFpbGVkLCBhZGQgY2MuQW5pbWF0aW9uIGFuZCBhc3NpZ24gZGVmYXVsdENsaXAgbWFudWFsbHkuIENhbGwgc2F2ZV9wcm9qZWN0IHRvIHBlcnNpc3QuXCIsXG4gICAgICAgICAgICAgICAgfSksXG4gICAgICAgICAgICAgICk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgY3JlYXRlX3Nwcml0ZV9mcmFtZV9hbmltYXRpb24gZmFpbGVkOiAke2Vyci5tZXNzYWdlfWAsIDIwMCwge1xuICAgICAgICAgICAgICAgIGFjdGlvbjogXCJjcmVhdGVfc3ByaXRlX2ZyYW1lX2FuaW1hdGlvblwiLFxuICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgaGludDogXCJmcmFtZXM6IHByb2plY3QgcGF0aHMgdG8gaW1hZ2VzL1Nwcml0ZUZyYW1lcyBvciBTcHJpdGVGcmFtZSB1dWlkczsgcGF0aDogYXNzZXRzLy4uLi9uYW1lLmFuaW07IG9wdGlvbmFsIG5vZGVVdWlkICsgc2FtZSBub2RlIGFzIFNwcml0ZSBmb3IgYXV0byBBbmltYXRpb24uZGVmYXVsdENsaXAuXCIsXG4gICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBVbmtub3duIGFjdGlvbjogJHthY3Rpb259YCwgNDA0KTtcbiAgfSBjYXRjaCAoZSkge1xuICAgIHNlbmRFcnJvclJlcyhyZXMsIFwiSW52YWxpZCBKU09OIG9yIHJlcXVlc3QgaGFuZGxpbmcgZXJyb3JcIiwgNDAwKTtcbiAgfVxufVxuIl19