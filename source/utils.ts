/**
 * Helpers: node/component paths, UUID checks, asset path resolution, inspector summaries.
 */

/** Merge position.x / scale.x style paths into full Vec3 set-property writes. */
export async function normalizeSetProperty(
  uuid: string,
  path: string,
  value: unknown,
  explicitType?: string
): Promise<{ path: string; dump: { type: string; value: unknown }; record?: boolean }> {
  const p = String(path).trim();
  const m = p.match(/^(position|scale|rotation|eulerAngles)\.(x|y|z)$/i);
  if (m) {
    const [, base, axis] = m;
    let current: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };
    try {
      const nodeDump = await Editor.Message.request("scene", "query-node", uuid) as any;
      if (nodeDump && nodeDump[base] && nodeDump[base].value && typeof nodeDump[base].value === "object") {
        const v = nodeDump[base].value;
        current = { x: Number(v.x) || 0, y: Number(v.y) || 0, z: Number(v.z) || 0 };
      }
    } catch (_) {}
    const num = Number(value);
    if (axis.toLowerCase() === "x") current.x = num;
    else if (axis.toLowerCase() === "y") current.y = num;
    else current.z = num;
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
    let current: Record<string, number> = isContentSize ? { width: 100, height: 100 } : { x: 0.5, y: 0.5 };
    let compIdx = 0;
    try {
      const nodeDump = await Editor.Message.request("scene", "query-node", uuid) as any;
      if (nodeDump && nodeDump.__comps__) {
        const comps = Array.isArray(nodeDump.__comps__) ? nodeDump.__comps__ : Object.keys(nodeDump.__comps__).map((k: string) => nodeDump.__comps__[k]);
        const idx = comps.findIndex((c: any) => getCompType(c).includes("UITransform"));
        if (idx >= 0) compIdx = idx;
        const valObj = comps[compIdx]?.__value__ ?? comps[compIdx]?.value;
        const raw = valObj && valObj[base];
        if (raw != null && typeof raw === "object" && !Array.isArray(raw)) {
          const v = (raw as any).value != null ? (raw as any).value : raw;
          if (isContentSize && ("width" in v || "height" in v)) current = { width: Number((v as any).width) || 100, height: Number((v as any).height) || 100 };
          else if (!isContentSize && ("x" in v || "y" in v)) current = { x: Number((v as any).x) ?? 0.5, y: Number((v as any).y) ?? 0.5 };
        }
      }
    } catch (_) {}
    if (axis) {
      const num = Number(value);
      const a = axis.toLowerCase();
      if (isContentSize) {
        if (a === "width") current.width = num;
        else if (a === "height") current.height = num;
        else if (a === "x") current.width = num;
        else if (a === "y") current.height = num;
      } else {
        if (a === "x") current.x = num;
        else if (a === "y") current.y = num;
      }
    } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      const v = value as Record<string, unknown>;
      if (isContentSize) {
        if (v.width !== undefined) current.width = Number(v.width) || 100;
        if (v.height !== undefined) current.height = Number(v.height) || 100;
      } else {
        if (v.x !== undefined) current.x = Number(v.x) ?? 0.5;
        if (v.y !== undefined) current.y = Number(v.y) ?? 0.5;
      }
    }
    const type = isContentSize ? "cc.Size" : "cc.Vec2";
    return { path: `components/${compIdx}/__value__/${base}`, dump: { type, value: current }, record: true };
  }
  const type = explicitType || (typeof value as string);
  const cocosType = type === "number" ? "cc.Float" : type === "boolean" ? "cc.Boolean" : type === "string" ? "cc.String" : type === "integer" ? "cc.Integer" : type;
  return { path: p, dump: { type: cocosType, value }, record: true };
}

/** Flatten nested objects to leaf path -> value for set_project_config. */
export function flattenConfigValue(pathPrefix: string, value: unknown): Array<{ path: string; value: unknown }> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return [{ path: pathPrefix, value }];
  }
  const out: Array<{ path: string; value: unknown }> = [];
  for (const key of Object.keys(value as Record<string, unknown>)) {
    const v = (value as Record<string, unknown>)[key];
    const subPath = pathPrefix ? `${pathPrefix}.${key}` : key;
    if (v !== null && typeof v === "object" && !Array.isArray(v) && (v as object).constructor === Object) {
      out.push(...flattenConfigValue(subPath, v));
    } else {
      out.push({ path: subPath, value: v });
    }
  }
  return out;
}

/** After set-property, notify scene; snapshot is done in save_project, not here. */
export function notifySceneNodeChanged(nodeUuid: string): void {
  try {
    Editor.Message.broadcast("scene:notify-node-changed", nodeUuid);
  } catch (_) {}
  try {
    Editor.Message.broadcast("scene:component-changed", nodeUuid);
  } catch (_) {}
}

/** True if string is valid Cocos asset/node uuid; empty string clears refs. */
export function isValidUuid(s: string): boolean {
  if (typeof s !== "string") return false;
  const t = s.trim();
  if (t.length === 0) return true;
  if (t.length < 10) return false;
  if (/^[0-9a-fA-F-]{32,36}$/.test(t)) return true;
  if (/^[0-9a-zA-Z+/=\-_@]+$/.test(t) && t.length <= 128) return true;
  return false;
}

/**
 * Normalize a project-relative asset path to a Cocos asset-db URL (`db://assets/...`).
 * Accepts `db://...`, `assets/foo`, or `foo` (treated as under `assets/`).
 */
export function toAssetDbUrl(path: string): string {
  const p = path.trim().replace(/\\/g, "/");
  if (!p) return p;
  if (p.startsWith("db://")) return p;
  const noLeading = p.replace(/^\/+/, "");
  if (noLeading.startsWith("assets/")) return `db://${noLeading}`;
  return `db://assets/${noLeading}`;
}

/** If `s` looks like a filesystem path, normalize with `toAssetDbUrl`; otherwise return trimmed (e.g. uuid). */
export function toAssetDbUrlIfPathLike(s: string): string {
  const t = s.trim().replace(/\\/g, "/");
  if (!t || t.startsWith("db://")) return t || s.trim();
  if (t.includes("/") || /^assets\//i.test(t)) return toAssetDbUrl(t);
  return t;
}

/** Find resource property by name across all components when component is omitted. */
export function resolveComponentPropertyPathByPropertyOnly(
  nodeDump: any,
  property: string
): { index: number; pathSlash: string; pathDot: string; pathDotDirect: string; dumpType?: string; isAsset?: boolean } | null {
  let comps = nodeDump && nodeDump.__comps__;
  if (!comps) return null;
  if (!Array.isArray(comps)) {
    const keys = Object.keys(comps).filter((k) => /^\d+$/.test(k)).map((k) => parseInt(k, 10)).sort((a, b) => a - b);
    comps = keys.map((k) => (comps as any)[k]);
  }
  const propL = String(property).toLowerCase();
  for (let i = 0; i < comps.length; i++) {
    const comp = comps[i];
    const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
    if (!valueObj || typeof valueObj !== "object") continue;
    for (const key of Object.keys(valueObj)) {
      if (key.startsWith("__")) continue;
      const prop = valueObj[key];
      const isAssetLike = prop && typeof prop === "object" && (prop.__uuid__ != null || prop.type === "cc.Asset" || /SpriteFrame|Texture|Asset/.test(String(prop.type)));
      if (!isAssetLike) continue;
      const keyL = key.toLowerCase();
      if (keyL === propL || keyL.includes(propL) || propL.includes(keyL)) {
        const p = prop as any;
        let dumpType = p && p.type ? String(p.type) : "cc.Asset";
        if (key.toLowerCase() === "spriteframe") dumpType = "cc.SpriteFrame";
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
export function readPropDump(p: unknown): unknown {
  if (p != null && typeof p === "object" && "value" in (p as object)) return (p as { value: unknown }).value;
  return p;
}

/** Read-only: project path, editor version, scene dirty/root, hierarchy selection. */
export async function queryEditorContextMcp(mcpBridgeVersion: string): Promise<{
  project: { path: string; name: string; uuid: string; tmpDir: string };
  editor: { version: string; mcpBridgeVersion: string };
  scene: { dirty: boolean; rootNodeUuid?: string; rootName?: string };
  selection: { nodeUuids: string[] };
}> {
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
  } catch (_) {}
  let rootNodeUuid: string | undefined;
  let rootName: string | undefined;
  try {
    const tree = (await Editor.Message.request("scene", "query-node-tree")) as unknown;
    if (tree && typeof tree === "object") {
      const t = tree as Record<string, unknown>;
      const u = readPropDump(t.uuid);
      const n = readPropDump(t.name);
      if (typeof u === "string") rootNodeUuid = u;
      if (typeof n === "string") rootName = n;
    }
  } catch (_) {}
  let nodeUuids: string[] = [];
  try {
    nodeUuids = Editor.Selection.getSelected("node") || [];
  } catch (_) {}
  return {
    project,
    editor,
    scene: { dirty, rootNodeUuid, rootName },
    selection: { nodeUuids },
  };
}

export type AssetLocationResult = {
  uuid: string;
  url: string | null;
  fsPath: string | null;
  displayName?: string;
  type?: string;
};

/**
 * Read-only uuid ↔ db url ↔ filesystem path via asset-db (for automation; not for set_component_property).
 * Pass exactly one of uuid, url, or path.
 */
export async function resolveAssetLocationForMcp(payload: {
  uuid?: string;
  url?: string;
  path?: string;
}): Promise<AssetLocationResult> {
  const uuidIn = payload.uuid != null ? String(payload.uuid).trim() : "";
  const urlIn = payload.url != null ? String(payload.url).trim() : "";
  const pathIn = payload.path != null ? String(payload.path).trim() : "";
  const n = [uuidIn, urlIn, pathIn].filter(Boolean).length;
  if (n !== 1) throw new Error("Provide exactly one of uuid, url, or path");

  let uuid = "";
  if (uuidIn) {
    uuid = parseAndValidateUuid(uuidIn, "uuid");
  } else if (urlIn) {
    const dbUrl = urlIn.startsWith("db://") ? urlIn : toAssetDbUrl(urlIn);
    const resolved = (await Editor.Message.request("asset-db", "query-uuid", dbUrl)) as string | null;
    if (!resolved) throw new Error(`Could not resolve uuid from url: ${urlIn}`);
    uuid = String(resolved).trim();
  } else {
    const dbUrl = toAssetDbUrlIfPathLike(pathIn);
    let resolved = (await Editor.Message.request("asset-db", "query-uuid", dbUrl)) as string | null;
    if (!resolved) resolved = (await Editor.Message.request("asset-db", "query-uuid", pathIn)) as string | null;
    if (!resolved) throw new Error(`Could not resolve uuid from path: ${pathIn}`);
    uuid = String(resolved).trim();
  }

  let url: string | null = null;
  let fsPath: string | null = null;
  try {
    url = (await Editor.Message.request("asset-db", "query-url", uuid)) as string | null;
  } catch (_) {
    url = null;
  }
  try {
    fsPath = (await Editor.Message.request("asset-db", "query-path", uuid)) as string | null;
  } catch (_) {
    fsPath = null;
  }
  let displayName: string | undefined;
  let type: string | undefined;
  try {
    const info = (await Editor.Message.request("asset-db", "query-asset-info", uuid)) as Record<string, unknown> | null;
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
  } catch (_) {}
  return { uuid, url, fsPath, displayName, type };
}

/** Parse uuid from string or { uuid } / { __uuid__ }; throws if invalid. Empty clears ref. */
export function parseAndValidateUuid(value: unknown, fieldName: string): string {
  let uuid: string;
  if (value != null && typeof value === "object" && ("__uuid__" in value || "uuid" in value)) {
    uuid = String((value as any).uuid ?? (value as any).__uuid__).trim();
  } else if (typeof value === "string") {
    uuid = value.trim();
  } else {
    throw new Error(`${fieldName} must be uuid string or object { uuid } / { __uuid__ }`);
  }
  if (!isValidUuid(uuid)) throw new Error(`${fieldName}: invalid Cocos uuid (or empty to clear), length=${uuid.length}`);
  return uuid;
}

/**
 * Resolve main asset uuid to SpriteFrame sub-asset uuid for set-property.
 * Pass-through if already contains @; else subAssets from asset-db or @f9941 for images.
 */
export async function resolveSpriteFrameUuid(mainOrSubUuid: string): Promise<string> {
  const s = String(mainOrSubUuid).trim();
  if (!s) throw new Error("asset uuid is empty");
  if (s.includes("@")) return s;
  let info: any = null;
  try {
    info = await Editor.Message.request("asset-db", "query-asset-info", s);
  } catch (_) {
    throw new Error(`asset missing or inaccessible: ${s}`);
  }
  if (!info || (info.uuid == null && info.__uuid__ == null)) {
    throw new Error(`asset not found: ${s}`);
  }
  const mainUuid = String(info.uuid ?? info.__uuid__).trim();
  const targetType = "cc.spriteframe";
  if (info.subAssets && typeof info.subAssets === "object") {
    for (const key of Object.keys(info.subAssets)) {
      const sub = info.subAssets[key];
      if (sub && sub.type && String(sub.type).toLowerCase() === targetType) {
        return String(sub.uuid ?? sub.__uuid__).trim();
      }
    }
  }
  const typeStr = info.type ? String(info.type).toLowerCase() : "";
  if (typeStr.includes("image")) return mainUuid + "@f9941";
  throw new Error(`asset is not an image; cannot use as SpriteFrame: ${s}`);
}

/** query-assets options from dump type (textures, prefabs, …). */
export function getAssetQueryOptionsByDumpType(dumpType: string): { extname?: string[]; ccType?: string[] } {
  const t = String(dumpType).toLowerCase();
  if (t.includes("spriteframe") || t === "cc.spriteframe") return { extname: [".png", ".jpg", ".jpeg", ".webp"] };
  if (t.includes("texture") || t.includes("imageasset")) return { extname: [".png", ".jpg", ".jpeg", ".webp"] };
  if (t.includes("prefab")) return { extname: [".prefab"] };
  if (t.includes("scene")) return { extname: [".scene"] };
  if (t.includes("material")) return { extname: [".mtl", ".effect"] };
  if (t.includes("spriteatlas") || t.includes("atlas")) return { extname: [".atlas", ".json"] };
  if (t.includes("audioclip")) return { extname: [".mp3", ".wav", ".ogg"] };
  if (t.includes("font")) return { extname: [".ttf", ".otf"] };
  return { extname: [".png", ".jpg", ".prefab", ".scene"] };
}

/** Map JS values to Cocos dump type strings (cc.*) for set-property.
 * spriteFrame property name forces cc.SpriteFrame. */
export function toCocosDumpType(value: unknown, existingType?: string, propertyName?: string): string {
  const prop = propertyName != null ? String(propertyName).trim().toLowerCase() : "";
  if (prop.includes("spriteframe")) return "cc.SpriteFrame";
  if (prop === "color") return "cc.Color";
  if (prop.includes("spacing")) return "cc.Float";
  if (prop === "string") return "cc.String";
  if (existingType && typeof existingType === "string" && existingType.startsWith("cc.")) return existingType;
  if (value === null || value === undefined) return existingType || "cc.String";
  if (typeof value === "boolean") return "cc.Boolean";
  if (typeof value === "number") return Number.isInteger(value) ? "cc.Integer" : "cc.Float";
  if (typeof value === "string") return "cc.String";
  if (typeof value === "object" && value !== null && "__uuid__" in value) return (existingType as string) || "cc.Asset";
  return (existingType as string) || "cc.String";
}

/** Resolve project path or options list index to asset uuid. */
export async function resolveAssetPathToUuid(
  pathOrIndex: string | number,
  opts?: { assetType?: string; optionsList?: Array<{ uuid?: string; path?: string; url?: string }> }
): Promise<string> {
  if (typeof pathOrIndex === "number") {
    const list = opts?.optionsList || [];
    const idx = Math.floor(pathOrIndex);
    if (idx < 0 || idx >= list.length) throw new Error(`assetIndex ${pathOrIndex} out of range (${list.length} items)`);
    const u = list[idx].uuid ?? (list[idx] as any).value?.uuid;
    if (!u) throw new Error(`options[${idx}] has no uuid`);
    const mainUuid = String(u).trim();
    if (opts?.assetType && opts.assetType.toLowerCase().includes("spriteframe") && !mainUuid.includes("@")) {
      return mainUuid + "@f9941";
    }
    return mainUuid;
  }
  const pathRaw = String(pathOrIndex).trim();
  if (!pathRaw) throw new Error("assetPath is empty");
  const path = pathRaw.replace(/\\/g, "/");

  const seen = new Set<string>();
  const candidates: string[] = [];
  const addCandidate = (s: string) => {
    const t = s.trim().replace(/\\/g, "/");
    if (!t || seen.has(t)) return;
    seen.add(t);
    candidates.push(t);
  };

  addCandidate(path);
  if (path.startsWith("db://")) {
    const rest = path.slice("db://".length).replace(/^\/+/, "");
    addCandidate(rest);
    addCandidate(toAssetDbUrl(rest));
  } else {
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
      const info = await Editor.Message.request("asset-db", "query-asset-info", p) as any;
      if (info && (info.uuid != null || info.__uuid__ != null)) {
        const mainUuid = String(info.uuid ?? info.__uuid__).trim();
        // Pick matching sub-asset (SpriteFrame / Texture2D)
        if (opts?.assetType) {
          const targetType = opts.assetType.toLowerCase();
          if (info.subAssets) {
            for (const subKey of Object.keys(info.subAssets)) {
              const subAsset = info.subAssets[subKey];
              if (subAsset && subAsset.type && subAsset.type.toLowerCase() === targetType) {
                return String(subAsset.uuid ?? subAsset.__uuid__).trim();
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
    } catch (_) {}
  }
  try {
    const list = await Editor.Message.request("asset-db", "query-assets", { extname: [".png", ".jpg", ".jpeg", ".webp", ".prefab", ".scene"] }) as any[];
    if (Array.isArray(list) && list.length > 0) {
      const pathNorm = base.replace(/\\/g, "/").toLowerCase();
      const pathSegments = pathNorm.split("/").filter(Boolean);
      const lastSegment = pathSegments.length > 0 ? pathSegments[pathSegments.length - 1] : "";
      for (const item of list) {
        const p = (item.path ?? item.url ?? "").replace(/\\/g, "/");
        const pNorm = p.toLowerCase();
        if (!p) continue;
        const uuid = item.uuid ?? item.value?.uuid;
        if (!uuid) continue;
        if (pNorm === pathNorm || pNorm.endsWith("/" + pathNorm) || pNorm.endsWith(pathNorm + ".png") ||
            pNorm.includes("/" + pathNorm) || pNorm.includes(pathNorm + ".png") ||
            (lastSegment && (pNorm.endsWith("/" + lastSegment) || pNorm.endsWith("/" + lastSegment + ".png")))) {

          const mainUuid = String(uuid).trim();
          if (opts?.assetType) {
            const targetType = opts.assetType.toLowerCase();
            if (targetType.includes("spriteframe") && /\.(png|jpg|jpeg|webp)$/.test(pNorm) && !mainUuid.includes("@")) {
              return mainUuid + "@f9941";
            }
          }
          return mainUuid;
        }
      }
    }
  } catch (_) {}
  throw new Error(`Could not resolve asset uuid; tried: ${candidates.slice(0, 5).join(", ")} and query-assets`);
}

/**
 * True when `s` is likely a Cocos script (or any) asset UUID, not a short TS class name like `PokerBlock`.
 * Avoids treating bare identifiers as UUIDs (isValidUuid is intentionally permissive).
 */
export function looksLikeScriptAssetUuid(s: string): boolean {
  const t = s.trim();
  if (t.length < 20) return false;
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/i.test(t)) return true;
  if (/^[0-9a-fA-F]{32}$/i.test(t) && t.length === 32) return true;
  if (t.length <= 128 && /[0-9]/.test(t) && /^[0-9a-zA-Z+/=_-]+$/.test(t)) return true;
  return false;
}

/**
 * Resolve `add_component` / scene `create-component` payload: engine `cc.*`, script path, script asset uuid,
 * or a unique script basename (matches `Foo.ts` / `Foo.js` under assets).
 */
export async function resolveComponentForAddComponent(input: string): Promise<{
  component: string;
  resolvedFrom: "engine" | "script_path" | "script_uuid" | "script_classname";
}> {
  const raw = String(input ?? "").trim();
  if (!raw) throw new Error("component name is empty");
  if (/^cc\./i.test(raw)) {
    return { component: raw, resolvedFrom: "engine" };
  }

  const pathLike =
    /[\\/]/.test(raw) ||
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
    let list: unknown[] = [];
    try {
      list = (await Editor.Message.request("asset-db", "query-assets", {
        extname: [".ts", ".js"],
        pattern: `**/${sym}.ts`,
      })) as unknown[];
    } catch {
      list = [];
    }
    if (!Array.isArray(list)) list = [];
    if (list.length > 80) list = list.slice(0, 80);
    if (list.length === 0) {
      try {
        list = (await Editor.Message.request("asset-db", "query-assets", {
          extname: [".ts", ".js"],
          pattern: `**/${sym}.js`,
        })) as unknown[];
      } catch {
        list = [];
      }
    }
    if (!Array.isArray(list)) list = [];
    if (list.length > 80) list = list.slice(0, 80);
    if (list.length === 0) {
      try {
        const big = (await Editor.Message.request("asset-db", "query-assets", {
          extname: [".ts", ".js"],
        })) as unknown[];
        if (Array.isArray(big) && big.length) {
          const endsTs = `/${sym}.ts`.toLowerCase();
          const endsJs = `/${sym}.js`.toLowerCase();
          list = big
            .filter((item) => {
              const row = item as { path?: string; url?: string };
              const p = String(row.path ?? row.url ?? "").replace(/\\/g, "/");
              const pl = p.toLowerCase();
              return pl.endsWith(endsTs) || pl.endsWith(endsJs);
            })
            .slice(0, 120);
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(`Could not resolve script "${raw}": ${msg}`);
      }
    }
    if (list.length > 1) {
      const paths = (list as { path?: string; url?: string }[])
        .map((item) => String(item.path ?? item.url ?? "").replace(/\\/g, "/"))
        .filter(Boolean)
        .slice(0, 15);
      throw new Error(
        `Ambiguous script "${sym}": ${list.length} files match basename. Pass full path (e.g. assets/scripts/${sym}.ts) or script asset uuid from query_assets. Sample: ${paths.join("; ")}`,
      );
    }
    if (list.length === 1) {
      const row = list[0] as { uuid?: string; value?: { uuid?: string } };
      const uuid = row.uuid ?? row.value?.uuid;
      if (!uuid) throw new Error(`Script row for ${sym} has no uuid`);
      return { component: String(uuid).trim(), resolvedFrom: "script_classname" };
    }
    throw new Error(
      `No script "${raw}" found (expected assets/**/${raw}.ts or .js). Use full path or script asset uuid from query_assets.`,
    );
  }

  throw new Error(
    `Unknown componentName "${raw}". Use engine name (cc.Sprite), assets/.../Foo.ts, script asset uuid, or unique basename Foo matching Foo.ts.`,
  );
}

const COMPONENT_ALIASES: Record<string, string[]> = {
  "label": ["label", "richview", "cc.label", "cc.richview"],
  "cc.label": ["label", "richview", "cc.label", "cc.richview"],
  "richview": ["richview", "label", "cc.richview", "cc.label"],
  "cc.richview": ["richview", "label", "cc.richview", "cc.label"],
  "widget": ["widget", "cc.widget", "uiwidget"],
  "cc.widget": ["widget", "cc.widget", "uiwidget"],
  "sprite": ["sprite", "cc.sprite", "spriterenderer", "cc.spriterenderer", "uisprite", "cc.uisprite"],
  "cc.sprite": ["sprite", "cc.sprite", "spriterenderer", "cc.spriterenderer", "uisprite", "cc.uisprite"],
};
const PROPERTY_ALIASES: Record<string, string[]> = {
  "string": ["string", "text"],
  "text": ["text", "string"],
  "spriteframe": ["spriteFrame", "spriteframe", "sprite_frame"],
  "spriteFrame": ["spriteFrame", "spriteframe", "sprite_frame"],
};

function resolvePropFromValueObj(valueObj: any, property: string): { actualProp: string; prop: unknown } | null {
  if (!valueObj || typeof valueObj !== "object") return null;
  const propKeys = PROPERTY_ALIASES[property] || [property];
  for (const key of propKeys) {
    if (Object.prototype.hasOwnProperty.call(valueObj, key)) {
      return { actualProp: key, prop: valueObj[key] };
    }
  }
  const propL = String(property).toLowerCase();
  for (const key of Object.keys(valueObj)) {
    if (key.startsWith("__")) continue;
    if (key.toLowerCase() === propL) return { actualProp: key, prop: valueObj[key] };
  }
  return null;
}

/** Component type string from dump (__type__ / type.value / type). */
export function getCompType(c: any): string {
  if (!c) return "";
  if (c.__type__ != null && typeof c.__type__ === "string") return c.__type__;
  if (c.type != null) {
    if (typeof c.type === "string") return c.type;
    if (typeof c.type === "object" && c.type.value != null) return String(c.type.value);
  }
  return "";
}

/** Resolve component index and property paths for set-property. */
export function resolveComponentPropertyPath(
  nodeDump: any,
  component: number | string,
  property: string
): { index: number; pathSlash: string; pathDot: string; pathDotDirect: string; dumpType?: string; isAsset?: boolean } | null {
  let comps = nodeDump && nodeDump.__comps__;
  if (!comps) return null;
  if (!Array.isArray(comps)) {
    const keys = Object.keys(comps).filter((k) => /^\d+$/.test(k)).map((k) => parseInt(k, 10)).sort((a, b) => a - b);
    comps = keys.map((k) => (comps as any)[k]);
  }
  if (!comps.length) return null;
  let idx = -1;
  if (typeof component === "number") {
    idx = component >= 0 && component < comps.length ? component : -1;
  } else {
    const needle = String(component).trim().toLowerCase();
    const aliases = COMPONENT_ALIASES[needle] || [needle];
    const componentMatches: number[] = [];
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i];
      const name = (c && (c.value && c.value.name || c.name)) || "";
      const type = getCompType(c);
      const nameL = String(name).toLowerCase();
      const typeL = String(type).toLowerCase();
      const match = aliases.some((a) => nameL.includes(a) || typeL.includes(a) || nameL === a || typeL === a)
        || nameL.includes(needle) || typeL.includes(needle);
      if (match) componentMatches.push(i);
    }
    for (const i of componentMatches) {
      const valueObj = comps[i] && (comps[i].__value__ !== undefined ? comps[i].__value__ : comps[i].value);
      if (resolvePropFromValueObj(valueObj, property)) {
        idx = i;
        break;
      }
    }
    if (idx < 0 && componentMatches.length > 0) idx = componentMatches[0];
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
  if (idx < 0) return null;
  const comp = comps[idx];
  const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
  if (!valueObj) return null;
  const resolved = resolvePropFromValueObj(valueObj, property);
  if (!resolved) return null;
  const { actualProp, prop } = resolved;
  const p = prop as any;
  const isAsset = prop && typeof prop === "object" && (p && (p.__uuid__ != null || p.type === "cc.Asset" || p.type === "cc.SpriteFrame"));
  let dumpType = prop && typeof prop === "object" && p && p.type ? String(p.type) : (isAsset ? "cc.Asset" : "cc.String");
  if (actualProp && String(actualProp).toLowerCase() === "spriteframe") dumpType = "cc.SpriteFrame";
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
export function normalizeNodeCompsArray(nodeDump: any): any[] {
  let comps = nodeDump?.__comps__;
  if (!comps) return [];
  if (Array.isArray(comps)) return comps;
  if (typeof comps === "object") {
    return Object.keys(comps)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
      .map((k) => (comps as Record<string, unknown>)[k]);
  }
  return [];
}

/** Component instance uuid for Editor scene.remove-component (from serialized dump). */
export function extractComponentInstanceUuid(comp: any): string | null {
  if (!comp || typeof comp !== "object") return null;
  const readUuid = (x: unknown): string | null => {
    if (x == null) return null;
    if (typeof x === "string" && x.trim().length >= 8) return x.trim();
    if (typeof x === "object" && x !== null && "value" in x) return readUuid((x as { value: unknown }).value);
    return null;
  };
  const vo = comp.__value__ ?? comp.value;
  if (vo && typeof vo === "object" && "uuid" in vo) {
    const u = readUuid((vo as { uuid: unknown }).uuid);
    if (u) return u;
  }
  if ("uuid" in comp) return readUuid((comp as { uuid: unknown }).uuid);
  return null;
}

function dumpReferencesScriptAssetUuid(comp: unknown, scriptUuid: string): boolean {
  const needle = scriptUuid.trim();
  const walk = (obj: unknown): boolean => {
    if (obj == null) return false;
    if (typeof obj === "string") return obj === needle || obj.includes(needle);
    if (typeof obj !== "object") return false;
    if (Array.isArray(obj)) return obj.some(walk);
    const o = obj as Record<string, unknown>;
    if (typeof o.__uuid__ === "string" && (o.__uuid__ === needle || o.__uuid__.startsWith(needle))) return true;
    for (const k of Object.keys(o)) {
      if (walk(o[k])) return true;
    }
    return false;
  };
  return walk(comp);
}

/**
 * After scene.create-component, confirm the node dump actually gained a matching component.
 * Surfaces silent failures where the engine accepts the call but TS scripts are not yet compiled / not attached.
 */
export function verifyCreateComponentEffect(
  beforeDump: any,
  afterDump: any,
  createArg: string,
  resolvedFrom: "engine" | "script_path" | "script_uuid" | "script_classname",
): {
  ok: boolean;
  reason?: string;
  componentCountBefore: number;
  componentCountAfter: number;
} {
  const before = normalizeNodeCompsArray(beforeDump);
  const after = normalizeNodeCompsArray(afterDump);
  const componentCountBefore = before.length;
  const componentCountAfter = after.length;
  if (componentCountAfter <= componentCountBefore) {
    return {
      ok: false,
      componentCountBefore,
      componentCountAfter,
      reason:
        "Scene dump shows no new component after create-component (count unchanged). Common causes: TypeScript still compiling, wrong script asset uuid, or engine rejected attach without throwing. Wait for compile finish, confirm uuid via query_assets / resolve_asset_location, check Console, then retry.",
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
  const matched = after.some(
    (c) => dumpReferencesScriptAssetUuid(c, scriptUuid) || getCompType(c).toLowerCase().includes(scriptUuid.toLowerCase()),
  );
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
export const PROJECT_CONFIG_PACKAGE_KEYS: readonly string[] = [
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

function pushSerializedProp(
  bucket: Array<{ name: string; path: string; type: string; value: unknown; setHint: string }>,
  name: string,
  enginePath: string,
  propDump: unknown,
): void {
  if (!propDump || typeof propDump !== "object") return;
  if (!("type" in propDump) || !("value" in propDump)) return;
  const pd = propDump as { type: unknown; value: unknown };
  const type = String(pd.type);
  const value = pd.value;
  const isAsset = value && typeof value === "object" && "__uuid__" in (value as object);
  bucket.push({
    name,
    path: enginePath,
    type,
    value: isAsset ? (value as { __uuid__: string }).__uuid__ : value,
    setHint: `update_node(uuid, path="${enginePath}", value=...)`,
  });
}

/** WYSIWYG inspector summary from Cocos 3.x dump: node keys and __comps__.i.prop paths. */
export function buildNodeInspectorSummary(dump: any, nodeUuid: string): {
  uuid: string;
  name: string;
  nodeProperties: Array<{ name: string; path: string; type: string; value: unknown; setHint: string }>;
  components: Array<{ index: number; type: string; properties: Array<{ name: string; path: string; type: string; value: unknown; setHint: string }> }>;
} {
  const out = {
    uuid: nodeUuid,
    name: (dump?.name?.value ?? dump?.name ?? "") as string,
    nodeProperties: [] as Array<{ name: string; path: string; type: string; value: unknown; setHint: string }>,
    components: [] as Array<{ index: number; type: string; properties: Array<{ name: string; path: string; type: string; value: unknown; setHint: string }> }>,
  };

  for (const key of Object.keys(dump || {})) {
    if (key.startsWith("__")) continue;
    const propDump = dump[key];
    pushSerializedProp(out.nodeProperties, key, key, propDump);
  }

  const comps = normalizeNodeCompsArray(dump);
  comps.forEach((comp: any, index: number) => {
    const compType = getCompType(comp) || String(comp?.__type__ ?? "Unknown");
    const compSummary = {
      index,
      type: String(compType),
      properties: [] as Array<{ name: string; path: string; type: string; value: unknown; setHint: string }>,
    };

    const valueRoot = comp?.__value__ ?? comp?.value;
    if (valueRoot && typeof valueRoot === "object" && !Array.isArray(valueRoot)) {
      for (const key of Object.keys(valueRoot)) {
        if (key.startsWith("__")) continue;
        const propDump = valueRoot[key];
        const enginePath = `__comps__.${index}.value.${key}`;
        pushSerializedProp(compSummary.properties, key, enginePath, propDump);
      }
    }

    for (const key of Object.keys(comp || {})) {
      if (key.startsWith("__")) continue;
      if (key === "value" || key === "__value__") continue;
      const propDump = comp[key];
      const enginePath = `__comps__.${index}.${key}`;
      pushSerializedProp(compSummary.properties, key, enginePath, propDump);
    }
    out.components.push(compSummary);
  });
  return out;
}
