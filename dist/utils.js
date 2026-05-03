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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidXRpbHMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvdXRpbHMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOztHQUVHOztBQUdILG9EQTZFQztBQUdELGdEQWVDO0FBR0Qsd0RBT0M7QUFHRCxrQ0FRQztBQU1ELG9DQU9DO0FBR0Qsd0RBS0M7QUFHRCxnR0FxQ0M7QUFHRCxvQ0FHQztBQUdELHNEQXVDQztBQWNELGdFQXVEQztBQUdELG9EQVdDO0FBTUQsd0RBMEJDO0FBR0Qsd0VBV0M7QUFJRCwwQ0FhQztBQUdELHdEQXVHQztBQW9DRCxrQ0FRQztBQUdELG9FQWtFQztBQUdELDhEQXlEQztBQTNvQkQsaUZBQWlGO0FBQzFFLEtBQUssVUFBVSxvQkFBb0IsQ0FDeEMsSUFBWSxFQUNaLElBQVksRUFDWixLQUFjLEVBQ2QsWUFBcUI7O0lBRXJCLE1BQU0sQ0FBQyxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztJQUM5QixNQUFNLENBQUMsR0FBRyxDQUFDLENBQUMsS0FBSyxDQUFDLG1EQUFtRCxDQUFDLENBQUM7SUFDdkUsSUFBSSxDQUFDLEVBQUUsQ0FBQztRQUNOLE1BQU0sQ0FBQyxFQUFFLElBQUksRUFBRSxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUM7UUFDekIsSUFBSSxPQUFPLEdBQXdDLEVBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQztRQUN4RSxJQUFJLENBQUM7WUFDSCxNQUFNLFFBQVEsR0FBRyxNQUFNLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLE9BQU8sRUFBRSxZQUFZLEVBQUUsSUFBSSxDQUFRLENBQUM7WUFDbEYsSUFBSSxRQUFRLElBQUksUUFBUSxDQUFDLElBQUksQ0FBQyxJQUFJLFFBQVEsQ0FBQyxJQUFJLENBQUMsQ0FBQyxLQUFLLElBQUksT0FBTyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUMsS0FBSyxLQUFLLFFBQVEsRUFBRSxDQUFDO2dCQUNuRyxNQUFNLENBQUMsR0FBRyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUMsS0FBSyxDQUFDO2dCQUMvQixPQUFPLEdBQUcsRUFBRSxDQUFDLEVBQUUsTUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLEVBQUUsQ0FBQyxFQUFFLE1BQU0sQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxFQUFFLENBQUMsRUFBRSxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDO1lBQzlFLENBQUM7UUFDSCxDQUFDO1FBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQyxDQUFBLENBQUM7UUFDZCxNQUFNLEdBQUcsR0FBRyxNQUFNLENBQUMsS0FBSyxDQUFDLENBQUM7UUFDMUIsSUFBSSxJQUFJLENBQUMsV0FBVyxFQUFFLEtBQUssR0FBRztZQUFFLE9BQU8sQ0FBQyxDQUFDLEdBQUcsR0FBRyxDQUFDO2FBQzNDLElBQUksSUFBSSxDQUFDLFdBQVcsRUFBRSxLQUFLLEdBQUc7WUFBRSxPQUFPLENBQUMsQ0FBQyxHQUFHLEdBQUcsQ0FBQzs7WUFDaEQsT0FBTyxDQUFDLENBQUMsR0FBRyxHQUFHLENBQUM7UUFDckIsT0FBTyxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxLQUFLLEVBQUUsT0FBTyxFQUFFLEVBQUUsTUFBTSxFQUFFLElBQUksRUFBRSxDQUFDO0lBQ2pGLENBQUM7SUFDRCxJQUFJLENBQUMsQ0FBQyxXQUFXLEVBQUUsS0FBSyxPQUFPLEVBQUUsQ0FBQztRQUNoQyxNQUFNLFVBQVUsR0FBRyxJQUFJLENBQUMsS0FBSyxDQUFDLE1BQU0sQ0FBQyxLQUFLLENBQUMsQ0FBQyxJQUFJLENBQUMsQ0FBQztRQUNsRCxPQUFPLEVBQUUsSUFBSSxFQUFFLE9BQU8sRUFBRSxJQUFJLEVBQUUsRUFBRSxJQUFJLEVBQUUsWUFBWSxFQUFFLEtBQUssRUFBRSxVQUFVLEVBQUUsRUFBRSxNQUFNLEVBQUUsSUFBSSxFQUFFLENBQUM7SUFDMUYsQ0FBQztJQUNELE1BQU0sRUFBRSxHQUFHLENBQUMsQ0FBQyxLQUFLLENBQUMsdURBQXVELENBQUMsQ0FBQztJQUM1RSxJQUFJLEVBQUUsRUFBRSxDQUFDO1FBQ1AsTUFBTSxDQUFDLEVBQUUsSUFBSSxFQUFFLElBQUksQ0FBQyxHQUFHLEVBQUUsQ0FBQztRQUMxQixNQUFNLGFBQWEsR0FBRyxJQUFJLENBQUMsV0FBVyxFQUFFLEtBQUssYUFBYSxDQUFDO1FBQzNELElBQUksT0FBTyxHQUEyQixhQUFhLENBQUMsQ0FBQyxDQUFDLEVBQUUsS0FBSyxFQUFFLEdBQUcsRUFBRSxNQUFNLEVBQUUsR0FBRyxFQUFFLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUUsR0FBRyxFQUFFLENBQUM7UUFDdkcsSUFBSSxPQUFPLEdBQUcsQ0FBQyxDQUFDO1FBQ2hCLElBQUksQ0FBQztZQUNILE1BQU0sUUFBUSxHQUFHLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLFlBQVksRUFBRSxJQUFJLENBQVEsQ0FBQztZQUNsRixJQUFJLFFBQVEsSUFBSSxRQUFRLENBQUMsU0FBUyxFQUFFLENBQUM7Z0JBQ25DLE1BQU0sS0FBSyxHQUFHLEtBQUssQ0FBQyxPQUFPLENBQUMsUUFBUSxDQUFDLFNBQVMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxRQUFRLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBQyxTQUFTLENBQUMsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFTLEVBQUUsRUFBRSxDQUFDLFFBQVEsQ0FBQyxTQUFTLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztnQkFDakosTUFBTSxHQUFHLEdBQUcsS0FBSyxDQUFDLFNBQVMsQ0FBQyxDQUFDLENBQU0sRUFBRSxFQUFFLENBQUMsV0FBVyxDQUFDLENBQUMsQ0FBQyxDQUFDLFFBQVEsQ0FBQyxhQUFhLENBQUMsQ0FBQyxDQUFDO2dCQUNoRixJQUFJLEdBQUcsSUFBSSxDQUFDO29CQUFFLE9BQU8sR0FBRyxHQUFHLENBQUM7Z0JBQzVCLE1BQU0sTUFBTSxHQUFHLE1BQUEsTUFBQSxLQUFLLENBQUMsT0FBTyxDQUFDLDBDQUFFLFNBQVMsbUNBQUksTUFBQSxLQUFLLENBQUMsT0FBTyxDQUFDLDBDQUFFLEtBQUssQ0FBQztnQkFDbEUsTUFBTSxHQUFHLEdBQUcsTUFBTSxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsQ0FBQztnQkFDbkMsSUFBSSxHQUFHLElBQUksSUFBSSxJQUFJLE9BQU8sR0FBRyxLQUFLLFFBQVEsSUFBSSxDQUFDLEtBQUssQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLEVBQUUsQ0FBQztvQkFDbEUsTUFBTSxDQUFDLEdBQUksR0FBVyxDQUFDLEtBQUssSUFBSSxJQUFJLENBQUMsQ0FBQyxDQUFFLEdBQVcsQ0FBQyxLQUFLLENBQUMsQ0FBQyxDQUFDLEdBQUcsQ0FBQztvQkFDaEUsSUFBSSxhQUFhLElBQUksQ0FBQyxPQUFPLElBQUksQ0FBQyxJQUFJLFFBQVEsSUFBSSxDQUFDLENBQUM7d0JBQUUsT0FBTyxHQUFHLEVBQUUsS0FBSyxFQUFFLE1BQU0sQ0FBRSxDQUFTLENBQUMsS0FBSyxDQUFDLElBQUksR0FBRyxFQUFFLE1BQU0sRUFBRSxNQUFNLENBQUUsQ0FBUyxDQUFDLE1BQU0sQ0FBQyxJQUFJLEdBQUcsRUFBRSxDQUFDO3lCQUNoSixJQUFJLENBQUMsYUFBYSxJQUFJLENBQUMsR0FBRyxJQUFJLENBQUMsSUFBSSxHQUFHLElBQUksQ0FBQyxDQUFDO3dCQUFFLE9BQU8sR0FBRyxFQUFFLENBQUMsRUFBRSxNQUFBLE1BQU0sQ0FBRSxDQUFTLENBQUMsQ0FBQyxDQUFDLG1DQUFJLEdBQUcsRUFBRSxDQUFDLEVBQUUsTUFBQSxNQUFNLENBQUUsQ0FBUyxDQUFDLENBQUMsQ0FBQyxtQ0FBSSxHQUFHLEVBQUUsQ0FBQztnQkFDbEksQ0FBQztZQUNILENBQUM7UUFDSCxDQUFDO1FBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQyxDQUFBLENBQUM7UUFDZCxJQUFJLElBQUksRUFBRSxDQUFDO1lBQ1QsTUFBTSxHQUFHLEdBQUcsTUFBTSxDQUFDLEtBQUssQ0FBQyxDQUFDO1lBQzFCLE1BQU0sQ0FBQyxHQUFHLElBQUksQ0FBQyxXQUFXLEVBQUUsQ0FBQztZQUM3QixJQUFJLGFBQWEsRUFBRSxDQUFDO2dCQUNsQixJQUFJLENBQUMsS0FBSyxPQUFPO29CQUFFLE9BQU8sQ0FBQyxLQUFLLEdBQUcsR0FBRyxDQUFDO3FCQUNsQyxJQUFJLENBQUMsS0FBSyxRQUFRO29CQUFFLE9BQU8sQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO3FCQUN6QyxJQUFJLENBQUMsS0FBSyxHQUFHO29CQUFFLE9BQU8sQ0FBQyxLQUFLLEdBQUcsR0FBRyxDQUFDO3FCQUNuQyxJQUFJLENBQUMsS0FBSyxHQUFHO29CQUFFLE9BQU8sQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDO1lBQzNDLENBQUM7aUJBQU0sQ0FBQztnQkFDTixJQUFJLENBQUMsS0FBSyxHQUFHO29CQUFFLE9BQU8sQ0FBQyxDQUFDLEdBQUcsR0FBRyxDQUFDO3FCQUMxQixJQUFJLENBQUMsS0FBSyxHQUFHO29CQUFFLE9BQU8sQ0FBQyxDQUFDLEdBQUcsR0FBRyxDQUFDO1lBQ3RDLENBQUM7UUFDSCxDQUFDO2FBQU0sSUFBSSxPQUFPLEtBQUssS0FBSyxRQUFRLElBQUksS0FBSyxLQUFLLElBQUksSUFBSSxDQUFDLEtBQUssQ0FBQyxPQUFPLENBQUMsS0FBSyxDQUFDLEVBQUUsQ0FBQztZQUNoRixNQUFNLENBQUMsR0FBRyxLQUFnQyxDQUFDO1lBQzNDLElBQUksYUFBYSxFQUFFLENBQUM7Z0JBQ2xCLElBQUksQ0FBQyxDQUFDLEtBQUssS0FBSyxTQUFTO29CQUFFLE9BQU8sQ0FBQyxLQUFLLEdBQUcsTUFBTSxDQUFDLENBQUMsQ0FBQyxLQUFLLENBQUMsSUFBSSxHQUFHLENBQUM7Z0JBQ2xFLElBQUksQ0FBQyxDQUFDLE1BQU0sS0FBSyxTQUFTO29CQUFFLE9BQU8sQ0FBQyxNQUFNLEdBQUcsTUFBTSxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsSUFBSSxHQUFHLENBQUM7WUFDdkUsQ0FBQztpQkFBTSxDQUFDO2dCQUNOLElBQUksQ0FBQyxDQUFDLENBQUMsS0FBSyxTQUFTO29CQUFFLE9BQU8sQ0FBQyxDQUFDLEdBQUcsTUFBQSxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxtQ0FBSSxHQUFHLENBQUM7Z0JBQ3RELElBQUksQ0FBQyxDQUFDLENBQUMsS0FBSyxTQUFTO29CQUFFLE9BQU8sQ0FBQyxDQUFDLEdBQUcsTUFBQSxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxtQ0FBSSxHQUFHLENBQUM7WUFDeEQsQ0FBQztRQUNILENBQUM7UUFDRCxNQUFNLElBQUksR0FBRyxhQUFhLENBQUMsQ0FBQyxDQUFDLFNBQVMsQ0FBQyxDQUFDLENBQUMsU0FBUyxDQUFDO1FBQ25ELE9BQU8sRUFBRSxJQUFJLEVBQUUsY0FBYyxPQUFPLGNBQWMsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxPQUFPLEVBQUUsRUFBRSxNQUFNLEVBQUUsSUFBSSxFQUFFLENBQUM7SUFDM0csQ0FBQztJQUNELE1BQU0sSUFBSSxHQUFHLFlBQVksSUFBSyxPQUFPLEtBQWdCLENBQUM7SUFDdEQsTUFBTSxTQUFTLEdBQUcsSUFBSSxLQUFLLFFBQVEsQ0FBQyxDQUFDLENBQUMsVUFBVSxDQUFDLENBQUMsQ0FBQyxJQUFJLEtBQUssU0FBUyxDQUFDLENBQUMsQ0FBQyxZQUFZLENBQUMsQ0FBQyxDQUFDLElBQUksS0FBSyxRQUFRLENBQUMsQ0FBQyxDQUFDLFdBQVcsQ0FBQyxDQUFDLENBQUMsSUFBSSxLQUFLLFNBQVMsQ0FBQyxDQUFDLENBQUMsWUFBWSxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUM7SUFDbEssT0FBTyxFQUFFLElBQUksRUFBRSxDQUFDLEVBQUUsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxLQUFLLEVBQUUsRUFBRSxNQUFNLEVBQUUsSUFBSSxFQUFFLENBQUM7QUFDckUsQ0FBQztBQUVELDJFQUEyRTtBQUMzRSxTQUFnQixrQkFBa0IsQ0FBQyxVQUFrQixFQUFFLEtBQWM7SUFDbkUsSUFBSSxLQUFLLEtBQUssSUFBSSxJQUFJLE9BQU8sS0FBSyxLQUFLLFFBQVEsSUFBSSxLQUFLLENBQUMsT0FBTyxDQUFDLEtBQUssQ0FBQyxFQUFFLENBQUM7UUFDeEUsT0FBTyxDQUFDLEVBQUUsSUFBSSxFQUFFLFVBQVUsRUFBRSxLQUFLLEVBQUUsQ0FBQyxDQUFDO0lBQ3ZDLENBQUM7SUFDRCxNQUFNLEdBQUcsR0FBNEMsRUFBRSxDQUFDO0lBQ3hELEtBQUssTUFBTSxHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxLQUFnQyxDQUFDLEVBQUUsQ0FBQztRQUNoRSxNQUFNLENBQUMsR0FBSSxLQUFpQyxDQUFDLEdBQUcsQ0FBQyxDQUFDO1FBQ2xELE1BQU0sT0FBTyxHQUFHLFVBQVUsQ0FBQyxDQUFDLENBQUMsR0FBRyxVQUFVLElBQUksR0FBRyxFQUFFLENBQUMsQ0FBQyxDQUFDLEdBQUcsQ0FBQztRQUMxRCxJQUFJLENBQUMsS0FBSyxJQUFJLElBQUksT0FBTyxDQUFDLEtBQUssUUFBUSxJQUFJLENBQUMsS0FBSyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsSUFBSyxDQUFZLENBQUMsV0FBVyxLQUFLLE1BQU0sRUFBRSxDQUFDO1lBQ3JHLEdBQUcsQ0FBQyxJQUFJLENBQUMsR0FBRyxrQkFBa0IsQ0FBQyxPQUFPLEVBQUUsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUM5QyxDQUFDO2FBQU0sQ0FBQztZQUNOLEdBQUcsQ0FBQyxJQUFJLENBQUMsRUFBRSxJQUFJLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxDQUFDLEVBQUUsQ0FBQyxDQUFDO1FBQ3hDLENBQUM7SUFDSCxDQUFDO0lBQ0QsT0FBTyxHQUFHLENBQUM7QUFDYixDQUFDO0FBRUQsb0ZBQW9GO0FBQ3BGLFNBQWdCLHNCQUFzQixDQUFDLFFBQWdCO0lBQ3JELElBQUksQ0FBQztRQUNILE1BQU0sQ0FBQyxPQUFPLENBQUMsU0FBUyxDQUFDLDJCQUEyQixFQUFFLFFBQVEsQ0FBQyxDQUFDO0lBQ2xFLENBQUM7SUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDLENBQUEsQ0FBQztJQUNkLElBQUksQ0FBQztRQUNILE1BQU0sQ0FBQyxPQUFPLENBQUMsU0FBUyxDQUFDLHlCQUF5QixFQUFFLFFBQVEsQ0FBQyxDQUFDO0lBQ2hFLENBQUM7SUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDLENBQUEsQ0FBQztBQUNoQixDQUFDO0FBRUQsK0VBQStFO0FBQy9FLFNBQWdCLFdBQVcsQ0FBQyxDQUFTO0lBQ25DLElBQUksT0FBTyxDQUFDLEtBQUssUUFBUTtRQUFFLE9BQU8sS0FBSyxDQUFDO0lBQ3hDLE1BQU0sQ0FBQyxHQUFHLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztJQUNuQixJQUFJLENBQUMsQ0FBQyxNQUFNLEtBQUssQ0FBQztRQUFFLE9BQU8sSUFBSSxDQUFDO0lBQ2hDLElBQUksQ0FBQyxDQUFDLE1BQU0sR0FBRyxFQUFFO1FBQUUsT0FBTyxLQUFLLENBQUM7SUFDaEMsSUFBSSx1QkFBdUIsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDO1FBQUUsT0FBTyxJQUFJLENBQUM7SUFDakQsSUFBSSx1QkFBdUIsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDLE1BQU0sSUFBSSxHQUFHO1FBQUUsT0FBTyxJQUFJLENBQUM7SUFDcEUsT0FBTyxLQUFLLENBQUM7QUFDZixDQUFDO0FBRUQ7OztHQUdHO0FBQ0gsU0FBZ0IsWUFBWSxDQUFDLElBQVk7SUFDdkMsTUFBTSxDQUFDLEdBQUcsSUFBSSxDQUFDLElBQUksRUFBRSxDQUFDLE9BQU8sQ0FBQyxLQUFLLEVBQUUsR0FBRyxDQUFDLENBQUM7SUFDMUMsSUFBSSxDQUFDLENBQUM7UUFBRSxPQUFPLENBQUMsQ0FBQztJQUNqQixJQUFJLENBQUMsQ0FBQyxVQUFVLENBQUMsT0FBTyxDQUFDO1FBQUUsT0FBTyxDQUFDLENBQUM7SUFDcEMsTUFBTSxTQUFTLEdBQUcsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxNQUFNLEVBQUUsRUFBRSxDQUFDLENBQUM7SUFDeEMsSUFBSSxTQUFTLENBQUMsVUFBVSxDQUFDLFNBQVMsQ0FBQztRQUFFLE9BQU8sUUFBUSxTQUFTLEVBQUUsQ0FBQztJQUNoRSxPQUFPLGVBQWUsU0FBUyxFQUFFLENBQUM7QUFDcEMsQ0FBQztBQUVELGdIQUFnSDtBQUNoSCxTQUFnQixzQkFBc0IsQ0FBQyxDQUFTO0lBQzlDLE1BQU0sQ0FBQyxHQUFHLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxPQUFPLENBQUMsS0FBSyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQ3ZDLElBQUksQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUM7UUFBRSxPQUFPLENBQUMsSUFBSSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7SUFDdEQsSUFBSSxDQUFDLENBQUMsUUFBUSxDQUFDLEdBQUcsQ0FBQyxJQUFJLFlBQVksQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDO1FBQUUsT0FBTyxZQUFZLENBQUMsQ0FBQyxDQUFDLENBQUM7SUFDcEUsT0FBTyxDQUFDLENBQUM7QUFDWCxDQUFDO0FBRUQsc0ZBQXNGO0FBQ3RGLFNBQWdCLDBDQUEwQyxDQUN4RCxRQUFhLEVBQ2IsUUFBZ0I7SUFFaEIsSUFBSSxLQUFLLEdBQUcsUUFBUSxJQUFJLFFBQVEsQ0FBQyxTQUFTLENBQUM7SUFDM0MsSUFBSSxDQUFDLEtBQUs7UUFBRSxPQUFPLElBQUksQ0FBQztJQUN4QixJQUFJLENBQUMsS0FBSyxDQUFDLE9BQU8sQ0FBQyxLQUFLLENBQUMsRUFBRSxDQUFDO1FBQzFCLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxPQUFPLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxRQUFRLENBQUMsQ0FBQyxFQUFFLEVBQUUsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsRUFBRSxFQUFFLENBQUMsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDO1FBQ2pILEtBQUssR0FBRyxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLEVBQUUsQ0FBRSxLQUFhLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztJQUM3QyxDQUFDO0lBQ0QsTUFBTSxLQUFLLEdBQUcsTUFBTSxDQUFDLFFBQVEsQ0FBQyxDQUFDLFdBQVcsRUFBRSxDQUFDO0lBQzdDLEtBQUssSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUMsR0FBRyxLQUFLLENBQUMsTUFBTSxFQUFFLENBQUMsRUFBRSxFQUFFLENBQUM7UUFDdEMsTUFBTSxJQUFJLEdBQUcsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDO1FBQ3RCLE1BQU0sUUFBUSxHQUFHLElBQUksSUFBSSxDQUFDLElBQUksQ0FBQyxTQUFTLEtBQUssU0FBUyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLENBQUM7UUFDdEYsSUFBSSxDQUFDLFFBQVEsSUFBSSxPQUFPLFFBQVEsS0FBSyxRQUFRO1lBQUUsU0FBUztRQUN4RCxLQUFLLE1BQU0sR0FBRyxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQztZQUN4QyxJQUFJLEdBQUcsQ0FBQyxVQUFVLENBQUMsSUFBSSxDQUFDO2dCQUFFLFNBQVM7WUFDbkMsTUFBTSxJQUFJLEdBQUcsUUFBUSxDQUFDLEdBQUcsQ0FBQyxDQUFDO1lBQzNCLE1BQU0sV0FBVyxHQUFHLElBQUksSUFBSSxPQUFPLElBQUksS0FBSyxRQUFRLElBQUksQ0FBQyxJQUFJLENBQUMsUUFBUSxJQUFJLElBQUksSUFBSSxJQUFJLENBQUMsSUFBSSxLQUFLLFVBQVUsSUFBSSwyQkFBMkIsQ0FBQyxJQUFJLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDbkssSUFBSSxDQUFDLFdBQVc7Z0JBQUUsU0FBUztZQUMzQixNQUFNLElBQUksR0FBRyxHQUFHLENBQUMsV0FBVyxFQUFFLENBQUM7WUFDL0IsSUFBSSxJQUFJLEtBQUssS0FBSyxJQUFJLElBQUksQ0FBQyxRQUFRLENBQUMsS0FBSyxDQUFDLElBQUksS0FBSyxDQUFDLFFBQVEsQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDO2dCQUNuRSxNQUFNLENBQUMsR0FBRyxJQUFXLENBQUM7Z0JBQ3RCLElBQUksUUFBUSxHQUFHLENBQUMsSUFBSSxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUMsQ0FBQyxVQUFVLENBQUM7Z0JBQ3pELElBQUksR0FBRyxDQUFDLFdBQVcsRUFBRSxLQUFLLGFBQWE7b0JBQUUsUUFBUSxHQUFHLGdCQUFnQixDQUFDO2dCQUNyRSxPQUFPO29CQUNMLEtBQUssRUFBRSxDQUFDO29CQUNSLFNBQVMsRUFBRSxjQUFjLENBQUMsY0FBYyxHQUFHLEVBQUU7b0JBQzdDLE9BQU8sRUFBRSxhQUFhLENBQUMsVUFBVSxHQUFHLEVBQUU7b0JBQ3RDLGFBQWEsRUFBRSxhQUFhLENBQUMsSUFBSSxHQUFHLEVBQUU7b0JBQ3RDLFFBQVE7b0JBQ1IsT0FBTyxFQUFFLElBQUk7aUJBQ2QsQ0FBQztZQUNKLENBQUM7UUFDSCxDQUFDO0lBQ0gsQ0FBQztJQUNELE9BQU8sSUFBSSxDQUFDO0FBQ2QsQ0FBQztBQUVELHNGQUFzRjtBQUN0RixTQUFnQixZQUFZLENBQUMsQ0FBVTtJQUNyQyxJQUFJLENBQUMsSUFBSSxJQUFJLElBQUksT0FBTyxDQUFDLEtBQUssUUFBUSxJQUFJLE9BQU8sSUFBSyxDQUFZO1FBQUUsT0FBUSxDQUF3QixDQUFDLEtBQUssQ0FBQztJQUMzRyxPQUFPLENBQUMsQ0FBQztBQUNYLENBQUM7QUFFRCxzRkFBc0Y7QUFDL0UsS0FBSyxVQUFVLHFCQUFxQixDQUFDLGdCQUF3QjtJQU1sRSxNQUFNLE9BQU8sR0FBRztRQUNkLElBQUksRUFBRSxNQUFNLENBQUMsT0FBTyxDQUFDLElBQUk7UUFDekIsSUFBSSxFQUFFLE1BQU0sQ0FBQyxPQUFPLENBQUMsSUFBSTtRQUN6QixJQUFJLEVBQUUsTUFBTSxDQUFDLE9BQU8sQ0FBQyxJQUFJO1FBQ3pCLE1BQU0sRUFBRSxNQUFNLENBQUMsT0FBTyxDQUFDLE1BQU07S0FDOUIsQ0FBQztJQUNGLE1BQU0sTUFBTSxHQUFHLEVBQUUsT0FBTyxFQUFFLE1BQU0sQ0FBQyxHQUFHLENBQUMsT0FBTyxFQUFFLGdCQUFnQixFQUFFLENBQUM7SUFDakUsSUFBSSxLQUFLLEdBQUcsS0FBSyxDQUFDO0lBQ2xCLElBQUksQ0FBQztRQUNILEtBQUssR0FBRyxDQUFDLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLGFBQWEsQ0FBQyxDQUFDLEtBQUssSUFBSSxDQUFDO0lBQzFFLENBQUM7SUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDLENBQUEsQ0FBQztJQUNkLElBQUksWUFBZ0MsQ0FBQztJQUNyQyxJQUFJLFFBQTRCLENBQUM7SUFDakMsSUFBSSxDQUFDO1FBQ0gsTUFBTSxJQUFJLEdBQUcsQ0FBQyxNQUFNLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLE9BQU8sRUFBRSxpQkFBaUIsQ0FBQyxDQUFZLENBQUM7UUFDbkYsSUFBSSxJQUFJLElBQUksT0FBTyxJQUFJLEtBQUssUUFBUSxFQUFFLENBQUM7WUFDckMsTUFBTSxDQUFDLEdBQUcsSUFBK0IsQ0FBQztZQUMxQyxNQUFNLENBQUMsR0FBRyxZQUFZLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDO1lBQy9CLE1BQU0sQ0FBQyxHQUFHLFlBQVksQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUM7WUFDL0IsSUFBSSxPQUFPLENBQUMsS0FBSyxRQUFRO2dCQUFFLFlBQVksR0FBRyxDQUFDLENBQUM7WUFDNUMsSUFBSSxPQUFPLENBQUMsS0FBSyxRQUFRO2dCQUFFLFFBQVEsR0FBRyxDQUFDLENBQUM7UUFDMUMsQ0FBQztJQUNILENBQUM7SUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDLENBQUEsQ0FBQztJQUNkLElBQUksU0FBUyxHQUFhLEVBQUUsQ0FBQztJQUM3QixJQUFJLENBQUM7UUFDSCxTQUFTLEdBQUcsTUFBTSxDQUFDLFNBQVMsQ0FBQyxXQUFXLENBQUMsTUFBTSxDQUFDLElBQUksRUFBRSxDQUFDO0lBQ3pELENBQUM7SUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDLENBQUEsQ0FBQztJQUNkLE9BQU87UUFDTCxPQUFPO1FBQ1AsTUFBTTtRQUNOLEtBQUssRUFBRSxFQUFFLEtBQUssRUFBRSxZQUFZLEVBQUUsUUFBUSxFQUFFO1FBQ3hDLFNBQVMsRUFBRSxFQUFFLFNBQVMsRUFBRTtLQUN6QixDQUFDO0FBQ0osQ0FBQztBQVVEOzs7R0FHRztBQUNJLEtBQUssVUFBVSwwQkFBMEIsQ0FBQyxPQUloRDtJQUNDLE1BQU0sTUFBTSxHQUFHLE9BQU8sQ0FBQyxJQUFJLElBQUksSUFBSSxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsT0FBTyxDQUFDLElBQUksQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7SUFDdkUsTUFBTSxLQUFLLEdBQUcsT0FBTyxDQUFDLEdBQUcsSUFBSSxJQUFJLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztJQUNwRSxNQUFNLE1BQU0sR0FBRyxPQUFPLENBQUMsSUFBSSxJQUFJLElBQUksQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLE9BQU8sQ0FBQyxJQUFJLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO0lBQ3ZFLE1BQU0sQ0FBQyxHQUFHLENBQUMsTUFBTSxFQUFFLEtBQUssRUFBRSxNQUFNLENBQUMsQ0FBQyxNQUFNLENBQUMsT0FBTyxDQUFDLENBQUMsTUFBTSxDQUFDO0lBQ3pELElBQUksQ0FBQyxLQUFLLENBQUM7UUFBRSxNQUFNLElBQUksS0FBSyxDQUFDLDJDQUEyQyxDQUFDLENBQUM7SUFFMUUsSUFBSSxJQUFJLEdBQUcsRUFBRSxDQUFDO0lBQ2QsSUFBSSxNQUFNLEVBQUUsQ0FBQztRQUNYLElBQUksR0FBRyxvQkFBb0IsQ0FBQyxNQUFNLEVBQUUsTUFBTSxDQUFDLENBQUM7SUFDOUMsQ0FBQztTQUFNLElBQUksS0FBSyxFQUFFLENBQUM7UUFDakIsTUFBTSxLQUFLLEdBQUcsS0FBSyxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxZQUFZLENBQUMsS0FBSyxDQUFDLENBQUM7UUFDdEUsTUFBTSxRQUFRLEdBQUcsQ0FBQyxNQUFNLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLFVBQVUsRUFBRSxZQUFZLEVBQUUsS0FBSyxDQUFDLENBQWtCLENBQUM7UUFDbEcsSUFBSSxDQUFDLFFBQVE7WUFBRSxNQUFNLElBQUksS0FBSyxDQUFDLG9DQUFvQyxLQUFLLEVBQUUsQ0FBQyxDQUFDO1FBQzVFLElBQUksR0FBRyxNQUFNLENBQUMsUUFBUSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7SUFDakMsQ0FBQztTQUFNLENBQUM7UUFDTixNQUFNLEtBQUssR0FBRyxzQkFBc0IsQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUM3QyxJQUFJLFFBQVEsR0FBRyxDQUFDLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLFlBQVksRUFBRSxLQUFLLENBQUMsQ0FBa0IsQ0FBQztRQUNoRyxJQUFJLENBQUMsUUFBUTtZQUFFLFFBQVEsR0FBRyxDQUFDLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLFlBQVksRUFBRSxNQUFNLENBQUMsQ0FBa0IsQ0FBQztRQUM1RyxJQUFJLENBQUMsUUFBUTtZQUFFLE1BQU0sSUFBSSxLQUFLLENBQUMscUNBQXFDLE1BQU0sRUFBRSxDQUFDLENBQUM7UUFDOUUsSUFBSSxHQUFHLE1BQU0sQ0FBQyxRQUFRLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztJQUNqQyxDQUFDO0lBRUQsSUFBSSxHQUFHLEdBQWtCLElBQUksQ0FBQztJQUM5QixJQUFJLE1BQU0sR0FBa0IsSUFBSSxDQUFDO0lBQ2pDLElBQUksQ0FBQztRQUNILEdBQUcsR0FBRyxDQUFDLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLFdBQVcsRUFBRSxJQUFJLENBQUMsQ0FBa0IsQ0FBQztJQUN2RixDQUFDO0lBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztRQUNYLEdBQUcsR0FBRyxJQUFJLENBQUM7SUFDYixDQUFDO0lBQ0QsSUFBSSxDQUFDO1FBQ0gsTUFBTSxHQUFHLENBQUMsTUFBTSxNQUFNLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQyxVQUFVLEVBQUUsWUFBWSxFQUFFLElBQUksQ0FBQyxDQUFrQixDQUFDO0lBQzNGLENBQUM7SUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1FBQ1gsTUFBTSxHQUFHLElBQUksQ0FBQztJQUNoQixDQUFDO0lBQ0QsSUFBSSxXQUErQixDQUFDO0lBQ3BDLElBQUksSUFBd0IsQ0FBQztJQUM3QixJQUFJLENBQUM7UUFDSCxNQUFNLElBQUksR0FBRyxDQUFDLE1BQU0sTUFBTSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsVUFBVSxFQUFFLGtCQUFrQixFQUFFLElBQUksQ0FBQyxDQUFtQyxDQUFDO1FBQ3BILElBQUksSUFBSSxFQUFFLENBQUM7WUFDVCxJQUFJLEdBQUcsSUFBSSxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxDQUFDLFNBQVMsQ0FBQztZQUN6RCxNQUFNLENBQUMsR0FBRyxJQUFJLENBQUMsSUFBSSxJQUFJLElBQUksQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLEdBQUcsSUFBSSxJQUFJLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztZQUMzRixXQUFXO2dCQUNULElBQUksQ0FBQyxXQUFXLElBQUksSUFBSTtvQkFDdEIsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsV0FBVyxDQUFDO29CQUMxQixDQUFDLENBQUMsQ0FBQzt3QkFDRCxDQUFDLENBQUMsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxVQUFVLEVBQUUsRUFBRSxDQUFDO3dCQUMzQixDQUFDLENBQUMsU0FBUyxDQUFDO1FBQ3BCLENBQUM7SUFDSCxDQUFDO0lBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQyxDQUFBLENBQUM7SUFDZCxPQUFPLEVBQUUsSUFBSSxFQUFFLEdBQUcsRUFBRSxNQUFNLEVBQUUsV0FBVyxFQUFFLElBQUksRUFBRSxDQUFDO0FBQ2xELENBQUM7QUFFRCw4RkFBOEY7QUFDOUYsU0FBZ0Isb0JBQW9CLENBQUMsS0FBYyxFQUFFLFNBQWlCOztJQUNwRSxJQUFJLElBQVksQ0FBQztJQUNqQixJQUFJLEtBQUssSUFBSSxJQUFJLElBQUksT0FBTyxLQUFLLEtBQUssUUFBUSxJQUFJLENBQUMsVUFBVSxJQUFJLEtBQUssSUFBSSxNQUFNLElBQUksS0FBSyxDQUFDLEVBQUUsQ0FBQztRQUMzRixJQUFJLEdBQUcsTUFBTSxDQUFDLE1BQUMsS0FBYSxDQUFDLElBQUksbUNBQUssS0FBYSxDQUFDLFFBQVEsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQ3ZFLENBQUM7U0FBTSxJQUFJLE9BQU8sS0FBSyxLQUFLLFFBQVEsRUFBRSxDQUFDO1FBQ3JDLElBQUksR0FBRyxLQUFLLENBQUMsSUFBSSxFQUFFLENBQUM7SUFDdEIsQ0FBQztTQUFNLENBQUM7UUFDTixNQUFNLElBQUksS0FBSyxDQUFDLEdBQUcsU0FBUyx3REFBd0QsQ0FBQyxDQUFDO0lBQ3hGLENBQUM7SUFDRCxJQUFJLENBQUMsV0FBVyxDQUFDLElBQUksQ0FBQztRQUFFLE1BQU0sSUFBSSxLQUFLLENBQUMsR0FBRyxTQUFTLG9EQUFvRCxJQUFJLENBQUMsTUFBTSxFQUFFLENBQUMsQ0FBQztJQUN2SCxPQUFPLElBQUksQ0FBQztBQUNkLENBQUM7QUFFRDs7O0dBR0c7QUFDSSxLQUFLLFVBQVUsc0JBQXNCLENBQUMsYUFBcUI7O0lBQ2hFLE1BQU0sQ0FBQyxHQUFHLE1BQU0sQ0FBQyxhQUFhLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztJQUN2QyxJQUFJLENBQUMsQ0FBQztRQUFFLE1BQU0sSUFBSSxLQUFLLENBQUMscUJBQXFCLENBQUMsQ0FBQztJQUMvQyxJQUFJLENBQUMsQ0FBQyxRQUFRLENBQUMsR0FBRyxDQUFDO1FBQUUsT0FBTyxDQUFDLENBQUM7SUFDOUIsSUFBSSxJQUFJLEdBQVEsSUFBSSxDQUFDO0lBQ3JCLElBQUksQ0FBQztRQUNILElBQUksR0FBRyxNQUFNLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLFVBQVUsRUFBRSxrQkFBa0IsRUFBRSxDQUFDLENBQUMsQ0FBQztJQUN6RSxDQUFDO0lBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztRQUNYLE1BQU0sSUFBSSxLQUFLLENBQUMsa0NBQWtDLENBQUMsRUFBRSxDQUFDLENBQUM7SUFDekQsQ0FBQztJQUNELElBQUksQ0FBQyxJQUFJLElBQUksQ0FBQyxJQUFJLENBQUMsSUFBSSxJQUFJLElBQUksSUFBSSxJQUFJLENBQUMsUUFBUSxJQUFJLElBQUksQ0FBQyxFQUFFLENBQUM7UUFDMUQsTUFBTSxJQUFJLEtBQUssQ0FBQyxvQkFBb0IsQ0FBQyxFQUFFLENBQUMsQ0FBQztJQUMzQyxDQUFDO0lBQ0QsTUFBTSxRQUFRLEdBQUcsTUFBTSxDQUFDLE1BQUEsSUFBSSxDQUFDLElBQUksbUNBQUksSUFBSSxDQUFDLFFBQVEsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQzNELE1BQU0sVUFBVSxHQUFHLGdCQUFnQixDQUFDO0lBQ3BDLElBQUksSUFBSSxDQUFDLFNBQVMsSUFBSSxPQUFPLElBQUksQ0FBQyxTQUFTLEtBQUssUUFBUSxFQUFFLENBQUM7UUFDekQsS0FBSyxNQUFNLEdBQUcsSUFBSSxNQUFNLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxTQUFTLENBQUMsRUFBRSxDQUFDO1lBQzlDLE1BQU0sR0FBRyxHQUFHLElBQUksQ0FBQyxTQUFTLENBQUMsR0FBRyxDQUFDLENBQUM7WUFDaEMsSUFBSSxHQUFHLElBQUksR0FBRyxDQUFDLElBQUksSUFBSSxNQUFNLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxDQUFDLFdBQVcsRUFBRSxLQUFLLFVBQVUsRUFBRSxDQUFDO2dCQUNyRSxPQUFPLE1BQU0sQ0FBQyxNQUFBLEdBQUcsQ0FBQyxJQUFJLG1DQUFJLEdBQUcsQ0FBQyxRQUFRLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztZQUNqRCxDQUFDO1FBQ0gsQ0FBQztJQUNILENBQUM7SUFDRCxNQUFNLE9BQU8sR0FBRyxJQUFJLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxDQUFDLFdBQVcsRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7SUFDakUsSUFBSSxPQUFPLENBQUMsUUFBUSxDQUFDLE9BQU8sQ0FBQztRQUFFLE9BQU8sUUFBUSxHQUFHLFFBQVEsQ0FBQztJQUMxRCxNQUFNLElBQUksS0FBSyxDQUFDLHFEQUFxRCxDQUFDLEVBQUUsQ0FBQyxDQUFDO0FBQzVFLENBQUM7QUFFRCxrRUFBa0U7QUFDbEUsU0FBZ0IsOEJBQThCLENBQUMsUUFBZ0I7SUFDN0QsTUFBTSxDQUFDLEdBQUcsTUFBTSxDQUFDLFFBQVEsQ0FBQyxDQUFDLFdBQVcsRUFBRSxDQUFDO0lBQ3pDLElBQUksQ0FBQyxDQUFDLFFBQVEsQ0FBQyxhQUFhLENBQUMsSUFBSSxDQUFDLEtBQUssZ0JBQWdCO1FBQUUsT0FBTyxFQUFFLE9BQU8sRUFBRSxDQUFDLE1BQU0sRUFBRSxNQUFNLEVBQUUsT0FBTyxFQUFFLE9BQU8sQ0FBQyxFQUFFLENBQUM7SUFDaEgsSUFBSSxDQUFDLENBQUMsUUFBUSxDQUFDLFNBQVMsQ0FBQyxJQUFJLENBQUMsQ0FBQyxRQUFRLENBQUMsWUFBWSxDQUFDO1FBQUUsT0FBTyxFQUFFLE9BQU8sRUFBRSxDQUFDLE1BQU0sRUFBRSxNQUFNLEVBQUUsT0FBTyxFQUFFLE9BQU8sQ0FBQyxFQUFFLENBQUM7SUFDOUcsSUFBSSxDQUFDLENBQUMsUUFBUSxDQUFDLFFBQVEsQ0FBQztRQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsQ0FBQyxTQUFTLENBQUMsRUFBRSxDQUFDO0lBQzFELElBQUksQ0FBQyxDQUFDLFFBQVEsQ0FBQyxPQUFPLENBQUM7UUFBRSxPQUFPLEVBQUUsT0FBTyxFQUFFLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQztJQUN4RCxJQUFJLENBQUMsQ0FBQyxRQUFRLENBQUMsVUFBVSxDQUFDO1FBQUUsT0FBTyxFQUFFLE9BQU8sRUFBRSxDQUFDLE1BQU0sRUFBRSxTQUFTLENBQUMsRUFBRSxDQUFDO0lBQ3BFLElBQUksQ0FBQyxDQUFDLFFBQVEsQ0FBQyxhQUFhLENBQUMsSUFBSSxDQUFDLENBQUMsUUFBUSxDQUFDLE9BQU8sQ0FBQztRQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsQ0FBQyxRQUFRLEVBQUUsT0FBTyxDQUFDLEVBQUUsQ0FBQztJQUM5RixJQUFJLENBQUMsQ0FBQyxRQUFRLENBQUMsV0FBVyxDQUFDO1FBQUUsT0FBTyxFQUFFLE9BQU8sRUFBRSxDQUFDLE1BQU0sRUFBRSxNQUFNLEVBQUUsTUFBTSxDQUFDLEVBQUUsQ0FBQztJQUMxRSxJQUFJLENBQUMsQ0FBQyxRQUFRLENBQUMsTUFBTSxDQUFDO1FBQUUsT0FBTyxFQUFFLE9BQU8sRUFBRSxDQUFDLE1BQU0sRUFBRSxNQUFNLENBQUMsRUFBRSxDQUFDO0lBQzdELE9BQU8sRUFBRSxPQUFPLEVBQUUsQ0FBQyxNQUFNLEVBQUUsTUFBTSxFQUFFLFNBQVMsRUFBRSxRQUFRLENBQUMsRUFBRSxDQUFDO0FBQzVELENBQUM7QUFFRDtzREFDc0Q7QUFDdEQsU0FBZ0IsZUFBZSxDQUFDLEtBQWMsRUFBRSxZQUFxQixFQUFFLFlBQXFCO0lBQzFGLE1BQU0sSUFBSSxHQUFHLFlBQVksSUFBSSxJQUFJLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxZQUFZLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO0lBQ25GLElBQUksSUFBSSxDQUFDLFFBQVEsQ0FBQyxhQUFhLENBQUM7UUFBRSxPQUFPLGdCQUFnQixDQUFDO0lBQzFELElBQUksSUFBSSxLQUFLLE9BQU87UUFBRSxPQUFPLFVBQVUsQ0FBQztJQUN4QyxJQUFJLElBQUksQ0FBQyxRQUFRLENBQUMsU0FBUyxDQUFDO1FBQUUsT0FBTyxVQUFVLENBQUM7SUFDaEQsSUFBSSxJQUFJLEtBQUssUUFBUTtRQUFFLE9BQU8sV0FBVyxDQUFDO0lBQzFDLElBQUksWUFBWSxJQUFJLE9BQU8sWUFBWSxLQUFLLFFBQVEsSUFBSSxZQUFZLENBQUMsVUFBVSxDQUFDLEtBQUssQ0FBQztRQUFFLE9BQU8sWUFBWSxDQUFDO0lBQzVHLElBQUksS0FBSyxLQUFLLElBQUksSUFBSSxLQUFLLEtBQUssU0FBUztRQUFFLE9BQU8sWUFBWSxJQUFJLFdBQVcsQ0FBQztJQUM5RSxJQUFJLE9BQU8sS0FBSyxLQUFLLFNBQVM7UUFBRSxPQUFPLFlBQVksQ0FBQztJQUNwRCxJQUFJLE9BQU8sS0FBSyxLQUFLLFFBQVE7UUFBRSxPQUFPLE1BQU0sQ0FBQyxTQUFTLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLFlBQVksQ0FBQyxDQUFDLENBQUMsVUFBVSxDQUFDO0lBQzFGLElBQUksT0FBTyxLQUFLLEtBQUssUUFBUTtRQUFFLE9BQU8sV0FBVyxDQUFDO0lBQ2xELElBQUksT0FBTyxLQUFLLEtBQUssUUFBUSxJQUFJLEtBQUssS0FBSyxJQUFJLElBQUksVUFBVSxJQUFJLEtBQUs7UUFBRSxPQUFRLFlBQXVCLElBQUksVUFBVSxDQUFDO0lBQ3RILE9BQVEsWUFBdUIsSUFBSSxXQUFXLENBQUM7QUFDakQsQ0FBQztBQUVELGdFQUFnRTtBQUN6RCxLQUFLLFVBQVUsc0JBQXNCLENBQzFDLFdBQTRCLEVBQzVCLElBQWtHOztJQUVsRyxJQUFJLE9BQU8sV0FBVyxLQUFLLFFBQVEsRUFBRSxDQUFDO1FBQ3BDLE1BQU0sSUFBSSxHQUFHLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFdBQVcsS0FBSSxFQUFFLENBQUM7UUFDckMsTUFBTSxHQUFHLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBQyxXQUFXLENBQUMsQ0FBQztRQUNwQyxJQUFJLEdBQUcsR0FBRyxDQUFDLElBQUksR0FBRyxJQUFJLElBQUksQ0FBQyxNQUFNO1lBQUUsTUFBTSxJQUFJLEtBQUssQ0FBQyxjQUFjLFdBQVcsa0JBQWtCLElBQUksQ0FBQyxNQUFNLFNBQVMsQ0FBQyxDQUFDO1FBQ3BILE1BQU0sQ0FBQyxHQUFHLE1BQUEsSUFBSSxDQUFDLEdBQUcsQ0FBQyxDQUFDLElBQUksbUNBQUksTUFBQyxJQUFJLENBQUMsR0FBRyxDQUFTLENBQUMsS0FBSywwQ0FBRSxJQUFJLENBQUM7UUFDM0QsSUFBSSxDQUFDLENBQUM7WUFBRSxNQUFNLElBQUksS0FBSyxDQUFDLFdBQVcsR0FBRyxlQUFlLENBQUMsQ0FBQztRQUN2RCxNQUFNLFFBQVEsR0FBRyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDbEMsSUFBSSxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxTQUFTLEtBQUksSUFBSSxDQUFDLFNBQVMsQ0FBQyxXQUFXLEVBQUUsQ0FBQyxRQUFRLENBQUMsYUFBYSxDQUFDLElBQUksQ0FBQyxRQUFRLENBQUMsUUFBUSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUM7WUFDdkcsT0FBTyxRQUFRLEdBQUcsUUFBUSxDQUFDO1FBQzdCLENBQUM7UUFDRCxPQUFPLFFBQVEsQ0FBQztJQUNsQixDQUFDO0lBQ0QsTUFBTSxPQUFPLEdBQUcsTUFBTSxDQUFDLFdBQVcsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQzNDLElBQUksQ0FBQyxPQUFPO1FBQUUsTUFBTSxJQUFJLEtBQUssQ0FBQyxvQkFBb0IsQ0FBQyxDQUFDO0lBQ3BELE1BQU0sSUFBSSxHQUFHLE9BQU8sQ0FBQyxPQUFPLENBQUMsS0FBSyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBRXpDLE1BQU0sSUFBSSxHQUFHLElBQUksR0FBRyxFQUFVLENBQUM7SUFDL0IsTUFBTSxVQUFVLEdBQWEsRUFBRSxDQUFDO0lBQ2hDLE1BQU0sWUFBWSxHQUFHLENBQUMsQ0FBUyxFQUFFLEVBQUU7UUFDakMsTUFBTSxDQUFDLEdBQUcsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLE9BQU8sQ0FBQyxLQUFLLEVBQUUsR0FBRyxDQUFDLENBQUM7UUFDdkMsSUFBSSxDQUFDLENBQUMsSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQztZQUFFLE9BQU87UUFDOUIsSUFBSSxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUNaLFVBQVUsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUM7SUFDckIsQ0FBQyxDQUFDO0lBRUYsWUFBWSxDQUFDLElBQUksQ0FBQyxDQUFDO0lBQ25CLElBQUksSUFBSSxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1FBQzdCLE1BQU0sSUFBSSxHQUFHLElBQUksQ0FBQyxLQUFLLENBQUMsT0FBTyxDQUFDLE1BQU0sQ0FBQyxDQUFDLE9BQU8sQ0FBQyxNQUFNLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFDNUQsWUFBWSxDQUFDLElBQUksQ0FBQyxDQUFDO1FBQ25CLFlBQVksQ0FBQyxZQUFZLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQztJQUNuQyxDQUFDO1NBQU0sQ0FBQztRQUNOLFlBQVksQ0FBQyxZQUFZLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQztRQUNqQyxJQUFJLENBQUMsWUFBWSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDO1lBQzdCLFlBQVksQ0FBQyxTQUFTLEdBQUcsSUFBSSxDQUFDLE9BQU8sQ0FBQyxNQUFNLEVBQUUsRUFBRSxDQUFDLENBQUMsQ0FBQztRQUNyRCxDQUFDO0lBQ0gsQ0FBQztJQUVELE1BQU0sSUFBSSxHQUFHLElBQUksQ0FBQyxPQUFPLENBQUMsb0JBQW9CLEVBQUUsRUFBRSxDQUFDLENBQUMsT0FBTyxDQUFDLGFBQWEsRUFBRSxFQUFFLENBQUMsQ0FBQztJQUMvRSxJQUFJLENBQUMsZ0ZBQWdGLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxFQUFFLENBQUM7UUFDakcsWUFBWSxDQUFDLElBQUksR0FBRyxNQUFNLENBQUMsQ0FBQztRQUM1QixZQUFZLENBQUMsSUFBSSxHQUFHLE1BQU0sQ0FBQyxDQUFDO1FBQzVCLFlBQVksQ0FBQyxTQUFTLEdBQUcsSUFBSSxHQUFHLE1BQU0sQ0FBQyxDQUFDO1FBQ3hDLFlBQVksQ0FBQyxjQUFjLEdBQUcsSUFBSSxHQUFHLE1BQU0sQ0FBQyxDQUFDO1FBQzdDLFlBQVksQ0FBQyxZQUFZLENBQUMsSUFBSSxHQUFHLE1BQU0sQ0FBQyxDQUFDLENBQUM7SUFDNUMsQ0FBQztJQUNELEtBQUssTUFBTSxDQUFDLElBQUksVUFBVSxFQUFFLENBQUM7UUFDM0IsSUFBSSxDQUFDO1lBQ0gsTUFBTSxJQUFJLEdBQUcsTUFBTSxNQUFNLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQyxVQUFVLEVBQUUsa0JBQWtCLEVBQUUsQ0FBQyxDQUFRLENBQUM7WUFDcEYsSUFBSSxJQUFJLElBQUksQ0FBQyxJQUFJLENBQUMsSUFBSSxJQUFJLElBQUksSUFBSSxJQUFJLENBQUMsUUFBUSxJQUFJLElBQUksQ0FBQyxFQUFFLENBQUM7Z0JBQ3pELE1BQU0sUUFBUSxHQUFHLE1BQU0sQ0FBQyxNQUFBLElBQUksQ0FBQyxJQUFJLG1DQUFJLElBQUksQ0FBQyxRQUFRLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztnQkFDM0Qsb0RBQW9EO2dCQUNwRCxJQUFJLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxTQUFTLEVBQUUsQ0FBQztvQkFDcEIsTUFBTSxVQUFVLEdBQUcsSUFBSSxDQUFDLFNBQVMsQ0FBQyxXQUFXLEVBQUUsQ0FBQztvQkFDaEQsSUFBSSxJQUFJLENBQUMsU0FBUyxFQUFFLENBQUM7d0JBQ25CLEtBQUssTUFBTSxNQUFNLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLEVBQUUsQ0FBQzs0QkFDakQsTUFBTSxRQUFRLEdBQUcsSUFBSSxDQUFDLFNBQVMsQ0FBQyxNQUFNLENBQUMsQ0FBQzs0QkFDeEMsSUFBSSxRQUFRLElBQUksUUFBUSxDQUFDLElBQUksSUFBSSxRQUFRLENBQUMsSUFBSSxDQUFDLFdBQVcsRUFBRSxLQUFLLFVBQVUsRUFBRSxDQUFDO2dDQUM1RSxPQUFPLE1BQU0sQ0FBQyxNQUFBLFFBQVEsQ0FBQyxJQUFJLG1DQUFJLFFBQVEsQ0FBQyxRQUFRLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQzs0QkFDM0QsQ0FBQzt3QkFDSCxDQUFDO29CQUNILENBQUM7b0JBQ0QsNkRBQTZEO29CQUM3RCxJQUFJLFVBQVUsQ0FBQyxRQUFRLENBQUMsYUFBYSxDQUFDLElBQUksSUFBSSxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsSUFBSSxDQUFDLFdBQVcsRUFBRSxDQUFDLFFBQVEsQ0FBQyxPQUFPLENBQUMsRUFBRSxDQUFDO3dCQUNqRyxPQUFPLFFBQVEsR0FBRyxRQUFRLENBQUM7b0JBQzdCLENBQUM7Z0JBQ0gsQ0FBQztnQkFDRCxPQUFPLFFBQVEsQ0FBQztZQUNsQixDQUFDO1FBQ0gsQ0FBQztRQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUMsQ0FBQSxDQUFDO0lBQ2hCLENBQUM7SUFDRCxJQUFJLENBQUM7UUFDSCxNQUFNLElBQUksR0FBRyxNQUFNLE1BQU0sQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLFVBQVUsRUFBRSxjQUFjLEVBQUUsRUFBRSxPQUFPLEVBQUUsQ0FBQyxNQUFNLEVBQUUsTUFBTSxFQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsU0FBUyxFQUFFLFFBQVEsQ0FBQyxFQUFFLENBQVUsQ0FBQztRQUNySixJQUFJLEtBQUssQ0FBQyxPQUFPLENBQUMsSUFBSSxDQUFDLElBQUksSUFBSSxDQUFDLE1BQU0sR0FBRyxDQUFDLEVBQUUsQ0FBQztZQUMzQyxNQUFNLFFBQVEsR0FBRyxJQUFJLENBQUMsT0FBTyxDQUFDLEtBQUssRUFBRSxHQUFHLENBQUMsQ0FBQyxXQUFXLEVBQUUsQ0FBQztZQUN4RCxNQUFNLFlBQVksR0FBRyxRQUFRLENBQUMsS0FBSyxDQUFDLEdBQUcsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUMsQ0FBQztZQUN6RCxNQUFNLFdBQVcsR0FBRyxZQUFZLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBQyxDQUFDLENBQUMsWUFBWSxDQUFDLFlBQVksQ0FBQyxNQUFNLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztZQUN6RixLQUFLLE1BQU0sSUFBSSxJQUFJLElBQUksRUFBRSxDQUFDO2dCQUN4QixNQUFNLENBQUMsR0FBRyxDQUFDLE1BQUEsTUFBQSxJQUFJLENBQUMsSUFBSSxtQ0FBSSxJQUFJLENBQUMsR0FBRyxtQ0FBSSxFQUFFLENBQUMsQ0FBQyxPQUFPLENBQUMsS0FBSyxFQUFFLEdBQUcsQ0FBQyxDQUFDO2dCQUM1RCxNQUFNLEtBQUssR0FBRyxDQUFDLENBQUMsV0FBVyxFQUFFLENBQUM7Z0JBQzlCLElBQUksQ0FBQyxDQUFDO29CQUFFLFNBQVM7Z0JBQ2pCLE1BQU0sSUFBSSxHQUFHLE1BQUEsSUFBSSxDQUFDLElBQUksbUNBQUksTUFBQSxJQUFJLENBQUMsS0FBSywwQ0FBRSxJQUFJLENBQUM7Z0JBQzNDLElBQUksQ0FBQyxJQUFJO29CQUFFLFNBQVM7Z0JBQ3BCLElBQUksS0FBSyxLQUFLLFFBQVEsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFDLEdBQUcsR0FBRyxRQUFRLENBQUMsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFDLFFBQVEsR0FBRyxNQUFNLENBQUM7b0JBQ3pGLEtBQUssQ0FBQyxRQUFRLENBQUMsR0FBRyxHQUFHLFFBQVEsQ0FBQyxJQUFJLEtBQUssQ0FBQyxRQUFRLENBQUMsUUFBUSxHQUFHLE1BQU0sQ0FBQztvQkFDbkUsQ0FBQyxXQUFXLElBQUksQ0FBQyxLQUFLLENBQUMsUUFBUSxDQUFDLEdBQUcsR0FBRyxXQUFXLENBQUMsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFDLEdBQUcsR0FBRyxXQUFXLEdBQUcsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7b0JBRXZHLE1BQU0sUUFBUSxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQztvQkFDckMsSUFBSSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUyxFQUFFLENBQUM7d0JBQ3BCLE1BQU0sVUFBVSxHQUFHLElBQUksQ0FBQyxTQUFTLENBQUMsV0FBVyxFQUFFLENBQUM7d0JBQ2hELElBQUksVUFBVSxDQUFDLFFBQVEsQ0FBQyxhQUFhLENBQUMsSUFBSSx3QkFBd0IsQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLElBQUksQ0FBQyxRQUFRLENBQUMsUUFBUSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUM7NEJBQzFHLE9BQU8sUUFBUSxHQUFHLFFBQVEsQ0FBQzt3QkFDN0IsQ0FBQztvQkFDSCxDQUFDO29CQUNELE9BQU8sUUFBUSxDQUFDO2dCQUNsQixDQUFDO1lBQ0gsQ0FBQztRQUNILENBQUM7SUFDSCxDQUFDO0lBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQyxDQUFBLENBQUM7SUFDZCxNQUFNLElBQUksS0FBSyxDQUFDLHdDQUF3QyxVQUFVLENBQUMsS0FBSyxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLG1CQUFtQixDQUFDLENBQUM7QUFDaEgsQ0FBQztBQUVELE1BQU0saUJBQWlCLEdBQTZCO0lBQ2xELE9BQU8sRUFBRSxDQUFDLE9BQU8sRUFBRSxVQUFVLEVBQUUsVUFBVSxFQUFFLGFBQWEsQ0FBQztJQUN6RCxVQUFVLEVBQUUsQ0FBQyxPQUFPLEVBQUUsVUFBVSxFQUFFLFVBQVUsRUFBRSxhQUFhLENBQUM7SUFDNUQsVUFBVSxFQUFFLENBQUMsVUFBVSxFQUFFLE9BQU8sRUFBRSxhQUFhLEVBQUUsVUFBVSxDQUFDO0lBQzVELGFBQWEsRUFBRSxDQUFDLFVBQVUsRUFBRSxPQUFPLEVBQUUsYUFBYSxFQUFFLFVBQVUsQ0FBQztJQUMvRCxRQUFRLEVBQUUsQ0FBQyxRQUFRLEVBQUUsV0FBVyxFQUFFLFVBQVUsQ0FBQztJQUM3QyxXQUFXLEVBQUUsQ0FBQyxRQUFRLEVBQUUsV0FBVyxFQUFFLFVBQVUsQ0FBQztJQUNoRCxRQUFRLEVBQUUsQ0FBQyxRQUFRLEVBQUUsV0FBVyxFQUFFLGdCQUFnQixFQUFFLG1CQUFtQixFQUFFLFVBQVUsRUFBRSxhQUFhLENBQUM7SUFDbkcsV0FBVyxFQUFFLENBQUMsUUFBUSxFQUFFLFdBQVcsRUFBRSxnQkFBZ0IsRUFBRSxtQkFBbUIsRUFBRSxVQUFVLEVBQUUsYUFBYSxDQUFDO0NBQ3ZHLENBQUM7QUFDRixNQUFNLGdCQUFnQixHQUE2QjtJQUNqRCxRQUFRLEVBQUUsQ0FBQyxRQUFRLEVBQUUsTUFBTSxDQUFDO0lBQzVCLE1BQU0sRUFBRSxDQUFDLE1BQU0sRUFBRSxRQUFRLENBQUM7SUFDMUIsYUFBYSxFQUFFLENBQUMsYUFBYSxFQUFFLGFBQWEsRUFBRSxjQUFjLENBQUM7SUFDN0QsYUFBYSxFQUFFLENBQUMsYUFBYSxFQUFFLGFBQWEsRUFBRSxjQUFjLENBQUM7Q0FDOUQsQ0FBQztBQUVGLFNBQVMsdUJBQXVCLENBQUMsUUFBYSxFQUFFLFFBQWdCO0lBQzlELElBQUksQ0FBQyxRQUFRLElBQUksT0FBTyxRQUFRLEtBQUssUUFBUTtRQUFFLE9BQU8sSUFBSSxDQUFDO0lBQzNELE1BQU0sUUFBUSxHQUFHLGdCQUFnQixDQUFDLFFBQVEsQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDLENBQUM7SUFDMUQsS0FBSyxNQUFNLEdBQUcsSUFBSSxRQUFRLEVBQUUsQ0FBQztRQUMzQixJQUFJLE1BQU0sQ0FBQyxTQUFTLENBQUMsY0FBYyxDQUFDLElBQUksQ0FBQyxRQUFRLEVBQUUsR0FBRyxDQUFDLEVBQUUsQ0FBQztZQUN4RCxPQUFPLEVBQUUsVUFBVSxFQUFFLEdBQUcsRUFBRSxJQUFJLEVBQUUsUUFBUSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUM7UUFDbEQsQ0FBQztJQUNILENBQUM7SUFDRCxNQUFNLEtBQUssR0FBRyxNQUFNLENBQUMsUUFBUSxDQUFDLENBQUMsV0FBVyxFQUFFLENBQUM7SUFDN0MsS0FBSyxNQUFNLEdBQUcsSUFBSSxNQUFNLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7UUFDeEMsSUFBSSxHQUFHLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQztZQUFFLFNBQVM7UUFDbkMsSUFBSSxHQUFHLENBQUMsV0FBVyxFQUFFLEtBQUssS0FBSztZQUFFLE9BQU8sRUFBRSxVQUFVLEVBQUUsR0FBRyxFQUFFLElBQUksRUFBRSxRQUFRLENBQUMsR0FBRyxDQUFDLEVBQUUsQ0FBQztJQUNuRixDQUFDO0lBQ0QsT0FBTyxJQUFJLENBQUM7QUFDZCxDQUFDO0FBRUQsc0VBQXNFO0FBQ3RFLFNBQWdCLFdBQVcsQ0FBQyxDQUFNO0lBQ2hDLElBQUksQ0FBQyxDQUFDO1FBQUUsT0FBTyxFQUFFLENBQUM7SUFDbEIsSUFBSSxDQUFDLENBQUMsUUFBUSxJQUFJLElBQUksSUFBSSxPQUFPLENBQUMsQ0FBQyxRQUFRLEtBQUssUUFBUTtRQUFFLE9BQU8sQ0FBQyxDQUFDLFFBQVEsQ0FBQztJQUM1RSxJQUFJLENBQUMsQ0FBQyxJQUFJLElBQUksSUFBSSxFQUFFLENBQUM7UUFDbkIsSUFBSSxPQUFPLENBQUMsQ0FBQyxJQUFJLEtBQUssUUFBUTtZQUFFLE9BQU8sQ0FBQyxDQUFDLElBQUksQ0FBQztRQUM5QyxJQUFJLE9BQU8sQ0FBQyxDQUFDLElBQUksS0FBSyxRQUFRLElBQUksQ0FBQyxDQUFDLElBQUksQ0FBQyxLQUFLLElBQUksSUFBSTtZQUFFLE9BQU8sTUFBTSxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLENBQUM7SUFDdEYsQ0FBQztJQUNELE9BQU8sRUFBRSxDQUFDO0FBQ1osQ0FBQztBQUVELG1FQUFtRTtBQUNuRSxTQUFnQiw0QkFBNEIsQ0FDMUMsUUFBYSxFQUNiLFNBQTBCLEVBQzFCLFFBQWdCO0lBRWhCLElBQUksS0FBSyxHQUFHLFFBQVEsSUFBSSxRQUFRLENBQUMsU0FBUyxDQUFDO0lBQzNDLElBQUksQ0FBQyxLQUFLO1FBQUUsT0FBTyxJQUFJLENBQUM7SUFDeEIsSUFBSSxDQUFDLEtBQUssQ0FBQyxPQUFPLENBQUMsS0FBSyxDQUFDLEVBQUUsQ0FBQztRQUMxQixNQUFNLElBQUksR0FBRyxNQUFNLENBQUMsSUFBSSxDQUFDLEtBQUssQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUMsT0FBTyxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUMsUUFBUSxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDLEVBQUUsRUFBRSxDQUFDLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQztRQUNqSCxLQUFLLEdBQUcsSUFBSSxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUUsS0FBYSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUM7SUFDN0MsQ0FBQztJQUNELElBQUksQ0FBQyxLQUFLLENBQUMsTUFBTTtRQUFFLE9BQU8sSUFBSSxDQUFDO0lBQy9CLElBQUksR0FBRyxHQUFHLENBQUMsQ0FBQyxDQUFDO0lBQ2IsSUFBSSxPQUFPLFNBQVMsS0FBSyxRQUFRLEVBQUUsQ0FBQztRQUNsQyxHQUFHLEdBQUcsU0FBUyxJQUFJLENBQUMsSUFBSSxTQUFTLEdBQUcsS0FBSyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztJQUNwRSxDQUFDO1NBQU0sQ0FBQztRQUNOLE1BQU0sTUFBTSxHQUFHLE1BQU0sQ0FBQyxTQUFTLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxXQUFXLEVBQUUsQ0FBQztRQUN0RCxNQUFNLE9BQU8sR0FBRyxpQkFBaUIsQ0FBQyxNQUFNLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1FBQ3RELE1BQU0sZ0JBQWdCLEdBQWEsRUFBRSxDQUFDO1FBQ3RDLEtBQUssSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUMsR0FBRyxLQUFLLENBQUMsTUFBTSxFQUFFLENBQUMsRUFBRSxFQUFFLENBQUM7WUFDdEMsTUFBTSxDQUFDLEdBQUcsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDO1lBQ25CLE1BQU0sSUFBSSxHQUFHLENBQUMsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLEtBQUssSUFBSSxDQUFDLENBQUMsS0FBSyxDQUFDLElBQUksSUFBSSxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7WUFDOUQsTUFBTSxJQUFJLEdBQUcsV0FBVyxDQUFDLENBQUMsQ0FBQyxDQUFDO1lBQzVCLE1BQU0sS0FBSyxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsQ0FBQyxXQUFXLEVBQUUsQ0FBQztZQUN6QyxNQUFNLEtBQUssR0FBRyxNQUFNLENBQUMsSUFBSSxDQUFDLENBQUMsV0FBVyxFQUFFLENBQUM7WUFDekMsTUFBTSxLQUFLLEdBQUcsT0FBTyxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUMsRUFBRSxFQUFFLENBQUMsS0FBSyxDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUMsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFDLENBQUMsQ0FBQyxJQUFJLEtBQUssS0FBSyxDQUFDLElBQUksS0FBSyxLQUFLLENBQUMsQ0FBQzttQkFDbEcsS0FBSyxDQUFDLFFBQVEsQ0FBQyxNQUFNLENBQUMsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFDLE1BQU0sQ0FBQyxDQUFDO1lBQ3RELElBQUksS0FBSztnQkFBRSxnQkFBZ0IsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUM7UUFDdEMsQ0FBQztRQUNELEtBQUssTUFBTSxDQUFDLElBQUksZ0JBQWdCLEVBQUUsQ0FBQztZQUNqQyxNQUFNLFFBQVEsR0FBRyxLQUFLLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsU0FBUyxLQUFLLFNBQVMsQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLFNBQVMsQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDO1lBQ3RHLElBQUksdUJBQXVCLENBQUMsUUFBUSxFQUFFLFFBQVEsQ0FBQyxFQUFFLENBQUM7Z0JBQ2hELEdBQUcsR0FBRyxDQUFDLENBQUM7Z0JBQ1IsTUFBTTtZQUNSLENBQUM7UUFDSCxDQUFDO1FBQ0QsSUFBSSxHQUFHLEdBQUcsQ0FBQyxJQUFJLGdCQUFnQixDQUFDLE1BQU0sR0FBRyxDQUFDO1lBQUUsR0FBRyxHQUFHLGdCQUFnQixDQUFDLENBQUMsQ0FBQyxDQUFDO1FBQ3RFLElBQUksR0FBRyxHQUFHLENBQUMsRUFBRSxDQUFDO1lBQ1osS0FBSyxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUUsQ0FBQyxHQUFHLEtBQUssQ0FBQyxNQUFNLEVBQUUsQ0FBQyxFQUFFLEVBQUUsQ0FBQztnQkFDdEMsTUFBTSxRQUFRLEdBQUcsS0FBSyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLFNBQVMsS0FBSyxTQUFTLENBQUMsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxTQUFTLENBQUMsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxLQUFLLENBQUMsQ0FBQztnQkFDdEcsSUFBSSx1QkFBdUIsQ0FBQyxRQUFRLEVBQUUsUUFBUSxDQUFDLEVBQUUsQ0FBQztvQkFDaEQsR0FBRyxHQUFHLENBQUMsQ0FBQztvQkFDUixNQUFNO2dCQUNSLENBQUM7WUFDSCxDQUFDO1FBQ0gsQ0FBQztJQUNILENBQUM7SUFDRCxJQUFJLEdBQUcsR0FBRyxDQUFDO1FBQUUsT0FBTyxJQUFJLENBQUM7SUFDekIsTUFBTSxJQUFJLEdBQUcsS0FBSyxDQUFDLEdBQUcsQ0FBQyxDQUFDO0lBQ3hCLE1BQU0sUUFBUSxHQUFHLElBQUksSUFBSSxDQUFDLElBQUksQ0FBQyxTQUFTLEtBQUssU0FBUyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLENBQUM7SUFDdEYsSUFBSSxDQUFDLFFBQVE7UUFBRSxPQUFPLElBQUksQ0FBQztJQUMzQixNQUFNLFFBQVEsR0FBRyx1QkFBdUIsQ0FBQyxRQUFRLEVBQUUsUUFBUSxDQUFDLENBQUM7SUFDN0QsSUFBSSxDQUFDLFFBQVE7UUFBRSxPQUFPLElBQUksQ0FBQztJQUMzQixNQUFNLEVBQUUsVUFBVSxFQUFFLElBQUksRUFBRSxHQUFHLFFBQVEsQ0FBQztJQUN0QyxNQUFNLENBQUMsR0FBRyxJQUFXLENBQUM7SUFDdEIsTUFBTSxPQUFPLEdBQUcsSUFBSSxJQUFJLE9BQU8sSUFBSSxLQUFLLFFBQVEsSUFBSSxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxRQUFRLElBQUksSUFBSSxJQUFJLENBQUMsQ0FBQyxJQUFJLEtBQUssVUFBVSxJQUFJLENBQUMsQ0FBQyxJQUFJLEtBQUssZ0JBQWdCLENBQUMsQ0FBQyxDQUFDO0lBQ3hJLElBQUksUUFBUSxHQUFHLElBQUksSUFBSSxPQUFPLElBQUksS0FBSyxRQUFRLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLFdBQVcsQ0FBQyxDQUFDO0lBQ3ZILElBQUksVUFBVSxJQUFJLE1BQU0sQ0FBQyxVQUFVLENBQUMsQ0FBQyxXQUFXLEVBQUUsS0FBSyxhQUFhO1FBQUUsUUFBUSxHQUFHLGdCQUFnQixDQUFDO0lBQ2xHLE9BQU87UUFDTCxLQUFLLEVBQUUsR0FBRztRQUNWLFNBQVMsRUFBRSxjQUFjLEdBQUcsY0FBYyxVQUFVLEVBQUU7UUFDdEQsT0FBTyxFQUFFLGFBQWEsR0FBRyxVQUFVLFVBQVUsRUFBRTtRQUMvQyxhQUFhLEVBQUUsYUFBYSxHQUFHLElBQUksVUFBVSxFQUFFO1FBQy9DLFFBQVE7UUFDUixPQUFPLEVBQUUsQ0FBQyxDQUFDLE9BQU8sSUFBSSxRQUFRLEtBQUssZ0JBQWdCO0tBQ3BELENBQUM7QUFDSixDQUFDO0FBRUQsMkZBQTJGO0FBQzNGLFNBQWdCLHlCQUF5QixDQUFDLElBQVMsRUFBRSxRQUFnQjs7SUFNbkUsTUFBTSxHQUFHLEdBQUc7UUFDVixJQUFJLEVBQUUsUUFBUTtRQUNkLElBQUksRUFBRSxDQUFDLE1BQUEsTUFBQSxNQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxJQUFJLDBDQUFFLEtBQUssbUNBQUksSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLElBQUksbUNBQUksRUFBRSxDQUFXO1FBQ3ZELGNBQWMsRUFBRSxFQUEwRjtRQUMxRyxVQUFVLEVBQUUsRUFBOEk7S0FDM0osQ0FBQztJQUVGLEtBQUssTUFBTSxHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLElBQUksRUFBRSxDQUFDLEVBQUUsQ0FBQztRQUMxQyxJQUFJLEdBQUcsQ0FBQyxVQUFVLENBQUMsSUFBSSxDQUFDO1lBQUUsU0FBUztRQUNuQyxNQUFNLFFBQVEsR0FBRyxJQUFJLENBQUMsR0FBRyxDQUFDLENBQUM7UUFDM0IsSUFBSSxRQUFRLElBQUksT0FBTyxRQUFRLEtBQUssUUFBUSxJQUFJLE1BQU0sSUFBSSxRQUFRLElBQUksT0FBTyxJQUFJLFFBQVEsRUFBRSxDQUFDO1lBQzFGLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUM7WUFDbkMsTUFBTSxLQUFLLEdBQUcsUUFBUSxDQUFDLEtBQUssQ0FBQztZQUM3QixNQUFNLE9BQU8sR0FBRyxLQUFLLElBQUksT0FBTyxLQUFLLEtBQUssUUFBUSxJQUFJLFVBQVUsSUFBSSxLQUFLLENBQUM7WUFDMUUsR0FBRyxDQUFDLGNBQWMsQ0FBQyxJQUFJLENBQUM7Z0JBQ3RCLElBQUksRUFBRSxHQUFHO2dCQUNULElBQUksRUFBRSxHQUFHO2dCQUNULElBQUk7Z0JBQ0osS0FBSyxFQUFFLE9BQU8sQ0FBQyxDQUFDLENBQUUsS0FBYSxDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUMsS0FBSztnQkFDaEQsT0FBTyxFQUFFLDJCQUEyQixHQUFHLGVBQWU7YUFDdkQsQ0FBQyxDQUFDO1FBQ0wsQ0FBQztJQUNILENBQUM7SUFFRCxNQUFNLEtBQUssR0FBRyxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUyxDQUFDO0lBQzlCLElBQUksS0FBSyxDQUFDLE9BQU8sQ0FBQyxLQUFLLENBQUMsRUFBRSxDQUFDO1FBQ3pCLEtBQUssQ0FBQyxPQUFPLENBQUMsQ0FBQyxJQUFTLEVBQUUsS0FBYSxFQUFFLEVBQUU7O1lBQ3pDLE1BQU0sUUFBUSxHQUFHLE1BQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFFBQVEsbUNBQUksU0FBUyxDQUFDO1lBQzdDLE1BQU0sV0FBVyxHQUFHLEVBQUUsS0FBSyxFQUFFLElBQUksRUFBRSxNQUFNLENBQUMsUUFBUSxDQUFDLEVBQUUsVUFBVSxFQUFFLEVBQTBGLEVBQUUsQ0FBQztZQUU5SixLQUFLLE1BQU0sR0FBRyxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxJQUFJLEVBQUUsQ0FBQyxFQUFFLENBQUM7Z0JBQzFDLElBQUksR0FBRyxDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUM7b0JBQUUsU0FBUztnQkFDbkMsTUFBTSxRQUFRLEdBQUcsSUFBSSxDQUFDLEdBQUcsQ0FBQyxDQUFDO2dCQUMzQixJQUFJLFFBQVEsSUFBSSxPQUFPLFFBQVEsS0FBSyxRQUFRLElBQUksTUFBTSxJQUFJLFFBQVEsSUFBSSxPQUFPLElBQUksUUFBUSxFQUFFLENBQUM7b0JBQzFGLE1BQU0sSUFBSSxHQUFHLE1BQU0sQ0FBQyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUM7b0JBQ25DLE1BQU0sS0FBSyxHQUFHLFFBQVEsQ0FBQyxLQUFLLENBQUM7b0JBQzdCLE1BQU0sT0FBTyxHQUFHLEtBQUssSUFBSSxPQUFPLEtBQUssS0FBSyxRQUFRLElBQUksVUFBVSxJQUFJLEtBQUssQ0FBQztvQkFDMUUsTUFBTSxVQUFVLEdBQUcsYUFBYSxLQUFLLElBQUksR0FBRyxFQUFFLENBQUM7b0JBQy9DLFdBQVcsQ0FBQyxVQUFVLENBQUMsSUFBSSxDQUFDO3dCQUMxQixJQUFJLEVBQUUsR0FBRzt3QkFDVCxJQUFJLEVBQUUsVUFBVTt3QkFDaEIsSUFBSTt3QkFDSixLQUFLLEVBQUUsT0FBTyxDQUFDLENBQUMsQ0FBRSxLQUFhLENBQUMsUUFBUSxDQUFDLENBQUMsQ0FBQyxLQUFLO3dCQUNoRCxPQUFPLEVBQUUsMkJBQTJCLFVBQVUsZUFBZTtxQkFDOUQsQ0FBQyxDQUFDO2dCQUNMLENBQUM7WUFDSCxDQUFDO1lBQ0QsR0FBRyxDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUMsV0FBVyxDQUFDLENBQUM7UUFDbkMsQ0FBQyxDQUFDLENBQUM7SUFDTCxDQUFDO0lBQ0QsT0FBTyxHQUFHLENBQUM7QUFDYixDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBIZWxwZXJzOiBub2RlL2NvbXBvbmVudCBwYXRocywgVVVJRCBjaGVja3MsIGFzc2V0IHBhdGggcmVzb2x1dGlvbiwgaW5zcGVjdG9yIHN1bW1hcmllcy5cbiAqL1xuXG4vKiogTWVyZ2UgcG9zaXRpb24ueCAvIHNjYWxlLnggc3R5bGUgcGF0aHMgaW50byBmdWxsIFZlYzMgc2V0LXByb3BlcnR5IHdyaXRlcy4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBub3JtYWxpemVTZXRQcm9wZXJ0eShcbiAgdXVpZDogc3RyaW5nLFxuICBwYXRoOiBzdHJpbmcsXG4gIHZhbHVlOiB1bmtub3duLFxuICBleHBsaWNpdFR5cGU/OiBzdHJpbmdcbik6IFByb21pc2U8eyBwYXRoOiBzdHJpbmc7IGR1bXA6IHsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93biB9OyByZWNvcmQ/OiBib29sZWFuIH0+IHtcbiAgY29uc3QgcCA9IFN0cmluZyhwYXRoKS50cmltKCk7XG4gIGNvbnN0IG0gPSBwLm1hdGNoKC9eKHBvc2l0aW9ufHNjYWxlfHJvdGF0aW9ufGV1bGVyQW5nbGVzKVxcLih4fHl8eikkL2kpO1xuICBpZiAobSkge1xuICAgIGNvbnN0IFssIGJhc2UsIGF4aXNdID0gbTtcbiAgICBsZXQgY3VycmVudDogeyB4OiBudW1iZXI7IHk6IG51bWJlcjsgejogbnVtYmVyIH0gPSB7IHg6IDAsIHk6IDAsIHo6IDAgfTtcbiAgICB0cnkge1xuICAgICAgY29uc3Qgbm9kZUR1bXAgPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlXCIsIHV1aWQpIGFzIGFueTtcbiAgICAgIGlmIChub2RlRHVtcCAmJiBub2RlRHVtcFtiYXNlXSAmJiBub2RlRHVtcFtiYXNlXS52YWx1ZSAmJiB0eXBlb2Ygbm9kZUR1bXBbYmFzZV0udmFsdWUgPT09IFwib2JqZWN0XCIpIHtcbiAgICAgICAgY29uc3QgdiA9IG5vZGVEdW1wW2Jhc2VdLnZhbHVlO1xuICAgICAgICBjdXJyZW50ID0geyB4OiBOdW1iZXIodi54KSB8fCAwLCB5OiBOdW1iZXIodi55KSB8fCAwLCB6OiBOdW1iZXIodi56KSB8fCAwIH07XG4gICAgICB9XG4gICAgfSBjYXRjaCAoXykge31cbiAgICBjb25zdCBudW0gPSBOdW1iZXIodmFsdWUpO1xuICAgIGlmIChheGlzLnRvTG93ZXJDYXNlKCkgPT09IFwieFwiKSBjdXJyZW50LnggPSBudW07XG4gICAgZWxzZSBpZiAoYXhpcy50b0xvd2VyQ2FzZSgpID09PSBcInlcIikgY3VycmVudC55ID0gbnVtO1xuICAgIGVsc2UgY3VycmVudC56ID0gbnVtO1xuICAgIHJldHVybiB7IHBhdGg6IGJhc2UsIGR1bXA6IHsgdHlwZTogXCJjYy5WZWMzXCIsIHZhbHVlOiBjdXJyZW50IH0sIHJlY29yZDogdHJ1ZSB9O1xuICB9XG4gIGlmIChwLnRvTG93ZXJDYXNlKCkgPT09IFwibGF5ZXJcIikge1xuICAgIGNvbnN0IGxheWVyVmFsdWUgPSBNYXRoLmZsb29yKE51bWJlcih2YWx1ZSkpIHx8IDA7XG4gICAgcmV0dXJuIHsgcGF0aDogXCJsYXllclwiLCBkdW1wOiB7IHR5cGU6IFwiY2MuSW50ZWdlclwiLCB2YWx1ZTogbGF5ZXJWYWx1ZSB9LCByZWNvcmQ6IHRydWUgfTtcbiAgfVxuICBjb25zdCBtMiA9IHAubWF0Y2goL14oY29udGVudFNpemV8YW5jaG9yUG9pbnQpKD86XFwuKHh8eXx3aWR0aHxoZWlnaHQpKT8kL2kpO1xuICBpZiAobTIpIHtcbiAgICBjb25zdCBbLCBiYXNlLCBheGlzXSA9IG0yO1xuICAgIGNvbnN0IGlzQ29udGVudFNpemUgPSBiYXNlLnRvTG93ZXJDYXNlKCkgPT09IFwiY29udGVudHNpemVcIjtcbiAgICBsZXQgY3VycmVudDogUmVjb3JkPHN0cmluZywgbnVtYmVyPiA9IGlzQ29udGVudFNpemUgPyB7IHdpZHRoOiAxMDAsIGhlaWdodDogMTAwIH0gOiB7IHg6IDAuNSwgeTogMC41IH07XG4gICAgbGV0IGNvbXBJZHggPSAwO1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBub2RlRHVtcCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJzY2VuZVwiLCBcInF1ZXJ5LW5vZGVcIiwgdXVpZCkgYXMgYW55O1xuICAgICAgaWYgKG5vZGVEdW1wICYmIG5vZGVEdW1wLl9fY29tcHNfXykge1xuICAgICAgICBjb25zdCBjb21wcyA9IEFycmF5LmlzQXJyYXkobm9kZUR1bXAuX19jb21wc19fKSA/IG5vZGVEdW1wLl9fY29tcHNfXyA6IE9iamVjdC5rZXlzKG5vZGVEdW1wLl9fY29tcHNfXykubWFwKChrOiBzdHJpbmcpID0+IG5vZGVEdW1wLl9fY29tcHNfX1trXSk7XG4gICAgICAgIGNvbnN0IGlkeCA9IGNvbXBzLmZpbmRJbmRleCgoYzogYW55KSA9PiBnZXRDb21wVHlwZShjKS5pbmNsdWRlcyhcIlVJVHJhbnNmb3JtXCIpKTtcbiAgICAgICAgaWYgKGlkeCA+PSAwKSBjb21wSWR4ID0gaWR4O1xuICAgICAgICBjb25zdCB2YWxPYmogPSBjb21wc1tjb21wSWR4XT8uX192YWx1ZV9fID8/IGNvbXBzW2NvbXBJZHhdPy52YWx1ZTtcbiAgICAgICAgY29uc3QgcmF3ID0gdmFsT2JqICYmIHZhbE9ialtiYXNlXTtcbiAgICAgICAgaWYgKHJhdyAhPSBudWxsICYmIHR5cGVvZiByYXcgPT09IFwib2JqZWN0XCIgJiYgIUFycmF5LmlzQXJyYXkocmF3KSkge1xuICAgICAgICAgIGNvbnN0IHYgPSAocmF3IGFzIGFueSkudmFsdWUgIT0gbnVsbCA/IChyYXcgYXMgYW55KS52YWx1ZSA6IHJhdztcbiAgICAgICAgICBpZiAoaXNDb250ZW50U2l6ZSAmJiAoXCJ3aWR0aFwiIGluIHYgfHwgXCJoZWlnaHRcIiBpbiB2KSkgY3VycmVudCA9IHsgd2lkdGg6IE51bWJlcigodiBhcyBhbnkpLndpZHRoKSB8fCAxMDAsIGhlaWdodDogTnVtYmVyKCh2IGFzIGFueSkuaGVpZ2h0KSB8fCAxMDAgfTtcbiAgICAgICAgICBlbHNlIGlmICghaXNDb250ZW50U2l6ZSAmJiAoXCJ4XCIgaW4gdiB8fCBcInlcIiBpbiB2KSkgY3VycmVudCA9IHsgeDogTnVtYmVyKCh2IGFzIGFueSkueCkgPz8gMC41LCB5OiBOdW1iZXIoKHYgYXMgYW55KS55KSA/PyAwLjUgfTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH0gY2F0Y2ggKF8pIHt9XG4gICAgaWYgKGF4aXMpIHtcbiAgICAgIGNvbnN0IG51bSA9IE51bWJlcih2YWx1ZSk7XG4gICAgICBjb25zdCBhID0gYXhpcy50b0xvd2VyQ2FzZSgpO1xuICAgICAgaWYgKGlzQ29udGVudFNpemUpIHtcbiAgICAgICAgaWYgKGEgPT09IFwid2lkdGhcIikgY3VycmVudC53aWR0aCA9IG51bTtcbiAgICAgICAgZWxzZSBpZiAoYSA9PT0gXCJoZWlnaHRcIikgY3VycmVudC5oZWlnaHQgPSBudW07XG4gICAgICAgIGVsc2UgaWYgKGEgPT09IFwieFwiKSBjdXJyZW50LndpZHRoID0gbnVtO1xuICAgICAgICBlbHNlIGlmIChhID09PSBcInlcIikgY3VycmVudC5oZWlnaHQgPSBudW07XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBpZiAoYSA9PT0gXCJ4XCIpIGN1cnJlbnQueCA9IG51bTtcbiAgICAgICAgZWxzZSBpZiAoYSA9PT0gXCJ5XCIpIGN1cnJlbnQueSA9IG51bTtcbiAgICAgIH1cbiAgICB9IGVsc2UgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJvYmplY3RcIiAmJiB2YWx1ZSAhPT0gbnVsbCAmJiAhQXJyYXkuaXNBcnJheSh2YWx1ZSkpIHtcbiAgICAgIGNvbnN0IHYgPSB2YWx1ZSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcbiAgICAgIGlmIChpc0NvbnRlbnRTaXplKSB7XG4gICAgICAgIGlmICh2LndpZHRoICE9PSB1bmRlZmluZWQpIGN1cnJlbnQud2lkdGggPSBOdW1iZXIodi53aWR0aCkgfHwgMTAwO1xuICAgICAgICBpZiAodi5oZWlnaHQgIT09IHVuZGVmaW5lZCkgY3VycmVudC5oZWlnaHQgPSBOdW1iZXIodi5oZWlnaHQpIHx8IDEwMDtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGlmICh2LnggIT09IHVuZGVmaW5lZCkgY3VycmVudC54ID0gTnVtYmVyKHYueCkgPz8gMC41O1xuICAgICAgICBpZiAodi55ICE9PSB1bmRlZmluZWQpIGN1cnJlbnQueSA9IE51bWJlcih2LnkpID8/IDAuNTtcbiAgICAgIH1cbiAgICB9XG4gICAgY29uc3QgdHlwZSA9IGlzQ29udGVudFNpemUgPyBcImNjLlNpemVcIiA6IFwiY2MuVmVjMlwiO1xuICAgIHJldHVybiB7IHBhdGg6IGBjb21wb25lbnRzLyR7Y29tcElkeH0vX192YWx1ZV9fLyR7YmFzZX1gLCBkdW1wOiB7IHR5cGUsIHZhbHVlOiBjdXJyZW50IH0sIHJlY29yZDogdHJ1ZSB9O1xuICB9XG4gIGNvbnN0IHR5cGUgPSBleHBsaWNpdFR5cGUgfHwgKHR5cGVvZiB2YWx1ZSBhcyBzdHJpbmcpO1xuICBjb25zdCBjb2Nvc1R5cGUgPSB0eXBlID09PSBcIm51bWJlclwiID8gXCJjYy5GbG9hdFwiIDogdHlwZSA9PT0gXCJib29sZWFuXCIgPyBcImNjLkJvb2xlYW5cIiA6IHR5cGUgPT09IFwic3RyaW5nXCIgPyBcImNjLlN0cmluZ1wiIDogdHlwZSA9PT0gXCJpbnRlZ2VyXCIgPyBcImNjLkludGVnZXJcIiA6IHR5cGU7XG4gIHJldHVybiB7IHBhdGg6IHAsIGR1bXA6IHsgdHlwZTogY29jb3NUeXBlLCB2YWx1ZSB9LCByZWNvcmQ6IHRydWUgfTtcbn1cblxuLyoqIEZsYXR0ZW4gbmVzdGVkIG9iamVjdHMgdG8gbGVhZiBwYXRoIC0+IHZhbHVlIGZvciBzZXRfcHJvamVjdF9jb25maWcuICovXG5leHBvcnQgZnVuY3Rpb24gZmxhdHRlbkNvbmZpZ1ZhbHVlKHBhdGhQcmVmaXg6IHN0cmluZywgdmFsdWU6IHVua25vd24pOiBBcnJheTx7IHBhdGg6IHN0cmluZzsgdmFsdWU6IHVua25vd24gfT4ge1xuICBpZiAodmFsdWUgPT09IG51bGwgfHwgdHlwZW9mIHZhbHVlICE9PSBcIm9iamVjdFwiIHx8IEFycmF5LmlzQXJyYXkodmFsdWUpKSB7XG4gICAgcmV0dXJuIFt7IHBhdGg6IHBhdGhQcmVmaXgsIHZhbHVlIH1dO1xuICB9XG4gIGNvbnN0IG91dDogQXJyYXk8eyBwYXRoOiBzdHJpbmc7IHZhbHVlOiB1bmtub3duIH0+ID0gW107XG4gIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKHZhbHVlIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KSkge1xuICAgIGNvbnN0IHYgPSAodmFsdWUgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pW2tleV07XG4gICAgY29uc3Qgc3ViUGF0aCA9IHBhdGhQcmVmaXggPyBgJHtwYXRoUHJlZml4fS4ke2tleX1gIDoga2V5O1xuICAgIGlmICh2ICE9PSBudWxsICYmIHR5cGVvZiB2ID09PSBcIm9iamVjdFwiICYmICFBcnJheS5pc0FycmF5KHYpICYmICh2IGFzIG9iamVjdCkuY29uc3RydWN0b3IgPT09IE9iamVjdCkge1xuICAgICAgb3V0LnB1c2goLi4uZmxhdHRlbkNvbmZpZ1ZhbHVlKHN1YlBhdGgsIHYpKTtcbiAgICB9IGVsc2Uge1xuICAgICAgb3V0LnB1c2goeyBwYXRoOiBzdWJQYXRoLCB2YWx1ZTogdiB9KTtcbiAgICB9XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cblxuLyoqIEFmdGVyIHNldC1wcm9wZXJ0eSwgbm90aWZ5IHNjZW5lOyBzbmFwc2hvdCBpcyBkb25lIGluIHNhdmVfcHJvamVjdCwgbm90IGhlcmUuICovXG5leHBvcnQgZnVuY3Rpb24gbm90aWZ5U2NlbmVOb2RlQ2hhbmdlZChub2RlVXVpZDogc3RyaW5nKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgRWRpdG9yLk1lc3NhZ2UuYnJvYWRjYXN0KFwic2NlbmU6bm90aWZ5LW5vZGUtY2hhbmdlZFwiLCBub2RlVXVpZCk7XG4gIH0gY2F0Y2ggKF8pIHt9XG4gIHRyeSB7XG4gICAgRWRpdG9yLk1lc3NhZ2UuYnJvYWRjYXN0KFwic2NlbmU6Y29tcG9uZW50LWNoYW5nZWRcIiwgbm9kZVV1aWQpO1xuICB9IGNhdGNoIChfKSB7fVxufVxuXG4vKiogVHJ1ZSBpZiBzdHJpbmcgaXMgdmFsaWQgQ29jb3MgYXNzZXQvbm9kZSB1dWlkOyBlbXB0eSBzdHJpbmcgY2xlYXJzIHJlZnMuICovXG5leHBvcnQgZnVuY3Rpb24gaXNWYWxpZFV1aWQoczogc3RyaW5nKTogYm9vbGVhbiB7XG4gIGlmICh0eXBlb2YgcyAhPT0gXCJzdHJpbmdcIikgcmV0dXJuIGZhbHNlO1xuICBjb25zdCB0ID0gcy50cmltKCk7XG4gIGlmICh0Lmxlbmd0aCA9PT0gMCkgcmV0dXJuIHRydWU7XG4gIGlmICh0Lmxlbmd0aCA8IDEwKSByZXR1cm4gZmFsc2U7XG4gIGlmICgvXlswLTlhLWZBLUYtXXszMiwzNn0kLy50ZXN0KHQpKSByZXR1cm4gdHJ1ZTtcbiAgaWYgKC9eWzAtOWEtekEtWisvPVxcLV9AXSskLy50ZXN0KHQpICYmIHQubGVuZ3RoIDw9IDEyOCkgcmV0dXJuIHRydWU7XG4gIHJldHVybiBmYWxzZTtcbn1cblxuLyoqXG4gKiBOb3JtYWxpemUgYSBwcm9qZWN0LXJlbGF0aXZlIGFzc2V0IHBhdGggdG8gYSBDb2NvcyBhc3NldC1kYiBVUkwgKGBkYjovL2Fzc2V0cy8uLi5gKS5cbiAqIEFjY2VwdHMgYGRiOi8vLi4uYCwgYGFzc2V0cy9mb29gLCBvciBgZm9vYCAodHJlYXRlZCBhcyB1bmRlciBgYXNzZXRzL2ApLlxuICovXG5leHBvcnQgZnVuY3Rpb24gdG9Bc3NldERiVXJsKHBhdGg6IHN0cmluZyk6IHN0cmluZyB7XG4gIGNvbnN0IHAgPSBwYXRoLnRyaW0oKS5yZXBsYWNlKC9cXFxcL2csIFwiL1wiKTtcbiAgaWYgKCFwKSByZXR1cm4gcDtcbiAgaWYgKHAuc3RhcnRzV2l0aChcImRiOi8vXCIpKSByZXR1cm4gcDtcbiAgY29uc3Qgbm9MZWFkaW5nID0gcC5yZXBsYWNlKC9eXFwvKy8sIFwiXCIpO1xuICBpZiAobm9MZWFkaW5nLnN0YXJ0c1dpdGgoXCJhc3NldHMvXCIpKSByZXR1cm4gYGRiOi8vJHtub0xlYWRpbmd9YDtcbiAgcmV0dXJuIGBkYjovL2Fzc2V0cy8ke25vTGVhZGluZ31gO1xufVxuXG4vKiogSWYgYHNgIGxvb2tzIGxpa2UgYSBmaWxlc3lzdGVtIHBhdGgsIG5vcm1hbGl6ZSB3aXRoIGB0b0Fzc2V0RGJVcmxgOyBvdGhlcndpc2UgcmV0dXJuIHRyaW1tZWQgKGUuZy4gdXVpZCkuICovXG5leHBvcnQgZnVuY3Rpb24gdG9Bc3NldERiVXJsSWZQYXRoTGlrZShzOiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCB0ID0gcy50cmltKCkucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gIGlmICghdCB8fCB0LnN0YXJ0c1dpdGgoXCJkYjovL1wiKSkgcmV0dXJuIHQgfHwgcy50cmltKCk7XG4gIGlmICh0LmluY2x1ZGVzKFwiL1wiKSB8fCAvXmFzc2V0c1xcLy9pLnRlc3QodCkpIHJldHVybiB0b0Fzc2V0RGJVcmwodCk7XG4gIHJldHVybiB0O1xufVxuXG4vKiogRmluZCByZXNvdXJjZSBwcm9wZXJ0eSBieSBuYW1lIGFjcm9zcyBhbGwgY29tcG9uZW50cyB3aGVuIGNvbXBvbmVudCBpcyBvbWl0dGVkLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHJlc29sdmVDb21wb25lbnRQcm9wZXJ0eVBhdGhCeVByb3BlcnR5T25seShcbiAgbm9kZUR1bXA6IGFueSxcbiAgcHJvcGVydHk6IHN0cmluZ1xuKTogeyBpbmRleDogbnVtYmVyOyBwYXRoU2xhc2g6IHN0cmluZzsgcGF0aERvdDogc3RyaW5nOyBwYXRoRG90RGlyZWN0OiBzdHJpbmc7IGR1bXBUeXBlPzogc3RyaW5nOyBpc0Fzc2V0PzogYm9vbGVhbiB9IHwgbnVsbCB7XG4gIGxldCBjb21wcyA9IG5vZGVEdW1wICYmIG5vZGVEdW1wLl9fY29tcHNfXztcbiAgaWYgKCFjb21wcykgcmV0dXJuIG51bGw7XG4gIGlmICghQXJyYXkuaXNBcnJheShjb21wcykpIHtcbiAgICBjb25zdCBrZXlzID0gT2JqZWN0LmtleXMoY29tcHMpLmZpbHRlcigoaykgPT4gL15cXGQrJC8udGVzdChrKSkubWFwKChrKSA9PiBwYXJzZUludChrLCAxMCkpLnNvcnQoKGEsIGIpID0+IGEgLSBiKTtcbiAgICBjb21wcyA9IGtleXMubWFwKChrKSA9PiAoY29tcHMgYXMgYW55KVtrXSk7XG4gIH1cbiAgY29uc3QgcHJvcEwgPSBTdHJpbmcocHJvcGVydHkpLnRvTG93ZXJDYXNlKCk7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgY29tcHMubGVuZ3RoOyBpKyspIHtcbiAgICBjb25zdCBjb21wID0gY29tcHNbaV07XG4gICAgY29uc3QgdmFsdWVPYmogPSBjb21wICYmIChjb21wLl9fdmFsdWVfXyAhPT0gdW5kZWZpbmVkID8gY29tcC5fX3ZhbHVlX18gOiBjb21wLnZhbHVlKTtcbiAgICBpZiAoIXZhbHVlT2JqIHx8IHR5cGVvZiB2YWx1ZU9iaiAhPT0gXCJvYmplY3RcIikgY29udGludWU7XG4gICAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXModmFsdWVPYmopKSB7XG4gICAgICBpZiAoa2V5LnN0YXJ0c1dpdGgoXCJfX1wiKSkgY29udGludWU7XG4gICAgICBjb25zdCBwcm9wID0gdmFsdWVPYmpba2V5XTtcbiAgICAgIGNvbnN0IGlzQXNzZXRMaWtlID0gcHJvcCAmJiB0eXBlb2YgcHJvcCA9PT0gXCJvYmplY3RcIiAmJiAocHJvcC5fX3V1aWRfXyAhPSBudWxsIHx8IHByb3AudHlwZSA9PT0gXCJjYy5Bc3NldFwiIHx8IC9TcHJpdGVGcmFtZXxUZXh0dXJlfEFzc2V0Ly50ZXN0KFN0cmluZyhwcm9wLnR5cGUpKSk7XG4gICAgICBpZiAoIWlzQXNzZXRMaWtlKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IGtleUwgPSBrZXkudG9Mb3dlckNhc2UoKTtcbiAgICAgIGlmIChrZXlMID09PSBwcm9wTCB8fCBrZXlMLmluY2x1ZGVzKHByb3BMKSB8fCBwcm9wTC5pbmNsdWRlcyhrZXlMKSkge1xuICAgICAgICBjb25zdCBwID0gcHJvcCBhcyBhbnk7XG4gICAgICAgIGxldCBkdW1wVHlwZSA9IHAgJiYgcC50eXBlID8gU3RyaW5nKHAudHlwZSkgOiBcImNjLkFzc2V0XCI7XG4gICAgICAgIGlmIChrZXkudG9Mb3dlckNhc2UoKSA9PT0gXCJzcHJpdGVmcmFtZVwiKSBkdW1wVHlwZSA9IFwiY2MuU3ByaXRlRnJhbWVcIjtcbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICBpbmRleDogaSxcbiAgICAgICAgICBwYXRoU2xhc2g6IGBjb21wb25lbnRzLyR7aX0vX192YWx1ZV9fLyR7a2V5fWAsXG4gICAgICAgICAgcGF0aERvdDogYF9fY29tcHNfXy4ke2l9LnZhbHVlLiR7a2V5fWAsXG4gICAgICAgICAgcGF0aERvdERpcmVjdDogYF9fY29tcHNfXy4ke2l9LiR7a2V5fWAsXG4gICAgICAgICAgZHVtcFR5cGUsXG4gICAgICAgICAgaXNBc3NldDogdHJ1ZVxuICAgICAgICB9O1xuICAgICAgfVxuICAgIH1cbiAgfVxuICByZXR1cm4gbnVsbDtcbn1cblxuLyoqIFJlYWQgc2VyaWFsaXplZCBJUHJvcGVydHkgYC52YWx1ZWAgaWYgcHJlc2VudDsgb3RoZXJ3aXNlIHJldHVybiB0aGUgbm9kZSBhcy1pcy4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZWFkUHJvcER1bXAocDogdW5rbm93bik6IHVua25vd24ge1xuICBpZiAocCAhPSBudWxsICYmIHR5cGVvZiBwID09PSBcIm9iamVjdFwiICYmIFwidmFsdWVcIiBpbiAocCBhcyBvYmplY3QpKSByZXR1cm4gKHAgYXMgeyB2YWx1ZTogdW5rbm93biB9KS52YWx1ZTtcbiAgcmV0dXJuIHA7XG59XG5cbi8qKiBSZWFkLW9ubHk6IHByb2plY3QgcGF0aCwgZWRpdG9yIHZlcnNpb24sIHNjZW5lIGRpcnR5L3Jvb3QsIGhpZXJhcmNoeSBzZWxlY3Rpb24uICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gcXVlcnlFZGl0b3JDb250ZXh0TWNwKG1jcEJyaWRnZVZlcnNpb246IHN0cmluZyk6IFByb21pc2U8e1xuICBwcm9qZWN0OiB7IHBhdGg6IHN0cmluZzsgbmFtZTogc3RyaW5nOyB1dWlkOiBzdHJpbmc7IHRtcERpcjogc3RyaW5nIH07XG4gIGVkaXRvcjogeyB2ZXJzaW9uOiBzdHJpbmc7IG1jcEJyaWRnZVZlcnNpb246IHN0cmluZyB9O1xuICBzY2VuZTogeyBkaXJ0eTogYm9vbGVhbjsgcm9vdE5vZGVVdWlkPzogc3RyaW5nOyByb290TmFtZT86IHN0cmluZyB9O1xuICBzZWxlY3Rpb246IHsgbm9kZVV1aWRzOiBzdHJpbmdbXSB9O1xufT4ge1xuICBjb25zdCBwcm9qZWN0ID0ge1xuICAgIHBhdGg6IEVkaXRvci5Qcm9qZWN0LnBhdGgsXG4gICAgbmFtZTogRWRpdG9yLlByb2plY3QubmFtZSxcbiAgICB1dWlkOiBFZGl0b3IuUHJvamVjdC51dWlkLFxuICAgIHRtcERpcjogRWRpdG9yLlByb2plY3QudG1wRGlyLFxuICB9O1xuICBjb25zdCBlZGl0b3IgPSB7IHZlcnNpb246IEVkaXRvci5BcHAudmVyc2lvbiwgbWNwQnJpZGdlVmVyc2lvbiB9O1xuICBsZXQgZGlydHkgPSBmYWxzZTtcbiAgdHJ5IHtcbiAgICBkaXJ0eSA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1kaXJ0eVwiKSkgPT09IHRydWU7XG4gIH0gY2F0Y2ggKF8pIHt9XG4gIGxldCByb290Tm9kZVV1aWQ6IHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgbGV0IHJvb3ROYW1lOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIHRyeSB7XG4gICAgY29uc3QgdHJlZSA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwic2NlbmVcIiwgXCJxdWVyeS1ub2RlLXRyZWVcIikpIGFzIHVua25vd247XG4gICAgaWYgKHRyZWUgJiYgdHlwZW9mIHRyZWUgPT09IFwib2JqZWN0XCIpIHtcbiAgICAgIGNvbnN0IHQgPSB0cmVlIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+O1xuICAgICAgY29uc3QgdSA9IHJlYWRQcm9wRHVtcCh0LnV1aWQpO1xuICAgICAgY29uc3QgbiA9IHJlYWRQcm9wRHVtcCh0Lm5hbWUpO1xuICAgICAgaWYgKHR5cGVvZiB1ID09PSBcInN0cmluZ1wiKSByb290Tm9kZVV1aWQgPSB1O1xuICAgICAgaWYgKHR5cGVvZiBuID09PSBcInN0cmluZ1wiKSByb290TmFtZSA9IG47XG4gICAgfVxuICB9IGNhdGNoIChfKSB7fVxuICBsZXQgbm9kZVV1aWRzOiBzdHJpbmdbXSA9IFtdO1xuICB0cnkge1xuICAgIG5vZGVVdWlkcyA9IEVkaXRvci5TZWxlY3Rpb24uZ2V0U2VsZWN0ZWQoXCJub2RlXCIpIHx8IFtdO1xuICB9IGNhdGNoIChfKSB7fVxuICByZXR1cm4ge1xuICAgIHByb2plY3QsXG4gICAgZWRpdG9yLFxuICAgIHNjZW5lOiB7IGRpcnR5LCByb290Tm9kZVV1aWQsIHJvb3ROYW1lIH0sXG4gICAgc2VsZWN0aW9uOiB7IG5vZGVVdWlkcyB9LFxuICB9O1xufVxuXG5leHBvcnQgdHlwZSBBc3NldExvY2F0aW9uUmVzdWx0ID0ge1xuICB1dWlkOiBzdHJpbmc7XG4gIHVybDogc3RyaW5nIHwgbnVsbDtcbiAgZnNQYXRoOiBzdHJpbmcgfCBudWxsO1xuICBkaXNwbGF5TmFtZT86IHN0cmluZztcbiAgdHlwZT86IHN0cmluZztcbn07XG5cbi8qKlxuICogUmVhZC1vbmx5IHV1aWQg4oaUIGRiIHVybCDihpQgZmlsZXN5c3RlbSBwYXRoIHZpYSBhc3NldC1kYiAoZm9yIGF1dG9tYXRpb247IG5vdCBmb3Igc2V0X2NvbXBvbmVudF9wcm9wZXJ0eSkuXG4gKiBQYXNzIGV4YWN0bHkgb25lIG9mIHV1aWQsIHVybCwgb3IgcGF0aC5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVBc3NldExvY2F0aW9uRm9yTWNwKHBheWxvYWQ6IHtcbiAgdXVpZD86IHN0cmluZztcbiAgdXJsPzogc3RyaW5nO1xuICBwYXRoPzogc3RyaW5nO1xufSk6IFByb21pc2U8QXNzZXRMb2NhdGlvblJlc3VsdD4ge1xuICBjb25zdCB1dWlkSW4gPSBwYXlsb2FkLnV1aWQgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnV1aWQpLnRyaW0oKSA6IFwiXCI7XG4gIGNvbnN0IHVybEluID0gcGF5bG9hZC51cmwgIT0gbnVsbCA/IFN0cmluZyhwYXlsb2FkLnVybCkudHJpbSgpIDogXCJcIjtcbiAgY29uc3QgcGF0aEluID0gcGF5bG9hZC5wYXRoICE9IG51bGwgPyBTdHJpbmcocGF5bG9hZC5wYXRoKS50cmltKCkgOiBcIlwiO1xuICBjb25zdCBuID0gW3V1aWRJbiwgdXJsSW4sIHBhdGhJbl0uZmlsdGVyKEJvb2xlYW4pLmxlbmd0aDtcbiAgaWYgKG4gIT09IDEpIHRocm93IG5ldyBFcnJvcihcIlByb3ZpZGUgZXhhY3RseSBvbmUgb2YgdXVpZCwgdXJsLCBvciBwYXRoXCIpO1xuXG4gIGxldCB1dWlkID0gXCJcIjtcbiAgaWYgKHV1aWRJbikge1xuICAgIHV1aWQgPSBwYXJzZUFuZFZhbGlkYXRlVXVpZCh1dWlkSW4sIFwidXVpZFwiKTtcbiAgfSBlbHNlIGlmICh1cmxJbikge1xuICAgIGNvbnN0IGRiVXJsID0gdXJsSW4uc3RhcnRzV2l0aChcImRiOi8vXCIpID8gdXJsSW4gOiB0b0Fzc2V0RGJVcmwodXJsSW4pO1xuICAgIGNvbnN0IHJlc29sdmVkID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LXV1aWRcIiwgZGJVcmwpKSBhcyBzdHJpbmcgfCBudWxsO1xuICAgIGlmICghcmVzb2x2ZWQpIHRocm93IG5ldyBFcnJvcihgQ291bGQgbm90IHJlc29sdmUgdXVpZCBmcm9tIHVybDogJHt1cmxJbn1gKTtcbiAgICB1dWlkID0gU3RyaW5nKHJlc29sdmVkKS50cmltKCk7XG4gIH0gZWxzZSB7XG4gICAgY29uc3QgZGJVcmwgPSB0b0Fzc2V0RGJVcmxJZlBhdGhMaWtlKHBhdGhJbik7XG4gICAgbGV0IHJlc29sdmVkID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LXV1aWRcIiwgZGJVcmwpKSBhcyBzdHJpbmcgfCBudWxsO1xuICAgIGlmICghcmVzb2x2ZWQpIHJlc29sdmVkID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LXV1aWRcIiwgcGF0aEluKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgICBpZiAoIXJlc29sdmVkKSB0aHJvdyBuZXcgRXJyb3IoYENvdWxkIG5vdCByZXNvbHZlIHV1aWQgZnJvbSBwYXRoOiAke3BhdGhJbn1gKTtcbiAgICB1dWlkID0gU3RyaW5nKHJlc29sdmVkKS50cmltKCk7XG4gIH1cblxuICBsZXQgdXJsOiBzdHJpbmcgfCBudWxsID0gbnVsbDtcbiAgbGV0IGZzUGF0aDogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIHRyeSB7XG4gICAgdXJsID0gKGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LXVybFwiLCB1dWlkKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgfSBjYXRjaCAoXykge1xuICAgIHVybCA9IG51bGw7XG4gIH1cbiAgdHJ5IHtcbiAgICBmc1BhdGggPSAoYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktcGF0aFwiLCB1dWlkKSkgYXMgc3RyaW5nIHwgbnVsbDtcbiAgfSBjYXRjaCAoXykge1xuICAgIGZzUGF0aCA9IG51bGw7XG4gIH1cbiAgbGV0IGRpc3BsYXlOYW1lOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIGxldCB0eXBlOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIHRyeSB7XG4gICAgY29uc3QgaW5mbyA9IChhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldC1pbmZvXCIsIHV1aWQpKSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IG51bGw7XG4gICAgaWYgKGluZm8pIHtcbiAgICAgIHR5cGUgPSBpbmZvLnR5cGUgIT0gbnVsbCA/IFN0cmluZyhpbmZvLnR5cGUpIDogdW5kZWZpbmVkO1xuICAgICAgY29uc3QgcCA9IGluZm8ucGF0aCAhPSBudWxsID8gU3RyaW5nKGluZm8ucGF0aCkgOiBpbmZvLnVybCAhPSBudWxsID8gU3RyaW5nKGluZm8udXJsKSA6IFwiXCI7XG4gICAgICBkaXNwbGF5TmFtZSA9XG4gICAgICAgIGluZm8uZGlzcGxheU5hbWUgIT0gbnVsbFxuICAgICAgICAgID8gU3RyaW5nKGluZm8uZGlzcGxheU5hbWUpXG4gICAgICAgICAgOiBwXG4gICAgICAgICAgICA/IHAucmVwbGFjZSgvXi4qWy9cXFxcXS8sIFwiXCIpXG4gICAgICAgICAgICA6IHVuZGVmaW5lZDtcbiAgICB9XG4gIH0gY2F0Y2ggKF8pIHt9XG4gIHJldHVybiB7IHV1aWQsIHVybCwgZnNQYXRoLCBkaXNwbGF5TmFtZSwgdHlwZSB9O1xufVxuXG4vKiogUGFyc2UgdXVpZCBmcm9tIHN0cmluZyBvciB7IHV1aWQgfSAvIHsgX191dWlkX18gfTsgdGhyb3dzIGlmIGludmFsaWQuIEVtcHR5IGNsZWFycyByZWYuICovXG5leHBvcnQgZnVuY3Rpb24gcGFyc2VBbmRWYWxpZGF0ZVV1aWQodmFsdWU6IHVua25vd24sIGZpZWxkTmFtZTogc3RyaW5nKTogc3RyaW5nIHtcbiAgbGV0IHV1aWQ6IHN0cmluZztcbiAgaWYgKHZhbHVlICE9IG51bGwgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIChcIl9fdXVpZF9fXCIgaW4gdmFsdWUgfHwgXCJ1dWlkXCIgaW4gdmFsdWUpKSB7XG4gICAgdXVpZCA9IFN0cmluZygodmFsdWUgYXMgYW55KS51dWlkID8/ICh2YWx1ZSBhcyBhbnkpLl9fdXVpZF9fKS50cmltKCk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIHZhbHVlID09PSBcInN0cmluZ1wiKSB7XG4gICAgdXVpZCA9IHZhbHVlLnRyaW0oKTtcbiAgfSBlbHNlIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoYCR7ZmllbGROYW1lfSBtdXN0IGJlIHV1aWQgc3RyaW5nIG9yIG9iamVjdCB7IHV1aWQgfSAvIHsgX191dWlkX18gfWApO1xuICB9XG4gIGlmICghaXNWYWxpZFV1aWQodXVpZCkpIHRocm93IG5ldyBFcnJvcihgJHtmaWVsZE5hbWV9OiBpbnZhbGlkIENvY29zIHV1aWQgKG9yIGVtcHR5IHRvIGNsZWFyKSwgbGVuZ3RoPSR7dXVpZC5sZW5ndGh9YCk7XG4gIHJldHVybiB1dWlkO1xufVxuXG4vKipcbiAqIFJlc29sdmUgbWFpbiBhc3NldCB1dWlkIHRvIFNwcml0ZUZyYW1lIHN1Yi1hc3NldCB1dWlkIGZvciBzZXQtcHJvcGVydHkuXG4gKiBQYXNzLXRocm91Z2ggaWYgYWxyZWFkeSBjb250YWlucyBAOyBlbHNlIHN1YkFzc2V0cyBmcm9tIGFzc2V0LWRiIG9yIEBmOTk0MSBmb3IgaW1hZ2VzLlxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gcmVzb2x2ZVNwcml0ZUZyYW1lVXVpZChtYWluT3JTdWJVdWlkOiBzdHJpbmcpOiBQcm9taXNlPHN0cmluZz4ge1xuICBjb25zdCBzID0gU3RyaW5nKG1haW5PclN1YlV1aWQpLnRyaW0oKTtcbiAgaWYgKCFzKSB0aHJvdyBuZXcgRXJyb3IoXCJhc3NldCB1dWlkIGlzIGVtcHR5XCIpO1xuICBpZiAocy5pbmNsdWRlcyhcIkBcIikpIHJldHVybiBzO1xuICBsZXQgaW5mbzogYW55ID0gbnVsbDtcbiAgdHJ5IHtcbiAgICBpbmZvID0gYXdhaXQgRWRpdG9yLk1lc3NhZ2UucmVxdWVzdChcImFzc2V0LWRiXCIsIFwicXVlcnktYXNzZXQtaW5mb1wiLCBzKTtcbiAgfSBjYXRjaCAoXykge1xuICAgIHRocm93IG5ldyBFcnJvcihgYXNzZXQgbWlzc2luZyBvciBpbmFjY2Vzc2libGU6ICR7c31gKTtcbiAgfVxuICBpZiAoIWluZm8gfHwgKGluZm8udXVpZCA9PSBudWxsICYmIGluZm8uX191dWlkX18gPT0gbnVsbCkpIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoYGFzc2V0IG5vdCBmb3VuZDogJHtzfWApO1xuICB9XG4gIGNvbnN0IG1haW5VdWlkID0gU3RyaW5nKGluZm8udXVpZCA/PyBpbmZvLl9fdXVpZF9fKS50cmltKCk7XG4gIGNvbnN0IHRhcmdldFR5cGUgPSBcImNjLnNwcml0ZWZyYW1lXCI7XG4gIGlmIChpbmZvLnN1YkFzc2V0cyAmJiB0eXBlb2YgaW5mby5zdWJBc3NldHMgPT09IFwib2JqZWN0XCIpIHtcbiAgICBmb3IgKGNvbnN0IGtleSBvZiBPYmplY3Qua2V5cyhpbmZvLnN1YkFzc2V0cykpIHtcbiAgICAgIGNvbnN0IHN1YiA9IGluZm8uc3ViQXNzZXRzW2tleV07XG4gICAgICBpZiAoc3ViICYmIHN1Yi50eXBlICYmIFN0cmluZyhzdWIudHlwZSkudG9Mb3dlckNhc2UoKSA9PT0gdGFyZ2V0VHlwZSkge1xuICAgICAgICByZXR1cm4gU3RyaW5nKHN1Yi51dWlkID8/IHN1Yi5fX3V1aWRfXykudHJpbSgpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuICBjb25zdCB0eXBlU3RyID0gaW5mby50eXBlID8gU3RyaW5nKGluZm8udHlwZSkudG9Mb3dlckNhc2UoKSA6IFwiXCI7XG4gIGlmICh0eXBlU3RyLmluY2x1ZGVzKFwiaW1hZ2VcIikpIHJldHVybiBtYWluVXVpZCArIFwiQGY5OTQxXCI7XG4gIHRocm93IG5ldyBFcnJvcihgYXNzZXQgaXMgbm90IGFuIGltYWdlOyBjYW5ub3QgdXNlIGFzIFNwcml0ZUZyYW1lOiAke3N9YCk7XG59XG5cbi8qKiBxdWVyeS1hc3NldHMgb3B0aW9ucyBmcm9tIGR1bXAgdHlwZSAodGV4dHVyZXMsIHByZWZhYnMsIOKApikuICovXG5leHBvcnQgZnVuY3Rpb24gZ2V0QXNzZXRRdWVyeU9wdGlvbnNCeUR1bXBUeXBlKGR1bXBUeXBlOiBzdHJpbmcpOiB7IGV4dG5hbWU/OiBzdHJpbmdbXTsgY2NUeXBlPzogc3RyaW5nW10gfSB7XG4gIGNvbnN0IHQgPSBTdHJpbmcoZHVtcFR5cGUpLnRvTG93ZXJDYXNlKCk7XG4gIGlmICh0LmluY2x1ZGVzKFwic3ByaXRlZnJhbWVcIikgfHwgdCA9PT0gXCJjYy5zcHJpdGVmcmFtZVwiKSByZXR1cm4geyBleHRuYW1lOiBbXCIucG5nXCIsIFwiLmpwZ1wiLCBcIi5qcGVnXCIsIFwiLndlYnBcIl0gfTtcbiAgaWYgKHQuaW5jbHVkZXMoXCJ0ZXh0dXJlXCIpIHx8IHQuaW5jbHVkZXMoXCJpbWFnZWFzc2V0XCIpKSByZXR1cm4geyBleHRuYW1lOiBbXCIucG5nXCIsIFwiLmpwZ1wiLCBcIi5qcGVnXCIsIFwiLndlYnBcIl0gfTtcbiAgaWYgKHQuaW5jbHVkZXMoXCJwcmVmYWJcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi5wcmVmYWJcIl0gfTtcbiAgaWYgKHQuaW5jbHVkZXMoXCJzY2VuZVwiKSkgcmV0dXJuIHsgZXh0bmFtZTogW1wiLnNjZW5lXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwibWF0ZXJpYWxcIikpIHJldHVybiB7IGV4dG5hbWU6IFtcIi5tdGxcIiwgXCIuZWZmZWN0XCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwic3ByaXRlYXRsYXNcIikgfHwgdC5pbmNsdWRlcyhcImF0bGFzXCIpKSByZXR1cm4geyBleHRuYW1lOiBbXCIuYXRsYXNcIiwgXCIuanNvblwiXSB9O1xuICBpZiAodC5pbmNsdWRlcyhcImF1ZGlvY2xpcFwiKSkgcmV0dXJuIHsgZXh0bmFtZTogW1wiLm1wM1wiLCBcIi53YXZcIiwgXCIub2dnXCJdIH07XG4gIGlmICh0LmluY2x1ZGVzKFwiZm9udFwiKSkgcmV0dXJuIHsgZXh0bmFtZTogW1wiLnR0ZlwiLCBcIi5vdGZcIl0gfTtcbiAgcmV0dXJuIHsgZXh0bmFtZTogW1wiLnBuZ1wiLCBcIi5qcGdcIiwgXCIucHJlZmFiXCIsIFwiLnNjZW5lXCJdIH07XG59XG5cbi8qKiBNYXAgSlMgdmFsdWVzIHRvIENvY29zIGR1bXAgdHlwZSBzdHJpbmdzIChjYy4qKSBmb3Igc2V0LXByb3BlcnR5LlxuICogc3ByaXRlRnJhbWUgcHJvcGVydHkgbmFtZSBmb3JjZXMgY2MuU3ByaXRlRnJhbWUuICovXG5leHBvcnQgZnVuY3Rpb24gdG9Db2Nvc0R1bXBUeXBlKHZhbHVlOiB1bmtub3duLCBleGlzdGluZ1R5cGU/OiBzdHJpbmcsIHByb3BlcnR5TmFtZT86IHN0cmluZyk6IHN0cmluZyB7XG4gIGNvbnN0IHByb3AgPSBwcm9wZXJ0eU5hbWUgIT0gbnVsbCA/IFN0cmluZyhwcm9wZXJ0eU5hbWUpLnRyaW0oKS50b0xvd2VyQ2FzZSgpIDogXCJcIjtcbiAgaWYgKHByb3AuaW5jbHVkZXMoXCJzcHJpdGVmcmFtZVwiKSkgcmV0dXJuIFwiY2MuU3ByaXRlRnJhbWVcIjtcbiAgaWYgKHByb3AgPT09IFwiY29sb3JcIikgcmV0dXJuIFwiY2MuQ29sb3JcIjtcbiAgaWYgKHByb3AuaW5jbHVkZXMoXCJzcGFjaW5nXCIpKSByZXR1cm4gXCJjYy5GbG9hdFwiO1xuICBpZiAocHJvcCA9PT0gXCJzdHJpbmdcIikgcmV0dXJuIFwiY2MuU3RyaW5nXCI7XG4gIGlmIChleGlzdGluZ1R5cGUgJiYgdHlwZW9mIGV4aXN0aW5nVHlwZSA9PT0gXCJzdHJpbmdcIiAmJiBleGlzdGluZ1R5cGUuc3RhcnRzV2l0aChcImNjLlwiKSkgcmV0dXJuIGV4aXN0aW5nVHlwZTtcbiAgaWYgKHZhbHVlID09PSBudWxsIHx8IHZhbHVlID09PSB1bmRlZmluZWQpIHJldHVybiBleGlzdGluZ1R5cGUgfHwgXCJjYy5TdHJpbmdcIjtcbiAgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJib29sZWFuXCIpIHJldHVybiBcImNjLkJvb2xlYW5cIjtcbiAgaWYgKHR5cGVvZiB2YWx1ZSA9PT0gXCJudW1iZXJcIikgcmV0dXJuIE51bWJlci5pc0ludGVnZXIodmFsdWUpID8gXCJjYy5JbnRlZ2VyXCIgOiBcImNjLkZsb2F0XCI7XG4gIGlmICh0eXBlb2YgdmFsdWUgPT09IFwic3RyaW5nXCIpIHJldHVybiBcImNjLlN0cmluZ1wiO1xuICBpZiAodHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIHZhbHVlICE9PSBudWxsICYmIFwiX191dWlkX19cIiBpbiB2YWx1ZSkgcmV0dXJuIChleGlzdGluZ1R5cGUgYXMgc3RyaW5nKSB8fCBcImNjLkFzc2V0XCI7XG4gIHJldHVybiAoZXhpc3RpbmdUeXBlIGFzIHN0cmluZykgfHwgXCJjYy5TdHJpbmdcIjtcbn1cblxuLyoqIFJlc29sdmUgcHJvamVjdCBwYXRoIG9yIG9wdGlvbnMgbGlzdCBpbmRleCB0byBhc3NldCB1dWlkLiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVBc3NldFBhdGhUb1V1aWQoXG4gIHBhdGhPckluZGV4OiBzdHJpbmcgfCBudW1iZXIsXG4gIG9wdHM/OiB7IGFzc2V0VHlwZT86IHN0cmluZzsgb3B0aW9uc0xpc3Q/OiBBcnJheTx7IHV1aWQ/OiBzdHJpbmc7IHBhdGg/OiBzdHJpbmc7IHVybD86IHN0cmluZyB9PiB9XG4pOiBQcm9taXNlPHN0cmluZz4ge1xuICBpZiAodHlwZW9mIHBhdGhPckluZGV4ID09PSBcIm51bWJlclwiKSB7XG4gICAgY29uc3QgbGlzdCA9IG9wdHM/Lm9wdGlvbnNMaXN0IHx8IFtdO1xuICAgIGNvbnN0IGlkeCA9IE1hdGguZmxvb3IocGF0aE9ySW5kZXgpO1xuICAgIGlmIChpZHggPCAwIHx8IGlkeCA+PSBsaXN0Lmxlbmd0aCkgdGhyb3cgbmV3IEVycm9yKGBhc3NldEluZGV4ICR7cGF0aE9ySW5kZXh9IG91dCBvZiByYW5nZSAoJHtsaXN0Lmxlbmd0aH0gaXRlbXMpYCk7XG4gICAgY29uc3QgdSA9IGxpc3RbaWR4XS51dWlkID8/IChsaXN0W2lkeF0gYXMgYW55KS52YWx1ZT8udXVpZDtcbiAgICBpZiAoIXUpIHRocm93IG5ldyBFcnJvcihgb3B0aW9uc1ske2lkeH1dIGhhcyBubyB1dWlkYCk7XG4gICAgY29uc3QgbWFpblV1aWQgPSBTdHJpbmcodSkudHJpbSgpO1xuICAgIGlmIChvcHRzPy5hc3NldFR5cGUgJiYgb3B0cy5hc3NldFR5cGUudG9Mb3dlckNhc2UoKS5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpICYmICFtYWluVXVpZC5pbmNsdWRlcyhcIkBcIikpIHtcbiAgICAgIHJldHVybiBtYWluVXVpZCArIFwiQGY5OTQxXCI7XG4gICAgfVxuICAgIHJldHVybiBtYWluVXVpZDtcbiAgfVxuICBjb25zdCBwYXRoUmF3ID0gU3RyaW5nKHBhdGhPckluZGV4KS50cmltKCk7XG4gIGlmICghcGF0aFJhdykgdGhyb3cgbmV3IEVycm9yKFwiYXNzZXRQYXRoIGlzIGVtcHR5XCIpO1xuICBjb25zdCBwYXRoID0gcGF0aFJhdy5yZXBsYWNlKC9cXFxcL2csIFwiL1wiKTtcblxuICBjb25zdCBzZWVuID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gIGNvbnN0IGNhbmRpZGF0ZXM6IHN0cmluZ1tdID0gW107XG4gIGNvbnN0IGFkZENhbmRpZGF0ZSA9IChzOiBzdHJpbmcpID0+IHtcbiAgICBjb25zdCB0ID0gcy50cmltKCkucmVwbGFjZSgvXFxcXC9nLCBcIi9cIik7XG4gICAgaWYgKCF0IHx8IHNlZW4uaGFzKHQpKSByZXR1cm47XG4gICAgc2Vlbi5hZGQodCk7XG4gICAgY2FuZGlkYXRlcy5wdXNoKHQpO1xuICB9O1xuXG4gIGFkZENhbmRpZGF0ZShwYXRoKTtcbiAgaWYgKHBhdGguc3RhcnRzV2l0aChcImRiOi8vXCIpKSB7XG4gICAgY29uc3QgcmVzdCA9IHBhdGguc2xpY2UoXCJkYjovL1wiLmxlbmd0aCkucmVwbGFjZSgvXlxcLysvLCBcIlwiKTtcbiAgICBhZGRDYW5kaWRhdGUocmVzdCk7XG4gICAgYWRkQ2FuZGlkYXRlKHRvQXNzZXREYlVybChyZXN0KSk7XG4gIH0gZWxzZSB7XG4gICAgYWRkQ2FuZGlkYXRlKHRvQXNzZXREYlVybChwYXRoKSk7XG4gICAgaWYgKCEvXmFzc2V0c1xcLy9pLnRlc3QocGF0aCkpIHtcbiAgICAgIGFkZENhbmRpZGF0ZShcImFzc2V0cy9cIiArIHBhdGgucmVwbGFjZSgvXlxcLysvLCBcIlwiKSk7XG4gICAgfVxuICB9XG5cbiAgY29uc3QgYmFzZSA9IHBhdGgucmVwbGFjZSgvXmRiOlxcL1xcL2Fzc2V0c1xcLz8vaSwgXCJcIikucmVwbGFjZSgvXmFzc2V0c1xcLz8vaSwgXCJcIik7XG4gIGlmICghL1xcLihwbmd8anBnfGpwZWd8d2VicHxwcmVmYWJ8c2NlbmV8bXRsfGVmZmVjdHxhdGxhc3xqc29ufHR0ZnxvdGZ8bXAzfHdhdnxvZ2cpJC9pLnRlc3QocGF0aCkpIHtcbiAgICBhZGRDYW5kaWRhdGUocGF0aCArIFwiLnBuZ1wiKTtcbiAgICBhZGRDYW5kaWRhdGUoYmFzZSArIFwiLnBuZ1wiKTtcbiAgICBhZGRDYW5kaWRhdGUoXCJhc3NldHMvXCIgKyBiYXNlICsgXCIucG5nXCIpO1xuICAgIGFkZENhbmRpZGF0ZShcImRiOi8vYXNzZXRzL1wiICsgYmFzZSArIFwiLnBuZ1wiKTtcbiAgICBhZGRDYW5kaWRhdGUodG9Bc3NldERiVXJsKGJhc2UgKyBcIi5wbmdcIikpO1xuICB9XG4gIGZvciAoY29uc3QgcCBvZiBjYW5kaWRhdGVzKSB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGluZm8gPSBhd2FpdCBFZGl0b3IuTWVzc2FnZS5yZXF1ZXN0KFwiYXNzZXQtZGJcIiwgXCJxdWVyeS1hc3NldC1pbmZvXCIsIHApIGFzIGFueTtcbiAgICAgIGlmIChpbmZvICYmIChpbmZvLnV1aWQgIT0gbnVsbCB8fCBpbmZvLl9fdXVpZF9fICE9IG51bGwpKSB7XG4gICAgICAgIGNvbnN0IG1haW5VdWlkID0gU3RyaW5nKGluZm8udXVpZCA/PyBpbmZvLl9fdXVpZF9fKS50cmltKCk7XG4gICAgICAgIC8vIFBpY2sgbWF0Y2hpbmcgc3ViLWFzc2V0IChTcHJpdGVGcmFtZSAvIFRleHR1cmUyRClcbiAgICAgICAgaWYgKG9wdHM/LmFzc2V0VHlwZSkge1xuICAgICAgICAgIGNvbnN0IHRhcmdldFR5cGUgPSBvcHRzLmFzc2V0VHlwZS50b0xvd2VyQ2FzZSgpO1xuICAgICAgICAgIGlmIChpbmZvLnN1YkFzc2V0cykge1xuICAgICAgICAgICAgZm9yIChjb25zdCBzdWJLZXkgb2YgT2JqZWN0LmtleXMoaW5mby5zdWJBc3NldHMpKSB7XG4gICAgICAgICAgICAgIGNvbnN0IHN1YkFzc2V0ID0gaW5mby5zdWJBc3NldHNbc3ViS2V5XTtcbiAgICAgICAgICAgICAgaWYgKHN1YkFzc2V0ICYmIHN1YkFzc2V0LnR5cGUgJiYgc3ViQXNzZXQudHlwZS50b0xvd2VyQ2FzZSgpID09PSB0YXJnZXRUeXBlKSB7XG4gICAgICAgICAgICAgICAgcmV0dXJuIFN0cmluZyhzdWJBc3NldC51dWlkID8/IHN1YkFzc2V0Ll9fdXVpZF9fKS50cmltKCk7XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9XG4gICAgICAgICAgLy8gRmFsbGJhY2s6IFNwcml0ZUZyYW1lIG9uIGltYWdlIG1haW4gYXNzZXQgLT4gYXBwZW5kIEBmOTk0MVxuICAgICAgICAgIGlmICh0YXJnZXRUeXBlLmluY2x1ZGVzKFwic3ByaXRlZnJhbWVcIikgJiYgaW5mby50eXBlICYmIGluZm8udHlwZS50b0xvd2VyQ2FzZSgpLmluY2x1ZGVzKFwiaW1hZ2VcIikpIHtcbiAgICAgICAgICAgIHJldHVybiBtYWluVXVpZCArIFwiQGY5OTQxXCI7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIHJldHVybiBtYWluVXVpZDtcbiAgICAgIH1cbiAgICB9IGNhdGNoIChfKSB7fVxuICB9XG4gIHRyeSB7XG4gICAgY29uc3QgbGlzdCA9IGF3YWl0IEVkaXRvci5NZXNzYWdlLnJlcXVlc3QoXCJhc3NldC1kYlwiLCBcInF1ZXJ5LWFzc2V0c1wiLCB7IGV4dG5hbWU6IFtcIi5wbmdcIiwgXCIuanBnXCIsIFwiLmpwZWdcIiwgXCIud2VicFwiLCBcIi5wcmVmYWJcIiwgXCIuc2NlbmVcIl0gfSkgYXMgYW55W107XG4gICAgaWYgKEFycmF5LmlzQXJyYXkobGlzdCkgJiYgbGlzdC5sZW5ndGggPiAwKSB7XG4gICAgICBjb25zdCBwYXRoTm9ybSA9IGJhc2UucmVwbGFjZSgvXFxcXC9nLCBcIi9cIikudG9Mb3dlckNhc2UoKTtcbiAgICAgIGNvbnN0IHBhdGhTZWdtZW50cyA9IHBhdGhOb3JtLnNwbGl0KFwiL1wiKS5maWx0ZXIoQm9vbGVhbik7XG4gICAgICBjb25zdCBsYXN0U2VnbWVudCA9IHBhdGhTZWdtZW50cy5sZW5ndGggPiAwID8gcGF0aFNlZ21lbnRzW3BhdGhTZWdtZW50cy5sZW5ndGggLSAxXSA6IFwiXCI7XG4gICAgICBmb3IgKGNvbnN0IGl0ZW0gb2YgbGlzdCkge1xuICAgICAgICBjb25zdCBwID0gKGl0ZW0ucGF0aCA/PyBpdGVtLnVybCA/PyBcIlwiKS5yZXBsYWNlKC9cXFxcL2csIFwiL1wiKTtcbiAgICAgICAgY29uc3QgcE5vcm0gPSBwLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgIGlmICghcCkgY29udGludWU7XG4gICAgICAgIGNvbnN0IHV1aWQgPSBpdGVtLnV1aWQgPz8gaXRlbS52YWx1ZT8udXVpZDtcbiAgICAgICAgaWYgKCF1dWlkKSBjb250aW51ZTtcbiAgICAgICAgaWYgKHBOb3JtID09PSBwYXRoTm9ybSB8fCBwTm9ybS5lbmRzV2l0aChcIi9cIiArIHBhdGhOb3JtKSB8fCBwTm9ybS5lbmRzV2l0aChwYXRoTm9ybSArIFwiLnBuZ1wiKSB8fFxuICAgICAgICAgICAgcE5vcm0uaW5jbHVkZXMoXCIvXCIgKyBwYXRoTm9ybSkgfHwgcE5vcm0uaW5jbHVkZXMocGF0aE5vcm0gKyBcIi5wbmdcIikgfHxcbiAgICAgICAgICAgIChsYXN0U2VnbWVudCAmJiAocE5vcm0uZW5kc1dpdGgoXCIvXCIgKyBsYXN0U2VnbWVudCkgfHwgcE5vcm0uZW5kc1dpdGgoXCIvXCIgKyBsYXN0U2VnbWVudCArIFwiLnBuZ1wiKSkpKSB7XG5cbiAgICAgICAgICBjb25zdCBtYWluVXVpZCA9IFN0cmluZyh1dWlkKS50cmltKCk7XG4gICAgICAgICAgaWYgKG9wdHM/LmFzc2V0VHlwZSkge1xuICAgICAgICAgICAgY29uc3QgdGFyZ2V0VHlwZSA9IG9wdHMuYXNzZXRUeXBlLnRvTG93ZXJDYXNlKCk7XG4gICAgICAgICAgICBpZiAodGFyZ2V0VHlwZS5pbmNsdWRlcyhcInNwcml0ZWZyYW1lXCIpICYmIC9cXC4ocG5nfGpwZ3xqcGVnfHdlYnApJC8udGVzdChwTm9ybSkgJiYgIW1haW5VdWlkLmluY2x1ZGVzKFwiQFwiKSkge1xuICAgICAgICAgICAgICByZXR1cm4gbWFpblV1aWQgKyBcIkBmOTk0MVwiO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH1cbiAgICAgICAgICByZXR1cm4gbWFpblV1aWQ7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG4gIH0gY2F0Y2ggKF8pIHt9XG4gIHRocm93IG5ldyBFcnJvcihgQ291bGQgbm90IHJlc29sdmUgYXNzZXQgdXVpZDsgdHJpZWQ6ICR7Y2FuZGlkYXRlcy5zbGljZSgwLCA1KS5qb2luKFwiLCBcIil9IGFuZCBxdWVyeS1hc3NldHNgKTtcbn1cblxuY29uc3QgQ09NUE9ORU5UX0FMSUFTRVM6IFJlY29yZDxzdHJpbmcsIHN0cmluZ1tdPiA9IHtcbiAgXCJsYWJlbFwiOiBbXCJsYWJlbFwiLCBcInJpY2h2aWV3XCIsIFwiY2MubGFiZWxcIiwgXCJjYy5yaWNodmlld1wiXSxcbiAgXCJjYy5sYWJlbFwiOiBbXCJsYWJlbFwiLCBcInJpY2h2aWV3XCIsIFwiY2MubGFiZWxcIiwgXCJjYy5yaWNodmlld1wiXSxcbiAgXCJyaWNodmlld1wiOiBbXCJyaWNodmlld1wiLCBcImxhYmVsXCIsIFwiY2MucmljaHZpZXdcIiwgXCJjYy5sYWJlbFwiXSxcbiAgXCJjYy5yaWNodmlld1wiOiBbXCJyaWNodmlld1wiLCBcImxhYmVsXCIsIFwiY2MucmljaHZpZXdcIiwgXCJjYy5sYWJlbFwiXSxcbiAgXCJ3aWRnZXRcIjogW1wid2lkZ2V0XCIsIFwiY2Mud2lkZ2V0XCIsIFwidWl3aWRnZXRcIl0sXG4gIFwiY2Mud2lkZ2V0XCI6IFtcIndpZGdldFwiLCBcImNjLndpZGdldFwiLCBcInVpd2lkZ2V0XCJdLFxuICBcInNwcml0ZVwiOiBbXCJzcHJpdGVcIiwgXCJjYy5zcHJpdGVcIiwgXCJzcHJpdGVyZW5kZXJlclwiLCBcImNjLnNwcml0ZXJlbmRlcmVyXCIsIFwidWlzcHJpdGVcIiwgXCJjYy51aXNwcml0ZVwiXSxcbiAgXCJjYy5zcHJpdGVcIjogW1wic3ByaXRlXCIsIFwiY2Muc3ByaXRlXCIsIFwic3ByaXRlcmVuZGVyZXJcIiwgXCJjYy5zcHJpdGVyZW5kZXJlclwiLCBcInVpc3ByaXRlXCIsIFwiY2MudWlzcHJpdGVcIl0sXG59O1xuY29uc3QgUFJPUEVSVFlfQUxJQVNFUzogUmVjb3JkPHN0cmluZywgc3RyaW5nW10+ID0ge1xuICBcInN0cmluZ1wiOiBbXCJzdHJpbmdcIiwgXCJ0ZXh0XCJdLFxuICBcInRleHRcIjogW1widGV4dFwiLCBcInN0cmluZ1wiXSxcbiAgXCJzcHJpdGVmcmFtZVwiOiBbXCJzcHJpdGVGcmFtZVwiLCBcInNwcml0ZWZyYW1lXCIsIFwic3ByaXRlX2ZyYW1lXCJdLFxuICBcInNwcml0ZUZyYW1lXCI6IFtcInNwcml0ZUZyYW1lXCIsIFwic3ByaXRlZnJhbWVcIiwgXCJzcHJpdGVfZnJhbWVcIl0sXG59O1xuXG5mdW5jdGlvbiByZXNvbHZlUHJvcEZyb21WYWx1ZU9iaih2YWx1ZU9iajogYW55LCBwcm9wZXJ0eTogc3RyaW5nKTogeyBhY3R1YWxQcm9wOiBzdHJpbmc7IHByb3A6IHVua25vd24gfSB8IG51bGwge1xuICBpZiAoIXZhbHVlT2JqIHx8IHR5cGVvZiB2YWx1ZU9iaiAhPT0gXCJvYmplY3RcIikgcmV0dXJuIG51bGw7XG4gIGNvbnN0IHByb3BLZXlzID0gUFJPUEVSVFlfQUxJQVNFU1twcm9wZXJ0eV0gfHwgW3Byb3BlcnR5XTtcbiAgZm9yIChjb25zdCBrZXkgb2YgcHJvcEtleXMpIHtcbiAgICBpZiAoT2JqZWN0LnByb3RvdHlwZS5oYXNPd25Qcm9wZXJ0eS5jYWxsKHZhbHVlT2JqLCBrZXkpKSB7XG4gICAgICByZXR1cm4geyBhY3R1YWxQcm9wOiBrZXksIHByb3A6IHZhbHVlT2JqW2tleV0gfTtcbiAgICB9XG4gIH1cbiAgY29uc3QgcHJvcEwgPSBTdHJpbmcocHJvcGVydHkpLnRvTG93ZXJDYXNlKCk7XG4gIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKHZhbHVlT2JqKSkge1xuICAgIGlmIChrZXkuc3RhcnRzV2l0aChcIl9fXCIpKSBjb250aW51ZTtcbiAgICBpZiAoa2V5LnRvTG93ZXJDYXNlKCkgPT09IHByb3BMKSByZXR1cm4geyBhY3R1YWxQcm9wOiBrZXksIHByb3A6IHZhbHVlT2JqW2tleV0gfTtcbiAgfVxuICByZXR1cm4gbnVsbDtcbn1cblxuLyoqIENvbXBvbmVudCB0eXBlIHN0cmluZyBmcm9tIGR1bXAgKF9fdHlwZV9fIC8gdHlwZS52YWx1ZSAvIHR5cGUpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGdldENvbXBUeXBlKGM6IGFueSk6IHN0cmluZyB7XG4gIGlmICghYykgcmV0dXJuIFwiXCI7XG4gIGlmIChjLl9fdHlwZV9fICE9IG51bGwgJiYgdHlwZW9mIGMuX190eXBlX18gPT09IFwic3RyaW5nXCIpIHJldHVybiBjLl9fdHlwZV9fO1xuICBpZiAoYy50eXBlICE9IG51bGwpIHtcbiAgICBpZiAodHlwZW9mIGMudHlwZSA9PT0gXCJzdHJpbmdcIikgcmV0dXJuIGMudHlwZTtcbiAgICBpZiAodHlwZW9mIGMudHlwZSA9PT0gXCJvYmplY3RcIiAmJiBjLnR5cGUudmFsdWUgIT0gbnVsbCkgcmV0dXJuIFN0cmluZyhjLnR5cGUudmFsdWUpO1xuICB9XG4gIHJldHVybiBcIlwiO1xufVxuXG4vKiogUmVzb2x2ZSBjb21wb25lbnQgaW5kZXggYW5kIHByb3BlcnR5IHBhdGhzIGZvciBzZXQtcHJvcGVydHkuICovXG5leHBvcnQgZnVuY3Rpb24gcmVzb2x2ZUNvbXBvbmVudFByb3BlcnR5UGF0aChcbiAgbm9kZUR1bXA6IGFueSxcbiAgY29tcG9uZW50OiBudW1iZXIgfCBzdHJpbmcsXG4gIHByb3BlcnR5OiBzdHJpbmdcbik6IHsgaW5kZXg6IG51bWJlcjsgcGF0aFNsYXNoOiBzdHJpbmc7IHBhdGhEb3Q6IHN0cmluZzsgcGF0aERvdERpcmVjdDogc3RyaW5nOyBkdW1wVHlwZT86IHN0cmluZzsgaXNBc3NldD86IGJvb2xlYW4gfSB8IG51bGwge1xuICBsZXQgY29tcHMgPSBub2RlRHVtcCAmJiBub2RlRHVtcC5fX2NvbXBzX187XG4gIGlmICghY29tcHMpIHJldHVybiBudWxsO1xuICBpZiAoIUFycmF5LmlzQXJyYXkoY29tcHMpKSB7XG4gICAgY29uc3Qga2V5cyA9IE9iamVjdC5rZXlzKGNvbXBzKS5maWx0ZXIoKGspID0+IC9eXFxkKyQvLnRlc3QoaykpLm1hcCgoaykgPT4gcGFyc2VJbnQoaywgMTApKS5zb3J0KChhLCBiKSA9PiBhIC0gYik7XG4gICAgY29tcHMgPSBrZXlzLm1hcCgoaykgPT4gKGNvbXBzIGFzIGFueSlba10pO1xuICB9XG4gIGlmICghY29tcHMubGVuZ3RoKSByZXR1cm4gbnVsbDtcbiAgbGV0IGlkeCA9IC0xO1xuICBpZiAodHlwZW9mIGNvbXBvbmVudCA9PT0gXCJudW1iZXJcIikge1xuICAgIGlkeCA9IGNvbXBvbmVudCA+PSAwICYmIGNvbXBvbmVudCA8IGNvbXBzLmxlbmd0aCA/IGNvbXBvbmVudCA6IC0xO1xuICB9IGVsc2Uge1xuICAgIGNvbnN0IG5lZWRsZSA9IFN0cmluZyhjb21wb25lbnQpLnRyaW0oKS50b0xvd2VyQ2FzZSgpO1xuICAgIGNvbnN0IGFsaWFzZXMgPSBDT01QT05FTlRfQUxJQVNFU1tuZWVkbGVdIHx8IFtuZWVkbGVdO1xuICAgIGNvbnN0IGNvbXBvbmVudE1hdGNoZXM6IG51bWJlcltdID0gW107XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb21wcy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgYyA9IGNvbXBzW2ldO1xuICAgICAgY29uc3QgbmFtZSA9IChjICYmIChjLnZhbHVlICYmIGMudmFsdWUubmFtZSB8fCBjLm5hbWUpKSB8fCBcIlwiO1xuICAgICAgY29uc3QgdHlwZSA9IGdldENvbXBUeXBlKGMpO1xuICAgICAgY29uc3QgbmFtZUwgPSBTdHJpbmcobmFtZSkudG9Mb3dlckNhc2UoKTtcbiAgICAgIGNvbnN0IHR5cGVMID0gU3RyaW5nKHR5cGUpLnRvTG93ZXJDYXNlKCk7XG4gICAgICBjb25zdCBtYXRjaCA9IGFsaWFzZXMuc29tZSgoYSkgPT4gbmFtZUwuaW5jbHVkZXMoYSkgfHwgdHlwZUwuaW5jbHVkZXMoYSkgfHwgbmFtZUwgPT09IGEgfHwgdHlwZUwgPT09IGEpXG4gICAgICAgIHx8IG5hbWVMLmluY2x1ZGVzKG5lZWRsZSkgfHwgdHlwZUwuaW5jbHVkZXMobmVlZGxlKTtcbiAgICAgIGlmIChtYXRjaCkgY29tcG9uZW50TWF0Y2hlcy5wdXNoKGkpO1xuICAgIH1cbiAgICBmb3IgKGNvbnN0IGkgb2YgY29tcG9uZW50TWF0Y2hlcykge1xuICAgICAgY29uc3QgdmFsdWVPYmogPSBjb21wc1tpXSAmJiAoY29tcHNbaV0uX192YWx1ZV9fICE9PSB1bmRlZmluZWQgPyBjb21wc1tpXS5fX3ZhbHVlX18gOiBjb21wc1tpXS52YWx1ZSk7XG4gICAgICBpZiAocmVzb2x2ZVByb3BGcm9tVmFsdWVPYmoodmFsdWVPYmosIHByb3BlcnR5KSkge1xuICAgICAgICBpZHggPSBpO1xuICAgICAgICBicmVhaztcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKGlkeCA8IDAgJiYgY29tcG9uZW50TWF0Y2hlcy5sZW5ndGggPiAwKSBpZHggPSBjb21wb25lbnRNYXRjaGVzWzBdO1xuICAgIGlmIChpZHggPCAwKSB7XG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvbXBzLmxlbmd0aDsgaSsrKSB7XG4gICAgICAgIGNvbnN0IHZhbHVlT2JqID0gY29tcHNbaV0gJiYgKGNvbXBzW2ldLl9fdmFsdWVfXyAhPT0gdW5kZWZpbmVkID8gY29tcHNbaV0uX192YWx1ZV9fIDogY29tcHNbaV0udmFsdWUpO1xuICAgICAgICBpZiAocmVzb2x2ZVByb3BGcm9tVmFsdWVPYmoodmFsdWVPYmosIHByb3BlcnR5KSkge1xuICAgICAgICAgIGlkeCA9IGk7XG4gICAgICAgICAgYnJlYWs7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG4gIH1cbiAgaWYgKGlkeCA8IDApIHJldHVybiBudWxsO1xuICBjb25zdCBjb21wID0gY29tcHNbaWR4XTtcbiAgY29uc3QgdmFsdWVPYmogPSBjb21wICYmIChjb21wLl9fdmFsdWVfXyAhPT0gdW5kZWZpbmVkID8gY29tcC5fX3ZhbHVlX18gOiBjb21wLnZhbHVlKTtcbiAgaWYgKCF2YWx1ZU9iaikgcmV0dXJuIG51bGw7XG4gIGNvbnN0IHJlc29sdmVkID0gcmVzb2x2ZVByb3BGcm9tVmFsdWVPYmoodmFsdWVPYmosIHByb3BlcnR5KTtcbiAgaWYgKCFyZXNvbHZlZCkgcmV0dXJuIG51bGw7XG4gIGNvbnN0IHsgYWN0dWFsUHJvcCwgcHJvcCB9ID0gcmVzb2x2ZWQ7XG4gIGNvbnN0IHAgPSBwcm9wIGFzIGFueTtcbiAgY29uc3QgaXNBc3NldCA9IHByb3AgJiYgdHlwZW9mIHByb3AgPT09IFwib2JqZWN0XCIgJiYgKHAgJiYgKHAuX191dWlkX18gIT0gbnVsbCB8fCBwLnR5cGUgPT09IFwiY2MuQXNzZXRcIiB8fCBwLnR5cGUgPT09IFwiY2MuU3ByaXRlRnJhbWVcIikpO1xuICBsZXQgZHVtcFR5cGUgPSBwcm9wICYmIHR5cGVvZiBwcm9wID09PSBcIm9iamVjdFwiICYmIHAgJiYgcC50eXBlID8gU3RyaW5nKHAudHlwZSkgOiAoaXNBc3NldCA/IFwiY2MuQXNzZXRcIiA6IFwiY2MuU3RyaW5nXCIpO1xuICBpZiAoYWN0dWFsUHJvcCAmJiBTdHJpbmcoYWN0dWFsUHJvcCkudG9Mb3dlckNhc2UoKSA9PT0gXCJzcHJpdGVmcmFtZVwiKSBkdW1wVHlwZSA9IFwiY2MuU3ByaXRlRnJhbWVcIjtcbiAgcmV0dXJuIHtcbiAgICBpbmRleDogaWR4LFxuICAgIHBhdGhTbGFzaDogYGNvbXBvbmVudHMvJHtpZHh9L19fdmFsdWVfXy8ke2FjdHVhbFByb3B9YCxcbiAgICBwYXRoRG90OiBgX19jb21wc19fLiR7aWR4fS52YWx1ZS4ke2FjdHVhbFByb3B9YCxcbiAgICBwYXRoRG90RGlyZWN0OiBgX19jb21wc19fLiR7aWR4fS4ke2FjdHVhbFByb3B9YCxcbiAgICBkdW1wVHlwZSxcbiAgICBpc0Fzc2V0OiAhIWlzQXNzZXQgfHwgZHVtcFR5cGUgPT09IFwiY2MuU3ByaXRlRnJhbWVcIlxuICB9O1xufVxuXG4vKiogV1lTSVdZRyBpbnNwZWN0b3Igc3VtbWFyeSBmcm9tIENvY29zIDMueCBkdW1wOiBub2RlIGtleXMgYW5kIF9fY29tcHNfXy5pLnByb3AgcGF0aHMuICovXG5leHBvcnQgZnVuY3Rpb24gYnVpbGROb2RlSW5zcGVjdG9yU3VtbWFyeShkdW1wOiBhbnksIG5vZGVVdWlkOiBzdHJpbmcpOiB7XG4gIHV1aWQ6IHN0cmluZztcbiAgbmFtZTogc3RyaW5nO1xuICBub2RlUHJvcGVydGllczogQXJyYXk8eyBuYW1lOiBzdHJpbmc7IHBhdGg6IHN0cmluZzsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93bjsgc2V0SGludDogc3RyaW5nIH0+O1xuICBjb21wb25lbnRzOiBBcnJheTx7IGluZGV4OiBudW1iZXI7IHR5cGU6IHN0cmluZzsgcHJvcGVydGllczogQXJyYXk8eyBuYW1lOiBzdHJpbmc7IHBhdGg6IHN0cmluZzsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93bjsgc2V0SGludDogc3RyaW5nIH0+IH0+O1xufSB7XG4gIGNvbnN0IG91dCA9IHtcbiAgICB1dWlkOiBub2RlVXVpZCxcbiAgICBuYW1lOiAoZHVtcD8ubmFtZT8udmFsdWUgPz8gZHVtcD8ubmFtZSA/PyBcIlwiKSBhcyBzdHJpbmcsXG4gICAgbm9kZVByb3BlcnRpZXM6IFtdIGFzIEFycmF5PHsgbmFtZTogc3RyaW5nOyBwYXRoOiBzdHJpbmc7IHR5cGU6IHN0cmluZzsgdmFsdWU6IHVua25vd247IHNldEhpbnQ6IHN0cmluZyB9PixcbiAgICBjb21wb25lbnRzOiBbXSBhcyBBcnJheTx7IGluZGV4OiBudW1iZXI7IHR5cGU6IHN0cmluZzsgcHJvcGVydGllczogQXJyYXk8eyBuYW1lOiBzdHJpbmc7IHBhdGg6IHN0cmluZzsgdHlwZTogc3RyaW5nOyB2YWx1ZTogdW5rbm93bjsgc2V0SGludDogc3RyaW5nIH0+IH0+LFxuICB9O1xuXG4gIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKGR1bXAgfHwge30pKSB7XG4gICAgaWYgKGtleS5zdGFydHNXaXRoKFwiX19cIikpIGNvbnRpbnVlO1xuICAgIGNvbnN0IHByb3BEdW1wID0gZHVtcFtrZXldO1xuICAgIGlmIChwcm9wRHVtcCAmJiB0eXBlb2YgcHJvcER1bXAgPT09IFwib2JqZWN0XCIgJiYgXCJ0eXBlXCIgaW4gcHJvcER1bXAgJiYgXCJ2YWx1ZVwiIGluIHByb3BEdW1wKSB7XG4gICAgICBjb25zdCB0eXBlID0gU3RyaW5nKHByb3BEdW1wLnR5cGUpO1xuICAgICAgY29uc3QgdmFsdWUgPSBwcm9wRHVtcC52YWx1ZTtcbiAgICAgIGNvbnN0IGlzQXNzZXQgPSB2YWx1ZSAmJiB0eXBlb2YgdmFsdWUgPT09IFwib2JqZWN0XCIgJiYgXCJfX3V1aWRfX1wiIGluIHZhbHVlO1xuICAgICAgb3V0Lm5vZGVQcm9wZXJ0aWVzLnB1c2goe1xuICAgICAgICBuYW1lOiBrZXksXG4gICAgICAgIHBhdGg6IGtleSxcbiAgICAgICAgdHlwZSxcbiAgICAgICAgdmFsdWU6IGlzQXNzZXQgPyAodmFsdWUgYXMgYW55KS5fX3V1aWRfXyA6IHZhbHVlLFxuICAgICAgICBzZXRIaW50OiBgdXBkYXRlX25vZGUodXVpZCwgcGF0aD1cIiR7a2V5fVwiLCB2YWx1ZT0uLi4pYCxcbiAgICAgIH0pO1xuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGNvbXBzID0gZHVtcD8uX19jb21wc19fO1xuICBpZiAoQXJyYXkuaXNBcnJheShjb21wcykpIHtcbiAgICBjb21wcy5mb3JFYWNoKChjb21wOiBhbnksIGluZGV4OiBudW1iZXIpID0+IHtcbiAgICAgIGNvbnN0IGNvbXBUeXBlID0gY29tcD8uX190eXBlX18gPz8gXCJVbmtub3duXCI7XG4gICAgICBjb25zdCBjb21wU3VtbWFyeSA9IHsgaW5kZXgsIHR5cGU6IFN0cmluZyhjb21wVHlwZSksIHByb3BlcnRpZXM6IFtdIGFzIEFycmF5PHsgbmFtZTogc3RyaW5nOyBwYXRoOiBzdHJpbmc7IHR5cGU6IHN0cmluZzsgdmFsdWU6IHVua25vd247IHNldEhpbnQ6IHN0cmluZyB9PiB9O1xuXG4gICAgICBmb3IgKGNvbnN0IGtleSBvZiBPYmplY3Qua2V5cyhjb21wIHx8IHt9KSkge1xuICAgICAgICBpZiAoa2V5LnN0YXJ0c1dpdGgoXCJfX1wiKSkgY29udGludWU7XG4gICAgICAgIGNvbnN0IHByb3BEdW1wID0gY29tcFtrZXldO1xuICAgICAgICBpZiAocHJvcER1bXAgJiYgdHlwZW9mIHByb3BEdW1wID09PSBcIm9iamVjdFwiICYmIFwidHlwZVwiIGluIHByb3BEdW1wICYmIFwidmFsdWVcIiBpbiBwcm9wRHVtcCkge1xuICAgICAgICAgIGNvbnN0IHR5cGUgPSBTdHJpbmcocHJvcER1bXAudHlwZSk7XG4gICAgICAgICAgY29uc3QgdmFsdWUgPSBwcm9wRHVtcC52YWx1ZTtcbiAgICAgICAgICBjb25zdCBpc0Fzc2V0ID0gdmFsdWUgJiYgdHlwZW9mIHZhbHVlID09PSBcIm9iamVjdFwiICYmIFwiX191dWlkX19cIiBpbiB2YWx1ZTtcbiAgICAgICAgICBjb25zdCBlbmdpbmVQYXRoID0gYF9fY29tcHNfXy4ke2luZGV4fS4ke2tleX1gO1xuICAgICAgICAgIGNvbXBTdW1tYXJ5LnByb3BlcnRpZXMucHVzaCh7XG4gICAgICAgICAgICBuYW1lOiBrZXksXG4gICAgICAgICAgICBwYXRoOiBlbmdpbmVQYXRoLFxuICAgICAgICAgICAgdHlwZSxcbiAgICAgICAgICAgIHZhbHVlOiBpc0Fzc2V0ID8gKHZhbHVlIGFzIGFueSkuX191dWlkX18gOiB2YWx1ZSxcbiAgICAgICAgICAgIHNldEhpbnQ6IGB1cGRhdGVfbm9kZSh1dWlkLCBwYXRoPVwiJHtlbmdpbmVQYXRofVwiLCB2YWx1ZT0uLi4pYCxcbiAgICAgICAgICB9KTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgICAgb3V0LmNvbXBvbmVudHMucHVzaChjb21wU3VtbWFyeSk7XG4gICAgfSk7XG4gIH1cbiAgcmV0dXJuIG91dDtcbn1cbiJdfQ==