import { readFileSync } from "fs";
import * as path from "path";
import type { Response } from "express";
import { getBridgeDebug } from "./bridge-state";
import { buildSpriteFrameAnimationClipJson } from "./sprite-frame-anim";
import {
  notifySceneNodeChanged,
  resolveComponentPropertyPath,
  resolveComponentPropertyPathByPropertyOnly,
  buildNodeInspectorSummary,
  getAssetQueryOptionsByDumpType,
  resolveAssetPathToUuid,
  resolveSpriteFrameUuid,
  parseAndValidateUuid,
  toCocosDumpType,
  getCompType,
  flattenConfigValue,
  toAssetDbUrl,
  toAssetDbUrlIfPathLike,
  queryEditorContextMcp,
  resolveAssetLocationForMcp,
  resolveComponentForAddComponent,
  verifyCreateComponentEffect,
  normalizeNodeCompsArray,
  extractComponentInstanceUuid,
  PROJECT_CONFIG_PACKAGE_KEYS,
} from "./utils";

let mcpBridgeVersionCache: string | undefined;
/** Last scene opened via MCP open_scene / query_tree(scene_asset_uuid); drives save_project implicit target. */
let lastOpenedSceneAssetUuid: string | undefined;
let lastOpenedSceneDbUrl: string | undefined;

async function resolveImplicitSaveSceneDbUrl(): Promise<{ dbUrl: string; source: string } | null> {
  if (lastOpenedSceneDbUrl && lastOpenedSceneDbUrl.startsWith("db://")) {
    return { dbUrl: lastOpenedSceneDbUrl, source: "last_open_scene_mcp" };
  }
  try {
    const sel = Editor.Selection.getSelected("scene");
    const id = Array.isArray(sel) && sel.length ? String(sel[0]).trim() : "";
    if (id) {
      const url = (await Editor.Message.request("asset-db", "query-url", id)) as string | null;
      if (url && url.startsWith("db://")) return { dbUrl: url, source: "editor_selection_scene" };
    }
  } catch (_) {}
  try {
    const last = Editor.Selection.getLastSelected("scene");
    if (typeof last === "string" && last.trim()) {
      const url = (await Editor.Message.request("asset-db", "query-url", last.trim())) as string | null;
      if (url && url.startsWith("db://")) return { dbUrl: url, source: "editor_last_selected_scene" };
    }
  } catch (_) {}
  return null;
}
function getMcpBridgeVersion(): string {
  if (mcpBridgeVersionCache) return mcpBridgeVersionCache;
  try {
    const pkgPath = path.join(__dirname, "..", "package.json");
    mcpBridgeVersionCache = JSON.parse(readFileSync(pkgPath, "utf8")).version as string;
  } catch {
    mcpBridgeVersionCache = "unknown";
  }
  return mcpBridgeVersionCache;
}

/** Prefab asset uuid from prefabUuid / prefabPath / assetPath (not the generic `uuid` key — avoids clashing with node ids). */
async function resolvePrefabAssetInput(payload: Record<string, any>): Promise<string> {
  const u = payload.prefabUuid ?? payload.prefab_uuid ?? payload.assetUuid ?? payload.prefabAssetUuid;
  const p = payload.prefabPath ?? payload.prefab_path ?? payload.assetPath;
  if (u != null && String(u).trim()) return String(u).trim();
  if (p != null && String(p).trim()) return resolveAssetPathToUuid(String(p).trim());
  throw new Error(
    "Missing prefab asset: pass prefabUuid or prefabPath / assetPath (e.g. assets/prefabs/Hero.prefab)",
  );
}

async function assertLooksLikePrefabAsset(uuid: string): Promise<void> {
  try {
    const info = (await Editor.Message.request("asset-db", "query-asset-info", uuid)) as Record<string, unknown> | null;
    if (!info || typeof info !== "object") return;
    const t = String((info as any).type ?? (info as any).ctor ?? (info as any).__type__ ?? "").trim();
    if (t && !/prefab/i.test(t)) {
      throw new Error(
        "Resolved asset is not a Prefab. Use query_assets with extname [\".prefab\"] or pass a .prefab path.",
      );
    }
  } catch (e: any) {
    if (e?.message?.includes("not a Prefab")) throw e;
  }
}

/**
 * Prefab asset reference for query/delete (do not use node uuid here).
 * Accepts prefabUuid / assetUuid, or path / prefabPath / assetPath.
 */
function resolvePrefabRefPayload(payload: Record<string, any>): string {
  const u =
    payload.prefabUuid ??
    payload.prefab_uuid ??
    payload.assetUuid ??
    payload.asset_uuid;
  const p = payload.prefabPath ?? payload.prefab_path ?? payload.path ?? payload.assetPath;
  if (u != null && String(u).trim()) return String(u).trim();
  if (p != null && String(p).trim()) return String(p).trim();
  throw new Error("Missing prefab reference: prefabUuid (or assetUuid), or path / prefabPath");
}

/** Existing prefab target for update_prefab (node uuid lives in uuid / nodeUuid). */
function resolvePrefabTargetForUpdate(payload: Record<string, any>): string {
  const u = payload.prefabUuid ?? payload.prefab_uuid ?? payload.targetPrefabUuid ?? payload.target_prefab_uuid;
  const p =
    payload.prefabPath ??
    payload.prefab_path ??
    payload.targetPath ??
    payload.target_path ??
    payload.target_prefab_path;
  if (u != null && String(u).trim()) return String(u).trim();
  if (p != null && String(p).trim()) return String(p).trim();
  throw new Error("Missing prefab target: prefabUuid or prefabPath / targetPath for the existing .prefab asset");
}

async function queryPrefabAssetStrict(ref: string): Promise<{ uuid: string; info: Record<string, unknown> }> {
  const r = toAssetDbUrlIfPathLike(ref);
  const info = (await Editor.Message.request("asset-db", "query-asset-info", r)) as Record<string, unknown> | null;
  if (!info || typeof info !== "object") throw new Error("Prefab asset not found");
  const uuid = String((info as any).uuid ?? (info as any).__uuid__ ?? "").trim();
  if (!uuid) throw new Error("Prefab asset has no uuid");
  const t = String((info as any).type ?? (info as any).ctor ?? "").trim();
  if (!t || !/prefab/i.test(t)) {
    throw new Error(`Asset is not a Prefab (type=${t || "unknown"})`);
  }
  return { uuid, info };
}

function prefabDbUrlFromAssetInfo(info: Record<string, unknown>, fallbackRef: string): string {
  const url = info.url != null ? String(info.url) : "";
  if (url.startsWith("db://")) return url;
  const p = info.path != null ? String(info.path).replace(/\\/g, "/") : "";
  if (p.startsWith("db://")) return p;
  if (p.startsWith("assets/")) return toAssetDbUrl(p);
  return fallbackRef.startsWith("db://") ? fallbackRef : toAssetDbUrlIfPathLike(fallbackRef);
}

async function createPrefabFromNodeCore(nodeUuid: string, savePathInput: string): Promise<{ dbUrl: string; assetInfo: unknown }> {
  let savePath = savePathInput.trim().replace(/\\/g, "/");
  if (!savePath.endsWith(".prefab")) savePath += ".prefab";
  const dbUrl = savePath.startsWith("db://") ? savePath : toAssetDbUrl(savePath);
  let assetInfo: unknown;
  try {
    assetInfo = await Editor.Message.request("scene", "create-prefab", nodeUuid, dbUrl);
  } catch (errDb: any) {
    try {
      assetInfo = await Editor.Message.request("scene", "create-prefab", nodeUuid, savePath);
    } catch {
      throw errDb;
    }
  }
  try {
    const folder = dbUrl.replace(/\/[^/]+$/, "");
    if (folder.startsWith("db://") && folder.length > "db://x".length) {
      await Editor.Message.request("asset-db", "refresh-asset", folder);
    }
  } catch (_) {}
  return { dbUrl, assetInfo };
}

/** Try Creator editor create-node option shapes for “drop prefab in hierarchy”. */
async function instantiatePrefabRootNode(prefabUuid: string, parent?: string): Promise<{ nodeUuid: string; strategy: string }> {
  const p = parent?.trim() || undefined;
  const strategies: Array<{ name: string; opts: Record<string, unknown> }> = [
    { name: "assetUuid", opts: { parent: p, assetUuid: prefabUuid } },
    { name: "prefab", opts: { parent: p, prefab: prefabUuid } },
    { name: "prefabUuid", opts: { parent: p, prefabUuid: prefabUuid } },
    { name: "type_uuid_legacy", opts: { parent: p, type: prefabUuid } },
  ];
  let lastErr = "";
  for (const { name, opts } of strategies) {
    try {
      const id = (await Editor.Message.request("scene", "create-node", opts)) as unknown;
      if (typeof id === "string" && id.length > 8) return { nodeUuid: id, strategy: name };
    } catch (e: any) {
      lastErr = e?.message || String(e);
    }
  }
  throw new Error(
    lastErr
      ? `Editor rejected all prefab create-node strategies: ${lastErr}`
      : "Editor rejected all prefab create-node strategies",
  );
}

function nodeDumpLooksPrefabLinked(dump: any): boolean {
  if (!dump || typeof dump !== "object") return false;
  const v = dump.value !== undefined && typeof dump.value === "object" ? dump.value : dump;
  for (const k of ["_prefab", "prefab", "__prefab__"]) {
    const x = (dump as any)[k] ?? (v as any)[k];
    if (x != null && typeof x === "object") return true;
  }
  const ch = dump.children;
  return Array.isArray(ch) && ch.length > 0;
}

/** Fallback when create-node did not expand the template — link PrefabInfo on root. */
async function trySetNodePrefabInfo(nodeUuid: string, prefabUuid: string): Promise<boolean> {
  const attempts: Array<{ path: string; dump: { type: string; value: unknown } }> = [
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
        dump: dump as any,
        record: true,
      });
      if (ok === true) return true;
    } catch (_) {}
  }
  return false;
}

/**
 * JSON error for POST /command. Default HTTP 200 so MCP `fetch` always returns a body
 * models can parse; use non-200 only for invalid request envelope (e.g. unknown action).
 */
export function sendErrorRes(
  res: Response,
  message: string,
  code: number = 200,
  extras?: Record<string, unknown>,
): void {
  console.error("[MCP Bridge Error] " + message);
  res.setHeader("Content-Type", "application/json");
  res.writeHead(code);
  res.end(JSON.stringify({ status: "error", message, ...extras }));
}

export async function dispatchPostCommand(
  res: Response,
  data: Record<string, unknown>,
): Promise<void> {
  try {
          const action = data.action != null ? String(data.action).trim() : "";
          const payload = (data.payload || {}) as Record<string, any>;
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
            res.end(
              JSON.stringify({
                status: "success",
                message: "Cocos Editor OK",
                editorVersion: Editor.App.version,
                bridgeVersion: getMcpBridgeVersion(),
              }),
            );
            return;
          }

          // --- Read-only editor context (project path, scene root, selection) ---
          if (action === "query_editor_context") {
            try {
              const context = await queryEditorContextMcp(getMcpBridgeVersion());
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", ...context }));
            } catch (err: any) {
              sendErrorRes(res, `query_editor_context failed: ${err.message}`);
            }
            return;
          }

          // --- Read-only uuid ↔ db url ↔ fs path (asset-db) ---
          if (action === "resolve_asset_location") {
            try {
              const out = await resolveAssetLocationForMcp({
                uuid: payload.uuid,
                url: payload.url,
                path: payload.path,
              });
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", asset: out }));
            } catch (err: any) {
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
                list = list.filter((e: { time: number }) => e.time > since);
              }
              list = list.filter((e: { type: string }) => e.type === "error");
              const total = list.length;
              const defaultLimit = 50;
              const lim =
                typeof payload.limit === "number" && payload.limit > 0
                  ? Math.min(Math.floor(payload.limit), 500)
                  : defaultLimit;
              const slice = list.slice(-lim);
              const includeStack = payload.includeStack === true;
              const errors = slice.map((e: { time: number; type: string; message: string; stack?: string }) => ({
                time: e.time,
                type: e.type,
                message: e.message,
                ...(includeStack && e.stack ? { stack: e.stack } : {}),
              }));
              res.writeHead(200);
              res.end(
                JSON.stringify({
                  status: "success",
                  errors,
                  count: errors.length,
                  totalErrorsMatching: total,
                }),
              );
            } catch (err: any) {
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
            } catch (err: any) {
              sendErrorRes(res, `Create failed: ${err.message}`);
            }
            return;
          }

          // --- 2. Delete node ---
          if (action === "delete_node") {
            try {
              if (!payload.uuid) throw new Error("Missing uuid");
              const uuids = Array.isArray(payload.uuid) ? payload.uuid : [payload.uuid];
              const ids = uuids.map((id: unknown) => String(id).trim()).filter(Boolean);
              if (!ids.length) throw new Error("Invalid uuid");
              await Editor.Message.request("scene", "remove-node", { uuid: ids.length === 1 ? ids[0] : ids });
              for (const id of ids) {
                try { Editor.Message.broadcast("scene:notify-node-changed", id); } catch (_) {}
              }
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Node(s) removed" }));
            } catch (err: any) {
              sendErrorRes(res, `Delete failed: ${err.message}`);
            }
            return;
          }

          // --- Universal property writer: use native paths from query_node_inspector; do not replace dots with slashes ---
          if (action === "update_node") {
            try {
              const { uuid, path, type, value } = payload;
              if (!uuid || !path || value === undefined) throw new Error("Missing uuid, path, or value");
              const nodeUuid = String(uuid).trim();
              const pathStr = String(path).trim();

              let dumpType = type;
              if (!dumpType) {
                if (typeof value === "number") dumpType = "cc.Float";
                else if (typeof value === "boolean") dumpType = "cc.Boolean";
                else if (typeof value === "string") dumpType = "cc.String";
                else if (value && typeof value === "object") {
                  const v = value as any;
                  if (v.uuid != null || v.__uuid__ != null) dumpType = pathStr.toLowerCase().includes("spriteframe") ? "cc.SpriteFrame" : "cc.Asset";
                  else if ("r" in v && "g" in v && "b" in v) dumpType = "cc.Color";
                  else if ("width" in v && "height" in v) dumpType = "cc.Size";
                  else if ("x" in v && "y" in v && "z" in v) dumpType = "cc.Vec3";
                  else if ("x" in v && "y" in v && !("z" in v) && !("width" in v)) dumpType = "cc.Vec2";
                  else dumpType = "cc.Object";
                } else {
                  dumpType = "cc.String";
                }
              }

              let dumpValue = value;
              if (value && typeof value === "object") {
                const u = (value as any).uuid ?? (value as any).__uuid__;
                if (u != null) {
                  let resolvedUuid = String(u).trim();
                  if (dumpType === "cc.SpriteFrame" && !resolvedUuid.includes("@")) {
                    try {
                      resolvedUuid = await resolveSpriteFrameUuid(resolvedUuid);
                    } catch (e: any) {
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
                dump: dump as any,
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
              notifySceneNodeChanged(nodeUuid);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: `Property [${pathStr}] updated with type ${dumpType}`, set_status: "success" }));
            } catch (err: any) {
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
              if (uuid == null) throw new Error("Missing uuid");
              const uuids = Array.isArray(uuid) ? uuid : [uuid];
              const valid = uuids.filter((id: unknown) => id != null && String(id).trim() !== "");
              if (!valid.length) throw new Error("Invalid uuid");
              Editor.Selection.select("node", valid.length === 1 ? valid[0] : valid);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Node(s) selected; Inspector updated", count: valid.length }));
            } catch (err: any) {
              sendErrorRes(res, `Select failed: ${err.message}`);
            }
            return;
          }

          // --- Batch set-property calls with same type inference as update_node ---
          if (action === "update_node_properties") {
            try {
              const nodeUuid = payload.uuid != null ? String(payload.uuid).trim() : "";
              const properties = payload.properties;
              const types = (payload.types || {}) as Record<string, string>;
              if (!nodeUuid) throw new Error("Missing uuid");
              if (!properties || typeof properties !== "object" || Array.isArray(properties)) throw new Error("Missing properties object");
              const entries = Object.entries(properties);
              if (!entries.length) throw new Error("properties is empty");
              const updated: string[] = [];
              const failed: Array<{ path: string; reason?: string }> = [];
              for (const [path, value] of entries) {
                if (path === "" || value === undefined) continue;
                const pathStr = String(path).trim();
                let dumpType = types[pathStr];
                if (!dumpType) {
                  if (typeof value === "number") dumpType = "cc.Float";
                  else if (typeof value === "boolean") dumpType = "cc.Boolean";
                  else if (typeof value === "string") dumpType = "cc.String";
                  else if (value && typeof value === "object") {
                    const v = value as any;
                    if (v.uuid != null || v.__uuid__ != null) dumpType = pathStr.toLowerCase().includes("spriteframe") ? "cc.SpriteFrame" : "cc.Asset";
                    else if ("r" in v && "g" in v && "b" in v) dumpType = "cc.Color";
                    else if ("width" in v && "height" in v) dumpType = "cc.Size";
                    else if ("x" in v && "y" in v && "z" in v) dumpType = "cc.Vec3";
                    else if ("x" in v && "y" in v && !("z" in v) && !("width" in v)) dumpType = "cc.Vec2";
                    else dumpType = "cc.Object";
                  } else {
                    dumpType = "cc.String";
                  }
                }
                let dumpValue = value;
                if (value && typeof value === "object") {
                  const u = (value as any).uuid ?? (value as any).__uuid__;
                  if (u != null) {
                    let resolvedUuid = String(u).trim();
                    if (dumpType === "cc.SpriteFrame" && !resolvedUuid.includes("@")) {
                      try {
                        resolvedUuid = await resolveSpriteFrameUuid(resolvedUuid);
                      } catch (e: any) {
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
                    dump: dump as any,
                    record: true,
                  });
                  if (ok === true) {
                    updated.push(pathStr);
                  } else {
                    failed.push({ path: pathStr, reason: "engine_rejected" });
                  }
                } catch (e: any) {
                  failed.push({ path: pathStr, reason: e.message || "engine_error" });
                }
              }
              notifySceneNodeChanged(nodeUuid);
              const setStatus = failed.length === 0 ? "success" : (updated.length > 0 ? "partial" : "failed");
              res.writeHead(200);
              res.end(JSON.stringify({
                status: failed.length === 0 ? "success" : "error",
                action: "update_node_properties",
                message: failed.length === 0 ? `Updated ${updated.length} properties` : `Updated ${updated.length} properties, ${failed.length} failed`,
                set_status: setStatus,
                updated,
                failed: failed.length ? failed : undefined,
                hint:
                  failed.length > 0
                    ? "Inspect failed[].reason; fix paths/types with query_node_inspector, then retry failed keys only."
                    : undefined,
              }));
            } catch (err: any) {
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
              if (!uuid || !componentName) throw new Error("Missing uuid or componentName");
              const nodeUuid = String(uuid).trim();
              const rawName = String(componentName).trim();
              const { component: compName, resolvedFrom } = await resolveComponentForAddComponent(rawName);
              if (compName === "cc.Graphics") {
                const dump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
                const rawComps = dump?.__comps__;
                const compsArr = Array.isArray(rawComps) ? rawComps : (rawComps && typeof rawComps === "object" ? Object.keys(rawComps).filter((k: string) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k: string) => (rawComps as any)[k]) : []);
                const hasSprite = compsArr.some((c: any) => String(getCompType(c)).toLowerCase().includes("sprite"));
                if (hasSprite) {
                  sendErrorRes(res, "Node already has cc.Sprite; only one renderer per node. Remove Sprite before adding Graphics.", 400);
                  return;
                }
              }
              if (compName.toLowerCase() === "cc.uitransform") {
                const dump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
                const rawComps = dump?.__comps__;
                const compsArr = Array.isArray(rawComps) ? rawComps : (rawComps && typeof rawComps === "object" ? Object.keys(rawComps).filter((k: string) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k: string) => (rawComps as any)[k]) : []);
                const hasUi = compsArr.some((c: any) => String(getCompType(c)).toLowerCase().includes("uitransform"));
                if (hasUi) {
                  res.writeHead(200);
                  res.end(
                    JSON.stringify({
                      status: "success",
                      message: "Node already has cc.UITransform (Creator adds it on new UI nodes); skipped",
                      skipped: true,
                    }),
                  );
                  return;
                }
              }
              const skipVerify = payload.skip_verify === true;
              const beforeDump = skipVerify ? null : await Editor.Message.request("scene", "query-node", nodeUuid);
              await Editor.Message.request("scene", "create-component", {
                uuid: nodeUuid,
                component: compName,
              });
              notifySceneNodeChanged(nodeUuid);
              if (!skipVerify && beforeDump != null) {
                const afterDump = await Editor.Message.request("scene", "query-node", nodeUuid);
                const check = verifyCreateComponentEffect(
                  beforeDump,
                  afterDump,
                  compName,
                  resolvedFrom,
                );
                if (!check.ok) {
                  res.writeHead(200);
                  res.end(
                    JSON.stringify({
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
                    }),
                  );
                  return;
                }
              }
              res.writeHead(200);
              res.end(
                JSON.stringify({
                  status: "success",
                  message: `Component [${compName}] added`,
                  create_component_arg: compName,
                  ...(resolvedFrom !== "engine" && rawName !== compName
                    ? { resolved_from: resolvedFrom, component_input: rawName }
                    : resolvedFrom !== "engine"
                      ? { resolved_from: resolvedFrom }
                      : {}),
                  ...(skipVerify ? { skip_verify: true } : {}),
                }),
              );
            } catch (err: any) {
              const msg = err?.message || "";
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
              const nodeUuid = (payload.uuid ?? payload.nodeUuid ?? "").toString().trim();
              const componentUuid = payload.componentUuid != null ? String(payload.componentUuid).trim() : "";
              const componentIndex =
                payload.componentIndex !== undefined && payload.componentIndex !== null
                  ? Math.floor(Number(payload.componentIndex))
                  : undefined;
              let instanceUuid = componentUuid;
              if (!instanceUuid) {
                if (!nodeUuid) throw new Error("Missing uuid (node)");
                if (componentIndex === undefined || Number.isNaN(componentIndex)) {
                  throw new Error("Provide componentUuid (from query_node dump) or componentIndex (0-based)");
                }
                const dump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
                const comps = normalizeNodeCompsArray(dump);
                if (componentIndex < 0 || componentIndex >= comps.length) {
                  throw new Error(`componentIndex ${componentIndex} out of range (${comps.length} components)`);
                }
                instanceUuid = extractComponentInstanceUuid(comps[componentIndex]) || "";
                if (!instanceUuid) {
                  throw new Error(
                    "Could not read component instance uuid from dump; pass componentUuid from query_node_info __comps__ entry",
                  );
                }
              }
              await Editor.Message.request("scene", "remove-component", { uuid: instanceUuid });
              if (nodeUuid) notifySceneNodeChanged(nodeUuid);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Component removed", componentUuid: instanceUuid }));
            } catch (err: any) {
              sendErrorRes(res, `remove_component failed: ${err.message}`);
            }
            return;
          }

          // --- 5. Find node by name ---
          if (action === "query_node") {
            try {
              const tree = await Editor.Message.request("scene", "query-node-tree");
              let foundUuid = null;
              const search = (nodes: any[]) => {
                for (const n of nodes) {
                  if (n.name === payload.name) { foundUuid = n.uuid; return true; }
                  if (n.children && search(n.children)) return true;
                }
              };
              search(Array.isArray(tree) ? tree : [tree]);
              
              if (foundUuid) {
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", uuid: foundUuid }));
              } else {
                res.writeHead(404);
                res.end(JSON.stringify({ status: "error", message: "Node not found" }));
              }
            } catch (err: any) {
              sendErrorRes(res, `Query failed: ${err.message}`);
            }
            return;
          }

          // --- 6. Full scene tree ---
          if (action === "query_tree") {
            try {
              const sceneAssetUuid =
                payload.scene_asset_uuid != null ? String(payload.scene_asset_uuid).trim() : "";
              let sceneOpened: string | undefined;
              if (sceneAssetUuid) {
                await Editor.Message.request("scene", "open-scene", sceneAssetUuid);
                lastOpenedSceneAssetUuid = sceneAssetUuid;
                try {
                  lastOpenedSceneDbUrl =
                    ((await Editor.Message.request("asset-db", "query-url", sceneAssetUuid)) as string | null) ||
                    undefined;
                } catch {
                  lastOpenedSceneDbUrl = undefined;
                }
                sceneOpened = sceneAssetUuid;
              }
              const tree = await Editor.Message.request("scene", "query-node-tree");
              res.writeHead(200);
              res.end(
                JSON.stringify({
                  status: "success",
                  tree,
                  ...(sceneOpened
                    ? {
                        scene_opened: sceneOpened,
                        hint: "scene_asset_uuid triggers open-scene first; the editor active scene is now this asset.",
                      }
                    : {}),
                }),
              );
            } catch (err: any) {
              sendErrorRes(res, `Get scene tree failed: ${err.message}`);
            }
            return;
          }

          if (action === "query_node_info") {
            try {
              if (!payload.uuid) throw new Error("Missing uuid");
              const uuid = String(payload.uuid).trim();
              const dump = await Editor.Message.request("scene", "query-node", uuid);
              const result: any = { status: "success", dump };
              if (payload.inspector === true) {
                result.inspector = buildNodeInspectorSummary(dump as any, uuid);
              }
              res.writeHead(200);
              res.end(JSON.stringify(result));
            } catch (err: any) {
              sendErrorRes(res, `query_node_info failed: ${err.message}`);
            }
            return;
          }

          if (action === "query_node_inspector") {
            try {
              if (!payload.uuid) throw new Error("Missing uuid");
              const uuid = String(payload.uuid).trim();
              const dump = await Editor.Message.request("scene", "query-node", uuid) as any;
              const inspector = buildNodeInspectorSummary(dump, uuid);
              const result: any = { status: "success", inspector };
              if (payload.includeDump === true) result.dump = dump;
              res.writeHead(200);
              res.end(JSON.stringify(result));
            } catch (err: any) {
              sendErrorRes(res, `query_node_inspector failed: ${err.message}`);
            }
            return;
          }

          // --- Get console logs ---
          if (action === "get_console_logs") {
            try {
              let list = Editor.Logger.query();
              const typeFilter = payload.type as string | undefined;
              if (typeFilter && ["log", "info", "warn", "error"].includes(typeFilter)) {
                list = list.filter((e: { type: string }) => e.type === typeFilter);
              }
              const since = payload.since as number | undefined;
              if (typeof since === "number") {
                list = list.filter((e: { time: number }) => e.time > since);
              }
              const limit = payload.limit as number | undefined;
              if (typeof limit === "number" && limit > 0) {
                list = list.slice(-limit);
              }
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", logs: list, count: list.length }));
            } catch (err: any) {
              sendErrorRes(res, `Get logs failed: ${err.message}`);
            }
            return;
          }

          // --- Query assets (fallback patterns if empty)---
          if (action === "query_assets") {
            try {
              const options: Record<string, unknown> = {};
              if (payload.pattern != null) options.pattern = payload.pattern;
              if (payload.extname != null) {
                options.extname = Array.isArray(payload.extname) ? payload.extname : [payload.extname];
              }
              if (payload.ccType != null) {
                options.ccType = Array.isArray(payload.ccType) ? payload.ccType : [payload.ccType];
              }
              let list = await Editor.Message.request("asset-db", "query-assets", options) as any[];
              if (!Array.isArray(list)) list = [];
              if (list.length === 0 && payload.pattern != null) {
                const fallbacks = ["db://assets/**", "assets/**", "**"];
                for (const fp of fallbacks) {
                  const opt = { ...options, pattern: fp };
                  const next = await Editor.Message.request("asset-db", "query-assets", opt) as any[];
                  if (Array.isArray(next) && next.length > 0) {
                    list = next;
                    break;
                  }
                }
              }
              const limit = payload.limit as number | undefined;
              if (typeof limit === "number" && limit > 0) {
                list = list.slice(0, limit);
              }
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", assets: list, count: list.length }));
            } catch (err: any) {
              sendErrorRes(res, `query_assets failed: ${err.message}`);
            }
            return;
          }

          // --- Set parent ---
          if (action === "set_parent") {
            try {
              const raw = Array.isArray(payload.uuids) ? payload.uuids : [payload.uuids];
              const uuids = raw.filter((id: unknown) => id != null && String(id).trim() !== "");
              if (!uuids.length || !payload.parent) throw new Error("Missing uuids or parent");
              const result = await Editor.Message.request("scene", "set-parent", {
                parent: payload.parent,
                uuids,
                keepWorldTransform: payload.keepWorldTransform === true,
              });
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", uuids: result, message: "Parent updated" }));
            } catch (err: any) {
              sendErrorRes(res, `set_parent failed: ${err.message}`);
            }
            return;
          }

          // --- Set sibling index under parent ---
          if (action === "set_node_order") {
            try {
              const nodeUuid = (payload.uuid ?? payload.nodeUuid ?? "").toString().trim();
              let parentUuid = (payload.parent ?? payload.parentUuid ?? "").toString().trim();
              const toIndex = typeof payload.index === "number" ? Math.max(0, Math.floor(payload.index)) : NaN;
              if (!nodeUuid) throw new Error("Missing uuid");
              if (Number.isNaN(toIndex)) throw new Error("Missing index (number)");
              const getChildUuid = (c: any): string => {
                if (c == null) return "";
                if (typeof c === "string") return c.trim();
                if (typeof c === "object") {
                  const u = c.uuid ?? c.__uuid__ ?? (c.value && (c.value.uuid ?? c.value.__uuid__));
                  return u != null ? String(u).trim() : "";
                }
                return "";
              };
              const getParentChildren = (dump: any): { children: any[]; path: string } => {
                if (dump && Array.isArray(dump.children)) return { children: dump.children, path: "children" };
                if (dump && dump.value && Array.isArray(dump.value.children)) return { children: dump.value.children, path: "value.children" };
                return { children: [], path: "children" };
              };
              let parentDump = parentUuid ? await Editor.Message.request("scene", "query-node", parentUuid) as any : null;
              let { children: rawChildren, path } = parentDump ? getParentChildren(parentDump) : { children: [] as any[], path: "children" };
              let fromIndex = rawChildren.findIndex((c: any) => getChildUuid(c) === nodeUuid);
              if (fromIndex < 0) {
                const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
                const resolvedParent = nodeDump && (nodeDump.parent ?? nodeDump.value?.parent);
                const parentId = resolvedParent != null ? (typeof resolvedParent === "string" ? resolvedParent : (resolvedParent.uuid ?? resolvedParent.value?.uuid ?? resolvedParent.__uuid__)) : "";
                if (parentId) {
                  parentUuid = String(parentId).trim();
                  parentDump = await Editor.Message.request("scene", "query-node", parentUuid) as any;
                  const next = getParentChildren(parentDump);
                  rawChildren = next.children;
                  path = next.path;
                  fromIndex = rawChildren.findIndex((c: any) => getChildUuid(c) === nodeUuid);
                }
              }
              if (fromIndex < 0) throw new Error(`Node not under parent or no children: uuid=${nodeUuid} (resolved parent from node)`);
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
              if (ok !== true) throw new Error("move-array-element returned false");
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: `Order set to index ${toIndex}`, fromIndex, toIndex }));
            } catch (err: any) {
              sendErrorRes(res, `set_node_order failed: ${err.message}`);
            }
            return;
          }

          // --- Move node order among siblings ---
          if (action === "move_node_order") {
            try {
              const nodeUuid = (payload.uuid ?? payload.nodeUuid ?? "").toString().trim();
              let parentUuid = (payload.parent ?? payload.parentUuid ?? "").toString().trim();
              const offset = typeof payload.offset === "number" ? Math.floor(payload.offset) : NaN;
              if (!nodeUuid) throw new Error("Missing uuid");
              if (Number.isNaN(offset) || offset === 0) throw new Error("Missing offset (non-zero integer, e.g. -1 or 1)");
              const getChildUuidM = (c: any): string => {
                if (c == null) return "";
                if (typeof c === "string") return c.trim();
                if (typeof c === "object") {
                  const u = c.uuid ?? c.__uuid__ ?? (c.value && (c.value.uuid ?? c.value.__uuid__));
                  return u != null ? String(u).trim() : "";
                }
                return "";
              };
              const getParentChildrenM = (dump: any): { children: any[]; path: string } => {
                if (dump && Array.isArray(dump.children)) return { children: dump.children, path: "children" };
                if (dump && dump.value && Array.isArray(dump.value.children)) return { children: dump.value.children, path: "value.children" };
                return { children: [], path: "children" };
              };
              let parentDump = parentUuid ? await Editor.Message.request("scene", "query-node", parentUuid) as any : null;
              let { children: rawChildrenM, path: pathM } = parentDump ? getParentChildrenM(parentDump) : { children: [] as any[], path: "children" };
              let fromIndex = rawChildrenM.findIndex((c: any) => getChildUuidM(c) === nodeUuid);
              if (fromIndex < 0) {
                const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
                const resolvedParent = nodeDump && (nodeDump.parent ?? nodeDump.value?.parent);
                const parentId = resolvedParent != null ? (typeof resolvedParent === "string" ? resolvedParent : (resolvedParent.uuid ?? resolvedParent.value?.uuid ?? resolvedParent.__uuid__)) : "";
                if (parentId) {
                  parentUuid = String(parentId).trim();
                  parentDump = await Editor.Message.request("scene", "query-node", parentUuid) as any;
                  const next = getParentChildrenM(parentDump);
                  rawChildrenM = next.children;
                  pathM = next.path;
                  fromIndex = rawChildrenM.findIndex((c: any) => getChildUuidM(c) === nodeUuid);
                }
              }
              if (fromIndex < 0) throw new Error(`Node not under parent: uuid=${nodeUuid} (resolved parent from node)`);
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
              if (ok !== true) throw new Error("move-array-element returned false");
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: offset < 0 ? "Moved up" : "Moved down", fromIndex, toIndex }));
            } catch (err: any) {
              sendErrorRes(res, `move_node_order failed: ${err.message}`);
            }
            return;
          }

          // --- Widget full stretch (alignFlags, margins)---
          if (action === "widget_set_full_stretch") {
            try {
              const nodeUuid = (payload.uuid ?? payload.nodeUuid ?? "").toString().trim();
              if (!nodeUuid) throw new Error("Missing uuid");
              const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
              let comps = nodeDump?.__comps__;
              if (!Array.isArray(comps)) comps = comps ? Object.keys(comps).filter((k) => /^\d+$/.test(k)).map((k) => (comps as any)[k]) : [];
              let widgetIdx = -1;
              for (let i = 0; i < comps.length; i++) {
                const t = getCompType(comps[i]);
                if (/widget|uiwidget/i.test(t)) { widgetIdx = i; break; }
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
              const setOne = async (pathSuffix: string, type: string, value: unknown) => {
                const pathSlash = `${base}/${pathSuffix}`;
                const dump = { type, value };
                let ok = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathSlash, dump: dump as any, record: true });
                if (ok === false) ok = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathSlash.replace(/\//g, ".").replace("components.", "__comps__.").replace(".__value__.", ".value."), dump: dump as any, record: true });
                return ok === true;
              };
              const props: Array<[string, string, unknown]> = [
                ["alignFlags", "cc.Integer", 45],
                ["left", "cc.Float", left],
                ["right", "cc.Float", right],
                ["top", "cc.Float", top],
                ["bottom", "cc.Float", bottom],
                ["isStretchWidth", "cc.Boolean", true],
                ["isStretchHeight", "cc.Boolean", true],
              ];
              let allOk = true;
              const failedProps: string[] = [];
              for (const [name, typ, val] of props) {
                const ok = await setOne(name, typ, val);
                if (!ok) {
                  allOk = false;
                  failedProps.push(name);
                }
              }
              notifySceneNodeChanged(nodeUuid);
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
            } catch (err: any) {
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
              const uuids = raw.filter((id: unknown) => id != null && String(id).trim() !== "");
              if (!uuids.length) throw new Error("Missing uuids");
              const result = await Editor.Message.request("scene", "duplicate-node", uuids.length === 1 ? uuids[0] : uuids);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", uuids: result, message: "Node(s) duplicated" }));
            } catch (err: any) {
              sendErrorRes(res, `duplicate_node failed: ${err.message}`);
            }
            return;
          }

          // --- Open scene ---
          if (action === "open_scene") {
            try {
              if (!payload.uuid) throw new Error("Missing scene uuid");
              const sid = String(payload.uuid).trim();
              await Editor.Message.request("scene", "open-scene", sid);
              lastOpenedSceneAssetUuid = sid;
              try {
                lastOpenedSceneDbUrl =
                  ((await Editor.Message.request("asset-db", "query-url", sid)) as string | null) || undefined;
              } catch {
                lastOpenedSceneDbUrl = undefined;
              }
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Scene opened", scene_asset_uuid: sid }));
            } catch (err: any) {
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
              const limit = payload.limit as number | undefined;
              const out = typeof limit === "number" && limit > 0 ? arr.slice(0, limit) : arr;
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", scenes: out, count: out.length }));
            } catch (err: any) {
              sendErrorRes(res, `query_scenes failed: ${err.message}`);
            }
            return;
          }

          // --- List valid assets for a resource property---
          if (action === "query_property_asset_options") {
            try {
              const nodeUuid = (payload.uuid ?? payload.nodeUuid ?? "").toString().trim();
              const component = payload.component ?? payload.comp;
              const property = (payload.property ?? payload.prop ?? "").toString().trim();
              const limit = typeof payload.limit === "number" && payload.limit > 0 ? Math.min(500, Math.floor(payload.limit)) : 200;
              if (!nodeUuid || !property) throw new Error("Missing uuid or property");
              const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
              let resolved = component !== undefined && component !== null && component !== ""
                ? resolveComponentPropertyPath(nodeDump, component, property)
                : null;
              if (!resolved) resolved = resolveComponentPropertyPathByPropertyOnly(nodeDump, property);
              if (!resolved) {
                const comps = nodeDump?.__comps__;
                const compList = Array.isArray(comps) ? comps : (comps && typeof comps === "object" ? Object.keys(comps).filter((k: string) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k: string) => (comps as any)[k]) : []);
                const compSummary = compList.map((c: any, i: number) => `${i}:${getCompType(c) || "?"}`).join(", ") || "none";
                throw new Error(`No component/property: component=${component}, property=${property}. Components: ${compSummary}. Try property name only.`);
              }
              const dumpType = resolved.dumpType || "cc.Asset";
              const queryOpts = getAssetQueryOptionsByDumpType(dumpType);
              const options: Record<string, unknown> = {};
              if (queryOpts.extname) options.extname = queryOpts.extname;
              if (queryOpts.ccType) options.ccType = queryOpts.ccType;
              let list = await Editor.Message.request("asset-db", "query-assets", options) as any[];
              if (!Array.isArray(list)) list = [];
              list = list.slice(0, limit);
              const optionsList = list.map((item: any, index: number) => {
                const path = item.path ?? item.url ?? "";
                const name = path ? path.replace(/^.*[/\\]/, "").replace(/\.[^.]+$/, "") : `item_${index}`;
                return { index, uuid: item.uuid ?? item.value?.uuid, path, name };
              });
              res.writeHead(200);
              res.end(JSON.stringify({
                status: "success",
                propertyType: dumpType,
                hint: "Use assetUuid / { __uuid__ } from query_assets or assetIndex (0-based) from this list when setting",
                options: optionsList,
                count: optionsList.length,
              }));
            } catch (err: any) {
              sendErrorRes(res, `query_property_asset_options failed: ${err.message}`);
            }
            return;
          }

          // --- Set asset reference on component property---
          if (action === "set_asset_reference") {
            try {
              const nodeUuid = (payload.uuid ?? payload.nodeUuid ?? "").toString().trim();
              const propPath = (payload.path ?? payload.propertyPath ?? "").toString().trim();
              let assetRef = payload.assetRef != null && typeof payload.assetRef === "object" ? payload.assetRef : null;
              const assetRefJson = typeof payload.assetRefJson === "string" && payload.assetRefJson.trim() ? payload.assetRefJson.trim() : "";
              if (assetRefJson) {
                try {
                  const parsed = JSON.parse(assetRefJson) as any;
                  if (parsed && typeof parsed === "object" && "__uuid__" in parsed) assetRef = parsed;
                  else throw new Error("assetRefJson must parse to object with __uuid__");
                } catch (e: any) {
                  throw new Error(`assetRefJson parse failed: ${e.message || String(e)}`);
                }
              }
              const assetUuidStr = payload.assetUuid != null ? String(payload.assetUuid).trim() : "";
              const assetPathStr = payload.assetPath != null ? String(payload.assetPath).trim() : "";
              const assetIndexNum = typeof payload.assetIndex === "number" ? payload.assetIndex : undefined;
              if (assetPathStr) {
                throw new Error(
                  "assetPath is not supported for set_asset_reference; use assetUuid, assetRef/assetRefJson, or assetIndex from query_property_asset_options",
                );
              }
              if (!nodeUuid || !propPath) throw new Error("Missing uuid or path");
              let dumpValue: { uuid: string; __uuid__: string; [k: string]: any };
              if (assetRef !== null && ("__uuid__" in assetRef || "uuid" in assetRef)) {
                const uuid = parseAndValidateUuid(assetRef, "assetRef.uuid/__uuid__");
                dumpValue = { ...assetRef, uuid, __uuid__: uuid };
              } else if (assetUuidStr) {
                const uuid = parseAndValidateUuid(assetUuidStr, "assetUuid");
                dumpValue = { uuid, __uuid__: uuid };
              } else if (assetIndexNum !== undefined) {
                const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
                const comps = nodeDump && nodeDump.__comps__;
                const m = propPath.match(/components\/(\d+)\/__value__\/(.+)/) || propPath.match(/__comps__\.(\d+)\.value\.(.+)/) || propPath.match(/__comps__\.(\d+)\.(.+)/);
                let dumpTypeForQuery = "cc.Asset";
                if (Array.isArray(comps) && m) {
                  const comp = comps[parseInt(m[1], 10)];
                  const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
                  const existing = valueObj && valueObj[m[2].trim()];
                  if (existing && typeof existing === "object" && existing.type) dumpTypeForQuery = existing.type;
                }
                const queryOpts = getAssetQueryOptionsByDumpType(dumpTypeForQuery);
                let list = await Editor.Message.request("asset-db", "query-assets", queryOpts) as any[];
                if (!Array.isArray(list)) list = [];
                const optionsList = list.map((item: any) => ({ uuid: item.uuid ?? item.value?.uuid, path: item.path ?? item.url }));
                const uuid = await resolveAssetPathToUuid(assetIndexNum, { optionsList });
                dumpValue = { uuid, __uuid__: uuid };
              } else {
                throw new Error("Provide one of assetRef, assetRefJson, assetUuid, or assetIndex");
              }
              if (propPath.toLowerCase().includes("spriteframe") && !dumpValue.__uuid__.includes("@")) {
                try {
                  const resolved = await resolveSpriteFrameUuid(dumpValue.__uuid__);
                  dumpValue = { uuid: resolved, __uuid__: resolved };
                } catch (e: any) {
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
                const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
                const comps = nodeDump && nodeDump.__comps__;
                const m = propPath.match(/components\/(\d+)\/__value__\/(.+)/) || propPath.match(/__comps__\.(\d+)\.value\.(.+)/) || propPath.match(/__comps__\.(\d+)\.(.+)/);
                if (Array.isArray(comps) && m) {
                  const compIdx = parseInt(m[1], 10);
                  const propName = m[2].trim();
                  const comp = comps[compIdx];
                  const valueObj = comp && (comp.__value__ !== undefined ? comp.__value__ : comp.value);
                  const existing = valueObj && valueObj[propName];
                  if (existing && typeof existing === "object" && existing.type) dumpType = existing.type;
                }
              } catch (_) {}
              const dump = { type: dumpType, value: dumpValue } as any;
              const pathsToTry: string[] = [];
              const pathMatch = propPath.match(/components\/(\d+)\/__value__\/(.+)/);
              if (pathMatch) {
                pathsToTry.push(`__comps__.${pathMatch[1]}.${pathMatch[2]}`); // prefer native path
                pathsToTry.push(`__comps__.${pathMatch[1]}.value.${pathMatch[2]}`);
                pathsToTry.push(propPath);
              } else {
                const dotMatch = propPath.match(/__comps__\.(\d+)\.value\.(.+)/);
                if (dotMatch) {
                  pathsToTry.push(`__comps__.${dotMatch[1]}.${dotMatch[2]}`);
                  pathsToTry.push(propPath);
                } else {
                  pathsToTry.push(propPath); // native or other path format
                }
              }
              let ok = false;
              for (const p of pathsToTry) {
                ok = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: p, dump, record: true });
                if (ok === true) break;
              }
              if (ok !== true) throw new Error("set-property failed after path attempts; for Sprite use set_component_property with value { __uuid__ }");
              notifySceneNodeChanged(nodeUuid);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset reference set", set_status: "success", dumpType, path_used: pathsToTry[0] }));
            } catch (err: any) {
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
              const nodeUuid = (payload.uuid ?? payload.nodeUuid ?? payload.node_uuid ?? payload.nodeId ?? "").toString().trim();
              const component = payload.component ?? payload.comp;
              const property = (payload.property ?? payload.prop ?? payload.name ?? "").toString().trim();
              let value = payload.value;
              console.log("[MCP Bridge] set_component_property: component=" + String(component) + " property=" + property + " value=" + JSON.stringify(value));
              const valueJson = typeof payload.valueJson === "string" && payload.valueJson.trim() ? payload.valueJson.trim() : "";
              if (valueJson) {
                try {
                  const parsed = JSON.parse(valueJson) as any;
                  if (parsed != null && typeof parsed === "object" && "type" in parsed && "value" in parsed) {
                    value = parsed;
                  } else {
                    value = parsed;
                  }
                } catch (e: any) {
                  throw new Error(`valueJson parse failed: ${e.message || String(e)}`);
                }
              }
              const explicitType = payload.type != null ? String(payload.type).trim() : undefined;
              const assetPathStr = payload.assetPath != null ? String(payload.assetPath).trim() : "";
              const assetIndexNum = typeof payload.assetIndex === "number" ? payload.assetIndex : undefined;
              if (assetPathStr) {
                throw new Error(
                  "assetPath is not supported for set_component_property; use value or valueJson with a UUID / { __uuid__ }, or assetIndex from query_property_asset_options",
                );
              }
              if (!nodeUuid) throw new Error("Missing uuid (nodeUuid/nodeId)");
              if (property === "") throw new Error("Missing property (e.g. spriteFrame, color)");
              if (component === undefined) throw new Error("Missing component (index or type e.g. cc.Sprite)");
              const nodeDump = await Editor.Message.request("scene", "query-node", nodeUuid) as any;
              const resolved = resolveComponentPropertyPath(nodeDump, component, property);
              if (!resolved) {
                const comps = nodeDump?.__comps__;
                const compList = Array.isArray(comps) ? comps : (comps && typeof comps === "object" ? Object.keys(comps).filter((k: string) => /^\d+$/.test(k)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((k: string) => (comps as any)[k]) : []);
                const compSummary = compList.map((c: any, i: number) => `${i}:${getCompType(c) || "?"}`).join(", ") || "none";
                throw new Error(`No component/property: component=${component}, property=${property}. Components: ${compSummary}. Use component index or add_component first.`);
              }
              // Resolve asset from assetIndex when value omitted (project file paths are not supported)
              const assetHint = `For ${property} pass value or valueJson as asset uuid string or { __uuid__ } (from query_assets), or assetIndex into query_property_asset_options list`;
              const targetDumpType = explicitType || resolved.dumpType || "cc.Asset";
              if (value === undefined && assetIndexNum !== undefined) {
                const treatAsAsset = resolved.isAsset || /spriteframe|sprite_frame|texture|image|prefab|clip|font|material|atlas/i.test(property);
                if (treatAsAsset) {
                  const queryOpts = getAssetQueryOptionsByDumpType(resolved.dumpType || "cc.Asset");
                  let list = await Editor.Message.request("asset-db", "query-assets", queryOpts) as any[];
                  if (!Array.isArray(list)) list = [];
                  const optionsList = list.map((item: any) => ({ uuid: item.uuid ?? item.value?.uuid, path: item.path ?? item.url }));
                  try {
                    value = await resolveAssetPathToUuid(assetIndexNum!, { optionsList, assetType: targetDumpType });
                  } catch (e: any) {
                    throw new Error(`assetIndex ${assetIndexNum} invalid. ${e.message || ""}. ${assetHint}`);
                  }
                }
              }
              if (value === undefined) throw new Error(`Missing value, valueJson, or assetIndex. ${assetHint}`);
              const comp = nodeDump?.__comps__?.[resolved.index];
              const compType = getCompType(comp || null);
              const isWidgetAlign = /widget|uiwidget/i.test(String(compType)) && /^isAlign$/i.test(String(property).trim());
              const isLabelString =
                (property.toLowerCase() === "string" && /label/i.test(compType)) ||
                (property.toLowerCase() === "string" && typeof value === "string");
              const isFullDump = value != null && typeof value === "object" && "type" in value && "value" in value;
              let dump: { type: string; value: unknown };
              if (isFullDump) {
                const v = (value as any).value;
                if (v != null && typeof v === "object" && "__uuid__" in v) parseAndValidateUuid(v, "valueJson.value.__uuid__");
                dump = value as { type: string; value: unknown };
              } else {
                const isAssetByObject = typeof value === "object" && value !== null && ("__uuid__" in value || "uuid" in value);
                const isAssetByString = typeof value === "string" && value.length >= 22 && /^[a-f0-9\-+\/_@]+$/i.test(value);
                const isAssetValue = !isLabelString && (resolved.isAsset || isAssetByObject || isAssetByString);
                const dumpType = toCocosDumpType(value, explicitType || resolved.dumpType, property);
                let dumpValue: unknown;
                if (isAssetValue) {
                  let uuid = parseAndValidateUuid(value, `value for [${property}] (uuid string or object)`);
                  if (dumpType === "cc.SpriteFrame" && !uuid.includes("@")) {
                    try {
                      uuid = await resolveSpriteFrameUuid(uuid);
                    } catch (e: any) {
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
                    dumpValue = { ...value, uuid, __uuid__: uuid };
                  } else {
                    dumpValue = { uuid, __uuid__: uuid };
                  }
                } else {
                  dumpValue = value;
                }
                dump = { type: dumpType, value: dumpValue } as any;
              }

              const setOne = async (pathSlash: string, d: { type: string; value: unknown }) => {
                const pathDirect = pathSlash.replace("components/", "__comps__.").replace("/__value__/", ".");
                const pathDot = pathSlash.replace(/\//g, ".").replace("components.", "__comps__.").replace(".__value__.", ".value.");

                if (getBridgeDebug()) {
                  console.log(`\n[MCP Bridge Debug] === set-property write ===`);
                  console.log(`[MCP Bridge Debug] node uuid: ${nodeUuid}`);
                  console.log(`[MCP Bridge Debug] dump:`, JSON.stringify(d));
                }

                let ok1 = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathDirect, dump: d as any, record: true });
                if (getBridgeDebug()) console.log(`[MCP Bridge Debug] path1 [${pathDirect}] => ${ok1}`);
                if (ok1 === true) return true;

                let ok2 = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathSlash, dump: d as any, record: true });
                if (getBridgeDebug()) console.log(`[MCP Bridge Debug] path2 [${pathSlash}] => ${ok2}`);
                if (ok2 === true) return true;

                let ok3 = await Editor.Message.request("scene", "set-property", { uuid: nodeUuid, path: pathDot, dump: d as any, record: true });
                if (getBridgeDebug()) console.log(`[MCP Bridge Debug] path3 [${pathDot}] => ${ok3}`);
                return ok3 === true;
              };

              if (isWidgetAlign && (value === true || value === false)) {
                const base = `components/${resolved.index}/__value__`;
                const boolDump = { type: "cc.Boolean", value } as const;
                const props = ["isAlignLeft", "isAlignRight", "isAlignTop", "isAlignBottom"];
                let allOk = true;
                for (const prop of props) {
                  const ok = await setOne(`${base}/${prop}`, boolDump);
                  if (!ok) allOk = false;
                }
                if (!allOk) throw new Error("Widget align partially failed; set isAlign* individually");
                notifySceneNodeChanged(nodeUuid);
                res.writeHead(200);
                res.end(JSON.stringify({ status: "success", message: "Widget edge align flags set" }));
                return;
              }

              let ok = await setOne(resolved.pathSlash, dump);
              if (!ok) throw new Error(`Set failed; inspect node dump with query_node_info`);
              notifySceneNodeChanged(nodeUuid);
              const val = nodeDump?.value ?? nodeDump;
              const nodeName = (val?.name != null) ? (typeof val.name === "object" && val.name?.value != null ? val.name.value : val.name) : (nodeDump?.name ?? "");
              const isCanvasContentSize = resolved.index === 0 && /contentSize/i.test(property) && /^canvas$/i.test(String(nodeName).trim());
              const warning = isCanvasContentSize
                ? "Canvas contentSize may be overridden by design resolution; persist via set_project_config"
                : undefined;
              const isSpriteFrame = /spriteframe|sprite_frame/i.test(property);
              const refreshHint = isSpriteFrame
                ? "After setting spriteFrame, call select_node on this node to refresh preview"
                : undefined;
              res.writeHead(200);
              res.end(JSON.stringify({
                status: "success",
                message: `Component property [${property}] set`,
                set_status: "success",
                path: resolved.pathSlash,
                ...(warning ? { warning } : {}),
                ...(refreshHint ? { refreshHint } : {}),
              }));
            } catch (err: any) {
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
            res.end(
              JSON.stringify({
                status: "success",
                packages: [...PROJECT_CONFIG_PACKAGE_KEYS],
                hint: "Call query_project_config with payload.key set to one package id; path optional for subtree.",
              }),
            );
            return;
          }

          // --- Read project config ---
          if (action === "query_project_config") {
            try {
              const key = payload.key != null ? String(payload.key).trim() : "";
              if (!key) {
                throw new Error(
                  "Missing key (required). Use list_project_config_packages for common package ids, then query_project_config per key.",
                );
              }
              const path = payload.path != null ? String(payload.path).trim() : undefined;
              const result = await Editor.Message.request(
                "project",
                "query-config",
                key,
                ...(path ? [path] : [])
              );
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", config: result }));
            } catch (err: any) {
              sendErrorRes(res, `query_project_config failed: ${err.message}`);
            }
            return;
          }

          // --- Write project config (flatten nested objects)---
          if (action === "set_project_config") {
            try {
              const key = payload.key != null ? String(payload.key).trim() : "";
              const path = payload.path != null ? String(payload.path).trim() : "";
              if (!key || !path) throw new Error("Missing key or path");
              if (payload.value === undefined) throw new Error("Missing value");
              const value = payload.value;
              const entries = (value !== null && typeof value === "object" && !Array.isArray(value) && (value as object).constructor === Object)
                ? flattenConfigValue(path, value)
                : [{ path, value }];
              const results: string[] = [];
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
            } catch (err: any) {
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
              } catch (_) {}

              let savePathRel: string;
              let implicitSaveSource: string | undefined;

              if (payload.path && typeof payload.path === "string") {
                const p = payload.path.trim().replace(/\\/g, "/");
                let sp = p.endsWith(".scene") ? p : `${p}.scene`;
                if (!sp.startsWith("db://") && !sp.startsWith("assets/")) {
                  sp = `assets/scenes/${sp.replace(/^\/+/, "")}`;
                }
                savePathRel = sp;
              } else if (payload.name && typeof payload.name === "string") {
                const name = (payload.name as string).trim().replace(/\.scene$/i, "");
                savePathRel = `assets/scenes/${name}.scene`;
              } else {
                const implicit = await resolveImplicitSaveSceneDbUrl();
                if (implicit) {
                  savePathRel = implicit.dbUrl.replace(/^db:\/\//, "");
                  implicitSaveSource = implicit.source;
                } else {
                  savePathRel = "assets/scenes/main.scene";
                  implicitSaveSource = "main_scene_fallback";
                }
              }

              const dbUrl = savePathRel.startsWith("db://") ? savePathRel : toAssetDbUrl(savePathRel);

              let result: string | undefined;
              try {
                result = await (Editor.Message.request as (...args: unknown[]) => Promise<string | undefined>)(
                  "scene", "save-scene", false, dbUrl,
                );
              } catch (_) {
                try {
                  result = await (Editor.Message.request as (...args: unknown[]) => Promise<string | undefined>)(
                    "scene", "save-scene", dbUrl,
                  );
                } catch (_) {
                  try {
                    result = await (Editor.Message.request as (...args: unknown[]) => Promise<string | undefined>)(
                      "scene", "save-scene", false, savePathRel,
                    );
                  } catch (_) {
                    result = await (Editor.Message.request as (...args: unknown[]) => Promise<string | undefined>)(
                      "scene", "save-scene", savePathRel,
                    );
                  }
                }
              }
              if (result === undefined) result = dbUrl;

              res.writeHead(200);
              res.end(JSON.stringify({
                status: "success",
                message:
                  implicitSaveSource === "main_scene_fallback"
                    ? `Scene saved to ${dbUrl} (no path/name; no MCP open_scene / editor scene selection — fell back to assets/scenes/main.scene; pass path or name to be explicit)`
                    : implicitSaveSource
                      ? `Scene saved to ${dbUrl} (implicit target: ${implicitSaveSource})`
                      : `Scene saved to ${dbUrl}`,
                path: result ?? dbUrl,
                save_url: dbUrl,
                ...(implicitSaveSource ? { implicit_save_source: implicitSaveSource } : {}),
              }));
            } catch (err: any) {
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
              const tree = await Editor.Message.request("scene", "query-node-tree") as any;
              const children = tree && Array.isArray(tree.children) ? tree.children : [];
              const uuids = children.map((c: any) => c && c.uuid).filter(Boolean);
              for (const uuid of uuids) {
                await Editor.Message.request("scene", "remove-node", { uuid });
              }
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: `Scene cleared; removed ${uuids.length}  root child node(s)`, removed: uuids.length }));
            } catch (err: any) {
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
            } catch (err: any) {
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
                } catch (_) {
                  Editor.Logger.clear();
                }
              } else {
                Editor.Logger.clear();
              }
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Console cleared" }));
            } catch (err: any) {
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
            } catch (err: any) {
              sendErrorRes(res, `refresh_assets failed: ${err.message}`);
            }
            return;
          }

          // --- Reimport asset ---
          if (action === "reimport_asset") {
            try {
              if (!payload.uuid) throw new Error("Missing uuid");
              await Editor.Message.request("asset-db", "reimport-asset", String(payload.uuid).trim());
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset reimported" }));
            } catch (err: any) {
              sendErrorRes(res, `reimport failed: ${err.message}`);
            }
            return;
          }

          // --- Create asset file ---
          if (action === "create_asset") {
            try {
              const path = payload.path != null ? String(payload.path).trim() : "";
              const content = payload.content != null ? (typeof payload.content === "string" ? payload.content : JSON.stringify(payload.content)) : "";
              if (!path) throw new Error("Missing path");
              const dbUrl = toAssetDbUrl(path);
              const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
              const result = await Editor.Message.request(
                "asset-db", "create-asset", dbUrl, content, opts
              );
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset created", asset: result }));
            } catch (err: any) {
              sendErrorRes(res, `create_asset failed: ${err.message}`);
            }
            return;
          }

          // --- Delete asset ---
          if (action === "delete_asset") {
            try {
              const id = payload.uuid != null ? String(payload.uuid).trim() : (payload.path != null ? String(payload.path).trim() : "");
              if (!id) throw new Error("Missing uuid or path");
              const ref = toAssetDbUrlIfPathLike(id);
              const result = await Editor.Message.request("asset-db", "delete-asset", ref);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset deleted", asset: result }));
            } catch (err: any) {
              sendErrorRes(res, `delete_asset failed: ${err.message}`);
            }
            return;
          }

          // --- Copy asset ---
          if (action === "copy_asset") {
            try {
              const src = payload.src != null ? String(payload.src).trim() : "";
              const dest = payload.dest != null ? String(payload.dest).trim() : "";
              if (!src || !dest) throw new Error("Missing src or dest");
              const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
              const result = await Editor.Message.request(
                "asset-db",
                "copy-asset",
                toAssetDbUrlIfPathLike(src),
                toAssetDbUrlIfPathLike(dest),
                opts,
              );
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset copied", asset: result }));
            } catch (err: any) {
              sendErrorRes(res, `copy_asset failed: ${err.message}`);
            }
            return;
          }

          // --- Move asset ---
          if (action === "move_asset") {
            try {
              const src = payload.src != null ? String(payload.src).trim() : "";
              const dest = payload.dest != null ? String(payload.dest).trim() : "";
              if (!src || !dest) throw new Error("Missing src or dest");
              const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
              const result = await Editor.Message.request(
                "asset-db",
                "move-asset",
                toAssetDbUrlIfPathLike(src),
                toAssetDbUrlIfPathLike(dest),
                opts,
              );
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset moved", asset: result }));
            } catch (err: any) {
              sendErrorRes(res, `move_asset failed: ${err.message}`);
            }
            return;
          }

          // --- Query asset info ---
          if (action === "query_asset_info") {
            try {
              const id = payload.uuid != null ? String(payload.uuid).trim() : (payload.path != null ? String(payload.path).trim() : "");
              if (!id) throw new Error("Missing uuid or path");
              const ref = toAssetDbUrlIfPathLike(id);
              const result = await Editor.Message.request("asset-db", "query-asset-info", ref);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", asset: result }));
            } catch (err: any) {
              sendErrorRes(res, `query_asset_info failed: ${err.message}`);
            }
            return;
          }

          // --- Open asset in editor ---
          if (action === "open_asset") {
            try {
              if (!payload.uuid) throw new Error("Missing uuid");
              await Editor.Message.request("asset-db", "open-asset", String(payload.uuid).trim());
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Opened in editor" }));
            } catch (err: any) {
              sendErrorRes(res, `open_asset failed: ${err.message}`);
            }
            return;
          }

          // --- Save asset content ---
          if (action === "save_asset") {
            try {
              let id = payload.uuid != null ? String(payload.uuid).trim() : "";
              if (!id && payload.path != null) id = String(payload.path).trim();
              if (!id) throw new Error("Missing uuid or path");
              if (payload.content === undefined) throw new Error("Missing content");
              const content = typeof payload.content === "string" ? payload.content : JSON.stringify(payload.content);
              const result = await Editor.Message.request("asset-db", "save-asset", id, content);
              let serialization_warning: string | undefined;
              try {
                const info = (await Editor.Message.request("asset-db", "query-asset-info", id)) as {
                  path?: string;
                  url?: string;
                } | null;
                const pathStr = String(info?.path ?? info?.url ?? id)
                  .replace(/\\/g, "/")
                  .toLowerCase();
                if (pathStr.endsWith(".prefab") || pathStr.endsWith(".scene")) {
                  serialization_warning =
                    "Manual JSON on .prefab/.scene can yield MissingScript for custom components. Prefer add_component (script path / uuid / unique Foo.ts basename), set_component_property / query_node_inspector, or apply changes in Creator.";
                }
              } catch {
                /* optional hint only */
              }
              res.writeHead(200);
              res.end(
                JSON.stringify({
                  status: "success",
                  message: "Asset saved",
                  asset: result,
                  ...(serialization_warning ? { serialization_warning } : {}),
                }),
              );
            } catch (err: any) {
              sendErrorRes(res, `save_asset failed: ${err.message}`);
            }
            return;
          }

          // --- Clear asset file content ---
          if (action === "clear_asset") {
            try {
              let id = payload.uuid != null ? String(payload.uuid).trim() : "";
              if (!id && payload.path != null) id = String(payload.path).trim();
              if (!id) throw new Error("Missing uuid or path");
              const content = payload.content != null
                ? (typeof payload.content === "string" ? payload.content : JSON.stringify(payload.content))
                : "";
              const result = await Editor.Message.request("asset-db", "save-asset", id, content);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset file cleared", asset: result }));
            } catch (err: any) {
              sendErrorRes(res, `clear_asset failed: ${err.message}`);
            }
            return;
          }

          // --- Query asset dependencies ---
          if (action === "query_asset_dependencies") {
            try {
              if (!payload.uuid) throw new Error("Missing uuid");
              const type = payload.type as string | undefined;
              const result = await Editor.Message.request("asset-db", "query-asset-dependencies", String(payload.uuid).trim(), ...(type ? [type] : []));
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", dependencies: Array.isArray(result) ? result : [] }));
            } catch (err: any) {
              sendErrorRes(res, `query dependencies failed: ${err.message}`);
            }
            return;
          }

          // --- Query asset users ---
          if (action === "query_asset_users") {
            try {
              if (!payload.uuid) throw new Error("Missing uuid");
              const type = payload.type as string | undefined;
              const result = await Editor.Message.request("asset-db", "query-asset-users", String(payload.uuid).trim(), ...(type ? [type] : []));
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", users: Array.isArray(result) ? result : [] }));
            } catch (err: any) {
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
            } catch (err: any) {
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
            } catch (err: any) {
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

              let linkedOk = nodeDumpLooksPrefabLinked(
                (await Editor.Message.request("scene", "query-node", nodeUuid)) as any,
              );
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

              const pos = payload.position ?? payload.worldPosition;
              if (pos && typeof pos === "object" && "x" in pos && "y" in pos) {
                const pv = pos as Record<string, unknown>;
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

              notifySceneNodeChanged(nodeUuid);
              res.writeHead(200);
              res.end(
                JSON.stringify({
                  status: "success",
                  uuid: nodeUuid,
                  prefabUuid,
                  instantiate_strategy: strategy,
                  prefab_link_ok: linkedOk,
                  message: linkedOk
                    ? "Prefab instantiated"
                    : "Prefab root node created but prefab link was not verified; use query_node_inspector on the new uuid",
                  ...(linkedOk
                    ? {}
                    : {
                        warning:
                          "If the hierarchy is empty, your Creator version may need a different create-node API; try dragging the prefab once in the editor to confirm it works.",
                      }),
                }),
              );
            } catch (err: any) {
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
            } catch (err: any) {
              sendErrorRes(res, `build_project failed: ${err.message}`);
            }
            return;
          }

          // --- List prefab assets ---
          if (action === "query_prefabs") {
            try {
              const options: Record<string, unknown> = { extname: [".prefab"] };
              if (payload.pattern != null && String(payload.pattern).trim()) {
                options.pattern = String(payload.pattern).trim();
              }
              let list = (await Editor.Message.request("asset-db", "query-assets", options)) as unknown[];
              if (!Array.isArray(list)) list = [];
              const lim =
                typeof payload.limit === "number" && payload.limit > 0 ? Math.min(2000, Math.floor(payload.limit)) : undefined;
              if (lim !== undefined) list = list.slice(0, lim);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", prefabs: list, count: list.length }));
            } catch (err: any) {
              sendErrorRes(res, `query_prefabs failed: ${err.message}`);
            }
            return;
          }

          // --- Read one prefab asset (metadata + optional deps/users) ---
          if (action === "query_prefab") {
            try {
              const ref = resolvePrefabRefPayload(payload);
              const { uuid, info } = await queryPrefabAssetStrict(ref);
              const out: Record<string, unknown> = { uuid, asset: info };
              if (payload.include_dependencies === true) {
                try {
                  out.dependencies = await Editor.Message.request(
                    "asset-db",
                    "query-asset-dependencies",
                    uuid,
                    payload.dep_type != null ? String(payload.dep_type).trim() : "asset",
                  );
                } catch {
                  out.dependencies = undefined;
                }
              }
              if (payload.include_users === true) {
                try {
                  out.users = await Editor.Message.request(
                    "asset-db",
                    "query-asset-users",
                    uuid,
                    payload.users_type != null ? String(payload.users_type).trim() : "asset",
                  );
                } catch {
                  out.users = undefined;
                }
              }
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", ...out }));
            } catch (err: any) {
              sendErrorRes(res, `query_prefab failed: ${err.message}`);
            }
            return;
          }

          // --- Update existing prefab from scene node (overwrite serialized prefab) ---
          if (action === "update_prefab") {
            try {
              const nodeUuid =
                payload.uuid != null
                  ? String(payload.uuid).trim()
                  : payload.nodeUuid != null
                    ? String(payload.nodeUuid).trim()
                    : payload.node_uuid != null
                      ? String(payload.node_uuid).trim()
                      : "";
              if (!nodeUuid) throw new Error("Missing source node: pass uuid or nodeUuid (from query_tree)");
              const targetRef = resolvePrefabTargetForUpdate(payload);
              const { info } = await queryPrefabAssetStrict(targetRef);
              const dbUrl = prefabDbUrlFromAssetInfo(info, targetRef);
              const { dbUrl: savedUrl, assetInfo } = await createPrefabFromNodeCore(nodeUuid, dbUrl);
              res.writeHead(200);
              res.end(
                JSON.stringify({
                  status: "success",
                  message: `Prefab updated from node: ${savedUrl}`,
                  path: savedUrl,
                  asset: assetInfo,
                  hint: "Call save_project if the edited scene should be persisted.",
                }),
              );
            } catch (err: any) {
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
              const delRef = toAssetDbUrlIfPathLike(uuid);
              const result = await Editor.Message.request("asset-db", "delete-asset", delRef);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Prefab deleted", uuid, asset: result }));
            } catch (err: any) {
              sendErrorRes(res, `delete_prefab failed: ${err.message}`);
            }
            return;
          }

          // --- Create prefab from node ---
          if (action === "create_prefab") {
            try {
              const nodeUuid =
                payload.uuid != null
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
              res.end(
                JSON.stringify({
                  status: "success",
                  message: `Prefab created: ${dbUrl}`,
                  path: dbUrl,
                  asset: assetInfo,
                  hint: "Call save_project so the scene and new .prefab stay on disk.",
                }),
              );
            } catch (err: any) {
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
              if (!outPath) throw new Error("Missing path for .anim asset (e.g. assets/animations/run.anim)");
              outPath = outPath.replace(/\\/g, "/");
              if (!outPath.endsWith(".anim")) outPath += ".anim";

              const fps =
                typeof payload.fps === "number" && Number.isFinite(payload.fps)
                  ? Math.min(120, Math.max(0.1, payload.fps))
                  : 12;
              const wrapMode = payload.wrapMode === "normal" ? "normal" : "loop";
              const spriteNodePath =
                payload.spriteNodePath != null
                  ? String(payload.spriteNodePath).trim()
                  : payload.spriteChildPath != null
                    ? String(payload.spriteChildPath).trim()
                    : "";

              const clipName =
                payload.clipName != null && String(payload.clipName).trim()
                  ? String(payload.clipName).trim()
                  : outPath.replace(/^.*\//, "").replace(/\.anim$/i, "") || "sprite_anim";

              const frameUuids: string[] = [];
              for (let i = 0; i < framesRaw.length; i++) {
                const entry = framesRaw[i];
                const s = entry != null ? String(entry).trim() : "";
                if (!s) throw new Error(`frames[${i}] is empty`);
                if (s.includes("/") || s.startsWith("assets/") || s.startsWith("db://")) {
                  frameUuids.push(
                    await resolveAssetPathToUuid(s, { assetType: "cc.SpriteFrame" }),
                  );
                } else {
                  try {
                    frameUuids.push(s.includes("@") ? s : await resolveSpriteFrameUuid(s));
                  } catch {
                    frameUuids.push(s);
                  }
                }
              }

              const animJson = buildSpriteFrameAnimationClipJson({
                clipName,
                frameUuids,
                fps,
                wrapMode,
                spriteNodePath: spriteNodePath || undefined,
              });

              const dbUrl = toAssetDbUrl(outPath);
              const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
              const created = await Editor.Message.request(
                "asset-db",
                "create-asset",
                dbUrl,
                animJson,
                opts,
              );

              const clipUuid =
                (created as any)?.uuid ??
                (created as any)?.value?.uuid ??
                (typeof created === "string" ? created : undefined);

              if (clipUuid) {
                try {
                  await Editor.Message.request("asset-db", "reimport-asset", String(clipUuid).trim());
                } catch (_) {
                  /* reimport is best-effort; clip may still parse on refresh */
                }
              }

              try {
                const folder = dbUrl.replace(/\/[^/]+$/, "");
                if (folder.startsWith("db://") && folder.length > "db://x".length) {
                  await Editor.Message.request("asset-db", "refresh-asset", folder);
                }
              } catch (_) {}

              const wireUuid =
                payload.nodeUuid != null
                  ? String(payload.nodeUuid).trim()
                  : payload.uuid != null
                    ? String(payload.uuid).trim()
                    : "";
              let wireResult: { ok: boolean; message: string } | undefined;
              if (wireUuid && clipUuid) {
                const playOn = payload.playOnLoad !== false;
                const compsArray = (d: any): any[] => {
                  let comps = d?.__comps__;
                  if (!comps) return [];
                  if (Array.isArray(comps)) return comps;
                  return Object.keys(comps)
                    .filter((k) => /^\d+$/.test(k))
                    .map((k) => parseInt(k, 10))
                    .sort((a, b) => a - b)
                    .map((k) => (comps as any)[String(k)]);
                };
                let dump = (await Editor.Message.request("scene", "query-node", wireUuid)) as any;
                let comps = compsArray(dump);
                let animIdx = comps.findIndex((c) => getCompType(c) === "cc.Animation");
                if (animIdx < 0) {
                  await Editor.Message.request("scene", "create-component", {
                    uuid: wireUuid,
                    component: "cc.Animation",
                  });
                  dump = (await Editor.Message.request("scene", "query-node", wireUuid)) as any;
                  comps = compsArray(dump);
                  animIdx = comps.findIndex((c) => getCompType(c) === "cc.Animation");
                }
                if (animIdx < 0) {
                  wireResult = { ok: false, message: "cc.Animation missing after create-component" };
                } else {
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
                      dump: clipDump as any,
                      record: true,
                    });
                    if (ok === true) {
                      setOk = true;
                      break;
                    }
                  }
                  if (!setOk) {
                    wireResult = { ok: false, message: "Could not set Animation.defaultClip" };
                  } else {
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
                    notifySceneNodeChanged(wireUuid);
                    wireResult = { ok: true, message: "Animation.defaultClip set" };
                  }
                }
              }

              res.writeHead(200);
              res.end(
                JSON.stringify({
                  status: "success",
                  message: `Sprite frame animation written to ${dbUrl}`,
                  path: dbUrl,
                  clip_uuid: clipUuid,
                  frames: frameUuids.length,
                  fps,
                  wrapMode,
                  ...(wireResult ? { wire: wireResult } : {}),
                  hint:
                    "Node must have cc.Sprite (same node or spriteNodePath). If wire failed, add cc.Animation and assign defaultClip manually. Call save_project to persist.",
                }),
              );
            } catch (err: any) {
              sendErrorRes(res, `create_sprite_frame_animation failed: ${err.message}`, 200, {
                action: "create_sprite_frame_animation",
                set_status: "failed",
                hint: "frames: project paths to images/SpriteFrames or SpriteFrame uuids; path: assets/.../name.anim; optional nodeUuid + same node as Sprite for auto Animation.defaultClip.",
              });
            }
            return;
          }

          sendErrorRes(res, `Unknown action: ${action}`, 404);
  } catch (e) {
    sendErrorRes(res, "Invalid JSON or request handling error", 400);
  }
}
