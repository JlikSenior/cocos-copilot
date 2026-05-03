"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getActionsInfo = getActionsInfo;
/** Metadata for all actions (MCP / client discovery, tool definitions). */
function getActionsInfo() {
    const port = process.env.CC_MCP_PORT || "18888";
    return {
        endpoint: `http://127.0.0.1:${port}/command`,
        protocol: `HTTP Command API: POST JSON { action: string, payload?: object } to this URL. GET /health for liveness; GET /actions returns the same metadata as the MCP tool catalog. MCP Streamable HTTP shares this port at http://127.0.0.1:${port}/mcp (override with env CC_MCP_PORT; default 18888). Each action maps to one MCP tool with the same name; tool arguments are the action payload fields. execute_action exists for legacy clients that send { action, payload } in one call.`,
        value_types: {
            uuid: "Cocos node or asset identifier: a standard or compact UUID string, or an object { __uuid__: string } (also accepts { uuid: string } in some payloads).",
            assetRef: "Serialized asset reference object containing __uuid__, e.g. { __uuid__: \"<uuid from query_assets>\" }.",
        },
        set_property_requirements: {
            resource_property: "For resource-backed properties (e.g. spriteFrame, prefab, animation clip), pass an asset reference, not an arbitrary scalar. See resource_value_formats.",
            path_format: "Node properties use dump keys (e.g. position, layer, scale). Component properties use __comps__.<index>.<name>, e.g. __comps__.0.contentSize. Keep dot notation; do not replace dots with slashes. Prefer paths from query_node_inspector.",
            resource_value_formats: "1) Object { __uuid__ } or { uuid } from query_assets / query_property_asset_options; 2) bare UUID string; 3) assetIndex (with set_component_property / set_asset_reference) from query_property_asset_options. SpriteFrame sub-assets: pass the correct uuid (often with @…) from query_assets; the bridge can still resolve texture uuid to SpriteFrame where needed.",
        },
        actions: [
            {
                name: "ping",
                description: "Verify that the Cocos Editor and this MCP bridge extension are reachable; returns editorVersion and bridgeVersion",
                payload_schema: {},
                example_request: { action: "ping" },
            },
            {
                name: "query_editor_context",
                description: "Read-only: project path/name/uuid, editor and bridge versions, scene dirty flag, scene root node uuid/name from query-node-tree, and current Hierarchy node selection (Editor.Selection)",
                payload_schema: {},
                example_request: { action: "query_editor_context" },
            },
            {
                name: "resolve_asset_location",
                description: "Read-only: given exactly one of uuid, db url, or project asset path, return uuid, db url, and filesystem path via asset-db (for lookups; do not use as a substitute for set_component_property values)",
                payload_schema: {
                    uuid: { type: "string", required: false, description: "Asset uuid (main or sub-asset with @)" },
                    url: { type: "string", required: false, description: "db://assets/... or project-relative path resolvable by query-uuid" },
                    path: { type: "string", required: false, description: "Same as url: assets/... or db://..." },
                },
                example_request: {
                    action: "resolve_asset_location",
                    payload: { uuid: "<asset-uuid>" },
                },
            },
            {
                name: "get_console_error_summary",
                description: "Return recent Console entries with type error only, as structured objects (message, time); optional stack when includeStack is true",
                payload_schema: {
                    limit: { type: "number", required: false, description: "Max errors to return from the tail; default 50, max 500" },
                    since: { type: "number", required: false, description: "Only errors with time greater than this ms timestamp" },
                    includeStack: { type: "boolean", required: false, description: "Include stack string per entry when true" },
                },
                example_request: { action: "get_console_error_summary", payload: { limit: 20 } },
            },
            {
                name: "create_node",
                description: "Create a new node in the active scene",
                payload_schema: {
                    name: { type: "string", required: false, description: "Display name; default AI_Node" },
                    parent: { type: "string", required: false, description: "Parent node UUID; omit to parent under the scene root" },
                },
                example_request: { action: "create_node", payload: { name: "MyNode", parent: undefined } },
            },
            {
                name: "delete_node",
                description: "Remove a node from the scene by UUID",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "UUID of the node to remove" },
                },
                example_request: { action: "delete_node", payload: { uuid: "<node-uuid>" } },
            },
            {
                name: "update_node",
                description: "Set a single property on a node or component using the engine-native path from query_node_inspector (node field or __comps__.<index>.<property>). For assets use { __uuid__: \"...\" } or a UUID string. Omit type when the bridge can infer it.",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Target node UUID" },
                    path: { type: "string", required: true, description: "Native path: node keys or __comps__.<i>.<name>; see set_property_requirements.path_format" },
                    type: { type: "string", required: false, description: "Optional Cocos dump type; inferred from value when omitted" },
                    value: { type: "any", required: true, description: "Scalar, vector, color, or asset as { __uuid__ } / UUID string; see resource_value_formats" },
                },
                example_request: { action: "update_node", payload: { uuid: "<uuid>", path: "__comps__.1.spriteFrame", value: { __uuid__: "<asset-uuid>" } } },
            },
            {
                name: "select_node",
                description: "Select one or more nodes so they appear in the Inspector",
                payload_schema: {
                    uuid: { type: "string | string[]", required: true, description: "Node UUID or list of UUIDs to select" },
                },
                example_request: { action: "select_node", payload: { uuid: "<node-uuid>" } },
            },
            {
                name: "update_node_properties",
                description: "Set multiple properties in one request; paths and value rules match update_node. Use asset references per path where needed.",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Target node UUID" },
                    properties: { type: "object", required: true, description: "Map of path → value. Resource paths expect { __uuid__ } or a UUID string; vectors and colors as objects or numeric components" },
                    types: { type: "object", required: false, description: "Optional map of path → Cocos dump type (e.g. cc.SpriteFrame)" },
                },
                example_request: { action: "update_node_properties", payload: { uuid: "<uuid>", properties: { "layer": 25, "__comps__.0.contentSize": { width: 360, height: 640 }, "__comps__.1.spriteFrame": { __uuid__: "<asset-uuid>" }, "__comps__.1.color": { r: 255, g: 255, b: 255, a: 255 } } } },
            },
            {
                name: "add_component",
                description: "Attach a component to a node. Engine: pass cc.* (e.g. cc.Sprite). Custom TS/JS: pass script asset uuid, project path (assets/.../Foo.ts or db://...), or a unique class/file basename matching Foo.ts / Foo.js under assets (bridge resolves to script uuid before create-component).",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Target node UUID" },
                    componentName: {
                        type: "string",
                        required: true,
                        description: "cc.* for built-ins; or script uuid; or assets/.../MyScript.ts; or unique MyScript matching a single MyScript.ts/.js (ambiguous basenames return an error listing paths)",
                    },
                },
                example_request: { action: "add_component", payload: { uuid: "<uuid>", componentName: "cc.Sprite" } },
            },
            {
                name: "query_node",
                description: "Resolve a node UUID by its display name in the current scene",
                payload_schema: {
                    name: { type: "string", required: true, description: "Hierarchy display name to search for" },
                },
                example_request: { action: "query_node", payload: { name: "Canvas" } },
            },
            {
                name: "query_tree",
                description: "Return the full node hierarchy of the active scene",
                payload_schema: {},
                example_request: { action: "query_tree" },
            },
            {
                name: "query_node_info",
                description: "Return the engine serialization dump for one node; use query_node_inspector for Inspector-aligned paths and writable fields",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Node UUID" },
                    inspector: { type: "boolean", required: false, description: "When true, include a compact inspector-style summary" },
                },
                example_request: { action: "query_node_info", payload: { uuid: "<uuid>" } },
            },
            {
                name: "query_node_inspector",
                description: "List every settable property for the node and its components (path, type, current value), aligned with the Inspector; pass each path to update_node to edit",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Node UUID" },
                    includeDump: { type: "boolean", required: false, description: "When true, attach the full engine dump as well" },
                },
                example_request: { action: "query_node_inspector", payload: { uuid: "<uuid>" } },
            },
            {
                name: "query_property_asset_options",
                description: "List assignable assets for a resource property (same choices as the Inspector picker); use a returned row index as assetIndex or the path when assigning",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Node UUID" },
                    component: { type: "number | string", required: false, description: "Component index (0-based) or type name; if omitted, the first matching property name wins" },
                    property: { type: "string", required: true, description: "Serialized property name, e.g. spriteFrame" },
                    limit: { type: "number", required: false, description: "Maximum rows to return; default 200" },
                },
                example_request: { action: "query_property_asset_options", payload: { uuid: "<node-uuid>", property: "spriteFrame" } },
            },
            {
                name: "save_project",
                description: "Save the active scene to disk (snapshot then persist). Uses an explicit path only—no Save-As dialog. Omit name and path to write db://assets/scenes/main.scene (automation default).",
                payload_schema: {
                    path: {
                        type: "string",
                        required: false,
                        description: "db://assets/... or assets/.../Foo.scene; .scene suffix added when missing. A bare filename is saved under assets/scenes/",
                    },
                    name: { type: "string", required: false, description: "Filename without extension; saved as assets/scenes/<name>.scene" },
                },
                example_request: { action: "save_project", payload: { name: "Level2" } },
            },
            {
                name: "get_console_logs",
                description: "Read log lines from the editor Console panel",
                payload_schema: {
                    limit: { type: "number", required: false, description: "Maximum entries; omit for all buffered lines" },
                    since: { type: "number", required: false, description: "Only entries with timestamp greater than this (milliseconds)" },
                    type: { type: "string", required: false, description: "Severity filter: log | info | warn | error" },
                },
                example_request: { action: "get_console_logs", payload: { limit: 100 } },
            },
            {
                name: "query_assets",
                description: "Search project assets by glob, file extension, and/or Cocos type; each hit includes UUID, db URL, and type",
                payload_schema: {
                    pattern: {
                        type: "string",
                        required: false,
                        description: "Glob such as db://assets/** or assets/**; when empty the bridge may broaden the search to list project assets",
                    },
                    extname: {
                        type: "string | string[]",
                        required: false,
                        description: "File extension filter, e.g. .png or [\".png\", \".jpg\"]",
                    },
                    ccType: {
                        type: "string | string[]",
                        required: false,
                        description: "Cocos asset type filter (engine class name or script UUID)",
                    },
                    limit: { type: "number", required: false, description: "Maximum number of results" },
                },
                example_request: {
                    action: "query_assets",
                    payload: { pattern: "assets/textures/**", extname: [".png", ".jpg"], limit: 50 },
                },
            },
            {
                name: "set_parent",
                description: "Reparent one or more nodes under a different parent",
                payload_schema: {
                    uuids: { type: "string | string[]", required: true, description: "Node UUID(s) to reparent" },
                    parent: { type: "string", required: true, description: "New parent node UUID" },
                    keepWorldTransform: { type: "boolean", required: false, description: "Preserve world position/rotation/scale after reparenting" },
                },
                example_request: { action: "set_parent", payload: { uuids: "<uuid>", parent: "<parent-uuid>" } },
            },
            {
                name: "set_node_order",
                description: "Set a node's sibling index under its parent (0 = first child)",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Node UUID to reorder" },
                    parent: { type: "string", required: false, description: "Parent UUID; inferred from the node when omitted" },
                    index: { type: "number", required: true, description: "Target sibling index (0-based)" },
                },
                example_request: { action: "set_node_order", payload: { uuid: "<node-uuid>", index: 0 } },
            },
            {
                name: "move_node_order",
                description: "Move a node among siblings by a signed step count (negative toward earlier siblings, positive toward later ones)",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Node UUID to move" },
                    parent: { type: "string", required: false, description: "Parent UUID; inferred from the node when omitted" },
                    offset: { type: "number", required: true, description: "Number of sibling positions to shift (non-zero integer)" },
                },
                example_request: { action: "move_node_order", payload: { uuid: "<node-uuid>", offset: -1 } },
            },
            {
                name: "widget_set_full_stretch",
                description: "Configure cc.Widget for full-rect stretch (all edges aligned, horizontal and vertical stretch, optional margins). The node must already have cc.Widget—add it with add_component first if missing",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Node UUID that owns cc.Widget" },
                    left: { type: "number", required: false, description: "Left margin in pixels; default 0" },
                    right: { type: "number", required: false, description: "Right margin in pixels; default 0" },
                    top: { type: "number", required: false, description: "Top margin in pixels; default 0" },
                    bottom: { type: "number", required: false, description: "Bottom margin in pixels; default 0" },
                },
                example_request: { action: "widget_set_full_stretch", payload: { uuid: "<node-uuid>", left: 0, right: 0, top: 0, bottom: 0 } },
            },
            {
                name: "duplicate_node",
                description: "Clone node subtree(s); response includes UUIDs of the new roots",
                payload_schema: {
                    uuids: { type: "string | string[]", required: true, description: "Root node UUID(s) to duplicate" },
                },
                example_request: { action: "duplicate_node", payload: { uuids: "<uuid>" } },
            },
            {
                name: "open_scene",
                description: "Open a .scene asset in the editor by its asset UUID",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "UUID of the scene asset (discover via query_assets on *.scene)" },
                },
                example_request: { action: "open_scene", payload: { uuid: "<scene-asset-uuid>" } },
            },
            {
                name: "query_scenes",
                description: "List scene assets (.scene) registered in the project",
                payload_schema: {
                    limit: { type: "number", required: false, description: "Maximum number of scenes to return" },
                },
                example_request: { action: "query_scenes", payload: {} },
            },
            {
                name: "set_asset_reference",
                description: "Assign a resource to a component property using assetRef ({ __uuid__ }), assetUuid, or assetIndex from query_property_asset_options (project file paths are not accepted)",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Target node UUID (see value_types.uuid)" },
                    path: { type: "string", required: true, description: "Bridge path: components/<i>/__value__/<name>, e.g. components/0/__value__/spriteFrame" },
                    assetUuid: { type: "string", required: false, description: "Bare asset UUID string" },
                    assetRef: { type: "object", required: false, description: "Reference object with __uuid__, e.g. { __uuid__: \"...\" }" },
                    assetRefJson: { type: "string", required: false, description: "JSON-encoded reference; parsed object must contain __uuid__" },
                    assetIndex: { type: "number", required: false, description: "0-based row from query_property_asset_options; path is required with this option" },
                },
                example_request: {
                    action: "set_asset_reference",
                    payload: { uuid: "<node-uuid>", path: "components/0/__value__/spriteFrame", assetUuid: "<spriteframe-asset-uuid>" },
                },
            },
            {
                name: "set_component_property",
                description: "Set a single component property by index or type name. For asset-backed fields use value (UUID or { __uuid__ }) or assetIndex from query_property_asset_options—do not pass project file paths. Add cc.Sprite before assigning sprite properties.",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Target node UUID (see value_types.uuid)" },
                    component: { type: "number | string", required: true, description: "Component index (0-based) or registered type name (e.g. cc.Sprite)" },
                    property: { type: "string", required: true, description: "Serialized property name, e.g. string, spriteFrame, color" },
                    value: { type: "any", required: false, description: "Literal value, UUID string, or { __uuid__ }; omit only when using assetIndex alone for a resource property" },
                    valueJson: { type: "string", required: false, description: "JSON-encoded value; embedded asset refs must use __uuid__" },
                    assetIndex: { type: "number", required: false, description: "0-based row from query_property_asset_options (resource properties when value is omitted)" },
                    type: { type: "string", required: false, description: "Optional Cocos dump type to pair with value, e.g. cc.SpriteFrame" },
                },
                example_request: {
                    action: "set_component_property",
                    payload: { uuid: "<node-uuid>", component: "cc.Sprite", property: "spriteFrame", value: { __uuid__: "<spriteframe-asset-uuid>" } },
                },
            },
            {
                name: "query_project_config",
                description: "Read a project settings package (e.g. engine, project, builder, packages)",
                payload_schema: {
                    key: { type: "string", required: true, description: "Settings package id (Editor.Project API key)" },
                    path: { type: "string", required: false, description: "Dot or slash path inside the package; omit to return the whole object" },
                },
                example_request: { action: "query_project_config", payload: { key: "engine" } },
            },
            {
                name: "set_project_config",
                description: "Write a project setting value at package key and path",
                payload_schema: {
                    key: { type: "string", required: true, description: "Settings package id" },
                    path: { type: "string", required: true, description: "Target path; nested objects in value are flattened to multiple leaf writes" },
                    value: { type: "any", required: true, description: "New value: scalar or object (object values expand to child paths)" },
                },
                example_request: { action: "set_project_config", payload: { key: "project", path: "general.designResolution", value: { width: 360, height: 640, fitWidth: false, fitHeight: true } } },
            },
            {
                name: "clear_scene",
                description: "Delete every child of the scene root node (the root itself remains)",
                payload_schema: {},
                example_request: { action: "clear_scene" },
            },
            {
                name: "clear_selection",
                description: "Clear the editor selection (nodes and related objects)",
                payload_schema: {},
                example_request: { action: "clear_selection" },
            },
            {
                name: "clear_console",
                description: "Clear the editor Console panel output",
                payload_schema: {
                    regex: { type: "string", required: false, description: "When set, only lines matching this regex are cleared" },
                },
                example_request: { action: "clear_console" },
            },
            {
                name: "clear_console_logs",
                description: "Alias of clear_console",
                payload_schema: {},
                example_request: { action: "clear_console_logs" },
            },
            {
                name: "refresh_assets",
                description: "Refresh the asset database for a folder or the entire library",
                payload_schema: {
                    path: { type: "string", required: false, description: "Folder or asset URL to refresh; omit for a full-library refresh" },
                },
                example_request: { action: "refresh_assets", payload: { path: "assets" } },
            },
            {
                name: "reimport_asset",
                description: "Force the importer to run again for an asset",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Asset UUID" },
                },
                example_request: { action: "reimport_asset", payload: { uuid: "<asset-uuid>" } },
            },
            {
                name: "create_asset",
                description: "Create a new file under the project assets tree",
                payload_schema: {
                    path: {
                        type: "string",
                        required: true,
                        description: "Destination: assets/..., db://assets/..., or relative under assets/ (normalized to db:// for the editor API)",
                    },
                    content: {
                        type: "string",
                        required: true,
                        description: "Initial file body as UTF-8 text",
                    },
                    overwrite: { type: "boolean", required: false, description: "Replace the file when it already exists" },
                    rename: { type: "boolean", required: false, description: "Pick a non-conflicting name automatically" },
                },
                example_request: { action: "create_asset", payload: { path: "assets/config.json", content: "{}" } },
            },
            {
                name: "delete_asset",
                description: "Remove an asset from the project by UUID or path",
                payload_schema: {
                    uuid: {
                        type: "string",
                        required: false,
                        description: "Asset UUID (provide uuid or path; uuid takes precedence if both are set)",
                    },
                    path: {
                        type: "string",
                        required: false,
                        description: "Project-relative asset path when uuid is not used",
                    },
                },
                example_request: {
                    action: "delete_asset",
                    payload: { path: "assets/old/config.json" },
                },
            },
            {
                name: "copy_asset",
                description: "Duplicate an asset to another location",
                payload_schema: {
                    src: {
                        type: "string",
                        required: true,
                        description: "Source UUID or project-relative path",
                    },
                    dest: {
                        type: "string",
                        required: true,
                        description: "Destination path relative to the project root",
                    },
                    overwrite: { type: "boolean", required: false, description: "Replace destination when it exists" },
                    rename: { type: "boolean", required: false, description: "Pick a non-conflicting destination name" },
                },
                example_request: { action: "copy_asset", payload: { src: "assets/a.png", dest: "assets/b.png" } },
            },
            {
                name: "move_asset",
                description: "Move or rename an asset within the project",
                payload_schema: {
                    src: {
                        type: "string",
                        required: true,
                        description: "Source UUID or project-relative path",
                    },
                    dest: {
                        type: "string",
                        required: true,
                        description: "Target path relative to the project root",
                    },
                    overwrite: { type: "boolean", required: false, description: "Replace destination when it exists" },
                    rename: { type: "boolean", required: false, description: "Pick a non-conflicting destination name" },
                },
                example_request: { action: "move_asset", payload: { src: "assets/old.json", dest: "assets/new.json" } },
            },
            {
                name: "query_asset_info",
                description: "Return metadata for one asset",
                payload_schema: {
                    uuid: {
                        type: "string",
                        required: false,
                        description: "Asset UUID (uuid or path required; uuid wins if both)",
                    },
                    path: {
                        type: "string",
                        required: false,
                        description: "Project-relative path when uuid is omitted",
                    },
                },
                example_request: {
                    action: "query_asset_info",
                    payload: { path: "assets/data/config.json" },
                },
            },
            {
                name: "open_asset",
                description: "Open an asset in the appropriate editor inspector",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Asset UUID" },
                },
                example_request: { action: "open_asset", payload: { uuid: "<asset-uuid>" } },
            },
            {
                name: "save_asset",
                description: "Overwrite an asset file on disk with new text content. On success, .prefab/.scene targets may include serialization_warning: hand-written JSON risks MissingScript for custom scripts—prefer add_component and property tools or Creator.",
                payload_schema: {
                    uuid: {
                        type: "string",
                        required: false,
                        description: "Asset UUID (uuid or path required; uuid wins if both)",
                    },
                    path: {
                        type: "string",
                        required: false,
                        description: "Project-relative path when uuid is omitted",
                    },
                    content: {
                        type: "string",
                        required: true,
                        description: "Full replacement file body",
                    },
                },
                example_request: {
                    action: "save_asset",
                    payload: { path: "assets/data/config.json", content: "{ \"debug\": true }" },
                },
            },
            {
                name: "clear_asset",
                description: "Truncate or replace an asset file body without deleting the asset entry",
                payload_schema: {
                    uuid: {
                        type: "string",
                        required: false,
                        description: "Asset UUID (uuid or path required; uuid wins if both)",
                    },
                    path: {
                        type: "string",
                        required: false,
                        description: "Project-relative path when uuid is omitted",
                    },
                    content: {
                        type: "string",
                        required: false,
                        description: "Optional replacement text after clear; defaults to empty string",
                    },
                },
                example_request: {
                    action: "clear_asset",
                    payload: { path: "assets/data/config.json", content: "{}" },
                },
            },
            {
                name: "query_asset_dependencies",
                description: "List assets this asset depends on",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Asset UUID or project-relative path" },
                    type: { type: "string", required: false, description: "Dependency kind: asset | script | all" },
                },
                example_request: { action: "query_asset_dependencies", payload: { uuid: "<asset-uuid>" } },
            },
            {
                name: "query_asset_users",
                description: "List assets that reference the given asset",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Asset UUID or project-relative path" },
                    type: { type: "string", required: false, description: "Reference kind: asset | script | all" },
                },
                example_request: { action: "query_asset_users", payload: { uuid: "<asset-uuid>" } },
            },
            {
                name: "undo",
                description: "Undo the most recent editor undoable action",
                payload_schema: {},
                example_request: { action: "undo" },
            },
            {
                name: "redo",
                description: "Redo the last undone editor action",
                payload_schema: {},
                example_request: { action: "redo" },
            },
            {
                name: "instantiate_prefab",
                description: "Create a scene instance from a .prefab asset. Supply prefabUuid or prefabPath (alias assetPath). The bridge tries compatible editor create-node payloads.",
                payload_schema: {
                    prefabUuid: { type: "string", required: false, description: "UUID of the .prefab asset from query_assets" },
                    prefabPath: { type: "string", required: false, description: "Project path such as assets/prefabs/Hero.prefab" },
                    assetPath: { type: "string", required: false, description: "Same as prefabPath" },
                    parent: { type: "string", required: false, description: "Parent node UUID; omit to parent under the scene root" },
                    name: { type: "string", required: false, description: "Optional new name for the instantiated root node" },
                    position: {
                        type: "object",
                        required: false,
                        description: "Optional { x, y, z? } applied to the new root after creation",
                    },
                },
                example_request: { action: "instantiate_prefab", payload: { prefabPath: "assets/prefabs/Hero.prefab", parent: "<parent-uuid>" } },
            },
            {
                name: "build_project",
                description: "Start a Cocos Creator build for the open project",
                payload_schema: {
                    platform: { type: "string", required: false, description: "Build template name; default web-mobile" }
                },
                example_request: { action: "build_project", payload: { platform: "web-mobile" } }
            },
            {
                name: "create_prefab",
                description: "Serialize a scene node subtree to a new .prefab under assets/ (db:// URL). Refreshes the destination folder in the asset database; call save_project to persist the scene.",
                payload_schema: {
                    uuid: { type: "string", required: false, description: "Root node UUID to export (or use nodeUuid)" },
                    nodeUuid: { type: "string", required: false, description: "Alias of uuid" },
                    path: {
                        type: "string",
                        required: true,
                        description: "Output path such as assets/prefabs/Name.prefab or db://assets/...; .prefab suffix added when missing",
                    },
                },
                example_request: { action: "create_prefab", payload: { uuid: "<node-uuid>", path: "assets/prefabs/MyNode.prefab" } },
            },
            {
                name: "create_sprite_frame_animation",
                description: "Author a 2D flip-book AnimationClip (.anim) that animates cc.Sprite.spriteFrame. Writes serialized clip JSON under assets/ and can assign cc.Animation.defaultClip on a target node. The Sprite must live on the same node as cc.Animation or on a child named by spriteNodePath.",
                payload_schema: {
                    frames: {
                        type: "array",
                        required: true,
                        description: "Ordered frames: project paths to textures or SpriteFrame assets, or SpriteFrame UUIDs; images resolve to SpriteFrame sub-assets",
                    },
                    path: {
                        type: "string",
                        required: true,
                        description: "Output clip path, e.g. assets/animations/run.anim",
                    },
                    fps: { type: "number", required: false, description: "Playback rate in frames per second; default 12" },
                    wrapMode: {
                        type: "string",
                        required: false,
                        description: "Clip wrap mode: loop | normal; default loop",
                    },
                    clipName: { type: "string", required: false, description: "Clip display name; defaults to the file name stem" },
                    spriteNodePath: {
                        type: "string",
                        required: false,
                        description: "Child path from the Animation host when cc.Sprite is not on the same node (e.g. Icon)",
                    },
                    spriteChildPath: { type: "string", required: false, description: "Alias of spriteNodePath" },
                    nodeUuid: {
                        type: "string",
                        required: false,
                        description: "Scene node that owns or will receive cc.Animation; when set, defaultClip points to the new clip",
                    },
                    uuid: {
                        type: "string",
                        required: false,
                        description: "Alias of nodeUuid for wiring",
                    },
                    playOnLoad: {
                        type: "boolean",
                        required: false,
                        description: "When wiring Animation, also set playOnLoad (default true)",
                    },
                    overwrite: { type: "boolean", required: false, description: "Replace an existing file at path" },
                    rename: { type: "boolean", required: false, description: "Pick a non-conflicting output name" },
                },
                example_request: {
                    action: "create_sprite_frame_animation",
                    payload: {
                        frames: ["assets/textures/hero_01.png", "assets/textures/hero_02.png"],
                        path: "assets/animations/hero_run.anim",
                        fps: 12,
                        nodeUuid: "<node-with-sprite>",
                    },
                },
            },
        ],
    };
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYWN0aW9ucy1zY2hlbWEuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvYWN0aW9ucy1zY2hlbWEudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFDQSx3Q0EwcUJDO0FBM3FCRCwyRUFBMkU7QUFDM0UsU0FBZ0IsY0FBYztJQWlCNUIsTUFBTSxJQUFJLEdBQUcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxXQUFXLElBQUksT0FBTyxDQUFDO0lBQ2hELE9BQU87UUFDTCxRQUFRLEVBQUUsb0JBQW9CLElBQUksVUFBVTtRQUM1QyxRQUFRLEVBQ04sb09BQW9PLElBQUksNk9BQTZPO1FBQ3ZkLFdBQVcsRUFBRTtZQUNYLElBQUksRUFDRix3SkFBd0o7WUFDMUosUUFBUSxFQUNOLHlHQUF5RztTQUM1RztRQUNELHlCQUF5QixFQUFFO1lBQ3pCLGlCQUFpQixFQUNmLDBKQUEwSjtZQUM1SixXQUFXLEVBQ1QsNE9BQTRPO1lBQzlPLHNCQUFzQixFQUNwQix3V0FBd1c7U0FDM1c7UUFDRCxPQUFPLEVBQUU7WUFDUDtnQkFDRSxJQUFJLEVBQUUsTUFBTTtnQkFDWixXQUFXLEVBQ1QsbUhBQW1IO2dCQUNySCxjQUFjLEVBQUUsRUFBRTtnQkFDbEIsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLE1BQU0sRUFBRTthQUNwQztZQUNEO2dCQUNFLElBQUksRUFBRSxzQkFBc0I7Z0JBQzVCLFdBQVcsRUFDVCwwTEFBMEw7Z0JBQzVMLGNBQWMsRUFBRSxFQUFFO2dCQUNsQixlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsc0JBQXNCLEVBQUU7YUFDcEQ7WUFDRDtnQkFDRSxJQUFJLEVBQUUsd0JBQXdCO2dCQUM5QixXQUFXLEVBQ1Qsd01BQXdNO2dCQUMxTSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx1Q0FBdUMsRUFBRTtvQkFDL0YsR0FBRyxFQUFFLEVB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QUFFLFdBQVcsRUFBRSxvQ0FBb0MsRUFBRTtpQkFDaEc7Z0JBQ0QsZUFBZSxFQUFFO29CQUNmLE1BQU0sRUFBRSwrQkFBK0I7b0JBQ3ZDLE9BQU8sRUFBRTt3QkFDUCxNQUFNLEVBQUUsQ0FBQyw2QkFBNkIsRUFBRSw2QkFBNkIsQ0FBQzt3QkFDdEUsSUFBSSxFQUFFLGlDQUFpQzt3QkFDdkMsR0FBRyxFQUFFLEVBQUU7d0JBQ1AsUUFBUSxFQUFFLG9CQUFvQjtxQkFDL0I7aUJBQ0Y7YUFDRjtTQUNGO0tBQ0YsQ0FBQztBQUNKLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKiogTWV0YWRhdGEgZm9yIGFsbCBhY3Rpb25zIChNQ1AgLyBjbGllbnQgZGlzY292ZXJ5LCB0b29sIGRlZmluaXRpb25zKS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBnZXRBY3Rpb25zSW5mbygpOiB7XG4gIGVuZHBvaW50OiBzdHJpbmc7XG4gIHByb3RvY29sOiBzdHJpbmc7XG4gIHZhbHVlX3R5cGVzPzogUmVjb3JkPHN0cmluZywgc3RyaW5nPjtcbiAgLyoqIE5vdGVzIGZvciBzZXQtcHJvcGVydHksIGVzcGVjaWFsbHkgcmVzb3VyY2UtdHlwZSBmaWVsZHMgKi9cbiAgc2V0X3Byb3BlcnR5X3JlcXVpcmVtZW50cz86IHtcbiAgICByZXNvdXJjZV9wcm9wZXJ0eTogc3RyaW5nO1xuICAgIHBhdGhfZm9ybWF0OiBzdHJpbmc7XG4gICAgcmVzb3VyY2VfdmFsdWVfZm9ybWF0czogc3RyaW5nO1xuICB9O1xuICBhY3Rpb25zOiBBcnJheTx7XG4gICAgbmFtZTogc3RyaW5nO1xuICAgIGRlc2NyaXB0aW9uOiBzdHJpbmc7XG4gICAgcGF5bG9hZF9zY2hlbWE6IFJlY29yZDxzdHJpbmcsIHsgdHlwZTogc3RyaW5nOyByZXF1aXJlZD86IGJvb2xlYW47IGRlc2NyaXB0aW9uOiBzdHJpbmcgfT47XG4gICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogc3RyaW5nOyBwYXlsb2FkPzogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfTtcbiAgfT47XG59IHtcbiAgY29uc3QgcG9ydCA9IHByb2Nlc3MuZW52LkNDX01DUF9QT1JUIHx8IFwiMTg4ODhcIjtcbiAgcmV0dXJuIHtcbiAgICBlbmRwb2ludDogYGh0dHA6Ly8xMjcuMC4wLjE6JHtwb3J0fS9jb21tYW5kYCxcbiAgICBwcm90b2NvbDpcbiAgICAgIGBIVFRQIENvbW1hbmQgQVBJOiBQT1NUIEpTT04geyBhY3Rpb246IHN0cmluZywgcGF5bG9hZD86IG9iamVjdCB9IHRvIHRoaXMgVVJMLiBHRVQgL2hlYWx0aCBmb3IgbGl2ZW5lc3M7IEdFVCAvYWN0aW9ucyByZXR1cm5zIHRoZSBzYW1lIG1ldGFkYXRhIGFzIHRoZSBNQ1AgdG9vbCBjYXRhbG9nLiBNQ1AgU3RyZWFtYWJsZSBIVFRQIHNoYXJlcyB0aGlzIHBvcnQgYXQgaHR0cDovLzEyNy4wLjAuMToke3BvcnR9L21jcCAob3ZlcnJpZGUgd2l0aCBlbnYgQ0NfTUNQX1BPUlQ7IGRlZmF1bHQgMTg4ODgpLiBFYWNoIGFjdGlvbiBtYXBzIHRvIG9uZSBNQ1AgdG9vbCB3aXRoIHRoZSBzYW1lIG5hbWU7IHRvb2wgYXJndW1lbnRzIGFyZSB0aGUgYWN0aW9uIHBheWxvYWQgZmllbGRzLiBleGVjdXRlX2FjdGlvbiBleGlzdHMgZm9yIGxlZ2FjeSBjbGllbnRzIHRoYXQgc2VuZCB7IGFjdGlvbiwgcGF5bG9hZCB9IGluIG9uZSBjYWxsLmAsXG4gICAgdmFsdWVfdHlwZXM6IHtcbiAgICAgIHV1aWQ6XG4gICAgICAgIFwiQ29jb3Mgbm9kZSBvciBhc3NldCBpZGVudGlmaWVyOiBhIHN0YW5kYXJkIG9yIGNvbXBhY3QgVVVJRCBzdHJpbmcsIG9yIGFuIG9iamVjdCB7IF9fdXVpZF9fOiBzdHJpbmcgfSAoYWxzbyBhY2NlcHRzIHsgdXVpZDogc3RyaW5nIH0gaW4gc29tZSBwYXlsb2FkcykuXCIsXG4gICAgICBhc3NldFJlZjpcbiAgICAgICAgXCJTZXJpYWxpemVkIGFzc2V0IHJlZmVyZW5jZSBvYmplY3QgY29udGFpbmluZyBfX3V1aWRfXywgZS5nLiB7IF9fdXVpZF9fOiBcXFwiPHV1aWQgZnJvbSBxdWVyeV9hc3NldHM+XFxcIiB9LlwiLFxuICAgIH0sXG4gICAgc2V0X3Byb3BlcnR5X3JlcXVpcmVtZW50czoge1xuICAgICAgcmVzb3VyY2VfcHJvcGVydHk6XG4gICAgICAgIFwiRm9yIHJlc291cmNlLWJhY2tlZCBwcm9wZXJ0aWVzIChlLmcuIHNwcml0ZUZyYW1lLCBwcmVmYWIsIGFuaW1hdGlvbiBjbGlwKSwgcGFzcyBhbiBhc3NldCByZWZlcmVuY2UsIG5vdCBhbiBhcmJpdHJhcnkgc2NhbGFyLiBTZWUgcmVzb3VyY2VfdmFsdWVfZm9ybWF0cy5cIixcbiAgICAgIHBhdGhfZm9ybWF0OlxuICAgICAgICBcIk5vZGUgcHJvcGVydGllcyB1c2UgZHVtcCBrZXlzIChlLmcuIHBvc2l0aW9uLCBsYXllciwgc2NhbGUpLiBDb21wb25lbnQgcHJvcGVydGllcyB1c2UgX19jb21wc19fLjxpbmRleD4uPG5hbWU+LCBlLmcuIF9fY29tcHNfXy4wLmNvbnRlbnRTaXplLiBLZWVwIGRvdCBub3RhdGlvbjsgZG8gbm90IHJlcGxhY2UgZG90cyB3aXRoIHNsYXNoZXMuIFByZWZlciBwYXRocyBmcm9tIHF1ZXJ5X25vZGVfaW5zcGVjdG9yLlwiLFxuICAgICAgcmVzb3VyY2VfdmFsdWVfZm9ybWF0czpcbiAgICAgICAgXCIxKSBPYmplY3QgeyBfX3V1aWRfXyB9IG9yIHsgdXVpZCB9IGZyb20gcXVlcnlfYXNzZXRzIC8gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9uczsgMikgYmFyZSBVVUlEIHN0cmluZzsgMykgYXNzZXRJbmRleCAod2l0aCBzZXRfY29tcG9uZW50X3Byb3BlcnR5IC8gc2V0X2Fzc2V0X3JlZmVyZW5jZSkgZnJvbSBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zLiBTcHJpdGVGcmFtZSBzdWItYXNzZXRzOiBwYXNzIHRoZSBjb3JyZWN0IHV1aWQgKG9mdGVuIHdpdGggQOKApikgZnJvbSBxdWVyeV9hc3NldHM7IHRoZSBicmlkZ2UgY2FuIHN0aWxsIHJlc29sdmUgdGV4dHVyZSB1dWlkIHRvIFNwcml0ZUZyYW1lIHdoZXJlIG5lZWRlZC5cIixcbiAgICB9LFxuICAgIGFjdGlvbnM6IFtcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJwaW5nXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiVmVyaWZ5IHRoYXQgdGhlIENvY29zIEVkaXRvciBhbmQgdGhpcyBNQ1AgYnJpZGdlIGV4dGVuc2lvbiBhcmUgcmVhY2hhYmxlOyByZXR1cm5zIGVkaXRvclZlcnNpb24gYW5kIGJyaWRnZVZlcnNpb25cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHt9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInBpbmdcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9lZGl0b3JfY29udGV4dFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJlYWQtb25seTogcHJvamVjdCBwYXRoL25hbWUvdXVpZCwgZWRpdG9yIGFuZCBicmlkZ2UgdmVyc2lvbnMsIHNjZW5lIGRpcnR5IGZsYWcsIHNjZW5lIHJvb3Qgbm9kZSB1dWlkL25hbWUgZnJvbSBxdWVyeS1ub2RlLXRyZWUsIGFuZCBjdXJyZW50IEhpZXJhcmNoeSBub2RlIHNlbGVjdGlvbiAoRWRpdG9yLlNlbGVjdGlvbilcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHt9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X2VkaXRvcl9jb250ZXh0XCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicmVzb2x2ZV9hc3NldF9sb2NhdGlvblwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJlYWQtb25seTogZ2l2ZW4gZXhhY3RseSBvbmUgb2YgdXVpZCwgZGIgdXJsLCBvciBwcm9qZWN0IGFzc2V0IHBhdGgsIHJldHVybiB1dWlkLCBkYiB1cmwsIGFuZCBmaWxlc3lzdGVtIHBhdGggdmlhIGFzc2V0LWRiIChmb3IgbG9va3VwczsgZG8gbm90IHVzZSBhcyBhIHN1YnN0aXR1dGUgZm9yIHNldF9jb21wb25lbnRfcHJvcGVydHkgdmFsdWVzKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJBc3NldCB1dWlkIChtYWluIG9yIHN1Yi1hc3NldCB3aXRoIEApXCIgfSxcbiAgICAgICAgICB1cmw6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJkYjovL2Fzc2V0cy8uLi4gb3IgcHJvamVjdC1yZWxhdGl2ZSBwYXRoIHJlc29sdmFibGUgYnkgcXVlcnktdXVpZFwiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlNhbWUgYXMgdXJsOiBhc3NldHMvLi4uIG9yIGRiOi8vLi4uXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInJlc29sdmVfYXNzZXRfbG9jYXRpb25cIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHV1aWQ6IFwiPGFzc2V0LXV1aWQ+XCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiZ2V0X2NvbnNvbGVfZXJyb3Jfc3VtbWFyeVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJldHVybiByZWNlbnQgQ29uc29sZSBlbnRyaWVzIHdpdGggdHlwZSBlcnJvciBvbmx5LCBhcyBzdHJ1Y3R1cmVkIG9iamVjdHMgKG1lc3NhZ2UsIHRpbWUpOyBvcHRpb25hbCBzdGFjayB3aGVuIGluY2x1ZGVTdGFjayBpcyB0cnVlXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgbGltaXQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJNYXggZXJyb3JzIHRvIHJldHVybiBmcm9tIHRoZSB0YWlsOyBkZWZhdWx0IDUwLCBtYXggNTAwXCIgfSxcbiAgICAgICAgICBzaW5jZTogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9ubHkgZXJyb3JzIHdpdGggdGltZSBncmVhdGVyIHRoYW4gdGhpcyBtcyB0aW1lc3RhbXBcIiB9LFxuICAgICAgICAgIGluY2x1ZGVTdGFjazogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJJbmNsdWRlIHN0YWNrIHN0cmluZyBwZXIgZW50cnkgd2hlbiB0cnVlXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJnZXRfY29uc29sZV9lcnJvcl9zdW1tYXJ5XCIsIHBheWxvYWQ6IHsgbGltaXQ6IDIwIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY3JlYXRlX25vZGVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQ3JlYXRlIGEgbmV3IG5vZGUgaW4gdGhlIGFjdGl2ZSBzY2VuZVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIG5hbWU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJEaXNwbGF5IG5hbWU7IGRlZmF1bHQgQUlfTm9kZVwiIH0sXG4gICAgICAgICAgcGFyZW50OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGFyZW50IG5vZGUgVVVJRDsgb21pdCB0byBwYXJlbnQgdW5kZXIgdGhlIHNjZW5lIHJvb3RcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImNyZWF0ZV9ub2RlXCIsIHBheWxvYWQ6IHsgbmFtZTogXCJNeU5vZGVcIiwgcGFyZW50OiB1bmRlZmluZWQgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJkZWxldGVfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZW1vdmUgYSBub2RlIGZyb20gdGhlIHNjZW5lIGJ5IFVVSURcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJVVUlEIG9mIHRoZSBub2RlIHRvIHJlbW92ZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiZGVsZXRlX25vZGVcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJ1cGRhdGVfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlNldCBhIHNpbmdsZSBwcm9wZXJ0eSBvbiBhIG5vZGUgb3IgY29tcG9uZW50IHVzaW5nIHRoZSBlbmdpbmUtbmF0aXZlIHBhdGggZnJvbSBxdWVyeV9ub2RlX2luc3BlY3RvciAobm9kZSBmaWVsZCBvciBfX2NvbXBzX18uPGluZGV4Pi48cHJvcGVydHk+KS4gRm9yIGFzc2V0cyB1c2UgeyBfX3V1aWRfXzogXFxcIi4uLlxcXCIgfSBvciBhIFVVSUQgc3RyaW5nLiBPbWl0IHR5cGUgd2hlbiB0aGUgYnJpZGdlIGNhbiBpbmZlciBpdC5cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJUYXJnZXQgbm9kZSBVVUlEXCIgfSxcbiAgICAgICAgICBwYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOYXRpdmUgcGF0aDogbm9kZSBrZXlzIG9yIF9fY29tcHNfXy48aT4uPG5hbWU+OyBzZWUgc2V0X3Byb3BlcnR5X3JlcXVpcmVtZW50cy5wYXRoX2Zvcm1hdFwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIENvY29zIGR1bXAgdHlwZTsgaW5mZXJyZWQgZnJvbSB2YWx1ZSB3aGVuIG9taXR0ZWRcIiB9LFxuICAgICAgICAgIHZhbHVlOiB7IHR5cGU6IFwiYW55XCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJTY2FsYXIsIHZlY3RvciwgY29sb3IsIG9yIGFzc2V0IGFzIHsgX191dWlkX18gfSAvIFVVSUQgc3RyaW5nOyBzZWUgcmVzb3VyY2VfdmFsdWVfZm9ybWF0c1wiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwidXBkYXRlX25vZGVcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjx1dWlkPlwiLCBwYXRoOiBcIl9fY29tcHNfXy4xLnNwcml0ZUZyYW1lXCIsIHZhbHVlOiB7IF9fdXVpZF9fOiBcIjxhc3NldC11dWlkPlwiIH0gfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZWxlY3Rfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJTZWxlY3Qgb25lIG9yIG1vcmUgbm9kZXMgc28gdGhleSBhcHBlYXIgaW4gdGhlIEluc3BlY3RvclwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmcgfCBzdHJpbmdbXVwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTm9kZSBVVUlEIG9yIGxpc3Qgb2YgVVVJRHMgdG8gc2VsZWN0XCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJzZWxlY3Rfbm9kZVwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInVwZGF0ZV9ub2RlX3Byb3BlcnRpZXNcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJTZXQgbXVsdGlwbGUgcHJvcGVydGllcyBpbiBvbmUgcmVxdWVzdDsgcGF0aHMgYW5kIHZhbHVlIHJ1bGVzIG1hdGNoIHVwZGF0ZV9ub2RlLiBVc2UgYXNzZXQgcmVmZXJlbmNlcyBwZXIgcGF0aCB3aGVyZSBuZWVkZWQuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IG5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgcHJvcGVydGllczogeyB0eXBlOiBcIm9iamVjdFwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTWFwIG9mIHBhdGgg4oaSIHZhbHVlLiBSZXNvdXJjZSBwYXRocyBleHBlY3QgeyBfX3V1aWRfXyB9IG9yIGEgVVVJRCBzdHJpbmc7IHZlY3RvcnMgYW5kIGNvbG9ycyBhcyBvYmplY3RzIG9yIG51bWVyaWMgY29tcG9uZW50c1wiIH0sXG4gICAgICAgICAgdHlwZXM6IHsgdHlwZTogXCJvYmplY3RcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCBtYXAgb2YgcGF0aCDihpIgQ29jb3MgZHVtcCB0eXBlIChlLmcuIGNjLlNwcml0ZUZyYW1lKVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwidXBkYXRlX25vZGVfcHJvcGVydGllc1wiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPHV1aWQ+XCIsIHByb3BlcnRpZXM6IHsgXCJsYXllclwiOiAyNSwgXCJfX2NvbXBzX18uMC5jb250ZW50U2l6ZVwiOiB7IHdpZHRoOiAzNjAsIGhlaWdodDogNjQwIH0sIFwiX19jb21wc19fLjEuc3ByaXRlRnJhbWVcIjogeyBfX3V1aWRfXzogXCI8YXNzZXQtdXVpZD5cIiB9LCBcIl9fY29tcHNfXy4xLmNvbG9yXCI6IHsgcjogMjU1LCBnOiAyNTUsIGI6IDI1NSwgYTogMjU1IH0gfSB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImFkZF9jb21wb25lbnRcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJBdHRhY2ggYSBjb21wb25lbnQgdG8gYSBub2RlLiBFbmdpbmU6IHBhc3MgY2MuKiAoZS5nLiBjYy5TcHJpdGUpLiBDdXN0b20gVFMvSlM6IHBhc3Mgc2NyaXB0IGFzc2V0IHV1aWQsIHByb2plY3QgcGF0aCAoYXNzZXRzLy4uLi9Gb28udHMgb3IgZGI6Ly8uLi4pLCBvciBhIHVuaXF1ZSBjbGFzcy9maWxlIGJhc2VuYW1lIG1hdGNoaW5nIEZvby50cyAvIEZvby5qcyB1bmRlciBhc3NldHMgKGJyaWRnZSByZXNvbHZlcyB0byBzY3JpcHQgdXVpZCBiZWZvcmUgY3JlYXRlLWNvbXBvbmVudCkuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IG5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgY29tcG9uZW50TmFtZToge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgICAgIFwiY2MuKiBmb3IgYnVpbHQtaW5zOyBvciBzY3JpcHQgdXVpZDsgb3IgYXNzZXRzLy4uLi9NeVNjcmlwdC50czsgb3IgdW5pcXVlIE15U2NyaXB0IG1hdGNoaW5nIGEgc2luZ2xlIE15U2NyaXB0LnRzLy5qcyAoYW1iaWd1b3VzIGJhc2VuYW1lcyByZXR1cm4gYW4gZXJyb3IgbGlzdGluZyBwYXRocylcIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImFkZF9jb21wb25lbnRcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjx1dWlkPlwiLCBjb21wb25lbnROYW1lOiBcImNjLlNwcml0ZVwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZXNvbHZlIGEgbm9kZSBVVUlEIGJ5IGl0cyBkaXNwbGF5IG5hbWUgaW4gdGhlIGN1cnJlbnQgc2NlbmVcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBuYW1lOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJIaWVyYXJjaHkgZGlzcGxheSBuYW1lIHRvIHNlYXJjaCBmb3JcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X25vZGVcIiwgcGF5bG9hZDogeyBuYW1lOiBcIkNhbnZhc1wiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfdHJlZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZXR1cm4gdGhlIGZ1bGwgbm9kZSBoaWVyYXJjaHkgb2YgdGhlIGFjdGl2ZSBzY2VuZVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfdHJlZVwiIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X25vZGVfaW5mb1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZXR1cm4gdGhlIGVuZ2luZSBzZXJpYWxpemF0aW9uIGR1bXAgZm9yIG9uZSBub2RlOyB1c2UgcXVlcnlfbm9kZV9pbnNwZWN0b3IgZm9yIEluc3BlY3Rvci1hbGlnbmVkIHBhdGhzIGFuZCB3cml0YWJsZSBmaWVsZHNcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSURcIiB9LFxuICAgICAgICAgIGluc3BlY3RvcjogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJXaGVuIHRydWUsIGluY2x1ZGUgYSBjb21wYWN0IGluc3BlY3Rvci1zdHlsZSBzdW1tYXJ5XCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9ub2RlX2luZm9cIiwgcGF5bG9hZDogeyB1dWlkOiBcIjx1dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfbm9kZV9pbnNwZWN0b3JcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBldmVyeSBzZXR0YWJsZSBwcm9wZXJ0eSBmb3IgdGhlIG5vZGUgYW5kIGl0cyBjb21wb25lbnRzIChwYXRoLCB0eXBlLCBjdXJyZW50IHZhbHVlKSwgYWxpZ25lZCB3aXRoIHRoZSBJbnNwZWN0b3I7IHBhc3MgZWFjaCBwYXRoIHRvIHVwZGF0ZV9ub2RlIHRvIGVkaXRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSURcIiB9LFxuICAgICAgICAgIGluY2x1ZGVEdW1wOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIldoZW4gdHJ1ZSwgYXR0YWNoIHRoZSBmdWxsIGVuZ2luZSBkdW1wIGFzIHdlbGxcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X25vZGVfaW5zcGVjdG9yXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8dXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBhc3NpZ25hYmxlIGFzc2V0cyBmb3IgYSByZXNvdXJjZSBwcm9wZXJ0eSAoc2FtZSBjaG9pY2VzIGFzIHRoZSBJbnNwZWN0b3IgcGlja2VyKTsgdXNlIGEgcmV0dXJuZWQgcm93IGluZGV4IGFzIGFzc2V0SW5kZXggb3IgdGhlIHBhdGggd2hlbiBhc3NpZ25pbmdcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSURcIiB9LFxuICAgICAgICAgIGNvbXBvbmVudDogeyB0eXBlOiBcIm51bWJlciB8IHN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkNvbXBvbmVudCBpbmRleCAoMC1iYXNlZCkgb3IgdHlwZSBuYW1lOyBpZiBvbWl0dGVkLCB0aGUgZmlyc3QgbWF0Y2hpbmcgcHJvcGVydHkgbmFtZSB3aW5zXCIgfSxcbiAgICAgICAgICBwcm9wZXJ0eTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiU2VyaWFsaXplZCBwcm9wZXJ0eSBuYW1lLCBlLmcuIHNwcml0ZUZyYW1lXCIgfSxcbiAgICAgICAgICBsaW1pdDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk1heGltdW0gcm93cyB0byByZXR1cm47IGRlZmF1bHQgMjAwXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBwcm9wZXJ0eTogXCJzcHJpdGVGcmFtZVwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwic2F2ZV9wcm9qZWN0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiU2F2ZSB0aGUgYWN0aXZlIHNjZW5lIHRvIGRpc2sgKHNuYXBzaG90IHRoZW4gcGVyc2lzdCkuIFVzZXMgYW4gZXhwbGljaXQgcGF0aCBvbmx54oCUbm8gU2F2ZS1BcyBkaWFsb2cuIE9taXQgbmFtZSBhbmQgcGF0aCB0byB3cml0ZSBkYjovL2Fzc2V0cy9zY2VuZXMvbWFpbi5zY2VuZSAoYXV0b21hdGlvbiBkZWZhdWx0KS5cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiZGI6Ly9hc3NldHMvLi4uIG9yIGFzc2V0cy8uLi4vRm9vLnNjZW5lOyAuc2NlbmUgc3VmZml4IGFkZGVkIHdoZW4gbWlzc2luZy4gQSBiYXJlIGZpbGVuYW1lIGlzIHNhdmVkIHVuZGVyIGFzc2V0cy9zY2VuZXMvXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBuYW1lOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiRmlsZW5hbWUgd2l0aG91dCBleHRlbnNpb247IHNhdmVkIGFzIGFzc2V0cy9zY2VuZXMvPG5hbWU+LnNjZW5lXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJzYXZlX3Byb2plY3RcIiwgcGF5bG9hZDogeyBuYW1lOiBcIkxldmVsMlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiZ2V0X2NvbnNvbGVfbG9nc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZWFkIGxvZyBsaW5lcyBmcm9tIHRoZSBlZGl0b3IgQ29uc29sZSBwYW5lbFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIGxpbWl0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiTWF4aW11bSBlbnRyaWVzOyBvbWl0IGZvciBhbGwgYnVmZmVyZWQgbGluZXNcIiB9LFxuICAgICAgICAgIHNpbmNlOiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiT25seSBlbnRyaWVzIHdpdGggdGltZXN0YW1wIGdyZWF0ZXIgdGhhbiB0aGlzIChtaWxsaXNlY29uZHMpXCIgfSxcbiAgICAgICAgICB0eXBlOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiU2V2ZXJpdHkgZmlsdGVyOiBsb2cgfCBpbmZvIHwgd2FybiB8IGVycm9yXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJnZXRfY29uc29sZV9sb2dzXCIsIHBheWxvYWQ6IHsgbGltaXQ6IDEwMCB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X2Fzc2V0c1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJTZWFyY2ggcHJvamVjdCBhc3NldHMgYnkgZ2xvYiwgZmlsZSBleHRlbnNpb24sIGFuZC9vciBDb2NvcyB0eXBlOyBlYWNoIGhpdCBpbmNsdWRlcyBVVUlELCBkYiBVUkwsIGFuZCB0eXBlXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcGF0dGVybjoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgICAgICBcIkdsb2Igc3VjaCBhcyBkYjovL2Fzc2V0cy8qKiBvciBhc3NldHMvKio7IHdoZW4gZW1wdHkgdGhlIGJyaWRnZSBtYXkgYnJvYWRlbiB0aGUgc2VhcmNoIHRvIGxpc3QgcHJvamVjdCBhc3NldHNcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGV4dG5hbWU6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nIHwgc3RyaW5nW11cIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkZpbGUgZXh0ZW5zaW9uIGZpbHRlciwgZS5nLiAucG5nIG9yIFtcXFwiLnBuZ1xcXCIsIFxcXCIuanBnXFxcIl1cIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGNjVHlwZToge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmcgfCBzdHJpbmdbXVwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQ29jb3MgYXNzZXQgdHlwZSBmaWx0ZXIgKGVuZ2luZSBjbGFzcyBuYW1lIG9yIHNjcmlwdCBVVUlEKVwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgbGltaXQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJNYXhpbXVtIG51bWJlciBvZiByZXN1bHRzXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInF1ZXJ5X2Fzc2V0c1wiLFxuICAgICAgICAgIHBheWxvYWQ6IHsgcGF0dGVybjogXCJhc3NldHMvdGV4dHVyZXMvKipcIiwgZXh0bmFtZTogW1wiLnBuZ1wiLCBcIi5qcGdcIl0sIGxpbWl0OiA1MCB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZXRfcGFyZW50XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJlcGFyZW50IG9uZSBvciBtb3JlIG5vZGVzIHVuZGVyIGEgZGlmZmVyZW50IHBhcmVudFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWRzOiB7IHR5cGU6IFwic3RyaW5nIHwgc3RyaW5nW11cIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRChzKSB0byByZXBhcmVudFwiIH0sXG4gICAgICAgICAgcGFyZW50OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOZXcgcGFyZW50IG5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAga2VlcFdvcmxkVHJhbnNmb3JtOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlByZXNlcnZlIHdvcmxkIHBvc2l0aW9uL3JvdGF0aW9uL3NjYWxlIGFmdGVyIHJlcGFyZW50aW5nXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJzZXRfcGFyZW50XCIsIHBheWxvYWQ6IHsgdXVpZHM6IFwiPHV1aWQ+XCIsIHBhcmVudDogXCI8cGFyZW50LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZXRfbm9kZV9vcmRlclwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJTZXQgYSBub2RlJ3Mgc2libGluZyBpbmRleCB1bmRlciBpdHMgcGFyZW50ICgwID0gZmlyc3QgY2hpbGQpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTm9kZSBVVUlEIHRvIHJlb3JkZXJcIiB9LFxuICAgICAgICAgIHBhcmVudDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlBhcmVudCBVVUlEOyBpbmZlcnJlZCBmcm9tIHRoZSBub2RlIHdoZW4gb21pdHRlZFwiIH0sXG4gICAgICAgICAgaW5kZXg6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBzaWJsaW5nIGluZGV4ICgwLWJhc2VkKVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwic2V0X25vZGVfb3JkZXJcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIsIGluZGV4OiAwIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwibW92ZV9ub2RlX29yZGVyXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIk1vdmUgYSBub2RlIGFtb25nIHNpYmxpbmdzIGJ5IGEgc2lnbmVkIHN0ZXAgY291bnQgKG5lZ2F0aXZlIHRvd2FyZCBlYXJsaWVyIHNpYmxpbmdzLCBwb3NpdGl2ZSB0b3dhcmQgbGF0ZXIgb25lcylcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSUQgdG8gbW92ZVwiIH0sXG4gICAgICAgICAgcGFyZW50OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGFyZW50IFVVSUQ7IGluZmVycmVkIGZyb20gdGhlIG5vZGUgd2hlbiBvbWl0dGVkXCIgfSxcbiAgICAgICAgICBvZmZzZXQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk51bWJlciBvZiBzaWJsaW5nIHBvc2l0aW9ucyB0byBzaGlmdCAobm9uLXplcm8gaW50ZWdlcilcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcIm1vdmVfbm9kZV9vcmRlclwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgb2Zmc2V0OiAtMSB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcIndpZGdldF9zZXRfZnVsbF9zdHJldGNoXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiQ29uZmlndXJlIGNjLldpZGdldCBmb3IgZnVsbC1yZWN0IHN0cmV0Y2ggKGFsbCBlZGdlcyBhbGlnbmVkLCBob3Jpem9udGFsIGFuZCB2ZXJ0aWNhbCBzdHJldGNoLCBvcHRpb25hbCBtYXJnaW5zKS4gVGhlIG5vZGUgbXVzdCBhbHJlYWR5IGhhdmUgY2MuV2lkZ2V04oCUYWRkIGl0IHdpdGggYWRkX2NvbXBvbmVudCBmaXJzdCBpZiBtaXNzaW5nXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTm9kZSBVVUlEIHRoYXQgb3ducyBjYy5XaWRnZXRcIiB9LFxuICAgICAgICAgIGxlZnQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJMZWZ0IG1hcmdpbiBpbiBwaXhlbHM7IGRlZmF1bHQgMFwiIH0sXG4gICAgICAgICAgcmlnaHQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSaWdodCBtYXJnaW4gaW4gcGl4ZWxzOyBkZWZhdWx0IDBcIiB9LFxuICAgICAgICAgIHRvcDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlRvcCBtYXJnaW4gaW4gcGl4ZWxzOyBkZWZhdWx0IDBcIiB9LFxuICAgICAgICAgIGJvdHRvbTogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkJvdHRvbSBtYXJnaW4gaW4gcGl4ZWxzOyBkZWZhdWx0IDBcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcIndpZGdldF9zZXRfZnVsbF9zdHJldGNoXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBsZWZ0OiAwLCByaWdodDogMCwgdG9wOiAwLCBib3R0b206IDAgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJkdXBsaWNhdGVfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJDbG9uZSBub2RlIHN1YnRyZWUocyk7IHJlc3BvbnNlIGluY2x1ZGVzIFVVSURzIG9mIHRoZSBuZXcgcm9vdHNcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkczogeyB0eXBlOiBcInN0cmluZyB8IHN0cmluZ1tdXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJSb290IG5vZGUgVVVJRChzKSB0byBkdXBsaWNhdGVcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImR1cGxpY2F0ZV9ub2RlXCIsIHBheWxvYWQ6IHsgdXVpZHM6IFwiPHV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJvcGVuX3NjZW5lXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIk9wZW4gYSAuc2NlbmUgYXNzZXQgaW4gdGhlIGVkaXRvciBieSBpdHMgYXNzZXQgVVVJRFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlVVSUQgb2YgdGhlIHNjZW5lIGFzc2V0IChkaXNjb3ZlciB2aWEgcXVlcnlfYXNzZXRzIG9uICouc2NlbmUpXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJvcGVuX3NjZW5lXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8c2NlbmUtYXNzZXQtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X3NjZW5lc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IHNjZW5lIGFzc2V0cyAoLnNjZW5lKSByZWdpc3RlcmVkIGluIHRoZSBwcm9qZWN0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgbGltaXQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJNYXhpbXVtIG51bWJlciBvZiBzY2VuZXMgdG8gcmV0dXJuXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9zY2VuZXNcIiwgcGF5bG9hZDoge30gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwic2V0X2Fzc2V0X3JlZmVyZW5jZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIkFzc2lnbiBhIHJlc291cmNlIHRvIGEgY29tcG9uZW50IHByb3BlcnR5IHVzaW5nIGFzc2V0UmVmICh7IF9fdXVpZF9fIH0pLCBhc3NldFV1aWQsIG9yIGFzc2V0SW5kZXggZnJvbSBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zIChwcm9qZWN0IGZpbGUgcGF0aHMgYXJlIG5vdCBhY2NlcHRlZClcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJUYXJnZXQgbm9kZSBVVUlEIChzZWUgdmFsdWVfdHlwZXMudXVpZClcIiB9LFxuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIkJyaWRnZSBwYXRoOiBjb21wb25lbnRzLzxpPi9fX3ZhbHVlX18vPG5hbWU+LCBlLmcuIGNvbXBvbmVudHMvMC9fX3ZhbHVlX18vc3ByaXRlRnJhbWVcIiB9LFxuICAgICAgICAgIGFzc2V0VXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkJhcmUgYXNzZXQgVVVJRCBzdHJpbmdcIiB9LFxuICAgICAgICAgIGFzc2V0UmVmOiB7IHR5cGU6IFwib2JqZWN0XCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmVmZXJlbmNlIG9iamVjdCB3aXRoIF9fdXVpZF9fLCBlLmcuIHsgX191dWlkX186IFxcXCIuLi5cXFwiIH1cIiB9LFxuICAgICAgICAgIGFzc2V0UmVmSnNvbjogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkpTT04tZW5jb2RlZCByZWZlcmVuY2U7IHBhcnNlZCBvYmplY3QgbXVzdCBjb250YWluIF9fdXVpZF9fXCIgfSxcbiAgICAgICAgICBhc3NldEluZGV4OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiMC1iYXNlZCByb3cgZnJvbSBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zOyBwYXRoIGlzIHJlcXVpcmVkIHdpdGggdGhpcyBvcHRpb25cIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwic2V0X2Fzc2V0X3JlZmVyZW5jZVwiLFxuICAgICAgICAgIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBwYXRoOiBcImNvbXBvbmVudHMvMC9fX3ZhbHVlX18vc3ByaXRlRnJhbWVcIiwgYXNzZXRVdWlkOiBcIjxzcHJpdGVmcmFtZS1hc3NldC11dWlkPlwiIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInNldF9jb21wb25lbnRfcHJvcGVydHlcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJTZXQgYSBzaW5nbGUgY29tcG9uZW50IHByb3BlcnR5IGJ5IGluZGV4IG9yIHR5cGUgbmFtZS4gRm9yIGFzc2V0LWJhY2tlZCBmaWVsZHMgdXNlIHZhbHVlIChVVUlEIG9yIHsgX191dWlkX18gfSkgb3IgYXNzZXRJbmRleCBmcm9tIHF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnPigJRkbyBub3QgcGFzcyBwcm9qZWN0IGZpbGUgcGF0aHMuIEFkZCBjYy5TcHJpdGUgYmVmb3JlIGFzc2lnbmluZyBzcHJpdGUgcHJvcGVydGllcy5cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJUYXJnZXQgbm9kZSBVVUlEIChzZWUgdmFsdWVfdHlwZXMudXVpZClcIiB9LFxuICAgICAgICAgIGNvbXBvbmVudDogeyB0eXBlOiBcIm51bWJlciB8IHN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQ29tcG9uZW50IGluZGV4ICgwLWJhc2VkKSBvciByZWdpc3RlcmVkIHR5cGUgbmFtZSAoZS5nLiBjYy5TcHJpdGUpXCIgfSxcbiAgICAgICAgICBwcm9wZXJ0eTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiU2VyaWFsaXplZCBwcm9wZXJ0eSBuYW1lLCBlLmcuIHN0cmluZywgc3ByaXRlRnJhbWUsIGNvbG9yXCIgfSxcbiAgICAgICAgICB2YWx1ZTogeyB0eXBlOiBcImFueVwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkxpdGVyYWwgdmFsdWUsIFVVSUQgc3RyaW5nLCBvciB7IF9fdXVpZF9fIH07IG9taXQgb25seSB3aGVuIHVzaW5nIGFzc2V0SW5kZXggYWxvbmUgZm9yIGEgcmVzb3VyY2UgcHJvcGVydHlcIiB9LFxuICAgICAgICAgIHZhbHVlSnNvbjogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkpTT04tZW5jb2RlZCB2YWx1ZTsgZW1iZWRkZWQgYXNzZXQgcmVmcyBtdXN0IHVzZSBfX3V1aWRfX1wiIH0sXG4gICAgICAgICAgYXNzZXRJbmRleDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIjAtYmFzZWQgcm93IGZyb20gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9ucyAocmVzb3VyY2UgcHJvcGVydGllcyB3aGVuIHZhbHVlIGlzIG9taXR0ZWQpXCIgfSxcbiAgICAgICAgICB0eXBlOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiT3B0aW9uYWwgQ29jb3MgZHVtcCB0eXBlIHRvIHBhaXIgd2l0aCB2YWx1ZSwgZS5nLiBjYy5TcHJpdGVGcmFtZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDoge1xuICAgICAgICAgIGFjdGlvbjogXCJzZXRfY29tcG9uZW50X3Byb3BlcnR5XCIsXG4gICAgICAgICAgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIsIGNvbXBvbmVudDogXCJjYy5TcHJpdGVcIiwgcHJvcGVydHk6IFwic3ByaXRlRnJhbWVcIiwgdmFsdWU6IHsgX191dWlkX186IFwiPHNwcml0ZWZyYW1lLWFzc2V0LXV1aWQ+XCIgfSB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9wcm9qZWN0X2NvbmZpZ1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZWFkIGEgcHJvamVjdCBzZXR0aW5ncyBwYWNrYWdlIChlLmcuIGVuZ2luZSwgcHJvamVjdCwgYnVpbGRlciwgcGFja2FnZXMpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAga2V5OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJTZXR0aW5ncyBwYWNrYWdlIGlkIChFZGl0b3IuUHJvamVjdCBBUEkga2V5KVwiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkRvdCBvciBzbGFzaCBwYXRoIGluc2lkZSB0aGUgcGFja2FnZTsgb21pdCB0byByZXR1cm4gdGhlIHdob2xlIG9iamVjdFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfcHJvamVjdF9jb25maWdcIiwgcGF5bG9hZDogeyBrZXk6IFwiZW5naW5lXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZXRfcHJvamVjdF9jb25maWdcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiV3JpdGUgYSBwcm9qZWN0IHNldHRpbmcgdmFsdWUgYXQgcGFja2FnZSBrZXkgYW5kIHBhdGhcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBrZXk6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlNldHRpbmdzIHBhY2thZ2UgaWRcIiB9LFxuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBwYXRoOyBuZXN0ZWQgb2JqZWN0cyBpbiB2YWx1ZSBhcmUgZmxhdHRlbmVkIHRvIG11bHRpcGxlIGxlYWYgd3JpdGVzXCIgfSxcbiAgICAgICAgICB2YWx1ZTogeyB0eXBlOiBcImFueVwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTmV3IHZhbHVlOiBzY2FsYXIgb3Igb2JqZWN0IChvYmplY3QgdmFsdWVzIGV4cGFuZCB0byBjaGlsZCBwYXRocylcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInNldF9wcm9qZWN0X2NvbmZpZ1wiLCBwYXlsb2FkOiB7IGtleTogXCJwcm9qZWN0XCIsIHBhdGg6IFwiZ2VuZXJhbC5kZXNpZ25SZXNvbHV0aW9uXCIsIHZhbHVlOiB7IHdpZHRoOiAzNjAsIGhlaWdodDogNjQwLCBmaXRXaWR0aDogZmFsc2UsIGZpdEhlaWdodDogdHJ1ZSB9IH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY2xlYXJfc2NlbmVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiRGVsZXRlIGV2ZXJ5IGNoaWxkIG9mIHRoZSBzY2VuZSByb290IG5vZGUgKHRoZSByb290IGl0c2VsZiByZW1haW5zKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY2xlYXJfc2NlbmVcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjbGVhcl9zZWxlY3Rpb25cIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQ2xlYXIgdGhlIGVkaXRvciBzZWxlY3Rpb24gKG5vZGVzIGFuZCByZWxhdGVkIG9iamVjdHMpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJjbGVhcl9zZWxlY3Rpb25cIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjbGVhcl9jb25zb2xlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkNsZWFyIHRoZSBlZGl0b3IgQ29uc29sZSBwYW5lbCBvdXRwdXRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICByZWdleDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIldoZW4gc2V0LCBvbmx5IGxpbmVzIG1hdGNoaW5nIHRoaXMgcmVnZXggYXJlIGNsZWFyZWRcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImNsZWFyX2NvbnNvbGVcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjbGVhcl9jb25zb2xlX2xvZ3NcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQWxpYXMgb2YgY2xlYXJfY29uc29sZVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY2xlYXJfY29uc29sZV9sb2dzXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicmVmcmVzaF9hc3NldHNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiUmVmcmVzaCB0aGUgYXNzZXQgZGF0YWJhc2UgZm9yIGEgZm9sZGVyIG9yIHRoZSBlbnRpcmUgbGlicmFyeVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJGb2xkZXIgb3IgYXNzZXQgVVJMIHRvIHJlZnJlc2g7IG9taXQgZm9yIGEgZnVsbC1saWJyYXJ5IHJlZnJlc2hcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInJlZnJlc2hfYXNzZXRzXCIsIHBheWxvYWQ6IHsgcGF0aDogXCJhc3NldHNcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInJlaW1wb3J0X2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkZvcmNlIHRoZSBpbXBvcnRlciB0byBydW4gYWdhaW4gZm9yIGFuIGFzc2V0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicmVpbXBvcnRfYXNzZXRcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxhc3NldC11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY3JlYXRlX2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkNyZWF0ZSBhIG5ldyBmaWxlIHVuZGVyIHRoZSBwcm9qZWN0IGFzc2V0cyB0cmVlXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiRGVzdGluYXRpb246IGFzc2V0cy8uLi4sIGRiOi8vYXNzZXRzLy4uLiwgb3IgcmVsYXRpdmUgdW5kZXIgYXNzZXRzLyAobm9ybWFsaXplZCB0byBkYjovLyBmb3IgdGhlIGVkaXRvciBBUEkpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBjb250ZW50OiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJJbml0aWFsIGZpbGUgYm9keSBhcyBVVEYtOCB0ZXh0XCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBvdmVyd3JpdGU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmVwbGFjZSB0aGUgZmlsZSB3aGVuIGl0IGFscmVhZHkgZXhpc3RzXCIgfSxcbiAgICAgICAgICByZW5hbWU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGljayBhIG5vbi1jb25mbGljdGluZyBuYW1lIGF1dG9tYXRpY2FsbHlcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImNyZWF0ZV9hc3NldFwiLCBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL2NvbmZpZy5qc29uXCIsIGNvbnRlbnQ6IFwie31cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImRlbGV0ZV9hc3NldFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZW1vdmUgYW4gYXNzZXQgZnJvbSB0aGUgcHJvamVjdCBieSBVVUlEIG9yIHBhdGhcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRCAocHJvdmlkZSB1dWlkIG9yIHBhdGg7IHV1aWQgdGFrZXMgcHJlY2VkZW5jZSBpZiBib3RoIGFyZSBzZXQpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiUHJvamVjdC1yZWxhdGl2ZSBhc3NldCBwYXRoIHdoZW4gdXVpZCBpcyBub3QgdXNlZFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDoge1xuICAgICAgICAgIGFjdGlvbjogXCJkZWxldGVfYXNzZXRcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL29sZC9jb25maWcuanNvblwiIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNvcHlfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiRHVwbGljYXRlIGFuIGFzc2V0IHRvIGFub3RoZXIgbG9jYXRpb25cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBzcmM6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlNvdXJjZSBVVUlEIG9yIHByb2plY3QtcmVsYXRpdmUgcGF0aFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgZGVzdDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiRGVzdGluYXRpb24gcGF0aCByZWxhdGl2ZSB0byB0aGUgcHJvamVjdCByb290XCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBvdmVyd3JpdGU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmVwbGFjZSBkZXN0aW5hdGlvbiB3aGVuIGl0IGV4aXN0c1wiIH0sXG4gICAgICAgICAgcmVuYW1lOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlBpY2sgYSBub24tY29uZmxpY3RpbmcgZGVzdGluYXRpb24gbmFtZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY29weV9hc3NldFwiLCBwYXlsb2FkOiB7IHNyYzogXCJhc3NldHMvYS5wbmdcIiwgZGVzdDogXCJhc3NldHMvYi5wbmdcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcIm1vdmVfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTW92ZSBvciByZW5hbWUgYW4gYXNzZXQgd2l0aGluIHRoZSBwcm9qZWN0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgc3JjOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJTb3VyY2UgVVVJRCBvciBwcm9qZWN0LXJlbGF0aXZlIHBhdGhcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGRlc3Q6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBwYXRoIHJlbGF0aXZlIHRvIHRoZSBwcm9qZWN0IHJvb3RcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIG92ZXJ3cml0ZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSZXBsYWNlIGRlc3RpbmF0aW9uIHdoZW4gaXQgZXhpc3RzXCIgfSxcbiAgICAgICAgICByZW5hbWU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGljayBhIG5vbi1jb25mbGljdGluZyBkZXN0aW5hdGlvbiBuYW1lXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJtb3ZlX2Fzc2V0XCIsIHBheWxvYWQ6IHsgc3JjOiBcImFzc2V0cy9vbGQuanNvblwiLCBkZXN0OiBcImFzc2V0cy9uZXcuanNvblwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfYXNzZXRfaW5mb1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZXR1cm4gbWV0YWRhdGEgZm9yIG9uZSBhc3NldFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEICh1dWlkIG9yIHBhdGggcmVxdWlyZWQ7IHV1aWQgd2lucyBpZiBib3RoKVwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlByb2plY3QtcmVsYXRpdmUgcGF0aCB3aGVuIHV1aWQgaXMgb21pdHRlZFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDoge1xuICAgICAgICAgIGFjdGlvbjogXCJxdWVyeV9hc3NldF9pbmZvXCIsXG4gICAgICAgICAgcGF5bG9hZDogeyBwYXRoOiBcImFzc2V0cy9kYXRhL2NvbmZpZy5qc29uXCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwib3Blbl9hc3NldFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJPcGVuIGFuIGFzc2V0IGluIHRoZSBhcHByb3ByaWF0ZSBlZGl0b3IgaW5zcGVjdG9yXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwib3Blbl9hc3NldFwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPGFzc2V0LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzYXZlX2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiT3ZlcndyaXRlIGFuIGFzc2V0IGZpbGUgb24gZGlzayB3aXRoIG5ldyB0ZXh0IGNvbnRlbnQuIE9uIHN1Y2Nlc3MsIC5wcmVmYWIvLnNjZW5lIHRhcmdldHMgbWF5IGluY2x1ZGUgc2VyaWFsaXphdGlvbl93YXJuaW5nOiBoYW5kLXdyaXR0ZW4gSlNPTiByaXNrcyBNaXNzaW5nU2NyaXB0IGZvciBjdXN0b20gc2NyaXB0c+KAlHByZWZlciBhZGRfY29tcG9uZW50IGFuZCBwcm9wZXJ0eSB0b29scyBvciBDcmVhdG9yLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEICh1dWlkIG9yIHBhdGggcmVxdWlyZWQ7IHV1aWQgd2lucyBpZiBib3RoKVwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlByb2plY3QtcmVsYXRpdmUgcGF0aCB3aGVuIHV1aWQgaXMgb21pdHRlZFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgY29udGVudDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiRnVsbCByZXBsYWNlbWVudCBmaWxlIGJvZHlcIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwic2F2ZV9hc3NldFwiLFxuICAgICAgICAgIHBheWxvYWQ6IHsgcGF0aDogXCJhc3NldHMvZGF0YS9jb25maWcuanNvblwiLCBjb250ZW50OiBcInsgXFxcImRlYnVnXFxcIjogdHJ1ZSB9XCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY2xlYXJfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiVHJ1bmNhdGUgb3IgcmVwbGFjZSBhbiBhc3NldCBmaWxlIGJvZHkgd2l0aG91dCBkZWxldGluZyB0aGUgYXNzZXQgZW50cnlcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRCAodXVpZCBvciBwYXRoIHJlcXVpcmVkOyB1dWlkIHdpbnMgaWYgYm90aClcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJQcm9qZWN0LXJlbGF0aXZlIHBhdGggd2hlbiB1dWlkIGlzIG9taXR0ZWRcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGNvbnRlbnQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCByZXBsYWNlbWVudCB0ZXh0IGFmdGVyIGNsZWFyOyBkZWZhdWx0cyB0byBlbXB0eSBzdHJpbmdcIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwiY2xlYXJfYXNzZXRcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL2RhdGEvY29uZmlnLmpzb25cIiwgY29udGVudDogXCJ7fVwiIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X2Fzc2V0X2RlcGVuZGVuY2llc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IGFzc2V0cyB0aGlzIGFzc2V0IGRlcGVuZHMgb25cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEIG9yIHByb2plY3QtcmVsYXRpdmUgcGF0aFwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkRlcGVuZGVuY3kga2luZDogYXNzZXQgfCBzY3JpcHQgfCBhbGxcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X2Fzc2V0X2RlcGVuZGVuY2llc1wiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPGFzc2V0LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9hc3NldF91c2Vyc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IGFzc2V0cyB0aGF0IHJlZmVyZW5jZSB0aGUgZ2l2ZW4gYXNzZXRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEIG9yIHByb2plY3QtcmVsYXRpdmUgcGF0aFwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlJlZmVyZW5jZSBraW5kOiBhc3NldCB8IHNjcmlwdCB8IGFsbFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfYXNzZXRfdXNlcnNcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxhc3NldC11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwidW5kb1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJVbmRvIHRoZSBtb3N0IHJlY2VudCBlZGl0b3IgdW5kb2FibGUgYWN0aW9uXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJ1bmRvXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicmVkb1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZWRvIHRoZSBsYXN0IHVuZG9uZSBlZGl0b3IgYWN0aW9uXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJyZWRvXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiaW5zdGFudGlhdGVfcHJlZmFiXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiQ3JlYXRlIGEgc2NlbmUgaW5zdGFuY2UgZnJvbSBhIC5wcmVmYWIgYXNzZXQuIFN1cHBseSBwcmVmYWJVdWlkIG9yIHByZWZhYlBhdGggKGFsaWFzIGFzc2V0UGF0aCkuIFRoZSBicmlkZ2UgdHJpZXMgY29tcGF0aWJsZSBlZGl0b3IgY3JlYXRlLW5vZGUgcGF5bG9hZHMuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcHJlZmFiVXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlVVSUQgb2YgdGhlIC5wcmVmYWIgYXNzZXQgZnJvbSBxdWVyeV9hc3NldHNcIiB9LFxuICAgICAgICAgIHByZWZhYlBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQcm9qZWN0IHBhdGggc3VjaCBhcyBhc3NldHMvcHJlZmFicy9IZXJvLnByZWZhYlwiIH0sXG4gICAgICAgICAgYXNzZXRQYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiU2FtZSBhcyBwcmVmYWJQYXRoXCIgfSxcbiAgICAgICAgICBwYXJlbnQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQYXJlbnQgbm9kZSBVVUlEOyBvbWl0IHRvIHBhcmVudCB1bmRlciB0aGUgc2NlbmUgcm9vdFwiIH0sXG4gICAgICAgICAgbmFtZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIG5ldyBuYW1lIGZvciB0aGUgaW5zdGFudGlhdGVkIHJvb3Qgbm9kZVwiIH0sXG4gICAgICAgICAgcG9zaXRpb246IHtcbiAgICAgICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCB7IHgsIHksIHo/IH0gYXBwbGllZCB0byB0aGUgbmV3IHJvb3QgYWZ0ZXIgY3JlYXRpb25cIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImluc3RhbnRpYXRlX3ByZWZhYlwiLCBwYXlsb2FkOiB7IHByZWZhYlBhdGg6IFwiYXNzZXRzL3ByZWZhYnMvSGVyby5wcmVmYWJcIiwgcGFyZW50OiBcIjxwYXJlbnQtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImJ1aWxkX3Byb2plY3RcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiU3RhcnQgYSBDb2NvcyBDcmVhdG9yIGJ1aWxkIGZvciB0aGUgb3BlbiBwcm9qZWN0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcGxhdGZvcm06IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJCdWlsZCB0ZW1wbGF0ZSBuYW1lOyBkZWZhdWx0IHdlYi1tb2JpbGVcIiB9XG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiYnVpbGRfcHJvamVjdFwiLCBwYXlsb2FkOiB7IHBsYXRmb3JtOiBcIndlYi1tb2JpbGVcIiB9IH1cbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY3JlYXRlX3ByZWZhYlwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlNlcmlhbGl6ZSBhIHNjZW5lIG5vZGUgc3VidHJlZSB0byBhIG5ldyAucHJlZmFiIHVuZGVyIGFzc2V0cy8gKGRiOi8vIFVSTCkuIFJlZnJlc2hlcyB0aGUgZGVzdGluYXRpb24gZm9sZGVyIGluIHRoZSBhc3NldCBkYXRhYmFzZTsgY2FsbCBzYXZlX3Byb2plY3QgdG8gcGVyc2lzdCB0aGUgc2NlbmUuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlJvb3Qgbm9kZSBVVUlEIHRvIGV4cG9ydCAob3IgdXNlIG5vZGVVdWlkKVwiIH0sXG4gICAgICAgICAgbm9kZVV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJBbGlhcyBvZiB1dWlkXCIgfSxcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPdXRwdXQgcGF0aCBzdWNoIGFzIGFzc2V0cy9wcmVmYWJzL05hbWUucHJlZmFiIG9yIGRiOi8vYXNzZXRzLy4uLjsgLnByZWZhYiBzdWZmaXggYWRkZWQgd2hlbiBtaXNzaW5nXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJjcmVhdGVfcHJlZmFiXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBwYXRoOiBcImFzc2V0cy9wcmVmYWJzL015Tm9kZS5wcmVmYWJcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNyZWF0ZV9zcHJpdGVfZnJhbWVfYW5pbWF0aW9uXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiQXV0aG9yIGEgMkQgZmxpcC1ib29rIEFuaW1hdGlvbkNsaXAgKC5hbmltKSB0aGF0IGFuaW1hdGVzIGNjLlNwcml0ZS5zcHJpdGVGcmFtZS4gV3JpdGVzIHNlcmlhbGl6ZWQgY2xpcCBKU09OIHVuZGVyIGFzc2V0cy8gYW5kIGNhbiBhc3NpZ24gY2MuQW5pbWF0aW9uLmRlZmF1bHRDbGlwIG9uIGEgdGFyZ2V0IG5vZGUuIFRoZSBTcHJpdGUgbXVzdCBsaXZlIG9uIHRoZSBzYW1lIG5vZGUgYXMgY2MuQW5pbWF0aW9uIG9yIG9uIGEgY2hpbGQgbmFtZWQgYnkgc3ByaXRlTm9kZVBhdGguXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgZnJhbWVzOiB7XG4gICAgICAgICAgICB0eXBlOiBcImFycmF5XCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgICAgICBcIk9yZGVyZWQgZnJhbWVzOiBwcm9qZWN0IHBhdGhzIHRvIHRleHR1cmVzIG9yIFNwcml0ZUZyYW1lIGFzc2V0cywgb3IgU3ByaXRlRnJhbWUgVVVJRHM7IGltYWdlcyByZXNvbHZlIHRvIFNwcml0ZUZyYW1lIHN1Yi1hc3NldHNcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIk91dHB1dCBjbGlwIHBhdGgsIGUuZy4gYXNzZXRzL2FuaW1hdGlvbnMvcnVuLmFuaW1cIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGZwczogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlBsYXliYWNrIHJhdGUgaW4gZnJhbWVzIHBlciBzZWNvbmQ7IGRlZmF1bHQgMTJcIiB9LFxuICAgICAgICAgIHdyYXBNb2RlOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQ2xpcCB3cmFwIG1vZGU6IGxvb3AgfCBub3JtYWw7IGRlZmF1bHQgbG9vcFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgY2xpcE5hbWU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJDbGlwIGRpc3BsYXkgbmFtZTsgZGVmYXVsdHMgdG8gdGhlIGZpbGUgbmFtZSBzdGVtXCIgfSxcbiAgICAgICAgICBzcHJpdGVOb2RlUGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkNoaWxkIHBhdGggZnJvbSB0aGUgQW5pbWF0aW9uIGhvc3Qgd2hlbiBjYy5TcHJpdGUgaXMgbm90IG9uIHRoZSBzYW1lIG5vZGUgKGUuZy4gSWNvbilcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHNwcml0ZUNoaWxkUGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkFsaWFzIG9mIHNwcml0ZU5vZGVQYXRoXCIgfSxcbiAgICAgICAgICBub2RlVXVpZDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlNjZW5lIG5vZGUgdGhhdCBvd25zIG9yIHdpbGwgcmVjZWl2ZSBjYy5BbmltYXRpb247IHdoZW4gc2V0LCBkZWZhdWx0Q2xpcCBwb2ludHMgdG8gdGhlIG5ldyBjbGlwXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICB1dWlkOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQWxpYXMgb2Ygbm9kZVV1aWQgZm9yIHdpcmluZ1wiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgcGxheU9uTG9hZDoge1xuICAgICAgICAgICAgdHlwZTogXCJib29sZWFuXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJXaGVuIHdpcmluZyBBbmltYXRpb24sIGFsc28gc2V0IHBsYXlPbkxvYWQgKGRlZmF1bHQgdHJ1ZSlcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIG92ZXJ3cml0ZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSZXBsYWNlIGFuIGV4aXN0aW5nIGZpbGUgYXQgcGF0aFwiIH0sXG4gICAgICAgICAgcmVuYW1lOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlBpY2sgYSBub24tY29uZmxpY3Rpbmcgb3V0cHV0IG5hbWVcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwiY3JlYXRlX3Nwcml0ZV9mcmFtZV9hbmltYXRpb25cIixcbiAgICAgICAgICBwYXlsb2FkOiB7XG4gICAgICAgICAgICBmcmFtZXM6IFtcImFzc2V0cy90ZXh0dXJlcy9oZXJvXzAxLnBuZ1wiLCBcImFzc2V0cy90ZXh0dXJlcy9oZXJvXzAyLnBuZ1wiXSxcbiAgICAgICAgICAgIHBhdGg6IFwiYXNzZXRzL2FuaW1hdGlvbnMvaGVyb19ydW4uYW5pbVwiLFxuICAgICAgICAgICAgZnBzOiAxMixcbiAgICAgICAgICAgIG5vZGVVdWlkOiBcIjxub2RlLXdpdGgtc3ByaXRlPlwiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgIF0sXG4gIH07XG59Il19