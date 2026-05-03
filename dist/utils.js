"use strict";
/**
 * Helpers: node/component paths, UUID checks, asset path resolution, inspector summaries.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROJECT_CONFIG_PACKAGE_KEYS = void 0;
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
exports.normalizeNodeCompsArray = normalizeNodeCompsArray;
exports.extractComponentInstanceUuid = extractComponentInstanceUuid;
exports.verifyCreateComponentEffect = verifyCreateComponentEffect;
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
/** Normalize __comps__ to an array (numeric keys or legacy array). */
function normalizeNodeCompsArray(nodeDump) {
    let comps = nodeDump === null || nodeDump === void 0 ? void 0 : nodeDump.__comps__;
    if (!comps)
        return [];
    if (Array.isArray(comps))
        return comps;
    if (typeof comps === "object") {
        return Object.keys(comps)
            .filter((k) => /^\d+$/.test(k))
            .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
            .map((k) => comps[k]);
    }
    return [];
}
/** Component instance uuid for Editor scene.remove-component (from serialized dump). */
function extractComponentInstanceUuid(comp) {
    var _a;
    if (!comp || typeof comp !== "object")
        return null;
    const readUuid = (x) => {
        if (x == null)
            return null;
        if (typeof x === "string" && x.trim().length >= 8)
            return x.trim();
        if (typeof x === "object" && x !== null && "value" in x)
            return readUuid(x.value);
        return null;
    };
    const vo = (_a = comp.__value__) !== null && _a !== void 0 ? _a : comp.value;
    if (vo && typeof vo === "object" && "uuid" in vo) {
        const u = readUuid(vo.uuid);
        if (u)
            return u;
    }
    if ("uuid" in comp)
        return readUuid(comp.uuid);
    return null;
}
function dumpReferencesScriptAssetUuid(comp, scriptUuid) {
    const needle = scriptUuid.trim();
    const walk = (obj) => {
        if (obj == null)
            return false;
        if (typeof obj === "string")
            return obj === needle || obj.includes(needle);
        if (typeof obj !== "object")
            return false;
        if (Array.isArray(obj))
            return obj.some(walk);
        const o = obj;
        if (typeof o.__uuid__ === "string" && (o.__uuid__ === needle || o.__uuid__.startsWith(needle)))
            return true;
        for (const k of Object.keys(o)) {
            if (walk(o[k]))
                return true;
        }
        return false;
    };
    return walk(comp);
}
/**
 * After scene.create-component, confirm the node dump actually gained a matching component.
 * Surfaces silent failures where the engine accepts the call but TS scripts are not yet compiled / not attached.
 */
function verifyCreateComponentEffect(beforeDump, afterDump, createArg, resolvedFrom) {
    const before = normalizeNodeCompsArray(beforeDump);
    const after = normalizeNodeCompsArray(afterDump);
    const componentCountBefore = before.length;
    const componentCountAfter = after.length;
    if (componentCountAfter <= componentCountBefore) {
        return {
            ok: false,
            componentCountBefore,
            componentCountAfter,
            reason: "Scene dump shows no new component after create-component (count unchanged). Common causes: TypeScript still compiling, wrong script asset uuid, or engine rejected attach without throwing. Wait for compile finish, confirm uuid via query_assets / resolve_asset_location, check Console, then retry.",
        };
    }
    if (resolvedFrom === "engine") {
        const raw = createArg.trim();
        const needle = raw.toLowerCase().replace(/^cc\./i, "");
        const found = after.some((c) => {
            const t = getCompType(c).toLowerCase();
            return t.includes(needle) || t === raw.toLowerCase();
        });
        if (!found) {
            return {
                ok: false,
                componentCountBefore,
                componentCountAfter,
                reason: `Component count increased but no dump type matches "${createArg}". Use query_node_info / query_tree to inspect __comps__.`,
            };
        }
        return { ok: true, componentCountBefore, componentCountAfter };
    }
    const scriptUuid = createArg.trim();
    const matched = after.some((c) => dumpReferencesScriptAssetUuid(c, scriptUuid) || getCompType(c).toLowerCase().includes(scriptUuid.toLowerCase()));
    if (!matched) {
        return {
            ok: false,
            componentCountBefore,
            componentCountAfter,
            reason: `Component count increased but no serialized reference to script asset uuid "${scriptUuid}" was found on the new/changed components. The script may not extend Component, failed to compile, or metadata is not ready—check Console and compilation.`,
        };
    }
    return { ok: true, componentCountBefore, componentCountAfter };
}
/** Known Editor.Project query-config package ids (not exhaustive across Creator versions). */
exports.PROJECT_CONFIG_PACKAGE_KEYS = [
    "engine",
    "project",
    "builder",
    "physics",
    "physics-2d",
    "physics-3d",
    "animation",
    "assets",
    "layer",
    "sorting",
    "script",
    "programming",
    "customJointTextureLayouts",
];
function pushSerializedProp(bucket, name, enginePath, propDump) {
    if (!propDump || typeof propDump !== "object")
        return;
    if (!("type" in propDump) || !("value" in propDump))
        return;
    const pd = propDump;
    const type = String(pd.type);
    const value = pd.value;
    const isAsset = value && typeof value === "object" && "__uuid__" in value;
    bucket.push({
        name,
        path: enginePath,
        type,
        value: isAsset ? value.__uuid__ : value,
        setHint: `update_node(uuid, path="${enginePath}", value=...)`,
    });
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
        pushSerializedProp(out.nodeProperties, key, key, propDump);
    }
    const comps = normalizeNodeCompsArray(dump);
    comps.forEach((comp, index) => {
        var _a, _b;
        const compType = getCompType(comp) || String((_a = comp === null || comp === void 0 ? void 0 : comp.__type__) !== null && _a !== void 0 ? _a : "Unknown");
        const compSummary = {
            index,
            type: String(compType),
            properties: [],
        };
        const valueRoot = (_b = comp === null || comp === void 0 ? void 0 : comp.__value__) !== null && _b !== void 0 ? _b : comp === null || comp === void 0 ? void 0 : comp.value;
        if (valueRoot && typeof valueRoot === "object" && !Array.isArray(valueRoot)) {
            for (const key of Object.keys(valueRoot)) {
                if (key.startsWith("__"))
                    continue;
                const propDump = valueRoot[key];
                const enginePath = `__comps__.${index}.value.${key}`;
                pushSerializedProp(compSummary.properties, key, enginePath, propDump);
            }
        }
        for (const key of Object.keys(comp || {})) {
            if (key.startsWith("__"))
                continue;
            if (key === "value" || key === "__value__")
                continue;
            const propDump = comp[key];
            const enginePath = `__comps__.${index}.${key}`;
            pushSerializedProp(compSummary.properties, key, enginePath, propDump);
        }
        out.components.push(compSummary);
    });
    return out;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidXRpbHMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvdXRpbHMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOztHQUVHOzs7QUFHSCxvREE2RUM7QUFHRCxnREFlQztBQUdELHdEQU9DO0FBR0Qsa0NBUUM7QUFNRCxvQ0FPQztBQUdELHdEQUtDO0FBR0QsZ0dBcUNDO0FBR0Qsb0NBR0M7QUFHRCxzREF1Q0M7QUFjRCxnRUF1REM7QUFHRCxvREFXQztBQU1ELHdEQTBCQztBQUdELHdFQVdDO0FBSUQsMENBYUM7QUFHRCx3REF1R0M7QUFNRCw0REFPQztBQU1ELDBFQTZGQztBQW9DRCxrQ0FRQztBQUdELG9FQWtFQztBQUdELDBEQVdDO0FBR0Qsb0VBZUM7QUF1QkQsa0VBc0RDO0FBeUNELDhEQWdEQztBQXI0QkQsaUZBQWlGO0FBQzFFLEtBQUssVUFBVSxvQkFBb0IsQ0FDeEMsSUFBWSxFQUNaLElBQVksRUFDWixLQUFjLEVBQ2QsWUFBcUI7O0lBRXJCLE1BQU0sQ0FBQyxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztJQUM5QixNQUFNLENBQUMsR0FBRyxDQUFDLENBQUMsS0FBSyxDQUFDLG1EQUFtRCxDQUFDLENBQUM7SUFDdkUsSUFBSSxDQUFDLEVBQUUsQ0FBQztRQUNOLE1BQU0sQ0FBQyxFQUFFLElBQUksRUFBRSxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUM7UUFDekIsSUFBSSxPQUFPLEdBQXdDLEVBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQztRQUN4RSxJQUFJLENBQUM7WUFDSCxNQUFNLFFBQVEsR0FBRyxNQUFNLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLE9BQU8sRUFBRSxZQUFZLEVBQUUsSUFBSSxDQUFRLENBQUM7WUFDbEYsSUFBSSxRQUFRLElBQUksUUFBUSxDQUFDLElBQUksQ0FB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Q3hFLENBQUM7UUFDRCxHQUFHLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQyxXQUFXLENBQUMsQ0FBQztJQUNuQyxDQUFDLENBQUMsQ0FBQztJQUNILE9BQU8sR0FBRyxDQUFDO0FBQ2IsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogSGVscGVyczogbm9kZS9jb21wb25lbnQgcGF0aHMsIFVVSUQgY2hlY2tzLCBhc3NldCBwYXRoIHJlc29sdXRpb24sIGluc3BlY3RvciBzdW1tYXJpZXMuXG4gKi9cblxuLyoqIE1lcmdlIHBvc2l0aW9uLnggLyBzY2FsZS54IHN0eWxlIHBhdGhzIGludG8gZnVsbCBWZWMzIHNldC1wcm9wZXJ0eSB3cml0ZXMuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gbm9ybWFsaXplU2V0UHJvcGVydHkoXG4gIHV1aWQ6IHN0cmluZyxcbiAgcGF0aDogc3RyaW5nLFxuICB2YWx1ZTogdW5rbm93bixcbiAgZXhwbGljaXRUeXBlPzogc3RyaW5nXG4pOiBQcm9taXNlPHsgcGF0aDogc3RyaW5nOyBkdW1wOiB7IHR5cGU6IHN0cmluZzsgdmFsdWU6IHVua25vd24gfTsgcmVjb3JkPzogYm9vbGVhbiB9PiB7XG4gIGNvbnN0IHAgPSBTdHJpbmcocGF0aCkudHJpbSgpO1xuICBjb25zdCBtID0gcC5tYXRjaCgvXihwb3NpdGlvbnxzY2FsZXxyb3RhdGlvbnxldWxlckFuZ2xlcylcXC4oeHx5fHopJC9pKTtcbiAgaWYgKG0pIHtcbiAgICBjb25zdCBbLCBiYXNlLCBheGlzXSA9IG07XG4gICAgbGV0IGN1cnJlbnQ6IHsgeDogbnVtYmVyOyB5OiBudW1iZXI7IHo6IG51bWJlciB9ID0geyB4OiAwLCB5OiAwLCB6OiAwIH07XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IG5vZGVEdW1wID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZVwiLCB1dWlkKSBhcyBhbnk7XG4gICAgICBpZiAobm9kZUR1bXAgJiYgbm9kZUR1bXBbYmFzZV0gJiYgbm9kZUR1bXBbYmFzZV0udmFsdWUgJiYgdHlwZW9mIG5vZGVEdW1wW2Jhc2VdLnZhbHVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICAgIGNvbnN0IHYgPSBub2RlRHVtcFtiYXNlXS52YWx1ZTtcbiAgICAgICAgY3VycmVudCA9IHsgeDogTnVtYmVyKHYueCkgfHwgMCwgeTogTnVtYmVyKHYueSkgfHwgMCwgejogTnVtYmVyKHYueikgfHwgMCB9O1xuICAgICAgfVxuICAgIH0gY2F0Y2ggKF8pIHt9XG4gICAgY29uc3QgbnVtID0gTnVtYmVyKHZhbHVlKTtcbiAgICBpZiAoYXhpcy50b0xvd2VyQ2FzZSgpID09PSBcInhcIikgY3VycmVudC54ID0gbnVtO1xuICAgIGVsc2UgaWYgKGF4aXMudG9Mb3dlckNhc2UoKSA9PT0gXCJ5XCIpIGN1cnJlbnQueSA9IG51bTtcbiAgICBlbHNlIGN1cnJlbnQueiA9IG51bTtcbiAgICByZXR1cm4geyBwYXRoOiBiYXNlLCBkdW1wOiB7IHR5cGU6IFwiY2MuVmVjM1wiLCB2YWx1ZTogY3VycmVudCB9LCByZWNvcmQ6IHRydWUgfTtcbiAgfVxuICBpZiAocC50b0xvd2VyQ2FzZSgpID09PSBcImxheWVyXCIpIHtcbiAgICBjb25zdCBsYXllclZhbHVlID0gTWF0aC5mbG9vcihOdW1iZXIodmFsdWUpKSB8fCAwO1xuICAgIHJldHVybiB7IHBhdGg6IFwibGF5ZXJcIiwgZHVtcDogeyB0eXBlOiBcImNjLkludGVnZXJcIiwgdmFsdWU6IGxheWVyVmFsdWUgfSwgcmVjb3JkOiB0cnVlIH07XG4gIH1cbiAgY29uc3QgbTIgPSBwLm1hdGNoKC9eKGNvbnRlbnRTaXplfGFuY2hvclBvaW50KSg/OlxcLih4fHl8d2lkdGh8aGVpZ2h0KSk/JC9pKTtcbiAgaWYgKG0yKSB7XG4gICAgY29uc3QgWywgYmFzZSwgYXhpc10gPSBtMjtcbiAgICBjb25zdCBpc0NvbnRlbnRTaXplID0gYmFzZS50b0xvd2VyQ2FzZSgpID09PSBcImNvbnRlbnRzaXplXCI7XG4gICAgbGV0IGN1cnJlbnQ6IFJlY29yZDxzdHJpbmcsIG51bWJlcj4gPSBpc0NvbnRlbnRTaXplID8geyB3aWR0aDogMTAwLCBoZWlnaHQ6IDEwMCB9IDogeyB4OiAwLjUsIHk6IDAuNSB9O1xuICAgIGxldCBjb21wSWR4ID0gMDtcbiAgICB0cnkge1xuICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHV1aWQpIGFzIGFueTtcbiAgICAgIGlmIChub2RlRHVtcCAmJiBub2RlRHVtcC5fX2NvbXBzX18pIHtcbiAgICAgICAgY29uc3QgY29tcHMgPSBBcnJheS5pc0FycmF5KG5vZGVEdW1wLl9fY29tcHNfXykgPyBub2RlRHVtcC5fX2NvbXBzX18gOiBPYmplY3Qua2V5cyhub2RlRHVtcC5fX2NvbXBzX18pLm1hcCgoazogc3RyaW5nKSA9PiBub2RlRHVtcC5fX2NvbXBzX19ba10pO1xuICAgICAgICBjb25zdCBpZHggPSBjb21wcy5maW5kSW5kZXgoKGM6IGFueSkgPT4gZ2V0Q29tcFR5cGUoYykuaW5jbHVkZXMoXCJVSVRyYW5zZm9ybVwiKSk7XG4gICAgICAgIGlmIChpZHggPj0gMCkgY29tcElkeCA9IGlkeDtcbiAgICAgICAgY29uc3QgdmFsT2JqID0gY29tcHNbY29tcElkeF0/Ll9fdmFsdWVfXyA/PyBjb21wc1tjb21wSWR4XT8udmFsdWU7XG4gICAgICAgIGNvbnN0IHJhdyA9IHZhbE9iaiAmJiB2YWxPYmpbYmFzZV07XG4gICAgICAgIGlmIChyYXcgIT0gbnVsbCAmJiB0eXBlb2YgcmF3ID09PSBcIm9iamVjdFwiICYmICFBcnJheS5pc0FycmF5KHJhdykpIHtcbiAgICAgICAgICBjb25zdCB2ID0gKHJhdyBhcyBhbnkpLnZhbHVlICE9IG51bGwgPyAocmF3IGFzIGFueSkudmFsdWUgOiByYXc7XG4gICAgICAgICAgaWYgKGlzQ29udGVudFNpemUgJiYgKFwid2lkdGhcIiBpbiB2IHx8IFwiaGVpZ2h0XCIgaW4gdikpIGN1cnJlbnQgPSB7IHdpZHRoOiBOdW1iZXIoKHYgYXMgYW55KS53aWR0aCkgfHwgMTAwLCBoZWlnaHQ6IE51bWJlcigodiBhcyBhbnkpLmhlaWdodCkgfHwgMTAwIH07XG4gICAgICAgICAgZWxzZSBpZiAoIWlzQ29udGVudFNpemUgJiYgKFwieFwiIGluIHYgfHwgXCJ5XCIgaW4gdikpIGN1cnJlbnQgPSB7IHg6IE51bWJlcigodiBhcyBhbnkpLngpID8/IDAuNSwgeTogTnVtYmVyKCh2IGFzIGFueSkueSkgPz8gMC41IH07XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9IGNhdGNoIChfKSB7fVxuICAgIGlmIChheGlzKSB7XG4gICAgICBjb25zdCBudW0gPSBOdW1iZXIodmFsdWUpO1xuICAgICAgY29uc3QgYSA9IGF4aXMudG9Mb3dlckNhc2UoKTtcbiAgICAgIGlmIChpc0NvbnRlbnRTaXplKSB7XG4gICAgICAgIGlmIChhID09PSBcIndpZHRoXCIpIGN1cnJlbnQud2lkdGggPSBudW07XG4gICAgICAgIGVsc2UgaWYgKGEgPT09IFwiaGVpZ2h0XCIpIGN1cnJlbnQuaGVpZ2h0ID0gbnVtO1xuICAgICAgICBlbHNlIGlmIChhID09PSBcInhcIikgY3VycmVudC53aWR0aCA9IG51bTtcbiAgICAgICAgZWxzZSBpZiAoYSA9PT0gXCJ5XCIpIGN1cnJlbnQuaGVpZ2h0ID0gbnVtO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgaWYgKGEgPT09IFwieFwiKSBjdXJyZW50LnggPSBudW07XG4gICAgICAgIGVsc2UgaWYgKGEgPT09IFwieVwiKSBjdXJyZW50LnkgPSBudW07XG4gICAgICB9XG4gICAgfSBlbHNlIGlmICh0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgdmFsdWUgIT09IG51bGwgJiYgIUFycmF5LmlzQXJyYXkodmFsdWUpKSB7XG4gICAgICBjb25zdCB2ID0gdmFsdWUgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gICAgICBpZiAoaXNDb250ZW50U2l6ZSkge1xuICAgICAgICBpZiAodi53aWR0aCAhPT0gdW5kZWZpbmVkKSBjdXJyZW50LndpZHRoID0gTnVtYmVyKHYud2lkdGgpIHx8IDEwMDtcbiAgICAgICAgaWYgKHYuaGVpZ2h0ICE9PSB1bmRlZmluZWQpIGN1cnJlbnQuaGVpZ2h0ID0gTnVtYmVyKHYuaGVpZ2h0KSB8fCAxMDA7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBpZiAodi54ICE9PSB1bmRlZmluZWQpIGN1cnJlbnQueCA9IE51bWJlcih2LngpID8/IDAuNTtcbiAgICAgICAgaWYgKHYueSAhPT0gdW5kZWZpbmVkKSBjdXJyZW50LnkgPSBOdW1iZXIodi55KSA/PyAwLjU7XG4gICAgICB9XG4gICAgfVxuICAgIGNvbnN0IHR5cGUgPSBpc0NvbnRlbnRTaXplID8gXCJjYy5TaXplXCIgOiBcImNjLlZlYzJcIjtcbiAgICByZXR1cm4geyBwYXRoOiBgY29tcG9uZW50cy8ke2NvbXBJZHh9L19fdmFsdWVfXy8ke2Jhc2V9YCwgZHVtcDogeyB0eXBlLCB2YWx1ZTogY3VycmVudCB9LCByZWNvcmQ6IHRydWUgfTtcbiAgfVxuICBjb25zdCB0eXBlID0gZXhwbGljaXRUeXBlIHx8ICh0eXBlb2YgdmFsdWUgYXMgc3RyaW5nKTtcbiAgY29uc3QgY29jb3NUeXBlID0gdHlwZSA9PT0gXCJudW1iZXJcIiA/IFwiY2MuRmxvYXRcIiA6IHR5cGUgPT09IFwiYm9vbGVhblwiID8gXCJjYy5Cb29sZWFuXCIgOiB0eXBlID09PSBcInN0cmluZ1wiID8gXCJjYy5TdHJpbmdcIiA6IHR5cGUgPT09IFwiaW50ZWdlclwiID8gXCJjYy5JbnRlZ2VyXCIgOiB0eXBlO1xuICByZXR1cm4geyBwYXRoOiBwLCBkdW1wOiB7IHR5cGU6IGNvY29zVHlwZSwgdmFsdWUgfSwgcmVjb3JkOiB0cnVlIH07XG59XG5cbi8qKiBGbGF0dGVuIG5lc3RlZCBvYmplY3RzIHRvIGxlYWYgcGF0aCAtPiB2YWx1ZSBmb3Igc2V0X3Byb2plY3RfY29uZmlnLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGZsYXR0ZW5Db25maWdWYWx1ZShwYXRoUHJlZml4OiBzdHJpbmcsIHZhbHVlOiB1bmtub3duKTogQXJyYXk8eyBwYXRoOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duIH0+IHtcbiAgaWYgKHZhbHVlID09PSBudWxsIHx8IHR5cGVvZiB2YWx1ZSAhPT0gXCJvYmplY3RcIiB8fCBBcnJheS5pc0FycmF5KHZhbHVlKSkge1xuICAgIHJldHVybiBbeyBwYXRoOiBwYXRoUHJlZml4LCB2YWx1ZSB9XTtcbiAgfVxuICBjb25zdCBvdXQ6IEFycmF5PHsgcGF0aDogc3RyaW5nOyB2YWx1ZTogdW5rbm93biB9PiA9IFtdO1xuICBmb3IgKGNvbnN0IGtleSBvZiBPYmplY3Qua2V5cyh2YWx1ZSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikpIHtcbiAgICBjb25zdCB2ID0gKHZhbHVlIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KVtrZXldO1xuICAgIGNvbnN0IHN1YlBhdGggPSBwYXRoUHJlZml4ID8gYCR7cGF0aFByZWZpeH0uJHtrZXl9YCA6IGtleTtcbiAgICBpZiAodiAhPT0gbnVsbCAmJiB0eXBlb2YgdiA9PT0gXCJvYmplY3RcIiAmJiAhQXJyYXkuaXNBcnJheSh2KSAmJiAodiBhcyBvYmplY3QpLmNvbnN0cnVjdG9yID09PSBPYmplY3QpIHtcbiAgICAgIG91dC5wdXNoKC4uLmZsYXR0ZW5Db25maWdWYWx1ZShzdWJQYXRoLCB2KSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIG91dC5wdXNoKHsgcGF0aDogc3ViUGF0aCwgdmFsdWU6IHYgfSk7XG4gICAgfVxuICB9XG4gIHJldHVybiBvdXQ7XG59XG5cbi8qKiBBZnRlciBzZXQtcHJvcGVydHksIG5vdGlmeSBzY2VuZTsgc25hcHNob3QgaXMgZG9uZSBpbiBzYXZlX3Byb2plY3QsIG5vdCBoZXJlLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG5vdGlmeVNjZW5lTm9kZUNoYW5nZWQobm9kZVV1aWQ6IHN0cmluZyk6IHZvaWQge1xuICB0cnkge1xuICAgIEVkaXRvci5NZXNzYWdlLmJyb2FkY2FzdChcInNjZW5lOm5vdGlmeS1ub2RlLWNoYW5nZWRcIiwgbm9kZVV1aWQpO1xuICB9IGNhdGNoIChfKSB7fVxuICB0cnkge1xuICAgIEVkaXRvci5NZXNzYWdlLmJyb2FkY2FzdChcInNjZW5lOmNvbXBvbmVudC1jaGFuZ2VkXCIsIG5vZGVVdWlkKTtcbiAgfSBjYXRjaCAoXykge31cbn1cblxuLyoqIFRydWUgaWYgc3RyaW5nIGlzIHZhbGlkIENvY29zIGFzc2V0L25vZGUgdXVpZDsgZW1wdHkgc3RyaW5nIGNsZWFycyByZWZzLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGlzVmFsaWRVdWlkKHM6IHN0cmluZyk6IGJvb2xlYW4ge1xuICBpZiAodHlwZW9mIHMgIT09IFwic3RyaW5nXCIpIHJldHVybiBmYWxzZTtcbiAgY29uc3QgdCA9IHMudHJpbSgpO1xuICBpZiAodC5sZW5ndGggPT09IDApIHJldHVybiB0cnVlO1xuICBpZiAodC5sZW5ndGggPCAxMCkgcmV0dXJuIGZhbHNlO1xuICBpZiAoL15bMC05YS1mQS1GLV17MzIsMzZ9JC8udGVzdCh0KSkgcmV0dXJuIHRydWU7XG4gIGlmICgvXlswLTlhLXpBLVorLz1cXC1fQF0rJC8udGVzdCh0KSAmJiB0Lmxlbmd0aCA8PSAxMjgpIHJldHVybiB0cnVlO1xuICByZXR1cm4gZmFsc2U7XG59XG5cbi8qKlxuICogTm9ybWFsaXplIGEgcHJvamVjdC1yZWxhdGl2ZSBhc3NldCBwYXRoIHRvIGEgQ29jb3MgYXNzZXQtZGIgVVJMIChgZGI6Ly9hc3NldHMvLi4uYCkuXG4gKiBBY2NlcHRzIGBkYjovLy4uLmAsIGBhc3NldHMvZm9vYCwgb3IgYGZvb2AgKHRyZWF0ZWQgYXMgdW5kZXIgYGFzc2V0cy9gKS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHRvQXNzZXREYlVybChwYXRoOiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCBwID0gcGF0aC50cmltKCkucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gIGlmICghcCkgcmV0dXJuIHA7XG4gIGlmIChwLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSkgcmV0dXJuIHA7XG4gIGNvbnN0IG5vTGVhZGluZyA9IHAucmVwbGFjZSgvXlxcLysvLCBcIlwiKTtcbiAgaWYgKG5vTGVhZGluZy5zdGFydHNXaXRoKFwiYXNzZXRzL1wiKSkgcmV0dXJuIGBkYjovLyR7bm9MZWFkaW5nfWA7XG4gIHJldHVybiBgZGI6Ly9hc3NldHMvJHtub0xlYWRpbmd9YDtcbn1cblxuLyoqIElmIGBzYCBsb29rcyBsaWtlIGEgZmlsZXN5c3RlbSBwYXRoLCBub3JtYWxpemUgd2l0aCBgdG9Bc3NldERiVXJsYDsgb3RoZXJ3aXNlIHJldHVybiB0cmltbWVkIChlLmcuIHV1aWQpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHRvQXNzZXREYlVybElmUGF0aExpa2Uoczogc3RyaW5nKTogc3RyaW5nIHtcbiAgY29uc3QgdCA9IHMudHJpbSgpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpO1xuICBpZiAoIXQgfHwgdC5zdGFydHNXaXRoKFwiZGI6Ly9cIikpIHJldHVybiB0IHx8IHMudHJpbSgpO1xuICBpZiAodC5pbmNsdWRlcyhcIi9cIikgfHwgL15hc3NldHNcXC8vaS50ZXN0KHQpKSByZXR1cm4gdG9Bc3NldERiVXJsKHQpO1xuICByZXR1cm4gdDtcbn1cblxuLyoqIEZpbmQgcmVzb3VyY2UgcHJvcGVydHkgYnkgbmFtZSBhY3Jvc3MgYWxsIGNvbXBvbmVudHMgd2hlbiBjb21wb25lbnQgaXMgb21pdHRlZC4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZXNvbHZlQ29tcG9uZW50UHJvcGVydHlQYXRoQnlQcm9wZXJ0eU9ubHkoXG4gIG5vZGVEdW1wOiBhbnksXG4gIHByb3BlcnR5OiBzdHJpbmdcbik6IHsgaW5kZXg6IG51bWJlcjsgcGF0aFNsYXNoOiBzdHJpbmc7IHBhdGhEb3Q6IHN0cmluZzsgcGF0aERvdERpcmVjdDogc3RyaW5nOyBkdW1wVHlwZT86IHN0cmluZzsgaXNBc3NldD86IGJvb2xlYW4gfSB8IG51bGwge1xuICBsZXQgY29tcHMgPSBub2RlRHVtcCAmJiBub2RlRHVtcC5fX2NvbXBzX187XG4gIGlmICghY29tcHMpIHJldHVybiBudWxsO1xuICBpZiAoIUFycmF5LmlzQXJyYXkoY29tcHMpKSB7XG4gICAgY29uc3Qga2V5cyA9IE9iamVjdC5rZXlzKGNvbXBzKS5maWx0ZXIoKGspID0+IC9eXFxkKyQvLnRlc3QoaykpLm1hcCgoaykgPT4gcGFyc2VJbnQoaywgMTApKS5zb3J0KChhLCBiKSA9PiBhIC0gYik7XG4gICAgY29tcHMgPSBrZXlzLm1hcCgoaykgPT4gKGNvbXBzIGFzIGFueSlba10pO1xuICB9XG4gIGNvbnN0IHByb3BMID0gU3RyaW5nKHByb3BlcnR5KS50b0xvd2VyQ2FzZSgpO1xuICBmb3IgKGxldCBpID0gMDsgaSA8IGNvbXBzLmxlbmd0aDsgaSsrKSB7XG4gICAgY29uc3QgY29tcCA9IGNvbXBzW2ldO1xuICAgIGNvbnN0IHZhbHVlT2JqID0gY29tcCAmJiAoY29tcC5fX3ZhbHVlX18gIT09IHVuZGVmaW5lZCA/IGNvbXAuX192YWx1ZV9fIDogY29tcC52YWx1ZSk7XG4gICAgaWYgKCF2YWx1ZU9iaiB8fCB0eXBlb2YgdmFsdWVPYmogIT09IFwib2JqZWN0XCIpIGNvbnRpbnVlO1xuICAgIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKHZhbHVlT2JqKSkge1xuICAgICAgaWYgKGtleS5zdGFydHNXaXRoKFwiX19cIikpIGNvbnRpbnVlO1xuICAgICAgY29uc3QgcHJvcCA9IHZhbHVlT2JqW2tleV07XG4gICAgICBjb25zdCBpc0Fzc2V0TGlrZSA9IHByb3AgJiYgdHlwZW9mIHByb3AgPT09IFwib2JqZWN0XCIgJiYgKHByb3AuX191dWlkX18gIT0gbnVsbCB8fCBwcm9wLnR5cGUgPT09IFwiY2MuQXNzZXRcIiB8fCAvU3ByaXRlRnJhbWV8VGV4dHVyZXxBc3NldC8udGVzdChTdHJpbmcocHJvcC50eXBlKSkpO1xuICAgICAgaWYgKCFpc0Fzc2V0TGlrZSkgY29udGludWU7XG4gICAgICBjb25zdCBrZXlMID0ga2V5LnRvTG93ZXJDYXNlKCk7XG4gICAgICBpZiAoa2V5TCA9PT0gcHJvcEwgfHwga2V5TC5pbmNsdWRlcyhwcm9wTCkgfHwgcHJvcEwuaW5jbHVkZXMoa2V5TCkpIHtcbiAgICAgICAgY29uc3QgcCA9IHByb3AgYXMgYW55O1xuICAgICAgICBsZXQgZHVtcFR5cGUgPSBwICYmIHAudHlwZSA/IFN0cmluZyhwLnR5cGUpIDogXCJjYy5Bc3NldFwiO1xuICAgICAgICBpZiAoa2V5LnRvTG93ZXJDYXNlKCkgPT09IFwic3ByaXRlZnJhbWVcIikgZHVtcFR5cGUgPSBcImNjLlNwcml0ZUZyYW1lXCI7XG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgaW5kZXg6IGksXG4gICAgICAgICAgcGF0aFNsYXNoOiBgY29tcG9uZW50cy8ke2l9L19fdmFsdWVfXy8ke2tleX1gLFxuICAgICAgICAgIHBhdGhEb3Q6IGBfX2NvbXBzX18uJHtpfS52YWx1ZS4ke2tleX1gLFxuICAgICAgICAgIHBhdGhEb3REaXJlY3Q6IGBfX2NvbXBzX18uJHtpfS4ke2tleX1gLFxuICAgICAgICAgIGR1bXBUeXBlLFxuICAgICAgICAgIGlzQXNzZXQ6IHRydWVcbiAgICAgICAgfTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgcmV0dXJuIG51bGw7XG59XG5cbi8qKiBSZWFkIHNlcmlhbGl6ZWQgSVByb3BlcnR5IGAudmFsdWVgIGlmIHByZXNlbnQ7IG90aGVyd2lzZSByZXR1cm4gdGhlIG5vZGUgYXMtaXMuICovXG5leHBvcnQgZnVuY3Rpb24gcmVhZFByb3BEdW1wKHA6IHVua25vd24pOiB1bmtub3duIHtcbiAgaWYgKHAgIT0gbnVsbCAmJiB0eXBlb2YgcCA9PT0gXCJvYmplY3RcIiAmJiBcInZhbHVlXCIgaW4gKHAgYXMgb2JqZWN0KSkgcmV0dXJuIChwIGFzIHsgdmFsdWU6IHVua25vd24gfSkudmFsdWU7XG4gIHJldHVybiBwO1xufVxuXG4vKiogUmVhZC1vbmx5OiBwcm9qZWN0IHBhdGgsIGVkaXRvciB2ZXJzaW9uLCBzY2VuZSBkaXJ0eS9yb290LCBoaWVyYXJjaHkgc2VsZWN0aW9uLiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHF1ZXJ5RWRpdG9yQ29udGV4dE1jcChtY3BCcmlkZ2VWZXJzaW9uOiBzdHJpbmcpOiBQcm9taXNlPHtcbiAgcHJvamVjdDogeyBwYXRoOiBzdHJpbmc7IG5hbWU6IHN0cmluZzsgdXVpZDogc3RyaW5nOyB0bXBEaXI6IHN0cmluZyB9O1xuICBlZGl0b3I6IHsgdmVyc2lvbjogc3RyaW5nOyBtY3BCcmlkZ2VWZXJzaW9uOiBzdHJpbmcgfTtcbiAgc2NlbmU6IHsgZGlydHk6IGJvb2xlYW47IHJvb3ROb2RlVXVpZD86IHN0cmluZzsgcm9vdE5hbWU/OiBzdHJpbmcgfTtcbiAgc2VsZWN0aW9uOiB7IG5vZGVVdWlkczogc3RyaW5nW10gfTtcbn0+IHtcbiAgY29uc3QgcHJvamVjdCA9IHtcbiAgICBwYXRoOiBFZGl0b3IuUHJvamVjdC5wYXRoLFxuICAgIG5hbWU6IEVkaXRvci5Qcm9qZWN0Lm5hbWUsXG4gICAgdXVpZDogRWRpdG9yLlByb2plY3QudXVpZCxcbiAgICB0bXBEaXI6IEVkaXRvci5Qcm9qZWN0LnRtcERpcixcbiAgfTtcbiAgY29uc3QgZWRpdG9yID0geyB2ZXJzaW9uOiBFZGl0b3IuQXBwLnZlcnNpb24sIG1jcEJyaWRnZVZlcnNpb24gfTtcbiAgbGV0IGRpcnR5ID0gZmFsc2U7XG4gIHRyeSB7XG4gICAgZGlydHkgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktZGlydHlcIikpID09PSB0cnVlO1xuICB9IGNhdGNoIChfKSB7fVxuICBsZXQgcm9vdE5vZGVVdWlkOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIGxldCByb290TmFtZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICB0cnkge1xuICAgIGNvbnN0IHRyZWUgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcInNjZW5lXCIsIFwicXVlcnktbm9kZS10cmVlXCIpKSBhcyB1bmtub3duO1xuICAgIGlmICh0cmVlICYmIHR5cGVvZiB0cmVlID09PSBcIm9iamVjdFwiKSB7XG4gICAgICBjb25zdCB0ID0gdHJlZSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcbiAgICAgIGNvbnN0IHUgPSByZWFkUHJvcER1bXAodC51dWlkKTtcbiAgICAgIGNvbnN0IG4gPSByZWFkUHJvcER1bXAodC5uYW1lKTtcbiAgICAgIGlmICh0eXBlb2YgdSA9PT0gXCJzdHJpbmdcIikgcm9vdE5vZGVVdWlkID0gdTtcbiAgICAgIGlmICh0eXBlb2YgbiA9PT0gXCJzdHJpbmdcIikgcm9vdE5hbWUgPSBuO1xuICAgIH1cbiAgfSBjYXRjaCAoXykge31cbiAgbGV0IG5vZGVVdWlkczogc3RyaW5nW10gPSBbXTtcbiAgdHJ5IHtcbiAgICBub2RlVXVpZHMgPSBFZGl0b3IuU2VsZWN0aW9uLmdldFNlbGVjdGVkKFwibm9kZVwiKSB8fCBbXTtcbiAgfSBjYXRjaCAoXykge31cbiAgcmV0dXJuIHtcbiAgICBwcm9qZWN0LFxuICAgIGVkaXRvcixcbiAgICBzY2VuZTogeyBkaXJ0eSwgcm9vdE5vZGVVdWlkLCByb290TmFtZSB9LFxuICAgIHNlbGVjdGlvbjogeyBub2RlVXVpZHMgfSxcbiAgfTtcbn1cblxuZXhwb3J0IHR5cGUgQXNzZXRMb2NhdGlvblJlc3VsdCA9IHtcbiAgdXVpZDogc3RyaW5nO1xuICB1cmw6IHN0cmluZyB8IG51bGw7XG4gIGZzUGF0aDogc3RyaW5nIHwgbnVsbDtcbiAgZGlzcGxheU5hbWU/OiBzdHJpbmc7XG4gIHR5cGU/OiBzdHJpbmc7XG59O1xuXG4vKipcbiAqIFJlYWQtb25seSB1dWlkIOKGlCBkYiB1cmwg4oaUIGZpbGVzeXN0ZW0gcGF0aCB2aWEgYXNzZXQtZGIgKGZvciBhdXRvbWF0aW9uOyBub3QgZm9yIHNldF9jb21wb25lbnRfcHJvcGVydHkpLlxuICogUGFzcyBleGFjdGx5IG9uZSBvZiB1dWlkLCB1cmwsIG9yIHBhdGguXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiByZXNvbHZlQXNzZXRMb2NhdGlvbkZvck1jcChwYXlsb2FkOiB7XG4gIHV1aWQ/OiBzdHJpbmc7XG4gIHVybD86IHN0cmluZztcbiAgcGF0aD86IHN0cmluZztcbn0pOiBQcm9taXNlPEFzc2V0TG9jYXRpb25SZXN1bHQ+IHtcbiAgY29uc3QgdXVpZEluID0gcGF5bG9hZC51dWlkICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC51dWlkKS50cmltKCkgOiBcIlwiO1xuICBjb25zdCB1cmxJbiA9IHBheWxvYWQudXJsICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC51cmwpLnRyaW0oKSA6IFwiXCI7XG4gIGNvbnN0IHBhdGhJbiA9IHBheWxvYWQucGF0aCAhPSBudWxsID8gU3RyaW5nKHBheWxvYWQucGF0aCkudHJpbSgpIDogXCJcIjtcbiAgY29uc3QgbiA9IFt1dWlkSW4sIHVybEluLCBwYXRoSW5dLmZpbHRlcihCb29sZWFuKS5sZW5ndGg7XG4gIGlmIChuICE9PSAxKSB0aHJvdyBuZXcgRXJyb3IoXCJQcm92aWRlIGV4YWN0bHkgb25lIG9mIHV1aWQsIHVybCwgb3IgcGF0aFwiKTtcblxuICBsZXQgdXVpZCA9IFwiXCI7XG4gIGlmICh1dWlkSW4pIHtcbiAgICB1dWlkID0gcGFyc2VBbmRWYWxpZGF0ZVV1aWQodXVpZEluLCBcInV1aWRcIik7XG4gIH0gZWxzZSBpZiAodXJsSW4pIHtcbiAgICBjb25zdCBkYlVybCA9IHVybEluLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSA/IHVybEluIDogdG9Bc3NldERiVXJsKHVybEluKTtcbiAgICBjb25zdCByZXNvbHZlZCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11dWlkXCIsIGRiVXJsKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgICBpZiAoIXJlc29sdmVkKSB0aHJvdyBuZXcgRXJyb3IoYENvdWxkIG5vdCByZXNvbHZlIHV1aWQgZnJvbSB1cmw6ICR7dXJsSW59YCk7XG4gICAgdXVpZCA9IFN0cmluZyhyZXNvbHZlZCkudHJpbSgpO1xuICB9IGVsc2Uge1xuICAgIGNvbnN0IGRiVXJsID0gdG9Bc3NldERiVXJsSWZQYXRoTGlrZShwYXRoSW4pO1xuICAgIGxldCByZXNvbHZlZCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11dWlkXCIsIGRiVXJsKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgICBpZiAoIXJlc29sdmVkKSByZXNvbHZlZCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11dWlkXCIsIHBhdGhJbikpIGFzIHN0cmluZyB8IG51bGw7XG4gICAgaWYgKCFyZXNvbHZlZCkgdGhyb3cgbmV3IEVycm9yKGBDb3VsZCBub3QgcmVzb2x2ZSB1dWlkIGZyb20gcGF0aDogJHtwYXRoSW59YCk7XG4gICAgdXVpZCA9IFN0cmluZyhyZXNvbHZlZCkudHJpbSgpO1xuICB9XG5cbiAgbGV0IHVybDogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIGxldCBmc1BhdGg6IHN0cmluZyB8IG51bGwgPSBudWxsO1xuICB0cnkge1xuICAgIHVybCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS11cmxcIiwgdXVpZCkpIGFzIHN0cmluZyB8IG51bGw7XG4gIH0gY2F0Y2ggKF8pIHtcbiAgICB1cmwgPSBudWxsO1xuICB9XG4gIHRyeSB7XG4gICAgZnNQYXRoID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LXBhdGhcIiwgdXVpZCkpIGFzIHN0cmluZyB8IG51bGw7XG4gIH0gY2F0Y2ggKF8pIHtcbiAgICBmc1BhdGggPSBudWxsO1xuICB9XG4gIGxldCBkaXNwbGF5TmFtZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICBsZXQgdHlwZTogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICB0cnkge1xuICAgIGNvbnN0IGluZm8gPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtaW5mb1wiLCB1dWlkKSkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfCBudWxsO1xuICAgIGlmIChpbmZvKSB7XG4gICAgICB0eXBlID0gaW5mby50eXBlICE9IG51bGwgPyBTdHJpbmcoaW5mby50eXBlKSA6IHVuZGVmaW5lZDtcbiAgICAgIGNvbnN0IHAgPSBpbmZvLnBhdGggIT0gbnVsbCA/IFN0cmluZyhpbmZvLnBhdGgpIDogaW5mby51cmwgIT0gbnVsbCA/IFN0cmluZyhpbmZvLnVybCkgOiBcIlwiO1xuICAgICAgZGlzcGxheU5hbWUgPVxuICAgICAgICBpbmZvLmRpc3BsYXlOYW1lICE9IG51bGxcbiAgICAgICAgICA/IFN0cmluZyhpbmZvLmRpc3BsYXlOYW1lKVxuICAgICAgICAgIDogcFxuICAgICAgICAgICAgPyBwLnJlcGxhY2UoL14uKlsvXFxcXF0vLCBcIlwiKVxuICAgICAgICAgICAgOiB1bmRlZmluZWQ7XG4gICAgfVxuICB9IGNhdGNoIChfKSB7fVxuICByZXR1cm4geyB1dWlkLCB1cmwsIGZzUGF0aCwgZGlzcGxheU5hbWUsIHR5cGUgfTtcbn1cblxuLyoqIFBhcnNlIHV1aWQgZnJvbSBzdHJpbmcgb3IgeyB1dWlkIH0gLyB7IF9fdXVpZF9fIH07IHRocm93cyBpZiBpbnZhbGlkLiBFbXB0eSBjbGVhcnMgcmVmLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHBhcnNlQW5kVmFsaWRhdGVVdWlkKHZhbHVlOiB1bmtub3duLCBmaWVsZE5hbWU6IHN0cmluZyk6IHN0cmluZyB7XG4gIGxldCB1dWlkOiBzdHJpbmc7XG4gIGlmICh2YWx1ZSAhPSBudWxsICYmIHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiAoXCJfX3V1aWRfX1wiIGluIHZhbHVlIHx8IFwidXVpZFwiIGluIHZhbHVlKSkge1xuICAgIHV1aWQgPSBTdHJpbmcoKHZhbHVlIGFzIGFueSkudXVpZCA/PyAodmFsdWUgYXMgYW55KS5fX3V1aWRfXykudHJpbSgpO1xuICB9IGVsc2UgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJzdHJpbmdcIikge1xuICAgIHV1aWQgPSB2YWx1ZS50cmltKCk7XG4gIH0gZWxzZSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKGAke2ZpZWxkTmFtZX0gbXVzdCBiZSB1dWlkIHN0cmluZyBvciBvYmplY3QgeyB1dWlkIH0gLyB7IF9fdXVpZF9fIH1gKTtcbiAgfVxuICBpZiAoIWlzVmFsaWRVdWlkKHV1aWQpKSB0aHJvdyBuZXcgRXJyb3IoYCR7ZmllbGROYW1lfTogaW52YWxpZCBDb2NvcyB1dWlkIChvciBlbXB0eSB0byBjbGVhciksIGxlbmd0aD0ke3V1aWQubGVuZ3RofWApO1xuICByZXR1cm4gdXVpZDtcbn1cblxuLyoqXG4gKiBSZXNvbHZlIG1haW4gYXNzZXQgdXVpZCB0byBTcHJpdGVGcmFtZSBzdWItYXNzZXQgdXVpZCBmb3Igc2V0LXByb3BlcnR5LlxuICogUGFzcy10aHJvdWdoIGlmIGFscmVhZHkgY29udGFpbnMgQDsgZWxzZSBzdWJBc3NldHMgZnJvbSBhc3NldC1kYiBvciBAZjk5NDEgZm9yIGltYWdlcy5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVTcHJpdGVGcmFtZVV1aWQobWFpbk9yU3ViVXVpZDogc3RyaW5nKTogUHJvbWlzZTxzdHJpbmc+IHtcbiAgY29uc3QgcyA9IFN0cmluZyhtYWluT3JTdWJVdWlkKS50cmltKCk7XG4gIGlmICghcykgdGhyb3cgbmV3IEVycm9yKFwiYXNzZXQgdXVpZCBpcyBlbXB0eVwiKTtcbiAgaWYgKHMuaW5jbHVkZXMoXCJAXCIpKSByZXR1cm4gcztcbiAgbGV0IGluZm86IGFueSA9IG51bGw7XG4gIHRyeSB7XG4gICAgaW5mbyA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0LWluZm9cIiwgcyk7XG4gIH0gY2F0Y2ggKF8pIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoYGFzc2V0IG1pc3Npbmcgb3IgaW5hY2Nlc3NpYmxlOiAke3N9YCk7XG4gIH1cbiAgaWYgKCFpbmZvIHx8IChpbmZvLnV1aWQgPT0gbnVsbCAmJiBpbmZvLl9fdXVpZF9fID09IG51bGwpKSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKGBhc3NldCBub3QgZm91bmQ6ICR7c31gKTtcbiAgfVxuICBjb25zdCBtYWluVXVpZCA9IFN0cmluZyhpbmZvLnV1aWQgPz8gaW5mby5fX3V1aWRfXykudHJpbSgpO1xuICBjb25zdCB0YXJnZXRUeXBlID0gXCJjYy5zcHJpdGVmcmFtZVwiO1xuICBpZiAoaW5mby5zdWJBc3NldHMgJiYgdHlwZW9mIGluZm8uc3ViQXNzZXRzID09PSBcIm9iamVjdFwiKSB7XG4gICAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXMoaW5mby5zdWJBc3NldHMpKSB7XG4gICAgICBjb25zdCBzdWIgPSBpbmZvLnN1YkFzc2V0c1trZXldO1xuICAgICAgaWYgKHN1YiAmJiBzdWIudHlwZSAmJiBTdHJpbmcoc3ViLnR5cGUpLnRvTG93ZXJDYXNlKCkgPT09IHRhcmdldFR5cGUpIHtcbiAgICAgICAgcmV0dXJuIFN0cmluZyhzdWIudXVpZCA/PyBzdWIuX191dWlkX18pLnRyaW0oKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgY29uc3QgdHlwZVN0ciA9IGluZm8udHlwZSA/IFN0cmluZyhpbmZvLnR5cGUpLnRvTG93ZXJDYXNlKCkgOiBcIlwiO1xuICBpZiAodHlwZVN0ci5pbmNsdWRlcyhcImltYWdlXCIpKSByZXR1cm4gbWFpblV1aWQgKyBcIkBmOTk0MVwiO1xuICB0aHJvdyBuZXcgRXJyb3IoYGFzc2V0IGlzIG5vdCBhbiBpbWFnZTsgY2Fubm90IHVzZSBhcyBTcHJpdGVGcmFtZTogJHtzfWApO1xufVxuXG4vKiogcXVlcnktYXNzZXRzIG9wdGlvbnMgZnJvbSBkdW1wIHR5cGUgKHRleHR1cmVzLCBwcmVmYWJzLCDigKYpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGdldEFzc2V0UXVlcnlPcHRpb25zQnlEdW1wVHlwZShkdW1wVHlwZTogc3RyaW5nKTogeyBleHRuYW1lPzogc3RyaW5nW107IGNjVHlwZT86IHN0cmluZ1tdIH0ge1xuICBjb25zdCB0ID0gU3RyaW5nKGR1bXBUeXBlKS50b0xvd2VyQ2FzZSgpO1xuICBpZiAodC5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpIHx8IHQgPT09IFwiY2Muc3ByaXRlZnJhbWVcIikgcmV0dXJuIHsgZXh0bmFtZTogW1wiLnBuZ1wiLCBcIi5qcGdcIiwgXCIuanBlZ1wiLCBcIi53ZWJwXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwidGV4dHVyZVwiKSB8fCB0LmluY2x1ZGVzKFwiaW1hZ2Vhc3NldFwiKSkgcmV0dXJuIHsgZXh0bmFtZTogW1wiLnBuZ1wiLCBcIi5qcGdcIiwgXCIuanBlZ1wiLCBcIi53ZWJwXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwicHJlZmFiXCIpKSByZXR1cm4geyBleHRuYW1lOiBbXCIucHJlZmFiXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwic2NlbmVcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi5zY2VuZVwiXSB9O1xuICBpZiAodC5pbmNsdWRlcyhcIm1hdGVyaWFsXCIpKSByZXR1cm4geyBleHRuYW1lOiBbXCIubXRsXCIsIFwiLmVmZmVjdFwiXSB9O1xuICBpZiAodC5pbmNsdWRlcyhcInNwcml0ZWF0bGFzXCIpIHx8IHQuaW5jbHVkZXMoXCJhdGxhc1wiKSkgcmV0dXJuIHsgZXh0bmFtZTogW1wiLmF0bGFzXCIsIFwiLmpzb25cIl0gfTtcbiAgaWYgKHQuaW5jbHVkZXMoXCJhdWRpb2NsaXBcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi5tcDNcIiwgXCIud2F2XCIsIFwiLm9nZ1wiXSB9O1xuICBpZiAodC5pbmNsdWRlcyhcImZvbnRcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi50dGZcIiwgXCIub3RmXCJdIH07XG4gIHJldHVybiB7IGV4dG5hbWU6IFtcIi5wbmdcIiwgXCIuanBnXCIsIFwiLnByZWZhYlwiLCBcIi5zY2VuZVwiXSB9O1xufVxuXG4vKiogTWFwIEpTIHZhbHVlcyB0byBDb2NvcyBkdW1wIHR5cGUgc3RyaW5ncyAoY2MuKikgZm9yIHNldC1wcm9wZXJ0eS5cbiAqIHNwcml0ZUZyYW1lIHByb3BlcnR5IG5hbWUgZm9yY2VzIGNjLlNwcml0ZUZyYW1lLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHRvQ29jb3NEdW1wVHlwZSh2YWx1ZTogdW5rbm93biwgZXhpc3RpbmdUeXBlPzogc3RyaW5nLCBwcm9wZXJ0eU5hbWU/OiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCBwcm9wID0gcHJvcGVydHlOYW1lICE9IG51bGwgPyBTdHJpbmcocHJvcGVydHlOYW1lKS50cmltKCkudG9Mb3dlckNhc2UoKSA6IFwiXCI7XG4gIGlmIChwcm9wLmluY2x1ZGVzKFwic3ByaXRlZnJhbWVcIikpIHJldHVybiBcImNjLlNwcml0ZUZyYW1lXCI7XG4gIGlmIChwcm9wID09PSBcImNvbG9yXCIpIHJldHVybiBcImNjLkNvbG9yXCI7XG4gIGlmIChwcm9wLmluY2x1ZGVzKFwic3BhY2luZ1wiKSkgcmV0dXJuIFwiY2MuRmxvYXRcIjtcbiAgaWYgKHByb3AgPT09IFwic3RyaW5nXCIpIHJldHVybiBcImNjLlN0cmluZ1wiO1xuICBpZiAoZXhpc3RpbmdUeXBlICYmIHR5cGVvZiBleGlzdGluZ1R5cGUgPT09IFwic3RyaW5nXCIgJiYgZXhpc3RpbmdUeXBlLnN0YXJ0c1dpdGgoXCJjYy5cIikpIHJldHVybiBleGlzdGluZ1R5cGU7XG4gIGlmICh2YWx1ZSA9PT0gbnVsbCB8fCB2YWx1ZSA9PT0gdW5kZWZpbmVkKSByZXR1cm4gZXhpc3RpbmdUeXBlIHx8IFwiY2MuU3RyaW5nXCI7XG4gIGlmICh0eXBlb2YgdmFsdWUgPT09IFwiYm9vbGVhblwiKSByZXR1cm4gXCJjYy5Cb29sZWFuXCI7XG4gIGlmICh0eXBlb2YgdmFsdWUgPT09IFwibnVtYmVyXCIpIHJldHVybiBOdW1iZXIuaXNJbnRlZ2VyKHZhbHVlKSA/IFwiY2MuSW50ZWdlclwiIDogXCJjYy5GbG9hdFwiO1xuICBpZiAodHlwZW9mIHZhbHVlID09PSBcInN0cmluZ1wiKSByZXR1cm4gXCJjYy5TdHJpbmdcIjtcbiAgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiB2YWx1ZSAhPT0gbnVsbCAmJiBcIl9fdXVpZF9fXCIgaW4gdmFsdWUpIHJldHVybiAoZXhpc3RpbmdUeXBlIGFzIHN0cmluZykgfHwgXCJjYy5Bc3NldFwiO1xuICByZXR1cm4gKGV4aXN0aW5nVHlwZSBhcyBzdHJpbmcpIHx8IFwiY2MuU3RyaW5nXCI7XG59XG5cbi8qKiBSZXNvbHZlIHByb2plY3QgcGF0aCBvciBvcHRpb25zIGxpc3QgaW5kZXggdG8gYXNzZXQgdXVpZC4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiByZXNvbHZlQXNzZXRQYXRoVG9VdWlkKFxuICBwYXRoT3JJbmRleDogc3RyaW5nIHwgbnVtYmVyLFxuICBvcHRzPzogeyBhc3NldFR5cGU/OiBzdHJpbmc7IG9wdGlvbnNMaXN0PzogQXJyYXk8eyB1dWlkPzogc3RyaW5nOyBwYXRoPzogc3RyaW5nOyB1cmw/OiBzdHJpbmcgfT4gfVxuKTogUHJvbWlzZTxzdHJpbmc+IHtcbiAgaWYgKHR5cGVvZiBwYXRoT3JJbmRleCA9PT0gXCJudW1iZXJcIikge1xuICAgIGNvbnN0IGxpc3QgPSBvcHRzPy5vcHRpb25zTGlzdCB8fCBbXTtcbiAgICBjb25zdCBpZHggPSBNYXRoLmZsb29yKHBhdGhPckluZGV4KTtcbiAgICBpZiAoaWR4IDwgMCB8fCBpZHggPj0gbGlzdC5sZW5ndGgpIHRocm93IG5ldyBFcnJvcihgYXNzZXRJbmRleCAke3BhdGhPckluZGV4fSBvdXQgb2YgcmFuZ2UgKCR7bGlzdC5sZW5ndGh9IGl0ZW1zKWApO1xuICAgIGNvbnN0IHUgPSBsaXN0W2lkeF0udXVpZCA/PyAobGlzdFtpZHhdIGFzIGFueSkudmFsdWU/LnV1aWQ7XG4gICAgaWYgKCF1KSB0aHJvdyBuZXcgRXJyb3IoYG9wdGlvbnNbJHtpZHh9XSBoYXMgbm8gdXVpZGApO1xuICAgIGNvbnN0IG1haW5VdWlkID0gU3RyaW5nKHUpLnRyaW0oKTtcbiAgICBpZiAob3B0cz8uYXNzZXRUeXBlICYmIG9wdHMuYXNzZXRUeXBlLnRvTG93ZXJDYXNlKCkuaW5jbHVkZXMoXCJzcHJpdGVmcmFtZVwiKSAmJiAhbWFpblV1aWQuaW5jbHVkZXMoXCJAXCIpKSB7XG4gICAgICByZXR1cm4gbWFpblV1aWQgKyBcIkBmOTk0MVwiO1xuICAgIH1cbiAgICByZXR1cm4gbWFpblV1aWQ7XG4gIH1cbiAgY29uc3QgcGF0aFJhdyA9IFN0cmluZyhwYXRoT3JJbmRleCkudHJpbSgpO1xuICBpZiAoIXBhdGhSYXcpIHRocm93IG5ldyBFcnJvcihcImFzc2V0UGF0aCBpcyBlbXB0eVwiKTtcbiAgY29uc3QgcGF0aCA9IHBhdGhSYXcucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG5cbiAgY29uc3Qgc2VlbiA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICBjb25zdCBjYW5kaWRhdGVzOiBzdHJpbmdbXSA9IFtdO1xuICBjb25zdCBhZGRDYW5kaWRhdGUgPSAoczogc3RyaW5nKSA9PiB7XG4gICAgY29uc3QgdCA9IHMudHJpbSgpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpO1xuICAgIGlmICghdCB8fCBzZWVuLmhhcyh0KSkgcmV0dXJuO1xuICAgIHNlZW4uYWRkKHQpO1xuICAgIGNhbmRpZGF0ZXMucHVzaCh0KTtcbiAgfTtcblxuICBhZGRDYW5kaWRhdGUocGF0aCk7XG4gIGlmIChwYXRoLnN0YXJ0c1dpdGgoXCJkYjovL1wiKSkge1xuICAgIGNvbnN0IHJlc3QgPSBwYXRoLnNsaWNlKFwiZGI6Ly9cIi5sZW5ndGgpLnJlcGxhY2UoL15cXC8rLywgXCJcIik7XG4gICAgYWRkQ2FuZGlkYXRlKHJlc3QpO1xuICAgIGFkZENhbmRpZGF0ZSh0b0Fzc2V0RGJVcmwocmVzdCkpO1xuICB9IGVsc2Uge1xuICAgIGFkZENhbmRpZGF0ZSh0b0Fzc2V0RGJVcmwocGF0aCkpO1xuICAgIGlmICghL15hc3NldHNcXC8vaS50ZXN0KHBhdGgpKSB7XG4gICAgICBhZGRDYW5kaWRhdGUoXCJhc3NldHMvXCIgKyBwYXRoLnJlcGxhY2UoL15cXC8rLywgXCJcIikpO1xuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGJhc2UgPSBwYXRoLnJlcGxhY2UoL15kYjpcXC9cXC9hc3NldHNcXC8/L2ksIFwiXCIpLnJlcGxhY2UoL15hc3NldHNcXC8/L2ksIFwiXCIpO1xuICBpZiAoIS9cXC4ocG5nfGpwZ3xqcGVnfHdlYnB8cHJlZmFifHNjZW5lfG10bHxlZmZlY3R8YXRsYXN8anNvbnx0dGZ8b3RmfG1wM3x3YXZ8b2dnKSQvaS50ZXN0KHBhdGgpKSB7XG4gICAgYWRkQ2FuZGlkYXRlKHBhdGggKyBcIi5wbmdcIik7XG4gICAgYWRkQ2FuZGlkYXRlKGJhc2UgKyBcIi5wbmdcIik7XG4gICAgYWRkQ2FuZGlkYXRlKFwiYXNzZXRzL1wiICsgYmFzZSArIFwiLnBuZ1wiKTtcbiAgICBhZGRDYW5kaWRhdGUoXCJkYjovL2Fzc2V0cy9cIiArIGJhc2UgKyBcIi5wbmdcIik7XG4gICAgYWRkQ2FuZGlkYXRlKHRvQXNzZXREYlVybChiYXNlICsgXCIucG5nXCIpKTtcbiAgfVxuICBmb3IgKGNvbnN0IHAgb2YgY2FuZGlkYXRlcykge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBpbmZvID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtaW5mb1wiLCBwKSBhcyBhbnk7XG4gICAgICBpZiAoaW5mbyAmJiAoaW5mby51dWlkICE9IG51bGwgfHwgaW5mby5fX3V1aWRfXyAhPSBudWxsKSkge1xuICAgICAgICBjb25zdCBtYWluVXVpZCA9IFN0cmluZyhpbmZvLnV1aWQgPz8gaW5mby5fX3V1aWRfXykudHJpbSgpO1xuICAgICAgICAvLyBQaWNrIG1hdGNoaW5nIHN1Yi1hc3NldCAoU3ByaXRlRnJhbWUgLyBUZXh0dXJlMkQpXG4gICAgICAgIGlmIChvcHRzPy5hc3NldFR5cGUpIHtcbiAgICAgICAgICBjb25zdCB0YXJnZXRUeXBlID0gb3B0cy5hc3NldFR5cGUudG9Mb3dlckNhc2UoKTtcbiAgICAgICAgICBpZiAoaW5mby5zdWJBc3NldHMpIHtcbiAgICAgICAgICAgIGZvciAoY29uc3Qgc3ViS2V5IG9mIE9iamVjdC5rZXlzKGluZm8uc3ViQXNzZXRzKSkge1xuICAgICAgICAgICAgICBjb25zdCBzdWJBc3NldCA9IGluZm8uc3ViQXNzZXRzW3N1YktleV07XG4gICAgICAgICAgICAgIGlmIChzdWJBc3NldCAmJiBzdWJBc3NldC50eXBlICYmIHN1YkFzc2V0LnR5cGUudG9Mb3dlckNhc2UoKSA9PT0gdGFyZ2V0VHlwZSkge1xuICAgICAgICAgICAgICAgIHJldHVybiBTdHJpbmcoc3ViQXNzZXQudXVpZCA/PyBzdWJBc3NldC5fX3V1aWRfXykudHJpbSgpO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgfVxuICAgICAgICAgIC8vIEZhbGxiYWNrOiBTcHJpdGVGcmFtZSBvbiBpbWFnZSBtYWluIGFzc2V0IC0+IGFwcGVuZCBAZjk5NDFcbiAgICAgICAgICBpZiAodGFyZ2V0VHlwZS5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpICYmIGluZm8udHlwZSAmJiBpbmZvLnR5cGUudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhcImltYWdlXCIpKSB7XG4gICAgICAgICAgICByZXR1cm4gbWFpblV1aWQgKyBcIkBmOTk0MVwiO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gbWFpblV1aWQ7XG4gICAgICB9XG4gICAgfSBjYXRjaCAoXykge31cbiAgfVxuICB0cnkge1xuICAgIGNvbnN0IGxpc3QgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwgeyBleHRuYW1lOiBbXCIucG5nXCIsIFwiLmpwZ1wiLCBcIi5qcGVnXCIsIFwiLndlYnBcIiwgXCIucHJlZmFiXCIsIFwiLnNjZW5lXCJdIH0pIGFzIGFueVtdO1xuICAgIGlmIChBcnJheS5pc0FycmF5KGxpc3QpICYmIGxpc3QubGVuZ3RoID4gMCkge1xuICAgICAgY29uc3QgcGF0aE5vcm0gPSBiYXNlLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpLnRvTG93ZXJDYXNlKCk7XG4gICAgICBjb25zdCBwYXRoU2VnbWVudHMgPSBwYXRoTm9ybS5zcGxpdChcIi9cIikuZmlsdGVyKEJvb2xlYW4pO1xuICAgICAgY29uc3QgbGFzdFNlZ21lbnQgPSBwYXRoU2VnbWVudHMubGVuZ3RoID4gMCA/IHBhdGhTZWdtZW50c1twYXRoU2VnbWVudHMubGVuZ3RoIC0gMV0gOiBcIlwiO1xuICAgICAgZm9yIChjb25zdCBpdGVtIG9mIGxpc3QpIHtcbiAgICAgICAgY29uc3QgcCA9IChpdGVtLnBhdGggPz8gaXRlbS51cmwgPz8gXCJcIikucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gICAgICAgIGNvbnN0IHBOb3JtID0gcC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICBpZiAoIXApIGNvbnRpbnVlO1xuICAgICAgICBjb25zdCB1dWlkID0gaXRlbS51dWlkID8/IGl0ZW0udmFsdWU/LnV1aWQ7XG4gICAgICAgIGlmICghdXVpZCkgY29udGludWU7XG4gICAgICAgIGlmIChwTm9ybSA9PT0gcGF0aE5vcm0gfHwgcE5vcm0uZW5kc1dpdGgoXCIvXCIgKyBwYXRoTm9ybSkgfHwgcE5vcm0uZW5kc1dpdGgocGF0aE5vcm0gKyBcIi5wbmdcIikgfHxcbiAgICAgICAgICAgIHBOb3JtLmluY2x1ZGVzKFwiL1wiICsgcGF0aE5vcm0pIHx8IHBOb3JtLmluY2x1ZGVzKHBhdGhOb3JtICsgXCIucG5nXCIpIHx8XG4gICAgICAgICAgICAobGFzdFNlZ21lbnQgJiYgKHBOb3JtLmVuZHNXaXRoKFwiL1wiICsgbGFzdFNlZ21lbnQpIHx8IHBOb3JtLmVuZHNXaXRoKFwiL1wiICsgbGFzdFNlZ21lbnQgKyBcIi5wbmdcIikpKSkge1xuXG4gICAgICAgICAgY29uc3QgbWFpblV1aWQgPSBTdHJpbmcodXVpZCkudHJpbSgpO1xuICAgICAgICAgIGlmIChvcHRzPy5hc3NldFR5cGUpIHtcbiAgICAgICAgICAgIGNvbnN0IHRhcmdldFR5cGUgPSBvcHRzLmFzc2V0VHlwZS50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgICAgaWYgKHRhcmdldFR5cGUuaW5jbHVkZXMoXCJzcHJpdGVmcmFtZVwiKSAmJiAvXFwuKHBuZ3xqcGd8anBlZ3x3ZWJwKSQvLnRlc3QocE5vcm0pICYmICFtYWluVXVpZC5pbmNsdWRlcyhcIkBcIikpIHtcbiAgICAgICAgICAgICAgcmV0dXJuIG1haW5VdWlkICsgXCJAZjk5NDFcIjtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9XG4gICAgICAgICAgcmV0dXJuIG1haW5VdWlkO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuICB9IGNhdGNoIChfKSB7fVxuICB0aHJvdyBuZXcgRXJyb3IoYENvdWxkIG5vdCByZXNvbHZlIGFzc2V0IHV1aWQ7IHRyaWVkOiAke2NhbmRpZGF0ZXMuc2xpY2UoMCwgNSkuam9pbihcIiwgXCIpfSBhbmQgcXVlcnktYXNzZXRzYCk7XG59XG5cbi8qKlxuICogVHJ1ZSB3aGVuIGBzYCBpcyBsaWtlbHkgYSBDb2NvcyBzY3JpcHQgKG9yIGFueSkgYXNzZXQgVVVJRCwgbm90IGEgc2hvcnQgVFMgY2xhc3MgbmFtZSBsaWtlIGBQb2tlckJsb2NrYC5cbiAqIEF2b2lkcyB0cmVhdGluZyBiYXJlIGlkZW50aWZpZXJzIGFzIFVVSURzIChpc1ZhbGlkVXVpZCBpcyBpbnRlbnRpb25hbGx5IHBlcm1pc3NpdmUpLlxuICovXG5leHBvcnQgZnVuY3Rpb24gbG9va3NMaWtlU2NyaXB0QXNzZXRVdWlkKHM6IHN0cmluZyk6IGJvb2xlYW4ge1xuICBjb25zdCB0ID0gcy50cmltKCk7XG4gIGlmICh0Lmxlbmd0aCA8IDIwKSByZXR1cm4gZmFsc2U7XG4gIGlmICgvXlswLTlhLWZBLUZdezh9LVswLTlhLWZBLUZdezR9LVswLTlhLWZBLUZdezR9LVswLTlhLWZBLUZdezR9LVswLTlhLWZBLUZdezEyfSQvaS50ZXN0KHQpKSByZXR1cm4gdHJ1ZTtcbiAgaWYgKC9eWzAtOWEtZkEtRl17MzJ9JC9pLnRlc3QodCkgJiYgdC5sZW5ndGggPT09IDMyKSByZXR1cm4gdHJ1ZTtcbiAgaWYgKHQubGVuZ3RoIDw9IDEyOCAmJiAvWzAtOV0vLnRlc3QodCkgJiYgL15bMC05YS16QS1aKy89Xy1dKyQvLnRlc3QodCkpIHJldHVybiB0cnVlO1xuICByZXR1cm4gZmFsc2U7XG59XG5cbi8qKlxuICogUmVzb2x2ZSBgYWRkX2NvbXBvbmVudGAgLyBzY2VuZSBgY3JlYXRlLWNvbXBvbmVudGAgcGF5bG9hZDogZW5naW5lIGBjYy4qYCwgc2NyaXB0IHBhdGgsIHNjcmlwdCBhc3NldCB1dWlkLFxuICogb3IgYSB1bmlxdWUgc2NyaXB0IGJhc2VuYW1lIChtYXRjaGVzIGBGb28udHNgIC8gYEZvby5qc2AgdW5kZXIgYXNzZXRzKS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVDb21wb25lbnRGb3JBZGRDb21wb25lbnQoaW5wdXQ6IHN0cmluZyk6IFByb21pc2U8e1xuICBjb21wb25lbnQ6IHN0cmluZztcbiAgcmVzb2x2ZWRGcm9tOiBcImVuZ2luZVwiIHwgXCJzY3JpcHRfcGF0aFwiIHwgXCJzY3JpcHRfdXVpZFwiIHwgXCJzY3JpcHRfY2xhc3NuYW1lXCI7XG59PiB7XG4gIGNvbnN0IHJhdyA9IFN0cmluZyhpbnB1dCA/PyBcIlwiKS50cmltKCk7XG4gIGlmICghcmF3KSB0aHJvdyBuZXcgRXJyb3IoXCJjb21wb25lbnQgbmFtZSBpcyBlbXB0eVwiKTtcbiAgaWYgKC9eY2NcXC4vaS50ZXN0KHJhdykpIHtcbiAgICByZXR1cm4geyBjb21wb25lbnQ6IHJhdywgcmVzb2x2ZWRGcm9tOiBcImVuZ2luZVwiIH07XG4gIH1cblxuICBjb25zdCBwYXRoTGlrZSA9XG4gICAgL1tcXFxcL10vLnRlc3QocmF3KSB8fFxuICAgIC9eZGI6XFwvXFwvL2kudGVzdChyYXcpIHx8XG4gICAgL1xcLih0c3xqcykkL2kudGVzdChyYXcpO1xuICBpZiAocGF0aExpa2UpIHtcbiAgICBjb25zdCB1dWlkID0gYXdhaXQgcmVzb2x2ZUFzc2V0UGF0aFRvVXVpZChyYXcpO1xuICAgIHJldHVybiB7IGNvbXBvbmVudDogdXVpZCwgcmVzb2x2ZWRGcm9tOiBcInNjcmlwdF9wYXRoXCIgfTtcbiAgfVxuXG4gIGlmIChsb29rc0xpa2VTY3JpcHRBc3NldFV1aWQocmF3KSkge1xuICAgIHJldHVybiB7IGNvbXBvbmVudDogcmF3LnRyaW0oKSwgcmVzb2x2ZWRGcm9tOiBcInNjcmlwdF91dWlkXCIgfTtcbiAgfVxuXG4gIGlmICgvXltBLVphLXpfXVtBLVphLXowLTlfXSokLy50ZXN0KHJhdykpIHtcbiAgICBjb25zdCBzeW0gPSByYXc7XG4gICAgbGV0IGxpc3Q6IHVua25vd25bXSA9IFtdO1xuICAgIHRyeSB7XG4gICAgICBsaXN0ID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCB7XG4gICAgICAgIGV4dG5hbWU6IFtcIi50c1wiLCBcIi5qc1wiXSxcbiAgICAgICAgcGF0dGVybjogYCoqLyR7c3ltfS50c2AsXG4gICAgICB9KSkgYXMgdW5rbm93bltdO1xuICAgIH0gY2F0Y2gge1xuICAgICAgbGlzdCA9IFtdO1xuICAgIH1cbiAgICBpZiAoIUFycmF5LmlzQXJyYXkobGlzdCkpIGxpc3QgPSBbXTtcbiAgICBpZiAobGlzdC5sZW5ndGggPiA4MCkgbGlzdCA9IGxpc3Quc2xpY2UoMCwgODApO1xuICAgIGlmIChsaXN0Lmxlbmd0aCA9PT0gMCkge1xuICAgICAgdHJ5IHtcbiAgICAgICAgbGlzdCA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldHNcIiwge1xuICAgICAgICAgIGV4dG5hbWU6IFtcIi50c1wiLCBcIi5qc1wiXSxcbiAgICAgICAgICBwYXR0ZXJuOiBgKiovJHtzeW19LmpzYCxcbiAgICAgICAgfSkpIGFzIHVua25vd25bXTtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICBsaXN0ID0gW107XG4gICAgICB9XG4gICAgfVxuICAgIGlmICghQXJyYXkuaXNBcnJheShsaXN0KSkgbGlzdCA9IFtdO1xuICAgIGlmIChsaXN0Lmxlbmd0aCA+IDgwKSBsaXN0ID0gbGlzdC5zbGljZSgwLCA4MCk7XG4gICAgaWYgKGxpc3QubGVuZ3RoID09PSAwKSB7XG4gICAgICB0cnkge1xuICAgICAgICBjb25zdCBiaWcgPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXRzXCIsIHtcbiAgICAgICAgICBleHRuYW1lOiBbXCIudHNcIiwgXCIuanNcIl0sXG4gICAgICAgIH0pKSBhcyB1bmtub3duW107XG4gICAgICAgIGlmIChBcnJheS5pc0FycmF5KGJpZykgJiYgYmlnLmxlbmd0aCkge1xuICAgICAgICAgIGNvbnN0IGVuZHNUcyA9IGAvJHtzeW19LnRzYC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgIGNvbnN0IGVuZHNKcyA9IGAvJHtzeW19LmpzYC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgIGxpc3QgPSBiaWdcbiAgICAgICAgICAgIC5maWx0ZXIoKGl0ZW0pID0+IHtcbiAgICAgICAgICAgICAgY29uc3Qgcm93ID0gaXRlbSBhcyB7IHBhdGg/OiBzdHJpbmc7IHVybD86IHN0cmluZyB9O1xuICAgICAgICAgICAgICBjb25zdCBwID0gU3RyaW5nKHJvdy5wYXRoID8/IHJvdy51cmwgPz8gXCJcIikucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gICAgICAgICAgICAgIGNvbnN0IHBsID0gcC50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgICAgICByZXR1cm4gcGwuZW5kc1dpdGgoZW5kc1RzKSB8fCBwbC5lbmRzV2l0aChlbmRzSnMpO1xuICAgICAgICAgICAgfSlcbiAgICAgICAgICAgIC5zbGljZSgwLCAxMjApO1xuICAgICAgICB9XG4gICAgICB9IGNhdGNoIChlOiB1bmtub3duKSB7XG4gICAgICAgIGNvbnN0IG1zZyA9IGUgaW5zdGFuY2VvZiBFcnJvciA/IGUubWVzc2FnZSA6IFN0cmluZyhlKTtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKGBDb3VsZCBub3QgcmVzb2x2ZSBzY3JpcHQgXCIke3Jhd31cIjogJHttc2d9YCk7XG4gICAgICB9XG4gICAgfVxuICAgIGlmIChsaXN0Lmxlbmd0aCA+IDEpIHtcbiAgICAgIGNvbnN0IHBhdGhzID0gKGxpc3QgYXMgeyBwYXRoPzogc3RyaW5nOyB1cmw/OiBzdHJpbmcgfVtdKVxuICAgICAgICAubWFwKChpdGVtKSA9PiBTdHJpbmcoaXRlbS5wYXRoID8/IGl0ZW0udXJsID8/IFwiXCIpLnJlcGxhY2UoL1xcXFwvZywgXCIvXCIpKVxuICAgICAgICAuZmlsdGVyKEJvb2xlYW4pXG4gICAgICAgIC5zbGljZSgwLCAxNSk7XG4gICAgICB0aHJvdyBuZXcgRXJyb3IoXG4gICAgICAgIGBBbWJpZ3VvdXMgc2NyaXB0IFwiJHtzeW19XCI6ICR7bGlzdC5sZW5ndGh9IGZpbGVzIG1hdGNoIGJhc2VuYW1lLiBQYXNzIGZ1bGwgcGF0aCAoZS5nLiBhc3NldHMvc2NyaXB0cy8ke3N5bX0udHMpIG9yIHNjcmlwdCBhc3NldCB1dWlkIGZyb20gcXVlcnlfYXNzZXRzLiBTYW1wbGU6ICR7cGF0aHMuam9pbihcIjsgXCIpfWAsXG4gICAgICApO1xuICAgIH1cbiAgICBpZiAobGlzdC5sZW5ndGggPT09IDEpIHtcbiAgICAgIGNvbnN0IHJvdyA9IGxpc3RbMF0gYXMgeyB1dWlkPzogc3RyaW5nOyB2YWx1ZT86IHsgdXVpZD86IHN0cmluZyB9IH07XG4gICAgICBjb25zdCB1dWlkID0gcm93LnV1aWQgPz8gcm93LnZhbHVlPy51dWlkO1xuICAgICAgaWYgKCF1dWlkKSB0aHJvdyBuZXcgRXJyb3IoYFNjcmlwdCByb3cgZm9yICR7c3ltfSBoYXMgbm8gdXVpZGApO1xuICAgICAgcmV0dXJuIHsgY29tcG9uZW50OiBTdHJpbmcodXVpZCkudHJpbSgpLCByZXNvbHZlZEZyb206IFwic2NyaXB0X2NsYXNzbmFtZVwiIH07XG4gICAgfVxuICAgIHRocm93IG5ldyBFcnJvcihcbiAgICAgIGBObyBzY3JpcHQgXCIke3Jhd31cIiBmb3VuZCAoZXhwZWN0ZWQgYXNzZXRzLyoqLyR7cmF3fS50cyBvciAuanMpLiBVc2UgZnVsbCBwYXRoIG9yIHNjcmlwdCBhc3NldCB1dWlkIGZyb20gcXVlcnlfYXNzZXRzLmAsXG4gICAgKTtcbiAgfVxuXG4gIHRocm93IG5ldyBFcnJvcihcbiAgICBgVW5rbm93biBjb21wb25lbnROYW1lIFwiJHtyYXd9XCIuIFVzZSBlbmdpbmUgbmFtZSAoY2MuU3ByaXRlKSwgYXNzZXRzLy4uLi9Gb28udHMsIHNjcmlwdCBhc3NldCB1dWlkLCBvciB1bmlxdWUgYmFzZW5hbWUgRm9vIG1hdGNoaW5nIEZvby50cy5gLFxuICApO1xufVxuXG5jb25zdCBDT01QT05FTlRfQUxJQVNFUzogUmVjb3JkPHN0cmluZywgc3RyaW5nW10+ID0ge1xuICBcImxhYmVsXCI6IFtcImxhYmVsXCIsIFwicmljaHZpZXdcIiwgXCJjYy5sYWJlbFwiLCBcImNjLnJpY2h2aWV3XCJdLFxuICBcImNjLmxhYmVsXCI6IFtcImxhYmVsXCIsIFwicmljaHZpZXdcIiwgXCJjYy5sYWJlbFwiLCBcImNjLnJpY2h2aWV3XCJdLFxuICBcInJpY2h2aWV3XCI6IFtcInJpY2h2aWV3XCIsIFwibGFiZWxcIiwgXCJjYy5yaWNodmlld1wiLCBcImNjLmxhYmVsXCJdLFxuICBcImNjLnJpY2h2aWV3XCI6IFtcInJpY2h2aWV3XCIsIFwibGFiZWxcIiwgXCJjYy5yaWNodmlld1wiLCBcImNjLmxhYmVsXCJdLFxuICBcIndpZGdldFwiOiBbXCJ3aWRnZXRcIiwgXCJjYy53aWRnZXRcIiwgXCJ1aXdpZGdldFwiXSxcbiAgXCJjYy53aWRnZXRcIjogW1wid2lkZ2V0XCIsIFwiY2Mud2lkZ2V0XCIsIFwidWl3aWRnZXRcIl0sXG4gIFwic3ByaXRlXCI6IFtcInNwcml0ZVwiLCBcImNjLnNwcml0ZVwiLCBcInNwcml0ZXJlbmRlcmVyXCIsIFwiY2Muc3ByaXRlcmVuZGVyZXJcIiwgXCJ1aXNwcml0ZVwiLCBcImNjLnVpc3ByaXRlXCJdLFxuICBcImNjLnNwcml0ZVwiOiBbXCJzcHJpdGVcIiwgXCJjYy5zcHJpdGVcIiwgXCJzcHJpdGVyZW5kZXJlclwiLCBcImNjLnNwcml0ZXJlbmRlcmVyXCIsIFwidWlzcHJpdGVcIiwgXCJjYy51aXNwcml0ZVwiXSxcbn07XG5jb25zdCBQUk9QRVJUWV9BTElBU0VTOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmdbXT4gPSB7XG4gIFwic3RyaW5nXCI6IFtcInN0cmluZ1wiLCBcInRleHRcIl0sXG4gIFwidGV4dFwiOiBbXCJ0ZXh0XCIsIFwic3RyaW5nXCJdLFxuICBcInNwcml0ZWZyYW1lXCI6IFtcInNwcml0ZUZyYW1lXCIsIFwic3ByaXRlZnJhbWVcIiwgXCJzcHJpdGVfZnJhbWVcIl0sXG4gIFwic3ByaXRlRnJhbWVcIjogW1wic3ByaXRlRnJhbWVcIiwgXCJzcHJpdGVmcmFtZVwiLCBcInNwcml0ZV9mcmFtZVwiXSxcbn07XG5cbmZ1bmN0aW9uIHJlc29sdmVQcm9wRnJvbVZhbHVlT2JqKHZhbHVlT2JqOiBhbnksIHByb3BlcnR5OiBzdHJpbmcpOiB7IGFjdHVhbFByb3A6IHN0cmluZzsgcHJvcDogdW5rbm93biB9IHwgbnVsbCB7XG4gIGlmICghdmFsdWVPYmogfHwgdHlwZW9mIHZhbHVlT2JqICE9PSBcIm9iamVjdFwiKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgcHJvcEtleXMgPSBQUk9QRVJUWV9BTElBU0VTW3Byb3BlcnR5XSB8fCBbcHJvcGVydHldO1xuICBmb3IgKGNvbnN0IGtleSBvZiBwcm9wS2V5cykge1xuICAgIGlmIChPYmplY3QucHJvdG90eXBlLmhhc093blByb3BlcnR5LmNhbGwodmFsdWVPYmosIGtleSkpIHtcbiAgICAgIHJldHVybiB7IGFjdHVhbFByb3A6IGtleSwgcHJvcDogdmFsdWVPYmpba2V5XSB9O1xuICAgIH1cbiAgfVxuICBjb25zdCBwcm9wTCA9IFN0cmluZyhwcm9wZXJ0eSkudG9Mb3dlckNhc2UoKTtcbiAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXModmFsdWVPYmopKSB7XG4gICAgaWYgKGtleS5zdGFydHNXaXRoKFwiX19cIikpIGNvbnRpbnVlO1xuICAgIGlmIChrZXkudG9Mb3dlckNhc2UoKSA9PT0gcHJvcEwpIHJldHVybiB7IGFjdHVhbFByb3A6IGtleSwgcHJvcDogdmFsdWVPYmpba2V5XSB9O1xuICB9XG4gIHJldHVybiBudWxsO1xufVxuXG4vKiogQ29tcG9uZW50IHR5cGUgc3RyaW5nIGZyb20gZHVtcCAoX190eXBlX18gLyB0eXBlLnZhbHVlIC8gdHlwZSkuICovXG5leHBvcnQgZnVuY3Rpb24gZ2V0Q29tcFR5cGUoYzogYW55KTogc3RyaW5nIHtcbiAgaWYgKCFjKSByZXR1cm4gXCJcIjtcbiAgaWYgKGMuX190eXBlX18gIT0gbnVsbCAmJiB0eXBlb2YgYy5fX3R5cGVfXyA9PT0gXCJzdHJpbmdcIikgcmV0dXJuIGMuX190eXBlX187XG4gIGlmIChjLnR5cGUgIT0gbnVsbCkge1xuICAgIGlmICh0eXBlb2YgYy50eXBlID09PSBcInN0cmluZ1wiKSByZXR1cm4gYy50eXBlO1xuICAgIGlmICh0eXBlb2YgYy50eXBlID09PSBcIm9iamVjdFwiICYmIGMudHlwZS52YWx1ZSAhPSBudWxsKSByZXR1cm4gU3RyaW5nKGMudHlwZS52YWx1ZSk7XG4gIH1cbiAgcmV0dXJuIFwiXCI7XG59XG5cbi8qKiBSZXNvbHZlIGNvbXBvbmVudCBpbmRleCBhbmQgcHJvcGVydHkgcGF0aHMgZm9yIHNldC1wcm9wZXJ0eS4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZXNvbHZlQ29tcG9uZW50UHJvcGVydHlQYXRoKFxuICBub2RlRHVtcDogYW55LFxuICBjb21wb25lbnQ6IG51bWJlciB8IHN0cmluZyxcbiAgcHJvcGVydHk6IHN0cmluZ1xuKTogeyBpbmRleDogbnVtYmVyOyBwYXRoU2xhc2g6IHN0cmluZzsgcGF0aERvdDogc3RyaW5nOyBwYXRoRG90RGlyZWN0OiBzdHJpbmc7IGR1bXBUeXBlPzogc3RyaW5nOyBpc0Fzc2V0PzogYm9vbGVhbiB9IHwgbnVsbCB7XG4gIGxldCBjb21wcyA9IG5vZGVEdW1wICYmIG5vZGVEdW1wLl9fY29tcHNfXztcbiAgaWYgKCFjb21wcykgcmV0dXJuIG51bGw7XG4gIGlmICghQXJyYXkuaXNBcnJheShjb21wcykpIHtcbiAgICBjb25zdCBrZXlzID0gT2JqZWN0LmtleXMoY29tcHMpLmZpbHRlcigoaykgPT4gL15cXGQrJC8udGVzdChrKSkubWFwKChrKSA9PiBwYXJzZUludChrLCAxMCkpLnNvcnQoKGEsIGIpID0+IGEgLSBiKTtcbiAgICBjb21wcyA9IGtleXMubWFwKChrKSA9PiAoY29tcHMgYXMgYW55KVtrXSk7XG4gIH1cbiAgaWYgKCFjb21wcy5sZW5ndGgpIHJldHVybiBudWxsO1xuICBsZXQgaWR4ID0gLTE7XG4gIGlmICh0eXBlb2YgY29tcG9uZW50ID09PSBcIm51bWJlclwiKSB7XG4gICAgaWR4ID0gY29tcG9uZW50ID49IDAgJiYgY29tcG9uZW50IDwgY29tcHMubGVuZ3RoID8gY29tcG9uZW50IDogLTE7XG4gIH0gZWxzZSB7XG4gICAgY29uc3QgbmVlZGxlID0gU3RyaW5nKGNvbXBvbmVudCkudHJpbSgpLnRvTG93ZXJDYXNlKCk7XG4gICAgY29uc3QgYWxpYXNlcyA9IENPTVBPTkVOVF9BTElBU0VTW25lZWRsZV0gfHwgW25lZWRsZV07XG4gICAgY29uc3QgY29tcG9uZW50TWF0Y2hlczogbnVtYmVyW10gPSBbXTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvbXBzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBjID0gY29tcHNbaV07XG4gICAgICBjb25zdCBuYW1lID0gKGMgJiYgKGMudmFsdWUgJiYgYy52YWx1ZS5uYW1lIHx8IGMubmFtZSkpIHx8IFwiXCI7XG4gICAgICBjb25zdCB0eXBlID0gZ2V0Q29tcFR5cGUoYyk7XG4gICAgICBjb25zdCBuYW1lTCA9IFN0cmluZyhuYW1lKS50b0xvd2VyQ2FzZSgpO1xuICAgICAgY29uc3QgdHlwZUwgPSBTdHJpbmcodHlwZSkudG9Mb3dlckNhc2UoKTtcbiAgICAgIGNvbnN0IG1hdGNoID0gYWxpYXNlcy5zb21lKChhKSA9PiBuYW1lTC5pbmNsdWRlcyhhKSB8fCB0eXBlTC5pbmNsdWRlcyhhKSB8fCBuYW1lTCA9PT0gYSB8fCB0eXBlTCA9PT0gYSlcbiAgICAgICAgfHwgbmFtZUwuaW5jbHVkZXMobmVlZGxlKSB8fCB0eXBlTC5pbmNsdWRlcyhuZWVkbGUpO1xuICAgICAgaWYgKG1hdGNoKSBjb21wb25lbnRNYXRjaGVzLnB1c2goaSk7XG4gICAgfVxuICAgIGZvciAoY29uc3QgaSBvZiBjb21wb25lbnRNYXRjaGVzKSB7XG4gICAgICBjb25zdCB2YWx1ZU9iaiA9IGNvbXBzW2ldICYmIChjb21wc1tpXS5fX3ZhbHVlX18gIT09IHVuZGVmaW5lZCA/IGNvbXBzW2ldLl9fdmFsdWVfXyA6IGNvbXBzW2ldLnZhbHVlKTtcbiAgICAgIGlmIChyZXNvbHZlUHJvcEZyb21WYWx1ZU9iaih2YWx1ZU9iaiwgcHJvcGVydHkpKSB7XG4gICAgICAgIGlkeCA9IGk7XG4gICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoaWR4IDwgMCAmJiBjb21wb25lbnRNYXRjaGVzLmxlbmd0aCA+IDApIGlkeCA9IGNvbXBvbmVudE1hdGNoZXNbMF07XG4gICAgaWYgKGlkeCA8IDApIHtcbiAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgY29tcHMubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgY29uc3QgdmFsdWVPYmogPSBjb21wc1tpXSAmJiAoY29tcHNbaV0uX192YWx1ZV9fICE9PSB1bmRlZmluZWQgPyBjb21wc1tpXS5fX3ZhbHVlX18gOiBjb21wc1tpXS52YWx1ZSk7XG4gICAgICAgIGlmIChyZXNvbHZlUHJvcEZyb21WYWx1ZU9iaih2YWx1ZU9iaiwgcHJvcGVydHkpKSB7XG4gICAgICAgICAgaWR4ID0gaTtcbiAgICAgICAgICBicmVhaztcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cbiAgfVxuICBpZiAoaWR4IDwgMCkgcmV0dXJuIG51bGw7XG4gIGNvbnN0IGNvbXAgPSBjb21wc1tpZHhdO1xuICBjb25zdCB2YWx1ZU9iaiA9IGNvbXAgJiYgKGNvbXAuX192YWx1ZV9fICE9PSB1bmRlZmluZWQgPyBjb21wLl9fdmFsdWVfXyA6IGNvbXAudmFsdWUpO1xuICBpZiAoIXZhbHVlT2JqKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgcmVzb2x2ZWQgPSByZXNvbHZlUHJvcEZyb21WYWx1ZU9iaih2YWx1ZU9iaiwgcHJvcGVydHkpO1xuICBpZiAoIXJlc29sdmVkKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgeyBhY3R1YWxQcm9wLCBwcm9wIH0gPSByZXNvbHZlZDtcbiAgY29uc3QgcCA9IHByb3AgYXMgYW55O1xuICBjb25zdCBpc0Fzc2V0ID0gcHJvcCAmJiB0eXBlb2YgcHJvcCA9PT0gXCJvYmplY3RcIiAmJiAocCAmJiAocC5fX3V1aWRfXyAhPSBudWxsIHx8IHAudHlwZSA9PT0gXCJjYy5Bc3NldFwiIHx8IHAudHlwZSA9PT0gXCJjYy5TcHJpdGVGcmFtZVwiKSk7XG4gIGxldCBkdW1wVHlwZSA9IHByb3AgJiYgdHlwZW9mIHByb3AgPT09IFwib2JqZWN0XCIgJiYgcCAmJiBwLnR5cGUgPyBTdHJpbmcocC50eXBlKSA6IChpc0Fzc2V0ID8gXCJjYy5Bc3NldFwiIDogXCJjYy5TdHJpbmdcIik7XG4gIGlmIChhY3R1YWxQcm9wICYmIFN0cmluZyhhY3R1YWxQcm9wKS50b0xvd2VyQ2FzZSgpID09PSBcInNwcml0ZWZyYW1lXCIpIGR1bXBUeXBlID0gXCJjYy5TcHJpdGVGcmFtZVwiO1xuICByZXR1cm4ge1xuICAgIGluZGV4OiBpZHgsXG4gICAgcGF0aFNsYXNoOiBgY29tcG9uZW50cy8ke2lkeH0vX192YWx1ZV9fLyR7YWN0dWFsUHJvcH1gLFxuICAgIHBhdGhEb3Q6IGBfX2NvbXBzX18uJHtpZHh9LnZhbHVlLiR7YWN0dWFsUHJvcH1gLFxuICAgIHBhdGhEb3REaXJlY3Q6IGBfX2NvbXBzX18uJHtpZHh9LiR7YWN0dWFsUHJvcH1gLFxuICAgIGR1bXBUeXBlLFxuICAgIGlzQXNzZXQ6ICEhaXNBc3NldCB8fCBkdW1wVHlwZSA9PT0gXCJjYy5TcHJpdGVGcmFtZVwiXG4gIH07XG59XG5cbi8qKiBOb3JtYWxpemUgX19jb21wc19fIHRvIGFuIGFycmF5IChudW1lcmljIGtleXMgb3IgbGVnYWN5IGFycmF5KS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBub3JtYWxpemVOb2RlQ29tcHNBcnJheShub2RlRHVtcDogYW55KTogYW55W10ge1xuICBsZXQgY29tcHMgPSBub2RlRHVtcD8uX19jb21wc19fO1xuICBpZiAoIWNvbXBzKSByZXR1cm4gW107XG4gIGlmIChBcnJheS5pc0FycmF5KGNvbXBzKSkgcmV0dXJuIGNvbXBzO1xuICBpZiAodHlwZW9mIGNvbXBzID09PSBcIm9iamVjdFwiKSB7XG4gICAgcmV0dXJuIE9iamVjdC5rZXlzKGNvbXBzKVxuICAgICAgLmZpbHRlcigoaykgPT4gL15cXGQrJC8udGVzdChrKSlcbiAgICAgIC5zb3J0KChhLCBiKSA9PiBwYXJzZUludChhLCAxMCkgLSBwYXJzZUludChiLCAxMCkpXG4gICAgICAubWFwKChrKSA9PiAoY29tcHMgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pW2tdKTtcbiAgfVxuICByZXR1cm4gW107XG59XG5cbi8qKiBDb21wb25lbnQgaW5zdGFuY2UgdXVpZCBmb3IgRWRpdG9yIHNjZW5lLnJlbW92ZS1jb21wb25lbnQgKGZyb20gc2VyaWFsaXplZCBkdW1wKS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBleHRyYWN0Q29tcG9uZW50SW5zdGFuY2VVdWlkKGNvbXA6IGFueSk6IHN0cmluZyB8IG51bGwge1xuICBpZiAoIWNvbXAgfHwgdHlwZW9mIGNvbXAgIT09IFwib2JqZWN0XCIpIHJldHVybiBudWxsO1xuICBjb25zdCByZWFkVXVpZCA9ICh4OiB1bmtub3duKTogc3RyaW5nIHwgbnVsbCA9PiB7XG4gICAgaWYgKHggPT0gbnVsbCkgcmV0dXJuIG51bGw7XG4gICAgaWYgKHR5cGVvZiB4ID09PSBcInN0cmluZ1wiICYmIHgudHJpbSgpLmxlbmd0aCA+PSA4KSByZXR1cm4geC50cmltKCk7XG4gICAgaWYgKHR5cGVvZiB4ID09PSBcIm9iamVjdFwiICYmIHggIT09IG51bGwgJiYgXCJ2YWx1ZVwiIGluIHgpIHJldHVybiByZWFkVXVpZCgoeCBhcyB7IHZhbHVlOiB1bmtub3duIH0pLnZhbHVlKTtcbiAgICByZXR1cm4gbnVsbDtcbiAgfTtcbiAgY29uc3Qgdm8gPSBjb21wLl9fdmFsdWVfXyA/PyBjb21wLnZhbHVlO1xuICBpZiAodm8gJiYgdHlwZW9mIHZvID09PSBcIm9iamVjdFwiICYmIFwidXVpZFwiIGluIHZvKSB7XG4gICAgY29uc3QgdSA9IHJlYWRVdWlkKCh2byBhcyB7IHV1aWQ6IHVua25vd24gfSkudXVpZCk7XG4gICAgaWYgKHUpIHJldHVybiB1O1xuICB9XG4gIGlmIChcInV1aWRcIiBpbiBjb21wKSByZXR1cm4gcmVhZFV1aWQoKGNvbXAgYXMgeyB1dWlkOiB1bmtub3duIH0pLnV1aWQpO1xuICByZXR1cm4gbnVsbDtcbn1cblxuZnVuY3Rpb24gZHVtcFJlZmVyZW5jZXNTY3JpcHRBc3NldFV1aWQoY29tcDogdW5rbm93biwgc2NyaXB0VXVpZDogc3RyaW5nKTogYm9vbGVhbiB7XG4gIGNvbnN0IG5lZWRsZSA9IHNjcmlwdFV1aWQudHJpbSgpO1xuICBjb25zdCB3YWxrID0gKG9iajogdW5rbm93bik6IGJvb2xlYW4gPT4ge1xuICAgIGlmIChvYmogPT0gbnVsbCkgcmV0dXJuIGZhbHNlO1xuICAgIGlmICh0eXBlb2Ygb2JqID09PSBcInN0cmluZ1wiKSByZXR1cm4gb2JqID09PSBuZWVkbGUgfHwgb2JqLmluY2x1ZGVzKG5lZWRsZSk7XG4gICAgaWYgKHR5cGVvZiBvYmogIT09IFwib2JqZWN0XCIpIHJldHVybiBmYWxzZTtcbiAgICBpZiAoQXJyYXkuaXNBcnJheShvYmopKSByZXR1cm4gb2JqLnNvbWUod2Fsayk7XG4gICAgY29uc3QgbyA9IG9iaiBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcbiAgICBpZiAodHlwZW9mIG8uX191dWlkX18gPT09IFwic3RyaW5nXCIgJiYgKG8uX191dWlkX18gPT09IG5lZWRsZSB8fCBvLl9fdXVpZF9fLnN0YXJ0c1dpdGgobmVlZGxlKSkpIHJldHVybiB0cnVlO1xuICAgIGZvciAoY29uc3QgayBvZiBPYmplY3Qua2V5cyhvKSkge1xuICAgICAgaWYgKHdhbGsob1trXSkpIHJldHVybiB0cnVlO1xuICAgIH1cbiAgICByZXR1cm4gZmFsc2U7XG4gIH07XG4gIHJldHVybiB3YWxrKGNvbXApO1xufVxuXG4vKipcbiAqIEFmdGVyIHNjZW5lLmNyZWF0ZS1jb21wb25lbnQsIGNvbmZpcm0gdGhlIG5vZGUgZHVtcCBhY3R1YWxseSBnYWluZWQgYSBtYXRjaGluZyBjb21wb25lbnQuXG4gKiBTdXJmYWNlcyBzaWxlbnQgZmFpbHVyZXMgd2hlcmUgdGhlIGVuZ2luZSBhY2NlcHRzIHRoZSBjYWxsIGJ1dCBUUyBzY3JpcHRzIGFyZSBub3QgeWV0IGNvbXBpbGVkIC8gbm90IGF0dGFjaGVkLlxuICovXG5leHBvcnQgZnVuY3Rpb24gdmVyaWZ5Q3JlYXRlQ29tcG9uZW50RWZmZWN0KFxuICBiZWZvcmVEdW1wOiBhbnksXG4gIGFmdGVyRHVtcDogYW55LFxuICBjcmVhdGVBcmc6IHN0cmluZyxcbiAgcmVzb2x2ZWRGcm9tOiBcImVuZ2luZVwiIHwgXCJzY3JpcHRfcGF0aFwiIHwgXCJzY3JpcHRfdXVpZFwiIHwgXCJzY3JpcHRfY2xhc3NuYW1lXCIsXG4pOiB7XG4gIG9rOiBib29sZWFuO1xuICByZWFzb24/OiBzdHJpbmc7XG4gIGNvbXBvbmVudENvdW50QmVmb3JlOiBudW1iZXI7XG4gIGNvbXBvbmVudENvdW50QWZ0ZXI6IG51bWJlcjtcbn0ge1xuICBjb25zdCBiZWZvcmUgPSBub3JtYWxpemVOb2RlQ29tcHNBcnJheShiZWZvcmVEdW1wKTtcbiAgY29uc3QgYWZ0ZXIgPSBub3JtYWxpemVOb2RlQ29tcHNBcnJheShhZnRlckR1bXApO1xuICBjb25zdCBjb21wb25lbnRDb3VudEJlZm9yZSA9IGJlZm9yZS5sZW5ndGg7XG4gIGNvbnN0IGNvbXBvbmVudENvdW50QWZ0ZXIgPSBhZnRlci5sZW5ndGg7XG4gIGlmIChjb21wb25lbnRDb3VudEFmdGVyIDw9IGNvbXBvbmVudENvdW50QmVmb3JlKSB7XG4gICAgcmV0dXJuIHtcbiAgICAgIG9rOiBmYWxzZSxcbiAgICAgIGNvbXBvbmVudENvdW50QmVmb3JlLFxuICAgICAgY29tcG9uZW50Q291bnRBZnRlcixcbiAgICAgIHJlYXNvbjpcbiAgICAgICAgXCJTY2VuZSBkdW1wIHNob3dzIG5vIG5ldyBjb21wb25lbnQgYWZ0ZXIgY3JlYXRlLWNvbXBvbmVudCAoY291bnQgdW5jaGFuZ2VkKS4gQ29tbW9uIGNhdXNlczogVHlwZVNjcmlwdCBzdGlsbCBjb21waWxpbmcsIHdyb25nIHNjcmlwdCBhc3NldCB1dWlkLCBvciBlbmdpbmUgcmVqZWN0ZWQgYXR0YWNoIHdpdGhvdXQgdGhyb3dpbmcuIFdhaXQgZm9yIGNvbXBpbGUgZmluaXNoLCBjb25maXJtIHV1aWQgdmlhIHF1ZXJ5X2Fzc2V0cyAvIHJlc29sdmVfYXNzZXRfbG9jYXRpb24sIGNoZWNrIENvbnNvbGUsIHRoZW4gcmV0cnkuXCIsXG4gICAgfTtcbiAgfVxuICBpZiAocmVzb2x2ZWRGcm9tID09PSBcImVuZ2luZVwiKSB7XG4gICAgY29uc3QgcmF3ID0gY3JlYXRlQXJnLnRyaW0oKTtcbiAgICBjb25zdCBuZWVkbGUgPSByYXcudG9Mb3dlckNhc2UoKS5yZXBsYWNlKC9eY2NcXC4vaSwgXCJcIik7XG4gICAgY29uc3QgZm91bmQgPSBhZnRlci5zb21lKChjKSA9PiB7XG4gICAgICBjb25zdCB0ID0gZ2V0Q29tcFR5cGUoYykudG9Mb3dlckNhc2UoKTtcbiAgICAgIHJldHVybiB0LmluY2x1ZGVzKG5lZWRsZSkgfHwgdCA9PT0gcmF3LnRvTG93ZXJDYXNlKCk7XG4gICAgfSk7XG4gICAgaWYgKCFmb3VuZCkge1xuICAgICAgcmV0dXJuIHtcbiAgICAgICAgb2s6IGZhbHNlLFxuICAgICAgICBjb21wb25lbnRDb3VudEJlZm9yZSxcbiAgICAgICAgY29tcG9uZW50Q291bnRBZnRlcixcbiAgICAgICAgcmVhc29uOiBgQ29tcG9uZW50IGNvdW50IGluY3JlYXNlZCBidXQgbm8gZHVtcCB0eXBlIG1hdGNoZXMgXCIke2NyZWF0ZUFyZ31cIi4gVXNlIHF1ZXJ5X25vZGVfaW5mbyAvIHF1ZXJ5X3RyZWUgdG8gaW5zcGVjdCBfX2NvbXBzX18uYCxcbiAgICAgIH07XG4gICAgfVxuICAgIHJldHVybiB7IG9rOiB0cnVlLCBjb21wb25lbnRDb3VudEJlZm9yZSwgY29tcG9uZW50Q291bnRBZnRlciB9O1xuICB9XG4gIGNvbnN0IHNjcmlwdFV1aWQgPSBjcmVhdGVBcmcudHJpbSgpO1xuICBjb25zdCBtYXRjaGVkID0gYWZ0ZXIuc29tZShcbiAgICAoYykgPT4gZHVtcFJlZmVyZW5jZXNTY3JpcHRBc3NldFV1aWQoYywgc2NyaXB0VXVpZCkgfHwgZ2V0Q29tcFR5cGUoYykudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhzY3JpcHRVdWlkLnRvTG93ZXJDYXNlKCkpLFxuICApO1xuICBpZiAoIW1hdGNoZWQpIHtcbiAgICByZXR1cm4ge1xuICAgICAgb2s6IGZhbHNlLFxuICAgICAgY29tcG9uZW50Q291bnRCZWZvcmUsXG4gICAgICBjb21wb25lbnRDb3VudEFmdGVyLFxuICAgICAgcmVhc29uOiBgQ29tcG9uZW50IGNvdW50IGluY3JlYXNlZCBidXQgbm8gc2VyaWFsaXplZCByZWZlcmVuY2UgdG8gc2NyaXB0IGFzc2V0IHV1aWQgXCIke3NjcmlwdFV1aWR9XCIgd2FzIGZvdW5kIG9uIHRoZSBuZXcvY2hhbmdlZCBjb21wb25lbnRzLiBUaGUgc2NyaXB0IG1heSBub3QgZXh0ZW5kIENvbXBvbmVudCwgZmFpbGVkIHRvIGNvbXBpbGUsIG9yIG1ldGFkYXRhIGlzIG5vdCByZWFkeeKAlGNoZWNrIENvbnNvbGUgYW5kIGNvbXBpbGF0aW9uLmAsXG4gICAgfTtcbiAgfVxuICByZXR1cm4geyBvazogdHJ1ZSwgY29tcG9uZW50Q291bnRCZWZvcmUsIGNvbXBvbmVudENvdW50QWZ0ZXIgfTtcbn1cblxuLyoqIEtub3duIEVkaXRvci5Qcm9qZWN0IHF1ZXJ5LWNvbmZpZyBwYWNrYWdlIGlkcyAobm90IGV4aGF1c3RpdmUgYWNyb3NzIENyZWF0b3IgdmVyc2lvbnMpLiAqL1xuZXhwb3J0IGNvbnN0IFBST0pFQ1RfQ09ORklHX1BBQ0tBR0VfS0VZUzogcmVhZG9ubHkgc3RyaW5nW10gPSBbXG4gIFwiZW5naW5lXCIsXG4gIFwicHJvamVjdFwiLFxuICBcImJ1aWxkZXJcIixcbiAgXCJwaHlzaWNzXCIsXG4gIFwicGh5c2ljcy0yZFwiLFxuICBcInBoeXNpY3MtM2RcIixcbiAgXCJhbmltYXRpb25cIixcbiAgXCJhc3NldHNcIixcbiAgXCJsYXllclwiLFxuICBcInNvcnRpbmdcIixcbiAgXCJzY3JpcHRcIixcbiAgXCJwcm9ncmFtbWluZ1wiLFxuICBcImN1c3RvbUpvaW50VGV4dHVyZUxheW91dHNcIixcbl07XG5cbmZ1bmN0aW9uIHB1c2hTZXJpYWxpemVkUHJvcChcbiAgYnVja2V0OiBBcnJheTx7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duOyBzZXRIaW50OiBzdHJpbmcgfT4sXG4gIG5hbWU6IHN0cmluZyxcbiAgZW5naW5lUGF0aDogc3RyaW5nLFxuICBwcm9wRHVtcDogdW5rbm93bixcbik6IHZvaWQge1xuICBpZiAoIXByb3BEdW1wIHx8IHR5cGVvZiBwcm9wRHVtcCAhPT0gXCJvYmplY3RcIikgcmV0dXJuO1xuICBpZiAoIShcInR5cGVcIiBpbiBwcm9wRHVtcCkgfHwgIShcInZhbHVlXCIgaW4gcHJvcER1bXApKSByZXR1cm47XG4gIGNvbnN0IHBkID0gcHJvcER1bXAgYXMgeyB0eXBlOiB1bmtub3duOyB2YWx1ZTogdW5rbm93biB9O1xuICBjb25zdCB0eXBlID0gU3RyaW5nKHBkLnR5cGUpO1xuICBjb25zdCB2YWx1ZSA9IHBkLnZhbHVlO1xuICBjb25zdCBpc0Fzc2V0ID0gdmFsdWUgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIFwiX191dWlkX19cIiBpbiAodmFsdWUgYXMgb2JqZWN0KTtcbiAgYnVja2V0LnB1c2goe1xuICAgIG5hbWUsXG4gICAgcGF0aDogZW5naW5lUGF0aCxcbiAgICB0eXBlLFxuICAgIHZhbHVlOiBpc0Fzc2V0ID8gKHZhbHVlIGFzIHsgX191dWlkX186IHN0cmluZyB9KS5fX3V1aWRfXyA6IHZhbHVlLFxuICAgIHNldEhpbnQ6IGB1cGRhdGVfbm9kZSh1dWlkLCBwYXRoPVwiJHtlbmdpbmVQYXRofVwiLCB2YWx1ZT0uLi4pYCxcbiAgfSk7XG59XG5cbi8qKiBXWVNJV1lHIGluc3BlY3RvciBzdW1tYXJ5IGZyb20gQ29jb3MgMy54IGR1bXA6IG5vZGUga2V5cyBhbmQgX19jb21wc19fLmkucHJvcCBwYXRocy4gKi9cbmV4cG9ydCBmdW5jdGlvbiBidWlsZE5vZGVJbnNwZWN0b3JTdW1tYXJ5KGR1bXA6IGFueSwgbm9kZVV1aWQ6IHN0cmluZyk6IHtcbiAgdXVpZDogc3RyaW5nO1xuICBuYW1lOiBzdHJpbmc7XG4gIG5vZGVQcm9wZXJ0aWVzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duOyBzZXRIaW50OiBzdHJpbmcgfT47XG4gIGNvbXBvbmVudHM6IEFycmF5PHsgaW5kZXg6IG51bWJlcjsgdHlwZTogc3RyaW5nOyBwcm9wZXJ0aWVzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duOyBzZXRIaW50OiBzdHJpbmcgfT4gfT47XG59IHtcbiAgY29uc3Qgb3V0ID0ge1xuICAgIHV1aWQ6IG5vZGVVdWlkLFxuICAgIG5hbWU6IChkdW1wPy5uYW1lPy52YWx1ZSA/PyBkdW1wPy5uYW1lID8/IFwiXCIpIGFzIHN0cmluZyxcbiAgICBub2RlUHJvcGVydGllczogW10gYXMgQXJyYXk8eyBuYW1lOiBzdHJpbmc7IHBhdGg6IHN0cmluZzsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93bjsgc2V0SGludDogc3RyaW5nIH0+LFxuICAgIGNvbXBvbmVudHM6IFtdIGFzIEFycmF5PHsgaW5kZXg6IG51bWJlcjsgdHlwZTogc3RyaW5nOyBwcm9wZXJ0aWVzOiBBcnJheTx7IG5hbWU6IHN0cmluZzsgcGF0aDogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duOyBzZXRIaW50OiBzdHJpbmcgfT4gfT4sXG4gIH07XG5cbiAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXMoZHVtcCB8fCB7fSkpIHtcbiAgICBpZiAoa2V5LnN0YXJ0c1dpdGgoXCJfX1wiKSkgY29udGludWU7XG4gICAgY29uc3QgcHJvcER1bXAgPSBkdW1wW2tleV07XG4gICAgcHVzaFNlcmlhbGl6ZWRQcm9wKG91dC5ub2RlUHJvcGVydGllcywga2V5LCBrZXksIHByb3BEdW1wKTtcbiAgfVxuXG4gIGNvbnN0IGNvbXBzID0gbm9ybWFsaXplTm9kZUNvbXBzQXJyYXkoZHVtcCk7XG4gIGNvbXBzLmZvckVhY2goKGNvbXA6IGFueSwgaW5kZXg6IG51bWJlcikgPT4ge1xuICAgIGNvbnN0IGNvbXBUeXBlID0gZ2V0Q29tcFR5cGUoY29tcCkgfHwgU3RyaW5nKGNvbXA/Ll9fdHlwZV9fID8/IFwiVW5rbm93blwiKTtcbiAgICBjb25zdCBjb21wU3VtbWFyeSA9IHtcbiAgICAgIGluZGV4LFxuICAgICAgdHlwZTogU3RyaW5nKGNvbXBUeXBlKSxcbiAgICAgIHByb3BlcnRpZXM6IFtdIGFzIEFycmF5PHsgbmFtZTogc3RyaW5nOyBwYXRoOiBzdHJpbmc7IHR5cGU6IHN0cmluZzsgdmFsdWU6IHVua25vd247IHNldEhpbnQ6IHN0cmluZyB9PixcbiAgICB9O1xuXG4gICAgY29uc3QgdmFsdWVSb290ID0gY29tcD8uX192YWx1ZV9fID8/IGNvbXA/LnZhbHVlO1xuICAgIGlmICh2YWx1ZVJvb3QgJiYgdHlwZW9mIHZhbHVlUm9vdCA9PT0gXCJvYmplY3RcIiAmJiAhQXJyYXkuaXNBcnJheSh2YWx1ZVJvb3QpKSB7XG4gICAgICBmb3IgKGNvbnN0IGtleSBvZiBPYmplY3Qua2V5cyh2YWx1ZVJvb3QpKSB7XG4gICAgICAgIGlmIChrZXkuc3RhcnRzV2l0aChcIl9fXCIpKSBjb250aW51ZTtcbiAgICAgICAgY29uc3QgcHJvcER1bXAgPSB2YWx1ZVJvb3Rba2V5XTtcbiAgICAgICAgY29uc3QgZW5naW5lUGF0aCA9IGBfX2NvbXBzX18uJHtpbmRleH0udmFsdWUuJHtrZXl9YDtcbiAgICAgICAgcHVzaFNlcmlhbGl6ZWRQcm9wKGNvbXBTdW1tYXJ5LnByb3BlcnRpZXMsIGtleSwgZW5naW5lUGF0aCwgcHJvcER1bXApO1xuICAgICAgfVxuICAgIH1cblxuICAgIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKGNvbXAgfHwge30pKSB7XG4gICAgICBpZiAoa2V5LnN0YXJ0c1dpdGgoXCJfX1wiKSkgY29udGludWU7XG4gICAgICBpZiAoa2V5ID09PSBcInZhbHVlXCIgfHwga2V5ID09PSBcIl9fdmFsdWVfX1wiKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IHByb3BEdW1wID0gY29tcFtrZXldO1xuICAgICAgY29uc3QgZW5naW5lUGF0aCA9IGBfX2NvbXBzX18uJHtpbmRleH0uJHtrZXl9YDtcbiAgICAgIHB1c2hTZXJpYWxpemVkUHJvcChjb21wU3VtbWFyeS5wcm9wZXJ0aWVzLCBrZXksIGVuZ2luZVBhdGgsIHByb3BEdW1wKTtcbiAgICB9XG4gICAgb3V0LmNvbXBvbmVudHMucHVzaChjb21wU3VtbWFyeSk7XG4gIH0pO1xuICByZXR1cm4gb3V0O1xufVxuIl19