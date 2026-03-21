import type { Response } from "express";
import { getActionsInfo } from "./actions-schema";
import { getBridgeDebug } from "./bridge-state";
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
} from "./utils";

export function sendErrorRes(res: Response, message: string, code = 500): void {
  console.error("[MCP Bridge Error] " + message);
  res.setHeader("Content-Type", "application/json");
  res.writeHead(code);
  res.end(JSON.stringify({ status: "error", message }));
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

          // --- List all action metadata (same as GET /actions)---
          if (action === "list_actions") {
            res.writeHead(200);
            res.end(JSON.stringify({ status: "success", ...getActionsInfo() }));
            return;
          }

          // --- ping ---
          if (action === "ping") {
            res.writeHead(200);
            res.end(JSON.stringify({ status: "success", message: "Cocos Editor OK" }));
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
                  message: `Property [${pathStr}] rejected by engine; check type (${dumpType}) or value`,
                  set_status: "failed",
                  reason: "engine_rejected",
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
                message: failed.length === 0 ? `Updated ${updated.length} properties` : `Updated ${updated.length} properties, ${failed.length} failed`,
                set_status: setStatus,
                updated,
                failed: failed.length ? failed : undefined,
              }));
            } catch (err: any) {
              res.writeHead(200);
              res.end(JSON.stringify({
                status: "error",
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
              const compName = String(componentName).trim();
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
              await Editor.Message.request("scene", "create-component", {
                uuid: nodeUuid,
                component: compName,
              });
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: `Component [${compName}] added` }));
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
              const tree = await Editor.Message.request("scene", "query-node-tree");
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", tree }));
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
              if (widgetIdx < 0) throw new Error("No cc.Widget on node");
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
              for (const [name, typ, val] of props) {
                const ok = await setOne(name, typ, val);
                if (!ok) allOk = false;
              }
              notifySceneNodeChanged(nodeUuid);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: allOk ? "Widget set to full stretch with margins" : "Widget partially set", set: props.length }));
            } catch (err: any) {
              sendErrorRes(res, `widget_set_full_stretch failed: ${err.message}`);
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
              await Editor.Message.request("scene", "open-scene", payload.uuid);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Scene opened" }));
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
                hint: "Use assetPath or assetIndex (0-based) when setting",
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
              if (!nodeUuid || !propPath) throw new Error("Missing uuid or path");
              let dumpValue: { uuid: string; __uuid__: string; [k: string]: any };
              if (assetRef !== null && ("__uuid__" in assetRef || "uuid" in assetRef)) {
                const uuid = parseAndValidateUuid(assetRef, "assetRef.uuid/__uuid__");
                dumpValue = { ...assetRef, uuid, __uuid__: uuid };
              } else if (assetUuidStr) {
                const uuid = parseAndValidateUuid(assetUuidStr, "assetUuid");
                dumpValue = { uuid, __uuid__: uuid };
              } else if (assetPathStr) {
                const uuid = await resolveAssetPathToUuid(assetPathStr);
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
                throw new Error("Provide one of assetRef, assetRefJson, assetUuid, assetPath, assetIndex");
              }
              if (propPath.toLowerCase().includes("spriteframe") && !dumpValue.__uuid__.includes("@")) {
                try {
                  const resolved = await resolveSpriteFrameUuid(dumpValue.__uuid__);
                  dumpValue = { uuid: resolved, __uuid__: resolved };
                } catch (e: any) {
                  res.writeHead(200);
                  res.end(JSON.stringify({
                    status: "error",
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
              // Resolve asset from assetPath/assetIndex when value omitted
              const assetHint = `For ${property} pass one of: 1) value as asset uuid string (from query_assets / query_property_asset_options); 2) assetIndex into options list; 3) assetPath such as assets/textures/x.png or db://assets/...`;
              const targetDumpType = explicitType || resolved.dumpType || "cc.Asset";
              if (value === undefined && (assetPathStr || assetIndexNum !== undefined)) {
                const treatAsAsset = resolved.isAsset || /spriteframe|sprite_frame|texture|image|prefab|clip|font|material|atlas/i.test(property);
                if (treatAsAsset) {
                  if (assetPathStr) {
                    try {
                      value = await resolveAssetPathToUuid(assetPathStr, { assetType: targetDumpType });
                    } catch (e: any) {
                      throw new Error(`assetPath could not resolve to uuid: "${assetPathStr}". ${e.message || ""}. ${assetHint}`);
                    }
                  } else {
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
              }
              if (value === undefined) throw new Error(`Missing value, valueJson, assetPath, or assetIndex. ${assetHint}`);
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
                message: `set_component_property failed: ${err.message}`,
                set_status: "failed",
                reason: /\u4e0d\u5b58\u5728|undefined|width|resource/.test(String(err.message)) ? "resource_not_found_or_invalid" : "engine_error",
              }));
            }
            return;
          }

          // --- Read project config ---
          if (action === "query_project_config") {
            try {
              const key = payload.key != null ? String(payload.key).trim() : "";
              if (!key) throw new Error("Missing key");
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
                message: entries.length > 1 ? `Project config updated (${entries.length}  keys)` : "Project config updated",
                paths: results,
              }));
            } catch (err: any) {
              sendErrorRes(res, `set_project_config failed: ${err.message}`);
            }
            return;
          }

          // --- Save scene (snapshot then save)---
          if (action === "save_project") {
            try {
              try {
                await Editor.Message.request("scene", "snapshot");
              } catch (_) {}
              let savePath: string | undefined = undefined;
              if (payload.path && typeof payload.path === "string") {
                const p = payload.path.trim();
                savePath = p.endsWith(".scene") ? p : p + ".scene";
              } else if (payload.name && typeof payload.name === "string") {
                const name = (payload.name as string).trim().replace(/\.scene$/i, "");
                savePath = `assets/scenes/${name}.scene`;
              }
              let result: string | undefined;
              if (savePath) {
                try {
                  result = await (Editor.Message.request as (...args: unknown[]) => Promise<string | undefined>)(
                    "scene", "save-scene", false, savePath
                  );
                } catch (_) {
                  result = await (Editor.Message.request as (...args: unknown[]) => Promise<string | undefined>)(
                    "scene", "save-scene", savePath
                  );
                }
                if (result === undefined) result = savePath;
              } else {
                result = await Editor.Message.request("scene", "save-scene") as string | undefined;
              }
              res.writeHead(200);
              res.end(JSON.stringify({
                status: "success",
                message: savePath != null ? `Scene saved to ${savePath}` : "Scene saved",
                path: result ?? savePath ?? undefined,
              }));
            } catch (err: any) {
              sendErrorRes(res, `save_project failed: ${err.message}`);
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
              const opts = { overwrite: !!payload.overwrite, rename: !!payload.rename };
              const result = await Editor.Message.request(
                "asset-db", "create-asset", path, content, opts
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
              const result = await Editor.Message.request("asset-db", "delete-asset", id);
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
              const result = await Editor.Message.request("asset-db", "copy-asset", src, dest, opts);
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
              const result = await Editor.Message.request("asset-db", "move-asset", src, dest, opts);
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
              const result = await Editor.Message.request("asset-db", "query-asset-info", id);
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
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", message: "Asset saved", asset: result }));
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
              const prefabUuid = payload.prefabUuid != null ? String(payload.prefabUuid).trim() : "";
              const parent = payload.parent != null ? String(payload.parent).trim() : undefined;
              if (!prefabUuid) throw new Error("Missing prefabUuid");
              
              const options: any = { 
                parent: parent || undefined,
                type: prefabUuid
              };
              
              const nodeUuid = await Editor.Message.request("scene", "create-node", options);
              
              try {
                  await Editor.Message.request("scene", "set-property", {
                    uuid: nodeUuid,
                    path: "prefab",
                    dump: { type: "cc.PrefabInfo", value: { __uuid__: prefabUuid } },
                    record: true
                  });
              } catch(e) { /* ignore if engine handled prefab */ }

              notifySceneNodeChanged(nodeUuid);
              res.writeHead(200);
              res.end(JSON.stringify({ status: "success", uuid: nodeUuid, message: "Prefab instantiated" }));
            } catch (err: any) {
              sendErrorRes(res, `instantiate_prefab failed: ${err.message}`);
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

          // --- Create prefab from node ---
          if (action === "create_prefab") {
            try {
              const nodeUuid = payload.uuid != null ? String(payload.uuid).trim() : "";
              const savePath = payload.path != null ? String(payload.path).trim() : "";
              
              if (!nodeUuid || !savePath) {
                throw new Error("Missing uuid or path");
              }

              let dbUrl = savePath.startsWith("db://") ? savePath : `db://${savePath.replace(/^assets\/?/, "assets/")}`;
              if (!dbUrl.endsWith(".prefab")) {
                dbUrl += ".prefab";
              }

              const assetInfo = await Editor.Message.request("scene", "create-prefab", nodeUuid, dbUrl);

              res.writeHead(200);
              res.end(JSON.stringify({ 
                status: "success", 
                message: `Prefab created: ${dbUrl}`,
                asset: assetInfo 
              }));
            } catch (err: any) {
              sendErrorRes(res, `create_prefab failed: ${err.message}`);
            }
            return;
          }

          sendErrorRes(res, `Unknown action: ${action}`, 404);
  } catch (e) {
    sendErrorRes(res, "Invalid JSON or request handling error", 400);
  }
}
