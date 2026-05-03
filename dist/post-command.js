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
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0, _1, _2, _3, _4, _5, _6, _7, _8, _9, _10, _11, _12, _13, _14, _15, _16, _17, _18, _19, _20, _21, _22, _23, _24;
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
                await Editor.Message.request("scene", "create-component", {
                    uuid: nodeUuid,
                    component: compName,
                });
                (0, utils_1.notifySceneNodeChanged)(nodeUuid);
                res.writeHead(200);
                res.end(JSON.stringify(Object.assign({ status: "success", message: `Component [${compName}] added`, create_component_arg: compName }, (resolvedFrom !== "engine" && rawName !== compName
                    ? { resolved_from: resolvedFrom, component_input: rawName }
                    : resolvedFrom !== "engine"
                        ? { resolved_from: resolvedFrom }
                        : {}))));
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
                const tree = await Editor.Message.request("scene", "query-node-tree");
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", tree }));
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
                const nodeUuid = ((_d = (_c = payload.uuid) !== null && _c !== void 0 ? _c : payload.nodeUuid) !== null && _d !== void 0 ? _d : "").toString().trim();
                let parentUuid = ((_f = (_e = payload.parent) !== null && _e !== void 0 ? _e : payload.parentUuid) !== null && _f !== void 0 ? _f : "").toString().trim();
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
                    const resolvedParent = nodeDump && ((_g = nodeDump.parent) !== null && _g !== void 0 ? _g : (_h = nodeDump.value) === null || _h === void 0 ? void 0 : _h.parent);
                    const parentId = resolvedParent != null ? (typeof resolvedParent === "string" ? resolvedParent : ((_l = (_j = resolvedParent.uuid) !== null && _j !== void 0 ? _j : (_k = resolvedParent.value) === null || _k === void 0 ? void 0 : _k.uuid) !== null && _l !== void 0 ? _l : resolvedParent.__uuid__)) : "";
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
                const nodeUuid = ((_o = (_m = payload.uuid) !== null && _m !== void 0 ? _m : payload.nodeUuid) !== null && _o !== void 0 ? _o : "").toString().trim();
                let parentUuid = ((_q = (_p = payload.parent) !== null && _p !== void 0 ? _p : payload.parentUuid) !== null && _q !== void 0 ? _q : "").toString().trim();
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
                    const resolvedParent = nodeDump && ((_r = nodeDump.parent) !== null && _r !== void 0 ? _r : (_s = nodeDump.value) === null || _s === void 0 ? void 0 : _s.parent);
                    const parentId = resolvedParent != null ? (typeof resolvedParent === "string" ? resolvedParent : ((_v = (_t = resolvedParent.uuid) !== null && _t !== void 0 ? _t : (_u = resolvedParent.value) === null || _u === void 0 ? void 0 : _u.uuid) !== null && _v !== void 0 ? _v : resolvedParent.__uuid__)) : "";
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
                const nodeUuid = ((_x = (_w = payload.uuid) !== null && _w !== void 0 ? _w : payload.nodeUuid) !== null && _x !== void 0 ? _x : "").toString().trim();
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
                await Editor.Message.request("scene", "open-scene", payload.uuid);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Scene opened" }));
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
                const nodeUuid = ((_z = (_y = payload.uuid) !== null && _y !== void 0 ? _y : payload.nodeUuid) !== null && _z !== void 0 ? _z : "").toString().trim();
                const component = (_0 = payload.component) !== null && _0 !== void 0 ? _0 : payload.comp;
                const property = ((_2 = (_1 = payload.property) !== null && _1 !== void 0 ? _1 : payload.prop) !== null && _2 !== void 0 ? _2 : "").toString().trim();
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
                const nodeUuid = ((_4 = (_3 = payload.uuid) !== null && _3 !== void 0 ? _3 : payload.nodeUuid) !== null && _4 !== void 0 ? _4 : "").toString().trim();
                const propPath = ((_6 = (_5 = payload.path) !== null && _5 !== void 0 ? _5 : payload.propertyPath) !== null && _6 !== void 0 ? _6 : "").toString().trim();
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
                const nodeUuid = ((_10 = (_9 = (_8 = (_7 = payload.uuid) !== null && _7 !== void 0 ? _7 : payload.nodeUuid) !== null && _8 !== void 0 ? _8 : payload.node_uuid) !== null && _9 !== void 0 ? _9 : payload.nodeId) !== null && _10 !== void 0 ? _10 : "").toString().trim();
                const component = (_11 = payload.component) !== null && _11 !== void 0 ? _11 : payload.comp;
                const property = ((_14 = (_13 = (_12 = payload.property) !== null && _12 !== void 0 ? _12 : payload.prop) !== null && _13 !== void 0 ? _13 : payload.name) !== null && _14 !== void 0 ? _14 : "").toString().trim();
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
                const comp = (_15 = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.__comps__) === null || _15 === void 0 ? void 0 : _15[resolved.index];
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
                const val = (_16 = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.value) !== null && _16 !== void 0 ? _16 : nodeDump;
                const nodeName = ((val === null || val === void 0 ? void 0 : val.name) != null) ? (typeof val.name === "object" && ((_17 = val.name) === null || _17 === void 0 ? void 0 : _17.value) != null ? val.name.value : val.name) : ((_18 = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.name) !== null && _18 !== void 0 ? _18 : "");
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
        // --- Read project config ---
        if (action === "query_project_config") {
            try {
                const key = payload.key != null ? String(payload.key).trim() : "";
                if (!key)
                    throw new Error("Missing key");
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
                let usedDefaultPath = false;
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
                    savePathRel = "assets/scenes/main.scene";
                    usedDefaultPath = true;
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
                res.end(JSON.stringify(Object.assign({ status: "success", message: usedDefaultPath
                        ? `Scene saved to ${dbUrl} (no name/path given; default for headless/MCP — pass name or path to choose another file)`
                        : `Scene saved to ${dbUrl}`, path: result !== null && result !== void 0 ? result : dbUrl, save_url: dbUrl }, (usedDefaultPath ? { used_default_path: true } : {}))));
            }
            catch (err) {
                sendErrorRes(res, `save_project failed: ${err.message}`, 200, {
                    action: "save_project",
                    set_status: "failed",
                    hint: "Pass path (e.g. assets/scenes/My.scene) or name (saved as assets/scenes/<name>.scene). Ensure folder assets/scenes exists or create it via create_asset.",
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
                    const pathStr = String((_20 = (_19 = info === null || info === void 0 ? void 0 : info.path) !== null && _19 !== void 0 ? _19 : info === null || info === void 0 ? void 0 : info.url) !== null && _20 !== void 0 ? _20 : id)
                        .replace(/\\/g, "/")
                        .toLowerCase();
                    if (pathStr.endsWith(".prefab") || pathStr.endsWith(".scene")) {
                        serialization_warning =
                            "Manual JSON on .prefab/.scene can yield MissingScript for custom components. Prefer add_component (script path / uuid / unique Foo.ts basename), set_component_property / query_node_inspector, or apply changes in Creator.";
                    }
                }
                catch (_25) {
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
                const pos = (_21 = payload.position) !== null && _21 !== void 0 ? _21 : payload.worldPosition;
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
                savePath = savePath.replace(/\\/g, "/");
                if (!savePath.endsWith(".prefab")) {
                    savePath += ".prefab";
                }
                const dbUrl = savePath.startsWith("db://") ? savePath : (0, utils_1.toAssetDbUrl)(savePath);
                let assetInfo;
                try {
                    assetInfo = await Editor.Message.request("scene", "create-prefab", nodeUuid, dbUrl);
                }
                catch (errDb) {
                    try {
                        assetInfo = await Editor.Message.request("scene", "create-prefab", nodeUuid, savePath);
                    }
                    catch (_26) {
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
                        catch (_27) {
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
                const clipUuid = (_24 = (_22 = created === null || created === void 0 ? void 0 : created.uuid) !== null && _22 !== void 0 ? _22 : (_23 = created === null || created === void 0 ? void 0 : created.value) === null || _23 === void 0 ? void 0 : _23.uuid) !== null && _24 !== void 0 ? _24 : (typeof created === "string" ? created : undefined);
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicG9zdC1jb21tYW5kLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vc291cmNlL3Bvc3QtY29tbWFuZC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBc0lBLG9DQVVDO0FBRUQsa0RBazJEQztBQXAvREQsMkJBQWtDO0FBQ2xDLDJDQUE2QjtBQUU3QixpREFBZ0Q7QUFDaEQsMkRBQXdFO0FBQ3hFLG1DQWlCaUI7QUFFakIsSUFBSSxxQkFBeUMsQ0FBQztBQUM5QyxTQUFTLG1CQUFtQjtJQUMxQixJQUFJLHFCQUFxQjtRQUFFLE9BQU8scUJBQXFCLENBQUM7SUFDeEQsSUFBSSxDQUFDO1FBQ0gsTUFBTSxPQUFPLEdBQUcsSUFBSSxDQUFDLElBQUksQ0FBQyxTQUFTLEVBQUUsSUFBSSxFQUFFLGNBQWMsQ0FBQyxDQUFDO1FBQzNELHFCQUFxQixHQUFHLElBQUksQ0FBQyxLQUFLLENBQUMsSUFBQSxpQkFBWSxFQUFDLE9BQU8sRUFBRSxNQUFNLENBQUMsQ0FBQyxDQUFDLE9BQWlCLENBQUM7SUFDdEYsQ0FBQztJQUFDLFdBQU0sQ0FBQztRQUNQLHFCQUFxQixHQUFHLFNBQVMsQ0FBQztJQUNwQyxDQUFDO0lBQ0QsT0FBTyxxQkFBcUIsQ0FBQztBQUMvQixDQUFDO0FBRUQsK0hBQStIO0FBQy9ILEtBQUssVUFBVSx1QkFBdUIsQ0FBQyxPQUE0Qjs7SUFDakUsTUFBTSxDQUFDLEdBQUcsTUFBQSxNQUFBLE1BQUEsT0FBTyxDQUFDLFVBQVUsbUNBQUksT0FBTyxDQUFDLFdBQVcsbUNBQUksT0FBTyxDQUFDLFNBQVMsbUNBQUksT0FBTyxDQUFDLGVBQWUsQ0FBQztJQUNwRyxNQUFNLENBQUMsR0FBRyxNQUFBLE1BQUEsT0FBTyxDQUFDLFVBQVUsbUNBQUksT0FBTyxDQUFDLFdBQVcsbUNBQUksT0FBTyxDQUFDLFNBQVMsQ0FBQztJQUN6RSxJQUFJLENBQUMsSUFBSSxJQUFJLElBQUksTUFBTSxDQUFDLENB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LEdBQUcsQ0FDTCxJQUFJLENBQUMsU0FBUywrQkFDWixNQUFNLEVBQUUsU0FBUyxFQUNqQixPQUFPLEVBQUUscUNBQXFDLEtBQUssRUFBRSxFQUNyRCxJQUFJLEVBQUUsS0FBSyxFQUNYLFNBQVMsRUFBRSxRQUFRLEVBQ25CLE1BQU0sRUFBRSxVQUFVLENBQUMsTUFBTSxFQUN6QixHQUFHO29CQUNILFFBQVEsSUFDTCxDQUFDLFVBQVUsQ0FBQyxDQUFDLENBQUMsRUFBRSxJQUFJLEVBQUUsVUFBVSxFQUFFLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxLQUMzQyxJQUFJLEVBQ0YseUpBQXlKLElBQzNKLENBQ0gsQ0FBQztZQUNKLENBQUM7WUFBQyxPQUFPLEdBQVEsRUFBRSxDQUFDO2dCQUNsQixZQUFZLENBQUMsR0FBRyxFQUFFLHlDQUF5QyxHQUFHLENBQUMsT0FBTyxFQUFFLEVBQUUsR0FBRyxFQUFFO29CQUM3RSxNQUFNLEVBQUUsK0JBQStCO29CQUN2QyxVQUFVLEVBQUUsUUFBUTtvQkFDcEIsSUFBSSxFQUFFLHdLQUF3SztpQkFDL0ssQ0FBQyxDQUFDO1lBQ0wsQ0FBQztZQUNELE9BQU87UUFDVCxDQUFDO1FBRUQsWUFBWSxDQUFDLEdBQUcsRUFBRSxtQkFBbUIsTUFBTSxFQUFFLEVBQUUsR0FBRyxDQUFDLENBQUM7SUFDNUQsQ0FBQztJQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUM7UUFDWCxZQUFZLENBQUMsR0FBRyxFQUFFLHdDQUF3QyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQ25FLENBQUM7QUFDSCxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgcmVhZEZpbGVTeW5jIH0gZnJvbSBcImZzXCI7XG5pbXBvcnQgKiBhcyBwYXRoIGZyb20gXCJwYXRoXCI7XG5pbXBvcnQgdHlwZSB7IFJlc3BvbnNlIH0gZnJvbSBcImV4cHJlc3NcIjtcbmltcG9ydCB7IGdldEJyaWRnZURlYnVnIH0gZnJvbSBcIi4vYnJpZGdlLXN0YXRlXCI7XG5pbXBvcnQgeyBidWlsZFNwcml0ZUZyYW1lQW5pbWF0aW9uQ2xpcEpzb24gfSBmcm9tIFwiLi9zcHJpdGUtZnJhbWUtYW5pbVwiO1xuaW1wb3J0IHtcbiAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZCxcbiAgcmVzb2x2ZUNvbXBvbmVudFByb3BlcnR5UGF0aCxcbiAgcmVzb2x2ZUNvbXBvbmVudFByb3BlcnR5UGF0aEJ5UHJvcGVydHlPbmx5LFxuICBidWlsZE5vZGVJbnNwZWN0b3JTdW1tYXJ5LFxuICBnZXRBc3NldFF1ZXJ5T3B0aW9uc0J5RHVtcFR5cGUsXG4gIHJlc29sdmVBc3NldFBhdGhUb1V1aWQsXG4gIHJlc29sdmVTcHJpdGVGcmFtZVV1aWQsXG4gIHBhcnNlQW5kVmFsaWRhdGVVdWlkLFxuICB0b0NvY29zRHVtcFR5cGUsXG4gIGdldENvbXBUeXBlLFxuICBmbGF0dGVuQ29uZmlnVmFsdWUsXG4gIHRvQXNzZXREYlVybCxcbiAgdG9Bc3NldERiVXJsSWZQYXRoTGlrZSxcbiAgcXVlcnlFZGl0b3JDb250ZXh0TWNwLFxuICByZXNvbHZlQXNzZXRMb2NhdGlvbkZvck1jcCxcbiAgcmVzb2x2ZUNvbXBvbmVudEZvckFkZENvbXBvbmVudCxcbn0gZnJvbSBcIi4vdXRpbHNcIjtcblxubGV0IG1jcEJyaWRnZVZlcnNpb25DYWNoZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuZnVuY3Rpb24gZ2V0TWNwQnJpZGdlVmVyc2lvbigpOiBzdHJpbmcge1xuICBpZiAobWNwQnJpZGdlVmVyc2lvbkNhY2hlKSByZXR1cm4gbWNwQnJpZGdlVmVyc2lvbkNhY2hlO1xuICB0cnkge1xuICAgIGNvbnN0IHBrZ1BhdGggPSBwYXRoLmpvaW4oX19kaXJuYW1lLCBcIi4uXCIsIFwicGFja2FnZS5qc29uXCIpO1xuICAgIG1jcEJyaWRnZVZlcnNpb25DYWNoZSA9IEpTT04ucGFyc2UocmVhZEZpbGVTeW5jKHBrZ1BhdGgsIFwidXRmOFwiKSkudmVyc2lvbiBhcyBzdHJpbmc7XG4gIH0gY2F0Y2gge1xuICAgIG1jcEJyaWRnZVZlcnNpb25DYWNoZSA9IFwidW5rbm93blwiO1xuICB9XG4gIHJldHVybiBtY3BCcmlkZ2VWZXJzaW9uQ2FjaGU7XG59XG5cbi8qKiBQcmVmYWIgYXNzZXQgdXVpZCBmcm9tIHByZWZhYlV1aWQgLyBwcmVmYWJQYXRoIC8gYXNzZXRQYXRoIChub3QgdGhlIGdlbmVyaWMgYHV1aWRgIGtleSDigJQgYXZvaWRzIGNsYXNoaW5nIHdpdGggbm9kZSBpZHMpLiAqL1xuYXN5bmMgZnVuY3Rpb24gcmVzb2x2ZVByZWZhYkFzc2V0SW5wdXQocGF5bG9hZDogUmVjb3JkPHN0cmluZywgYW55Pik6IFByb21pc2U8c3RyaW5nPiB7XG4gIGNvbnN0IHUgPSBwYXlsb2FkLnByZWZhYlV1aWQgPz8gcGF5bG9hZC5wcmVmYWJfdXVpZCA/PyBwYXlsb2FkLmFzc2V0VXVpZCA/PyBwYXlsb2FkLnByZWZhYkFzc2V0VXVpZDtcbiAgY29uc3QgcCA9IHBheWxvYWQucHJlZmFiUGF0aCA/PyBwYXlsb2FkLnByZWZhYl9wYXRoID8/IHBheWxvYWQuYXNzZXRQYXRoO1xuICBpZiAodSAhPSBudWxsICYmIFN0cmluZyh1KS50cmltKCkpIHJldHVybiBTdHJpbmcodSkudHJpbSgpO1xuICBpZiAocCAhPSBudWxsICYmIFN0cmluZyhwKS50cmltKCkpIHJldHVybiByZXNvbHZlQXNzZXRQYXRoVG9VdWlkKFN0cmluZyhwKS50cmltKCkpO1xuICB0aHJvdyBuZXcgRXJyb3IoXG4gICAgXCJNaXNzaW5nIHByZWZhYiBhc3NldDogcGFzcyBwcmVmYWJVdWlkIG9yIHByZWZhYlBhdGggLyBhc3NldFBhdGggKGUuZy4gYXNzZXRzL3ByZWZhYnMvSGVyby5wcmVmYWIpXCIsXG4gICk7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIGFzc2VydExvb2tzTGlrZVByZWZhYkFzc2V0KHV1aWQ6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICB0cnkge1xuICAgIGNvbnN0IGluZm8gPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtaW5mb1wiLCB1dWlkKSkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfCBudWxsO1xuICAgIGlmICghaW5mbyB8fCB0eXBlb2YgaW5mbyAhPT0gXCJvYmplY3RcIikgcmV0dXJuO1xuICAgIGNvbnN0IHQgPSBTdHJpbmcoKGluZm8gYXMgYW55KS50eXBlID8/IChpbmZvIGFzIGFueSkuY3RvciA/PyAoaW5mbyBhcyBhbnkpLl9fdHlwZV9fID8/IFwiXCIpLnRyaW0oKTtcbiAgICBpZiAodCAmJiAhL3ByZWZhYi9pLnRlc3QodCkpIHtcbiAgICAgIHRocm93IG5ldyBFcnJvcihcbiAgICAgICAgXCJSZXNvbHZlZCBhc3NldCBpcyBub3QgYSBQcmVmYWIuIFVzZSBxdWVyeV9hc3NldHMgd2l0aCBleHRuYW1lIFtcXFwiLnByZWZhYlxcXCJdIG9yIHBhc3MgYSAucHJlZmFiIHBhdGguXCIsXG4gICAgICApO1xuICAgIH1cbiAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgaWYgKGU/Lm1lc3NhZ2U/LmluY2x1ZGVzKFwibm90IGEgUHJlZmFiXCIpKSB0aHJvdyBlO1xuICB9XG59XG5cbi8qKiBUcnkgQ3JlYXRvciBlZGl0b3IgY3JlYXRlLW5vZGUgb3B0aW9uIHNoYXBlcyBmb3Ig4oCcZHJvcCBwcmVmYWIgaW4gaGllcmFyY2h54oCdLiAqL1xuYXN5bmMgZnVuY3Rpb24gaW5zdGFudGlhdGVQcmVmYWJSb290Tm9kZShwcmVmYWJVdWlkOiBzdHJpbmcsIHBhcmVudD86IHN0cmluZyk6IFByb21pc2U8eyBub2RlVXVpZDogc3RyaW5nOyBzdHJhdGVneTogc3RyaW5nIH0+IHtcbiAgY29uc3QgcCA9IHBhcmVudD8udHJpbSgpIHx8IHVuZGVmaW5lZDtcbiAgY29uc3Qgc3RyYXRlZ2llczogQXJyYXk8eyBuYW1lOiBzdHJpbmc7IG9wdHM6IFJlY29yZDxzdHJpbmcsIHVua25vd24+IH0+ID0gW1xuICAgIHsgbmFtZTogXCJhc3NldFV1aWRcIiwgb3B0czogeyBwYXJlbnQ6IHAsIGFzc2V0VXVpZDogcHJlZmFiVXVpZCB9IH0sXG4gICAgeyBuYW1lOiBcInByZWZhYlwiLCBvcHRzOiB7IHBhcmVudDogcCwgcHJlZmFiOiBwcmVmYWJVdWlkIH0gfSxcbiAgICB7IG5hbWU6IFwicHJlZmFiVXVpZFwiLCBvcHRzOiB7IHBhcmVudDogcCwgcHJlZmFiVXVpZDogcHJlZmFiVXVpZCB9IH0sXG4gICAgeyBuYW1lOiBcInR5cGVfdXVpZF9sZWdhY3lcIiwgb3B0czogeyBwYXJlbnQ6IHAsIHR5cGU6IHByZWZhYlV1aWQgfSB9LFxuICBdO1xuICBsZXQgbGFzdEVyciA9IFwiXCI7XG4gIGZvciAoY29uc3QgeyBuYW1lLCBvcHRzIH0gb2Ygc3RyYXRlZ2llcykge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBpZCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJjcmVhdGUtbm9kZVwiLCBvcHRzKSkgYXMgdW5rbm93bjtcbiAgICAgIGlmICh0eXBlb2YgaWQgPT09IFwic3RyaW5nXCIgJiYgaWQubGVuZ3RoID4gOCkgcmV0dXJuIHsgbm9kZVV1aWQ6IGlkLCBzdHJhdGVneTogbmFtZSB9O1xuICAgIH0gY2F0Y2ggKGU6IGFueSkge1xuICAgICAgbGFzdEVyciA9IGU/Lm1lc3NhZ2UgfHwgU3RyaW5nKGUpO1xuICAgIH1cbiAgfVxuICB0aHJvdyBuZXcgRXJyb3IoXG4gICAgbGFzdEVyclxuICAgICAgPyBgRWRpdG9yIHJlamVjdGVkIGFsbCBwcmVmYWIgY3JlYXRlLW5vZGUgc3RyYXRlZ2llczogJHtsYXN0RXJyfWBcbiAgICAgIDogXCJFZGl0b3IgcmVqZWN0ZWQgYWxsIHByZWZhYiBjcmVhdGUtbm9kZSBzdHJhdGVnaWVzXCIsXG4gICk7XG59XG5cbmZ1bmN0aW9uIG5vZGVEdW1wTG9va3NQcmVmYWJMaW5rZWQoZHVtcDogYW55KTogYm9vbGVhbiB7XG4gIGlmICghZHVtcCB8fCB0eXBlb2YgZHVtcCAhPT0gXCJvYmplY3RcIikgcmV0dXJuIGZhbHNlO1xuICBjb25zdCB2ID0gZHVtcC52YWx1ZSAhPT0gdW5kZWZpbmVkICYmIHR5cGVvZiBkdW1wLnZhbHVlID09PSBcIm9iamVjdFwiID8gZHVtcC52YWx1ZSA6IGR1bXA7XG4gIGZvciAoY29uc3QgayBvZiBbXCJfcHJlZmFiXCIsIFwicHJlZmFiXCIsIFwiX19wcmVmYWJfX1wiXSkge1xuICAgIGNvbnN0IHggPSAoZHVtcCBhcyBhbnkpW2tdID8/ICh2IGFzIGFueSlba107XG4gICAgaWYgKHggIT0gbnVsbCAmJiB0eXBlb2YgeCA9PT0gXCJvYmplY3RcIikgcmV0dXJuIHRydWU7XG4gIH1cbiAgY29uc3QgY2ggPSBkdW1wLmNoaWxkcmVuO1xuICByZXR1cm4gQXJyYXkuaXNBcnJheShjaCkgJiYgY2gubGVuZ3RoID4gMDtcbn1cblxuLyoqIEZhbGxiYWNrIHdoZW4gY3JlYXRlLW5vZGUgZGlkIG5vdCBleHBhbmQgdGhlIHRlbXBsYXRlIOKAlCBsaW5rIFByZWZhYkluZm8gb24gcm9vdC4gKi9cbmFzeW5jIGZ1bmN0aW9uIHRyeVNldE5vZGVQcmVmYWJJbmZvKG5vZGVVdWlkOiBzdHJpbmcsIHByZWZhYlV1aWQ6IHN0cmluZyk6IFByb21pc2U8Ym9vbGVhbj4ge1xuICBjb25zdCBhdHRlbXB0czogQXJyYXk8eyBwYXRoOiBzdHJpbmc7IGR1bXA6IHsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93biB9IH0+ID0gW1xuICAgIHsgcGF0aDogXCJwcmVmYWJcIiwgZHVtcDogeyB0eXBlOiBcImNjLlByZWZhYkluZm9cIiwgdmFsdWU6IHsgX191dWlkX186IHByZWZhYlV1aWQgfSB9IH0sXG4gICAge1xuICAgICAgcGF0aDogXCJfcHJlZmFiXCIsXG4gICAgICBkdW1wOiB7XG4gICAgICAgIHR5cGU6IFwiY2MuUHJlZmFiSW5mb1wiLFxuICAgICAgICB2YWx1ZToge1xuICAgICAgICAgIF9fdXVpZF9fOiBwcmVmYWJVdWlkLFxuICAgICAgICAgIGZpbGVJZDogXCJcIixcbiAgICAgICAgICBpbnN0YW5jZTogbnVsbCxcbiAgICAgICAgICB0YXJnZXRPdmVycmlkZXM6IG51bGwsXG4gICAgICAgICAgbmVzdGVkUHJlZmFiSW5zdGFuY2VSb290czogbnVsbCxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgfSxcbiAgXTtcbiAgZm9yIChjb25zdCB7IHBhdGgsIGR1bXAgfSBvZiBhdHRlbXB0cykge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBvayA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7XG4gICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICBwYXRoLFxuICAgICAgICBkdW1wOiBkdW1wIGFzIGFueSxcbiAgICAgICAgcmVjb3JkOiB0cnVlLFxuICAgICAgfSk7XG4gICAgICBpZiAob2sgPT09IHRydWUpIHJldHVybiB0cnVlO1xuICAgIH0gY2F0Y2ggKF8pIHt9XG4gIH1cbiAgcmV0dXJuIGZhbHNlO1xufVxuXG4vKipcbiAqIEpTT04gZXJyb3IgZm9yIFBPU1QgL2NvbW1hbmQuIERlZmF1bHQgSFRUUCAyMDAgc28gTUNQIGBmZXRjaGAgYWx3YXlzIHJldHVybnMgYSBib2R5XG4gKiBtb2RlbHMgY2FuIHBhcnNlOyB1c2Ugbm9uLTIwMCBvbmx5IGZvciBpbnZhbGlkIHJlcXVlc3QgZW52ZWxvcGUgKGUuZy4gdW5rbm93biBhY3Rpb24pLlxuICovXG5leHBvcnQgZnVuY3Rpb24gc2VuZEVycm9yUmVzKFxuICByZXM6IFJlc3BvbnNlLFxuICBtZXNzYWdlOiBzdHJpbmcsXG4gIGNvZGU6IG51bWJlciA9IDIwMCxcbiAgZXh0cmFzPzogUmVjb3JkPHN0cmluZywgdW5rbm93bj4sXG4pOiB2b2lkIHtcbiAgY29uc29sZS5lcnJvcihcIltNQ1AgQnJpZGdlIEVycm9yXSBcIiArIG1lc3NhZ2UpO1xuICByZXMuc2V0SGVhZGVyKFwiQ29udGVudC1UeXBlXCIsIFwiYXBwbGljYXRpb24vanNvblwiKTtcbiAgcmVzLndyaXRlSGVhZChjb2RlKTtcbiAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJlcnJvclwiLCBtZXNzYWdlLCAuLi5leHRyYXMgfSkpO1xufVxuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gZGlzcGF0Y2hQb3N0Q29tbWFuZChcbiAgcmVzOiBSZXNwb25zZSxcbiAgZGF0YTogUmVjb3JkPHN0cmluZywgdW5rbm93bj4sXG4pOiBQcm9taXNlPHZvaWQ+IHtcbiAgdHJ5IHtcbiAgICAgICAgICBjb25zdCBhY3Rpb24gPSBkYXRhLmFjdGlvbiAhPSBudWxsID8gU3RyaW5nKGRhdGEuYWN0aW9uKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgIGNvbnN0IHBheWxvYWQgPSAoZGF0YS5wYXlsb2FkIHx8IHt9KSBhcyBSZWNvcmQ8c3RyaW5nLCBhbnk+O1xuICAgICAgICAgIGlmICghYWN0aW9uKSB7XG4gICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgbWVzc2FnZTogXCJObyBhY3Rpb25cIixcbiAgICAgICAgICAgICAgaGludDogXCJQYXNzIGFjdGlvbiBhbmQgcGF5bG9hZDsgc2VlIEdFVCAvYWN0aW9ucyBmb3IgYXZhaWxhYmxlIGNvbW1hbmRzXCIsXG4gICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuICAgICAgICAgIGNvbnNvbGUubG9nKFwiW01DUCBCcmlkZ2VdIENvbW1hbmQ6IFwiICsgYWN0aW9uICsgXCIgfCBQYXlsb2FkOiBcIiArIEpTT04uc3RyaW5naWZ5KHBheWxvYWQpKTtcblxuICAgICAgICAgIC8vIC0tLSBwaW5nIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicGluZ1wiKSB7XG4gICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICByZXMuZW5kKFxuICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICBtZXNzYWdlOiBcIkNvY29zIEVkaXRvciBPS1wiLFxuICAgICAgICAgICAgICAgIGVkaXRvclZlcnNpb246IEVkaXRvci5BcHAudmVyc2lvbixcbiAgICAgICAgICAgICAgICBicmlkZ2VWZXJzaW9uOiBnZXRNY3BCcmlkZ2VWZXJzaW9uKCksXG4gICAgICAgICAgICAgIH0pLFxuICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUmVhZC1vbmx5IGVkaXRvciBjb250ZXh0IChwcm9qZWN0IHBhdGgsIHNjZW5lIHJvb3QsIHNlbGVjdGlvbikgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9lZGl0b3JfY29udGV4dFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBjb250ZXh0ID0gYXdhaXQgcXVlcnlFZGl0b3JDb250ZXh0TWNwKGdldE1jcEJyaWRnZVZlcnNpb24oKSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIC4uLmNvbnRleHQgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHF1ZXJ5X2VkaXRvcl9jb250ZXh0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUmVhZC1vbmx5IHV1aWQg4oaUIGRiIHVybCDihpQgZnMgcGF0aCAoYXNzZXQtZGIpIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicmVzb2x2ZV9hc3NldF9sb2NhdGlvblwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBvdXQgPSBhd2FpdCByZXNvbHZlQXNzZXRMb2NhdGlvbkZvck1jcCh7XG4gICAgICAgICAgICAgICAgdXVpZDogcGF5bG9hZC51dWlkLFxuICAgICAgICAgICAgICAgIHVybDogcGF5bG9hZC51cmwsXG4gICAgICAgICAgICAgICAgcGF0aDogcGF5bG9hZC5wYXRoLFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgYXNzZXQ6IG91dCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcmVzb2x2ZV9hc3NldF9sb2NhdGlvbiBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIENvbnNvbGUgZXJyb3JzIG9ubHkgKHN0cnVjdHVyZWQpIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiZ2V0X2NvbnNvbGVfZXJyb3Jfc3VtbWFyeVwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBsZXQgbGlzdCA9IEVkaXRvci5Mb2dnZXIucXVlcnkoKTtcbiAgICAgICAgICAgICAgY29uc3Qgc2luY2UgPSB0eXBlb2YgcGF5bG9hZC5zaW5jZSA9PT0gXCJudW1iZXJcIiA/IHBheWxvYWQuc2luY2UgOiB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGlmIChzaW5jZSAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICAgICAgICAgICAgbGlzdCA9IGxpc3QuZmlsdGVyKChlOiB7IHRpbWU6IG51bWJlciB9KSA9PiBlLnRpbWUgPiBzaW5jZSk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgbGlzdCA9IGxpc3QuZmlsdGVyKChlOiB7IHR5cGU6IHN0cmluZyB9KSA9PiBlLnR5cGUgPT09IFwiZXJyb3JcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHRvdGFsID0gbGlzdC5sZW5ndGg7XG4gICAgICAgICAgICAgIGNvbnN0IGRlZmF1bHRMaW1pdCA9IDUwO1xuICAgICAgICAgICAgICBjb25zdCBsaW0gPVxuICAgICAgICAgICAgICAgIHR5cGVvZiBwYXlsb2FkLmxpbWl0ID09PSBcIm51bWJlclwiICYmIHBheWxvYWQubGltaXQgPiAwXG4gICAgICAgICAgICAgICAgICA/IE1hdGgubWluKE1hdGguZmxvb3IocGF5bG9hZC5saW1pdCksIDUwMClcbiAgICAgICAgICAgICAgICAgIDogZGVmYXVsdExpbWl0O1xuICAgICAgICAgICAgICBjb25zdCBzbGljZSA9IGxpc3Quc2xpY2UoLWxpbSk7XG4gICAgICAgICAgICAgIGNvbnN0IGluY2x1ZGVTdGFjayA9IHBheWxvYWQuaW5jbHVkZVN0YWNrID09PSB0cnVlO1xuICAgICAgICAgICAgICBjb25zdCBlcnJvcnMgPSBzbGljZS5tYXAoKGU6IHsgdGltZTogbnVtYmVyOyB0eXBlOiBzdHJpbmc7IG1lc3NhZ2U6IHN0cmluZzsgc3RhY2s/OiBzdHJpbmcgfSkgPT4gKHtcbiAgICAgICAgICAgICAgICB0aW1lOiBlLnRpbWUsXG4gICAgICAgICAgICAgICAgdHlwZTogZS50eXBlLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGUubWVzc2FnZSxcbiAgICAgICAgICAgICAgICAuLi4oaW5jbHVkZVN0YWNrICYmIGUuc3RhY2sgPyB7IHN0YWNrOiBlLnN0YWNrIH0gOiB7fSksXG4gICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKFxuICAgICAgICAgICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICAgIHN0YXR1czogXCJzdWNjZXNzXCIsXG4gICAgICAgICAgICAgICAgICBlcnJvcnMsXG4gICAgICAgICAgICAgICAgICBjb3VudDogZXJyb3JzLmxlbmd0aCxcbiAgICAgICAgICAgICAgICAgIHRvdGFsRXJyb3JzTWF0Y2hpbmc6IHRvdGFsLFxuICAgICAgICAgICAgICAgIH0pLFxuICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGdldF9jb25zb2xlX2Vycm9yX3N1bW1hcnkgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSAxLiBDcmVhdGUgbm9kZSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNyZWF0ZV9ub2RlXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVOYW1lID0gcGF5bG9hZC5uYW1lIHx8IFwiQUlfTm9kZVwiO1xuICAgICAgICAgICAgICBjb25zdCBwYXJlbnRVdWlkID0gcGF5bG9hZC5wYXJlbnQgfHwgdW5kZWZpbmVkOyBcbiAgICAgICAgICAgICAgXG4gICAgICAgICAgICAgIC8vIENyZWF0ZSBub2RlXG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwiY3JlYXRlLW5vZGVcIiwge1xuICAgICAgICAgICAgICAgIHBhcmVudDogcGFyZW50VXVpZCxcbiAgICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgICAgLy8gU2V0IG5vZGUgbmFtZSBpbW1lZGlhdGVseVxuICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzZXQtcHJvcGVydHlcIiwge1xuICAgICAgICAgICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICAgICAgICAgIHBhdGg6IFwibmFtZVwiLFxuICAgICAgICAgICAgICAgIGR1bXA6IHsgdHlwZTogXCJzdHJpbmdcIiwgdmFsdWU6IG5vZGVOYW1lIH1cbiAgICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgdXVpZDogbm9kZVV1aWQsIG1lc3NhZ2U6IGBOb2RlIFske25vZGVOYW1lfV0gY3JlYXRlZGAgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYENyZWF0ZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIDIuIERlbGV0ZSBub2RlIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiZGVsZXRlX25vZGVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgaWYgKCFwYXlsb2FkLnV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgdXVpZHMgPSBBcnJheS5pc0FycmF5KHBheWxvYWQudXVpZCkgPyBwYXlsb2FkLnV1aWQgOiBbcGF5bG9hZC51dWlkXTtcbiAgICAgICAgICAgICAgY29uc3QgaWRzID0gdXVpZHMubWFwKChpZDogdW5rbm93bikgPT4gU3RyaW5nKGlkKS50cmltKCkpLmZpbHRlcihCb29sZWFuKTtcbiAgICAgICAgICAgICAgaWYgKCFpZHMubGVuZ3RoKSB0aHJvdyBuZXcgRXJyb3IoXCJJbnZhbGlkIHV1aWRcIik7XG4gICAgICAgICAgICAgIGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInJlbW92ZS1ub2RlXCIsIHsgdXVpZDogaWRzLmxlbmd0aCA9PT0gMSA/IGlkc1swXSA6IGlkcyB9KTtcbiAgICAgICAgICAgICAgZm9yIChjb25zdCBpZCBvZiBpZHMpIHtcbiAgICAgICAgICAgICAgICB0cnkgeyBFZGl0b3IuTWVzc2FnZS5icm9hZGNhc3QoXCJzY2VuZTpub3RpZnktbm9kZS1jaGFuZ2VkXCIsIGlkKTsgfSBjYXRjaCAoXykge31cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIk5vZGUocykgcmVtb3ZlZFwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBEZWxldGUgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBVbml2ZXJzYWwgcHJvcGVydHkgd3JpdGVyOiB1c2UgbmF0aXZlIHBhdGhzIGZyb20gcXVlcnlfbm9kZV9pbnNwZWN0b3I7IGRvIG5vdCByZXBsYWNlIGRvdHMgd2l0aCBzbGFzaGVzIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwidXBkYXRlX25vZGVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgeyB1dWlkLCBwYXRoLCB0eXBlLCB2YWx1ZSB9ID0gcGF5bG9hZDtcbiAgICAgICAgICAgICAgaWYgKCF1dWlkIHx8ICFwYXRoIHx8IHZhbHVlID09PSB1bmRlZmluZWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZCwgcGF0aCwgb3IgdmFsdWVcIik7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gU3RyaW5nKHV1aWQpLnRyaW0oKTtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aFN0ciA9IFN0cmluZyhwYXRoKS50cmltKCk7XG5cbiAgICAgICAgICAgICAgbGV0IGR1bXBUeXBlID0gdHlwZTtcbiAgICAgICAgICAgICAgaWYgKCFkdW1wVHlwZSkge1xuICAgICAgICAgICAgICAgIGlmICh0eXBlb2YgdmFsdWUgPT09IFwibnVtYmVyXCIpIGR1bXBUeXBlID0gXCJjYy5GbG9hdFwiO1xuICAgICAgICAgICAgICAgIGVsc2UgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJib29sZWFuXCIpIGR1bXBUeXBlID0gXCJjYy5Cb29sZWFuXCI7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAodHlwZW9mIHZhbHVlID09PSBcInN0cmluZ1wiKSBkdW1wVHlwZSA9IFwiY2MuU3RyaW5nXCI7XG4gICAgICAgICAgICAgICAgZWxzZSBpZiAodmFsdWUgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCB2ID0gdmFsdWUgYXMgYW55O1xuICAgICAgICAgICAgICAgICAgaWYgKHYudXVpZCAhPSBudWxsIHx8IHYuX191dWlkX18gIT0gbnVsbCkgZHVtcFR5cGUgPSBwYXRoU3RyLnRvTG93ZXJDYXNlKCkuaW5jbHVkZXMoXCJzcHJpdGVmcmFtZVwiKSA/IFwiY2MuU3ByaXRlRnJhbWVcIiA6IFwiY2MuQXNzZXRcIjtcbiAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKFwiclwiIGluIHYgJiYgXCJnXCIgaW4gdiAmJiBcImJcIiBpbiB2KSBkdW1wVHlwZSA9IFwiY2MuQ29sb3JcIjtcbiAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKFwid2lkdGhcIiBpbiB2ICYmIFwiaGVpZ2h0XCIgaW4gdikgZHVtcFR5cGUgPSBcImNjLlNpemVcIjtcbiAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKFwieFwiIGluIHYgJiYgXCJ5XCIgaW4gdiAmJiBcInpcIiBpbiB2KSBkdW1wVHlwZSA9IFwiY2MuVmVjM1wiO1xuICAgICAgICAgICAgICAgICAgZWxzZSBpZiAoXCJ4XCIgaW4gdiAmJiBcInlcIiBpbiB2ICYmICEoXCJ6XCIgaW4gdikgJiYgIShcIndpZHRoXCIgaW4gdikpIGR1bXBUeXBlID0gXCJjYy5WZWMyXCI7XG4gICAgICAgICAgICAgICAgICBlbHNlIGR1bXBUeXBlID0gXCJjYy5PYmplY3RcIjtcbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgZHVtcFR5cGUgPSBcImNjLlN0cmluZ1wiO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgIGxldCBkdW1wVmFsdWUgPSB2YWx1ZTtcbiAgICAgICAgICAgICAgaWYgKHZhbHVlICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIikge1xuICAgICAgICAgICAgICAgIGNvbnN0IHUgPSAodmFsdWUgYXMgYW55KS51dWlkID8/ICh2YWx1ZSBhcyBhbnkpLl9fdXVpZF9fO1xuICAgICAgICAgICAgICAgIGlmICh1ICE9IG51bGwpIHtcbiAgICAgICAgICAgICAgICAgIGxldCByZXNvbHZlZFV1aWQgPSBTdHJpbmcodSkudHJpbSgpO1xuICAgICAgICAgICAgICAgICAgaWYgKGR1bXBUeXBlID09PSBcImNjLlNwcml0ZUZyYW1lXCIgJiYgIXJlc29sdmVkVXVpZC5pbmNsdWRlcyhcIkBcIikpIHtcbiAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICByZXNvbHZlZFV1aWQgPSBhd2FpdCByZXNvbHZlU3ByaXRlRnJhbWVVdWlkKHJlc29sdmVkVXVpZCk7XG4gICAgICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGU6IGFueSkge1xuICAgICAgICAgICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHN0YXR1czogXCJlcnJvclwiLFxuICAgICAgICAgICAgICAgICAgICAgICAgYWN0aW9uOiBcInVwZGF0ZV9ub2RlXCIsXG4gICAgICAgICAgICAgICAgICAgICAgICBtZXNzYWdlOiBlLm1lc3NhZ2UgfHwgXCJTcHJpdGVGcmFtZSByZXNvbHZlIGZhaWxlZFwiLFxuICAgICAgICAgICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIHJlYXNvbjogXCJyZXNvdXJjZV9ub3RfZm91bmRfb3JfaW52YWxpZFwiLFxuICAgICAgICAgICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgIGR1bXBWYWx1ZSA9IHsgdXVpZDogcmVzb2x2ZWRVdWlkLCBfX3V1aWRfXzogcmVzb2x2ZWRVdWlkIH07XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgY29uc3QgZHVtcCA9IHsgdHlwZTogZHVtcFR5cGUsIHZhbHVlOiBkdW1wVmFsdWUgfTtcbiAgICAgICAgICAgICAgY29uc3Qgb2sgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzZXQtcHJvcGVydHlcIiwge1xuICAgICAgICAgICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICAgICAgICAgIHBhdGg6IHBhdGhTdHIsXG4gICAgICAgICAgICAgICAgZHVtcDogZHVtcCBhcyBhbnksXG4gICAgICAgICAgICAgICAgcmVjb3JkOiB0cnVlLFxuICAgICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgICBpZiAob2sgPT09IGZhbHNlKSB7XG4gICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgICBhY3Rpb246IFwidXBkYXRlX25vZGVcIixcbiAgICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGBQcm9wZXJ0eSBbJHtwYXRoU3RyfV0gcmVqZWN0ZWQgYnkgZW5naW5lOyBjaGVjayB0eXBlICgke2R1bXBUeXBlfSkgb3IgdmFsdWVgLFxuICAgICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgIHJlYXNvbjogXCJlbmdpbmVfcmVqZWN0ZWRcIixcbiAgICAgICAgICAgICAgICAgIGhpbnQ6IFwiVXNlIHF1ZXJ5X25vZGVfaW5zcGVjdG9yIGZvciBleGFjdCBwYXRoIGFuZCBkdW1wIHR5cGVzLlwiLFxuICAgICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IGBQcm9wZXJ0eSBbJHtwYXRoU3RyfV0gdXBkYXRlZCB3aXRoIHR5cGUgJHtkdW1wVHlwZX1gLCBzZXRfc3RhdHVzOiBcInN1Y2Nlc3NcIiB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICAgICAgICAgIHN0YXR1czogXCJlcnJvclwiLFxuICAgICAgICAgICAgICAgIGFjdGlvbjogXCJ1cGRhdGVfbm9kZVwiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGB1cGRhdGVfbm9kZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCxcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgIHJlYXNvbjogZXJyLm1lc3NhZ2UgJiYgL1xcdTRlMGRcXHU1YjU4XFx1NTcyOHx1bmRlZmluZWR8d2lkdGgvLnRlc3QoZXJyLm1lc3NhZ2UpID8gXCJyZXNvdXJjZV9ub3RfZm91bmRfb3JfaW52YWxpZFwiIDogXCJlbmdpbmVfZXJyb3JcIixcbiAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBTZWxlY3Qgbm9kZShzKSBmb3IgSW5zcGVjdG9yLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJzZWxlY3Rfbm9kZVwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCB1dWlkID0gcGF5bG9hZC51dWlkO1xuICAgICAgICAgICAgICBpZiAodXVpZCA9PSBudWxsKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHV1aWRzID0gQXJyYXkuaXNBcnJheSh1dWlkKSA/IHV1aWQgOiBbdXVpZF07XG4gICAgICAgICAgICAgIGNvbnN0IHZhbGlkID0gdXVpZHMuZmlsdGVyKChpZDogdW5rbm93bikgPT4gaWQgIT0gbnVsbCAmJiBTdHJpbmcoaWQpLnRyaW0oKSAhPT0gXCJcIik7XG4gICAgICAgICAgICAgIGlmICghdmFsaWQubGVuZ3RoKSB0aHJvdyBuZXcgRXJyb3IoXCJJbnZhbGlkIHV1aWRcIik7XG4gICAgICAgICAgICAgIEVkaXRvci5TZWxlY3Rpb24uc2VsZWN0KFwibm9kZVwiLCB2YWxpZC5sZW5ndGggPT09IDEgPyB2YWxpZFswXSA6IHZhbGlkKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJOb2RlKHMpIHNlbGVjdGVkOyBJbnNwZWN0b3IgdXBkYXRlZFwiLCBjb3VudDogdmFsaWQubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBTZWxlY3QgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBCYXRjaCBzZXQtcHJvcGVydHkgY2FsbHMgd2l0aCBzYW1lIHR5cGUgaW5mZXJlbmNlIGFzIHVwZGF0ZV9ub2RlIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwidXBkYXRlX25vZGVfcHJvcGVydGllc1wiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBub2RlVXVpZCA9IHBheWxvYWQudXVpZCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgY29uc3QgcHJvcGVydGllcyA9IHBheWxvYWQucHJvcGVydGllcztcbiAgICAgICAgICAgICAgY29uc3QgdHlwZXMgPSAocGF5bG9hZC50eXBlcyB8fCB7fSkgYXMgUmVjb3JkPHN0cmluZywgc3RyaW5nPjtcbiAgICAgICAgICAgICAgaWYgKCFub2RlVXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBpZiAoIXByb3BlcnRpZXMgfHwgdHlwZW9mIHByb3BlcnRpZXMgIT09IFwib2JqZWN0XCIgfHwgQXJyYXkuaXNBcnJheShwcm9wZXJ0aWVzKSkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwcm9wZXJ0aWVzIG9iamVjdFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgZW50cmllcyA9IE9iamVjdC5lbnRyaWVzKHByb3BlcnRpZXMpO1xuICAgICAgICAgICAgICBpZiAoIWVudHJpZXMubGVuZ3RoKSB0aHJvdyBuZXcgRXJyb3IoXCJwcm9wZXJ0aWVzIGlzIGVtcHR5XCIpO1xuICAgICAgICAgICAgICBjb25zdCB1cGRhdGVkOiBzdHJpbmdbXSA9IFtdO1xuICAgICAgICAgICAgICBjb25zdCBmYWlsZWQ6IEFycmF5PHsgcGF0aDogc3RyaW5nOyByZWFzb24/OiBzdHJpbmcgfT4gPSBbXTtcbiAgICAgICAgICAgICAgZm9yIChjb25zdCBbcGF0aCwgdmFsdWVdIG9mIGVudHJpZXMpIHtcbiAgICAgICAgICAgICAgICBpZiAocGF0aCA9PT0gXCJcIiB8fCB2YWx1ZSA9PT0gdW5kZWZpbmVkKSBjb250aW51ZTtcbiAgICAgICAgICAgICAgICBjb25zdCBwYXRoU3RyID0gU3RyaW5nKHBhdGgpLnRyaW0oKTtcbiAgICAgICAgICAgICAgICBsZXQgZHVtcFR5cGUgPSB0eXBlc1twYXRoU3RyXTtcbiAgICAgICAgICAgICAgICBpZiAoIWR1bXBUeXBlKSB7XG4gICAgICAgICAgICAgICAgICBpZiAodHlwZW9mIHZhbHVlID09PSBcIm51bWJlclwiKSBkdW1wVHlwZSA9IFwiY2MuRmxvYXRcIjtcbiAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJib29sZWFuXCIpIGR1bXBUeXBlID0gXCJjYy5Cb29sZWFuXCI7XG4gICAgICAgICAgICAgICAgICBlbHNlIGlmICh0eXBlb2YgdmFsdWUgPT09IFwic3RyaW5nXCIpIGR1bXBUeXBlID0gXCJjYy5TdHJpbmdcIjtcbiAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKHZhbHVlICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIikge1xuICAgICAgICAgICAgICAgICAgICBjb25zdCB2ID0gdmFsdWUgYXMgYW55O1xuICAgICAgICAgICAgICAgICAgICBpZiAodi51dWlkICE9IG51bGwgfHwgdi5fX3V1aWRfXyAhPSBudWxsKSBkdW1wVHlwZSA9IHBhdGhTdHIudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpID8gXCJjYy5TcHJpdGVGcmFtZVwiIDogXCJjYy5Bc3NldFwiO1xuICAgICAgICAgICAgICAgICAgICBlbHNlIGlmIChcInJcIiBpbiB2ICYmIFwiZ1wiIGluIHYgJiYgXCJiXCIgaW4gdikgZHVtcFR5cGUgPSBcImNjLkNvbG9yXCI7XG4gICAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKFwid2lkdGhcIiBpbiB2ICYmIFwiaGVpZ2h0XCIgaW4gdikgZHVtcFR5cGUgPSBcImNjLlNpemVcIjtcbiAgICAgICAgICAgICAgICAgICAgZWxzZSBpZiAoXCJ4XCIgaW4gdiAmJiBcInlcIiBpbiB2ICYmIFwielwiIGluIHYpIGR1bXBUeXBlID0gXCJjYy5WZWMzXCI7XG4gICAgICAgICAgICAgICAgICAgIGVsc2UgaWYgKFwieFwiIGluIHYgJiYgXCJ5XCIgaW4gdiAmJiAhKFwielwiIGluIHYpICYmICEoXCJ3aWR0aFwiIGluIHYpKSBkdW1wVHlwZSA9IFwiY2MuVmVjMlwiO1xuICAgICAgICAgICAgICAgICAgICBlbHNlIGR1bXBUeXBlID0gXCJjYy5PYmplY3RcIjtcbiAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIGR1bXBUeXBlID0gXCJjYy5TdHJpbmdcIjtcbiAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgbGV0IGR1bXBWYWx1ZSA9IHZhbHVlO1xuICAgICAgICAgICAgICAgIGlmICh2YWx1ZSAmJiB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIpIHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHUgPSAodmFsdWUgYXMgYW55KS51dWlkID8/ICh2YWx1ZSBhcyBhbnkpLl9fdXVpZF9fO1xuICAgICAgICAgICAgICAgICAgaWYgKHUgIT0gbnVsbCkge1xuICAgICAgICAgICAgICAgICAgICBsZXQgcmVzb2x2ZWRVdWlkID0gU3RyaW5nKHUpLnRyaW0oKTtcbiAgICAgICAgICAgICAgICAgICAgaWYgKGR1bXBUeXBlID09PSBcImNjLlNwcml0ZUZyYW1lXCIgJiYgIXJlc29sdmVkVXVpZC5pbmNsdWRlcyhcIkBcIikpIHtcbiAgICAgICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICAgICAgcmVzb2x2ZWRVdWlkID0gYXdhaXQgcmVzb2x2ZVNwcml0ZUZyYW1lVXVpZChyZXNvbHZlZFV1aWQpO1xuICAgICAgICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGU6IGFueSkge1xuICAgICAgICAgICAgICAgICAgICAgICAgZmFpbGVkLnB1c2goeyBwYXRoOiBwYXRoU3RyLCByZWFzb246IGUubWVzc2FnZSB8fCBcInJlc291cmNlX25vdF9mb3VuZF9vcl9pbnZhbGlkXCIgfSk7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgZHVtcFZhbHVlID0geyB1dWlkOiByZXNvbHZlZFV1aWQsIF9fdXVpZF9fOiByZXNvbHZlZFV1aWQgfTtcbiAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgY29uc3QgZHVtcCA9IHsgdHlwZTogZHVtcFR5cGUsIHZhbHVlOiBkdW1wVmFsdWUgfTtcbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgY29uc3Qgb2sgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzZXQtcHJvcGVydHlcIiwge1xuICAgICAgICAgICAgICAgICAgICB1dWlkOiBub2RlVXVpZCxcbiAgICAgICAgICAgICAgICAgICAgcGF0aDogcGF0aFN0cixcbiAgICAgICAgICAgICAgICAgICAgZHVtcDogZHVtcCBhcyBhbnksXG4gICAgICAgICAgICAgICAgICAgIHJlY29yZDogdHJ1ZSxcbiAgICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICAgICAgaWYgKG9rID09PSB0cnVlKSB7XG4gICAgICAgICAgICAgICAgICAgIHVwZGF0ZWQucHVzaChwYXRoU3RyKTtcbiAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKHsgcGF0aDogcGF0aFN0ciwgcmVhc29uOiBcImVuZ2luZV9yZWplY3RlZFwiIH0pO1xuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGU6IGFueSkge1xuICAgICAgICAgICAgICAgICAgZmFpbGVkLnB1c2goeyBwYXRoOiBwYXRoU3RyLCByZWFzb246IGUubWVzc2FnZSB8fCBcImVuZ2luZV9lcnJvclwiIH0pO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBub3RpZnlTY2VuZU5vZGVDaGFuZ2VkKG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgY29uc3Qgc2V0U3RhdHVzID0gZmFpbGVkLmxlbmd0aCA9PT0gMCA/IFwic3VjY2Vzc1wiIDogKHVwZGF0ZWQubGVuZ3RoID4gMCA/IFwicGFydGlhbFwiIDogXCJmYWlsZWRcIik7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBmYWlsZWQubGVuZ3RoID09PSAwID8gXCJzdWNjZXNzXCIgOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgYWN0aW9uOiBcInVwZGF0ZV9ub2RlX3Byb3BlcnRpZXNcIixcbiAgICAgICAgICAgICAgICBtZXNzYWdlOiBmYWlsZWQubGVuZ3RoID09PSAwID8gYFVwZGF0ZWQgJHt1cGRhdGVkLmxlbmd0aH0gcHJvcGVydGllc2AgOiBgVXBkYXRlZCAke3VwZGF0ZWQubGVuZ3RofSBwcm9wZXJ0aWVzLCAke2ZhaWxlZC5sZW5ndGh9IGZhaWxlZGAsXG4gICAgICAgICAgICAgICAgc2V0X3N0YXR1czogc2V0U3RhdHVzLFxuICAgICAgICAgICAgICAgIHVwZGF0ZWQsXG4gICAgICAgICAgICAgICAgZmFpbGVkOiBmYWlsZWQubGVuZ3RoID8gZmFpbGVkIDogdW5kZWZpbmVkLFxuICAgICAgICAgICAgICAgIGhpbnQ6XG4gICAgICAgICAgICAgICAgICBmYWlsZWQubGVuZ3RoID4gMFxuICAgICAgICAgICAgICAgICAgICA/IFwiSW5zcGVjdCBmYWlsZWRbXS5yZWFzb247IGZpeCBwYXRocy90eXBlcyB3aXRoIHF1ZXJ5X25vZGVfaW5zcGVjdG9yLCB0aGVuIHJldHJ5IGZhaWxlZCBrZXlzIG9ubHkuXCJcbiAgICAgICAgICAgICAgICAgICAgOiB1bmRlZmluZWQsXG4gICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgYWN0aW9uOiBcInVwZGF0ZV9ub2RlX3Byb3BlcnRpZXNcIixcbiAgICAgICAgICAgICAgICBtZXNzYWdlOiBgdXBkYXRlX25vZGVfcHJvcGVydGllcyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCxcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgIHJlYXNvbjogXCJ2YWxpZGF0aW9uX29yX2ludGVybmFsX2Vycm9yXCIsXG4gICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gYWRkX2NvbXBvbmVudCAoR3JhcGhpY3MgdnMgU3ByaXRlIGd1YXJkKSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImFkZF9jb21wb25lbnRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgeyB1dWlkLCBjb21wb25lbnROYW1lIH0gPSBwYXlsb2FkO1xuICAgICAgICAgICAgICBpZiAoIXV1aWQgfHwgIWNvbXBvbmVudE5hbWUpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZCBvciBjb21wb25lbnROYW1lXCIpO1xuICAgICAgICAgICAgICBjb25zdCBub2RlVXVpZCA9IFN0cmluZyh1dWlkKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJhd05hbWUgPSBTdHJpbmcoY29tcG9uZW50TmFtZSkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCB7IGNvbXBvbmVudDogY29tcE5hbWUsIHJlc29sdmVkRnJvbSB9ID0gYXdhaXQgcmVzb2x2ZUNvbXBvbmVudEZvckFkZENvbXBvbmVudChyYXdOYW1lKTtcbiAgICAgICAgICAgICAgaWYgKGNvbXBOYW1lID09PSBcImNjLkdyYXBoaWNzXCIpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBkdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBub2RlVXVpZCkgYXMgYW55O1xuICAgICAgICAgICAgICAgIGNvbnN0IHJhd0NvbXBzID0gZHVtcD8uX19jb21wc19fO1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBzQXJyID0gQXJyYXkuaXNBcnJheShyYXdDb21wcykgPyByYXdDb21wcyA6IChyYXdDb21wcyAmJiB0eXBlb2YgcmF3Q29tcHMgPT09IFwib2JqZWN0XCIgPyBPYmplY3Qua2V5cyhyYXdDb21wcykuZmlsdGVyKChrOiBzdHJpbmcpID0+IC9eXFxkKyQvLnRlc3QoaykpLnNvcnQoKGEsIGIpID0+IHBhcnNlSW50KGEsIDEwKSAtIHBhcnNlSW50KGIsIDEwKSkubWFwKChrOiBzdHJpbmcpID0+IChyYXdDb21wcyBhcyBhbnkpW2tdKSA6IFtdKTtcbiAgICAgICAgICAgICAgICBjb25zdCBoYXNTcHJpdGUgPSBjb21wc0Fyci5zb21lKChjOiBhbnkpID0+IFN0cmluZyhnZXRDb21wVHlwZShjKSkudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhcInNwcml0ZVwiKSk7XG4gICAgICAgICAgICAgICAgaWYgKGhhc1Nwcml0ZSkge1xuICAgICAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgXCJOb2RlIGFscmVhZHkgaGFzIGNjLlNwcml0ZTsgb25seSBvbmUgcmVuZGVyZXIgcGVyIG5vZGUuIFJlbW92ZSBTcHJpdGUgYmVmb3JlIGFkZGluZyBHcmFwaGljcy5cIiwgNDAwKTtcbiAgICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgaWYgKGNvbXBOYW1lLnRvTG93ZXJDYXNlKCkgPT09IFwiY2MudWl0cmFuc2Zvcm1cIikge1xuICAgICAgICAgICAgICAgIGNvbnN0IGR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgY29uc3QgcmF3Q29tcHMgPSBkdW1wPy5fX2NvbXBzX187XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcHNBcnIgPSBBcnJheS5pc0FycmF5KHJhd0NvbXBzKSA/IHJhd0NvbXBzIDogKHJhd0NvbXBzICYmIHR5cGVvZiByYXdDb21wcyA9PT0gXCJvYmplY3RcIiA/IE9iamVjdC5rZXlzKHJhd0NvbXBzKS5maWx0ZXIoKGs6IHN0cmluZykgPT4gL15cXGQrJC8udGVzdChrKSkuc29ydCgoYSwgYikgPT4gcGFyc2VJbnQoYSwgMTApIC0gcGFyc2VJbnQoYiwgMTApKS5tYXAoKGs6IHN0cmluZykgPT4gKHJhd0NvbXBzIGFzIGFueSlba10pIDogW10pO1xuICAgICAgICAgICAgICAgIGNvbnN0IGhhc1VpID0gY29tcHNBcnIuc29tZSgoYzogYW55KSA9PiBTdHJpbmcoZ2V0Q29tcFR5cGUoYykpLnRvTG93ZXJDYXNlKCkuaW5jbHVkZXMoXCJ1aXRyYW5zZm9ybVwiKSk7XG4gICAgICAgICAgICAgICAgaWYgKGhhc1VpKSB7XG4gICAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgICAgICByZXMuZW5kKFxuICAgICAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICAgICAgICBtZXNzYWdlOiBcIk5vZGUgYWxyZWFkeSBoYXMgY2MuVUlUcmFuc2Zvcm0gKENyZWF0b3IgYWRkcyBpdCBvbiBuZXcgVUkgbm9kZXMpOyBza2lwcGVkXCIsXG4gICAgICAgICAgICAgICAgICAgICAgc2tpcHBlZDogdHJ1ZSxcbiAgICAgICAgICAgICAgICAgICAgfSksXG4gICAgICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJjcmVhdGUtY29tcG9uZW50XCIsIHtcbiAgICAgICAgICAgICAgICB1dWlkOiBub2RlVXVpZCxcbiAgICAgICAgICAgICAgICBjb21wb25lbnQ6IGNvbXBOYW1lLFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogYENvbXBvbmVudCBbJHtjb21wTmFtZX1dIGFkZGVkYCxcbiAgICAgICAgICAgICAgICAgIGNyZWF0ZV9jb21wb25lbnRfYXJnOiBjb21wTmFtZSxcbiAgICAgICAgICAgICAgICAgIC4uLihyZXNvbHZlZEZyb20gIT09IFwiZW5naW5lXCIgJiYgcmF3TmFtZSAhPT0gY29tcE5hbWVcbiAgICAgICAgICAgICAgICAgICAgPyB7IHJlc29sdmVkX2Zyb206IHJlc29sdmVkRnJvbSwgY29tcG9uZW50X2lucHV0OiByYXdOYW1lIH1cbiAgICAgICAgICAgICAgICAgICAgOiByZXNvbHZlZEZyb20gIT09IFwiZW5naW5lXCJcbiAgICAgICAgICAgICAgICAgICAgICA/IHsgcmVzb2x2ZWRfZnJvbTogcmVzb2x2ZWRGcm9tIH1cbiAgICAgICAgICAgICAgICAgICAgICA6IHt9KSxcbiAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIGNvbnN0IG1zZyA9IGVycj8ubWVzc2FnZSB8fCBcIlwiO1xuICAgICAgICAgICAgICBpZiAoL2N0b3JcXHMrd2l0aFxccytuYW1lXFxzKy4qaXNcXHMrbm90XFxzK2NoaWxkXFxzK2NsYXNzXFxzK29mXFxzK0NvbXBvbmVudC9pLnRlc3QobXNnKSB8fCAvbm90XFxzK2NoaWxkXFxzK2NsYXNzXFxzK29mXFxzK0NvbXBvbmVudC9pLnRlc3QobXNnKSkge1xuICAgICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIFwiU2NyaXB0cyBjb21waWxpbmc7IHJldHJ5IGluIGEgZmV3IHNlY29uZHNcIiwgNTAzKTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYEFkZCBjb21wb25lbnQgZmFpbGVkIChzY3JpcHRzIG1heSBzdGlsbCBiZSBjb21waWxpbmcpOiAke21zZ31gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gNS4gRmluZCBub2RlIGJ5IG5hbWUgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9ub2RlXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IHRyZWUgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlLXRyZWVcIik7XG4gICAgICAgICAgICAgIGxldCBmb3VuZFV1aWQgPSBudWxsO1xuICAgICAgICAgICAgICBjb25zdCBzZWFyY2ggPSAobm9kZXM6IGFueVtdKSA9PiB7XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBuIG9mIG5vZGVzKSB7XG4gICAgICAgICAgICAgICAgICBpZiAobi5uYW1lID09PSBwYXlsb2FkLm5hbWUpIHsgZm91bmRVdWlkID0gbi51dWlkOyByZXR1cm4gdHJ1ZTsgfVxuICAgICAgICAgICAgICAgICAgaWYgKG4uY2hpbGRyZW4gJiYgc2VhcmNoKG4uY2hpbGRyZW4pKSByZXR1cm4gdHJ1ZTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH07XG4gICAgICAgICAgICAgIHNlYXJjaChBcnJheS5pc0FycmF5KHRyZWUpID8gdHJlZSA6IFt0cmVlXSk7XG4gICAgICAgICAgICAgIFxuICAgICAgICAgICAgICBpZiAoZm91bmRVdWlkKSB7XG4gICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCB1dWlkOiBmb3VuZFV1aWQgfSkpO1xuICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoNDA0KTtcbiAgICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcImVycm9yXCIsIG1lc3NhZ2U6IFwiTm9kZSBub3QgZm91bmRcIiB9KSk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBRdWVyeSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIDYuIEZ1bGwgc2NlbmUgdHJlZSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInF1ZXJ5X3RyZWVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgdHJlZSA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGUtdHJlZVwiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgdHJlZSB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgR2V0IHNjZW5lIHRyZWUgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicXVlcnlfbm9kZV9pbmZvXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGlmICghcGF5bG9hZC51dWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHV1aWQgPSBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IGR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHV1aWQpO1xuICAgICAgICAgICAgICBjb25zdCByZXN1bHQ6IGFueSA9IHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgZHVtcCB9O1xuICAgICAgICAgICAgICBpZiAocGF5bG9hZC5pbnNwZWN0b3IgPT09IHRydWUpIHtcbiAgICAgICAgICAgICAgICByZXN1bHQuaW5zcGVjdG9yID0gYnVpbGROb2RlSW5zcGVjdG9yU3VtbWFyeShkdW1wIGFzIGFueSwgdXVpZCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHJlc3VsdCkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHF1ZXJ5X25vZGVfaW5mbyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9ub2RlX2luc3BlY3RvclwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBpZiAoIXBheWxvYWQudXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBjb25zdCB1dWlkID0gU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpO1xuICAgICAgICAgICAgICBjb25zdCBkdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCB1dWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgIGNvbnN0IGluc3BlY3RvciA9IGJ1aWxkTm9kZUluc3BlY3RvclN1bW1hcnkoZHVtcCwgdXVpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdDogYW55ID0geyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBpbnNwZWN0b3IgfTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQuaW5jbHVkZUR1bXAgPT09IHRydWUpIHJlc3VsdC5kdW1wID0gZHVtcDtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHJlc3VsdCkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHF1ZXJ5X25vZGVfaW5zcGVjdG9yIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gR2V0IGNvbnNvbGUgbG9ncyAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImdldF9jb25zb2xlX2xvZ3NcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgbGV0IGxpc3QgPSBFZGl0b3IuTG9nZ2VyLnF1ZXJ5KCk7XG4gICAgICAgICAgICAgIGNvbnN0IHR5cGVGaWx0ZXIgPSBwYXlsb2FkLnR5cGUgYXMgc3RyaW5nIHwgdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBpZiAodHlwZUZpbHRlciAmJiBbXCJsb2dcIiwgXCJpbmZvXCIsIFwid2FyblwiLCBcImVycm9yXCJdLmluY2x1ZGVzKHR5cGVGaWx0ZXIpKSB7XG4gICAgICAgICAgICAgICAgbGlzdCA9IGxpc3QuZmlsdGVyKChlOiB7IHR5cGU6IHN0cmluZyB9KSA9PiBlLnR5cGUgPT09IHR5cGVGaWx0ZXIpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IHNpbmNlID0gcGF5bG9hZC5zaW5jZSBhcyBudW1iZXIgfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGlmICh0eXBlb2Ygc2luY2UgPT09IFwibnVtYmVyXCIpIHtcbiAgICAgICAgICAgICAgICBsaXN0ID0gbGlzdC5maWx0ZXIoKGU6IHsgdGltZTogbnVtYmVyIH0pID0+IGUudGltZSA+IHNpbmNlKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCBsaW1pdCA9IHBheWxvYWQubGltaXQgYXMgbnVtYmVyIHwgdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBpZiAodHlwZW9mIGxpbWl0ID09PSBcIm51bWJlclwiICYmIGxpbWl0ID4gMCkge1xuICAgICAgICAgICAgICAgIGxpc3QgPSBsaXN0LnNsaWNlKC1saW1pdCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbG9nczogbGlzdCwgY291bnQ6IGxpc3QubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBHZXQgbG9ncyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFF1ZXJ5IGFzc2V0cyAoZmFsbGJhY2sgcGF0dGVybnMgaWYgZW1wdHkpLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9hc3NldHNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgb3B0aW9uczogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7fTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQucGF0dGVybiAhPSBudWxsKSBvcHRpb25zLnBhdHRlcm4gPSBwYXlsb2FkLnBhdHRlcm47XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLmV4dG5hbWUgIT0gbnVsbCkge1xuICAgICAgICAgICAgICAgIG9wdGlvbnMuZXh0bmFtZSA9IEFycmF5LmlzQXJyYXkocGF5bG9hZC5leHRuYW1lKSA/IHBheWxvYWQuZXh0bmFtZSA6IFtwYXlsb2FkLmV4dG5hbWVdO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLmNjVHlwZSAhPSBudWxsKSB7XG4gICAgICAgICAgICAgICAgb3B0aW9ucy5jY1R5cGUgPSBBcnJheS5pc0FycmF5KHBheWxvYWQuY2NUeXBlKSA/IHBheWxvYWQuY2NUeXBlIDogW3BheWxvYWQuY2NUeXBlXTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBsZXQgbGlzdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCBvcHRpb25zKSBhcyBhbnlbXTtcbiAgICAgICAgICAgICAgaWYgKCFBcnJheS5pc0FycmF5KGxpc3QpKSBsaXN0ID0gW107XG4gICAgICAgICAgICAgIGlmIChsaXN0Lmxlbmd0aCA9PT0gMCAmJiBwYXlsb2FkLnBhdHRlcm4gIT0gbnVsbCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGZhbGxiYWNrcyA9IFtcImRiOi8vYXNzZXRzLyoqXCIsIFwiYXNzZXRzLyoqXCIsIFwiKipcIl07XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBmcCBvZiBmYWxsYmFja3MpIHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IG9wdCA9IHsgLi4ub3B0aW9ucywgcGF0dGVybjogZnAgfTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IG5leHQgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwgb3B0KSBhcyBhbnlbXTtcbiAgICAgICAgICAgICAgICAgIGlmIChBcnJheS5pc0FycmF5KG5leHQpICYmIG5leHQubGVuZ3RoID4gMCkge1xuICAgICAgICAgICAgICAgICAgICBsaXN0ID0gbmV4dDtcbiAgICAgICAgICAgICAgICAgICAgYnJlYWs7XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IGxpbWl0ID0gcGF5bG9hZC5saW1pdCBhcyBudW1iZXIgfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGlmICh0eXBlb2YgbGltaXQgPT09IFwibnVtYmVyXCIgJiYgbGltaXQgPiAwKSB7XG4gICAgICAgICAgICAgICAgbGlzdCA9IGxpc3Quc2xpY2UoMCwgbGltaXQpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIGFzc2V0czogbGlzdCwgY291bnQ6IGxpc3QubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBxdWVyeV9hc3NldHMgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBTZXQgcGFyZW50IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwic2V0X3BhcmVudFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCByYXcgPSBBcnJheS5pc0FycmF5KHBheWxvYWQudXVpZHMpID8gcGF5bG9hZC51dWlkcyA6IFtwYXlsb2FkLnV1aWRzXTtcbiAgICAgICAgICAgICAgY29uc3QgdXVpZHMgPSByYXcuZmlsdGVyKChpZDogdW5rbm93bikgPT4gaWQgIT0gbnVsbCAmJiBTdHJpbmcoaWQpLnRyaW0oKSAhPT0gXCJcIik7XG4gICAgICAgICAgICAgIGlmICghdXVpZHMubGVuZ3RoIHx8ICFwYXlsb2FkLnBhcmVudCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkcyBvciBwYXJlbnRcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wYXJlbnRcIiwge1xuICAgICAgICAgICAgICAgIHBhcmVudDogcGF5bG9hZC5wYXJlbnQsXG4gICAgICAgICAgICAgICAgdXVpZHMsXG4gICAgICAgICAgICAgICAga2VlcFdvcmxkVHJhbnNmb3JtOiBwYXlsb2FkLmtlZXBXb3JsZFRyYW5zZm9ybSA9PT0gdHJ1ZSxcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHV1aWRzOiByZXN1bHQsIG1lc3NhZ2U6IFwiUGFyZW50IHVwZGF0ZWRcIiB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgc2V0X3BhcmVudCBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFNldCBzaWJsaW5nIGluZGV4IHVuZGVyIHBhcmVudCAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInNldF9ub2RlX29yZGVyXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gKHBheWxvYWQudXVpZCA/PyBwYXlsb2FkLm5vZGVVdWlkID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBsZXQgcGFyZW50VXVpZCA9IChwYXlsb2FkLnBhcmVudCA/PyBwYXlsb2FkLnBhcmVudFV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IHRvSW5kZXggPSB0eXBlb2YgcGF5bG9hZC5pbmRleCA9PT0gXCJudW1iZXJcIiA/IE1hdGgubWF4KDAsIE1hdGguZmxvb3IocGF5bG9hZC5pbmRleCkpIDogTmFOO1xuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGlmIChOdW1iZXIuaXNOYU4odG9JbmRleCkpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgaW5kZXggKG51bWJlcilcIik7XG4gICAgICAgICAgICAgIGNvbnN0IGdldENoaWxkVXVpZCA9IChjOiBhbnkpOiBzdHJpbmcgPT4ge1xuICAgICAgICAgICAgICAgIGlmIChjID09IG51bGwpIHJldHVybiBcIlwiO1xuICAgICAgICAgICAgICAgIGlmICh0eXBlb2YgYyA9PT0gXCJzdHJpbmdcIikgcmV0dXJuIGMudHJpbSgpO1xuICAgICAgICAgICAgICAgIGlmICh0eXBlb2YgYyA9PT0gXCJvYmplY3RcIikge1xuICAgICAgICAgICAgICAgICAgY29uc3QgdSA9IGMudXVpZCA/PyBjLl9fdXVpZF9fID8/IChjLnZhbHVlICYmIChjLnZhbHVlLnV1aWQgPz8gYy52YWx1ZS5fX3V1aWRfXykpO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuIHUgIT0gbnVsbCA/IFN0cmluZyh1KS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICByZXR1cm4gXCJcIjtcbiAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgY29uc3QgZ2V0UGFyZW50Q2hpbGRyZW4gPSAoZHVtcDogYW55KTogeyBjaGlsZHJlbjogYW55W107IHBhdGg6IHN0cmluZyB9ID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZHVtcCAmJiBBcnJheS5pc0FycmF5KGR1bXAuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC5jaGlsZHJlbiwgcGF0aDogXCJjaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgaWYgKGR1bXAgJiYgZHVtcC52YWx1ZSAmJiBBcnJheS5pc0FycmF5KGR1bXAudmFsdWUuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC52YWx1ZS5jaGlsZHJlbiwgcGF0aDogXCJ2YWx1ZS5jaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgcmV0dXJuIHsgY2hpbGRyZW46IFtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgbGV0IHBhcmVudER1bXAgPSBwYXJlbnRVdWlkID8gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBwYXJlbnRVdWlkKSBhcyBhbnkgOiBudWxsO1xuICAgICAgICAgICAgICBsZXQgeyBjaGlsZHJlbjogcmF3Q2hpbGRyZW4sIHBhdGggfSA9IHBhcmVudER1bXAgPyBnZXRQYXJlbnRDaGlsZHJlbihwYXJlbnREdW1wKSA6IHsgY2hpbGRyZW46IFtdIGFzIGFueVtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgbGV0IGZyb21JbmRleCA9IHJhd0NoaWxkcmVuLmZpbmRJbmRleCgoYzogYW55KSA9PiBnZXRDaGlsZFV1aWQoYykgPT09IG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgaWYgKGZyb21JbmRleCA8IDApIHtcbiAgICAgICAgICAgICAgICBjb25zdCBub2RlRHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgbm9kZVV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgICBjb25zdCByZXNvbHZlZFBhcmVudCA9IG5vZGVEdW1wICYmIChub2RlRHVtcC5wYXJlbnQgPz8gbm9kZUR1bXAudmFsdWU/LnBhcmVudCk7XG4gICAgICAgICAgICAgICAgY29uc3QgcGFyZW50SWQgPSByZXNvbHZlZFBhcmVudCAhPSBudWxsID8gKHR5cGVvZiByZXNvbHZlZFBhcmVudCA9PT0gXCJzdHJpbmdcIiA/IHJlc29sdmVkUGFyZW50IDogKHJlc29sdmVkUGFyZW50LnV1aWQgPz8gcmVzb2x2ZWRQYXJlbnQudmFsdWU/LnV1aWQgPz8gcmVzb2x2ZWRQYXJlbnQuX191dWlkX18pKSA6IFwiXCI7XG4gICAgICAgICAgICAgICAgaWYgKHBhcmVudElkKSB7XG4gICAgICAgICAgICAgICAgICBwYXJlbnRVdWlkID0gU3RyaW5nKHBhcmVudElkKS50cmltKCk7XG4gICAgICAgICAgICAgICAgICBwYXJlbnREdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBwYXJlbnRVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgICBjb25zdCBuZXh0ID0gZ2V0UGFyZW50Q2hpbGRyZW4ocGFyZW50RHVtcCk7XG4gICAgICAgICAgICAgICAgICByYXdDaGlsZHJlbiA9IG5leHQuY2hpbGRyZW47XG4gICAgICAgICAgICAgICAgICBwYXRoID0gbmV4dC5wYXRoO1xuICAgICAgICAgICAgICAgICAgZnJvbUluZGV4ID0gcmF3Q2hpbGRyZW4uZmluZEluZGV4KChjOiBhbnkpID0+IGdldENoaWxkVXVpZChjKSA9PT0gbm9kZVV1aWQpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBpZiAoZnJvbUluZGV4IDwgMCkgdGhyb3cgbmV3IEVycm9yKGBOb2RlIG5vdCB1bmRlciBwYXJlbnQgb3Igbm8gY2hpbGRyZW46IHV1aWQ9JHtub2RlVXVpZH0gKHJlc29sdmVkIHBhcmVudCBmcm9tIG5vZGUpYCk7XG4gICAgICAgICAgICAgIGNvbnN0IG9mZnNldCA9IHRvSW5kZXggLSBmcm9tSW5kZXg7XG4gICAgICAgICAgICAgIGlmIChvZmZzZXQgPT09IDApIHtcbiAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiT3JkZXIgdW5jaGFuZ2VkXCIsIGluZGV4OiBmcm9tSW5kZXggfSkpO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCBvayA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcIm1vdmUtYXJyYXktZWxlbWVudFwiLCB7XG4gICAgICAgICAgICAgICAgdXVpZDogcGFyZW50VXVpZCxcbiAgICAgICAgICAgICAgICBwYXRoLFxuICAgICAgICAgICAgICAgIHRhcmdldDogZnJvbUluZGV4LFxuICAgICAgICAgICAgICAgIG9mZnNldCxcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgIGlmIChvayAhPT0gdHJ1ZSkgdGhyb3cgbmV3IEVycm9yKFwibW92ZS1hcnJheS1lbGVtZW50IHJldHVybmVkIGZhbHNlXCIpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBgT3JkZXIgc2V0IHRvIGluZGV4ICR7dG9JbmRleH1gLCBmcm9tSW5kZXgsIHRvSW5kZXggfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHNldF9ub2RlX29yZGVyIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gTW92ZSBub2RlIG9yZGVyIGFtb25nIHNpYmxpbmdzIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwibW92ZV9ub2RlX29yZGVyXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IG5vZGVVdWlkID0gKHBheWxvYWQudXVpZCA/PyBwYXlsb2FkLm5vZGVVdWlkID8/IFwiXCIpLnRvU3RyaW5nKCkudHJpbSgpO1xuICAgICAgICAgICAgICBsZXQgcGFyZW50VXVpZCA9IChwYXlsb2FkLnBhcmVudCA/PyBwYXlsb2FkLnBhcmVudFV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IG9mZnNldCA9IHR5cGVvZiBwYXlsb2FkLm9mZnNldCA9PT0gXCJudW1iZXJcIiA/IE1hdGguZmxvb3IocGF5bG9hZC5vZmZzZXQpIDogTmFOO1xuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWRcIik7XG4gICAgICAgICAgICAgIGlmIChOdW1iZXIuaXNOYU4ob2Zmc2V0KSB8fCBvZmZzZXQgPT09IDApIHRocm93IG5ldyBFcnJvcihcIk1pc3Npbmcgb2Zmc2V0IChub24temVybyBpbnRlZ2VyLCBlLmcuIC0xIG9yIDEpXCIpO1xuICAgICAgICAgICAgICBjb25zdCBnZXRDaGlsZFV1aWRNID0gKGM6IGFueSk6IHN0cmluZyA9PiB7XG4gICAgICAgICAgICAgICAgaWYgKGMgPT0gbnVsbCkgcmV0dXJuIFwiXCI7XG4gICAgICAgICAgICAgICAgaWYgKHR5cGVvZiBjID09PSBcInN0cmluZ1wiKSByZXR1cm4gYy50cmltKCk7XG4gICAgICAgICAgICAgICAgaWYgKHR5cGVvZiBjID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCB1ID0gYy51dWlkID8/IGMuX191dWlkX18gPz8gKGMudmFsdWUgJiYgKGMudmFsdWUudXVpZCA/PyBjLnZhbHVlLl9fdXVpZF9fKSk7XG4gICAgICAgICAgICAgICAgICByZXR1cm4gdSAhPSBudWxsID8gU3RyaW5nKHUpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIHJldHVybiBcIlwiO1xuICAgICAgICAgICAgICB9O1xuICAgICAgICAgICAgICBjb25zdCBnZXRQYXJlbnRDaGlsZHJlbk0gPSAoZHVtcDogYW55KTogeyBjaGlsZHJlbjogYW55W107IHBhdGg6IHN0cmluZyB9ID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoZHVtcCAmJiBBcnJheS5pc0FycmF5KGR1bXAuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC5jaGlsZHJlbiwgcGF0aDogXCJjaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgaWYgKGR1bXAgJiYgZHVtcC52YWx1ZSAmJiBBcnJheS5pc0FycmF5KGR1bXAudmFsdWUuY2hpbGRyZW4pKSByZXR1cm4geyBjaGlsZHJlbjogZHVtcC52YWx1ZS5jaGlsZHJlbiwgcGF0aDogXCJ2YWx1ZS5jaGlsZHJlblwiIH07XG4gICAgICAgICAgICAgICAgcmV0dXJuIHsgY2hpbGRyZW46IFtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgbGV0IHBhcmVudER1bXAgPSBwYXJlbnRVdWlkID8gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBwYXJlbnRVdWlkKSBhcyBhbnkgOiBudWxsO1xuICAgICAgICAgICAgICBsZXQgeyBjaGlsZHJlbjogcmF3Q2hpbGRyZW5NLCBwYXRoOiBwYXRoTSB9ID0gcGFyZW50RHVtcCA/IGdldFBhcmVudENoaWxkcmVuTShwYXJlbnREdW1wKSA6IHsgY2hpbGRyZW46IFtdIGFzIGFueVtdLCBwYXRoOiBcImNoaWxkcmVuXCIgfTtcbiAgICAgICAgICAgICAgbGV0IGZyb21JbmRleCA9IHJhd0NoaWxkcmVuTS5maW5kSW5kZXgoKGM6IGFueSkgPT4gZ2V0Q2hpbGRVdWlkTShjKSA9PT0gbm9kZVV1aWQpO1xuICAgICAgICAgICAgICBpZiAoZnJvbUluZGV4IDwgMCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IG5vZGVEdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBub2RlVXVpZCkgYXMgYW55O1xuICAgICAgICAgICAgICAgIGNvbnN0IHJlc29sdmVkUGFyZW50ID0gbm9kZUR1bXAgJiYgKG5vZGVEdW1wLnBhcmVudCA/PyBub2RlRHVtcC52YWx1ZT8ucGFyZW50KTtcbiAgICAgICAgICAgICAgICBjb25zdCBwYXJlbnRJZCA9IHJlc29sdmVkUGFyZW50ICE9IG51bGwgPyAodHlwZW9mIHJlc29sdmVkUGFyZW50ID09PSBcInN0cmluZ1wiID8gcmVzb2x2ZWRQYXJlbnQgOiAocmVzb2x2ZWRQYXJlbnQudXVpZCA/PyByZXNvbHZlZFBhcmVudC52YWx1ZT8udXVpZCA/PyByZXNvbHZlZFBhcmVudC5fX3V1aWRfXykpIDogXCJcIjtcbiAgICAgICAgICAgICAgICBpZiAocGFyZW50SWQpIHtcbiAgICAgICAgICAgICAgICAgIHBhcmVudFV1aWQgPSBTdHJpbmcocGFyZW50SWQpLnRyaW0oKTtcbiAgICAgICAgICAgICAgICAgIHBhcmVudER1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHBhcmVudFV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IG5leHQgPSBnZXRQYXJlbnRDaGlsZHJlbk0ocGFyZW50RHVtcCk7XG4gICAgICAgICAgICAgICAgICByYXdDaGlsZHJlbk0gPSBuZXh0LmNoaWxkcmVuO1xuICAgICAgICAgICAgICAgICAgcGF0aE0gPSBuZXh0LnBhdGg7XG4gICAgICAgICAgICAgICAgICBmcm9tSW5kZXggPSByYXdDaGlsZHJlbk0uZmluZEluZGV4KChjOiBhbnkpID0+IGdldENoaWxkVXVpZE0oYykgPT09IG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgaWYgKGZyb21JbmRleCA8IDApIHRocm93IG5ldyBFcnJvcihgTm9kZSBub3QgdW5kZXIgcGFyZW50OiB1dWlkPSR7bm9kZVV1aWR9IChyZXNvbHZlZCBwYXJlbnQgZnJvbSBub2RlKWApO1xuICAgICAgICAgICAgICBjb25zdCB0b0luZGV4ID0gTWF0aC5tYXgoMCwgTWF0aC5taW4ocmF3Q2hpbGRyZW5NLmxlbmd0aCAtIDEsIGZyb21JbmRleCArIG9mZnNldCkpO1xuICAgICAgICAgICAgICBpZiAodG9JbmRleCA9PT0gZnJvbUluZGV4KSB7XG4gICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIkFscmVhZHkgYXQgYm91bmRhcnk7IG9yZGVyIHVuY2hhbmdlZFwiLCBpbmRleDogZnJvbUluZGV4IH0pKTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgY29uc3Qgb2sgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJtb3ZlLWFycmF5LWVsZW1lbnRcIiwge1xuICAgICAgICAgICAgICAgIHV1aWQ6IHBhcmVudFV1aWQsXG4gICAgICAgICAgICAgICAgcGF0aDogcGF0aE0sXG4gICAgICAgICAgICAgICAgdGFyZ2V0OiBmcm9tSW5kZXgsXG4gICAgICAgICAgICAgICAgb2Zmc2V0OiB0b0luZGV4IC0gZnJvbUluZGV4LFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgaWYgKG9rICE9PSB0cnVlKSB0aHJvdyBuZXcgRXJyb3IoXCJtb3ZlLWFycmF5LWVsZW1lbnQgcmV0dXJuZWQgZmFsc2VcIik7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IG9mZnNldCA8IDAgPyBcIk1vdmVkIHVwXCIgOiBcIk1vdmVkIGRvd25cIiwgZnJvbUluZGV4LCB0b0luZGV4IH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBtb3ZlX25vZGVfb3JkZXIgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBXaWRnZXQgZnVsbCBzdHJldGNoIChhbGlnbkZsYWdzLCBtYXJnaW5zKS0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwid2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2hcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPSAocGF5bG9hZC51dWlkID8/IHBheWxvYWQubm9kZVV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGlmICghbm9kZVV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSBhcyBhbnk7XG4gICAgICAgICAgICAgIGxldCBjb21wcyA9IG5vZGVEdW1wPy5fX2NvbXBzX187XG4gICAgICAgICAgICAgIGlmICghQXJyYXkuaXNBcnJheShjb21wcykpIGNvbXBzID0gY29tcHMgPyBPYmplY3Qua2V5cyhjb21wcykuZmlsdGVyKChrKSA9PiAvXlxcZCskLy50ZXN0KGspKS5tYXAoKGspID0+IChjb21wcyBhcyBhbnkpW2tdKSA6IFtdO1xuICAgICAgICAgICAgICBsZXQgd2lkZ2V0SWR4ID0gLTE7XG4gICAgICAgICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgY29tcHMubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgICAgICAgICBjb25zdCB0ID0gZ2V0Q29tcFR5cGUoY29tcHNbaV0pO1xuICAgICAgICAgICAgICAgIGlmICgvd2lkZ2V0fHVpd2lkZ2V0L2kudGVzdCh0KSkgeyB3aWRnZXRJZHggPSBpOyBicmVhazsgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmICh3aWRnZXRJZHggPCAwKSB7XG4gICAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgXCJ3aWRnZXRfc2V0X2Z1bGxfc3RyZXRjaCBmYWlsZWQ6IE5vIGNjLldpZGdldCBvbiBub2RlXCIsIDIwMCwge1xuICAgICAgICAgICAgICAgICAgYWN0aW9uOiBcIndpZGdldF9zZXRfZnVsbF9zdHJldGNoXCIsXG4gICAgICAgICAgICAgICAgICByZWFzb246IFwicHJlY29uZGl0aW9uX21pc3NpbmdcIixcbiAgICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgICBoaW50OiAnQWRkIGNjLldpZGdldCBmaXJzdDogYWRkX2NvbXBvbmVudCB3aXRoIGNvbXBvbmVudE5hbWUgXCJjYy5XaWRnZXRcIiwgdGhlbiBjYWxsIHdpZGdldF9zZXRfZnVsbF9zdHJldGNoIGFnYWluLicsXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IGJhc2UgPSBgY29tcG9uZW50cy8ke3dpZGdldElkeH0vX192YWx1ZV9fYDtcbiAgICAgICAgICAgICAgY29uc3QgbGVmdCA9IHR5cGVvZiBwYXlsb2FkLmxlZnQgPT09IFwibnVtYmVyXCIgPyBwYXlsb2FkLmxlZnQgOiAwO1xuICAgICAgICAgICAgICBjb25zdCByaWdodCA9IHR5cGVvZiBwYXlsb2FkLnJpZ2h0ID09PSBcIm51bWJlclwiID8gcGF5bG9hZC5yaWdodCA6IDA7XG4gICAgICAgICAgICAgIGNvbnN0IHRvcCA9IHR5cGVvZiBwYXlsb2FkLnRvcCA9PT0gXCJudW1iZXJcIiA/IHBheWxvYWQudG9wIDogMDtcbiAgICAgICAgICAgICAgY29uc3QgYm90dG9tID0gdHlwZW9mIHBheWxvYWQuYm90dG9tID09PSBcIm51bWJlclwiID8gcGF5bG9hZC5ib3R0b20gOiAwO1xuICAgICAgICAgICAgICBjb25zdCBzZXRPbmUgPSBhc3luYyAocGF0aFN1ZmZpeDogc3RyaW5nLCB0eXBlOiBzdHJpbmcsIHZhbHVlOiB1bmtub3duKSA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgcGF0aFNsYXNoID0gYCR7YmFzZX0vJHtwYXRoU3VmZml4fWA7XG4gICAgICAgICAgICAgICAgY29uc3QgZHVtcCA9IHsgdHlwZSwgdmFsdWUgfTtcbiAgICAgICAgICAgICAgICBsZXQgb2sgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzZXQtcHJvcGVydHlcIiwgeyB1dWlkOiBub2RlVXVpZCwgcGF0aDogcGF0aFNsYXNoLCBkdW1wOiBkdW1wIGFzIGFueSwgcmVjb3JkOiB0cnVlIH0pO1xuICAgICAgICAgICAgICAgIGlmIChvayA9PT0gZmFsc2UpIG9rID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHsgdXVpZDogbm9kZVV1aWQsIHBhdGg6IHBhdGhTbGFzaC5yZXBsYWNlKC9cXC8vZywgXCIuXCIpLnJlcGxhY2UoXCJjb21wb25lbnRzLlwiLCBcIl9fY29tcHNfXy5cIikucmVwbGFjZShcIi5fX3ZhbHVlX18uXCIsIFwiLnZhbHVlLlwiKSwgZHVtcDogZHVtcCBhcyBhbnksIHJlY29yZDogdHJ1ZSB9KTtcbiAgICAgICAgICAgICAgICByZXR1cm4gb2sgPT09IHRydWU7XG4gICAgICAgICAgICAgIH07XG4gICAgICAgICAgICAgIGNvbnN0IHByb3BzOiBBcnJheTxbc3RyaW5nLCBzdHJpbmcsIHVua25vd25dPiA9IFtcbiAgICAgICAgICAgICAgICBbXCJhbGlnbkZsYWdzXCIsIFwiY2MuSW50ZWdlclwiLCA0NV0sXG4gICAgICAgICAgICAgICAgW1wibGVmdFwiLCBcImNjLkZsb2F0XCIsIGxlZnRdLFxuICAgICAgICAgICAgICAgIFtcInJpZ2h0XCIsIFwiY2MuRmxvYXRcIiwgcmlnaHRdLFxuICAgICAgICAgICAgICAgIFtcInRvcFwiLCBcImNjLkZsb2F0XCIsIHRvcF0sXG4gICAgICAgICAgICAgICAgW1wiYm90dG9tXCIsIFwiY2MuRmxvYXRcIiwgYm90dG9tXSxcbiAgICAgICAgICAgICAgICBbXCJpc1N0cmV0Y2hXaWR0aFwiLCBcImNjLkJvb2xlYW5cIiwgdHJ1ZV0sXG4gICAgICAgICAgICAgICAgW1wiaXNTdHJldGNoSGVpZ2h0XCIsIFwiY2MuQm9vbGVhblwiLCB0cnVlXSxcbiAgICAgICAgICAgICAgXTtcbiAgICAgICAgICAgICAgbGV0IGFsbE9rID0gdHJ1ZTtcbiAgICAgICAgICAgICAgY29uc3QgZmFpbGVkUHJvcHM6IHN0cmluZ1tdID0gW107XG4gICAgICAgICAgICAgIGZvciAoY29uc3QgW25hbWUsIHR5cCwgdmFsXSBvZiBwcm9wcykge1xuICAgICAgICAgICAgICAgIGNvbnN0IG9rID0gYXdhaXQgc2V0T25lKG5hbWUsIHR5cCwgdmFsKTtcbiAgICAgICAgICAgICAgICBpZiAoIW9rKSB7XG4gICAgICAgICAgICAgICAgICBhbGxPayA9IGZhbHNlO1xuICAgICAgICAgICAgICAgICAgZmFpbGVkUHJvcHMucHVzaChuYW1lKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIGlmICghYWxsT2spIHtcbiAgICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgd2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2ggZmFpbGVkOiBlbmdpbmUgcmVqZWN0ZWQgb25lIG9yIG1vcmUgV2lkZ2V0IHByb3BlcnRpZXMgKCR7ZmFpbGVkUHJvcHMuam9pbihcIiwgXCIpfSlgLCAyMDAsIHtcbiAgICAgICAgICAgICAgICAgIGFjdGlvbjogXCJ3aWRnZXRfc2V0X2Z1bGxfc3RyZXRjaFwiLFxuICAgICAgICAgICAgICAgICAgcmVhc29uOiBcImVuZ2luZV9yZWplY3RlZFwiLFxuICAgICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgIGZhaWxlZF9wcm9wczogZmFpbGVkUHJvcHMsXG4gICAgICAgICAgICAgICAgICBoaW50OiBcIlVzZSBxdWVyeV9ub2RlX2luc3BlY3RvciB0byBjb25maXJtIFdpZGdldCBwYXRoczsgdHJ5IHNldF9jb21wb25lbnRfcHJvcGVydHkgcGVyIGZpZWxkIG9yIGFkZF9jb21wb25lbnQgY2MuV2lkZ2V0IG9uIGEgVUkgbm9kZS5cIixcbiAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJXaWRnZXQgc2V0IHRvIGZ1bGwgc3RyZXRjaCB3aXRoIG1hcmdpbnNcIiwgc2V0OiBwcm9wcy5sZW5ndGggfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHdpZGdldF9zZXRfZnVsbF9zdHJldGNoIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLCAyMDAsIHtcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwid2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2hcIixcbiAgICAgICAgICAgICAgICByZWFzb246IFwiZW5naW5lX2Vycm9yXCIsXG4gICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIER1cGxpY2F0ZSBub2RlIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiZHVwbGljYXRlX25vZGVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcmF3ID0gQXJyYXkuaXNBcnJheShwYXlsb2FkLnV1aWRzKSA/IHBheWxvYWQudXVpZHMgOiBbcGF5bG9hZC51dWlkc107XG4gICAgICAgICAgICAgIGNvbnN0IHV1aWRzID0gcmF3LmZpbHRlcigoaWQ6IHVua25vd24pID0+IGlkICE9IG51bGwgJiYgU3RyaW5nKGlkKS50cmltKCkgIT09IFwiXCIpO1xuICAgICAgICAgICAgICBpZiAoIXV1aWRzLmxlbmd0aCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkc1wiKTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwiZHVwbGljYXRlLW5vZGVcIiwgdXVpZHMubGVuZ3RoID09PSAxID8gdXVpZHNbMF0gOiB1dWlkcyk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHV1aWRzOiByZXN1bHQsIG1lc3NhZ2U6IFwiTm9kZShzKSBkdXBsaWNhdGVkXCIgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGR1cGxpY2F0ZV9ub2RlIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gT3BlbiBzY2VuZSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcIm9wZW5fc2NlbmVcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgaWYgKCFwYXlsb2FkLnV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3Npbmcgc2NlbmUgdXVpZFwiKTtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwib3Blbi1zY2VuZVwiLCBwYXlsb2FkLnV1aWQpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIlNjZW5lIG9wZW5lZFwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBvcGVuX3NjZW5lIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gTGlzdCBzY2VuZXMgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9zY2VuZXNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgbGlzdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCB7XG4gICAgICAgICAgICAgICAgZXh0bmFtZTogW1wiLnNjZW5lXCJdLFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgY29uc3QgYXJyID0gQXJyYXkuaXNBcnJheShsaXN0KSA/IGxpc3QgOiBbXTtcbiAgICAgICAgICAgICAgY29uc3QgbGltaXQgPSBwYXlsb2FkLmxpbWl0IGFzIG51bWJlciB8IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgY29uc3Qgb3V0ID0gdHlwZW9mIGxpbWl0ID09PSBcIm51bWJlclwiICYmIGxpbWl0ID4gMCA/IGFyci5zbGljZSgwLCBsaW1pdCkgOiBhcnI7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHNjZW5lczogb3V0LCBjb3VudDogb3V0Lmxlbmd0aCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnlfc2NlbmVzIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gTGlzdCB2YWxpZCBhc3NldHMgZm9yIGEgcmVzb3VyY2UgcHJvcGVydHktLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPSAocGF5bG9hZC51dWlkID8/IHBheWxvYWQubm9kZVV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IGNvbXBvbmVudCA9IHBheWxvYWQuY29tcG9uZW50ID8/IHBheWxvYWQuY29tcDtcbiAgICAgICAgICAgICAgY29uc3QgcHJvcGVydHkgPSAocGF5bG9hZC5wcm9wZXJ0eSA/PyBwYXlsb2FkLnByb3AgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IGxpbWl0ID0gdHlwZW9mIHBheWxvYWQubGltaXQgPT09IFwibnVtYmVyXCIgJiYgcGF5bG9hZC5saW1pdCA+IDAgPyBNYXRoLm1pbig1MDAsIE1hdGguZmxvb3IocGF5bG9hZC5saW1pdCkpIDogMjAwO1xuICAgICAgICAgICAgICBpZiAoIW5vZGVVdWlkIHx8ICFwcm9wZXJ0eSkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkIG9yIHByb3BlcnR5XCIpO1xuICAgICAgICAgICAgICBjb25zdCBub2RlRHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgbm9kZVV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgbGV0IHJlc29sdmVkID0gY29tcG9uZW50ICE9PSB1bmRlZmluZWQgJiYgY29tcG9uZW50ICE9PSBudWxsICYmIGNvbXBvbmVudCAhPT0gXCJcIlxuICAgICAgICAgICAgICAgID8gcmVzb2x2ZUNvbXBvbmVudFByb3BlcnR5UGF0aChub2RlRHVtcCwgY29tcG9uZW50LCBwcm9wZXJ0eSlcbiAgICAgICAgICAgICAgICA6IG51bGw7XG4gICAgICAgICAgICAgIGlmICghcmVzb2x2ZWQpIHJlc29sdmVkID0gcmVzb2x2ZUNvbXBvbmVudFByb3BlcnR5UGF0aEJ5UHJvcGVydHlPbmx5KG5vZGVEdW1wLCBwcm9wZXJ0eSk7XG4gICAgICAgICAgICAgIGlmICghcmVzb2x2ZWQpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wcyA9IG5vZGVEdW1wPy5fX2NvbXBzX187XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcExpc3QgPSBBcnJheS5pc0FycmF5KGNvbXBzKSA/IGNvbXBzIDogKGNvbXBzICYmIHR5cGVvZiBjb21wcyA9PT0gXCJvYmplY3RcIiA/IE9iamVjdC5rZXlzKGNvbXBzKS5maWx0ZXIoKGs6IHN0cmluZykgPT4gL15cXGQrJC8udGVzdChrKSkuc29ydCgoYSwgYikgPT4gcGFyc2VJbnQoYSwgMTApIC0gcGFyc2VJbnQoYiwgMTApKS5tYXAoKGs6IHN0cmluZykgPT4gKGNvbXBzIGFzIGFueSlba10pIDogW10pO1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBTdW1tYXJ5ID0gY29tcExpc3QubWFwKChjOiBhbnksIGk6IG51bWJlcikgPT4gYCR7aX06JHtnZXRDb21wVHlwZShjKSB8fCBcIj9cIn1gKS5qb2luKFwiLCBcIikgfHwgXCJub25lXCI7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBObyBjb21wb25lbnQvcHJvcGVydHk6IGNvbXBvbmVudD0ke2NvbXBvbmVudH0sIHByb3BlcnR5PSR7cHJvcGVydHl9LiBDb21wb25lbnRzOiAke2NvbXBTdW1tYXJ5fS4gVHJ5IHByb3BlcnR5IG5hbWUgb25seS5gKTtcbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBjb25zdCBkdW1wVHlwZSA9IHJlc29sdmVkLmR1bXBUeXBlIHx8IFwiY2MuQXNzZXRcIjtcbiAgICAgICAgICAgICAgY29uc3QgcXVlcnlPcHRzID0gZ2V0QXNzZXRRdWVyeU9wdGlvbnNCeUR1bXBUeXBlKGR1bXBUeXBlKTtcbiAgICAgICAgICAgICAgY29uc3Qgb3B0aW9uczogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7fTtcbiAgICAgICAgICAgICAgaWYgKHF1ZXJ5T3B0cy5leHRuYW1lKSBvcHRpb25zLmV4dG5hbWUgPSBxdWVyeU9wdHMuZXh0bmFtZTtcbiAgICAgICAgICAgICAgaWYgKHF1ZXJ5T3B0cy5jY1R5cGUpIG9wdGlvbnMuY2NUeXBlID0gcXVlcnlPcHRzLmNjVHlwZTtcbiAgICAgICAgICAgICAgbGV0IGxpc3QgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwgb3B0aW9ucykgYXMgYW55W107XG4gICAgICAgICAgICAgIGlmICghQXJyYXkuaXNBcnJheShsaXN0KSkgbGlzdCA9IFtdO1xuICAgICAgICAgICAgICBsaXN0ID0gbGlzdC5zbGljZSgwLCBsaW1pdCk7XG4gICAgICAgICAgICAgIGNvbnN0IG9wdGlvbnNMaXN0ID0gbGlzdC5tYXAoKGl0ZW06IGFueSwgaW5kZXg6IG51bWJlcikgPT4ge1xuICAgICAgICAgICAgICAgIGNvbnN0IHBhdGggPSBpdGVtLnBhdGggPz8gaXRlbS51cmwgPz8gXCJcIjtcbiAgICAgICAgICAgICAgICBjb25zdCBuYW1lID0gcGF0aCA/IHBhdGgucmVwbGFjZSgvXi4qWy9cXFxcXS8sIFwiXCIpLnJlcGxhY2UoL1xcLlteLl0rJC8sIFwiXCIpIDogYGl0ZW1fJHtpbmRleH1gO1xuICAgICAgICAgICAgICAgIHJldHVybiB7IGluZGV4LCB1dWlkOiBpdGVtLnV1aWQgPz8gaXRlbS52YWx1ZT8udXVpZCwgcGF0aCwgbmFtZSB9O1xuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgIHByb3BlcnR5VHlwZTogZHVtcFR5cGUsXG4gICAgICAgICAgICAgICAgaGludDogXCJVc2UgYXNzZXRVdWlkIC8geyBfX3V1aWRfXyB9IGZyb20gcXVlcnlfYXNzZXRzIG9yIGFzc2V0SW5kZXggKDAtYmFzZWQpIGZyb20gdGhpcyBsaXN0IHdoZW4gc2V0dGluZ1wiLFxuICAgICAgICAgICAgICAgIG9wdGlvbnM6IG9wdGlvbnNMaXN0LFxuICAgICAgICAgICAgICAgIGNvdW50OiBvcHRpb25zTGlzdC5sZW5ndGgsXG4gICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gU2V0IGFzc2V0IHJlZmVyZW5jZSBvbiBjb21wb25lbnQgcHJvcGVydHktLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInNldF9hc3NldF9yZWZlcmVuY2VcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPSAocGF5bG9hZC51dWlkID8/IHBheWxvYWQubm9kZVV1aWQgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGNvbnN0IHByb3BQYXRoID0gKHBheWxvYWQucGF0aCA/PyBwYXlsb2FkLnByb3BlcnR5UGF0aCA/PyBcIlwiKS50b1N0cmluZygpLnRyaW0oKTtcbiAgICAgICAgICAgICAgbGV0IGFzc2V0UmVmID0gcGF5bG9hZC5hc3NldFJlZiAhPSBudWxsICYmIHR5cGVvZiBwYXlsb2FkLmFzc2V0UmVmID09PSBcIm9iamVjdFwiID8gcGF5bG9hZC5hc3NldFJlZiA6IG51bGw7XG4gICAgICAgICAgICAgIGNvbnN0IGFzc2V0UmVmSnNvbiA9IHR5cGVvZiBwYXlsb2FkLmFzc2V0UmVmSnNvbiA9PT0gXCJzdHJpbmdcIiAmJiBwYXlsb2FkLmFzc2V0UmVmSnNvbi50cmltKCkgPyBwYXlsb2FkLmFzc2V0UmVmSnNvbi50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAoYXNzZXRSZWZKc29uKSB7XG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHBhcnNlZCA9IEpTT04ucGFyc2UoYXNzZXRSZWZKc29uKSBhcyBhbnk7XG4gICAgICAgICAgICAgICAgICBpZiAocGFyc2VkICYmIHR5cGVvZiBwYXJzZWQgPT09IFwib2JqZWN0XCIgJiYgXCJfX3V1aWRfX1wiIGluIHBhcnNlZCkgYXNzZXRSZWYgPSBwYXJzZWQ7XG4gICAgICAgICAgICAgICAgICBlbHNlIHRocm93IG5ldyBFcnJvcihcImFzc2V0UmVmSnNvbiBtdXN0IHBhcnNlIHRvIG9iamVjdCB3aXRoIF9fdXVpZF9fXCIpO1xuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGU6IGFueSkge1xuICAgICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBhc3NldFJlZkpzb24gcGFyc2UgZmFpbGVkOiAke2UubWVzc2FnZSB8fCBTdHJpbmcoZSl9YCk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGNvbnN0IGFzc2V0VXVpZFN0ciA9IHBheWxvYWQuYXNzZXRVdWlkICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5hc3NldFV1aWQpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGNvbnN0IGFzc2V0UGF0aFN0ciA9IHBheWxvYWQuYXNzZXRQYXRoICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5hc3NldFBhdGgpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGNvbnN0IGFzc2V0SW5kZXhOdW0gPSB0eXBlb2YgcGF5bG9hZC5hc3NldEluZGV4ID09PSBcIm51bWJlclwiID8gcGF5bG9hZC5hc3NldEluZGV4IDogdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBpZiAoYXNzZXRQYXRoU3RyKSB7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFxuICAgICAgICAgICAgICAgICAgXCJhc3NldFBhdGggaXMgbm90IHN1cHBvcnRlZCBmb3Igc2V0X2Fzc2V0X3JlZmVyZW5jZTsgdXNlIGFzc2V0VXVpZCwgYXNzZXRSZWYvYXNzZXRSZWZKc29uLCBvciBhc3NldEluZGV4IGZyb20gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9uc1wiLFxuICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgaWYgKCFub2RlVXVpZCB8fCAhcHJvcFBhdGgpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZCBvciBwYXRoXCIpO1xuICAgICAgICAgICAgICBsZXQgZHVtcFZhbHVlOiB7IHV1aWQ6IHN0cmluZzsgX191dWlkX186IHN0cmluZzsgW2s6IHN0cmluZ106IGFueSB9O1xuICAgICAgICAgICAgICBpZiAoYXNzZXRSZWYgIT09IG51bGwgJiYgKFwiX191dWlkX19cIiBpbiBhc3NldFJlZiB8fCBcInV1aWRcIiBpbiBhc3NldFJlZikpIHtcbiAgICAgICAgICAgICAgICBjb25zdCB1dWlkID0gcGFyc2VBbmRWYWxpZGF0ZVV1aWQoYXNzZXRSZWYsIFwiYXNzZXRSZWYudXVpZC9fX3V1aWRfX1wiKTtcbiAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB7IC4uLmFzc2V0UmVmLCB1dWlkLCBfX3V1aWRfXzogdXVpZCB9O1xuICAgICAgICAgICAgICB9IGVsc2UgaWYgKGFzc2V0VXVpZFN0cikge1xuICAgICAgICAgICAgICAgIGNvbnN0IHV1aWQgPSBwYXJzZUFuZFZhbGlkYXRlVXVpZChhc3NldFV1aWRTdHIsIFwiYXNzZXRVdWlkXCIpO1xuICAgICAgICAgICAgICAgIGR1bXBWYWx1ZSA9IHsgdXVpZCwgX191dWlkX186IHV1aWQgfTtcbiAgICAgICAgICAgICAgfSBlbHNlIGlmIChhc3NldEluZGV4TnVtICE9PSB1bmRlZmluZWQpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBub2RlRHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgbm9kZVV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wcyA9IG5vZGVEdW1wICYmIG5vZGVEdW1wLl9fY29tcHNfXztcbiAgICAgICAgICAgICAgICBjb25zdCBtID0gcHJvcFBhdGgubWF0Y2goL2NvbXBvbmVudHNcXC8oXFxkKylcXC9fX3ZhbHVlX19cXC8oLispLykgfHwgcHJvcFBhdGgubWF0Y2goL19fY29tcHNfX1xcLihcXGQrKVxcLnZhbHVlXFwuKC4rKS8pIHx8IHByb3BQYXRoLm1hdGNoKC9fX2NvbXBzX19cXC4oXFxkKylcXC4oLispLyk7XG4gICAgICAgICAgICAgICAgbGV0IGR1bXBUeXBlRm9yUXVlcnkgPSBcImNjLkFzc2V0XCI7XG4gICAgICAgICAgICAgICAgaWYgKEFycmF5LmlzQXJyYXkoY29tcHMpICYmIG0pIHtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IGNvbXAgPSBjb21wc1twYXJzZUludChtWzFdLCAxMCldO1xuICAgICAgICAgICAgICAgICAgY29uc3QgdmFsdWVPYmogPSBjb21wICYmIChjb21wLl9fdmFsdWVfXyAhPT0gdW5kZWZpbmVkID8gY29tcC5fX3ZhbHVlX18gOiBjb21wLnZhbHVlKTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IGV4aXN0aW5nID0gdmFsdWVPYmogJiYgdmFsdWVPYmpbbVsyXS50cmltKCldO1xuICAgICAgICAgICAgICAgICAgaWYgKGV4aXN0aW5nICYmIHR5cGVvZiBleGlzdGluZyA9PT0gXCJvYmplY3RcIiAmJiBleGlzdGluZy50eXBlKSBkdW1wVHlwZUZvclF1ZXJ5ID0gZXhpc3RpbmcudHlwZTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgY29uc3QgcXVlcnlPcHRzID0gZ2V0QXNzZXRRdWVyeU9wdGlvbnNCeUR1bXBUeXBlKGR1bXBUeXBlRm9yUXVlcnkpO1xuICAgICAgICAgICAgICAgIGxldCBsaXN0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXRzXCIsIHF1ZXJ5T3B0cykgYXMgYW55W107XG4gICAgICAgICAgICAgICAgaWYgKCFBcnJheS5pc0FycmF5KGxpc3QpKSBsaXN0ID0gW107XG4gICAgICAgICAgICAgICAgY29uc3Qgb3B0aW9uc0xpc3QgPSBsaXN0Lm1hcCgoaXRlbTogYW55KSA9PiAoeyB1dWlkOiBpdGVtLnV1aWQgPz8gaXRlbS52YWx1ZT8udXVpZCwgcGF0aDogaXRlbS5wYXRoID8/IGl0ZW0udXJsIH0pKTtcbiAgICAgICAgICAgICAgICBjb25zdCB1dWlkID0gYXdhaXQgcmVzb2x2ZUFzc2V0UGF0aFRvVXVpZChhc3NldEluZGV4TnVtLCB7IG9wdGlvbnNMaXN0IH0pO1xuICAgICAgICAgICAgICAgIGR1bXBWYWx1ZSA9IHsgdXVpZCwgX191dWlkX186IHV1aWQgfTtcbiAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoXCJQcm92aWRlIG9uZSBvZiBhc3NldFJlZiwgYXNzZXRSZWZKc29uLCBhc3NldFV1aWQsIG9yIGFzc2V0SW5kZXhcIik7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgaWYgKHByb3BQYXRoLnRvTG93ZXJDYXNlKCkuaW5jbHVkZXMoXCJzcHJpdGVmcmFtZVwiKSAmJiAhZHVtcFZhbHVlLl9fdXVpZF9fLmluY2x1ZGVzKFwiQFwiKSkge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCByZXNvbHZlZCA9IGF3YWl0IHJlc29sdmVTcHJpdGVGcmFtZVV1aWQoZHVtcFZhbHVlLl9fdXVpZF9fKTtcbiAgICAgICAgICAgICAgICAgIGR1bXBWYWx1ZSA9IHsgdXVpZDogcmVzb2x2ZWQsIF9fdXVpZF9fOiByZXNvbHZlZCB9O1xuICAgICAgICAgICAgICAgIH0gY2F0Y2ggKGU6IGFueSkge1xuICAgICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICAgIHN0YXR1czogXCJlcnJvclwiLFxuICAgICAgICAgICAgICAgICAgICBhY3Rpb246IFwic2V0X2Fzc2V0X3JlZmVyZW5jZVwiLFxuICAgICAgICAgICAgICAgICAgICBtZXNzYWdlOiBlLm1lc3NhZ2UgfHwgXCJTcHJpdGVGcmFtZSByZXNvbHZlIGZhaWxlZFwiLFxuICAgICAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgICAgICByZWFzb246IFwicmVzb3VyY2Vfbm90X2ZvdW5kX29yX2ludmFsaWRcIixcbiAgICAgICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgbGV0IGR1bXBUeXBlID0gXCJjYy5Bc3NldFwiO1xuICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGNvbnN0IG5vZGVEdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCBub2RlVXVpZCkgYXMgYW55O1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBzID0gbm9kZUR1bXAgJiYgbm9kZUR1bXAuX19jb21wc19fO1xuICAgICAgICAgICAgICAgIGNvbnN0IG0gPSBwcm9wUGF0aC5tYXRjaCgvY29tcG9uZW50c1xcLyhcXGQrKVxcL19fdmFsdWVfX1xcLyguKykvKSB8fCBwcm9wUGF0aC5tYXRjaCgvX19jb21wc19fXFwuKFxcZCspXFwudmFsdWVcXC4oLispLykgfHwgcHJvcFBhdGgubWF0Y2goL19fY29tcHNfX1xcLihcXGQrKVxcLiguKykvKTtcbiAgICAgICAgICAgICAgICBpZiAoQXJyYXkuaXNBcnJheShjb21wcykgJiYgbSkge1xuICAgICAgICAgICAgICAgICAgY29uc3QgY29tcElkeCA9IHBhcnNlSW50KG1bMV0sIDEwKTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IHByb3BOYW1lID0gbVsyXS50cmltKCk7XG4gICAgICAgICAgICAgICAgICBjb25zdCBjb21wID0gY29tcHNbY29tcElkeF07XG4gICAgICAgICAgICAgICAgICBjb25zdCB2YWx1ZU9iaiA9IGNvbXAgJiYgKGNvbXAuX192YWx1ZV9fICE9PSB1bmRlZmluZWQgPyBjb21wLl9fdmFsdWVfXyA6IGNvbXAudmFsdWUpO1xuICAgICAgICAgICAgICAgICAgY29uc3QgZXhpc3RpbmcgPSB2YWx1ZU9iaiAmJiB2YWx1ZU9ialtwcm9wTmFtZV07XG4gICAgICAgICAgICAgICAgICBpZiAoZXhpc3RpbmcgJiYgdHlwZW9mIGV4aXN0aW5nID09PSBcIm9iamVjdFwiICYmIGV4aXN0aW5nLnR5cGUpIGR1bXBUeXBlID0gZXhpc3RpbmcudHlwZTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH0gY2F0Y2ggKF8pIHt9XG4gICAgICAgICAgICAgIGNvbnN0IGR1bXAgPSB7IHR5cGU6IGR1bXBUeXBlLCB2YWx1ZTogZHVtcFZhbHVlIH0gYXMgYW55O1xuICAgICAgICAgICAgICBjb25zdCBwYXRoc1RvVHJ5OiBzdHJpbmdbXSA9IFtdO1xuICAgICAgICAgICAgICBjb25zdCBwYXRoTWF0Y2ggPSBwcm9wUGF0aC5tYXRjaCgvY29tcG9uZW50c1xcLyhcXGQrKVxcL19fdmFsdWVfX1xcLyguKykvKTtcbiAgICAgICAgICAgICAgaWYgKHBhdGhNYXRjaCkge1xuICAgICAgICAgICAgICAgIHBhdGhzVG9UcnkucHVzaChgX19jb21wc19fLiR7cGF0aE1hdGNoWzFdfS4ke3BhdGhNYXRjaFsyXX1gKTsgLy8gcHJlZmVyIG5hdGl2ZSBwYXRoXG4gICAgICAgICAgICAgICAgcGF0aHNUb1RyeS5wdXNoKGBfX2NvbXBzX18uJHtwYXRoTWF0Y2hbMV19LnZhbHVlLiR7cGF0aE1hdGNoWzJdfWApO1xuICAgICAgICAgICAgICAgIHBhdGhzVG9UcnkucHVzaChwcm9wUGF0aCk7XG4gICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgY29uc3QgZG90TWF0Y2ggPSBwcm9wUGF0aC5tYXRjaCgvX19jb21wc19fXFwuKFxcZCspXFwudmFsdWVcXC4oLispLyk7XG4gICAgICAgICAgICAgICAgaWYgKGRvdE1hdGNoKSB7XG4gICAgICAgICAgICAgICAgICBwYXRoc1RvVHJ5LnB1c2goYF9fY29tcHNfXy4ke2RvdE1hdGNoWzFdfS4ke2RvdE1hdGNoWzJdfWApO1xuICAgICAgICAgICAgICAgICAgcGF0aHNUb1RyeS5wdXNoKHByb3BQYXRoKTtcbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgcGF0aHNUb1RyeS5wdXNoKHByb3BQYXRoKTsgLy8gbmF0aXZlIG9yIG90aGVyIHBhdGggZm9ybWF0XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGxldCBvayA9IGZhbHNlO1xuICAgICAgICAgICAgICBmb3IgKGNvbnN0IHAgb2YgcGF0aHNUb1RyeSkge1xuICAgICAgICAgICAgICAgIG9rID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHsgdXVpZDogbm9kZVV1aWQsIHBhdGg6IHAsIGR1bXAsIHJlY29yZDogdHJ1ZSB9KTtcbiAgICAgICAgICAgICAgICBpZiAob2sgPT09IHRydWUpIGJyZWFrO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmIChvayAhPT0gdHJ1ZSkgdGhyb3cgbmV3IEVycm9yKFwic2V0LXByb3BlcnR5IGZhaWxlZCBhZnRlciBwYXRoIGF0dGVtcHRzOyBmb3IgU3ByaXRlIHVzZSBzZXRfY29tcG9uZW50X3Byb3BlcnR5IHdpdGggdmFsdWUgeyBfX3V1aWRfXyB9XCIpO1xuICAgICAgICAgICAgICBub3RpZnlTY2VuZU5vZGVDaGFuZ2VkKG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJBc3NldCByZWZlcmVuY2Ugc2V0XCIsIHNldF9zdGF0dXM6IFwic3VjY2Vzc1wiLCBkdW1wVHlwZSwgcGF0aF91c2VkOiBwYXRoc1RvVHJ5WzBdIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcImVycm9yXCIsXG4gICAgICAgICAgICAgICAgYWN0aW9uOiBcInNldF9hc3NldF9yZWZlcmVuY2VcIixcbiAgICAgICAgICAgICAgICBtZXNzYWdlOiBgc2V0X2Fzc2V0X3JlZmVyZW5jZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCxcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgIHJlYXNvbjogL1xcdTRlMGRcXHU1YjU4XFx1NTcyOHx1bmRlZmluZWR8d2lkdGh8cmVzb3VyY2UvLnRlc3QoU3RyaW5nKGVyci5tZXNzYWdlKSkgPyBcInJlc291cmNlX25vdF9mb3VuZF9vcl9pbnZhbGlkXCIgOiBcImVuZ2luZV9lcnJvclwiLFxuICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFNldCBjb21wb25lbnQgcHJvcGVydHkgYnkgaW5kZXggb3IgdHlwZS0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwic2V0X2NvbXBvbmVudF9wcm9wZXJ0eVwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBub2RlVXVpZCA9IChwYXlsb2FkLnV1aWQgPz8gcGF5bG9hZC5ub2RlVXVpZCA/PyBwYXlsb2FkLm5vZGVfdXVpZCA/PyBwYXlsb2FkLm5vZGVJZCA/PyBcIlwiKS50b1N0cmluZygpLnRyaW0oKTtcbiAgICAgICAgICAgICAgY29uc3QgY29tcG9uZW50ID0gcGF5bG9hZC5jb21wb25lbnQgPz8gcGF5bG9hZC5jb21wO1xuICAgICAgICAgICAgICBjb25zdCBwcm9wZXJ0eSA9IChwYXlsb2FkLnByb3BlcnR5ID8/IHBheWxvYWQucHJvcCA/PyBwYXlsb2FkLm5hbWUgPz8gXCJcIikudG9TdHJpbmcoKS50cmltKCk7XG4gICAgICAgICAgICAgIGxldCB2YWx1ZSA9IHBheWxvYWQudmFsdWU7XG4gICAgICAgICAgICAgIGNvbnNvbGUubG9nKFwiW01DUCBCcmlkZ2VdIHNldF9jb21wb25lbnRfcHJvcGVydHk6IGNvbXBvbmVudD1cIiArIFN0cmluZyhjb21wb25lbnQpICsgXCIgcHJvcGVydHk9XCIgKyBwcm9wZXJ0eSArIFwiIHZhbHVlPVwiICsgSlNPTi5zdHJpbmdpZnkodmFsdWUpKTtcbiAgICAgICAgICAgICAgY29uc3QgdmFsdWVKc29uID0gdHlwZW9mIHBheWxvYWQudmFsdWVKc29uID09PSBcInN0cmluZ1wiICYmIHBheWxvYWQudmFsdWVKc29uLnRyaW0oKSA/IHBheWxvYWQudmFsdWVKc29uLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICh2YWx1ZUpzb24pIHtcbiAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgY29uc3QgcGFyc2VkID0gSlNPTi5wYXJzZSh2YWx1ZUpzb24pIGFzIGFueTtcbiAgICAgICAgICAgICAgICAgIGlmIChwYXJzZWQgIT0gbnVsbCAmJiB0eXBlb2YgcGFyc2VkID09PSBcIm9iamVjdFwiICYmIFwidHlwZVwiIGluIHBhcnNlZCAmJiBcInZhbHVlXCIgaW4gcGFyc2VkKSB7XG4gICAgICAgICAgICAgICAgICAgIHZhbHVlID0gcGFyc2VkO1xuICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgdmFsdWUgPSBwYXJzZWQ7XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoZTogYW55KSB7XG4gICAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYHZhbHVlSnNvbiBwYXJzZSBmYWlsZWQ6ICR7ZS5tZXNzYWdlIHx8IFN0cmluZyhlKX1gKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgY29uc3QgZXhwbGljaXRUeXBlID0gcGF5bG9hZC50eXBlICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC50eXBlKS50cmltKCkgOiB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGNvbnN0IGFzc2V0UGF0aFN0ciA9IHBheWxvYWQuYXNzZXRQYXRoICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5hc3NldFBhdGgpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGNvbnN0IGFzc2V0SW5kZXhOdW0gPSB0eXBlb2YgcGF5bG9hZC5hc3NldEluZGV4ID09PSBcIm51bWJlclwiID8gcGF5bG9hZC5hc3NldEluZGV4IDogdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBpZiAoYXNzZXRQYXRoU3RyKSB7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFxuICAgICAgICAgICAgICAgICAgXCJhc3NldFBhdGggaXMgbm90IHN1cHBvcnRlZCBmb3Igc2V0X2NvbXBvbmVudF9wcm9wZXJ0eTsgdXNlIHZhbHVlIG9yIHZhbHVlSnNvbiB3aXRoIGEgVVVJRCAvIHsgX191dWlkX18gfSwgb3IgYXNzZXRJbmRleCBmcm9tIHF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnNcIixcbiAgICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmICghbm9kZVV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZCAobm9kZVV1aWQvbm9kZUlkKVwiKTtcbiAgICAgICAgICAgICAgaWYgKHByb3BlcnR5ID09PSBcIlwiKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHByb3BlcnR5IChlLmcuIHNwcml0ZUZyYW1lLCBjb2xvcilcIik7XG4gICAgICAgICAgICAgIGlmIChjb21wb25lbnQgPT09IHVuZGVmaW5lZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBjb21wb25lbnQgKGluZGV4IG9yIHR5cGUgZS5nLiBjYy5TcHJpdGUpXCIpO1xuICAgICAgICAgICAgICBjb25zdCBub2RlRHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgbm9kZVV1aWQpIGFzIGFueTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzb2x2ZWQgPSByZXNvbHZlQ29tcG9uZW50UHJvcGVydHlQYXRoKG5vZGVEdW1wLCBjb21wb25lbnQsIHByb3BlcnR5KTtcbiAgICAgICAgICAgICAgaWYgKCFyZXNvbHZlZCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGNvbXBzID0gbm9kZUR1bXA/Ll9fY29tcHNfXztcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wTGlzdCA9IEFycmF5LmlzQXJyYXkoY29tcHMpID8gY29tcHMgOiAoY29tcHMgJiYgdHlwZW9mIGNvbXBzID09PSBcIm9iamVjdFwiID8gT2JqZWN0LmtleXMoY29tcHMpLmZpbHRlcigoazogc3RyaW5nKSA9PiAvXlxcZCskLy50ZXN0KGspKS5zb3J0KChhLCBiKSA9PiBwYXJzZUludChhLCAxMCkgLSBwYXJzZUludChiLCAxMCkpLm1hcCgoazogc3RyaW5nKSA9PiAoY29tcHMgYXMgYW55KVtrXSkgOiBbXSk7XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcFN1bW1hcnkgPSBjb21wTGlzdC5tYXAoKGM6IGFueSwgaTogbnVtYmVyKSA9PiBgJHtpfToke2dldENvbXBUeXBlKGMpIHx8IFwiP1wifWApLmpvaW4oXCIsIFwiKSB8fCBcIm5vbmVcIjtcbiAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYE5vIGNvbXBvbmVudC9wcm9wZXJ0eTogY29tcG9uZW50PSR7Y29tcG9uZW50fSwgcHJvcGVydHk9JHtwcm9wZXJ0eX0uIENvbXBvbmVudHM6ICR7Y29tcFN1bW1hcnl9LiBVc2UgY29tcG9uZW50IGluZGV4IG9yIGFkZF9jb21wb25lbnQgZmlyc3QuYCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgLy8gUmVzb2x2ZSBhc3NldCBmcm9tIGFzc2V0SW5kZXggd2hlbiB2YWx1ZSBvbWl0dGVkIChwcm9qZWN0IGZpbGUgcGF0aHMgYXJlIG5vdCBzdXBwb3J0ZWQpXG4gICAgICAgICAgICAgIGNvbnN0IGFzc2V0SGludCA9IGBGb3IgJHtwcm9wZXJ0eX0gcGFzcyB2YWx1ZSBvciB2YWx1ZUpzb24gYXMgYXNzZXQgdXVpZCBzdHJpbmcgb3IgeyBfX3V1aWRfXyB9IChmcm9tIHF1ZXJ5X2Fzc2V0cyksIG9yIGFzc2V0SW5kZXggaW50byBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zIGxpc3RgO1xuICAgICAgICAgICAgICBjb25zdCB0YXJnZXREdW1wVHlwZSA9IGV4cGxpY2l0VHlwZSB8fCByZXNvbHZlZC5kdW1wVHlwZSB8fCBcImNjLkFzc2V0XCI7XG4gICAgICAgICAgICAgIGlmICh2YWx1ZSA9PT0gdW5kZWZpbmVkICYmIGFzc2V0SW5kZXhOdW0gIT09IHVuZGVmaW5lZCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IHRyZWF0QXNBc3NldCA9IHJlc29sdmVkLmlzQXNzZXQgfHwgL3Nwcml0ZWZyYW1lfHNwcml0ZV9mcmFtZXx0ZXh0dXJlfGltYWdlfHByZWZhYnxjbGlwfGZvbnR8bWF0ZXJpYWx8YXRsYXMvaS50ZXN0KHByb3BlcnR5KTtcbiAgICAgICAgICAgICAgICBpZiAodHJlYXRBc0Fzc2V0KSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCBxdWVyeU9wdHMgPSBnZXRBc3NldFF1ZXJ5T3B0aW9uc0J5RHVtcFR5cGUocmVzb2x2ZWQuZHVtcFR5cGUgfHwgXCJjYy5Bc3NldFwiKTtcbiAgICAgICAgICAgICAgICAgIGxldCBsaXN0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXRzXCIsIHF1ZXJ5T3B0cykgYXMgYW55W107XG4gICAgICAgICAgICAgICAgICBpZiAoIUFycmF5LmlzQXJyYXkobGlzdCkpIGxpc3QgPSBbXTtcbiAgICAgICAgICAgICAgICAgIGNvbnN0IG9wdGlvbnNMaXN0ID0gbGlzdC5tYXAoKGl0ZW06IGFueSkgPT4gKHsgdXVpZDogaXRlbS51dWlkID8/IGl0ZW0udmFsdWU/LnV1aWQsIHBhdGg6IGl0ZW0ucGF0aCA/PyBpdGVtLnVybCB9KSk7XG4gICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICB2YWx1ZSA9IGF3YWl0IHJlc29sdmVBc3NldFBhdGhUb1V1aWQoYXNzZXRJbmRleE51bSEsIHsgb3B0aW9uc0xpc3QsIGFzc2V0VHlwZTogdGFyZ2V0RHVtcFR5cGUgfSk7XG4gICAgICAgICAgICAgICAgICB9IGNhdGNoIChlOiBhbnkpIHtcbiAgICAgICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBhc3NldEluZGV4ICR7YXNzZXRJbmRleE51bX0gaW52YWxpZC4gJHtlLm1lc3NhZ2UgfHwgXCJcIn0uICR7YXNzZXRIaW50fWApO1xuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICBpZiAodmFsdWUgPT09IHVuZGVmaW5lZCkgdGhyb3cgbmV3IEVycm9yKGBNaXNzaW5nIHZhbHVlLCB2YWx1ZUpzb24sIG9yIGFzc2V0SW5kZXguICR7YXNzZXRIaW50fWApO1xuICAgICAgICAgICAgICBjb25zdCBjb21wID0gbm9kZUR1bXA/Ll9fY29tcHNfXz8uW3Jlc29sdmVkLmluZGV4XTtcbiAgICAgICAgICAgICAgY29uc3QgY29tcFR5cGUgPSBnZXRDb21wVHlwZShjb21wIHx8IG51bGwpO1xuICAgICAgICAgICAgICBjb25zdCBpc1dpZGdldEFsaWduID0gL3dpZGdldHx1aXdpZGdldC9pLnRlc3QoU3RyaW5nKGNvbXBUeXBlKSkgJiYgL15pc0FsaWduJC9pLnRlc3QoU3RyaW5nKHByb3BlcnR5KS50cmltKCkpO1xuICAgICAgICAgICAgICBjb25zdCBpc0xhYmVsU3RyaW5nID1cbiAgICAgICAgICAgICAgICAocHJvcGVydHkudG9Mb3dlckNhc2UoKSA9PT0gXCJzdHJpbmdcIiAmJiAvbGFiZWwvaS50ZXN0KGNvbXBUeXBlKSkgfHxcbiAgICAgICAgICAgICAgICAocHJvcGVydHkudG9Mb3dlckNhc2UoKSA9PT0gXCJzdHJpbmdcIiAmJiB0eXBlb2YgdmFsdWUgPT09IFwic3RyaW5nXCIpO1xuICAgICAgICAgICAgICBjb25zdCBpc0Z1bGxEdW1wID0gdmFsdWUgIT0gbnVsbCAmJiB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgXCJ0eXBlXCIgaW4gdmFsdWUgJiYgXCJ2YWx1ZVwiIGluIHZhbHVlO1xuICAgICAgICAgICAgICBsZXQgZHVtcDogeyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duIH07XG4gICAgICAgICAgICAgIGlmIChpc0Z1bGxEdW1wKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgdiA9ICh2YWx1ZSBhcyBhbnkpLnZhbHVlO1xuICAgICAgICAgICAgICAgIGlmICh2ICE9IG51bGwgJiYgdHlwZW9mIHYgPT09IFwib2JqZWN0XCIgJiYgXCJfX3V1aWRfX1wiIGluIHYpIHBhcnNlQW5kVmFsaWRhdGVVdWlkKHYsIFwidmFsdWVKc29uLnZhbHVlLl9fdXVpZF9fXCIpO1xuICAgICAgICAgICAgICAgIGR1bXAgPSB2YWx1ZSBhcyB7IHR5cGU6IHN0cmluZzsgdmFsdWU6IHVua25vd24gfTtcbiAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBjb25zdCBpc0Fzc2V0QnlPYmplY3QgPSB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgdmFsdWUgIT09IG51bGwgJiYgKFwiX191dWlkX19cIiBpbiB2YWx1ZSB8fCBcInV1aWRcIiBpbiB2YWx1ZSk7XG4gICAgICAgICAgICAgICAgY29uc3QgaXNBc3NldEJ5U3RyaW5nID0gdHlwZW9mIHZhbHVlID09PSBcInN0cmluZ1wiICYmIHZhbHVlLmxlbmd0aCA+PSAyMiAmJiAvXlthLWYwLTlcXC0rXFwvX0BdKyQvaS50ZXN0KHZhbHVlKTtcbiAgICAgICAgICAgICAgICBjb25zdCBpc0Fzc2V0VmFsdWUgPSAhaXNMYWJlbFN0cmluZyAmJiAocmVzb2x2ZWQuaXNBc3NldCB8fCBpc0Fzc2V0QnlPYmplY3QgfHwgaXNBc3NldEJ5U3RyaW5nKTtcbiAgICAgICAgICAgICAgICBjb25zdCBkdW1wVHlwZSA9IHRvQ29jb3NEdW1wVHlwZSh2YWx1ZSwgZXhwbGljaXRUeXBlIHx8IHJlc29sdmVkLmR1bXBUeXBlLCBwcm9wZXJ0eSk7XG4gICAgICAgICAgICAgICAgbGV0IGR1bXBWYWx1ZTogdW5rbm93bjtcbiAgICAgICAgICAgICAgICBpZiAoaXNBc3NldFZhbHVlKSB7XG4gICAgICAgICAgICAgICAgICBsZXQgdXVpZCA9IHBhcnNlQW5kVmFsaWRhdGVVdWlkKHZhbHVlLCBgdmFsdWUgZm9yIFske3Byb3BlcnR5fV0gKHV1aWQgc3RyaW5nIG9yIG9iamVjdClgKTtcbiAgICAgICAgICAgICAgICAgIGlmIChkdW1wVHlwZSA9PT0gXCJjYy5TcHJpdGVGcmFtZVwiICYmICF1dWlkLmluY2x1ZGVzKFwiQFwiKSkge1xuICAgICAgICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgICAgICAgIHV1aWQgPSBhd2FpdCByZXNvbHZlU3ByaXRlRnJhbWVVdWlkKHV1aWQpO1xuICAgICAgICAgICAgICAgICAgICB9IGNhdGNoIChlOiBhbnkpIHtcbiAgICAgICAgICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIGFjdGlvbjogXCJzZXRfY29tcG9uZW50X3Byb3BlcnR5XCIsXG4gICAgICAgICAgICAgICAgICAgICAgICBtZXNzYWdlOiBlLm1lc3NhZ2UgfHwgXCJTcHJpdGVGcmFtZSByZXNvbHZlIGZhaWxlZFwiLFxuICAgICAgICAgICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICAgICAgICAgIHJlYXNvbjogXCJyZXNvdXJjZV9ub3RfZm91bmRfb3JfaW52YWxpZFwiLFxuICAgICAgICAgICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgIGlmIChpc0Fzc2V0QnlPYmplY3QgJiYgdmFsdWUgIT09IG51bGwgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgICAgICAgICAgICAgIGR1bXBWYWx1ZSA9IHsgLi4udmFsdWUsIHV1aWQsIF9fdXVpZF9fOiB1dWlkIH07XG4gICAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgICBkdW1wVmFsdWUgPSB7IHV1aWQsIF9fdXVpZF9fOiB1dWlkIH07XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgIGR1bXBWYWx1ZSA9IHZhbHVlO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBkdW1wID0geyB0eXBlOiBkdW1wVHlwZSwgdmFsdWU6IGR1bXBWYWx1ZSB9IGFzIGFueTtcbiAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgIGNvbnN0IHNldE9uZSA9IGFzeW5jIChwYXRoU2xhc2g6IHN0cmluZywgZDogeyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duIH0pID0+IHtcbiAgICAgICAgICAgICAgICBjb25zdCBwYXRoRGlyZWN0ID0gcGF0aFNsYXNoLnJlcGxhY2UoXCJjb21wb25lbnRzL1wiLCBcIl9fY29tcHNfXy5cIikucmVwbGFjZShcIi9fX3ZhbHVlX18vXCIsIFwiLlwiKTtcbiAgICAgICAgICAgICAgICBjb25zdCBwYXRoRG90ID0gcGF0aFNsYXNoLnJlcGxhY2UoL1xcLy9nLCBcIi5cIikucmVwbGFjZShcImNvbXBvbmVudHMuXCIsIFwiX19jb21wc19fLlwiKS5yZXBsYWNlKFwiLl9fdmFsdWVfXy5cIiwgXCIudmFsdWUuXCIpO1xuXG4gICAgICAgICAgICAgICAgaWYgKGdldEJyaWRnZURlYnVnKCkpIHtcbiAgICAgICAgICAgICAgICAgIGNvbnNvbGUubG9nKGBcXG5bTUNQIEJyaWRnZSBEZWJ1Z10gPT09IHNldC1wcm9wZXJ0eSB3cml0ZSA9PT1gKTtcbiAgICAgICAgICAgICAgICAgIGNvbnNvbGUubG9nKGBbTUNQIEJyaWRnZSBEZWJ1Z10gbm9kZSB1dWlkOiAke25vZGVVdWlkfWApO1xuICAgICAgICAgICAgICAgICAgY29uc29sZS5sb2coYFtNQ1AgQnJpZGdlIERlYnVnXSBkdW1wOmAsIEpTT04uc3RyaW5naWZ5KGQpKTtcbiAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICBsZXQgb2sxID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHsgdXVpZDogbm9kZVV1aWQsIHBhdGg6IHBhdGhEaXJlY3QsIGR1bXA6IGQgYXMgYW55LCByZWNvcmQ6IHRydWUgfSk7XG4gICAgICAgICAgICAgICAgaWYgKGdldEJyaWRnZURlYnVnKCkpIGNvbnNvbGUubG9nKGBbTUNQIEJyaWRnZSBEZWJ1Z10gcGF0aDEgWyR7cGF0aERpcmVjdH1dID0+ICR7b2sxfWApO1xuICAgICAgICAgICAgICAgIGlmIChvazEgPT09IHRydWUpIHJldHVybiB0cnVlO1xuXG4gICAgICAgICAgICAgICAgbGV0IG9rMiA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7IHV1aWQ6IG5vZGVVdWlkLCBwYXRoOiBwYXRoU2xhc2gsIGR1bXA6IGQgYXMgYW55LCByZWNvcmQ6IHRydWUgfSk7XG4gICAgICAgICAgICAgICAgaWYgKGdldEJyaWRnZURlYnVnKCkpIGNvbnNvbGUubG9nKGBbTUNQIEJyaWRnZSBEZWJ1Z10gcGF0aDIgWyR7cGF0aFNsYXNofV0gPT4gJHtvazJ9YCk7XG4gICAgICAgICAgICAgICAgaWYgKG9rMiA9PT0gdHJ1ZSkgcmV0dXJuIHRydWU7XG5cbiAgICAgICAgICAgICAgICBsZXQgb2szID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHsgdXVpZDogbm9kZVV1aWQsIHBhdGg6IHBhdGhEb3QsIGR1bXA6IGQgYXMgYW55LCByZWNvcmQ6IHRydWUgfSk7XG4gICAgICAgICAgICAgICAgaWYgKGdldEJyaWRnZURlYnVnKCkpIGNvbnNvbGUubG9nKGBbTUNQIEJyaWRnZSBEZWJ1Z10gcGF0aDMgWyR7cGF0aERvdH1dID0+ICR7b2szfWApO1xuICAgICAgICAgICAgICAgIHJldHVybiBvazMgPT09IHRydWU7XG4gICAgICAgICAgICAgIH07XG5cbiAgICAgICAgICAgICAgaWYgKGlzV2lkZ2V0QWxpZ24gJiYgKHZhbHVlID09PSB0cnVlIHx8IHZhbHVlID09PSBmYWxzZSkpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBiYXNlID0gYGNvbXBvbmVudHMvJHtyZXNvbHZlZC5pbmRleH0vX192YWx1ZV9fYDtcbiAgICAgICAgICAgICAgICBjb25zdCBib29sRHVtcCA9IHsgdHlwZTogXCJjYy5Cb29sZWFuXCIsIHZhbHVlIH0gYXMgY29uc3Q7XG4gICAgICAgICAgICAgICAgY29uc3QgcHJvcHMgPSBbXCJpc0FsaWduTGVmdFwiLCBcImlzQWxpZ25SaWdodFwiLCBcImlzQWxpZ25Ub3BcIiwgXCJpc0FsaWduQm90dG9tXCJdO1xuICAgICAgICAgICAgICAgIGxldCBhbGxPayA9IHRydWU7XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBwcm9wIG9mIHByb3BzKSB7XG4gICAgICAgICAgICAgICAgICBjb25zdCBvayA9IGF3YWl0IHNldE9uZShgJHtiYXNlfS8ke3Byb3B9YCwgYm9vbER1bXApO1xuICAgICAgICAgICAgICAgICAgaWYgKCFvaykgYWxsT2sgPSBmYWxzZTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgaWYgKCFhbGxPaykgdGhyb3cgbmV3IEVycm9yKFwiV2lkZ2V0IGFsaWduIHBhcnRpYWxseSBmYWlsZWQ7IHNldCBpc0FsaWduKiBpbmRpdmlkdWFsbHlcIik7XG4gICAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIldpZGdldCBlZGdlIGFsaWduIGZsYWdzIHNldFwiIH0pKTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICBsZXQgb2sgPSBhd2FpdCBzZXRPbmUocmVzb2x2ZWQucGF0aFNsYXNoLCBkdW1wKTtcbiAgICAgICAgICAgICAgaWYgKCFvaykgdGhyb3cgbmV3IEVycm9yKGBTZXQgZmFpbGVkOyBpbnNwZWN0IG5vZGUgZHVtcCB3aXRoIHF1ZXJ5X25vZGVfaW5mb2ApO1xuICAgICAgICAgICAgICBub3RpZnlTY2VuZU5vZGVDaGFuZ2VkKG5vZGVVdWlkKTtcbiAgICAgICAgICAgICAgY29uc3QgdmFsID0gbm9kZUR1bXA/LnZhbHVlID8/IG5vZGVEdW1wO1xuICAgICAgICAgICAgICBjb25zdCBub2RlTmFtZSA9ICh2YWw/Lm5hbWUgIT0gbnVsbCkgPyAodHlwZW9mIHZhbC5uYW1lID09PSBcIm9iamVjdFwiICYmIHZhbC5uYW1lPy52YWx1ZSAhPSBudWxsID8gdmFsLm5hbWUudmFsdWUgOiB2YWwubmFtZSkgOiAobm9kZUR1bXA/Lm5hbWUgPz8gXCJcIik7XG4gICAgICAgICAgICAgIGNvbnN0IGlzQ2FudmFzQ29udGVudFNpemUgPSByZXNvbHZlZC5pbmRleCA9PT0gMCAmJiAvY29udGVudFNpemUvaS50ZXN0KHByb3BlcnR5KSAmJiAvXmNhbnZhcyQvaS50ZXN0KFN0cmluZyhub2RlTmFtZSkudHJpbSgpKTtcbiAgICAgICAgICAgICAgY29uc3Qgd2FybmluZyA9IGlzQ2FudmFzQ29udGVudFNpemVcbiAgICAgICAgICAgICAgICA/IFwiQ2FudmFzIGNvbnRlbnRTaXplIG1heSBiZSBvdmVycmlkZGVuIGJ5IGRlc2lnbiByZXNvbHV0aW9uOyBwZXJzaXN0IHZpYSBzZXRfcHJvamVjdF9jb25maWdcIlxuICAgICAgICAgICAgICAgIDogdW5kZWZpbmVkO1xuICAgICAgICAgICAgICBjb25zdCBpc1Nwcml0ZUZyYW1lID0gL3Nwcml0ZWZyYW1lfHNwcml0ZV9mcmFtZS9pLnRlc3QocHJvcGVydHkpO1xuICAgICAgICAgICAgICBjb25zdCByZWZyZXNoSGludCA9IGlzU3ByaXRlRnJhbWVcbiAgICAgICAgICAgICAgICA/IFwiQWZ0ZXIgc2V0dGluZyBzcHJpdGVGcmFtZSwgY2FsbCBzZWxlY3Rfbm9kZSBvbiB0aGlzIG5vZGUgdG8gcmVmcmVzaCBwcmV2aWV3XCJcbiAgICAgICAgICAgICAgICA6IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGBDb21wb25lbnQgcHJvcGVydHkgWyR7cHJvcGVydHl9XSBzZXRgLFxuICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgIHBhdGg6IHJlc29sdmVkLnBhdGhTbGFzaCxcbiAgICAgICAgICAgICAgICAuLi4od2FybmluZyA/IHsgd2FybmluZyB9IDoge30pLFxuICAgICAgICAgICAgICAgIC4uLihyZWZyZXNoSGludCA/IHsgcmVmcmVzaEhpbnQgfSA6IHt9KSxcbiAgICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwiZXJyb3JcIixcbiAgICAgICAgICAgICAgICBhY3Rpb246IFwic2V0X2NvbXBvbmVudF9wcm9wZXJ0eVwiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IGBzZXRfY29tcG9uZW50X3Byb3BlcnR5IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gLFxuICAgICAgICAgICAgICAgIHNldF9zdGF0dXM6IFwiZmFpbGVkXCIsXG4gICAgICAgICAgICAgICAgcmVhc29uOiAvXFx1NGUwZFxcdTViNThcXHU1NzI4fHVuZGVmaW5lZHx3aWR0aHxyZXNvdXJjZS8udGVzdChTdHJpbmcoZXJyLm1lc3NhZ2UpKSA/IFwicmVzb3VyY2Vfbm90X2ZvdW5kX29yX2ludmFsaWRcIiA6IFwiZW5naW5lX2Vycm9yXCIsXG4gICAgICAgICAgICAgICAgaGludDogXCJVc2UgcXVlcnlfbm9kZV9pbnNwZWN0b3IgLyBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zOyBlbnN1cmUgY29tcG9uZW50IGV4aXN0cyAoYWRkX2NvbXBvbmVudCBpZiBuZWVkZWQpLlwiLFxuICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFJlYWQgcHJvamVjdCBjb25maWcgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9wcm9qZWN0X2NvbmZpZ1wiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBrZXkgPSBwYXlsb2FkLmtleSAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQua2V5KS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAoIWtleSkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBrZXlcIik7XG4gICAgICAgICAgICAgIGNvbnN0IHBhdGggPSBwYXlsb2FkLnBhdGggIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnBhdGgpLnRyaW0oKSA6IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcbiAgICAgICAgICAgICAgICBcInByb2plY3RcIixcbiAgICAgICAgICAgICAgICBcInF1ZXJ5LWNvbmZpZ1wiLFxuICAgICAgICAgICAgICAgIGtleSxcbiAgICAgICAgICAgICAgICAuLi4ocGF0aCA/IFtwYXRoXSA6IFtdKVxuICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBjb25maWc6IHJlc3VsdCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnlfcHJvamVjdF9jb25maWcgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBXcml0ZSBwcm9qZWN0IGNvbmZpZyAoZmxhdHRlbiBuZXN0ZWQgb2JqZWN0cyktLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInNldF9wcm9qZWN0X2NvbmZpZ1wiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBrZXkgPSBwYXlsb2FkLmtleSAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQua2V5KS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBwYXRoID0gcGF5bG9hZC5wYXRoICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5wYXRoKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAoIWtleSB8fCAhcGF0aCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBrZXkgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQudmFsdWUgPT09IHVuZGVmaW5lZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB2YWx1ZVwiKTtcbiAgICAgICAgICAgICAgY29uc3QgdmFsdWUgPSBwYXlsb2FkLnZhbHVlO1xuICAgICAgICAgICAgICBjb25zdCBlbnRyaWVzID0gKHZhbHVlICE9PSBudWxsICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiAhQXJyYXkuaXNBcnJheSh2YWx1ZSkgJiYgKHZhbHVlIGFzIG9iamVjdCkuY29uc3RydWN0b3IgPT09IE9iamVjdClcbiAgICAgICAgICAgICAgICA/IGZsYXR0ZW5Db25maWdWYWx1ZShwYXRoLCB2YWx1ZSlcbiAgICAgICAgICAgICAgICA6IFt7IHBhdGgsIHZhbHVlIH1dO1xuICAgICAgICAgICAgICBjb25zdCByZXN1bHRzOiBzdHJpbmdbXSA9IFtdO1xuICAgICAgICAgICAgICBmb3IgKGNvbnN0IHsgcGF0aDogcCwgdmFsdWU6IHYgfSBvZiBlbnRyaWVzKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInByb2plY3RcIiwgXCJzZXQtY29uZmlnXCIsIGtleSwgcCwgdik7XG4gICAgICAgICAgICAgICAgcmVzdWx0cy5wdXNoKHApO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgc3RhdHVzOiBcInN1Y2Nlc3NcIixcbiAgICAgICAgICAgICAgICBtZXNzYWdlOiBlbnRyaWVzLmxlbmd0aCA+IDEgPyBgUHJvamVjdCBjb25maWcgdXBkYXRlZCAoJHtlbnRyaWVzLmxlbmd0aH0ga2V5cylgIDogXCJQcm9qZWN0IGNvbmZpZyB1cGRhdGVkXCIsXG4gICAgICAgICAgICAgICAgcGF0aHM6IHJlc3VsdHMsXG4gICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBzZXRfcHJvamVjdF9jb25maWcgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBTYXZlIHNjZW5lIChzbmFwc2hvdCB0aGVuIHNhdmUpLS0tXG4gICAgICAgICAgLy8gTmV2ZXIgY2FsbCBzYXZlLXNjZW5lIHdpdGggbm8gcGF0aDogdGhhdCBvcGVucyBhIG5hdGl2ZSBTYXZlLUFzIGRpYWxvZyBhbmQgYmxvY2tzIGF1dG9tYXRpb24uXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJzYXZlX3Byb2plY3RcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJzbmFwc2hvdFwiKTtcbiAgICAgICAgICAgICAgfSBjYXRjaCAoXykge31cblxuICAgICAgICAgICAgICBsZXQgc2F2ZVBhdGhSZWw6IHN0cmluZztcbiAgICAgICAgICAgICAgbGV0IHVzZWREZWZhdWx0UGF0aCA9IGZhbHNlO1xuXG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLnBhdGggJiYgdHlwZW9mIHBheWxvYWQucGF0aCA9PT0gXCJzdHJpbmdcIikge1xuICAgICAgICAgICAgICAgIGNvbnN0IHAgPSBwYXlsb2FkLnBhdGgudHJpbSgpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpO1xuICAgICAgICAgICAgICAgIGxldCBzcCA9IHAuZW5kc1dpdGgoXCIuc2NlbmVcIikgPyBwIDogYCR7cH0uc2NlbmVgO1xuICAgICAgICAgICAgICAgIGlmICghc3Auc3RhcnRzV2l0aChcImRiOi8vXCIpICYmICFzcC5zdGFydHNXaXRoKFwiYXNzZXRzL1wiKSkge1xuICAgICAgICAgICAgICAgICAgc3AgPSBgYXNzZXRzL3NjZW5lcy8ke3NwLnJlcGxhY2UoL15cXC8rLywgXCJcIil9YDtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgc2F2ZVBhdGhSZWwgPSBzcDtcbiAgICAgICAgICAgICAgfSBlbHNlIGlmIChwYXlsb2FkLm5hbWUgJiYgdHlwZW9mIHBheWxvYWQubmFtZSA9PT0gXCJzdHJpbmdcIikge1xuICAgICAgICAgICAgICAgIGNvbnN0IG5hbWUgPSAocGF5bG9hZC5uYW1lIGFzIHN0cmluZykudHJpbSgpLnJlcGxhY2UoL1xcLnNjZW5lJC9pLCBcIlwiKTtcbiAgICAgICAgICAgICAgICBzYXZlUGF0aFJlbCA9IGBhc3NldHMvc2NlbmVzLyR7bmFtZX0uc2NlbmVgO1xuICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIHNhdmVQYXRoUmVsID0gXCJhc3NldHMvc2NlbmVzL21haW4uc2NlbmVcIjtcbiAgICAgICAgICAgICAgICB1c2VkRGVmYXVsdFBhdGggPSB0cnVlO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgY29uc3QgZGJVcmwgPSBzYXZlUGF0aFJlbC5zdGFydHNXaXRoKFwiZGI6Ly9cIikgPyBzYXZlUGF0aFJlbCA6IHRvQXNzZXREYlVybChzYXZlUGF0aFJlbCk7XG5cbiAgICAgICAgICAgICAgbGV0IHJlc3VsdDogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIHJlc3VsdCA9IGF3YWl0IChFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0IGFzICguLi5hcmdzOiB1bmtub3duW10pID0+IFByb21pc2U8c3RyaW5nIHwgdW5kZWZpbmVkPikoXG4gICAgICAgICAgICAgICAgICBcInNjZW5lXCIsIFwic2F2ZS1zY2VuZVwiLCBmYWxzZSwgZGJVcmwsXG4gICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgfSBjYXRjaCAoXykge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICByZXN1bHQgPSBhd2FpdCAoRWRpdG9yLk1lc3NhZ2UucmVxdWVzdCBhcyAoLi4uYXJnczogdW5rbm93bltdKSA9PiBQcm9taXNlPHN0cmluZyB8IHVuZGVmaW5lZD4pKFxuICAgICAgICAgICAgICAgICAgICBcInNjZW5lXCIsIFwic2F2ZS1zY2VuZVwiLCBkYlVybCxcbiAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoXykge1xuICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgcmVzdWx0ID0gYXdhaXQgKEVkaXRvci5NZXNzYWdlLnJlcXVlc3QgYXMgKC4uLmFyZ3M6IHVua25vd25bXSkgPT4gUHJvbWlzZTxzdHJpbmcgfCB1bmRlZmluZWQ+KShcbiAgICAgICAgICAgICAgICAgICAgICBcInNjZW5lXCIsIFwic2F2ZS1zY2VuZVwiLCBmYWxzZSwgc2F2ZVBhdGhSZWwsXG4gICAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgICB9IGNhdGNoIChfKSB7XG4gICAgICAgICAgICAgICAgICAgIHJlc3VsdCA9IGF3YWl0IChFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0IGFzICguLi5hcmdzOiB1bmtub3duW10pID0+IFByb21pc2U8c3RyaW5nIHwgdW5kZWZpbmVkPikoXG4gICAgICAgICAgICAgICAgICAgICAgXCJzY2VuZVwiLCBcInNhdmUtc2NlbmVcIiwgc2F2ZVBhdGhSZWwsXG4gICAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmIChyZXN1bHQgPT09IHVuZGVmaW5lZCkgcmVzdWx0ID0gZGJVcmw7XG5cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgIG1lc3NhZ2U6IHVzZWREZWZhdWx0UGF0aFxuICAgICAgICAgICAgICAgICAgPyBgU2NlbmUgc2F2ZWQgdG8gJHtkYlVybH0gKG5vIG5hbWUvcGF0aCBnaXZlbjsgZGVmYXVsdCBmb3IgaGVhZGxlc3MvTUNQIOKAlCBwYXNzIG5hbWUgb3IgcGF0aCB0byBjaG9vc2UgYW5vdGhlciBmaWxlKWBcbiAgICAgICAgICAgICAgICAgIDogYFNjZW5lIHNhdmVkIHRvICR7ZGJVcmx9YCxcbiAgICAgICAgICAgICAgICBwYXRoOiByZXN1bHQgPz8gZGJVcmwsXG4gICAgICAgICAgICAgICAgc2F2ZV91cmw6IGRiVXJsLFxuICAgICAgICAgICAgICAgIC4uLih1c2VkRGVmYXVsdFBhdGggPyB7IHVzZWRfZGVmYXVsdF9wYXRoOiB0cnVlIH0gOiB7fSksXG4gICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBzYXZlX3Byb2plY3QgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWAsIDIwMCwge1xuICAgICAgICAgICAgICAgIGFjdGlvbjogXCJzYXZlX3Byb2plY3RcIixcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgIGhpbnQ6IFwiUGFzcyBwYXRoIChlLmcuIGFzc2V0cy9zY2VuZXMvTXkuc2NlbmUpIG9yIG5hbWUgKHNhdmVkIGFzIGFzc2V0cy9zY2VuZXMvPG5hbWU+LnNjZW5lKS4gRW5zdXJlIGZvbGRlciBhc3NldHMvc2NlbmVzIGV4aXN0cyBvciBjcmVhdGUgaXQgdmlhIGNyZWF0ZV9hc3NldC5cIixcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIENsZWFyIHNjZW5lIChyZW1vdmUgcm9vdCBjaGlsZHJlbiktLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNsZWFyX3NjZW5lXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGNvbnN0IHRyZWUgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlLXRyZWVcIikgYXMgYW55O1xuICAgICAgICAgICAgICBjb25zdCBjaGlsZHJlbiA9IHRyZWUgJiYgQXJyYXkuaXNBcnJheSh0cmVlLmNoaWxkcmVuKSA/IHRyZWUuY2hpbGRyZW4gOiBbXTtcbiAgICAgICAgICAgICAgY29uc3QgdXVpZHMgPSBjaGlsZHJlbi5tYXAoKGM6IGFueSkgPT4gYyAmJiBjLnV1aWQpLmZpbHRlcihCb29sZWFuKTtcbiAgICAgICAgICAgICAgZm9yIChjb25zdCB1dWlkIG9mIHV1aWRzKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicmVtb3ZlLW5vZGVcIiwgeyB1dWlkIH0pO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IGBTY2VuZSBjbGVhcmVkOyByZW1vdmVkICR7dXVpZHMubGVuZ3RofSAgcm9vdCBjaGlsZCBub2RlKHMpYCwgcmVtb3ZlZDogdXVpZHMubGVuZ3RoIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjbGVhcl9zY2VuZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIENsZWFyIHNlbGVjdGlvbiAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNsZWFyX3NlbGVjdGlvblwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBFZGl0b3IuU2VsZWN0aW9uLmNsZWFyKFwibm9kZVwiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJTZWxlY3Rpb24gY2xlYXJlZFwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjbGVhcl9zZWxlY3Rpb24gZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBDbGVhciBjb25zb2xlIGxvZ3MtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNsZWFyX2NvbnNvbGVcIiB8fCBhY3Rpb24gPT09IFwiY2xlYXJfY29uc29sZV9sb2dzXCIpIHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgIGlmIChwYXlsb2FkLnJlZ2V4ICE9IG51bGwgJiYgU3RyaW5nKHBheWxvYWQucmVnZXgpLnRyaW0oKSAhPT0gXCJcIikge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICBFZGl0b3IuTG9nZ2VyLmNsZWFyKG5ldyBSZWdFeHAoU3RyaW5nKHBheWxvYWQucmVnZXgpKSk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoXykge1xuICAgICAgICAgICAgICAgICAgRWRpdG9yLkxvZ2dlci5jbGVhcigpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICBFZGl0b3IuTG9nZ2VyLmNsZWFyKCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJDb25zb2xlIGNsZWFyZWRcIiB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgY2xlYXIgY29uc29sZSBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFJlZnJlc2ggYXNzZXRzIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicmVmcmVzaF9hc3NldHNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicmVmcmVzaC1hc3NldFwiLCBwYXRoIHx8IFwiL1wiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogcGF0aCA/IGBSZWZyZXNoZWQ6ICR7cGF0aH1gIDogXCJBc3NldCBsaWJyYXJ5IHJlZnJlc2hlZFwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGByZWZyZXNoX2Fzc2V0cyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIFJlaW1wb3J0IGFzc2V0IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwicmVpbXBvcnRfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgaWYgKCFwYXlsb2FkLnV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicmVpbXBvcnQtYXNzZXRcIiwgU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJBc3NldCByZWltcG9ydGVkXCIgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHJlaW1wb3J0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gQ3JlYXRlIGFzc2V0IGZpbGUgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJjcmVhdGVfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IHBheWxvYWQuY29udGVudCAhPSBudWxsID8gKHR5cGVvZiBwYXlsb2FkLmNvbnRlbnQgPT09IFwic3RyaW5nXCIgPyBwYXlsb2FkLmNvbnRlbnQgOiBKU09OLnN0cmluZ2lmeShwYXlsb2FkLmNvbnRlbnQpKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICghcGF0aCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwYXRoXCIpO1xuICAgICAgICAgICAgICBjb25zdCBkYlVybCA9IHRvQXNzZXREYlVybChwYXRoKTtcbiAgICAgICAgICAgICAgY29uc3Qgb3B0cyA9IHsgb3ZlcndyaXRlOiAhIXBheWxvYWQub3ZlcndyaXRlLCByZW5hbWU6ICEhcGF5bG9hZC5yZW5hbWUgfTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcbiAgICAgICAgICAgICAgICBcImFzc2V0LWRiXCIsIFwiY3JlYXRlLWFzc2V0XCIsIGRiVXJsLCBjb250ZW50LCBvcHRzXG4gICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiQXNzZXQgY3JlYXRlZFwiLCBhc3NldDogcmVzdWx0IH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjcmVhdGVfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBEZWxldGUgYXNzZXQgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJkZWxldGVfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IChwYXlsb2FkLnBhdGggIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnBhdGgpLnRyaW0oKSA6IFwiXCIpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgcmVmID0gdG9Bc3NldERiVXJsSWZQYXRoTGlrZShpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcImRlbGV0ZS1hc3NldFwiLCByZWYpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIkFzc2V0IGRlbGV0ZWRcIiwgYXNzZXQ6IHJlc3VsdCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgZGVsZXRlX2Fzc2V0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gQ29weSBhc3NldCAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNvcHlfYXNzZXRcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgc3JjID0gcGF5bG9hZC5zcmMgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnNyYykudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgY29uc3QgZGVzdCA9IHBheWxvYWQuZGVzdCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuZGVzdCkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgaWYgKCFzcmMgfHwgIWRlc3QpIHRocm93IG5ldyBFcnJvcihcIk1pc3Npbmcgc3JjIG9yIGRlc3RcIik7XG4gICAgICAgICAgICAgIGNvbnN0IG9wdHMgPSB7IG92ZXJ3cml0ZTogISFwYXlsb2FkLm92ZXJ3cml0ZSwgcmVuYW1lOiAhIXBheWxvYWQucmVuYW1lIH07XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXG4gICAgICAgICAgICAgICAgXCJhc3NldC1kYlwiLFxuICAgICAgICAgICAgICAgIFwiY29weS1hc3NldFwiLFxuICAgICAgICAgICAgICAgIHRvQXNzZXREYlVybElmUGF0aExpa2Uoc3JjKSxcbiAgICAgICAgICAgICAgICB0b0Fzc2V0RGJVcmxJZlBhdGhMaWtlKGRlc3QpLFxuICAgICAgICAgICAgICAgIG9wdHMsXG4gICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiQXNzZXQgY29waWVkXCIsIGFzc2V0OiByZXN1bHQgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGNvcHlfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBNb3ZlIGFzc2V0IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwibW92ZV9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBzcmMgPSBwYXlsb2FkLnNyYyAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQuc3JjKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCBkZXN0ID0gcGF5bG9hZC5kZXN0ICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5kZXN0KS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAoIXNyYyB8fCAhZGVzdCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBzcmMgb3IgZGVzdFwiKTtcbiAgICAgICAgICAgICAgY29uc3Qgb3B0cyA9IHsgb3ZlcndyaXRlOiAhIXBheWxvYWQub3ZlcndyaXRlLCByZW5hbWU6ICEhcGF5bG9hZC5yZW5hbWUgfTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcbiAgICAgICAgICAgICAgICBcImFzc2V0LWRiXCIsXG4gICAgICAgICAgICAgICAgXCJtb3ZlLWFzc2V0XCIsXG4gICAgICAgICAgICAgICAgdG9Bc3NldERiVXJsSWZQYXRoTGlrZShzcmMpLFxuICAgICAgICAgICAgICAgIHRvQXNzZXREYlVybElmUGF0aExpa2UoZGVzdCksXG4gICAgICAgICAgICAgICAgb3B0cyxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJBc3NldCBtb3ZlZFwiLCBhc3NldDogcmVzdWx0IH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBtb3ZlX2Fzc2V0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUXVlcnkgYXNzZXQgaW5mbyAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInF1ZXJ5X2Fzc2V0X2luZm9cIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IChwYXlsb2FkLnBhdGggIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnBhdGgpLnRyaW0oKSA6IFwiXCIpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgcmVmID0gdG9Bc3NldERiVXJsSWZQYXRoTGlrZShpZCk7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWluZm9cIiwgcmVmKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgYXNzZXQ6IHJlc3VsdCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnlfYXNzZXRfaW5mbyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIE9wZW4gYXNzZXQgaW4gZWRpdG9yIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwib3Blbl9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBpZiAoIXBheWxvYWQudXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJvcGVuLWFzc2V0XCIsIFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IFwiT3BlbmVkIGluIGVkaXRvclwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBvcGVuX2Fzc2V0IGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gU2F2ZSBhc3NldCBjb250ZW50IC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwic2F2ZV9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBsZXQgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICghaWQgJiYgcGF5bG9hZC5wYXRoICE9IG51bGwpIGlkID0gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgaWYgKHBheWxvYWQuY29udGVudCA9PT0gdW5kZWZpbmVkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIGNvbnRlbnRcIik7XG4gICAgICAgICAgICAgIGNvbnN0IGNvbnRlbnQgPSB0eXBlb2YgcGF5bG9hZC5jb250ZW50ID09PSBcInN0cmluZ1wiID8gcGF5bG9hZC5jb250ZW50IDogSlNPTi5zdHJpbmdpZnkocGF5bG9hZC5jb250ZW50KTtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwic2F2ZS1hc3NldFwiLCBpZCwgY29udGVudCk7XG4gICAgICAgICAgICAgIGxldCBzZXJpYWxpemF0aW9uX3dhcm5pbmc6IHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBjb25zdCBpbmZvID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWluZm9cIiwgaWQpKSBhcyB7XG4gICAgICAgICAgICAgICAgICBwYXRoPzogc3RyaW5nO1xuICAgICAgICAgICAgICAgICAgdXJsPzogc3RyaW5nO1xuICAgICAgICAgICAgICAgIH0gfCBudWxsO1xuICAgICAgICAgICAgICAgIGNvbnN0IHBhdGhTdHIgPSBTdHJpbmcoaW5mbz8ucGF0aCA/PyBpbmZvPy51cmwgPz8gaWQpXG4gICAgICAgICAgICAgICAgICAucmVwbGFjZSgvXFxcXC9nLCBcIi9cIilcbiAgICAgICAgICAgICAgICAgIC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgICAgICAgIGlmIChwYXRoU3RyLmVuZHNXaXRoKFwiLnByZWZhYlwiKSB8fCBwYXRoU3RyLmVuZHNXaXRoKFwiLnNjZW5lXCIpKSB7XG4gICAgICAgICAgICAgICAgICBzZXJpYWxpemF0aW9uX3dhcm5pbmcgPVxuICAgICAgICAgICAgICAgICAgICBcIk1hbnVhbCBKU09OIG9uIC5wcmVmYWIvLnNjZW5lIGNhbiB5aWVsZCBNaXNzaW5nU2NyaXB0IGZvciBjdXN0b20gY29tcG9uZW50cy4gUHJlZmVyIGFkZF9jb21wb25lbnQgKHNjcmlwdCBwYXRoIC8gdXVpZCAvIHVuaXF1ZSBGb28udHMgYmFzZW5hbWUpLCBzZXRfY29tcG9uZW50X3Byb3BlcnR5IC8gcXVlcnlfbm9kZV9pbnNwZWN0b3IsIG9yIGFwcGx5IGNoYW5nZXMgaW4gQ3JlYXRvci5cIjtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgIC8qIG9wdGlvbmFsIGhpbnQgb25seSAqL1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogXCJBc3NldCBzYXZlZFwiLFxuICAgICAgICAgICAgICAgICAgYXNzZXQ6IHJlc3VsdCxcbiAgICAgICAgICAgICAgICAgIC4uLihzZXJpYWxpemF0aW9uX3dhcm5pbmcgPyB7IHNlcmlhbGl6YXRpb25fd2FybmluZyB9IDoge30pLFxuICAgICAgICAgICAgICAgIH0pLFxuICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYHNhdmVfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBDbGVhciBhc3NldCBmaWxlIGNvbnRlbnQgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJjbGVhcl9hc3NldFwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBsZXQgaWQgPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IFwiXCI7XG4gICAgICAgICAgICAgIGlmICghaWQgJiYgcGF5bG9hZC5wYXRoICE9IG51bGwpIGlkID0gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpO1xuICAgICAgICAgICAgICBpZiAoIWlkKSB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHV1aWQgb3IgcGF0aFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgY29udGVudCA9IHBheWxvYWQuY29udGVudCAhPSBudWxsXG4gICAgICAgICAgICAgICAgPyAodHlwZW9mIHBheWxvYWQuY29udGVudCA9PT0gXCJzdHJpbmdcIiA/IHBheWxvYWQuY29udGVudCA6IEpTT04uc3RyaW5naWZ5KHBheWxvYWQuY29udGVudCkpXG4gICAgICAgICAgICAgICAgOiBcIlwiO1xuICAgICAgICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJzYXZlLWFzc2V0XCIsIGlkLCBjb250ZW50KTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJBc3NldCBmaWxlIGNsZWFyZWRcIiwgYXNzZXQ6IHJlc3VsdCB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgY2xlYXJfYXNzZXQgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBRdWVyeSBhc3NldCBkZXBlbmRlbmNpZXMgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9hc3NldF9kZXBlbmRlbmNpZXNcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgaWYgKCFwYXlsb2FkLnV1aWQpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgdXVpZFwiKTtcbiAgICAgICAgICAgICAgY29uc3QgdHlwZSA9IHBheWxvYWQudHlwZSBhcyBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWRlcGVuZGVuY2llc1wiLCBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKCksIC4uLih0eXBlID8gW3R5cGVdIDogW10pKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgZGVwZW5kZW5jaWVzOiBBcnJheS5pc0FycmF5KHJlc3VsdCkgPyByZXN1bHQgOiBbXSB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnkgZGVwZW5kZW5jaWVzIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUXVlcnkgYXNzZXQgdXNlcnMgLS0tXG4gICAgICAgICAgaWYgKGFjdGlvbiA9PT0gXCJxdWVyeV9hc3NldF91c2Vyc1wiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBpZiAoIXBheWxvYWQudXVpZCkgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyB1dWlkXCIpO1xuICAgICAgICAgICAgICBjb25zdCB0eXBlID0gcGF5bG9hZC50eXBlIGFzIHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtdXNlcnNcIiwgU3RyaW5nKHBheWxvYWQudXVpZCkudHJpbSgpLCAuLi4odHlwZSA/IFt0eXBlXSA6IFtdKSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIHVzZXJzOiBBcnJheS5pc0FycmF5KHJlc3VsdCkgPyByZXN1bHQgOiBbXSB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcXVlcnkgdXNlcnMgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBVbmRvIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwidW5kb1wiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJ1bmRvXCIpO1xuICAgICAgICAgICAgICByZXMud3JpdGVIZWFkKDIwMCk7XG4gICAgICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBzdGF0dXM6IFwic3VjY2Vzc1wiLCBtZXNzYWdlOiBcIlVuZG9uZVwiIH0pKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGB1bmRvIGZhaWxlZDogJHtlcnIubWVzc2FnZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gUmVkbyAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcInJlZG9cIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicmVkb1wiKTtcbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKEpTT04uc3RyaW5naWZ5KHsgc3RhdHVzOiBcInN1Y2Nlc3NcIiwgbWVzc2FnZTogXCJSZWRvbmVcIiB9KSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnI6IGFueSkge1xuICAgICAgICAgICAgICBzZW5kRXJyb3JSZXMocmVzLCBgcmVkbyBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgLy8gLS0tIEluc3RhbnRpYXRlIHByZWZhYiAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImluc3RhbnRpYXRlX3ByZWZhYlwiKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICBjb25zdCBwYXJlbnQgPSBwYXlsb2FkLnBhcmVudCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGFyZW50KS50cmltKCkgOiB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGNvbnN0IHByZWZhYlV1aWQgPSBhd2FpdCByZXNvbHZlUHJlZmFiQXNzZXRJbnB1dChwYXlsb2FkKTtcbiAgICAgICAgICAgICAgYXdhaXQgYXNzZXJ0TG9va3NMaWtlUHJlZmFiQXNzZXQocHJlZmFiVXVpZCk7XG5cbiAgICAgICAgICAgICAgY29uc3QgeyBub2RlVXVpZCwgc3RyYXRlZ3kgfSA9IGF3YWl0IGluc3RhbnRpYXRlUHJlZmFiUm9vdE5vZGUocHJlZmFiVXVpZCwgcGFyZW50KTtcblxuICAgICAgICAgICAgICBsZXQgbGlua2VkT2sgPSBub2RlRHVtcExvb2tzUHJlZmFiTGlua2VkKFxuICAgICAgICAgICAgICAgIChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIG5vZGVVdWlkKSkgYXMgYW55LFxuICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICBpZiAoIWxpbmtlZE9rKSB7XG4gICAgICAgICAgICAgICAgbGlua2VkT2sgPSBhd2FpdCB0cnlTZXROb2RlUHJlZmFiSW5mbyhub2RlVXVpZCwgcHJlZmFiVXVpZCk7XG4gICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICBjb25zdCBub2RlTmFtZSA9IHBheWxvYWQubmFtZSAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQubmFtZSkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgaWYgKG5vZGVOYW1lKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHtcbiAgICAgICAgICAgICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICAgICAgICAgICAgcGF0aDogXCJuYW1lXCIsXG4gICAgICAgICAgICAgICAgICBkdW1wOiB7IHR5cGU6IFwic3RyaW5nXCIsIHZhbHVlOiBub2RlTmFtZSB9LFxuICAgICAgICAgICAgICAgICAgcmVjb3JkOiB0cnVlLFxuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgY29uc3QgcG9zID0gcGF5bG9hZC5wb3NpdGlvbiA/PyBwYXlsb2FkLndvcmxkUG9zaXRpb247XG4gICAgICAgICAgICAgIGlmIChwb3MgJiYgdHlwZW9mIHBvcyA9PT0gXCJvYmplY3RcIiAmJiBcInhcIiBpbiBwb3MgJiYgXCJ5XCIgaW4gcG9zKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgcHYgPSBwb3MgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gICAgICAgICAgICAgICAgY29uc3QgeiA9IHR5cGVvZiBwdi56ID09PSBcIm51bWJlclwiID8gcHYueiA6IDA7XG4gICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHtcbiAgICAgICAgICAgICAgICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgICAgICAgICAgICAgICAgcGF0aDogXCJwb3NpdGlvblwiLFxuICAgICAgICAgICAgICAgICAgZHVtcDoge1xuICAgICAgICAgICAgICAgICAgICB0eXBlOiBcImNjLlZlYzNcIixcbiAgICAgICAgICAgICAgICAgICAgdmFsdWU6IHsgeDogTnVtYmVyKHB2LngpIHx8IDAsIHk6IE51bWJlcihwdi55KSB8fCAwLCB6IH0sXG4gICAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgICAgcmVjb3JkOiB0cnVlLFxuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZCk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgdXVpZDogbm9kZVV1aWQsXG4gICAgICAgICAgICAgICAgICBwcmVmYWJVdWlkLFxuICAgICAgICAgICAgICAgICAgaW5zdGFudGlhdGVfc3RyYXRlZ3k6IHN0cmF0ZWd5LFxuICAgICAgICAgICAgICAgICAgcHJlZmFiX2xpbmtfb2s6IGxpbmtlZE9rLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogbGlua2VkT2tcbiAgICAgICAgICAgICAgICAgICAgPyBcIlByZWZhYiBpbnN0YW50aWF0ZWRcIlxuICAgICAgICAgICAgICAgICAgICA6IFwiUHJlZmFiIHJvb3Qgbm9kZSBjcmVhdGVkIGJ1dCBwcmVmYWIgbGluayB3YXMgbm90IHZlcmlmaWVkOyB1c2UgcXVlcnlfbm9kZV9pbnNwZWN0b3Igb24gdGhlIG5ldyB1dWlkXCIsXG4gICAgICAgICAgICAgICAgICAuLi4obGlua2VkT2tcbiAgICAgICAgICAgICAgICAgICAgPyB7fVxuICAgICAgICAgICAgICAgICAgICA6IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHdhcm5pbmc6XG4gICAgICAgICAgICAgICAgICAgICAgICAgIFwiSWYgdGhlIGhpZXJhcmNoeSBpcyBlbXB0eSwgeW91ciBDcmVhdG9yIHZlcnNpb24gbWF5IG5lZWQgYSBkaWZmZXJlbnQgY3JlYXRlLW5vZGUgQVBJOyB0cnkgZHJhZ2dpbmcgdGhlIHByZWZhYiBvbmNlIGluIHRoZSBlZGl0b3IgdG8gY29uZmlybSBpdCB3b3Jrcy5cIixcbiAgICAgICAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBpbnN0YW50aWF0ZV9wcmVmYWIgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWAsIDIwMCwge1xuICAgICAgICAgICAgICAgIGFjdGlvbjogXCJpbnN0YW50aWF0ZV9wcmVmYWJcIixcbiAgICAgICAgICAgICAgICBzZXRfc3RhdHVzOiBcImZhaWxlZFwiLFxuICAgICAgICAgICAgICAgIGhpbnQ6IFwiUGFzcyBwcmVmYWJVdWlkIG9yIHByZWZhYlBhdGggKGFzc2V0cy8uLi4vWC5wcmVmYWIpLiBQYXJlbnQgbXVzdCBiZSBhIHZhbGlkIG5vZGUgdXVpZCBvciBvbWl0IGZvciByb290LlwiLFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gQnVpbGQgcHJvamVjdCAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImJ1aWxkX3Byb2plY3RcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgcGxhdGZvcm0gPSBwYXlsb2FkLnBsYXRmb3JtIHx8IFwid2ViLW1vYmlsZVwiO1xuICAgICAgICAgICAgICBFZGl0b3IuTWVzc2FnZS5zZW5kKFwiYnVpbGRlclwiLCBcImJ1aWxkXCIsIHsgcGxhdGZvcm0gfSk7XG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IHN0YXR1czogXCJzdWNjZXNzXCIsIG1lc3NhZ2U6IGBCdWlsZCB0cmlnZ2VyZWQgZm9yICR7cGxhdGZvcm19OyBjaGVjayBnZXRfY29uc29sZV9sb2dzIGZvciBwcm9ncmVzc2AgfSkpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGJ1aWxkX3Byb2plY3QgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIC8vIC0tLSBDcmVhdGUgcHJlZmFiIGZyb20gbm9kZSAtLS1cbiAgICAgICAgICBpZiAoYWN0aW9uID09PSBcImNyZWF0ZV9wcmVmYWJcIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3Qgbm9kZVV1aWQgPVxuICAgICAgICAgICAgICAgIHBheWxvYWQudXVpZCAhPSBudWxsXG4gICAgICAgICAgICAgICAgICA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKVxuICAgICAgICAgICAgICAgICAgOiBwYXlsb2FkLm5vZGVVdWlkICE9IG51bGxcbiAgICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC5ub2RlVXVpZCkudHJpbSgpXG4gICAgICAgICAgICAgICAgICAgIDogcGF5bG9hZC5ub2RlX3V1aWQgIT0gbnVsbFxuICAgICAgICAgICAgICAgICAgICAgID8gU3RyaW5nKHBheWxvYWQubm9kZV91dWlkKS50cmltKClcbiAgICAgICAgICAgICAgICAgICAgICA6IFwiXCI7XG4gICAgICAgICAgICAgIGxldCBzYXZlUGF0aCA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcblxuICAgICAgICAgICAgICBpZiAoIXNhdmVQYXRoKSB7XG4gICAgICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiTWlzc2luZyBwYXRoXCIpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGlmICghbm9kZVV1aWQpIHtcbiAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIHNvdXJjZSBub2RlOiBwYXNzIHV1aWQgb3Igbm9kZVV1aWQgKGZyb20gcXVlcnlfdHJlZSAvIHF1ZXJ5X25vZGUpXCIpO1xuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgc2F2ZVBhdGggPSBzYXZlUGF0aC5yZXBsYWNlKC9cXFxcL2csIFwiL1wiKTtcbiAgICAgICAgICAgICAgaWYgKCFzYXZlUGF0aC5lbmRzV2l0aChcIi5wcmVmYWJcIikpIHtcbiAgICAgICAgICAgICAgICBzYXZlUGF0aCArPSBcIi5wcmVmYWJcIjtcbiAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgIGNvbnN0IGRiVXJsID0gc2F2ZVBhdGguc3RhcnRzV2l0aChcImRiOi8vXCIpID8gc2F2ZVBhdGggOiB0b0Fzc2V0RGJVcmwoc2F2ZVBhdGgpO1xuXG4gICAgICAgICAgICAgIGxldCBhc3NldEluZm86IHVua25vd247XG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgYXNzZXRJbmZvID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwiY3JlYXRlLXByZWZhYlwiLCBub2RlVXVpZCwgZGJVcmwpO1xuICAgICAgICAgICAgICB9IGNhdGNoIChlcnJEYjogYW55KSB7XG4gICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgIGFzc2V0SW5mbyA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcImNyZWF0ZS1wcmVmYWJcIiwgbm9kZVV1aWQsIHNhdmVQYXRoKTtcbiAgICAgICAgICAgICAgICB9IGNhdGNoIHtcbiAgICAgICAgICAgICAgICAgIHRocm93IGVyckRiO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgY29uc3QgZm9sZGVyID0gZGJVcmwucmVwbGFjZSgvXFwvW14vXSskLywgXCJcIik7XG4gICAgICAgICAgICAgICAgaWYgKGZvbGRlci5zdGFydHNXaXRoKFwiZGI6Ly9cIikgJiYgZm9sZGVyLmxlbmd0aCA+IFwiZGI6Ly94XCIubGVuZ3RoKSB7XG4gICAgICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJyZWZyZXNoLWFzc2V0XCIsIGZvbGRlcik7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9IGNhdGNoIChfKSB7fVxuXG4gICAgICAgICAgICAgIHJlcy53cml0ZUhlYWQoMjAwKTtcbiAgICAgICAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICAgICAgICBzdGF0dXM6IFwic3VjY2Vzc1wiLFxuICAgICAgICAgICAgICAgICAgbWVzc2FnZTogYFByZWZhYiBjcmVhdGVkOiAke2RiVXJsfWAsXG4gICAgICAgICAgICAgICAgICBwYXRoOiBkYlVybCxcbiAgICAgICAgICAgICAgICAgIGFzc2V0OiBhc3NldEluZm8sXG4gICAgICAgICAgICAgICAgICBoaW50OiBcIkNhbGwgc2F2ZV9wcm9qZWN0IHNvIHRoZSBzY2VuZSBhbmQgbmV3IC5wcmVmYWIgc3RheSBvbiBkaXNrLlwiLFxuICAgICAgICAgICAgICAgIH0pLFxuICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyOiBhbnkpIHtcbiAgICAgICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYGNyZWF0ZV9wcmVmYWIgZmFpbGVkOiAke2Vyci5tZXNzYWdlfWAsIDIwMCwge1xuICAgICAgICAgICAgICAgIGFjdGlvbjogXCJjcmVhdGVfcHJlZmFiXCIsXG4gICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICBoaW50OiBcIlVzZSBhIHNjZW5lIG5vZGUgdXVpZCAocXVlcnlfdHJlZSkuIFBhdGggbXVzdCBiZSB1bmRlciBhc3NldHMvLCBlLmcuIGFzc2V0cy9wcmVmYWJzL015LnByZWZhYiAoc2F2ZWQgYXMgZGI6Ly/igKYpLlwiLFxuICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICB9XG5cbiAgICAgICAgICAvLyAtLS0gMkQgc3ByaXRlIGZyYW1lIGFuaW1hdGlvbiAoLmFuaW0pIC0tLVxuICAgICAgICAgIGlmIChhY3Rpb24gPT09IFwiY3JlYXRlX3Nwcml0ZV9mcmFtZV9hbmltYXRpb25cIikge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgY29uc3QgZnJhbWVzUmF3ID0gcGF5bG9hZC5mcmFtZXM7XG4gICAgICAgICAgICAgIGlmICghQXJyYXkuaXNBcnJheShmcmFtZXNSYXcpIHx8IGZyYW1lc1Jhdy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoXCJNaXNzaW5nIG9yIGVtcHR5IGZyYW1lcyBhcnJheSAocGF0aHMgb3IgU3ByaXRlRnJhbWUgdXVpZHMpXCIpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIGxldCBvdXRQYXRoID0gcGF5bG9hZC5wYXRoICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5wYXRoKS50cmltKCkgOiBcIlwiO1xuICAgICAgICAgICAgICBpZiAoIW91dFBhdGgpIHRocm93IG5ldyBFcnJvcihcIk1pc3NpbmcgcGF0aCBmb3IgLmFuaW0gYXNzZXQgKGUuZy4gYXNzZXRzL2FuaW1hdGlvbnMvcnVuLmFuaW0pXCIpO1xuICAgICAgICAgICAgICBvdXRQYXRoID0gb3V0UGF0aC5yZXBsYWNlKC9cXFxcL2csIFwiL1wiKTtcbiAgICAgICAgICAgICAgaWYgKCFvdXRQYXRoLmVuZHNXaXRoKFwiLmFuaW1cIikpIG91dFBhdGggKz0gXCIuYW5pbVwiO1xuXG4gICAgICAgICAgICAgIGNvbnN0IGZwcyA9XG4gICAgICAgICAgICAgICAgdHlwZW9mIHBheWxvYWQuZnBzID09PSBcIm51bWJlclwiICYmIE51bWJlci5pc0Zpbml0ZShwYXlsb2FkLmZwcylcbiAgICAgICAgICAgICAgICAgID8gTWF0aC5taW4oMTIwLCBNYXRoLm1heCgwLjEsIHBheWxvYWQuZnBzKSlcbiAgICAgICAgICAgICAgICAgIDogMTI7XG4gICAgICAgICAgICAgIGNvbnN0IHdyYXBNb2RlID0gcGF5bG9hZC53cmFwTW9kZSA9PT0gXCJub3JtYWxcIiA/IFwibm9ybWFsXCIgOiBcImxvb3BcIjtcbiAgICAgICAgICAgICAgY29uc3Qgc3ByaXRlTm9kZVBhdGggPVxuICAgICAgICAgICAgICAgIHBheWxvYWQuc3ByaXRlTm9kZVBhdGggIT0gbnVsbFxuICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC5zcHJpdGVOb2RlUGF0aCkudHJpbSgpXG4gICAgICAgICAgICAgICAgICA6IHBheWxvYWQuc3ByaXRlQ2hpbGRQYXRoICE9IG51bGxcbiAgICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC5zcHJpdGVDaGlsZFBhdGgpLnRyaW0oKVxuICAgICAgICAgICAgICAgICAgICA6IFwiXCI7XG5cbiAgICAgICAgICAgICAgY29uc3QgY2xpcE5hbWUgPVxuICAgICAgICAgICAgICAgIHBheWxvYWQuY2xpcE5hbWUgIT0gbnVsbCAmJiBTdHJpbmcocGF5bG9hZC5jbGlwTmFtZSkudHJpbSgpXG4gICAgICAgICAgICAgICAgICA/IFN0cmluZyhwYXlsb2FkLmNsaXBOYW1lKS50cmltKClcbiAgICAgICAgICAgICAgICAgIDogb3V0UGF0aC5yZXBsYWNlKC9eLipcXC8vLCBcIlwiKS5yZXBsYWNlKC9cXC5hbmltJC9pLCBcIlwiKSB8fCBcInNwcml0ZV9hbmltXCI7XG5cbiAgICAgICAgICAgICAgY29uc3QgZnJhbWVVdWlkczogc3RyaW5nW10gPSBbXTtcbiAgICAgICAgICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBmcmFtZXNSYXcubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgICAgICAgICBjb25zdCBlbnRyeSA9IGZyYW1lc1Jhd1tpXTtcbiAgICAgICAgICAgICAgICBjb25zdCBzID0gZW50cnkgIT0gbnVsbCA/IFN0cmluZyhlbnRyeSkudHJpbSgpIDogXCJcIjtcbiAgICAgICAgICAgICAgICBpZiAoIXMpIHRocm93IG5ldyBFcnJvcihgZnJhbWVzWyR7aX1dIGlzIGVtcHR5YCk7XG4gICAgICAgICAgICAgICAgaWYgKHMuaW5jbHVkZXMoXCIvXCIpIHx8IHMuc3RhcnRzV2l0aChcImFzc2V0cy9cIikgfHwgcy5zdGFydHNXaXRoKFwiZGI6Ly9cIikpIHtcbiAgICAgICAgICAgICAgICAgIGZyYW1lVXVpZHMucHVzaChcbiAgICAgICAgICAgICAgICAgICAgYXdhaXQgcmVzb2x2ZUFzc2V0UGF0aFRvVXVpZChzLCB7IGFzc2V0VHlwZTogXCJjYy5TcHJpdGVGcmFtZVwiIH0pLFxuICAgICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgZnJhbWVVdWlkcy5wdXNoKHMuaW5jbHVkZXMoXCJAXCIpID8gcyA6IGF3YWl0IHJlc29sdmVTcHJpdGVGcmFtZVV1aWQocykpO1xuICAgICAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgICAgIGZyYW1lVXVpZHMucHVzaChzKTtcbiAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICBjb25zdCBhbmltSnNvbiA9IGJ1aWxkU3ByaXRlRnJhbWVBbmltYXRpb25DbGlwSnNvbih7XG4gICAgICAgICAgICAgICAgY2xpcE5hbWUsXG4gICAgICAgICAgICAgICAgZnJhbWVVdWlkcyxcbiAgICAgICAgICAgICAgICBmcHMsXG4gICAgICAgICAgICAgICAgd3JhcE1vZGUsXG4gICAgICAgICAgICAgICAgc3ByaXRlTm9kZVBhdGg6IHNwcml0ZU5vZGVQYXRoIHx8IHVuZGVmaW5lZCxcbiAgICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgICAgY29uc3QgZGJVcmwgPSB0b0Fzc2V0RGJVcmwob3V0UGF0aCk7XG4gICAgICAgICAgICAgIGNvbnN0IG9wdHMgPSB7IG92ZXJ3cml0ZTogISFwYXlsb2FkLm92ZXJ3cml0ZSwgcmVuYW1lOiAhIXBheWxvYWQucmVuYW1lIH07XG4gICAgICAgICAgICAgIGNvbnN0IGNyZWF0ZWQgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFxuICAgICAgICAgICAgICAgIFwiYXNzZXQtZGJcIixcbiAgICAgICAgICAgICAgICBcImNyZWF0ZS1hc3NldFwiLFxuICAgICAgICAgICAgICAgIGRiVXJsLFxuICAgICAgICAgICAgICAgIGFuaW1Kc29uLFxuICAgICAgICAgICAgICAgIG9wdHMsXG4gICAgICAgICAgICAgICk7XG5cbiAgICAgICAgICAgICAgY29uc3QgY2xpcFV1aWQgPVxuICAgICAgICAgICAgICAgIChjcmVhdGVkIGFzIGFueSk/LnV1aWQgPz9cbiAgICAgICAgICAgICAgICAoY3JlYXRlZCBhcyBhbnkpPy52YWx1ZT8udXVpZCA/P1xuICAgICAgICAgICAgICAgICh0eXBlb2YgY3JlYXRlZCA9PT0gXCJzdHJpbmdcIiA/IGNyZWF0ZWQgOiB1bmRlZmluZWQpO1xuXG4gICAgICAgICAgICAgIGlmIChjbGlwVXVpZCkge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJyZWltcG9ydC1hc3NldFwiLCBTdHJpbmcoY2xpcFV1aWQpLnRyaW0oKSk7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoXykge1xuICAgICAgICAgICAgICAgICAgLyogcmVpbXBvcnQgaXMgYmVzdC1lZmZvcnQ7IGNsaXAgbWF5IHN0aWxsIHBhcnNlIG9uIHJlZnJlc2ggKi9cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGNvbnN0IGZvbGRlciA9IGRiVXJsLnJlcGxhY2UoL1xcL1teL10rJC8sIFwiXCIpO1xuICAgICAgICAgICAgICAgIGlmIChmb2xkZXIuc3RhcnRzV2l0aChcImRiOi8vXCIpICYmIGZvbGRlci5sZW5ndGggPiBcImRiOi8veFwiLmxlbmd0aCkge1xuICAgICAgICAgICAgICAgICAgYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicmVmcmVzaC1hc3NldFwiLCBmb2xkZXIpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgfSBjYXRjaCAoXykge31cblxuICAgICAgICAgICAgICBjb25zdCB3aXJlVXVpZCA9XG4gICAgICAgICAgICAgICAgcGF5bG9hZC5ub2RlVXVpZCAhPSBudWxsXG4gICAgICAgICAgICAgICAgICA/IFN0cmluZyhwYXlsb2FkLm5vZGVVdWlkKS50cmltKClcbiAgICAgICAgICAgICAgICAgIDogcGF5bG9hZC51dWlkICE9IG51bGxcbiAgICAgICAgICAgICAgICAgICAgPyBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKClcbiAgICAgICAgICAgICAgICAgICAgOiBcIlwiO1xuICAgICAgICAgICAgICBsZXQgd2lyZVJlc3VsdDogeyBvazogYm9vbGVhbjsgbWVzc2FnZTogc3RyaW5nIH0gfCB1bmRlZmluZWQ7XG4gICAgICAgICAgICAgIGlmICh3aXJlVXVpZCAmJiBjbGlwVXVpZCkge1xuICAgICAgICAgICAgICAgIGNvbnN0IHBsYXlPbiA9IHBheWxvYWQucGxheU9uTG9hZCAhPT0gZmFsc2U7XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcHNBcnJheSA9IChkOiBhbnkpOiBhbnlbXSA9PiB7XG4gICAgICAgICAgICAgICAgICBsZXQgY29tcHMgPSBkPy5fX2NvbXBzX187XG4gICAgICAgICAgICAgICAgICBpZiAoIWNvbXBzKSByZXR1cm4gW107XG4gICAgICAgICAgICAgICAgICBpZiAoQXJyYXkuaXNBcnJheShjb21wcykpIHJldHVybiBjb21wcztcbiAgICAgICAgICAgICAgICAgIHJldHVybiBPYmplY3Qua2V5cyhjb21wcylcbiAgICAgICAgICAgICAgICAgICAgLmZpbHRlcigoaykgPT4gL15cXGQrJC8udGVzdChrKSlcbiAgICAgICAgICAgICAgICAgICAgLm1hcCgoaykgPT4gcGFyc2VJbnQoaywgMTApKVxuICAgICAgICAgICAgICAgICAgICAuc29ydCgoYSwgYikgPT4gYSAtIGIpXG4gICAgICAgICAgICAgICAgICAgIC5tYXAoKGspID0+IChjb21wcyBhcyBhbnkpW1N0cmluZyhrKV0pO1xuICAgICAgICAgICAgICAgIH07XG4gICAgICAgICAgICAgICAgbGV0IGR1bXAgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCB3aXJlVXVpZCkpIGFzIGFueTtcbiAgICAgICAgICAgICAgICBsZXQgY29tcHMgPSBjb21wc0FycmF5KGR1bXApO1xuICAgICAgICAgICAgICAgIGxldCBhbmltSWR4ID0gY29tcHMuZmluZEluZGV4KChjKSA9PiBnZXRDb21wVHlwZShjKSA9PT0gXCJjYy5BbmltYXRpb25cIik7XG4gICAgICAgICAgICAgICAgaWYgKGFuaW1JZHggPCAwKSB7XG4gICAgICAgICAgICAgICAgICBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJjcmVhdGUtY29tcG9uZW50XCIsIHtcbiAgICAgICAgICAgICAgICAgICAgdXVpZDogd2lyZVV1aWQsXG4gICAgICAgICAgICAgICAgICAgIGNvbXBvbmVudDogXCJjYy5BbmltYXRpb25cIixcbiAgICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICAgICAgZHVtcCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHdpcmVVdWlkKSkgYXMgYW55O1xuICAgICAgICAgICAgICAgICAgY29tcHMgPSBjb21wc0FycmF5KGR1bXApO1xuICAgICAgICAgICAgICAgICAgYW5pbUlkeCA9IGNvbXBzLmZpbmRJbmRleCgoYykgPT4gZ2V0Q29tcFR5cGUoYykgPT09IFwiY2MuQW5pbWF0aW9uXCIpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBpZiAoYW5pbUlkeCA8IDApIHtcbiAgICAgICAgICAgICAgICAgIHdpcmVSZXN1bHQgPSB7IG9rOiBmYWxzZSwgbWVzc2FnZTogXCJjYy5BbmltYXRpb24gbWlzc2luZyBhZnRlciBjcmVhdGUtY29tcG9uZW50XCIgfTtcbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgY29uc3QgY2xpcER1bXAgPSB7XG4gICAgICAgICAgICAgICAgICAgIHR5cGU6IFwiY2MuQW5pbWF0aW9uQ2xpcFwiLFxuICAgICAgICAgICAgICAgICAgICB2YWx1ZTogeyB1dWlkOiBjbGlwVXVpZCwgX191dWlkX186IGNsaXBVdWlkIH0sXG4gICAgICAgICAgICAgICAgICB9O1xuICAgICAgICAgICAgICAgICAgY29uc3QgcGF0aHNUcnkgPSBbXG4gICAgICAgICAgICAgICAgICAgIGBjb21wb25lbnRzLyR7YW5pbUlkeH0vX192YWx1ZV9fL2RlZmF1bHRDbGlwYCxcbiAgICAgICAgICAgICAgICAgICAgYF9fY29tcHNfXy4ke2FuaW1JZHh9LnZhbHVlLmRlZmF1bHRDbGlwYCxcbiAgICAgICAgICAgICAgICAgICAgYF9fY29tcHNfXy4ke2FuaW1JZHh9LmRlZmF1bHRDbGlwYCxcbiAgICAgICAgICAgICAgICAgIF07XG4gICAgICAgICAgICAgICAgICBsZXQgc2V0T2sgPSBmYWxzZTtcbiAgICAgICAgICAgICAgICAgIGZvciAoY29uc3QgcHRoIG9mIHBhdGhzVHJ5KSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IG9rID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwic2V0LXByb3BlcnR5XCIsIHtcbiAgICAgICAgICAgICAgICAgICAgICB1dWlkOiB3aXJlVXVpZCxcbiAgICAgICAgICAgICAgICAgICAgICBwYXRoOiBwdGgsXG4gICAgICAgICAgICAgICAgICAgICAgZHVtcDogY2xpcER1bXAgYXMgYW55LFxuICAgICAgICAgICAgICAgICAgICAgIHJlY29yZDogdHJ1ZSxcbiAgICAgICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgICAgICAgIGlmIChvayA9PT0gdHJ1ZSkge1xuICAgICAgICAgICAgICAgICAgICAgIHNldE9rID0gdHJ1ZTtcbiAgICAgICAgICAgICAgICAgICAgICBicmVhaztcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgaWYgKCFzZXRPaykge1xuICAgICAgICAgICAgICAgICAgICB3aXJlUmVzdWx0ID0geyBvazogZmFsc2UsIG1lc3NhZ2U6IFwiQ291bGQgbm90IHNldCBBbmltYXRpb24uZGVmYXVsdENsaXBcIiB9O1xuICAgICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgaWYgKHBsYXlPbikge1xuICAgICAgICAgICAgICAgICAgICAgIGZvciAoY29uc3QgcHRoIG9mIFtcbiAgICAgICAgICAgICAgICAgICAgICAgIGBjb21wb25lbnRzLyR7YW5pbUlkeH0vX192YWx1ZV9fL3BsYXlPbkxvYWRgLFxuICAgICAgICAgICAgICAgICAgICAgICAgYF9fY29tcHNfXy4ke2FuaW1JZHh9LnZhbHVlLnBsYXlPbkxvYWRgLFxuICAgICAgICAgICAgICAgICAgICAgIF0pIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInNldC1wcm9wZXJ0eVwiLCB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgIHV1aWQ6IHdpcmVVdWlkLFxuICAgICAgICAgICAgICAgICAgICAgICAgICBwYXRoOiBwdGgsXG4gICAgICAgICAgICAgICAgICAgICAgICAgIGR1bXA6IHsgdHlwZTogXCJjYy5Cb29sZWFuXCIsIHZhbHVlOiB0cnVlIH0sXG4gICAgICAgICAgICAgICAgICAgICAgICAgIHJlY29yZDogdHJ1ZSxcbiAgICAgICAgICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICBub3RpZnlTY2VuZU5vZGVDaGFuZ2VkKHdpcmVVdWlkKTtcbiAgICAgICAgICAgICAgICAgICAgd2lyZVJlc3VsdCA9IHsgb2s6IHRydWUsIG1lc3NhZ2U6IFwiQW5pbWF0aW9uLmRlZmF1bHRDbGlwIHNldFwiIH07XG4gICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgcmVzLndyaXRlSGVhZCgyMDApO1xuICAgICAgICAgICAgICByZXMuZW5kKFxuICAgICAgICAgICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgICAgICAgIHN0YXR1czogXCJzdWNjZXNzXCIsXG4gICAgICAgICAgICAgICAgICBtZXNzYWdlOiBgU3ByaXRlIGZyYW1lIGFuaW1hdGlvbiB3cml0dGVuIHRvICR7ZGJVcmx9YCxcbiAgICAgICAgICAgICAgICAgIHBhdGg6IGRiVXJsLFxuICAgICAgICAgICAgICAgICAgY2xpcF91dWlkOiBjbGlwVXVpZCxcbiAgICAgICAgICAgICAgICAgIGZyYW1lczogZnJhbWVVdWlkcy5sZW5ndGgsXG4gICAgICAgICAgICAgICAgICBmcHMsXG4gICAgICAgICAgICAgICAgICB3cmFwTW9kZSxcbiAgICAgICAgICAgICAgICAgIC4uLih3aXJlUmVzdWx0ID8geyB3aXJlOiB3aXJlUmVzdWx0IH0gOiB7fSksXG4gICAgICAgICAgICAgICAgICBoaW50OlxuICAgICAgICAgICAgICAgICAgICBcIk5vZGUgbXVzdCBoYXZlIGNjLlNwcml0ZSAoc2FtZSBub2RlIG9yIHNwcml0ZU5vZGVQYXRoKS4gSWYgd2lyZSBmYWlsZWQsIGFkZCBjYy5BbmltYXRpb24gYW5kIGFzc2lnbiBkZWZhdWx0Q2xpcCBtYW51YWxseS4gQ2FsbCBzYXZlX3Byb2plY3QgdG8gcGVyc2lzdC5cIixcbiAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICAgIHNlbmRFcnJvclJlcyhyZXMsIGBjcmVhdGVfc3ByaXRlX2ZyYW1lX2FuaW1hdGlvbiBmYWlsZWQ6ICR7ZXJyLm1lc3NhZ2V9YCwgMjAwLCB7XG4gICAgICAgICAgICAgICAgYWN0aW9uOiBcImNyZWF0ZV9zcHJpdGVfZnJhbWVfYW5pbWF0aW9uXCIsXG4gICAgICAgICAgICAgICAgc2V0X3N0YXR1czogXCJmYWlsZWRcIixcbiAgICAgICAgICAgICAgICBoaW50OiBcImZyYW1lczogcHJvamVjdCBwYXRocyB0byBpbWFnZXMvU3ByaXRlRnJhbWVzIG9yIFNwcml0ZUZyYW1lIHV1aWRzOyBwYXRoOiBhc3NldHMvLi4uL25hbWUuYW5pbTsgb3B0aW9uYWwgbm9kZVV1aWQgKyBzYW1lIG5vZGUgYXMgU3ByaXRlIGZvciBhdXRvIEFuaW1hdGlvbi5kZWZhdWx0Q2xpcC5cIixcbiAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuXG4gICAgICAgICAgc2VuZEVycm9yUmVzKHJlcywgYFVua25vd24gYWN0aW9uOiAke2FjdGlvbn1gLCA0MDQpO1xuICB9IGNhdGNoIChlKSB7XG4gICAgc2VuZEVycm9yUmVzKHJlcywgXCJJbnZhbGlkIEpTT04gb3IgcmVxdWVzdCBoYW5kbGluZyBlcnJvclwiLCA0MDApO1xuICB9XG59XG4iXX0=