"use strict";
/**
 * Helpers: node/component paths, UUID checks, asset path resolution, inspector summaries.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeSetProperty = normalizeSetProperty;
exports.flattenConfigValue = flattenConfigValue;
exports.notifySceneNodeChanged = notifySceneNodeChanged;
exports.isValidUuid = isValidUuid;
exports.toAssetDbUrl = toAssetDbUrl;
exports.toAssetDbUrlIfPathLike = toAssetDbUrlIfPathLike;
exports.resolveComponentPropertyPathByPropertyOnly = resolveComponentPropertyPathByPropertyOnly;
exports.readPropDump = readPropDump;
exports.queryEditorContextMcp = queryEditorContextMcp;
exports.resolveAssetLocationForMcp = resolveAssetLocationForMcp;
exports.parseAndValidateUuid = parseAndValidateUuid;
exports.resolveSpriteFrameUuid = resolveSpriteFrameUuid;
exports.getAssetQueryOptionsByDumpType = getAssetQueryOptionsByDumpType;
exports.toCocosDumpType = toCocosDumpType;
exports.resolveAssetPathToUuid = resolveAssetPathToUuid;
exports.looksLikeScriptAssetUuid = looksLikeScriptAssetUuid;
exports.resolveComponentForAddComponent = resolveComponentForAddComponent;
exports.getCompType = getCompType;
exports.resolveComponentPropertyPath = resolveComponentPropertyPath;
exports.buildNodeInspectorSummary = buildNodeInspectorSummary;
/** Merge position.x / scale.x style paths into full Vec3 set-property writes. */
async function normalizeSetProperty(uuid, path, value, explicitType) {
    var _a, _b, _c, _d, _e, _f, _g;
    const p = String(path).trim();
    const m = p.match(/^(position|scale|rotation|eulerAngles)\.(x|y|z)$/i);
    if (m) {
        const [, base, axis] = m;
        let current = { x: 0, y: 0, z: 0 };
        try {
            const nodeDump = await Editor.Message.request("scene", "query-node", uuid);
            if (nodeDump && nodeDump[base] && nodeDump[base].value && typeof nodeDump[base].value === "object") {
                const v = nodeDump[base].value;
                current = { x: Number(v.x) || 0, y: Number(v.y) || 0, z: Number(v.z) || 0 };
            }
        }
        catch (_) { }
        const num = Number(value);
        if (axis.toLowerCase() === "x")
            current.x = num;
        else if (axis.toLowerCase() === "y")
            current.y = num;
        else
            current.z = num;
        return { path: base, dump: { type: "cc.Vec3", value: current }, record: true };
    }
    if (p.toLowerCase() === "layer") {
        const layerValue = Math.floor(Number(value)) || 0;
        return { path: "layer", dump: { type: "cc.Integer", value: layerValue }, record: true };
    }
    const m2 = p.match(/^(contentSize|anchorPoint)(?:\.(x|y|width|height))?$/i);
    if (m2) {
        const [, base, axis] = m2;
        const isContentSize = base.toLowerCase() === "contentsize";
        let current = isContentSize ? { width: 100, height: 100 } : { x: 0.5, y: 0.5 };
        let compIdx = 0;
        try {
            const nodeDump = await Editor.Message.request("scene", "query-node", uuid);
            if (nodeDump && nodeDump.__comps__) {
                const comps = Array.isArray(nodeDump.__comps__) ? nodeDump.__comps__ : Object.keys(nodeDump.__comps__).map((k) => nodeDump.__comps__[k]);
                const idx = comps.findIndex((c) => getCompType(c).includes("UITransform"));
                if (idx >= 0)
                    compIdx = idx;
                const valObj = (_b = (_a = comps[compIdx]) === null || _a === void 0 ? void 0 : _a.__value__) !== null && _b !== void 0 ? _b : (_c = comps[compIdx]) === null || _c === void 0 ? void 0 : _c.value;
                const raw = valObj && valObj[base];
                if (raw != null && typeof raw === "object" && !Array.isArray(raw)) {
                    const v = raw.value != null ? raw.value : raw;
                    if (isContentSize && ("width" in v || "height" in v))
                        current = { width: Number(v.width) || 100, height: Number(v.height) || 100 };
                    else if (!isContentSize && ("x" in v || "y" in v))
                        current = { x: (_d = Number(v.x)) !== null && _d !== void 0 ? _d : 0.5, y: (_e = Number(v.y)) !== null && _e !== void 0 ? _e : 0.5 };
                }
            }
        }
        catch (_) { }
        if (axis) {
            const num = Number(value);
            const a = axis.toLowerCase();
            if (isContentSize) {
                if (a === "width")
                    current.width = num;
                else if (a === "height")
                    current.height = num;
                else if (a === "x")
                    current.width = num;
                else if (a === "y")
                    current.height = num;
            }
            else {
                if (a === "x")
                    current.x = num;
                else if (a === "y")
                    current.y = num;
            }
        }
        else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
            const v = value;
            if (isContentSize) {
                if (v.width !== undefined)
                    current.width = Number(v.width) || 100;
                if (v.height !== undefined)
                    current.height = Number(v.height) || 100;
            }
            else {
                if (v.x !== undefined)
                    current.x = (_f = Number(v.x)) !== null && _f !== void 0 ? _f : 0.5;
                if (v.y !== undefined)
                    current.y = (_g = Number(v.y)) !== null && _g !== void 0 ? _g : 0.5;
            }
        }
        const type = isContentSize ? "cc.Size" : "cc.Vec2";
        return { path: `components/${compIdx}/__value__/${base}`, dump: { type, value: current }, record: true };
    }
    const type = explicitType || typeof value;
    const cocosType = type === "number" ? "cc.Float" : type === "boolean" ? "cc.Boolean" : type === "string" ? "cc.String" : type === "integer" ? "cc.Integer" : type;
    return { path: p, dump: { type: cocosType, value }, record: true };
}
/** Flatten nested objects to leaf path -> value for set_project_config. */
function flattenConfigValue(pathPrefix, value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return [{ path: pathPrefix, value }];
    }
    const out = [];
    for (const key of Object.keys(value)) {
        const v = value[key];
        const subPath = pathPrefix ? `${pathPrefix}.${key}` : key;
        if (v !== null && typeof v === "object" && !Array.isArray(v) && v.constructor === Object) {
            out.push(...flattenConfigValue(subPath, v));
        }
        else {
            out.push({ path: subPath, value: v });
        }
    }
    return out;
}
/** After set-property, notify scene; snapshot is done in save_project, not here. */
function notifySceneNodeChanged(nodeUuid) {
    try {
        Editor.Message.broadcast("scene:notify-node-changed", nodeUuid);
    }
    catch (_) { }
    try {
        Editor.Message.broadcast("scene:component-changed", nodeUuid);
    }
    catch (_) { }
}
/** True if string is valid Cocos asset/node uuid; empty string clears refs. */
function isValidUuid(s) {
    if (typeof s !== "string")
        return false;
    const t = s.trim();
    if (t.length === 0)
        return true;
    if (t.length < 10)
        return false;
    if (/^[0-9a-fA-F-]{32,36}$/.test(t))
        return true;
    if (/^[0-9a-zA-Z+/=\-_@]+$/.test(t) && t.length <= 128)
        return true;
    return false;
}
/**
 * Normalize a project-relative asset path to a Cocos asset-db URL (`db://assets/...`).
 * Accepts `db://...`, `assets/foo`, or `foo` (treated as under `assets/`).
 */
function toAssetDbUrl(path) {
    const p = path.trim().replace(/\\/g, "/");
    if (!p)
        return p;
    if (p.startsWith("db://"))
        return p;
    const noLeading = p.replace(/^\/+/, "");
    if (noLeading.startsWith("assets/"))
        return `db://${noLeading}`;
    return `db://assets/${noLeading}`;
}
/** If `s` looks like a filesystem path, normalize with `toAssetDbUrl`; otherwise return trimmed (e.g. uuid). */
function toAssetDbUrlIfPathLike(s) {
    const t = s.trim().replace(/\\/g, "/");
    if (!t || t.startsWith("db://"))
        return t || s.trim();
    if (t.includes("/") || /^assets\//i.test(t))
        return toAssetDbUrl(t);
    return t;
}
/** Find resource property by name across all components when component is omitted. */
function resolveComponentPropertyPathByPropertyOnly(nodeDump, property) {
    let comps = nodeDump && nodeDump.__comps__;
    if (!comps)
        return null;
    if (!Array.isArray(comps)) {
        const keys = Object.keys(comps).filter((k) => /^\d+$/.test(k)).map((k) => parseInt(k, 10)).sort((a, b) => a - b);
        comps = keys.map((k) => comps[k]);
    }
    const propL = String(property).toLowerCase();
    for (let i = 0; i < comps.length; i++) {
        const comp = comps[i];
        const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
        if (!valueObj || typeof valueObj !== "object")
            continue;
        for (const key of Object.keys(valueObj)) {
            if (key.startsWith("__"))
                continue;
            const prop = valueObj[key];
            const isAssetLike = prop && typeof prop === "object" && (prop.__uuid__ != null || prop.type === "cc.Asset" || /SpriteFrame|Texture|Asset/.test(String(prop.type)));
            if (!isAssetLike)
                continue;
            const keyL = key.toLowerCase();
            if (keyL === propL || keyL.includes(propL) || propL.includes(keyL)) {
                const p = prop;
                let dumpType = p && p.type ? String(p.type) : "cc.Asset";
                if (key.toLowerCase() === "spriteframe")
                    dumpType = "cc.SpriteFrame";
                return {
                    index: i,
                    pathSlash: `components/${i}/__value__/${key}`,
                    pathDot: `__comps__.${i}.value.${key}`,
                    pathDotDirect: `__comps__.${i}.${key}`,
                    dumpType,
                    isAsset: true
                };
            }
        }
    }
    return null;
}
/** Read serialized IProperty `.value` if present; otherwise return the node as-is. */
function readPropDump(p) {
    if (p != null && typeof p === "object" && "value" in p)
        return p.value;
    return p;
}
/** Read-only: project path, editor version, scene dirty/root, hierarchy selection. */
async function queryEditorContextMcp(mcpBridgeVersion) {
    const project = {
        path: Editor.Project.path,
        name: Editor.Project.name,
        uuid: Editor.Project.uuid,
        tmpDir: Editor.Project.tmpDir,
    };
    const editor = { version: Editor.App.version, mcpBridgeVersion };
    let dirty = false;
    try {
        dirty = (await Editor.Message.request("scene", "query-dirty")) === true;
    }
    catch (_) { }
    let rootNodeUuid;
    let rootName;
    try {
        const tree = (await Editor.Message.request("scene", "query-node-tree"));
        if (tree && typeof tree === "object") {
            const t = tree;
            const u = readPropDump(t.uuid);
            const n = readPropDump(t.name);
            if (typeof u === "string")
                rootNodeUuid = u;
            if (typeof n === "string")
                rootName = n;
        }
    }
    catch (_) { }
    let nodeUuids = [];
    try {
        nodeUuids = Editor.Selection.getSelected("node") || [];
    }
    catch (_) { }
    return {
        project,
        editor,
        scene: { dirty, rootNodeUuid, rootName },
        selection: { nodeUuids },
    };
}
/**
 * Read-only uuid ↔ db url ↔ filesystem path via asset-db (for automation; not for set_component_property).
 * Pass exactly one of uuid, url, or path.
 */
async function resolveAssetLocationForMcp(payload) {
    const uuidIn = payload.uuid != null ? String(payload.uuid).trim() : "";
    const urlIn = payload.url != null ? String(payload.url).trim() : "";
    const pathIn = payload.path != null ? String(payload.path).trim() : "";
    const n = [uuidIn, urlIn, pathIn].filter(Boolean).length;
    if (n !== 1)
        throw new Error("Provide exactly one of uuid, url, or path");
    let uuid = "";
    if (uuidIn) {
        uuid = parseAndValidateUuid(uuidIn, "uuid");
    }
    else if (urlIn) {
        const dbUrl = urlIn.startsWith("db://") ? urlIn : toAssetDbUrl(urlIn);
        const resolved = (await Editor.Message.request("asset-db", "query-uuid", dbUrl));
        if (!resolved)
            throw new Error(`Could not resolve uuid from url: ${urlIn}`);
        uuid = String(resolved).trim();
    }
    else {
        const dbUrl = toAssetDbUrlIfPathLike(pathIn);
        let resolved = (await Editor.Message.request("asset-db", "query-uuid", dbUrl));
        if (!resolved)
            resolved = (await Editor.Message.request("asset-db", "query-uuid", pathIn));
        if (!resolved)
            throw new Error(`Could not resolve uuid from path: ${pathIn}`);
        uuid = String(resolved).trim();
    }
    let url = null;
    let fsPath = null;
    try {
        url = (await Editor.Message.request("asset-db", "query-url", uuid));
    }
    catch (_) {
        url = null;
    }
    try {
        fsPath = (await Editor.Message.request("asset-db", "query-path", uuid));
    }
    catch (_) {
        fsPath = null;
    }
    let displayName;
    let type;
    try {
        const info = (await Editor.Message.request("asset-db", "query-asset-info", uuid));
        if (info) {
            type = info.type != null ? String(info.type) : undefined;
            const p = info.path != null ? String(info.path) : info.url != null ? String(info.url) : "";
            displayName =
                info.displayName != null
                    ? String(info.displayName)
                    : p
                        ? p.replace(/^.*[/\\]/, "")
                        : undefined;
        }
    }
    catch (_) { }
    return { uuid, url, fsPath, displayName, type };
}
/** Parse uuid from string or { uuid } / { __uuid__ }; throws if invalid. Empty clears ref. */
function parseAndValidateUuid(value, fieldName) {
    var _a;
    let uuid;
    if (value != null && typeof value === "object" && ("__uuid__" in value || "uuid" in value)) {
        uuid = String((_a = value.uuid) !== null && _a !== void 0 ? _a : value.__uuid__).trim();
    }
    else if (typeof value === "string") {
        uuid = value.trim();
    }
    else {
        throw new Error(`${fieldName} must be uuid string or object { uuid } / { __uuid__ }`);
    }
    if (!isValidUuid(uuid))
        throw new Error(`${fieldName}: invalid Cocos uuid (or empty to clear), length=${uuid.length}`);
    return uuid;
}
/**
 * Resolve main asset uuid to SpriteFrame sub-asset uuid for set-property.
 * Pass-through if already contains @; else subAssets from asset-db or @f9941 for images.
 */
async function resolveSpriteFrameUuid(mainOrSubUuid) {
    var _a, _b;
    const s = String(mainOrSubUuid).trim();
    if (!s)
        throw new Error("asset uuid is empty");
    if (s.includes("@"))
        return s;
    let info = null;
    try {
        info = await Editor.Message.request("asset-db", "query-asset-info", s);
    }
    catch (_) {
        throw new Error(`asset missing or inaccessible: ${s}`);
    }
    if (!info || (info.uuid == null && info.__uuid__ == null)) {
        throw new Error(`asset not found: ${s}`);
    }
    const mainUuid = String((_a = info.uuid) !== null && _a !== void 0 ? _a : info.__uuid__).trim();
    const targetType = "cc.spriteframe";
    if (info.subAssets && typeof info.subAssets === "object") {
        for (const key of Object.keys(info.subAssets)) {
            const sub = info.subAssets[key];
            if (sub && sub.type && String(sub.type).toLowerCase() === targetType) {
                return String((_b = sub.uuid) !== null && _b !== void 0 ? _b : sub.__uuid__).trim();
            }
        }
    }
    const typeStr = info.type ? String(info.type).toLowerCase() : "";
    if (typeStr.includes("image"))
        return mainUuid + "@f9941";
    throw new Error(`asset is not an image; cannot use as SpriteFrame: ${s}`);
}
/** query-assets options from dump type (textures, prefabs, …). */
function getAssetQueryOptionsByDumpType(dumpType) {
    const t = String(dumpType).toLowerCase();
    if (t.includes("spriteframe") || t === "cc.spriteframe")
        return { extname: [".png", ".jpg", ".jpeg", ".webp"] };
    if (t.includes("texture") || t.includes("imageasset"))
        return { extname: [".png", ".jpg", ".jpeg", ".webp"] };
    if (t.includes("prefab"))
        return { extname: [".prefab"] };
    if (t.includes("scene"))
        return { extname: [".scene"] };
    if (t.includes("material"))
        return { extname: [".mtl", ".effect"] };
    if (t.includes("spriteatlas") || t.includes("atlas"))
        return { extname: [".atlas", ".json"] };
    if (t.includes("audioclip"))
        return { extname: [".mp3", ".wav", ".ogg"] };
    if (t.includes("font"))
        return { extname: [".ttf", ".otf"] };
    return { extname: [".png", ".jpg", ".prefab", ".scene"] };
}
/** Map JS values to Cocos dump type strings (cc.*) for set-property.
 * spriteFrame property name forces cc.SpriteFrame. */
function toCocosDumpType(value, existingType, propertyName) {
    const prop = propertyName != null ? String(propertyName).trim().toLowerCase() : "";
    if (prop.includes("spriteframe"))
        return "cc.SpriteFrame";
    if (prop === "color")
        return "cc.Color";
    if (prop.includes("spacing"))
        return "cc.Float";
    if (prop === "string")
        return "cc.String";
    if (existingType && typeof existingType === "string" && existingType.startsWith("cc."))
        return existingType;
    if (value === null || value === undefined)
        return existingType || "cc.String";
    if (typeof value === "boolean")
        return "cc.Boolean";
    if (typeof value === "number")
        return Number.isInteger(value) ? "cc.Integer" : "cc.Float";
    if (typeof value === "string")
        return "cc.String";
    if (typeof value === "object" && value !== null && "__uuid__" in value)
        return existingType || "cc.Asset";
    return existingType || "cc.String";
}
/** Resolve project path or options list index to asset uuid. */
async function resolveAssetPathToUuid(pathOrIndex, opts) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    if (typeof pathOrIndex === "number") {
        const list = (opts === null || opts === void 0 ? void 0 : opts.optionsList) || [];
        const idx = Math.floor(pathOrIndex);
        if (idx < 0 || idx >= list.length)
            throw new Error(`assetIndex ${pathOrIndex} out of range (${list.length} items)`);
        const u = (_a = list[idx].uuid) !== null && _a !== void 0 ? _a : (_b = list[idx].value) === null || _b === void 0 ? void 0 : _b.uuid;
        if (!u)
            throw new Error(`options[${idx}] has no uuid`);
        const mainUuid = String(u).trim();
        if ((opts === null || opts === void 0 ? void 0 : opts.assetType) && opts.assetType.toLowerCase().includes("spriteframe") && !mainUuid.includes("@")) {
            return mainUuid + "@f9941";
        }
        return mainUuid;
    }
    const pathRaw = String(pathOrIndex).trim();
    if (!pathRaw)
        throw new Error("assetPath is empty");
    const path = pathRaw.replace(/\\/g, "/");
    const seen = new Set();
    const candidates = [];
    const addCandidate = (s) => {
        const t = s.trim().replace(/\\/g, "/");
        if (!t || seen.has(t))
            return;
        seen.add(t);
        candidates.push(t);
    };
    addCandidate(path);
    if (path.startsWith("db://")) {
        const rest = path.slice("db://".length).replace(/^\/+/, "");
        addCandidate(rest);
        addCandidate(toAssetDbUrl(rest));
    }
    else {
        addCandidate(toAssetDbUrl(path));
        if (!/^assets\//i.test(path)) {
            addCandidate("assets/" + path.replace(/^\/+/, ""));
        }
    }
    const base = path.replace(/^db:\/\/assets\/?/i, "").replace(/^assets\/?/i, "");
    if (!/\.(png|jpg|jpeg|webp|prefab|scene|mtl|effect|atlas|json|ttf|otf|mp3|wav|ogg)$/i.test(path)) {
        addCandidate(path + ".png");
        addCandidate(base + ".png");
        addCandidate("assets/" + base + ".png");
        addCandidate("db://assets/" + base + ".png");
        addCandidate(toAssetDbUrl(base + ".png"));
    }
    for (const p of candidates) {
        try {
            const info = await Editor.Message.request("asset-db", "query-asset-info", p);
            if (info && (info.uuid != null || info.__uuid__ != null)) {
                const mainUuid = String((_c = info.uuid) !== null && _c !== void 0 ? _c : info.__uuid__).trim();
                // Pick matching sub-asset (SpriteFrame / Texture2D)
                if (opts === null || opts === void 0 ? void 0 : opts.assetType) {
                    const targetType = opts.assetType.toLowerCase();
                    if (info.subAssets) {
                        for (const subKey of Object.keys(info.subAssets)) {
                            const subAsset = info.subAssets[subKey];
                            if (subAsset && subAsset.type && subAsset.type.toLowerCase() === targetType) {
                                return String((_d = subAsset.uuid) !== null && _d !== void 0 ? _d : subAsset.__uuid__).trim();
                            }
                        }
                    }
                    // Fallback: SpriteFrame on image main asset -> append @f9941
                    if (targetType.includes("spriteframe") && info.type && info.type.toLowerCase().includes("image")) {
                        return mainUuid + "@f9941";
                    }
                }
                return mainUuid;
            }
        }
        catch (_) { }
    }
    try {
        const list = await Editor.Message.request("asset-db", "query-assets", { extname: [".png", ".jpg", ".jpeg", ".webp", ".prefab", ".scene"] });
        if (Array.isArray(list) && list.length > 0) {
            const pathNorm = base.replace(/\\/g, "/").toLowerCase();
            const pathSegments = pathNorm.split("/").filter(Boolean);
            const lastSegment = pathSegments.length > 0 ? pathSegments[pathSegments.length - 1] : "";
            for (const item of list) {
                const p = ((_f = (_e = item.path) !== null && _e !== void 0 ? _e : item.url) !== null && _f !== void 0 ? _f : "").replace(/\\/g, "/");
                const pNorm = p.toLowerCase();
                if (!p)
                    continue;
                const uuid = (_g = item.uuid) !== null && _g !== void 0 ? _g : (_h = item.value) === null || _h === void 0 ? void 0 : _h.uuid;
                if (!uuid)
                    continue;
                if (pNorm === pathNorm || pNorm.endsWith("/" + pathNorm) || pNorm.endsWith(pathNorm + ".png") ||
                    pNorm.includes("/" + pathNorm) || pNorm.includes(pathNorm + ".png") ||
                    (lastSegment && (pNorm.endsWith("/" + lastSegment) || pNorm.endsWith("/" + lastSegment + ".png")))) {
                    const mainUuid = String(uuid).trim();
                    if (opts === null || opts === void 0 ? void 0 : opts.assetType) {
                        const targetType = opts.assetType.toLowerCase();
                        if (targetType.includes("spriteframe") && /\.(png|jpg|jpeg|webp)$/.test(pNorm) && !mainUuid.includes("@")) {
                            return mainUuid + "@f9941";
                        }
                    }
                    return mainUuid;
                }
            }
        }
    }
    catch (_) { }
    throw new Error(`Could not resolve asset uuid; tried: ${candidates.slice(0, 5).join(", ")} and query-assets`);
}
/**
 * True when `s` is likely a Cocos script (or any) asset UUID, not a short TS class name like `PokerBlock`.
 * Avoids treating bare identifiers as UUIDs (isValidUuid is intentionally permissive).
 */
function looksLikeScriptAssetUuid(s) {
    const t = s.trim();
    if (t.length < 20)
        return false;
    if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/i.test(t))
        return true;
    if (/^[0-9a-fA-F]{32}$/i.test(t) && t.length === 32)
        return true;
    if (t.length <= 128 && /[0-9]/.test(t) && /^[0-9a-zA-Z+/=_-]+$/.test(t))
        return true;
    return false;
}
/**
 * Resolve `add_component` / scene `create-component` payload: engine `cc.*`, script path, script asset uuid,
 * or a unique script basename (matches `Foo.ts` / `Foo.js` under assets).
 */
async function resolveComponentForAddComponent(input) {
    var _a, _b;
    const raw = String(input !== null && input !== void 0 ? input : "").trim();
    if (!raw)
        throw new Error("component name is empty");
    if (/^cc\./i.test(raw)) {
        return { component: raw, resolvedFrom: "engine" };
    }
    const pathLike = /[\\/]/.test(raw) ||
        /^db:\/\//i.test(raw) ||
        /\.(ts|js)$/i.test(raw);
    if (pathLike) {
        const uuid = await resolveAssetPathToUuid(raw);
        return { component: uuid, resolvedFrom: "script_path" };
    }
    if (looksLikeScriptAssetUuid(raw)) {
        return { component: raw.trim(), resolvedFrom: "script_uuid" };
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw)) {
        const sym = raw;
        let list = [];
        try {
            list = (await Editor.Message.request("asset-db", "query-assets", {
                extname: [".ts", ".js"],
                pattern: `**/${sym}.ts`,
            }));
        }
        catch (_c) {
            list = [];
        }
        if (!Array.isArray(list))
            list = [];
        if (list.length > 80)
            list = list.slice(0, 80);
        if (list.length === 0) {
            try {
                list = (await Editor.Message.request("asset-db", "query-assets", {
                    extname: [".ts", ".js"],
                    pattern: `**/${sym}.js`,
                }));
            }
            catch (_d) {
                list = [];
            }
        }
        if (!Array.isArray(list))
            list = [];
        if (list.length > 80)
            list = list.slice(0, 80);
        if (list.length === 0) {
            try {
                const big = (await Editor.Message.request("asset-db", "query-assets", {
                    extname: [".ts", ".js"],
                }));
                if (Array.isArray(big) && big.length) {
                    const endsTs = `/${sym}.ts`.toLowerCase();
                    const endsJs = `/${sym}.js`.toLowerCase();
                    list = big
                        .filter((item) => {
                        var _a, _b;
                        const row = item;
                        const p = String((_b = (_a = row.path) !== null && _a !== void 0 ? _a : row.url) !== null && _b !== void 0 ? _b : "").replace(/\\/g, "/");
                        const pl = p.toLowerCase();
                        return pl.endsWith(endsTs) || pl.endsWith(endsJs);
                    })
                        .slice(0, 120);
                }
            }
            catch (e) {
                const msg = e instanceof Error ? e.message : String(e);
                throw new Error(`Could not resolve script "${raw}": ${msg}`);
            }
        }
        if (list.length > 1) {
            const paths = list
                .map((item) => { var _a, _b; return String((_b = (_a = item.path) !== null && _a !== void 0 ? _a : item.url) !== null && _b !== void 0 ? _b : "").replace(/\\/g, "/"); })
                .filter(Boolean)
                .slice(0, 15);
            throw new Error(`Ambiguous script "${sym}": ${list.length} files match basename. Pass full path (e.g. assets/scripts/${sym}.ts) or script asset uuid from query_assets. Sample: ${paths.join("; ")}`);
        }
        if (list.length === 1) {
            const row = list[0];
            const uuid = (_a = row.uuid) !== null && _a !== void 0 ? _a : (_b = row.value) === null || _b === void 0 ? void 0 : _b.uuid;
            if (!uuid)
                throw new Error(`Script row for ${sym} has no uuid`);
            return { component: String(uuid).trim(), resolvedFrom: "script_classname" };
        }
        throw new Error(`No script "${raw}" found (expected assets/**/${raw}.ts or .js). Use full path or script asset uuid from query_assets.`);
    }
    throw new Error(`Unknown componentName "${raw}". Use engine name (cc.Sprite), assets/.../Foo.ts, script asset uuid, or unique basename Foo matching Foo.ts.`);
}
const COMPONENT_ALIASES = {
    "label": ["label", "richview", "cc.label", "cc.richview"],
    "cc.label": ["label", "richview", "cc.label", "cc.richview"],
    "richview": ["richview", "label", "cc.richview", "cc.label"],
    "cc.richview": ["richview", "label", "cc.richview", "cc.label"],
    "widget": ["widget", "cc.widget", "uiwidget"],
    "cc.widget": ["widget", "cc.widget", "uiwidget"],
    "sprite": ["sprite", "cc.sprite", "spriterenderer", "cc.spriterenderer", "uisprite", "cc.uisprite"],
    "cc.sprite": ["sprite", "cc.sprite", "spriterenderer", "cc.spriterenderer", "uisprite", "cc.uisprite"],
};
const PROPERTY_ALIASES = {
    "string": ["string", "text"],
    "text": ["text", "string"],
    "spriteframe": ["spriteFrame", "spriteframe", "sprite_frame"],
    "spriteFrame": ["spriteFrame", "spriteframe", "sprite_frame"],
};
function resolvePropFromValueObj(valueObj, property) {
    if (!valueObj || typeof valueObj !== "object")
        return null;
    const propKeys = PROPERTY_ALIASES[property] || [property];
    for (const key of propKeys) {
        if (Object.prototype.hasOwnProperty.call(valueObj, key)) {
            return { actualProp: key, prop: valueObj[key] };
        }
    }
    const propL = String(property).toLowerCase();
    for (const key of Object.keys(valueObj)) {
        if (key.startsWith("__"))
            continue;
        if (key.toLowerCase() === propL)
            return { actualProp: key, prop: valueObj[key] };
    }
    return null;
}
/** Component type string from dump (__type__ / type.value / type). */
function getCompType(c) {
    if (!c)
        return "";
    if (c.__type__ != null && typeof c.__type__ === "string")
        return c.__type__;
    if (c.type != null) {
        if (typeof c.type === "string")
            return c.type;
        if (typeof c.type === "object" && c.type.value != null)
            return String(c.type.value);
    }
    return "";
}
/** Resolve component index and property paths for set-property. */
function resolveComponentPropertyPath(nodeDump, component, property) {
    let comps = nodeDump && nodeDump.__comps__;
    if (!comps)
        return null;
    if (!Array.isArray(comps)) {
        const keys = Object.keys(comps).filter((k) => /^\d+$/.test(k)).map((k) => parseInt(k, 10)).sort((a, b) => a - b);
        comps = keys.map((k) => comps[k]);
    }
    if (!comps.length)
        return null;
    let idx = -1;
    if (typeof component === "number") {
        idx = component >= 0 && component < comps.length ? component : -1;
    }
    else {
        const needle = String(component).trim().toLowerCase();
        const aliases = COMPONENT_ALIASES[needle] || [needle];
        const componentMatches = [];
        for (let i = 0; i < comps.length; i++) {
            const c = comps[i];
            const name = (c && (c.value && c.value.name || c.name)) || "";
            const type = getCompType(c);
            const nameL = String(name).toLowerCase();
            const typeL = String(type).toLowerCase();
            const match = aliases.some((a) => nameL.includes(a) || typeL.includes(a) || nameL === a || typeL === a)
                || nameL.includes(needle) || typeL.includes(needle);
            if (match)
                componentMatches.push(i);
        }
        for (const i of componentMatches) {
            const valueObj = comps[i] && (comps[i].__value__ !== undefined ? comps[i].__value__ : comps[i].value);
            if (resolvePropFromValueObj(valueObj, property)) {
                idx = i;
                break;
            }
        }
        if (idx < 0 && componentMatches.length > 0)
            idx = componentMatches[0];
        if (idx < 0) {
            for (let i = 0; i < comps.length; i++) {
                const valueObj = comps[i] && (comps[i].__value__ !== undefined ? comps[i].__value__ : comps[i].value);
                if (resolvePropFromValueObj(valueObj, property)) {
                    idx = i;
                    break;
                }
            }
        }
    }
    if (idx < 0)
        return null;
    const comp = comps[idx];
    const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
    if (!valueObj)
        return null;
    const resolved = resolvePropFromValueObj(valueObj, property);
    if (!resolved)
        return null;
    const { actualProp, prop } = resolved;
    const p = prop;
    const isAsset = prop && typeof prop === "object" && (p && (p.__uuid__ != null || p.type === "cc.Asset" || p.type === "cc.SpriteFrame"));
    let dumpType = prop && typeof prop === "object" && p && p.type ? String(p.type) : (isAsset ? "cc.Asset" : "cc.String");
    if (actualProp && String(actualProp).toLowerCase() === "spriteframe")
        dumpType = "cc.SpriteFrame";
    return {
        index: idx,
        pathSlash: `components/${idx}/__value__/${actualProp}`,
        pathDot: `__comps__.${idx}.value.${actualProp}`,
        pathDotDirect: `__comps__.${idx}.${actualProp}`,
        dumpType,
        isAsset: !!isAsset || dumpType === "cc.SpriteFrame"
    };
}
/** WYSIWYG inspector summary from Cocos 3.x dump: node keys and __comps__.i.prop paths. */
function buildNodeInspectorSummary(dump, nodeUuid) {
    var _a, _b, _c;
    const out = {
        uuid: nodeUuid,
        name: ((_c = (_b = (_a = dump === null || dump === void 0 ? void 0 : dump.name) === null || _a === void 0 ? void 0 : _a.value) !== null && _b !== void 0 ? _b : dump === null || dump === void 0 ? void 0 : dump.name) !== null && _c !== void 0 ? _c : ""),
        nodeProperties: [],
        components: [],
    };
    for (const key of Object.keys(dump || {})) {
        if (key.startsWith("__"))
            continue;
        const propDump = dump[key];
        if (propDump && typeof propDump === "object" && "type" in propDump && "value" in propDump) {
            const type = String(propDump.type);
            const value = propDump.value;
            const isAsset = value && typeof value === "object" && "__uuid__" in value;
            out.nodeProperties.push({
                name: key,
                path: key,
                type,
                value: isAsset ? value.__uuid__ : value,
                setHint: `update_node(uuid, path="${key}", value=...)`,
            });
        }
    }
    const comps = dump === null || dump === void 0 ? void 0 : dump.__comps__;
    if (Array.isArray(comps)) {
        comps.forEach((comp, index) => {
            var _a;
            const compType = (_a = comp === null || comp === void 0 ? void 0 : comp.__type__) !== null && _a !== void 0 ? _a : "Unknown";
            const compSummary = { index, type: String(compType), properties: [] };
            for (const key of Object.keys(comp || {})) {
                if (key.startsWith("__"))
                    continue;
                const propDump = comp[key];
                if (propDump && typeof propDump === "object" && "type" in propDump && "value" in propDump) {
                    const type = String(propDump.type);
                    const value = propDump.value;
                    const isAsset = value && typeof value === "object" && "__uuid__" in value;
                    const enginePath = `__comps__.${index}.${key}`;
                    compSummary.properties.push({
                        name: key,
                        path: enginePath,
                        type,
                        value: isAsset ? value.__uuid__ : value,
                        setHint: `update_node(uuid, path="${enginePath}", value=...)`,
                    });
                }
            }
            out.components.push(compSummary);
        });
    }
    return out;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidXRpbHMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvdXRpbHMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOztHQUVHOztBQUdILG9EQTZFQztBQUdELGdEQWVDO0FBR0Qsd0RBT0M7QUFHRCxrQ0FRQztBQU1ELG9DQU9DO0FBR0Qsd0RBS0M7QUFHRCxnR0FxQ0M7QUFHRCxvQ0FHQztBQUdELHNEQXVDQztBQWNELGdFQXVEQztBQUdELG9EQVdDO0FBTUQsd0RBMEJDO0FBR0Qsd0VBV0M7QUFJRCwwQ0FhQztBQUdELHdEQXVHQztBQU1ELDREQU9DO0FBTUQsMEVBNkZDO0FBb0NELGtDQVFDO0FBR0Qsb0VBa0VDO0FBR0QsOERBeURDO0FBM3ZCRCxpRkFBaUY7QUFDMUUsS0FBSyxVQUFVLG9CQUFvQixDQUN4QyxJQUFZLEVBQ1osSUFBWSxFQUNaLEtBQWMsRUFDZCxZQUFxQjs7SUFFckIsTUFBTSxDQUFDLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQzlCLE1BQU0sQ0FBQyxHQUFHLENBQUMsQ0FBQyxLQUFLLENBQUMsbURBQW1ELENBQUMsQ0FBQztJQUN2RSxJQUFJLENBQUMsRUFBRSxDQUFDO1FBQ04sTUFBTSxDQUFDLEVBQUUsSUFBSSxFQUFFLElBQUksQ0FBQyxHQUFHLENBQUMsQ0FBQztRQUN6QixJQUFJLE9BQU8sR0FBd0MsRUFBRSxDQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRSxDQUFDO1FBQ3hFLElBQUksQ0FBQztZQUNILE1BQU0sUUFBUSxHQUFHLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLFlBQVksRUFBRSxJQUFJLENBQVEsQ0FBQztZQUNsRixJQUFJLFFBQVEsSUFBSSxRQUFRLENBQUMsSUFBSSxDQUFDLElBQUksUUFBUSxDQUFDLElBQUksQ0FBQyxDQUFDLEtBQUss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QUFJLFVBQVUsSUFBSSxLQUFLLENBQUM7b0JBQzFFLE1BQU0sVUFBVSxHQUFHLGFBQWEsS0FBSyxJQUFJLEdBQUcsRUFBRSxDQUFDO29CQUMvQyxXQUFXLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQzt3QkFDMUIsSUFBSSxFQUFFLEdBQUc7d0JBQ1QsSUFBSSxFQUFFLFVBQVU7d0JBQ2hCLElBQUk7d0JBQ0osS0FBSyxFQUFFLE9BQU8sQ0FBQyxDQUFDLENBQUUsS0FBYSxDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUMsS0FBSzt3QkFDaEQsT0FBTyxFQUFFLDJCQUEyQixVQUFVLGVBQWU7cUJBQzlELENBQUMsQ0FBQztnQkFDTCxDQUFDO1lBQ0gsQ0FBQztZQUNELEdBQUcsQ0FBQyxVQUFVLENBQUMsSUFBSSxDQUFDLFdBQVcsQ0FBQyxDQUFDO1FBQ25DLENBQUMsQ0FBQyxDQUFDO0lBQ0wsQ0FBQztJQUNELE9BQU8sR0FBRyxDQUFDO0FBQ2IsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogSGVscGVyczogbm9kZS9jb21wb25lbnQgcGF0aHMsIFVVSUQgY2hlY2tzLCBhc3NldCBwYXRoIHJlc29sdXRpb24sIGluc3BlY3RvciBzdW1tYXJpZXMuXG4gKi9cblxuLyoqIE1lcmdlIHBvc2l0aW9uLnggLyBzY2FsZS54IHN0eWxlIHBhdGhzIGludG8gZnVsbCBWZWMzIHNldC1wcm9wZXJ0eSB3cml0ZXMuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gbm9ybWFsaXplU2V0UHJvcGVydHkoXG4gIHV1aWQ6IHN0cmluZyxcbiAgcGF0aDogc3RyaW5nLFxuICB2YWx1ZTogdW5rbm93bixcbiAgZXhwbGljaXRUeXBlPzogc3RyaW5nXG4pOiBQcm9taXNlPHsgcGF0aDogc3RyaW5nOyBkdW1wOiB7IHR5cGU6IHN0cmluZzsgdmFsdWU6IHVua25vd24gfTsgcmVjb3JkPzogYm9vbGVhbiB9PiB7XG4gIGNvbnN0IHAgPSBTdHJpbmcocGF0aCkudHJpbSgpO1xuICBjb25zdCBtID0gcC5tYXRjaCgvXihwb3NpdGlvbnxzY2FsZXxyb3RhdGlvbnxldWxlckFuZ2xlcylcXC4oeHx5fHopJC9pKTtcbiAgaWYgKG0pIHtcbiAgICBjb25zdCBbLCBiYXNlLCBheGlzXSA9IG07XG4gICAgbGV0IGN1cnJlbnQ6IHsgeDogbnVtYmVyOyB5OiBudW1iZXI7IHo6IG51bWJlciB9ID0geyB4OiAwLCB5OiAwLCB6OiAwIH07XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IG5vZGVEdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCB1dWlkKSBhcyBhbnk7XG4gICAgICBpZiAobm9kZUR1bXAgJiYgbm9kZUR1bXBbYmFzZV0gJiYgbm9kZUR1bXBbYmFzZV0udmFsdWUgJiYgdHlwZW9mIG5vZGVEdW1wW2Jhc2VdLnZhbHVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgIGNvbnN0IHYgPSBub2RlRHVtcFtiYXNlXS52YWx1ZTtcbiAgICAgICAgY3VycmVudCA9IHsgeDogTnVtYmVyKHYueCkgfHwgMCwgeTogTnVtYmVyKHYueSkgfHwgMCwgejogTnVtYmVyKHYueikgfHwgMCB9O1xuICAgICAgfVxuICAgIH0gY2F0Y2ggKF8pIHt9XG4gICAgY29uc3QgbnVtID0gTnVtYmVyKHZhbHVlKTtcbiAgICBpZiAoYXhpcy50b0xvd2VyQ2FzZSgpID09PSBcInhcIikgY3VycmVudC54ID0gbnVtO1xuICAgIGVsc2UgaWYgKGF4aXMudG9Mb3dlckNhc2UoKSA9PT0gXCJ5XCIpIGN1cnJlbnQueSA9IG51bTtcbiAgICBlbHNlIGN1cnJlbnQueiA9IG51bTtcbiAgICByZXR1cm4geyBwYXRoOiBiYXNlLCBkdW1wOiB7IHR5cGU6IFwiY2MuVmVjM1wiLCB2YWx1ZTogY3VycmVudCB9LCByZWNvcmQ6IHRydWUgfTtcbiAgfVxuICBpZiAocC50b0xvd2VyQ2FzZSgpID09PSBcImxheWVyXCIpIHtcbiAgICBjb25zdCBsYXllclZhbHVlID0gTWF0aC5mbG9vcihOdW1iZXIodmFsdWUpKSB8fCAwO1xuICAgIHJldHVybiB7IHBhdGg6IFwibGF5ZXJcIiwgZHVtcDogeyB0eXBlOiBcImNjLkludGVnZXJcIiwgdmFsdWU6IGxheWVyVmFsdWUgfSwgcmVjb3JkOiB0cnVlIH07XG4gIH1cbiAgY29uc3QgbTIgPSBwLm1hdGNoKC9eKGNvbnRlbnRTaXplfGFuY2hvclBvaW50KSg/OlxcLih4fHl8d2lkdGh8aGVpZ2h0KSk/JC9pKTtcbiAgaWYgKG0yKSB7XG4gICAgY29uc3QgWywgYmFzZSwgYXhpc10gPSBtMjtcbiAgICBjb25zdCBpc0NvbnRlbnRTaXplID0gYmFzZS50b0xvd2VyQ2FzZSgpID09PSBcImNvbnRlbnRzaXplXCI7XG4gICAgbGV0IGN1cnJlbnQ6IFJlY29yZDxzdHJpbmcsIG51bWJlcj4gPSBpc0NvbnRlbnRTaXplID8geyB3aWR0aDogMTAwLCBoZWlnaHQ6IDEwMCB9IDogeyB4OiAwLjUsIHk6IDAuNSB9O1xuICAgIGxldCBjb21wSWR4ID0gMDtcbiAgICB0cnkge1xuICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHV1aWQpIGFzIGFueTtcbiAgICAgIGlmIChub2RlRHVtcCAmJiBub2RlRHVtcC5fX2NvbXBzX18pIHtcbiAgICAgICAgY29uc3QgY29tcHMgPSBBcnJheS5pc0FycmF5KG5vZGVEdW1wLl9fY29tcHNfXykgPyBub2RlRHVtcC5fX2NvbXBzX18gOiBPYmplY3Qua2V5cyhub2RlRHVtcC5fX2NvbXBzX18pLm1hcCgoazogc3RyaW5nKSA9PiBub2RlRHVtcC5fX2NvbXBzX19ba10pO1xuICAgICAgICBjb25zdCBpZHggPSBjb21wcy5maW5kSW5kZXgoKGM6IGFueSkgPT4gZ2V0Q29tcFR5cGUoYykuaW5jbHVkZXMoXCJVSVRyYW5zZm9ybVwiKSk7XG4gICAgICAgIGlmIChpZHggPj0gMCkgY29tcElkeCA9IGlkeDtcbiAgICAgICAgY29uc3QgdmFsT2JqID0gY29tcHNbY29tcElkeF0/Ll9fdmFsdWVfXyA/PyBjb21wc1tjb21wSWR4XT8udmFsdWU7XG4gICAgICAgIGNvbnN0IHJhdyA9IHZhbE9iaiAmJiB2YWxPYmpbYmFzZV07XG4gICAgICAgIGlmIChyYXcgIT0gbnVsbCAmJiB0eXBlb2YgcmF3ID09PSBcIm9iamVjdFwiICYmICFBcnJheS5pc0FycmF5KHJhdykpIHtcbiAgICAgICAgICBjb25zdCB2ID0gKHJhdyBhcyBhbnkpLnZhbHVlICE9IG51bGwgPyAocmF3IGFzIGFueSkudmFsdWUgOiByYXc7XG4gICAgICAgICAgaWYgKGlzQ29udGVudFNpemUgJiYgKFwid2lkdGhcIiBpbiB2IHx8IFwiaGVpZ2h0XCIgaW4gdikpIGN1cnJlbnQgPSB7IHdpZHRoOiBOdW1iZXIoKHYgYXMgYW55KS53aWR0aCkgfHwgMTAwLCBoZWlnaHQ6IE51bWJlcigodiBhcyBhbnkpLmhlaWdodCkgfHwgMTAwIH07XG4gICAgICAgICAgZWxzZSBpZiAoIWlzQ29udGVudFNpemUgJiYgKFwieFwiIGluIHYgfHwgXCJ5XCIgaW4gdikpIGN1cnJlbnQgPSB7IHg6IE51bWJlcigodiBhcyBhbnkpLngpID8/IDAuNSwgeTogTnVtYmVyKCh2IGFzIGFueSkueSkgPz8gMC41IH07XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9IGNhdGNoIChfKSB7fVxuICAgIGlmIChheGlzKSB7XG4gICAgICBjb25zdCBudW0gPSBOdW1iZXIodmFsdWUpO1xuICAgICAgY29uc3QgYSA9IGF4aXMudG9Mb3dlckNhc2UoKTtcbiAgICAgIGlmIChpc0NvbnRlbnRTaXplKSB7XG4gICAgICAgIGlmIChhID09PSBcIndpZHRoXCIpIGN1cnJlbnQud2lkdGggPSBudW07XG4gICAgICAgIGVsc2UgaWYgKGEgPT09IFwiaGVpZ2h0XCIpIGN1cnJlbnQuaGVpZ2h0ID0gbnVtO1xuICAgICAgICBlbHNlIGlmIChhID09PSBcInhcIikgY3VycmVudC53aWR0aCA9IG51bTtcbiAgICAgICAgZWxzZSBpZiAoYSA9PT0gXCJ5XCIpIGN1cnJlbnQuaGVpZ2h0ID0gbnVtO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgaWYgKGEgPT09IFwieFwiKSBjdXJyZW50LnggPSBudW07XG4gICAgICAgIGVsc2UgaWYgKGEgPT09IFwieVwiKSBjdXJyZW50LnkgPSBudW07XG4gICAgICB9XG4gICAgfSBlbHNlIGlmICh0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgdmFsdWUgIT09IG51bGwgJiYgIUFycmF5LmlzQXJyYXkodmFsdWUpKSB7XG4gICAgICBjb25zdCB2ID0gdmFsdWUgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gICAgICBpZiAoaXNDb250ZW50U2l6ZSkge1xuICAgICAgICBpZiAodi53aWR0aCAhPT0gdW5kZWZpbmVkKSBjdXJyZW50LndpZHRoID0gTnVtYmVyKHYud2lkdGgpIHx8IDEwMDtcbiAgICAgICAgaWYgKHYuaGVpZ2h0ICE9PSB1bmRlZmluZWQpIGN1cnJlbnQuaGVpZ2h0ID0gTnVtYmVyKHYuaGVpZ2h0KSB8fCAxMDA7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBpZiAodi54ICE9PSB1bmRlZmluZWQpIGN1cnJlbnQueCA9IE51bWJlcih2LngpID8/IDAuNTtcbiAgICAgICAgaWYgKHYueSAhPT0gdW5kZWZpbmVkKSBjdXJyZW50LnkgPSBOdW1iZXIodi55KSA/PyAwLjU7XG4gICAgICB9XG4gICAgfVxuICAgIGNvbnN0IHR5cGUgPSBpc0NvbnRlbnRTaXplID8gXCJjYy5TaXplXCIgOiBcImNjLlZlYzJcIjtcbiAgICByZXR1cm4geyBwYXRoOiBgY29tcG9uZW50cy8ke2NvbXBJZHh9L19fdmFsdWVfXy8ke2Jhc2V9YCwgZHVtcDogeyB0eXBlLCB2YWx1ZTogY3VycmVudCB9LCByZWNvcmQ6IHRydWUgfTtcbiAgfVxuICBjb25zdCB0eXBlID0gZXhwbGljaXRUeXBlIHx8ICh0eXBlb2YgdmFsdWUgYXMgc3RyaW5nKTtcbiAgY29uc3QgY29jb3NUeXBlID0gdHlwZSA9PT0gXCJudW1iZXJcIiA/IFwiY2MuRmxvYXRcIiA6IHR5cGUgPT09IFwiYm9vbGVhblwiID8gXCJjYy5Cb29sZWFuXCIgOiB0eXBlID09PSBcInN0cmluZ1wiID8gXCJjYy5TdHJpbmdcIiA6IHR5cGUgPT09IFwiaW50ZWdlclwiID8gXCJjYy5JbnRlZ2VyXCIgOiB0eXBlO1xuICByZXR1cm4geyBwYXRoOiBwLCBkdW1wOiB7IHR5cGU6IGNvY29zVHlwZSwgdmFsdWUgfSwgcmVjb3JkOiB0cnVlIH07XG59XG5cbi8qKiBGbGF0dGVuIG5lc3RlZCBvYmplY3RzIHRvIGxlYWYgcGF0aCAtPiB2YWx1ZSBmb3Igc2V0X3Byb2plY3RfY29uZmlnLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGZsYXR0ZW5Db25maWdWYWx1ZShwYXRoUHJlZml4OiBzdHJpbmcsIHZhbHVlOiB1bmtub3duKTogQXJyYXk8eyBwYXRoOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duIH0+IHtcbiAgaWYgKHZhbHVlID09PSBudWxsIHx8IHR5cGVvZiB2YWx1ZSAhPT0gXCJvYmplY3RcIiB8fCBBcnJheS5pc0FycmF5KHZhbHVlKSkge1xuICAgIHJldHVybiBbeyBwYXRoOiBwYXRoUHJlZml4LCB2YWx1ZSB9XTtcbiAgfVxuICBjb25zdCBvdXQ6IEFycmF5PHsgcGF0aDogc3RyaW5nOyB2YWx1ZTogdW5rbm93biB9PiA9IFtdO1xuICBmb3IgKGNvbnN0IGtleSBvZiBPYmplY3Qua2V5cyh2YWx1ZSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikpIHtcbiAgICBjb25zdCB2ID0gKHZhbHVlIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KVtrZXldO1xuICAgIGNvbnN0IHN1YlBhdGggPSBwYXRoUHJlZml4ID8gYCR7cGF0aFByZWZpeH0uJHtrZXl9YCA6IGtleTtcbiAgICBpZiAodiAhPT0gbnVsbCAmJiB0eXBlb2YgdiA9PT0gXCJvYmplY3RcIiAmJiAhQXJyYXkuaXNBcnJheSh2KSAmJiAodiBhcyBvYmplY3QpLmNvbnN0cnVjdG9yID09PSBPYmplY3QpIHtcbiAgICAgIG91dC5wdXNoKC4uLmZsYXR0ZW5Db25maWdWYWx1ZShzdWJQYXRoLCB2KSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIG91dC5wdXNoKHsgcGF0aDogc3ViUGF0aCwgdmFsdWU6IHYgfSk7XG4gICAgfVxuICB9XG4gIHJldHVybiBvdXQ7XG59XG5cbi8qKiBBZnRlciBzZXQtcHJvcGVydHksIG5vdGlmeSBzY2VuZTsgc25hcHNob3QgaXMgZG9uZSBpbiBzYXZlX3Byb2plY3QsIG5vdCBoZXJlLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG5vdGlmeVNjZW5lTm9kZUNoYW5nZWQobm9kZVV1aWQ6IHN0cmluZyk6IHZvaWQge1xuICB0cnkge1xuICAgIEVkaXRvci5NZXNzYWdlLmJyb2FkY2FzdChcInNjZW5lOm5vdGlmeS1ub2RlLWNoYW5nZWRcIiwgbm9kZVV1aWQpO1xuICB9IGNhdGNoIChfKSB7fVxuICB0cnkge1xuICAgIEVkaXRvci5NZXNzYWdlLmJyb2FkY2FzdChcInNjZW5lOmNvbXBvbmVudC1jaGFuZ2VkXCIsIG5vZGVVdWlkKTtcbiAgfSBjYXRjaCAoXykge31cbn1cblxuLyoqIFRydWUgaWYgc3RyaW5nIGlzIHZhbGlkIENvY29zIGFzc2V0L25vZGUgdXVpZDsgZW1wdHkgc3RyaW5nIGNsZWFycyByZWZzLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGlzVmFsaWRVdWlkKHM6IHN0cmluZyk6IGJvb2xlYW4ge1xuICBpZiAodHlwZW9mIHMgIT09IFwic3RyaW5nXCIpIHJldHVybiBmYWxzZTtcbiAgY29uc3QgdCA9IHMudHJpbSgpO1xuICBpZiAodC5sZW5ndGggPT09IDApIHJldHVybiB0cnVlO1xuICBpZiAodC5sZW5ndGggPCAxMCkgcmV0dXJuIGZhbHNlO1xuICBpZiAoL15bMC05YS1mQS1GLV17MzIsMzZ9JC8udGVzdCh0KSkgcmV0dXJuIHRydWU7XG4gIGlmICgvXlswLTlhLXpBLVorLz1cXC1fQF0rJC8udGVzdCh0KSAmJiB0Lmxlbmd0aCA8PSAxMjgpIHJldHVybiB0cnVlO1xuICByZXR1cm4gZmFsc2U7XG59XG5cbi8qKlxuICogTm9ybWFsaXplIGEgcHJvamVjdC1yZWxhdGl2ZSBhc3NldCBwYXRoIHRvIGEgQ29jb3MgYXNzZXQtZGIgVVJMIChgZGI6Ly9hc3NldHMvLi4uYCkuXG4gKiBBY2NlcHRzIGBkYjovLy4uLmAsIGBhc3NldHMvZm9vYCwgb3IgYGZvb2AgKHRyZWF0ZWQgYXMgdW5kZXIgYGFzc2V0cy9gKS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHRvQXNzZXREYlVybChwYXRoOiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCBwID0gcGF0aC50cmltKCkucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gIGlmICghcCkgcmV0dXJuIHA7XG4gIGlmIChwLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSkgcmV0dXJuIHA7XG4gIGNvbnN0IG5vTGVhZGluZyA9IHAucmVwbGFjZSgvXlxcLysvLCBcIlwiKTtcbiAgaWYgKG5vTGVhZGluZy5zdGFydHNXaXRoKFwiYXNzZXRzL1wiKSkgcmV0dXJuIGBkYjovLyR7bm9MZWFkaW5nfWA7XG4gIHJldHVybiBgZGI6Ly9hc3NldHMvJHtub0xlYWRpbmd9YDtcbn1cblxuLyoqIElmIGBzYCBsb29rcyBsaWtlIGEgZmlsZXN5c3RlbSBwYXRoLCBub3JtYWxpemUgd2l0aCBgdG9Bc3NldERiVXJsYDsgb3RoZXJ3aXNlIHJldHVybiB0cmltbWVkIChlLmcuIHV1aWQpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHRvQXNzZXREYlVybElmUGF0aExpa2Uoczogc3RyaW5nKTogc3RyaW5nIHtcbiAgY29uc3QgdCA9IHMudHJpbSgpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpO1xuICBpZiAoIXQgfHwgdC5zdGFydHNXaXRoKFwiZGI6Ly9cIikpIHJldHVybiB0IHx8IHMudHJpbSgpO1xuICBpZiAodC5pbmNsdWRlcyhcIi9cIikgfHwgL15hc3NldHNcXC8vaS50ZXN0KHQpKSByZXR1cm4gdG9Bc3NldERiVXJsKHQpO1xuICByZXR1cm4gdDtcbn1cblxuLyoqIEZpbmQgcmVzb3VyY2UgcHJvcGVydHkgYnkgbmFtZSBhY3Jvc3MgYWxsIGNvbXBvbmVudHMgd2hlbiBjb21wb25lbnQgaXMgb21pdHRlZC4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZXNvbHZlQ29tcG9uZW50UHJvcGVydHlQYXRoQnlQcm9wZXJ0eU9ubHkoXG4gIG5vZGVEdW1wOiBhbnksXG4gIHByb3BlcnR5OiBzdHJpbmdcbik6IHsgaW5kZXg6IG51bWJlcjsgcGF0aFNsYXNoOiBzdHJpbmc7IHBhdGhEb3Q6IHN0cmluZzsgcGF0aERvdERpcmVjdDogc3RyaW5nOyBkdW1wVHlwZT86IHN0cmluZzsgaXNBc3NldD86IGJvb2xlYW4gfSB8IG51bGwge1xuICBsZXQgY29tcHMgPSBub2RlRHVtcCAmJiBub2RlRHVtcC5fX2NvbXBzX187XG4gIGlmICghY29tcHMpIHJldHVybiBudWxsO1xuICBpZiAoIUFycmF5LmlzQXJyYXkoY29tcHMpKSB7XG4gICAgY29uc3Qga2V5cyA9IE9iamVjdC5rZXlzKGNvbXBzKS5maWx0ZXIoKGspID0+IC9eXFxkKyQvLnRlc3QoaykpLm1hcCgoaykgPT4gcGFyc2VJbnQoaywgMTApKS5zb3J0KChhLCBiKSA9PiBhIC0gYik7XG4gICAgY29tcHMgPSBrZXlzLm1hcCgoaykgPT4gKGNvbXBzIGFzIGFueSlba10pO1xuICB9XG4gIGNvbnN0IHByb3BMID0gU3RyaW5nKHByb3BlcnR5KS50b0xvd2VyQ2FzZSgpO1xuICBmb3IgKGxldCBpID0gMDsgaSA8IGNvbXBzLmxlbmd0aDsgaSsrKSB7XG4gICAgY29uc3QgY29tcCA9IGNvbXBzW2ldO1xuICAgIGNvbnN0IHZhbHVlT2JqID0gY29tcCAmJiAoY29tcC5fX3ZhbHVlX18gIT09IHVuZGVmaW5lZCA/IGNvbXAuX192YWx1ZV9fIDogY29tcC52YWx1ZSk7XG4gICAgaWYgKCF2YWx1ZU9iaiB8fCB0eXBlb2YgdmFsdWVPYmogIT09IFwib2JqZWN0XCIpIGNvbnRpbnVlO1xuICAgIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKHZhbHVlT2JqKSkge1xuICAgICAgaWYgKGtleS5zdGFydHNXaXRoKFwiX19cIikpIGNvbnRpbnVlO1xuICAgICAgY29uc3QgcHJvcCA9IHZhbHVlT2JqW2tleV07XG4gICAgICBjb25zdCBpc0Fzc2V0TGlrZSA9IHByb3AgJiYgdHlwZW9mIHByb3AgPT09IFwib2JqZWN0XCIgJiYgKHByb3AuX191dWlkX18gIT0gbnVsbCB8fCBwcm9wLnR5cGUgPT09IFwiY2MuQXNzZXRcIiB8fCAvU3ByaXRlRnJhbWV8VGV4dHVyZXxBc3NldC8udGVzdChTdHJpbmcocHJvcC50eXBlKSkpO1xuICAgICAgaWYgKCFpc0Fzc2V0TGlrZSkgY29udGludWU7XG4gICAgICBjb25zdCBrZXlMID0ga2V5LnRvTG93ZXJDYXNlKCk7XG4gICAgICBpZiAoa2V5TCA9PT0gcHJvcEwgfHwga2V5TC5pbmNsdWRlcyhwcm9wTCkgfHwgcHJvcEwuaW5jbHVkZXMoa2V5TCkpIHtcbiAgICAgICAgY29uc3QgcCA9IHByb3AgYXMgYW55O1xuICAgICAgICBsZXQgZHVtcFR5cGUgPSBwICYmIHAudHlwZSA/IFN0cmluZyhwLnR5cGUpIDogXCJjYy5Bc3NldFwiO1xuICAgICAgICBpZiAoa2V5LnRvTG93ZXJDYXNlKCkgPT09IFwic3ByaXRlZnJhbWVcIikgZHVtcFR5cGUgPSBcImNjLlNwcml0ZUZyYW1lXCI7XG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgaW5kZXg6IGksXG4gICAgICAgICAgcGF0aFNsYXNoOiBgY29tcG9uZW50cy8ke2l9L19fdmFsdWVfXy8ke2tleX1gLFxuICAgICAgICAgIHBhdGhEb3Q6IGBfX2NvbXBzX18uJHtpfS52YWx1ZS4ke2tleX1gLFxuICAgICAgICAgIHBhdGhEb3REaXJlY3Q6IGBfX2NvbXBzX18uJHtpfS4ke2tleX1gLFxuICAgICAgICAgIGR1bXBUeXBlLFxuICAgICAgICAgIGlzQXNzZXQ6IHRydWVcbiAgICAgICAgfTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIG51bGw7XG59XG5cbi8qKiBSZWFkIHNlcmlhbGl6ZWQgSVByb3BlcnR5IGAudmFsdWVgIGlmIHByZXNlbnQ7IG90aGVyd2lzZSByZXR1cm4gdGhlIG5vZGUgYXMtaXMuICovXG5leHBvcnQgZnVuY3Rpb24gcmVhZFByb3BEdW1wKHA6IHVua25vd24pOiB1bmtub3duIHtcbiAgaWYgKHAgIT0gbnVsbCAmJiB0eXBlb2YgcCA9PT0gXCJvYmplY3RcIiAmJiBcInZhbHVlXCIgaW4gKHAgYXMgb2JqZWN0KSkgcmV0dXJuIChwIGFzIHsgdmFsdWU6IHVua25vd24gfSkudmFsdWU7XG4gIHJldHVybiBwO1xufVxuXG4vKiogUmVhZC1vbmx5OiBwcm9qZWN0IHBhdGgsIGVkaXRvciB2ZXJzaW9uLCBzY2VuZSBkaXJ0eS9yb290LCBoaWVyYXJjaHkgc2VsZWN0aW9uLiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHF1ZXJ5RWRpdG9yQ29udGV4dE1jcChtY3BCcmlkZ2VWZXJzaW9uOiBzdHJpbmcpOiBQcm9taXNlPHtcbiAgcHJvamVjdDogeyBwYXRoOiBzdHJpbmc7IG5hbWU6IHN0cmluZzsgdXVpZDogc3RyaW5nOyB0bXBEaXI6IHN0cmluZyB9O1xuICBlZGl0b3I6IHsgdmVyc2lvbjogc3RyaW5nOyBtY3BCcmlkZ2VWZXJzaW9uOiBzdHJpbmcgfTtcbiAgc2NlbmU6IHsgZGlydHk6IGJvb2xlYW47IHJvb3ROb2RlVXVpZD86IHN0cmluZzsgcm9vdE5hbWU/OiBzdHJpbmcgfTtcbiAgc2VsZWN0aW9uOiB7IG5vZGVVdWlkczogc3RyaW5nW10gfTtcbn0+IHtcbiAgY29uc3QgcHJvamVjdCA9IHtcbiAgICBwYXRoOiBFZGl0b3IuUHJvamVjdC5wYXRoLFxuICAgIG5hbWU6IEVkaXRvci5Qcm9qZWN0Lm5hbWUsXG4gICAgdXVpZDogRWRpdG9yLlByb2plY3QudXVpZCxcbiAgICB0bXBEaXI6IEVkaXRvci5Qcm9qZWN0LnRtcERpcixcbiAgfTtcbiAgY29uc3QgZWRpdG9yID0geyB2ZXJzaW9uOiBFZGl0b3IuQXBwLnZlcnNpb24sIG1jcEJyaWRnZVZlcnNpb24gfTtcbiAgbGV0IGRpcnR5ID0gZmFsc2U7XG4gIHRyeSB7XG4gICAgZGlydHkgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktZGlydHlcIikpID09PSB0cnVlO1xuICB9IGNhdGNoIChfKSB7fVxuICBsZXQgcm9vdE5vZGVVdWlkOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIGxldCByb290TmFtZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICB0cnkge1xuICAgIGNvbnN0IHRyZWUgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZS10cmVlXCIpKSBhcyB1bmtub3duO1xuICAgIGlmICh0cmVlICYmIHR5cGVvZiB0cmVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICBjb25zdCB0ID0gdHJlZSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcbiAgICAgIGNvbnN0IHUgPSByZWFkUHJvcER1bXAodC51dWlkKTtcbiAgICAgIGNvbnN0IG4gPSByZWFkUHJvcER1bXAodC5uYW1lKTtcbiAgICAgIGlmICh0eXBlb2YgdSA9PT0gXCJzdHJpbmdcIikgcm9vdE5vZGVVdWlkID0gdTtcbiAgICAgIGlmICh0eXBlb2YgbiA9PT0gXCJzdHJpbmdcIikgcm9vdE5hbWUgPSBuO1xuICAgIH1cbiAgfSBjYXRjaCAoXykge31cbiAgbGV0IG5vZGVVdWlkczogc3RyaW5nW10gPSBbXTtcbiAgdHJ5IHtcbiAgICBub2RlVXVpZHMgPSBFZGl0b3IuU2VsZWN0aW9uLmdldFNlbGVjdGVkKFwibm9kZVwiKSB8fCBbXTtcbiAgfSBjYXRjaCAoXykge31cbiAgcmV0dXJuIHtcbiAgICBwcm9qZWN0LFxuICAgIGVkaXRvcixcbiAgICBzY2VuZTogeyBkaXJ0eSwgcm9vdE5vZGVVdWlkLCByb290TmFtZSB9LFxuICAgIHNlbGVjdGlvbjogeyBub2RlVXVpZHMgfSxcbiAgfTtcbn1cblxuZXhwb3J0IHR5cGUgQXNzZXRMb2NhdGlvblJlc3VsdCA9IHtcbiAgdXVpZDogc3RyaW5nO1xuICB1cmw6IHN0cmluZyB8IG51bGw7XG4gIGZzUGF0aDogc3RyaW5nIHwgbnVsbDtcbiAgZGlzcGxheU5hbWU/OiBzdHJpbmc7XG4gIHR5cGU/OiBzdHJpbmc7XG59O1xuXG4vKipcbiAqIFJlYWQtb25seSB1dWlkIOKGlCBkYiB1cmwg4oaUIGZpbGVzeXN0ZW0gcGF0aCB2aWEgYXNzZXQtZGIgKGZvciBhdXRvbWF0aW9uOyBub3QgZm9yIHNldF9jb21wb25lbnRfcHJvcGVydHkpLlxuICogUGFzcyBleGFjdGx5IG9uZSBvZiB1dWlkLCB1cmwsIG9yIHBhdGguXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiByZXNvbHZlQXNzZXRMb2NhdGlvbkZvck1jcChwYXlsb2FkOiB7XG4gIHV1aWQ/OiBzdHJpbmc7XG4gIHVybD86IHN0cmluZztcbiAgcGF0aD86IHN0cmluZztcbn0pOiBQcm9taXNlPEFzc2V0TG9jYXRpb25SZXN1bHQ+IHtcbiAgY29uc3QgdXVpZEluID0gcGF5bG9hZC51dWlkICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKCkgOiBcIlwiO1xuICBjb25zdCB1cmxJbiA9IHBheWxvYWQudXJsICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC51cmwpLnRyaW0oKSA6IFwiXCI7XG4gIGNvbnN0IHBhdGhJbiA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgY29uc3QgbiA9IFt1dWlkSW4sIHVybEluLCBwYXRoSW5dLmZpbHRlcihCb29sZWFuKS5sZW5ndGg7XG4gIGlmIChuICE9PSAxKSB0aHJvdyBuZXcgRXJyb3IoXCJQcm92aWRlIGV4YWN0bHkgb25lIG9mIHV1aWQsIHVybCwgb3IgcGF0aFwiKTtcblxuICBsZXQgdXVpZCA9IFwiXCI7XG4gIGlmICh1dWlkSW4pIHtcbiAgICB1dWlkID0gcGFyc2VBbmRWYWxpZGF0ZVV1aWQodXVpZEluLCBcInV1aWRcIik7XG4gIH0gZWxzZSBpZiAodXJsSW4pIHtcbiAgICBjb25zdCBkYlVybCA9IHVybEluLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSA/IHVybEluIDogdG9Bc3NldERiVXJsKHVybEluKTtcbiAgICBjb25zdCByZXNvbHZlZCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11dWlkXCIsIGRiVXJsKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgICBpZiAoIXJlc29sdmVkKSB0aHJvdyBuZXcgRXJyb3IoYENvdWxkIG5vdCByZXNvbHZlIHV1aWQgZnJvbSB1cmw6ICR7dXJsSW59YCk7XG4gICAgdXVpZCA9IFN0cmluZyhyZXNvbHZlZCkudHJpbSgpO1xuICB9IGVsc2Uge1xuICAgIGNvbnN0IGRiVXJsID0gdG9Bc3NldERiVXJsSWZQYXRoTGlrZShwYXRoSW4pO1xuICAgIGxldCByZXNvbHZlZCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11dWlkXCIsIGRiVXJsKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgICBpZiAoIXJlc29sdmVkKSByZXNvbHZlZCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11dWlkXCIsIHBhdGhJbikpIGFzIHN0cmluZyB8IG51bGw7XG4gICAgaWYgKCFyZXNvbHZlZCkgdGhyb3cgbmV3IEVycm9yKGBDb3VsZCBub3QgcmVzb2x2ZSB1dWlkIGZyb20gcGF0aDogJHtwYXRoSW59YCk7XG4gICAgdXVpZCA9IFN0cmluZyhyZXNvbHZlZCkudHJpbSgpO1xuICB9XG5cbiAgbGV0IHVybDogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIGxldCBmc1BhdGg6IHN0cmluZyB8IG51bGwgPSBudWxsO1xuICB0cnkge1xuICAgIHVybCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11cmxcIiwgdXVpZCkpIGFzIHN0cmluZyB8IG51bGw7XG4gIH0gY2F0Y2ggKF8pIHtcbiAgICB1cmwgPSBudWxsO1xuICB9XG4gIHRyeSB7XG4gICAgZnNQYXRoID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LXBhdGhcIiwgdXVpZCkpIGFzIHN0cmluZyB8IG51bGw7XG4gIH0gY2F0Y2ggKF8pIHtcbiAgICBmc1BhdGggPSBudWxsO1xuICB9XG4gIGxldCBkaXNwbGF5TmFtZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICBsZXQgdHlwZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICB0cnkge1xuICAgIGNvbnN0IGluZm8gPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtaW5mb1wiLCB1dWlkKSkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfCBudWxsO1xuICAgIGlmIChpbmZvKSB7XG4gICAgICB0eXBlID0gaW5mby50eXBlICE9IG51bGwgPyBTdHJpbmcoaW5mby50eXBlKSA6IHVuZGVmaW5lZDtcbiAgICAgIGNvbnN0IHAgPSBpbmZvLnBhdGggIT0gbnVsbCA/IFN0cmluZyhpbmZvLnBhdGgpIDogaW5mby51cmwgIT0gbnVsbCA/IFN0cmluZyhpbmZvLnVybCkgOiBcIlwiO1xuICAgICAgZGlzcGxheU5hbWUgPVxuICAgICAgICBpbmZvLmRpc3BsYXlOYW1lICE9IG51bGxcbiAgICAgICAgICA/IFN0cmluZyhpbmZvLmRpc3BsYXlOYW1lKVxuICAgICAgICAgIDogcFxuICAgICAgICAgICAgPyBwLnJlcGxhY2UoL14uKlsvXFxcXF0vLCBcIlwiKVxuICAgICAgICAgICAgOiB1bmRlZmluZWQ7XG4gICAgfVxuICB9IGNhdGNoIChfKSB7fVxuICByZXR1cm4geyB1dWlkLCB1cmwsIGZzUGF0aCwgZGlzcGxheU5hbWUsIHR5cGUgfTtcbn1cblxuLyoqIFBhcnNlIHV1aWQgZnJvbSBzdHJpbmcgb3IgeyB1dWlkIH0gLyB7IF9fdXVpZF9fIH07IHRocm93cyBpZiBpbnZhbGlkLiBFbXB0eSBjbGVhcnMgcmVmLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlQW5kVmFsaWRhdGVVdWlkKHZhbHVlOiB1bmtub3duLCBmaWVsZE5hbWU6IHN0cmluZyk6IHN0cmluZyB7XG4gIGxldCB1dWlkOiBzdHJpbmc7XG4gIGlmICh2YWx1ZSAhPSBudWxsICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiAoXCJfX3V1aWRfX1wiIGluIHZhbHVlIHx8IFwidXVpZFwiIGluIHZhbHVlKSkge1xuICAgIHV1aWQgPSBTdHJpbmcoKHZhbHVlIGFzIGFueSkudXVpZCA/PyAodmFsdWUgYXMgYW55KS5fX3V1aWRfXykudHJpbSgpO1xuICB9IGVsc2UgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJzdHJpbmdcIikge1xuICAgIHV1aWQgPSB2YWx1ZS50cmltKCk7XG4gIH0gZWxzZSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKGAke2ZpZWxkTmFtZX0gbXVzdCBiZSB1dWlkIHN0cmluZyBvciBvYmplY3QgeyB1dWlkIH0gLyB7IF9fdXVpZF9fIH1gKTtcbiAgfVxuICBpZiAoIWlzVmFsaWRVdWlkKHV1aWQpKSB0aHJvdyBuZXcgRXJyb3IoYCR7ZmllbGROYW1lfTogaW52YWxpZCBDb2NvcyB1dWlkIChvciBlbXB0eSB0byBjbGVhciksIGxlbmd0aD0ke3V1aWQubGVuZ3RofWApO1xuICByZXR1cm4gdXVpZDtcbn1cblxuLyoqXG4gKiBSZXNvbHZlIG1haW4gYXNzZXQgdXVpZCB0byBTcHJpdGVGcmFtZSBzdWItYXNzZXQgdXVpZCBmb3Igc2V0LXByb3BlcnR5LlxuICogUGFzcy10aHJvdWdoIGlmIGFscmVhZHkgY29udGFpbnMgQDsgZWxzZSBzdWJBc3NldHMgZnJvbSBhc3NldC1kYiBvciBAZjk5NDEgZm9yIGltYWdlcy5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVTcHJpdGVGcmFtZVV1aWQobWFpbk9yU3ViVXVpZDogc3RyaW5nKTogUHJvbWlzZTxzdHJpbmc+IHtcbiAgY29uc3QgcyA9IFN0cmluZyhtYWluT3JTdWJVdWlkKS50cmltKCk7XG4gIGlmICghcykgdGhyb3cgbmV3IEVycm9yKFwiYXNzZXQgdXVpZCBpcyBlbXB0eVwiKTtcbiAgaWYgKHMuaW5jbHVkZXMoXCJAXCIpKSByZXR1cm4gcztcbiAgbGV0IGluZm86IGFueSA9IG51bGw7XG4gIHRyeSB7XG4gICAgaW5mbyA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWluZm9cIiwgcyk7XG4gIH0gY2F0Y2ggKF8pIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoYGFzc2V0IG1pc3Npbmcgb3IgaW5hY2Nlc3NpYmxlOiAke3N9YCk7XG4gIH1cbiAgaWYgKCFpbmZvIHx8IChpbmZvLnV1aWQgPT0gbnVsbCAmJiBpbmZvLl9fdXVpZF9fID09IG51bGwpKSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKGBhc3NldCBub3QgZm91bmQ6ICR7c31gKTtcbiAgfVxuICBjb25zdCBtYWluVXVpZCA9IFN0cmluZyhpbmZvLnV1aWQgPz8gaW5mby5fX3V1aWRfXykudHJpbSgpO1xuICBjb25zdCB0YXJnZXRUeXBlID0gXCJjYy5zcHJpdGVmcmFtZVwiO1xuICBpZiAoaW5mby5zdWJBc3NldHMgJiYgdHlwZW9mIGluZm8uc3ViQXNzZXRzID09PSBcIm9iamVjdFwiKSB7XG4gICAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXMoaW5mby5zdWJBc3NldHMpKSB7XG4gICAgICBjb25zdCBzdWIgPSBpbmZvLnN1YkFzc2V0c1trZXldO1xuICAgICAgaWYgKHN1YiAmJiBzdWIudHlwZSAmJiBTdHJpbmcoc3ViLnR5cGUpLnRvTG93ZXJDYXNlKCkgPT09IHRhcmdldFR5cGUpIHtcbiAgICAgICAgcmV0dXJuIFN0cmluZyhzdWIudXVpZCA/PyBzdWIuX191dWlkX18pLnRyaW0oKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgY29uc3QgdHlwZVN0ciA9IGluZm8udHlwZSA/IFN0cmluZyhpbmZvLnR5cGUpLnRvTG93ZXJDYXNlKCkgOiBcIlwiO1xuICBpZiAodHlwZVN0ci5pbmNsdWRlcyhcImltYWdlXCIpKSByZXR1cm4gbWFpblV1aWQgKyBcIkBmOTk0MVwiO1xuICB0aHJvdyBuZXcgRXJyb3IoYGFzc2V0IGlzIG5vdCBhbiBpbWFnZTsgY2Fubm90IHVzZSBhcyBTcHJpdGVGcmFtZTogJHtzfWApO1xufVxuXG4vKiogcXVlcnktYXNzZXRzIG9wdGlvbnMgZnJvbSBkdW1wIHR5cGUgKHRleHR1cmVzLCBwcmVmYWJzLCDigKYpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGdldEFzc2V0UXVlcnlPcHRpb25zQnlEdW1wVHlwZShkdW1wVHlwZTogc3RyaW5nKTogeyBleHRuYW1lPzogc3RyaW5nW107IGNjVHlwZT86IHN0cmluZ1tdIH0ge1xuICBjb25zdCB0ID0gU3RyaW5nKGR1bXBUeXBlKS50b0xvd2VyQ2FzZSgpO1xuICBpZiAodC5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpIHx8IHQgPT09IFwiY2Muc3ByaXRlZnJhbWVcIikgcmV0dXJuIHsgZXh0bmFtZTogW1wiLnBuZ1wiLCBcIi5qcGdcIiwgXCIuanBlZ1wiLCBcIi53ZWJwXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwidGV4dHVyZVwiKSB8fCB0LmluY2x1ZGVzKFwiaW1hZ2Vhc3NldFwiKSkgcmV0dXJuIHsgZXh0bmFtZTogW1wiLnBuZ1wiLCBcIi5qcGdcIiwgXCIuanBlZ1wiLCBcIi53ZWJwXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwicHJlZmFiXCIpKSByZXR1cm4geyBleHRuYW1lOiBbXCIucHJlZmFiXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwic2NlbmVcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi5zY2VuZVwiXSB9O1xuICBpZiAodC5pbmNsdWRlcyhcIm1hdGVyaWFsXCIpKSByZXR1cm4geyBleHRuYW1lOiBbXCIubXRsXCIsIFwiLmVmZmVjdFwiXSB9O1xuICBpZiAodC5pbmNsdWRlcyhcInNwcml0ZWF0bGFzXCIpIHx8IHQuaW5jbHVkZXMoXCJhdGxhc1wiKSkgcmV0dXJuIHsgZXh0bmFtZTogW1wiLmF0bGFzXCIsIFwiLmpzb25cIl0gfTtcbiAgaWYgKHQuaW5jbHVkZXMoXCJhdWRpb2NsaXBcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi5tcDNcIiwgXCIud2F2XCIsIFwiLm9nZ1wiXSB9O1xuICBpZiAodC5pbmNsdWRlcyhcImZvbnRcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi50dGZcIiwgXCIub3RmXCJdIH07XG4gIHJldHVybiB7IGV4dG5hbWU6IFtcIi5wbmdcIiwgXCIuanBnXCIsIFwiLnByZWZhYlwiLCBcIi5zY2VuZVwiXSB9O1xufVxuXG4vKiogTWFwIEpTIHZhbHVlcyB0byBDb2NvcyBkdW1wIHR5cGUgc3RyaW5ncyAoY2MuKikgZm9yIHNldC1wcm9wZXJ0eS5cbiAqIHNwcml0ZUZyYW1lIHByb3BlcnR5IG5hbWUgZm9yY2VzIGNjLlNwcml0ZUZyYW1lLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHRvQ29jb3NEdW1wVHlwZSh2YWx1ZTogdW5rbm93biwgZXhpc3RpbmdUeXBlPzogc3RyaW5nLCBwcm9wZXJ0eU5hbWU/OiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCBwcm9wID0gcHJvcGVydHlOYW1lICE9IG51bGwgPyBTdHJpbmcocHJvcGVydHlOYW1lKS50cmltKCkudG9Mb3dlckNhc2UoKSA6IFwiXCI7XG4gIGlmIChwcm9wLmluY2x1ZGVzKFwic3ByaXRlZnJhbWVcIikpIHJldHVybiBcImNjLlNwcml0ZUZyYW1lXCI7XG4gIGlmIChwcm9wID09PSBcImNvbG9yXCIpIHJldHVybiBcImNjLkNvbG9yXCI7XG4gIGlmIChwcm9wLmluY2x1ZGVzKFwic3BhY2luZ1wiKSkgcmV0dXJuIFwiY2MuRmxvYXRcIjtcbiAgaWYgKHByb3AgPT09IFwic3RyaW5nXCIpIHJldHVybiBcImNjLlN0cmluZ1wiO1xuICBpZiAoZXhpc3RpbmdUeXBlICYmIHR5cGVvZiBleGlzdGluZ1R5cGUgPT09IFwic3RyaW5nXCIgJiYgZXhpc3RpbmdUeXBlLnN0YXJ0c1dpdGgoXCJjYy5cIikpIHJldHVybiBleGlzdGluZ1R5cGU7XG4gIGlmICh2YWx1ZSA9PT0gbnVsbCB8fCB2YWx1ZSA9PT0gdW5kZWZpbmVkKSByZXR1cm4gZXhpc3RpbmdUeXBlIHx8IFwiY2MuU3RyaW5nXCI7XG4gIGlmICh0eXBlb2YgdmFsdWUgPT09IFwiYm9vbGVhblwiKSByZXR1cm4gXCJjYy5Cb29sZWFuXCI7XG4gIGlmICh0eXBlb2YgdmFsdWUgPT09IFwibnVtYmVyXCIpIHJldHVybiBOdW1iZXIuaXNJbnRlZ2VyKHZhbHVlKSA/IFwiY2MuSW50ZWdlclwiIDogXCJjYy5GbG9hdFwiO1xuICBpZiAodHlwZW9mIHZhbHVlID09PSBcInN0cmluZ1wiKSByZXR1cm4gXCJjYy5TdHJpbmdcIjtcbiAgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiB2YWx1ZSAhPT0gbnVsbCAmJiBcIl9fdXVpZF9fXCIgaW4gdmFsdWUpIHJldHVybiAoZXhpc3RpbmdUeXBlIGFzIHN0cmluZykgfHwgXCJjYy5Bc3NldFwiO1xuICByZXR1cm4gKGV4aXN0aW5nVHlwZSBhcyBzdHJpbmcpIHx8IFwiY2MuU3RyaW5nXCI7XG59XG5cbi8qKiBSZXNvbHZlIHByb2plY3QgcGF0aCBvciBvcHRpb25zIGxpc3QgaW5kZXggdG8gYXNzZXQgdXVpZC4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiByZXNvbHZlQXNzZXRQYXRoVG9VdWlkKFxuICBwYXRoT3JJbmRleDogc3RyaW5nIHwgbnVtYmVyLFxuICBvcHRzPzogeyBhc3NldFR5cGU/OiBzdHJpbmc7IG9wdGlvbnNMaXN0PzogQXJyYXk8eyB1dWlkPzogc3RyaW5nOyBwYXRoPzogc3RyaW5nOyB1cmw/OiBzdHJpbmcgfT4gfVxuKTogUHJvbWlzZTxzdHJpbmc+IHtcbiAgaWYgKHR5cGVvZiBwYXRoT3JJbmRleCA9PT0gXCJudW1iZXJcIikge1xuICAgIGNvbnN0IGxpc3QgPSBvcHRzPy5vcHRpb25zTGlzdCB8fCBbXTtcbiAgICBjb25zdCBpZHggPSBNYXRoLmZsb29yKHBhdGhPckluZGV4KTtcbiAgICBpZiAoaWR4IDwgMCB8fCBpZHggPj0gbGlzdC5sZW5ndGgpIHRocm93IG5ldyBFcnJvcihgYXNzZXRJbmRleCAke3BhdGhPckluZGV4fSBvdXQgb2YgcmFuZ2UgKCR7bGlzdC5sZW5ndGh9IGl0ZW1zKWApO1xuICAgIGNvbnN0IHUgPSBsaXN0W2lkeF0udXVpZCA/PyAobGlzdFtpZHhdIGFzIGFueSkudmFsdWU/LnV1aWQ7XG4gICAgaWYgKCF1KSB0aHJvdyBuZXcgRXJyb3IoYG9wdGlvbnNbJHtpZHh9XSBoYXMgbm8gdXVpZGApO1xuICAgIGNvbnN0IG1haW5VdWlkID0gU3RyaW5nKHUpLnRyaW0oKTtcbiAgICBpZiAob3B0cz8uYXNzZXRUeXBlICYmIG9wdHMuYXNzZXRUeXBlLnRvTG93ZXJDYXNlKCkuaW5jbHVkZXMoXCJzcHJpdGVmcmFtZVwiKSAmJiAhbWFpblV1aWQuaW5jbHVkZXMoXCJAXCIpKSB7XG4gICAgICByZXR1cm4gbWFpblV1aWQgKyBcIkBmOTk0MVwiO1xuICAgIH1cbiAgICByZXR1cm4gbWFpblV1aWQ7XG4gIH1cbiAgY29uc3QgcGF0aFJhdyA9IFN0cmluZyhwYXRoT3JJbmRleCkudHJpbSgpO1xuICBpZiAoIXBhdGhSYXcpIHRocm93IG5ldyBFcnJvcihcImFzc2V0UGF0aCBpcyBlbXB0eVwiKTtcbiAgY29uc3QgcGF0aCA9IHBhdGhSYXcucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG5cbiAgY29uc3Qgc2VlbiA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICBjb25zdCBjYW5kaWRhdGVzOiBzdHJpbmdbXSA9IFtdO1xuICBjb25zdCBhZGRDYW5kaWRhdGUgPSAoczogc3RyaW5nKSA9PiB7XG4gICAgY29uc3QgdCA9IHMudHJpbSgpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpO1xuICAgIGlmICghdCB8fCBzZWVuLmhhcyh0KSkgcmV0dXJuO1xuICAgIHNlZW4uYWRkKHQpO1xuICAgIGNhbmRpZGF0ZXMucHVzaCh0KTtcbiAgfTtcblxuICBhZGRDYW5kaWRhdGUocGF0aCk7XG4gIGlmIChwYXRoLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSkge1xuICAgIGNvbnN0IHJlc3QgPSBwYXRoLnNsaWNlKFwiZGI6Ly9cIi5sZW5ndGgpLnJlcGxhY2UoL15cXC8rLywgXCJcIik7XG4gICAgYWRkQ2FuZGlkYXRlKHJlc3QpO1xuICAgIGFkZENhbmRpZGF0ZSh0b0Fzc2V0RGJVcmwocmVzdCkpO1xuICB9IGVsc2Uge1xuICAgIGFkZENhbmRpZGF0ZSh0b0Fzc2V0RGJVcmwocGF0aCkpO1xuICAgIGlmICghL15hc3NldHNcXC8vaS50ZXN0KHBhdGgpKSB7XG4gICAgICBhZGRDYW5kaWRhdGUoXCJhc3NldHMvXCIgKyBwYXRoLnJlcGxhY2UoL15cXC8rLywgXCJcIikpO1xuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGJhc2UgPSBwYXRoLnJlcGxhY2UoL15kYjpcXC9cXC9hc3NldHNcXC8/L2ksIFwiXCIpLnJlcGxhY2UoL15hc3NldHNcXC8/L2ksIFwiXCIpO1xuICBpZiAoIS9cXC4ocG5nfGpwZ3xqcGVnfHdlYnB8cHJlZmFifHNjZW5lfG10bHxlZmZlY3R8YXRsYXN8anNvbnx0dGZ8b3RmfG1wM3x3YXZ8b2dnKSQvaS50ZXN0KHBhdGgpKSB7XG4gICAgYWRkQ2FuZGlkYXRlKHBhdGggKyBcIi5wbmdcIik7XG4gICAgYWRkQ2FuZGlkYXRlKGJhc2UgKyBcIi5wbmdcIik7XG4gICAgYWRkQ2FuZGlkYXRlKFwiYXNzZXRzL1wiICsgYmFzZSArIFwiLnBuZ1wiKTtcbiAgICBhZGRDYW5kaWRhdGUoXCJkYjovL2Fzc2V0cy9cIiArIGJhc2UgKyBcIi5wbmdcIik7XG4gICAgYWRkQ2FuZGlkYXRlKHRvQXNzZXREYlVybChiYXNlICsgXCIucG5nXCIpKTtcbiAgfVxuICBmb3IgKGNvbnN0IHAgb2YgY2FuZGlkYXRlcykge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBpbmZvID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtaW5mb1wiLCBwKSBhcyBhbnk7XG4gICAgICBpZiAoaW5mbyAmJiAoaW5mby51dWlkICE9IG51bGwgfHwgaW5mby5fX3V1aWRfXyAhPSBudWxsKSkge1xuICAgICAgICBjb25zdCBtYWluVXVpZCA9IFN0cmluZyhpbmZvLnV1aWQgPz8gaW5mby5fX3V1aWRfXykudHJpbSgpO1xuICAgICAgICAvLyBQaWNrIG1hdGNoaW5nIHN1Yi1hc3NldCAoU3ByaXRlRnJhbWUgLyBUZXh0dXJlMkQpXG4gICAgICAgIGlmIChvcHRzPy5hc3NldFR5cGUpIHtcbiAgICAgICAgICBjb25zdCB0YXJnZXRUeXBlID0gb3B0cy5hc3NldFR5cGUudG9Mb3dlckNhc2UoKTtcbiAgICAgICAgICBpZiAoaW5mby5zdWJBc3NldHMpIHtcbiAgICAgICAgICAgIGZvciAoY29uc3Qgc3ViS2V5IG9mIE9iamVjdC5rZXlzKGluZm8uc3ViQXNzZXRzKSkge1xuICAgICAgICAgICAgICBjb25zdCBzdWJBc3NldCA9IGluZm8uc3ViQXNzZXRzW3N1YktleV07XG4gICAgICAgICAgICAgIGlmIChzdWJBc3NldCAmJiBzdWJBc3NldC50eXBlICYmIHN1YkFzc2V0LnR5cGUudG9Mb3dlckNhc2UoKSA9PT0gdGFyZ2V0VHlwZSkge1xuICAgICAgICAgICAgICAgIHJldHVybiBTdHJpbmcoc3ViQXNzZXQudXVpZCA/PyBzdWJBc3NldC5fX3V1aWRfXykudHJpbSgpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgfVxuICAgICAgICAgIC8vIEZhbGxiYWNrOiBTcHJpdGVGcmFtZSBvbiBpbWFnZSBtYWluIGFzc2V0IC0+IGFwcGVuZCBAZjk5NDFcbiAgICAgICAgICBpZiAodGFyZ2V0VHlwZS5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpICYmIGluZm8udHlwZSAmJiBpbmZvLnR5cGUudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhcImltYWdlXCIpKSB7XG4gICAgICAgICAgICByZXR1cm4gbWFpblV1aWQgKyBcIkBmOTk0MVwiO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gbWFpblV1aWQ7XG4gICAgICB9XG4gICAgfSBjYXRjaCAoXykge31cbiAgfVxuICB0cnkge1xuICAgIGNvbnN0IGxpc3QgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwgeyBleHRuYW1lOiBbXCIucG5nXCIsIFwiLmpwZ1wiLCBcIi5qcGVnXCIsIFwiLndlYnBcIiwgXCIucHJlZmFiXCIsIFwiLnNjZW5lXCJdIH0pIGFzIGFueVtdO1xuICAgIGlmIChBcnJheS5pc0FycmF5KGxpc3QpICYmIGxpc3QubGVuZ3RoID4gMCkge1xuICAgICAgY29uc3QgcGF0aE5vcm0gPSBiYXNlLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpLnRvTG93ZXJDYXNlKCk7XG4gICAgICBjb25zdCBwYXRoU2VnbWVudHMgPSBwYXRoTm9ybS5zcGxpdChcIi9cIikuZmlsdGVyKEJvb2xlYW4pO1xuICAgICAgY29uc3QgbGFzdFNlZ21lbnQgPSBwYXRoU2VnbWVudHMubGVuZ3RoID4gMCA/IHBhdGhTZWdtZW50c1twYXRoU2VnbWVudHMubGVuZ3RoIC0gMV0gOiBcIlwiO1xuICAgICAgZm9yIChjb25zdCBpdGVtIG9mIGxpc3QpIHtcbiAgICAgICAgY29uc3QgcCA9IChpdGVtLnBhdGggPz8gaXRlbS51cmwgPz8gXCJcIikucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gICAgICAgIGNvbnN0IHBOb3JtID0gcC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICBpZiAoIXApIGNvbnRpbnVlO1xuICAgICAgICBjb25zdCB1dWlkID0gaXRlbS51dWlkID8/IGl0ZW0udmFsdWU/LnV1aWQ7XG4gICAgICAgIGlmICghdXVpZCkgY29udGludWU7XG4gICAgICAgIGlmIChwTm9ybSA9PT0gcGF0aE5vcm0gfHwgcE5vcm0uZW5kc1dpdGgoXCIvXCIgKyBwYXRoTm9ybSkgfHwgcE5vcm0uZW5kc1dpdGgocGF0aE5vcm0gKyBcIi5wbmdcIikgfHxcbiAgICAgICAgICAgIHBOb3JtLmluY2x1ZGVzKFwiL1wiICsgcGF0aE5vcm0pIHx8IHBOb3JtLmluY2x1ZGVzKHBhdGhOb3JtICsgXCIucG5nXCIpIHx8XG4gICAgICAgICAgICAobGFzdFNlZ21lbnQgJiYgKHBOb3JtLmVuZHNXaXRoKFwiL1wiICsgbGFzdFNlZ21lbnQpIHx8IHBOb3JtLmVuZHNXaXRoKFwiL1wiICsgbGFzdFNlZ21lbnQgKyBcIi5wbmdcIikpKSkge1xuXG4gICAgICAgICAgY29uc3QgbWFpblV1aWQgPSBTdHJpbmcodXVpZCkudHJpbSgpO1xuICAgICAgICAgIGlmIChvcHRzPy5hc3NldFR5cGUpIHtcbiAgICAgICAgICAgIGNvbnN0IHRhcmdldFR5cGUgPSBvcHRzLmFzc2V0VHlwZS50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgICAgaWYgKHRhcmdldFR5cGUuaW5jbHVkZXMoXCJzcHJpdGVmcmFtZVwiKSAmJiAvXFwuKHBuZ3xqcGd8anBlZ3x3ZWJwKSQvLnRlc3QocE5vcm0pICYmICFtYWluVXVpZC5pbmNsdWRlcyhcIkBcIikpIHtcbiAgICAgICAgICAgICAgcmV0dXJuIG1haW5VdWlkICsgXCJAZjk5NDFcIjtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9XG4gICAgICAgICAgcmV0dXJuIG1haW5VdWlkO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuICB9IGNhdGNoIChfKSB7fVxuICB0aHJvdyBuZXcgRXJyb3IoYENvdWxkIG5vdCByZXNvbHZlIGFzc2V0IHV1aWQ7IHRyaWVkOiAke2NhbmRpZGF0ZXMuc2xpY2UoMCwgNSkuam9pbihcIiwgXCIpfSBhbmQgcXVlcnktYXNzZXRzYCk7XG59XG5cbi8qKlxuICogVHJ1ZSB3aGVuIGBzYCBpcyBsaWtlbHkgYSBDb2NvcyBzY3JpcHQgKG9yIGFueSkgYXNzZXQgVVVJRCwgbm90IGEgc2hvcnQgVFMgY2xhc3MgbmFtZSBsaWtlIGBQb2tlckJsb2NrYC5cbiAqIEF2b2lkcyB0cmVhdGluZyBiYXJlIGlkZW50aWZpZXJzIGFzIFVVSURzIChpc1ZhbGlkVXVpZCBpcyBpbnRlbnRpb25hbGx5IHBlcm1pc3NpdmUpLlxuICovXG5leHBvcnQgZnVuY3Rpb24gbG9va3NMaWtlU2NyaXB0QXNzZXRVdWlkKHM6IHN0cmluZyk6IGJvb2xlYW4ge1xuICBjb25zdCB0ID0gcy50cmltKCk7XG4gIGlmICh0Lmxlbmd0aCA8IDIwKSByZXR1cm4gZmFsc2U7XG4gIGlmICgvXlswLTlhLWZBLUZdezh9LVswLTlhLWZBLUZdezR9LVswLTlhLWZBLUZdezR9LVswLTlhLWZBLUZdezR9LVswLTlhLWZBLUZdezEyfSQvaS50ZXN0KHQpKSByZXR1cm4gdHJ1ZTtcbiAgaWYgKC9eWzAtOWEtZkEtRl17MzJ9JC9pLnRlc3QodCkgJiYgdC5sZW5ndGggPT09IDMyKSByZXR1cm4gdHJ1ZTtcbiAgaWYgKHQubGVuZ3RoIDw9IDEyOCAmJiAvWzAtOV0vLnRlc3QodCkgJiYgL15bMC05YS16QS1aKy89Xy1dKyQvLnRlc3QodCkpIHJldHVybiB0cnVlO1xuICByZXR1cm4gZmFsc2U7XG59XG5cbi8qKlxuICogUmVzb2x2ZSBgYWRkX2NvbXBvbmVudGAgLyBzY2VuZSBgY3JlYXRlLWNvbXBvbmVudGAgcGF5bG9hZDogZW5naW5lIGBjYy4qYCwgc2NyaXB0IHBhdGgsIHNjcmlwdCBhc3NldCB1dWlkLFxuICogb3IgYSB1bmlxdWUgc2NyaXB0IGJhc2VuYW1lIChtYXRjaGVzIGBGb28udHNgIC8gYEZvby5qc2AgdW5kZXIgYXNzZXRzKS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVDb21wb25lbnRGb3JBZGRDb21wb25lbnQoaW5wdXQ6IHN0cmluZyk6IFByb21pc2U8e1xuICBjb21wb25lbnQ6IHN0cmluZztcbiAgcmVzb2x2ZWRGcm9tOiBcImVuZ2luZVwiIHwgXCJzY3JpcHRfcGF0aFwiIHwgXCJzY3JpcHRfdXVpZFwiIHwgXCJzY3JpcHRfY2xhc3NuYW1lXCI7XG59PiB7XG4gIGNvbnN0IHJhdyA9IFN0cmluZyhpbnB1dCA/PyBcIlwiKS50cmltKCk7XG4gIGlmICghcmF3KSB0aHJvdyBuZXcgRXJyb3IoXCJjb21wb25lbnQgbmFtZSBpcyBlbXB0eVwiKTtcbiAgaWYgKC9eY2NcXC4vaS50ZXN0KHJhdykpIHtcbiAgICByZXR1cm4geyBjb21wb25lbnQ6IHJhdywgcmVzb2x2ZWRGcm9tOiBcImVuZ2luZVwiIH07XG4gIH1cblxuICBjb25zdCBwYXRoTGlrZSA9XG4gICAgL1tcXFxcL10vLnRlc3QocmF3KSB8fFxuICAgIC9eZGI6XFwvXFwvL2kudGVzdChyYXcpIHx8XG4gICAgL1xcLih0c3xqcykkL2kudGVzdChyYXcpO1xuICBpZiAocGF0aExpa2UpIHtcbiAgICBjb25zdCB1dWlkID0gYXdhaXQgcmVzb2x2ZUFzc2V0UGF0aFRvVXVpZChyYXcpO1xuICAgIHJldHVybiB7IGNvbXBvbmVudDogdXVpZCwgcmVzb2x2ZWRGcm9tOiBcInNjcmlwdF9wYXRoXCIgfTtcbiAgfVxuXG4gIGlmIChsb29rc0xpa2VTY3JpcHRBc3NldFV1aWQocmF3KSkge1xuICAgIHJldHVybiB7IGNvbXBvbmVudDogcmF3LnRyaW0oKSwgcmVzb2x2ZWRGcm9tOiBcInNjcmlwdF91dWlkXCIgfTtcbiAgfVxuXG4gIGlmICgvXltBLVphLXpfXVtBLVphLXowLTlfXSokLy50ZXN0KHJhdykpIHtcbiAgICBjb25zdCBzeW0gPSByYXc7XG4gICAgbGV0IGxpc3Q6IHVua25vd25bXSA9IFtdO1xuICAgIHRyeSB7XG4gICAgICBsaXN0ID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCB7XG4gICAgICAgIGV4dG5hbWU6IFtcIi50c1wiLCBcIi5qc1wiXSxcbiAgICAgICAgcGF0dGVybjogYCoqLyR7c3ltfS50c2AsXG4gICAgICB9KSkgYXMgdW5rbm93bltdO1xuICAgIH0gY2F0Y2gge1xuICAgICAgbGlzdCA9IFtdO1xuICAgIH1cbiAgICBpZiAoIUFycmF5LmlzQXJyYXkobGlzdCkpIGxpc3QgPSBbXTtcbiAgICBpZiAobGlzdC5sZW5ndGggPiA4MCkgbGlzdCA9IGxpc3Quc2xpY2UoMCwgODApO1xuICAgIGlmIChsaXN0Lmxlbmd0aCA9PT0gMCkge1xuICAgICAgdHJ5IHtcbiAgICAgICAgbGlzdCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwge1xuICAgICAgICAgIGV4dG5hbWU6IFtcIi50c1wiLCBcIi5qc1wiXSxcbiAgICAgICAgICBwYXR0ZXJuOiBgKiovJHtzeW19LmpzYCxcbiAgICAgICAgfSkpIGFzIHVua25vd25bXTtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICBsaXN0ID0gW107XG4gICAgICB9XG4gICAgfVxuICAgIGlmICghQXJyYXkuaXNBcnJheShsaXN0KSkgbGlzdCA9IFtdO1xuICAgIGlmIChsaXN0Lmxlbmd0aCA+IDgwKSBsaXN0ID0gbGlzdC5zbGljZSgwLCA4MCk7XG4gICAgaWYgKGxpc3QubGVuZ3RoID09PSAwKSB7XG4gICAgICB0cnkge1xuICAgICAgICBjb25zdCBiaWcgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXRzXCIsIHtcbiAgICAgICAgICBleHRuYW1lOiBbXCIudHNcIiwgXCIuanNcIl0sXG4gICAgICAgIH0pKSBhcyB1bmtub3duW107XG4gICAgICAgIGlmIChBcnJheS5pc0FycmF5KGJpZykgJiYgYmlnLmxlbmd0aCkge1xuICAgICAgICAgIGNvbnN0IGVuZHNUcyA9IGAvJHtzeW19LnRzYC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgIGNvbnN0IGVuZHNKcyA9IGAvJHtzeW19LmpzYC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgIGxpc3QgPSBiaWdcbiAgICAgICAgICAgIC5maWx0ZXIoKGl0ZW0pID0+IHtcbiAgICAgICAgICAgICAgY29uc3Qgcm93ID0gaXRlbSBhcyB7IHBhdGg/OiBzdHJpbmc7IHVybD86IHN0cmluZyB9O1xuICAgICAgICAgICAgICBjb25zdCBwID0gU3RyaW5nKHJvdy5wYXRoID8/IHJvdy51cmwgPz8gXCJcIikucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gICAgICAgICAgICAgIGNvbnN0IHBsID0gcC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgICAgICByZXR1cm4gcGwuZW5kc1dpdGgoZW5kc1RzKSB8fCBwbC5lbmRzV2l0aChlbmRzSnMpO1xuICAgICAgICAgICAgfSlcbiAgICAgICAgICAgIC5zbGljZSgwLCAxMjApO1xuICAgICAgICB9XG4gICAgICB9IGNhdGNoIChlOiB1bmtub3duKSB7XG4gICAgICAgIGNvbnN0IG1zZyA9IGUgaW5zdGFuY2VvZiBFcnJvciA/IGUubWVzc2FnZSA6IFN0cmluZyhlKTtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBDb3VsZCBub3QgcmVzb2x2ZSBzY3JpcHQgXCIke3Jhd31cIjogJHttc2d9YCk7XG4gICAgICB9XG4gICAgfVxuICAgIGlmIChsaXN0Lmxlbmd0aCA+IDEpIHtcbiAgICAgIGNvbnN0IHBhdGhzID0gKGxpc3QgYXMgeyBwYXRoPzogc3RyaW5nOyB1cmw/OiBzdHJpbmcgfVtdKVxuICAgICAgICAubWFwKChpdGVtKSA9PiBTdHJpbmcoaXRlbS5wYXRoID8/IGl0ZW0udXJsID8/IFwiXCIpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpKVxuICAgICAgICAuZmlsdGVyKEJvb2xlYW4pXG4gICAgICAgIC5zbGljZSgwLCAxNSk7XG4gICAgICB0aHJvdyBuZXcgRXJyb3IoXG4gICAgICAgIGBBbWJpZ3VvdXMgc2NyaXB0IFwiJHtzeW19XCI6ICR7bGlzdC5sZW5ndGh9IGZpbGVzIG1hdGNoIGJhc2VuYW1lLiBQYXNzIGZ1bGwgcGF0aCAoZS5nLiBhc3NldHMvc2NyaXB0cy8ke3N5bX0udHMpIG9yIHNjcmlwdCBhc3NldCB1dWlkIGZyb20gcXVlcnlfYXNzZXRzLiBTYW1wbGU6ICR7cGF0aHMuam9pbihcIjsgXCIpfWAsXG4gICAgICApO1xuICAgIH1cbiAgICBpZiAobGlzdC5sZW5ndGggPT09IDEpIHtcbiAgICAgIGNvbnN0IHJvdyA9IGxpc3RbMF0gYXMgeyB1dWlkPzogc3RyaW5nOyB2YWx1ZT86IHsgdXVpZD86IHN0cmluZyB9IH07XG4gICAgICBjb25zdCB1dWlkID0gcm93LnV1aWQgPz8gcm93LnZhbHVlPy51dWlkO1xuICAgICAgaWYgKCF1dWlkKSB0aHJvdyBuZXcgRXJyb3IoYFNjcmlwdCByb3cgZm9yICR7c3ltfSBoYXMgbm8gdXVpZGApO1xuICAgICAgcmV0dXJuIHsgY29tcG9uZW50OiBTdHJpbmcodXVpZCkudHJpbSgpLCByZXNvbHZlZEZyb206IFwic2NyaXB0X2NsYXNzbmFtZVwiIH07XG4gICAgfVxuICAgIHRocm93IG5ldyBFcnJvcihcbiAgICAgIGBObyBzY3JpcHQgXCIke3Jhd31cIiBmb3VuZCAoZXhwZWN0ZWQgYXNzZXRzLyoqLyR7cmF3fS50cyBvciAuanMpLiBVc2UgZnVsbCBwYXRoIG9yIHNjcmlwdCBhc3NldCB1dWlkIGZyb20gcXVlcnlfYXNzZXRzLmAsXG4gICAgKTtcbiAgfVxuXG4gIHRocm93IG5ldyBFcnJvcihcbiAgICBgVW5rbm93biBjb21wb25lbnROYW1lIFwiJHtyYXd9XCIuIFVzZSBlbmdpbmUgbmFtZSAoY2MuU3ByaXRlKSwgYXNzZXRzLy4uLi9Gb28udHMsIHNjcmlwdCBhc3NldCB1dWlkLCBvciB1bmlxdWUgYmFzZW5hbWUgRm9vIG1hdGNoaW5nIEZvby50cy5gLFxuICApO1xufVxuXG5jb25zdCBDT01QT05FTlRfQUxJQVNFUzogUmVjb3JkPHN0cmluZywgc3RyaW5nW10+ID0ge1xuICBcImxhYmVsXCI6IFtcImxhYmVsXCIsIFwicmljaHZpZXdcIiwgXCJjYy5sYWJlbFwiLCBcImNjLnJpY2h2aWV3XCJdLFxuICBcImNjLmxhYmVsXCI6IFtcImxhYmVsXCIsIFwicmljaHZpZXdcIiwgXCJjYy5sYWJlbFwiLCBcImNjLnJpY2h2aWV3XCJdLFxuICBcInJpY2h2aWV3XCI6IFtcInJpY2h2aWV3XCIsIFwibGFiZWxcIiwgXCJjYy5yaWNodmlld1wiLCBcImNjLmxhYmVsXCJdLFxuICBcImNjLnJpY2h2aWV3XCI6IFtcInJpY2h2aWV3XCIsIFwibGFiZWxcIiwgXCJjYy5yaWNodmlld1wiLCBcImNjLmxhYmVsXCJdLFxuICBcIndpZGdldFwiOiBbXCJ3aWRnZXRcIiwgXCJjYy53aWRnZXRcIiwgXCJ1aXdpZGdldFwiXSxcbiAgXCJjYy53aWRnZXRcIjogW1wid2lkZ2V0XCIsIFwiY2Mud2lkZ2V0XCIsIFwidWl3aWRnZXRcIl0sXG4gIFwic3ByaXRlXCI6IFtcInNwcml0ZVwiLCBcImNjLnNwcml0ZVwiLCBcInNwcml0ZXJlbmRlcmVyXCIsIFwiY2Muc3ByaXRlcmVuZGVyZXJcIiwgXCJ1aXNwcml0ZVwiLCBcImNjLnVpc3ByaXRlXCJdLFxuICBcImNjLnNwcml0ZVwiOiBbXCJzcHJpdGVcIiwgXCJjYy5zcHJpdGVcIiwgXCJzcHJpdGVyZW5kZXJlclwiLCBcImNjLnNwcml0ZXJlbmRlcmVyXCIsIFwidWlzcHJpdGVcIiwgXCJjYy51aXNwcml0ZVwiXSxcbn07XG5jb25zdCBQUk9QRVJUWV9BTElBU0VTOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmdbXT4gPSB7XG4gIFwic3RyaW5nXCI6IFtcInN0cmluZ1wiLCBcInRleHRcIl0sXG4gIFwidGV4dFwiOiBbXCJ0ZXh0XCIsIFwic3RyaW5nXCJdLFxuICBcInNwcml0ZWZyYW1lXCI6IFtcInNwcml0ZUZyYW1lXCIsIFwic3ByaXRlZnJhbWVcIiwgXCJzcHJpdGVfZnJhbWVcIl0sXG4gIFwic3ByaXRlRnJhbWVcIjogW1wic3ByaXRlRnJhbWVcIiwgXCJzcHJpdGVmcmFtZVwiLCBcInNwcml0ZV9mcmFtZVwiXSxcbn07XG5cbmZ1bmN0aW9uIHJlc29sdmVQcm9wRnJvbVZhbHVlT2JqKHZhbHVlT2JqOiBhbnksIHByb3BlcnR5OiBzdHJpbmcpOiB7IGFjdHVhbFByb3A6IHN0cmluZzsgcHJvcDogdW5rbm93biB9IHwgbnVsbCB7XG4gIGlmICghdmFsdWVPYmogfHwgdHlwZW9mIHZhbHVlT2JqICE9PSBcIm9iamVjdFwiKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgcHJvcEtleXMgPSBQUk9QRVJUWV9BTElBU0VTW3Byb3BlcnR5XSB8fCBbcHJvcGVydHldO1xuICBmb3IgKGNvbnN0IGtleSBvZiBwcm9wS2V5cykge1xuICAgIGlmIChPYmplY3QucHJvdG90eXBlLmhhc093blByb3BlcnR5LmNhbGwodmFsdWVPYmosIGtleSkpIHtcbiAgICAgIHJldHVybiB7IGFjdHVhbFByb3A6IGtleSwgcHJvcDogdmFsdWVPYmpba2V5XSB9O1xuICAgIH1cbiAgfVxuICBjb25zdCBwcm9wTCA9IFN0cmluZyhwcm9wZXJ0eSkudG9Mb3dlckNhc2UoKTtcbiAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXModmFsdWVPYmopKSB7XG4gICAgaWYgKGtleS5zdGFydHNXaXRoKFwiX19cIikpIGNvbnRpbnVlO1xuICAgIGlmIChrZXkudG9Mb3dlckNhc2UoKSA9PT0gcHJvcEwpIHJldHVybiB7IGFjdHVhbFByb3A6IGtleSwgcHJvcDogdmFsdWVPYmpba2V5XSB9O1xuICB9XG4gIHJldHVybiBudWxsO1xufVxuXG4vKiogQ29tcG9uZW50IHR5cGUgc3RyaW5nIGZyb20gZHVtcCAoX190eXBlX18gLyB0eXBlLnZhbHVlIC8gdHlwZSkuICovXG5leHBvcnQgZnVuY3Rpb24gZ2V0Q29tcFR5cGUoYzogYW55KTogc3RyaW5nIHtcbiAgaWYgKCFjKSByZXR1cm4gXCJcIjtcbiAgaWYgKGMuX190eXBlX18gIT0gbnVsbCAmJiB0eXBlb2YgYy5fX3R5cGVfXyA9PT0gXCJzdHJpbmdcIikgcmV0dXJuIGMuX190eXBlX187XG4gIGlmIChjLnR5cGUgIT0gbnVsbCkge1xuICAgIGlmICh0eXBlb2YgYy50eXBlID09PSBcInN0cmluZ1wiKSByZXR1cm4gYy50eXBlO1xuICAgIGlmICh0eXBlb2YgYy50eXBlID09PSBcIm9iamVjdFwiICYmIGMudHlwZS52YWx1ZSAhPSBudWxsKSByZXR1cm4gU3RyaW5nKGMudHlwZS52YWx1ZSk7XG4gIH1cbiAgcmV0dXJuIFwiXCI7XG59XG5cbi8qKiBSZXNvbHZlIGNvbXBvbmVudCBpbmRleCBhbmQgcHJvcGVydHkgcGF0aHMgZm9yIHNldC1wcm9wZXJ0eS4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZXNvbHZlQ29tcG9uZW50UHJvcGVydHlQYXRoKFxuICBub2RlRHVtcDogYW55LFxuICBjb21wb25lbnQ6IG51bWJlciB8IHN0cmluZyxcbiAgcHJvcGVydHk6IHN0cmluZ1xuKTogeyBpbmRleDogbnVtYmVyOyBwYXRoU2xhc2g6IHN0cmluZzsgcGF0aERvdDogc3RyaW5nOyBwYXRoRG90RGlyZWN0OiBzdHJpbmc7IGR1bXBUeXBlPzogc3RyaW5nOyBpc0Fzc2V0PzogYm9vbGVhbiB9IHwgbnVsbCB7XG4gIGxldCBjb21wcyA9IG5vZGVEdW1wICYmIG5vZGVEdW1wLl9fY29tcHNfXztcbiAgaWYgKCFjb21wcykgcmV0dXJuIG51bGw7XG4gIGlmICghQXJyYXkuaXNBcnJheShjb21wcykpIHtcbiAgICBjb25zdCBrZXlzID0gT2JqZWN0LmtleXMoY29tcHMpLmZpbHRlcigoaykgPT4gL15cXGQrJC8udGVzdChrKSkubWFwKChrKSA9PiBwYXJzZUludChrLCAxMCkpLnNvcnQoKGEsIGIpID0+IGEgLSBiKTtcbiAgICBjb21wcyA9IGtleXMubWFwKChrKSA9PiAoY29tcHMgYXMgYW55KVtrXSk7XG4gIH1cbiAgaWYgKCFjb21wcy5sZW5ndGgpIHJldHVybiBudWxsO1xuICBsZXQgaWR4ID0gLTE7XG4gIGlmICh0eXBlb2YgY29tcG9uZW50ID09PSBcIm51bWJlclwiKSB7XG4gICAgaWR4ID0gY29tcG9uZW50ID49IDAgJiYgY29tcG9uZW50IDwgY29tcHMubGVuZ3RoID8gY29tcG9uZW50IDogLTE7XG4gIH0gZWxzZSB7XG4gICAgY29uc3QgbmVlZGxlID0gU3RyaW5nKGNvbXBvbmVudCkudHJpbSgpLnRvTG93ZXJDYXNlKCk7XG4gICAgY29uc3QgYWxpYXNlcyA9IENPTVBPTkVOVF9BTElBU0VTW25lZWRsZV0gfHwgW25lZWRsZV07XG4gICAgY29uc3QgY29tcG9uZW50TWF0Y2hlczogbnVtYmVyW10gPSBbXTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvbXBzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBjID0gY29tcHNbaV07XG4gICAgICBjb25zdCBuYW1lID0gKGMgJiYgKGMudmFsdWUgJiYgYy52YWx1ZS5uYW1lIHx8IGMubmFtZSkpIHx8IFwiXCI7XG4gICAgICBjb25zdCB0eXBlID0gZ2V0Q29tcFR5cGUoYyk7XG4gICAgICBjb25zdCBuYW1lTCA9IFN0cmluZyhuYW1lKS50b0xvd2VyQ2FzZSgpO1xuICAgICAgY29uc3QgdHlwZUwgPSBTdHJpbmcodHlwZSkudG9Mb3dlckNhc2UoKTtcbiAgICAgIGNvbnN0IG1hdGNoID0gYWxpYXNlcy5zb21lKChhKSA9PiBuYW1lTC5pbmNsdWRlcyhhKSB8fCB0eXBlTC5pbmNsdWRlcyhhKSB8fCBuYW1lTCA9PT0gYSB8fCB0eXBlTCA9PT0gYSlcbiAgICAgICAgfHwgbmFtZUwuaW5jbHVkZXMobmVlZGxlKSB8fCB0eXBlTC5pbmNsdWRlcyhuZWVkbGUpO1xuICAgICAgaWYgKG1hdGNoKSBjb21wb25lbnRNYXRjaGVzLnB1c2goaSk7XG4gICAgfVxuICAgIGZvciAoY29uc3QgaSBvZiBjb21wb25lbnRNYXRjaGVzKSB7XG4gICAgICBjb25zdCB2YWx1ZU9iaiA9IGNvbXBzW2ldICYmIChjb21wc1tpXS5fX3ZhbHVlX18gIT09IHVuZGVmaW5lZCA/IGNvbXBzW2ldLl9fdmFsdWVfXyA6IGNvbXBzW2ldLnZhbHVlKTtcbiAgICAgIGlmIChyZXNvbHZlUHJvcEZyb21WYWx1ZU9iaih2YWx1ZU9iaiwgcHJvcGVydHkpKSB7XG4gICAgICAgIGlkeCA9IGk7XG4gICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoaWR4IDwgMCAmJiBjb21wb25lbnRNYXRjaGVzLmxlbmd0aCA+IDApIGlkeCA9IGNvbXBvbmVudE1hdGNoZXNbMF07XG4gICAgaWYgKGlkeCA8IDApIHtcbiAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgY29tcHMubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgY29uc3QgdmFsdWVPYmogPSBjb21wc1tpXSAmJiAoY29tcHNbaV0uX192YWx1ZV9fICE9PSB1bmRlZmluZWQgPyBjb21wc1tpXS5fX3ZhbHVlX18gOiBjb21wc1tpXS52YWx1ZSk7XG4gICAgICAgIGlmIChyZXNvbHZlUHJvcEZyb21WYWx1ZU9iaih2YWx1ZU9iaiwgcHJvcGVydHkpKSB7XG4gICAgICAgICAgaWR4ID0gaTtcbiAgICAgICAgICBicmVhaztcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cbiAgfVxuICBpZiAoaWR4IDwgMCkgcmV0dXJuIG51bGw7XG4gIGNvbnN0IGNvbXAgPSBjb21wc1tpZHhdO1xuICBjb25zdCB2YWx1ZU9iaiA9IGNvbXAgJiYgKGNvbXAuX192YWx1ZV9fICE9PSB1bmRlZmluZWQgPyBjb21wLl9fdmFsdWVfXyA6IGNvbXAudmFsdWUpO1xuICBpZiAoIXZhbHVlT2JqKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgcmVzb2x2ZWQgPSByZXNvbHZlUHJvcEZyb21WYWx1ZU9iaih2YWx1ZU9iaiwgcHJvcGVydHkpO1xuICBpZiAoIXJlc29sdmVkKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgeyBhY3R1YWxQcm9wLCBwcm9wIH0gPSByZXNvbHZlZDtcbiAgY29uc3QgcCA9IHByb3AgYXMgYW55O1xuICBjb25zdCBpc0Fzc2V0ID0gcHJvcCAmJiB0eXBlb2YgcHJvcCA9PT0gXCJvYmplY3RcIiAmJiAocCAmJiAocC5fX3V1aWRfXyAhPSBudWxsIHx8IHAudHlwZSA9PT0gXCJjYy5Bc3NldFwiIHx8IHAudHlwZSA9PT0gXCJjYy5TcHJpdGVGcmFtZVwiKSk7XG4gIGxldCBkdW1wVHlwZSA9IHByb3AgJiYgdHlwZW9mIHByb3AgPT09IFwib2JqZWN0XCIgJiYgcCAmJiBwLnR5cGUgPyBTdHJpbmcocC50eXBlKSA6IChpc0Fzc2V0ID8gXCJjYy5Bc3NldFwiIDogXCJjYy5TdHJpbmdcIik7XG4gIGlmIChhY3R1YWxQcm9wICYmIFN0cmluZyhhY3R1YWxQcm9wKS50b0xvd2VyQ2FzZSgpID09PSBcInNwcml0ZWZyYW1lXCIpIGR1bXBUeXBlID0gXCJjYy5TcHJpdGVGcmFtZVwiO1xuICByZXR1cm4ge1xuICAgIGluZGV4OiBpZHgsXG4gICAgcGF0aFNsYXNoOiBgY29tcG9uZW50cy8ke2lkeH0vX192YWx1ZV9fLyR7YWN0dWFsUHJvcH1gLFxuICAgIHBhdGhEb3Q6IGBfX2NvbXBzX18uJHtpZHh9LnZhbHVlLiR7YWN0dWFsUHJvcH1gLFxuICAgIHBhdGhEb3REaXJlY3Q6IGBfX2NvbXBzX18uJHtpZHh9LiR7YWN0dWFsUHJvcH1gLFxuICAgIGR1bXBUeXBlLFxuICAgIGlzQXNzZXQ6ICEhaXNBc3NldCB8fCBkdW1wVHlwZSA9PT0gXCJjYy5TcHJpdGVGcmFtZVwiXG4gIH07XG59XG5cbi8qKiBXWVNJV1lHIGluc3BlY3RvciBzdW1tYXJ5IGZyb20gQ29jb3MgMy54IGR1bXA6IG5vZGUga2V5cyBhbmQgX19jb21wc19fLmkucHJvcCBwYXRocy4gKi9cbmV4cG9ydCBmdW5jdGlvbiBidWlsZE5vZGVJbnNwZWN0b3JTdW1tYXJ5KGR1bXA6IGFueSwgbm9kZVV1aWQ6IHN0cmluZyk6IHtcbiAgdXVpZDogc3RyaW5nO1xuICBuYW1lOiBzdHJpbmc7XG4gIG5vZGVQcm9wZXJ0aWVzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duOyBzZXRIaW50OiBzdHJpbmcgfT47XG4gIGNvbXBvbmVudHM6IEFycmF5PHsgaW5kZXg6IG51bWJlcjsgdHlwZTogc3RyaW5nOyBwcm9wZXJ0aWVzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duOyBzZXRIaW50OiBzdHJpbmcgfT4gfT47XG59IHtcbiAgY29uc3Qgb3V0ID0ge1xuICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgIG5hbWU6IChkdW1wPy5uYW1lPy52YWx1ZSA/PyBkdW1wPy5uYW1lID8/IFwiXCIpIGFzIHN0cmluZyxcbiAgICBub2RlUHJvcGVydGllczogW10gYXMgQXJyYXk8eyBuYW1lOiBzdHJpbmc7IHBhdGg6IHN0cmluZzsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93bjsgc2V0SGludDogc3RyaW5nIH0+LFxuICAgIGNvbXBvbmVudHM6IFtdIGFzIEFycmF5PHsgaW5kZXg6IG51bWJlcjsgdHlwZTogc3RyaW5nOyBwcm9wZXJ0aWVzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duOyBzZXRIaW50OiBzdHJpbmcgfT4gfT4sXG4gIH07XG5cbiAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXMoZHVtcCB8fCB7fSkpIHtcbiAgICBpZiAoa2V5LnN0YXJ0c1dpdGgoXCJfX1wiKSkgY29udGludWU7XG4gICAgY29uc3QgcHJvcER1bXAgPSBkdW1wW2tleV07XG4gICAgaWYgKHByb3BEdW1wICYmIHR5cGVvZiBwcm9wRHVtcCA9PT0gXCJvYmplY3RcIiAmJiBcInR5cGVcIiBpbiBwcm9wRHVtcCAmJiBcInZhbHVlXCIgaW4gcHJvcER1bXApIHtcbiAgICAgIGNvbnN0IHR5cGUgPSBTdHJpbmcocHJvcER1bXAudHlwZSk7XG4gICAgICBjb25zdCB2YWx1ZSA9IHByb3BEdW1wLnZhbHVlO1xuICAgICAgY29uc3QgaXNBc3NldCA9IHZhbHVlICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiBcIl9fdXVpZF9fXCIgaW4gdmFsdWU7XG4gICAgICBvdXQubm9kZVByb3BlcnRpZXMucHVzaCh7XG4gICAgICAgIG5hbWU6IGtleSxcbiAgICAgICAgcGF0aDoga2V5LFxuICAgICAgICB0eXBlLFxuICAgICAgICB2YWx1ZTogaXNBc3NldCA/ICh2YWx1ZSBhcyBhbnkpLl9fdXVpZF9fIDogdmFsdWUsXG4gICAgICAgIHNldEhpbnQ6IGB1cGRhdGVfbm9kZSh1dWlkLCBwYXRoPVwiJHtrZXl9XCIsIHZhbHVlPS4uLilgLFxuICAgICAgfSk7XG4gICAgfVxuICB9XG5cbiAgY29uc3QgY29tcHMgPSBkdW1wPy5fX2NvbXBzX187XG4gIGlmIChBcnJheS5pc0FycmF5KGNvbXBzKSkge1xuICAgIGNvbXBzLmZvckVhY2goKGNvbXA6IGFueSwgaW5kZXg6IG51bWJlcikgPT4ge1xuICAgICAgY29uc3QgY29tcFR5cGUgPSBjb21wPy5fX3R5cGVfXyA/PyBcIlVua25vd25cIjtcbiAgICAgIGNvbnN0IGNvbXBTdW1tYXJ5ID0geyBpbmRleCwgdHlwZTogU3RyaW5nKGNvbXBUeXBlKSwgcHJvcGVydGllczogW10gYXMgQXJyYXk8eyBuYW1lOiBzdHJpbmc7IHBhdGg6IHN0cmluZzsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93bjsgc2V0SGludDogc3RyaW5nIH0+IH07XG5cbiAgICAgIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKGNvbXAgfHwge30pKSB7XG4gICAgICAgIGlmIChrZXkuc3RhcnRzV2l0aChcIl9fXCIpKSBjb250aW51ZTtcbiAgICAgICAgY29uc3QgcHJvcER1bXAgPSBjb21wW2tleV07XG4gICAgICAgIGlmIChwcm9wRHVtcCAmJiB0eXBlb2YgcHJvcER1bXAgPT09IFwib2JqZWN0XCIgJiYgXCJ0eXBlXCIgaW4gcHJvcER1bXAgJiYgXCJ2YWx1ZVwiIGluIHByb3BEdW1wKSB7XG4gICAgICAgICAgY29uc3QgdHlwZSA9IFN0cmluZyhwcm9wRHVtcC50eXBlKTtcbiAgICAgICAgICBjb25zdCB2YWx1ZSA9IHByb3BEdW1wLnZhbHVlO1xuICAgICAgICAgIGNvbnN0IGlzQXNzZXQgPSB2YWx1ZSAmJiB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgXCJfX3V1aWRfX1wiIGluIHZhbHVlO1xuICAgICAgICAgIGNvbnN0IGVuZ2luZVBhdGggPSBgX19jb21wc19fLiR7aW5kZXh9LiR7a2V5fWA7XG4gICAgICAgICAgY29tcFN1bW1hcnkucHJvcGVydGllcy5wdXNoKHtcbiAgICAgICAgICAgIG5hbWU6IGtleSxcbiAgICAgICAgICAgIHBhdGg6IGVuZ2luZVBhdGgsXG4gICAgICAgICAgICB0eXBlLFxuICAgICAgICAgICAgdmFsdWU6IGlzQXNzZXQgPyAodmFsdWUgYXMgYW55KS5fX3V1aWRfXyA6IHZhbHVlLFxuICAgICAgICAgICAgc2V0SGludDogYHVwZGF0ZV9ub2RlKHV1aWQsIHBhdGg9XCIke2VuZ2luZVBhdGh9XCIsIHZhbHVlPS4uLilgLFxuICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgICBvdXQuY29tcG9uZW50cy5wdXNoKGNvbXBTdW1tYXJ5KTtcbiAgICB9KTtcbiAgfVxuICByZXR1cm4gb3V0O1xufVxuIl19