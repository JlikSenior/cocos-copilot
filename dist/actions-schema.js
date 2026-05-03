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
                description: "Attach a component to a node",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Target node UUID" },
                    componentName: { type: "string", required: true, description: "Engine component name, e.g. cc.Sprite" },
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
                description: "Overwrite an asset file on disk with new text content",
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYWN0aW9ucy1zY2hlbWEuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvYWN0aW9ucy1zY2hlbWEudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFDQSx3Q0FtcUJDO0FBcHFCRCwyRUFBMkU7QUFDM0UsU0FBZ0IsY0FBYztJQWlCNUIsTUFBTSxJQUFJLEdBQUcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxXQUFXLElBQUksT0FBTyxDQUFDO0lBQ2hELE9BQU87UUFDTCxRQUFRLEVBQUUsb0JBQW9CLElBQUksVUFBVTtRQUM1QyxRQUFRLEVBQ04sb09BQW9PLElBQUksNk9BQTZPO1FBQ3ZkLFdBQVcsRUFBRTtZQUNYLElBQUksRUFDRix3SkFBd0o7WUFDMUosUUFBUSxFQUNOLHlHQUF5RztTQUM1RztRQUNELHlCQUF5QixFQUFFO1lBQ3pCLGlCQUFpQixFQUNmLDBKQUEwSjtZQUM1SixXQUFXLEVBQ1QsNE9BQTRPO1lBQzlPLHNCQUFzQixFQUNwQix3V0FBd1c7U0FDM1c7UUFDRCxPQUFPLEVBQUU7WUFDUDtnQkFDRSxJQUFJLEVBQUUsTUFBTTtnQkFDWixXQUFXLEVBQ1QsbUhBQW1IO2dCQUNySCxjQUFjLEVBQUUsRUFBRTtnQkFDbEIsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLE1BQU0sRUFBRTthQUNwQztZQUNEO2dCQUNFLElBQUksRUFBRSxzQkFBc0I7Z0JBQzVCLFdBQVcsRUFDVCwwTEFBMEw7Z0JBQzVMLGNBQWMsRUFBRSxFQUFFO2dCQUNsQixlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsc0JBQXNCLEVBQUU7YUFDcEQ7WUFDRDtnQkFDRSxJQUFJLEVBQUUsd0JBQXdCO2dCQUM5QixXQUFXLEVBQ1Qsd01BQXdNO2dCQUMxTSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx1Q0FBdUMsRUFBRTtvQkFDL0YsR0FBRyxFQUFFLEVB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V0FBVyxFQUFFLG9DQUFvQyxFQUFFO2lCQUNoRztnQkFDRCxlQUFlLEVBQUU7b0JBQ2YsTUFBTSxFQUFFLCtCQUErQjtvQkFDdkMsT0FBTyxFQUFFO3dCQUNQLE1BQU0sRUFBRSxDQUFDLDZCQUE2QixFQUFFLDZCQUE2QixDQUFDO3dCQUN0RSxJQUFJLEVBQUUsaUNBQWlDO3dCQUN2QyxHQUFHLEVBQUUsRUFBRTt3QkFDUCxRQUFRLEVBQUUsb0JBQW9CO3FCQUMvQjtpQkFDRjthQUNGO1NBQ0Y7S0FDRixDQUFDO0FBQ0osQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKiBNZXRhZGF0YSBmb3IgYWxsIGFjdGlvbnMgKE1DUCAvIGNsaWVudCBkaXNjb3ZlcnksIHRvb2wgZGVmaW5pdGlvbnMpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGdldEFjdGlvbnNJbmZvKCk6IHtcbiAgZW5kcG9pbnQ6IHN0cmluZztcbiAgcHJvdG9jb2w6IHN0cmluZztcbiAgdmFsdWVfdHlwZXM/OiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+O1xuICAvKiogTm90ZXMgZm9yIHNldC1wcm9wZXJ0eSwgZXNwZWNpYWxseSByZXNvdXJjZS10eXBlIGZpZWxkcyAqL1xuICBzZXRfcHJvcGVydHlfcmVxdWlyZW1lbnRzPzoge1xuICAgIHJlc291cmNlX3Byb3BlcnR5OiBzdHJpbmc7XG4gICAgcGF0aF9mb3JtYXQ6IHN0cmluZztcbiAgICByZXNvdXJjZV92YWx1ZV9mb3JtYXRzOiBzdHJpbmc7XG4gIH07XG4gIGFjdGlvbnM6IEFycmF5PHtcbiAgICBuYW1lOiBzdHJpbmc7XG4gICAgZGVzY3JpcHRpb246IHN0cmluZztcbiAgICBwYXlsb2FkX3NjaGVtYTogUmVjb3JkPHN0cmluZywgeyB0eXBlOiBzdHJpbmc7IHJlcXVpcmVkPzogYm9vbGVhbjsgZGVzY3JpcHRpb246IHN0cmluZyB9PjtcbiAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBzdHJpbmc7IHBheWxvYWQ/OiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB9O1xuICB9Pjtcbn0ge1xuICBjb25zdCBwb3J0ID0gcHJvY2Vzcy5lbnYuQ0NfTUNQX1BPUlQgfHwgXCIxODg4OFwiO1xuICByZXR1cm4ge1xuICAgIGVuZHBvaW50OiBgaHR0cDovLzEyNy4wLjAuMToke3BvcnR9L2NvbW1hbmRgLFxuICAgIHByb3RvY29sOlxuICAgICAgYEhUVFAgQ29tbWFuZCBBUEk6IFBPU1QgSlNPTiB7IGFjdGlvbjogc3RyaW5nLCBwYXlsb2FkPzogb2JqZWN0IH0gdG8gdGhpcyBVUkwuIEdFVCAvaGVhbHRoIGZvciBsaXZlbmVzczsgR0VUIC9hY3Rpb25zIHJldHVybnMgdGhlIHNhbWUgbWV0YWRhdGEgYXMgdGhlIE1DUCB0b29sIGNhdGFsb2cuIE1DUCBTdHJlYW1hYmxlIEhUVFAgc2hhcmVzIHRoaXMgcG9ydCBhdCBodHRwOi8vMTI3LjAuMC4xOiR7cG9ydH0vbWNwIChvdmVycmlkZSB3aXRoIGVudiBDQ19NQ1BfUE9SVDsgZGVmYXVsdCAxODg4OCkuIEVhY2ggYWN0aW9uIG1hcHMgdG8gb25lIE1DUCB0b29sIHdpdGggdGhlIHNhbWUgbmFtZTsgdG9vbCBhcmd1bWVudHMgYXJlIHRoZSBhY3Rpb24gcGF5bG9hZCBmaWVsZHMuIGV4ZWN1dGVfYWN0aW9uIGV4aXN0cyBmb3IgbGVnYWN5IGNsaWVudHMgdGhhdCBzZW5kIHsgYWN0aW9uLCBwYXlsb2FkIH0gaW4gb25lIGNhbGwuYCxcbiAgICB2YWx1ZV90eXBlczoge1xuICAgICAgdXVpZDpcbiAgICAgICAgXCJDb2NvcyBub2RlIG9yIGFzc2V0IGlkZW50aWZpZXI6IGEgc3RhbmRhcmQgb3IgY29tcGFjdCBVVUlEIHN0cmluZywgb3IgYW4gb2JqZWN0IHsgX191dWlkX186IHN0cmluZyB9IChhbHNvIGFjY2VwdHMgeyB1dWlkOiBzdHJpbmcgfSBpbiBzb21lIHBheWxvYWRzKS5cIixcbiAgICAgIGFzc2V0UmVmOlxuICAgICAgICBcIlNlcmlhbGl6ZWQgYXNzZXQgcmVmZXJlbmNlIG9iamVjdCBjb250YWluaW5nIF9fdXVpZF9fLCBlLmcuIHsgX191dWlkX186IFxcXCI8dXVpZCBmcm9tIHF1ZXJ5X2Fzc2V0cz5cXFwiIH0uXCIsXG4gICAgfSxcbiAgICBzZXRfcHJvcGVydHlfcmVxdWlyZW1lbnRzOiB7XG4gICAgICByZXNvdXJjZV9wcm9wZXJ0eTpcbiAgICAgICAgXCJGb3IgcmVzb3VyY2UtYmFja2VkIHByb3BlcnRpZXMgKGUuZy4gc3ByaXRlRnJhbWUsIHByZWZhYiwgYW5pbWF0aW9uIGNsaXApLCBwYXNzIGFuIGFzc2V0IHJlZmVyZW5jZSwgbm90IGFuIGFyYml0cmFyeSBzY2FsYXIuIFNlZSByZXNvdXJjZV92YWx1ZV9mb3JtYXRzLlwiLFxuICAgICAgcGF0aF9mb3JtYXQ6XG4gICAgICAgIFwiTm9kZSBwcm9wZXJ0aWVzIHVzZSBkdW1wIGtleXMgKGUuZy4gcG9zaXRpb24sIGxheWVyLCBzY2FsZSkuIENvbXBvbmVudCBwcm9wZXJ0aWVzIHVzZSBfX2NvbXBzX18uPGluZGV4Pi48bmFtZT4sIGUuZy4gX19jb21wc19fLjAuY29udGVudFNpemUuIEtlZXAgZG90IG5vdGF0aW9uOyBkbyBub3QgcmVwbGFjZSBkb3RzIHdpdGggc2xhc2hlcy4gUHJlZmVyIHBhdGhzIGZyb20gcXVlcnlfbm9kZV9pbnNwZWN0b3IuXCIsXG4gICAgICByZXNvdXJjZV92YWx1ZV9mb3JtYXRzOlxuICAgICAgICBcIjEpIE9iamVjdCB7IF9fdXVpZF9fIH0gb3IgeyB1dWlkIH0gZnJvbSBxdWVyeV9hc3NldHMgLyBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zOyAyKSBiYXJlIFVVSUQgc3RyaW5nOyAzKSBhc3NldEluZGV4ICh3aXRoIHNldF9jb21wb25lbnRfcHJvcGVydHkgLyBzZXRfYXNzZXRfcmVmZXJlbmNlKSBmcm9tIHF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnMuIFNwcml0ZUZyYW1lIHN1Yi1hc3NldHM6IHBhc3MgdGhlIGNvcnJlY3QgdXVpZCAob2Z0ZW4gd2l0aCBA4oCmKSBmcm9tIHF1ZXJ5X2Fzc2V0czsgdGhlIGJyaWRnZSBjYW4gc3RpbGwgcmVzb2x2ZSB0ZXh0dXJlIHV1aWQgdG8gU3ByaXRlRnJhbWUgd2hlcmUgbmVlZGVkLlwiLFxuICAgIH0sXG4gICAgYWN0aW9uczogW1xuICAgICAge1xuICAgICAgICBuYW1lOiBcInBpbmdcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJWZXJpZnkgdGhhdCB0aGUgQ29jb3MgRWRpdG9yIGFuZCB0aGlzIE1DUCBicmlkZ2UgZXh0ZW5zaW9uIGFyZSByZWFjaGFibGU7IHJldHVybnMgZWRpdG9yVmVyc2lvbiBhbmQgYnJpZGdlVmVyc2lvblwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicGluZ1wiIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X2VkaXRvcl9jb250ZXh0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiUmVhZC1vbmx5OiBwcm9qZWN0IHBhdGgvbmFtZS91dWlkLCBlZGl0b3IgYW5kIGJyaWRnZSB2ZXJzaW9ucywgc2NlbmUgZGlydHkgZmxhZywgc2NlbmUgcm9vdCBub2RlIHV1aWQvbmFtZSBmcm9tIHF1ZXJ5LW5vZGUtdHJlZSwgYW5kIGN1cnJlbnQgSGllcmFyY2h5IG5vZGUgc2VsZWN0aW9uIChFZGl0b3IuU2VsZWN0aW9uKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfZWRpdG9yX2NvbnRleHRcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJyZXNvbHZlX2Fzc2V0X2xvY2F0aW9uXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiUmVhZC1vbmx5OiBnaXZlbiBleGFjdGx5IG9uZSBvZiB1dWlkLCBkYiB1cmwsIG9yIHByb2plY3QgYXNzZXQgcGF0aCwgcmV0dXJuIHV1aWQsIGRiIHVybCwgYW5kIGZpbGVzeXN0ZW0gcGF0aCB2aWEgYXNzZXQtZGIgKGZvciBsb29rdXBzOyBkbyBub3QgdXNlIGFzIGEgc3Vic3RpdHV0ZSBmb3Igc2V0X2NvbXBvbmVudF9wcm9wZXJ0eSB2YWx1ZXMpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkFzc2V0IHV1aWQgKG1haW4gb3Igc3ViLWFzc2V0IHdpdGggQClcIiB9LFxuICAgICAgICAgIHVybDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcImRiOi8vYXNzZXRzLy4uLiBvciBwcm9qZWN0LXJlbGF0aXZlIHBhdGggcmVzb2x2YWJsZSBieSBxdWVyeS11dWlkXCIgfSxcbiAgICAgICAgICBwYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiU2FtZSBhcyB1cmw6IGFzc2V0cy8uLi4gb3IgZGI6Ly8uLi5cIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwicmVzb2x2ZV9hc3NldF9sb2NhdGlvblwiLFxuICAgICAgICAgIHBheWxvYWQ6IHsgdXVpZDogXCI8YXNzZXQtdXVpZD5cIiB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJnZXRfY29uc29sZV9lcnJvcl9zdW1tYXJ5XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiUmV0dXJuIHJlY2VudCBDb25zb2xlIGVudHJpZXMgd2l0aCB0eXBlIGVycm9yIG9ubHksIGFzIHN0cnVjdHVyZWQgb2JqZWN0cyAobWVzc2FnZSwgdGltZSk7IG9wdGlvbmFsIHN0YWNrIHdoZW4gaW5jbHVkZVN0YWNrIGlzIHRydWVcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBsaW1pdDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk1heCBlcnJvcnMgdG8gcmV0dXJuIGZyb20gdGhlIHRhaWw7IGRlZmF1bHQgNTAsIG1heCA1MDBcIiB9LFxuICAgICAgICAgIHNpbmNlOiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiT25seSBlcnJvcnMgd2l0aCB0aW1lIGdyZWF0ZXIgdGhhbiB0aGlzIG1zIHRpbWVzdGFtcFwiIH0sXG4gICAgICAgICAgaW5jbHVkZVN0YWNrOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkluY2x1ZGUgc3RhY2sgc3RyaW5nIHBlciBlbnRyeSB3aGVuIHRydWVcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImdldF9jb25zb2xlX2Vycm9yX3N1bW1hcnlcIiwgcGF5bG9hZDogeyBsaW1pdDogMjAgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjcmVhdGVfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJDcmVhdGUgYSBuZXcgbm9kZSBpbiB0aGUgYWN0aXZlIHNjZW5lXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgbmFtZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkRpc3BsYXkgbmFtZTsgZGVmYXVsdCBBSV9Ob2RlXCIgfSxcbiAgICAgICAgICBwYXJlbnQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQYXJlbnQgbm9kZSBVVUlEOyBvbWl0IHRvIHBhcmVudCB1bmRlciB0aGUgc2NlbmUgcm9vdFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY3JlYXRlX25vZGVcIiwgcGF5bG9hZDogeyBuYW1lOiBcIk15Tm9kZVwiLCBwYXJlbnQ6IHVuZGVmaW5lZCB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImRlbGV0ZV9ub2RlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJlbW92ZSBhIG5vZGUgZnJvbSB0aGUgc2NlbmUgYnkgVVVJRFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlVVSUQgb2YgdGhlIG5vZGUgdG8gcmVtb3ZlXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJkZWxldGVfbm9kZVwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInVwZGF0ZV9ub2RlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiU2V0IGEgc2luZ2xlIHByb3BlcnR5IG9uIGEgbm9kZSBvciBjb21wb25lbnQgdXNpbmcgdGhlIGVuZ2luZS1uYXRpdmUgcGF0aCBmcm9tIHF1ZXJ5X25vZGVfaW5zcGVjdG9yIChub2RlIGZpZWxkIG9yIF9fY29tcHNfXy48aW5kZXg+Ljxwcm9wZXJ0eT4pLiBGb3IgYXNzZXRzIHVzZSB7IF9fdXVpZF9fOiBcXFwiLi4uXFxcIiB9IG9yIGEgVVVJRCBzdHJpbmcuIE9taXQgdHlwZSB3aGVuIHRoZSBicmlkZ2UgY2FuIGluZmVyIGl0LlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBub2RlIFVVSURcIiB9LFxuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5hdGl2ZSBwYXRoOiBub2RlIGtleXMgb3IgX19jb21wc19fLjxpPi48bmFtZT47IHNlZSBzZXRfcHJvcGVydHlfcmVxdWlyZW1lbnRzLnBhdGhfZm9ybWF0XCIgfSxcbiAgICAgICAgICB0eXBlOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiT3B0aW9uYWwgQ29jb3MgZHVtcCB0eXBlOyBpbmZlcnJlZCBmcm9tIHZhbHVlIHdoZW4gb21pdHRlZFwiIH0sXG4gICAgICAgICAgdmFsdWU6IHsgdHlwZTogXCJhbnlcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlNjYWxhciwgdmVjdG9yLCBjb2xvciwgb3IgYXNzZXQgYXMgeyBfX3V1aWRfXyB9IC8gVVVJRCBzdHJpbmc7IHNlZSByZXNvdXJjZV92YWx1ZV9mb3JtYXRzXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJ1cGRhdGVfbm9kZVwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPHV1aWQ+XCIsIHBhdGg6IFwiX19jb21wc19fLjEuc3ByaXRlRnJhbWVcIiwgdmFsdWU6IHsgX191dWlkX186IFwiPGFzc2V0LXV1aWQ+XCIgfSB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInNlbGVjdF9ub2RlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlNlbGVjdCBvbmUgb3IgbW9yZSBub2RlcyBzbyB0aGV5IGFwcGVhciBpbiB0aGUgSW5zcGVjdG9yXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZyB8IHN0cmluZ1tdXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSUQgb3IgbGlzdCBvZiBVVUlEcyB0byBzZWxlY3RcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInNlbGVjdF9ub2RlXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwidXBkYXRlX25vZGVfcHJvcGVydGllc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlNldCBtdWx0aXBsZSBwcm9wZXJ0aWVzIGluIG9uZSByZXF1ZXN0OyBwYXRocyBhbmQgdmFsdWUgcnVsZXMgbWF0Y2ggdXBkYXRlX25vZGUuIFVzZSBhc3NldCByZWZlcmVuY2VzIHBlciBwYXRoIHdoZXJlIG5lZWRlZC5cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJUYXJnZXQgbm9kZSBVVUlEXCIgfSxcbiAgICAgICAgICBwcm9wZXJ0aWVzOiB7IHR5cGU6IFwib2JqZWN0XCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJNYXAgb2YgcGF0aCDihpIgdmFsdWUuIFJlc291cmNlIHBhdGhzIGV4cGVjdCB7IF9fdXVpZF9fIH0gb3IgYSBVVUlEIHN0cmluZzsgdmVjdG9ycyBhbmQgY29sb3JzIGFzIG9iamVjdHMgb3IgbnVtZXJpYyBjb21wb25lbnRzXCIgfSxcbiAgICAgICAgICB0eXBlczogeyB0eXBlOiBcIm9iamVjdFwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIG1hcCBvZiBwYXRoIOKGkiBDb2NvcyBkdW1wIHR5cGUgKGUuZy4gY2MuU3ByaXRlRnJhbWUpXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJ1cGRhdGVfbm9kZV9wcm9wZXJ0aWVzXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8dXVpZD5cIiwgcHJvcGVydGllczogeyBcImxheWVyXCI6IDI1LCBcIl9fY29tcHNfXy4wLmNvbnRlbnRTaXplXCI6IHsgd2lkdGg6IDM2MCwgaGVpZ2h0OiA2NDAgfSwgXCJfX2NvbXBzX18uMS5zcHJpdGVGcmFtZVwiOiB7IF9fdXVpZF9fOiBcIjxhc3NldC11dWlkPlwiIH0sIFwiX19jb21wc19fLjEuY29sb3JcIjogeyByOiAyNTUsIGc6IDI1NSwgYjogMjU1LCBhOiAyNTUgfSB9IH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiYWRkX2NvbXBvbmVudFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJBdHRhY2ggYSBjb21wb25lbnQgdG8gYSBub2RlXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IG5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgY29tcG9uZW50TmFtZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiRW5naW5lIGNvbXBvbmVudCBuYW1lLCBlLmcuIGNjLlNwcml0ZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiYWRkX2NvbXBvbmVudFwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPHV1aWQ+XCIsIGNvbXBvbmVudE5hbWU6IFwiY2MuU3ByaXRlXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9ub2RlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJlc29sdmUgYSBub2RlIFVVSUQgYnkgaXRzIGRpc3BsYXkgbmFtZSBpbiB0aGUgY3VycmVudCBzY2VuZVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIG5hbWU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIkhpZXJhcmNoeSBkaXNwbGF5IG5hbWUgdG8gc2VhcmNoIGZvclwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfbm9kZVwiLCBwYXlsb2FkOiB7IG5hbWU6IFwiQ2FudmFzXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV90cmVlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJldHVybiB0aGUgZnVsbCBub2RlIGhpZXJhcmNoeSBvZiB0aGUgYWN0aXZlIHNjZW5lXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV90cmVlXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfbm9kZV9pbmZvXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJldHVybiB0aGUgZW5naW5lIHNlcmlhbGl6YXRpb24gZHVtcCBmb3Igb25lIG5vZGU7IHVzZSBxdWVyeV9ub2RlX2luc3BlY3RvciBmb3IgSW5zcGVjdG9yLWFsaWduZWQgcGF0aHMgYW5kIHdyaXRhYmxlIGZpZWxkc1wiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgaW5zcGVjdG9yOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIldoZW4gdHJ1ZSwgaW5jbHVkZSBhIGNvbXBhY3QgaW5zcGVjdG9yLXN0eWxlIHN1bW1hcnlcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X25vZGVfaW5mb1wiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPHV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9ub2RlX2luc3BlY3RvclwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IGV2ZXJ5IHNldHRhYmxlIHByb3BlcnR5IGZvciB0aGUgbm9kZSBhbmQgaXRzIGNvbXBvbmVudHMgKHBhdGgsIHR5cGUsIGN1cnJlbnQgdmFsdWUpLCBhbGlnbmVkIHdpdGggdGhlIEluc3BlY3RvcjsgcGFzcyBlYWNoIHBhdGggdG8gdXBkYXRlX25vZGUgdG8gZWRpdFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgaW5jbHVkZUR1bXA6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiV2hlbiB0cnVlLCBhdHRhY2ggdGhlIGZ1bGwgZW5naW5lIGR1bXAgYXMgd2VsbFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfbm9kZV9pbnNwZWN0b3JcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjx1dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9uc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IGFzc2lnbmFibGUgYXNzZXRzIGZvciBhIHJlc291cmNlIHByb3BlcnR5IChzYW1lIGNob2ljZXMgYXMgdGhlIEluc3BlY3RvciBwaWNrZXIpOyB1c2UgYSByZXR1cm5lZCByb3cgaW5kZXggYXMgYXNzZXRJbmRleCBvciB0aGUgcGF0aCB3aGVuIGFzc2lnbmluZ1wiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgY29tcG9uZW50OiB7IHR5cGU6IFwibnVtYmVyIHwgc3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQ29tcG9uZW50IGluZGV4ICgwLWJhc2VkKSBvciB0eXBlIG5hbWU7IGlmIG9taXR0ZWQsIHRoZSBmaXJzdCBtYXRjaGluZyBwcm9wZXJ0eSBuYW1lIHdpbnNcIiB9LFxuICAgICAgICAgIHByb3BlcnR5OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJTZXJpYWxpemVkIHByb3BlcnR5IG5hbWUsIGUuZy4gc3ByaXRlRnJhbWVcIiB9LFxuICAgICAgICAgIGxpbWl0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiTWF4aW11bSByb3dzIHRvIHJldHVybjsgZGVmYXVsdCAyMDBcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnNcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIsIHByb3BlcnR5OiBcInNwcml0ZUZyYW1lXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzYXZlX3Byb2plY3RcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJTYXZlIHRoZSBhY3RpdmUgc2NlbmUgdG8gZGlzayAoc25hcHNob3QgdGhlbiBwZXJzaXN0KS4gVXNlcyBhbiBleHBsaWNpdCBwYXRoIG9ubHnigJRubyBTYXZlLUFzIGRpYWxvZy4gT21pdCBuYW1lIGFuZCBwYXRoIHRvIHdyaXRlIGRiOi8vYXNzZXRzL3NjZW5lcy9tYWluLnNjZW5lIChhdXRvbWF0aW9uIGRlZmF1bHQpLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJkYjovL2Fzc2V0cy8uLi4gb3IgYXNzZXRzLy4uLi9Gb28uc2NlbmU7IC5zY2VuZSBzdWZmaXggYWRkZWQgd2hlbiBtaXNzaW5nLiBBIGJhcmUgZmlsZW5hbWUgaXMgc2F2ZWQgdW5kZXIgYXNzZXRzL3NjZW5lcy9cIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIG5hbWU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJGaWxlbmFtZSB3aXRob3V0IGV4dGVuc2lvbjsgc2F2ZWQgYXMgYXNzZXRzL3NjZW5lcy88bmFtZT4uc2NlbmVcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInNhdmVfcHJvamVjdFwiLCBwYXlsb2FkOiB7IG5hbWU6IFwiTGV2ZWwyXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJnZXRfY29uc29sZV9sb2dzXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJlYWQgbG9nIGxpbmVzIGZyb20gdGhlIGVkaXRvciBDb25zb2xlIHBhbmVsXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgbGltaXQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJNYXhpbXVtIGVudHJpZXM7IG9taXQgZm9yIGFsbCBidWZmZXJlZCBsaW5lc1wiIH0sXG4gICAgICAgICAgc2luY2U6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJPbmx5IGVudHJpZXMgd2l0aCB0aW1lc3RhbXAgZ3JlYXRlciB0aGFuIHRoaXMgKG1pbGxpc2Vjb25kcylcIiB9LFxuICAgICAgICAgIHR5cGU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJTZXZlcml0eSBmaWx0ZXI6IGxvZyB8IGluZm8gfCB3YXJuIHwgZXJyb3JcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImdldF9jb25zb2xlX2xvZ3NcIiwgcGF5bG9hZDogeyBsaW1pdDogMTAwIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfYXNzZXRzXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlNlYXJjaCBwcm9qZWN0IGFzc2V0cyBieSBnbG9iLCBmaWxlIGV4dGVuc2lvbiwgYW5kL29yIENvY29zIHR5cGU7IGVhY2ggaGl0IGluY2x1ZGVzIFVVSUQsIGRiIFVSTCwgYW5kIHR5cGVcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBwYXR0ZXJuOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgICAgIFwiR2xvYiBzdWNoIGFzIGRiOi8vYXNzZXRzLyoqIG9yIGFzc2V0cy8qKjsgd2hlbiBlbXB0eSB0aGUgYnJpZGdlIG1heSBicm9hZGVuIHRoZSBzZWFyY2ggdG8gbGlzdCBwcm9qZWN0IGFzc2V0c1wiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgZXh0bmFtZToge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmcgfCBzdHJpbmdbXVwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiRmlsZSBleHRlbnNpb24gZmlsdGVyLCBlLmcuIC5wbmcgb3IgW1xcXCIucG5nXFxcIiwgXFxcIi5qcGdcXFwiXVwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgY2NUeXBlOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZyB8IHN0cmluZ1tdXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJDb2NvcyBhc3NldCB0eXBlIGZpbHRlciAoZW5naW5lIGNsYXNzIG5hbWUgb3Igc2NyaXB0IFVVSUQpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBsaW1pdDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk1heGltdW0gbnVtYmVyIG9mIHJlc3VsdHNcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwicXVlcnlfYXNzZXRzXCIsXG4gICAgICAgICAgcGF5bG9hZDogeyBwYXR0ZXJuOiBcImFzc2V0cy90ZXh0dXJlcy8qKlwiLCBleHRuYW1lOiBbXCIucG5nXCIsIFwiLmpwZ1wiXSwgbGltaXQ6IDUwIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInNldF9wYXJlbnRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiUmVwYXJlbnQgb25lIG9yIG1vcmUgbm9kZXMgdW5kZXIgYSBkaWZmZXJlbnQgcGFyZW50XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZHM6IHsgdHlwZTogXCJzdHJpbmcgfCBzdHJpbmdbXVwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTm9kZSBVVUlEKHMpIHRvIHJlcGFyZW50XCIgfSxcbiAgICAgICAgICBwYXJlbnQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5ldyBwYXJlbnQgbm9kZSBVVUlEXCIgfSxcbiAgICAgICAgICBrZWVwV29ybGRUcmFuc2Zvcm06IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUHJlc2VydmUgd29ybGQgcG9zaXRpb24vcm90YXRpb24vc2NhbGUgYWZ0ZXIgcmVwYXJlbnRpbmdcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInNldF9wYXJlbnRcIiwgcGF5bG9hZDogeyB1dWlkczogXCI8dXVpZD5cIiwgcGFyZW50OiBcIjxwYXJlbnQtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInNldF9ub2RlX29yZGVyXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlNldCBhIG5vZGUncyBzaWJsaW5nIGluZGV4IHVuZGVyIGl0cyBwYXJlbnQgKDAgPSBmaXJzdCBjaGlsZClcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSUQgdG8gcmVvcmRlclwiIH0sXG4gICAgICAgICAgcGFyZW50OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGFyZW50IFVVSUQ7IGluZmVycmVkIGZyb20gdGhlIG5vZGUgd2hlbiBvbWl0dGVkXCIgfSxcbiAgICAgICAgICBpbmRleDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IHNpYmxpbmcgaW5kZXggKDAtYmFzZWQpXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJzZXRfbm9kZV9vcmRlclwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgaW5kZXg6IDAgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJtb3ZlX25vZGVfb3JkZXJcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTW92ZSBhIG5vZGUgYW1vbmcgc2libGluZ3MgYnkgYSBzaWduZWQgc3RlcCBjb3VudCAobmVnYXRpdmUgdG93YXJkIGVhcmxpZXIgc2libGluZ3MsIHBvc2l0aXZlIHRvd2FyZCBsYXRlciBvbmVzKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRCB0byBtb3ZlXCIgfSxcbiAgICAgICAgICBwYXJlbnQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQYXJlbnQgVVVJRDsgaW5mZXJyZWQgZnJvbSB0aGUgbm9kZSB3aGVuIG9taXR0ZWRcIiB9LFxuICAgICAgICAgIG9mZnNldDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTnVtYmVyIG9mIHNpYmxpbmcgcG9zaXRpb25zIHRvIHNoaWZ0IChub24temVybyBpbnRlZ2VyKVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwibW92ZV9ub2RlX29yZGVyXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBvZmZzZXQ6IC0xIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwid2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2hcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJDb25maWd1cmUgY2MuV2lkZ2V0IGZvciBmdWxsLXJlY3Qgc3RyZXRjaCAoYWxsIGVkZ2VzIGFsaWduZWQsIGhvcml6b250YWwgYW5kIHZlcnRpY2FsIHN0cmV0Y2gsIG9wdGlvbmFsIG1hcmdpbnMpLiBUaGUgbm9kZSBtdXN0IGFscmVhZHkgaGF2ZSBjYy5XaWRnZXTigJRhZGQgaXQgd2l0aCBhZGRfY29tcG9uZW50IGZpcnN0IGlmIG1pc3NpbmdcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSUQgdGhhdCBvd25zIGNjLldpZGdldFwiIH0sXG4gICAgICAgICAgbGVmdDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkxlZnQgbWFyZ2luIGluIHBpeGVsczsgZGVmYXVsdCAwXCIgfSxcbiAgICAgICAgICByaWdodDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlJpZ2h0IG1hcmdpbiBpbiBwaXhlbHM7IGRlZmF1bHQgMFwiIH0sXG4gICAgICAgICAgdG9wOiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiVG9wIG1hcmdpbiBpbiBwaXhlbHM7IGRlZmF1bHQgMFwiIH0sXG4gICAgICAgICAgYm90dG9tOiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQm90dG9tIG1hcmdpbiBpbiBwaXhlbHM7IGRlZmF1bHQgMFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwid2lkZ2V0X3NldF9mdWxsX3N0cmV0Y2hcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIsIGxlZnQ6IDAsIHJpZ2h0OiAwLCB0b3A6IDAsIGJvdHRvbTogMCB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImR1cGxpY2F0ZV9ub2RlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkNsb25lIG5vZGUgc3VidHJlZShzKTsgcmVzcG9uc2UgaW5jbHVkZXMgVVVJRHMgb2YgdGhlIG5ldyByb290c1wiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWRzOiB7IHR5cGU6IFwic3RyaW5nIHwgc3RyaW5nW11cIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlJvb3Qgbm9kZSBVVUlEKHMpIHRvIGR1cGxpY2F0ZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiZHVwbGljYXRlX25vZGVcIiwgcGF5bG9hZDogeyB1dWlkczogXCI8dXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcIm9wZW5fc2NlbmVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiT3BlbiBhIC5zY2VuZSBhc3NldCBpbiB0aGUgZWRpdG9yIGJ5IGl0cyBhc3NldCBVVUlEXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVVVJRCBvZiB0aGUgc2NlbmUgYXNzZXQgKGRpc2NvdmVyIHZpYSBxdWVyeV9hc3NldHMgb24gKi5zY2VuZSlcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcIm9wZW5fc2NlbmVcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxzY2VuZS1hc3NldC11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfc2NlbmVzXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkxpc3Qgc2NlbmUgYXNzZXRzICguc2NlbmUpIHJlZ2lzdGVyZWQgaW4gdGhlIHByb2plY3RcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBsaW1pdDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk1heGltdW0gbnVtYmVyIG9mIHNjZW5lcyB0byByZXR1cm5cIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X3NjZW5lc1wiLCBwYXlsb2FkOiB7fSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZXRfYXNzZXRfcmVmZXJlbmNlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiQXNzaWduIGEgcmVzb3VyY2UgdG8gYSBjb21wb25lbnQgcHJvcGVydHkgdXNpbmcgYXNzZXRSZWYgKHsgX191dWlkX18gfSksIGFzc2V0VXVpZCwgb3IgYXNzZXRJbmRleCBmcm9tIHF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnMgKHByb2plY3QgZmlsZSBwYXRocyBhcmUgbm90IGFjY2VwdGVkKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBub2RlIFVVSUQgKHNlZSB2YWx1ZV90eXBlcy51dWlkKVwiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQnJpZGdlIHBhdGg6IGNvbXBvbmVudHMvPGk+L19fdmFsdWVfXy88bmFtZT4sIGUuZy4gY29tcG9uZW50cy8wL19fdmFsdWVfXy9zcHJpdGVGcmFtZVwiIH0sXG4gICAgICAgICAgYXNzZXRVdWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQmFyZSBhc3NldCBVVUlEIHN0cmluZ1wiIH0sXG4gICAgICAgICAgYXNzZXRSZWY6IHsgdHlwZTogXCJvYmplY3RcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSZWZlcmVuY2Ugb2JqZWN0IHdpdGggX191dWlkX18sIGUuZy4geyBfX3V1aWRfXzogXFxcIi4uLlxcXCIgfVwiIH0sXG4gICAgICAgICAgYXNzZXRSZWZKc29uOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiSlNPTi1lbmNvZGVkIHJlZmVyZW5jZTsgcGFyc2VkIG9iamVjdCBtdXN0IGNvbnRhaW4gX191dWlkX19cIiB9LFxuICAgICAgICAgIGFzc2V0SW5kZXg6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCIwLWJhc2VkIHJvdyBmcm9tIHF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnM7IHBhdGggaXMgcmVxdWlyZWQgd2l0aCB0aGlzIG9wdGlvblwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDoge1xuICAgICAgICAgIGFjdGlvbjogXCJzZXRfYXNzZXRfcmVmZXJlbmNlXCIsXG4gICAgICAgICAgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIsIHBhdGg6IFwiY29tcG9uZW50cy8wL19fdmFsdWVfXy9zcHJpdGVGcmFtZVwiLCBhc3NldFV1aWQ6IFwiPHNwcml0ZWZyYW1lLWFzc2V0LXV1aWQ+XCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwic2V0X2NvbXBvbmVudF9wcm9wZXJ0eVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlNldCBhIHNpbmdsZSBjb21wb25lbnQgcHJvcGVydHkgYnkgaW5kZXggb3IgdHlwZSBuYW1lLiBGb3IgYXNzZXQtYmFja2VkIGZpZWxkcyB1c2UgdmFsdWUgKFVVSUQgb3IgeyBfX3V1aWRfXyB9KSBvciBhc3NldEluZGV4IGZyb20gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9uc+KAlGRvIG5vdCBwYXNzIHByb2plY3QgZmlsZSBwYXRocy4gQWRkIGNjLlNwcml0ZSBiZWZvcmUgYXNzaWduaW5nIHNwcml0ZSBwcm9wZXJ0aWVzLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBub2RlIFVVSUQgKHNlZSB2YWx1ZV90eXBlcy51dWlkKVwiIH0sXG4gICAgICAgICAgY29tcG9uZW50OiB7IHR5cGU6IFwibnVtYmVyIHwgc3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJDb21wb25lbnQgaW5kZXggKDAtYmFzZWQpIG9yIHJlZ2lzdGVyZWQgdHlwZSBuYW1lIChlLmcuIGNjLlNwcml0ZSlcIiB9LFxuICAgICAgICAgIHByb3BlcnR5OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJTZXJpYWxpemVkIHByb3BlcnR5IG5hbWUsIGUuZy4gc3RyaW5nLCBzcHJpdGVGcmFtZSwgY29sb3JcIiB9LFxuICAgICAgICAgIHZhbHVlOiB7IHR5cGU6IFwiYW55XCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiTGl0ZXJhbCB2YWx1ZSwgVVVJRCBzdHJpbmcsIG9yIHsgX191dWlkX18gfTsgb21pdCBvbmx5IHdoZW4gdXNpbmcgYXNzZXRJbmRleCBhbG9uZSBmb3IgYSByZXNvdXJjZSBwcm9wZXJ0eVwiIH0sXG4gICAgICAgICAgdmFsdWVKc29uOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiSlNPTi1lbmNvZGVkIHZhbHVlOyBlbWJlZGRlZCBhc3NldCByZWZzIG11c3QgdXNlIF9fdXVpZF9fXCIgfSxcbiAgICAgICAgICBhc3NldEluZGV4OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiMC1iYXNlZCByb3cgZnJvbSBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zIChyZXNvdXJjZSBwcm9wZXJ0aWVzIHdoZW4gdmFsdWUgaXMgb21pdHRlZClcIiB9LFxuICAgICAgICAgIHR5cGU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCBDb2NvcyBkdW1wIHR5cGUgdG8gcGFpciB3aXRoIHZhbHVlLCBlLmcuIGNjLlNwcml0ZUZyYW1lXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInNldF9jb21wb25lbnRfcHJvcGVydHlcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgY29tcG9uZW50OiBcImNjLlNwcml0ZVwiLCBwcm9wZXJ0eTogXCJzcHJpdGVGcmFtZVwiLCB2YWx1ZTogeyBfX3V1aWRfXzogXCI8c3ByaXRlZnJhbWUtYXNzZXQtdXVpZD5cIiB9IH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X3Byb2plY3RfY29uZmlnXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJlYWQgYSBwcm9qZWN0IHNldHRpbmdzIHBhY2thZ2UgKGUuZy4gZW5naW5lLCBwcm9qZWN0LCBidWlsZGVyLCBwYWNrYWdlcylcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBrZXk6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlNldHRpbmdzIHBhY2thZ2UgaWQgKEVkaXRvci5Qcm9qZWN0IEFQSSBrZXkpXCIgfSxcbiAgICAgICAgICBwYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiRG90IG9yIHNsYXNoIHBhdGggaW5zaWRlIHRoZSBwYWNrYWdlOyBvbWl0IHRvIHJldHVybiB0aGUgd2hvbGUgb2JqZWN0XCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9wcm9qZWN0X2NvbmZpZ1wiLCBwYXlsb2FkOiB7IGtleTogXCJlbmdpbmVcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInNldF9wcm9qZWN0X2NvbmZpZ1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJXcml0ZSBhIHByb2plY3Qgc2V0dGluZyB2YWx1ZSBhdCBwYWNrYWdlIGtleSBhbmQgcGF0aFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIGtleTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiU2V0dGluZ3MgcGFja2FnZSBpZFwiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IHBhdGg7IG5lc3RlZCBvYmplY3RzIGluIHZhbHVlIGFyZSBmbGF0dGVuZWQgdG8gbXVsdGlwbGUgbGVhZiB3cml0ZXNcIiB9LFxuICAgICAgICAgIHZhbHVlOiB7IHR5cGU6IFwiYW55XCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOZXcgdmFsdWU6IHNjYWxhciBvciBvYmplY3QgKG9iamVjdCB2YWx1ZXMgZXhwYW5kIHRvIGNoaWxkIHBhdGhzKVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwic2V0X3Byb2plY3RfY29uZmlnXCIsIHBheWxvYWQ6IHsga2V5OiBcInByb2plY3RcIiwgcGF0aDogXCJnZW5lcmFsLmRlc2lnblJlc29sdXRpb25cIiwgdmFsdWU6IHsgd2lkdGg6IDM2MCwgaGVpZ2h0OiA2NDAsIGZpdFdpZHRoOiBmYWxzZSwgZml0SGVpZ2h0OiB0cnVlIH0gfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjbGVhcl9zY2VuZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJEZWxldGUgZXZlcnkgY2hpbGQgb2YgdGhlIHNjZW5lIHJvb3Qgbm9kZSAodGhlIHJvb3QgaXRzZWxmIHJlbWFpbnMpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJjbGVhcl9zY2VuZVwiIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNsZWFyX3NlbGVjdGlvblwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJDbGVhciB0aGUgZWRpdG9yIHNlbGVjdGlvbiAobm9kZXMgYW5kIHJlbGF0ZWQgb2JqZWN0cylcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHt9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImNsZWFyX3NlbGVjdGlvblwiIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNsZWFyX2NvbnNvbGVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQ2xlYXIgdGhlIGVkaXRvciBDb25zb2xlIHBhbmVsIG91dHB1dFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHJlZ2V4OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiV2hlbiBzZXQsIG9ubHkgbGluZXMgbWF0Y2hpbmcgdGhpcyByZWdleCBhcmUgY2xlYXJlZFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY2xlYXJfY29uc29sZVwiIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNsZWFyX2NvbnNvbGVfbG9nc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJBbGlhcyBvZiBjbGVhcl9jb25zb2xlXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJjbGVhcl9jb25zb2xlX2xvZ3NcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJyZWZyZXNoX2Fzc2V0c1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZWZyZXNoIHRoZSBhc3NldCBkYXRhYmFzZSBmb3IgYSBmb2xkZXIgb3IgdGhlIGVudGlyZSBsaWJyYXJ5XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkZvbGRlciBvciBhc3NldCBVUkwgdG8gcmVmcmVzaDsgb21pdCBmb3IgYSBmdWxsLWxpYnJhcnkgcmVmcmVzaFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicmVmcmVzaF9hc3NldHNcIiwgcGF5bG9hZDogeyBwYXRoOiBcImFzc2V0c1wiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicmVpbXBvcnRfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiRm9yY2UgdGhlIGltcG9ydGVyIHRvIHJ1biBhZ2FpbiBmb3IgYW4gYXNzZXRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJyZWltcG9ydF9hc3NldFwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPGFzc2V0LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjcmVhdGVfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQ3JlYXRlIGEgbmV3IGZpbGUgdW5kZXIgdGhlIHByb2plY3QgYXNzZXRzIHRyZWVcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJEZXN0aW5hdGlvbjogYXNzZXRzLy4uLiwgZGI6Ly9hc3NldHMvLi4uLCBvciByZWxhdGl2ZSB1bmRlciBhc3NldHMvIChub3JtYWxpemVkIHRvIGRiOi8vIGZvciB0aGUgZWRpdG9yIEFQSSlcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGNvbnRlbnQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkluaXRpYWwgZmlsZSBib2R5IGFzIFVURi04IHRleHRcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIG92ZXJ3cml0ZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSZXBsYWNlIHRoZSBmaWxlIHdoZW4gaXQgYWxyZWFkeSBleGlzdHNcIiB9LFxuICAgICAgICAgIHJlbmFtZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQaWNrIGEgbm9uLWNvbmZsaWN0aW5nIG5hbWUgYXV0b21hdGljYWxseVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY3JlYXRlX2Fzc2V0XCIsIHBheWxvYWQ6IHsgcGF0aDogXCJhc3NldHMvY29uZmlnLmpzb25cIiwgY29udGVudDogXCJ7fVwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiZGVsZXRlX2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJlbW92ZSBhbiBhc3NldCBmcm9tIHRoZSBwcm9qZWN0IGJ5IFVVSUQgb3IgcGF0aFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEIChwcm92aWRlIHV1aWQgb3IgcGF0aDsgdXVpZCB0YWtlcyBwcmVjZWRlbmNlIGlmIGJvdGggYXJlIHNldClcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJQcm9qZWN0LXJlbGF0aXZlIGFzc2V0IHBhdGggd2hlbiB1dWlkIGlzIG5vdCB1c2VkXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcImRlbGV0ZV9hc3NldFwiLFxuICAgICAgICAgIHBheWxvYWQ6IHsgcGF0aDogXCJhc3NldHMvb2xkL2NvbmZpZy5qc29uXCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY29weV9hc3NldFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJEdXBsaWNhdGUgYW4gYXNzZXQgdG8gYW5vdGhlciBsb2NhdGlvblwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHNyYzoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiU291cmNlIFVVSUQgb3IgcHJvamVjdC1yZWxhdGl2ZSBwYXRoXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBkZXN0OiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJEZXN0aW5hdGlvbiBwYXRoIHJlbGF0aXZlIHRvIHRoZSBwcm9qZWN0IHJvb3RcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIG92ZXJ3cml0ZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSZXBsYWNlIGRlc3RpbmF0aW9uIHdoZW4gaXQgZXhpc3RzXCIgfSxcbiAgICAgICAgICByZW5hbWU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGljayBhIG5vbi1jb25mbGljdGluZyBkZXN0aW5hdGlvbiBuYW1lXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJjb3B5X2Fzc2V0XCIsIHBheWxvYWQ6IHsgc3JjOiBcImFzc2V0cy9hLnBuZ1wiLCBkZXN0OiBcImFzc2V0cy9iLnBuZ1wiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwibW92ZV9hc3NldFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJNb3ZlIG9yIHJlbmFtZSBhbiBhc3NldCB3aXRoaW4gdGhlIHByb2plY3RcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBzcmM6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlNvdXJjZSBVVUlEIG9yIHByb2plY3QtcmVsYXRpdmUgcGF0aFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgZGVzdDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiVGFyZ2V0IHBhdGggcmVsYXRpdmUgdG8gdGhlIHByb2plY3Qgcm9vdFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgb3ZlcndyaXRlOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlJlcGxhY2UgZGVzdGluYXRpb24gd2hlbiBpdCBleGlzdHNcIiB9LFxuICAgICAgICAgIHJlbmFtZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQaWNrIGEgbm9uLWNvbmZsaWN0aW5nIGRlc3RpbmF0aW9uIG5hbWVcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcIm1vdmVfYXNzZXRcIiwgcGF5bG9hZDogeyBzcmM6IFwiYXNzZXRzL29sZC5qc29uXCIsIGRlc3Q6IFwiYXNzZXRzL25ldy5qc29uXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9hc3NldF9pbmZvXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJldHVybiBtZXRhZGF0YSBmb3Igb25lIGFzc2V0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkFzc2V0IFVVSUQgKHV1aWQgb3IgcGF0aCByZXF1aXJlZDsgdXVpZCB3aW5zIGlmIGJvdGgpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiUHJvamVjdC1yZWxhdGl2ZSBwYXRoIHdoZW4gdXVpZCBpcyBvbWl0dGVkXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInF1ZXJ5X2Fzc2V0X2luZm9cIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL2RhdGEvY29uZmlnLmpzb25cIiB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJvcGVuX2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIk9wZW4gYW4gYXNzZXQgaW4gdGhlIGFwcHJvcHJpYXRlIGVkaXRvciBpbnNwZWN0b3JcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJvcGVuX2Fzc2V0XCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8YXNzZXQtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInNhdmVfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiT3ZlcndyaXRlIGFuIGFzc2V0IGZpbGUgb24gZGlzayB3aXRoIG5ldyB0ZXh0IGNvbnRlbnRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRCAodXVpZCBvciBwYXRoIHJlcXVpcmVkOyB1dWlkIHdpbnMgaWYgYm90aClcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJQcm9qZWN0LXJlbGF0aXZlIHBhdGggd2hlbiB1dWlkIGlzIG9taXR0ZWRcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGNvbnRlbnQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkZ1bGwgcmVwbGFjZW1lbnQgZmlsZSBib2R5XCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInNhdmVfYXNzZXRcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL2RhdGEvY29uZmlnLmpzb25cIiwgY29udGVudDogXCJ7IFxcXCJkZWJ1Z1xcXCI6IHRydWUgfVwiIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNsZWFyX2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlRydW5jYXRlIG9yIHJlcGxhY2UgYW4gYXNzZXQgZmlsZSBib2R5IHdpdGhvdXQgZGVsZXRpbmcgdGhlIGFzc2V0IGVudHJ5XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkFzc2V0IFVVSUQgKHV1aWQgb3IgcGF0aCByZXF1aXJlZDsgdXVpZCB3aW5zIGlmIGJvdGgpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiUHJvamVjdC1yZWxhdGl2ZSBwYXRoIHdoZW4gdXVpZCBpcyBvbWl0dGVkXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBjb250ZW50OiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiT3B0aW9uYWwgcmVwbGFjZW1lbnQgdGV4dCBhZnRlciBjbGVhcjsgZGVmYXVsdHMgdG8gZW1wdHkgc3RyaW5nXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcImNsZWFyX2Fzc2V0XCIsXG4gICAgICAgICAgcGF5bG9hZDogeyBwYXRoOiBcImFzc2V0cy9kYXRhL2NvbmZpZy5qc29uXCIsIGNvbnRlbnQ6IFwie31cIiB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9hc3NldF9kZXBlbmRlbmNpZXNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBhc3NldHMgdGhpcyBhc3NldCBkZXBlbmRzIG9uXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRCBvciBwcm9qZWN0LXJlbGF0aXZlIHBhdGhcIiB9LFxuICAgICAgICAgIHR5cGU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJEZXBlbmRlbmN5IGtpbmQ6IGFzc2V0IHwgc2NyaXB0IHwgYWxsXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9hc3NldF9kZXBlbmRlbmNpZXNcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxhc3NldC11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfYXNzZXRfdXNlcnNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBhc3NldHMgdGhhdCByZWZlcmVuY2UgdGhlIGdpdmVuIGFzc2V0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRCBvciBwcm9qZWN0LXJlbGF0aXZlIHBhdGhcIiB9LFxuICAgICAgICAgIHR5cGU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSZWZlcmVuY2Uga2luZDogYXNzZXQgfCBzY3JpcHQgfCBhbGxcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X2Fzc2V0X3VzZXJzXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8YXNzZXQtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInVuZG9cIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiVW5kbyB0aGUgbW9zdCByZWNlbnQgZWRpdG9yIHVuZG9hYmxlIGFjdGlvblwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwidW5kb1wiIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInJlZG9cIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiUmVkbyB0aGUgbGFzdCB1bmRvbmUgZWRpdG9yIGFjdGlvblwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicmVkb1wiIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImluc3RhbnRpYXRlX3ByZWZhYlwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIkNyZWF0ZSBhIHNjZW5lIGluc3RhbmNlIGZyb20gYSAucHJlZmFiIGFzc2V0LiBTdXBwbHkgcHJlZmFiVXVpZCBvciBwcmVmYWJQYXRoIChhbGlhcyBhc3NldFBhdGgpLiBUaGUgYnJpZGdlIHRyaWVzIGNvbXBhdGlibGUgZWRpdG9yIGNyZWF0ZS1ub2RlIHBheWxvYWRzLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHByZWZhYlV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJVVUlEIG9mIHRoZSAucHJlZmFiIGFzc2V0IGZyb20gcXVlcnlfYXNzZXRzXCIgfSxcbiAgICAgICAgICBwcmVmYWJQYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUHJvamVjdCBwYXRoIHN1Y2ggYXMgYXNzZXRzL3ByZWZhYnMvSGVyby5wcmVmYWJcIiB9LFxuICAgICAgICAgIGFzc2V0UGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlNhbWUgYXMgcHJlZmFiUGF0aFwiIH0sXG4gICAgICAgICAgcGFyZW50OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGFyZW50IG5vZGUgVVVJRDsgb21pdCB0byBwYXJlbnQgdW5kZXIgdGhlIHNjZW5lIHJvb3RcIiB9LFxuICAgICAgICAgIG5hbWU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCBuZXcgbmFtZSBmb3IgdGhlIGluc3RhbnRpYXRlZCByb290IG5vZGVcIiB9LFxuICAgICAgICAgIHBvc2l0aW9uOiB7XG4gICAgICAgICAgICB0eXBlOiBcIm9iamVjdFwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiT3B0aW9uYWwgeyB4LCB5LCB6PyB9IGFwcGxpZWQgdG8gdGhlIG5ldyByb290IGFmdGVyIGNyZWF0aW9uXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJpbnN0YW50aWF0ZV9wcmVmYWJcIiwgcGF5bG9hZDogeyBwcmVmYWJQYXRoOiBcImFzc2V0cy9wcmVmYWJzL0hlcm8ucHJlZmFiXCIsIHBhcmVudDogXCI8cGFyZW50LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJidWlsZF9wcm9qZWN0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlN0YXJ0IGEgQ29jb3MgQ3JlYXRvciBidWlsZCBmb3IgdGhlIG9wZW4gcHJvamVjdFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHBsYXRmb3JtOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQnVpbGQgdGVtcGxhdGUgbmFtZTsgZGVmYXVsdCB3ZWItbW9iaWxlXCIgfVxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImJ1aWxkX3Byb2plY3RcIiwgcGF5bG9hZDogeyBwbGF0Zm9ybTogXCJ3ZWItbW9iaWxlXCIgfSB9XG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNyZWF0ZV9wcmVmYWJcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJTZXJpYWxpemUgYSBzY2VuZSBub2RlIHN1YnRyZWUgdG8gYSBuZXcgLnByZWZhYiB1bmRlciBhc3NldHMvIChkYjovLyBVUkwpLiBSZWZyZXNoZXMgdGhlIGRlc3RpbmF0aW9uIGZvbGRlciBpbiB0aGUgYXNzZXQgZGF0YWJhc2U7IGNhbGwgc2F2ZV9wcm9qZWN0IHRvIHBlcnNpc3QgdGhlIHNjZW5lLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSb290IG5vZGUgVVVJRCB0byBleHBvcnQgKG9yIHVzZSBub2RlVXVpZClcIiB9LFxuICAgICAgICAgIG5vZGVVdWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQWxpYXMgb2YgdXVpZFwiIH0sXG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiT3V0cHV0IHBhdGggc3VjaCBhcyBhc3NldHMvcHJlZmFicy9OYW1lLnByZWZhYiBvciBkYjovL2Fzc2V0cy8uLi47IC5wcmVmYWIgc3VmZml4IGFkZGVkIHdoZW4gbWlzc2luZ1wiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY3JlYXRlX3ByZWZhYlwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgcGF0aDogXCJhc3NldHMvcHJlZmFicy9NeU5vZGUucHJlZmFiXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjcmVhdGVfc3ByaXRlX2ZyYW1lX2FuaW1hdGlvblwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIkF1dGhvciBhIDJEIGZsaXAtYm9vayBBbmltYXRpb25DbGlwICguYW5pbSkgdGhhdCBhbmltYXRlcyBjYy5TcHJpdGUuc3ByaXRlRnJhbWUuIFdyaXRlcyBzZXJpYWxpemVkIGNsaXAgSlNPTiB1bmRlciBhc3NldHMvIGFuZCBjYW4gYXNzaWduIGNjLkFuaW1hdGlvbi5kZWZhdWx0Q2xpcCBvbiBhIHRhcmdldCBub2RlLiBUaGUgU3ByaXRlIG11c3QgbGl2ZSBvbiB0aGUgc2FtZSBub2RlIGFzIGNjLkFuaW1hdGlvbiBvciBvbiBhIGNoaWxkIG5hbWVkIGJ5IHNwcml0ZU5vZGVQYXRoLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIGZyYW1lczoge1xuICAgICAgICAgICAgdHlwZTogXCJhcnJheVwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICAgICAgXCJPcmRlcmVkIGZyYW1lczogcHJvamVjdCBwYXRocyB0byB0ZXh0dXJlcyBvciBTcHJpdGVGcmFtZSBhc3NldHMsIG9yIFNwcml0ZUZyYW1lIFVVSURzOyBpbWFnZXMgcmVzb2x2ZSB0byBTcHJpdGVGcmFtZSBzdWItYXNzZXRzXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPdXRwdXQgY2xpcCBwYXRoLCBlLmcuIGFzc2V0cy9hbmltYXRpb25zL3J1bi5hbmltXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBmcHM6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQbGF5YmFjayByYXRlIGluIGZyYW1lcyBwZXIgc2Vjb25kOyBkZWZhdWx0IDEyXCIgfSxcbiAgICAgICAgICB3cmFwTW9kZToge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkNsaXAgd3JhcCBtb2RlOiBsb29wIHwgbm9ybWFsOyBkZWZhdWx0IGxvb3BcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGNsaXBOYW1lOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQ2xpcCBkaXNwbGF5IG5hbWU7IGRlZmF1bHRzIHRvIHRoZSBmaWxlIG5hbWUgc3RlbVwiIH0sXG4gICAgICAgICAgc3ByaXRlTm9kZVBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJDaGlsZCBwYXRoIGZyb20gdGhlIEFuaW1hdGlvbiBob3N0IHdoZW4gY2MuU3ByaXRlIGlzIG5vdCBvbiB0aGUgc2FtZSBub2RlIChlLmcuIEljb24pXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBzcHJpdGVDaGlsZFBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJBbGlhcyBvZiBzcHJpdGVOb2RlUGF0aFwiIH0sXG4gICAgICAgICAgbm9kZVV1aWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJTY2VuZSBub2RlIHRoYXQgb3ducyBvciB3aWxsIHJlY2VpdmUgY2MuQW5pbWF0aW9uOyB3aGVuIHNldCwgZGVmYXVsdENsaXAgcG9pbnRzIHRvIHRoZSBuZXcgY2xpcFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgdXVpZDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkFsaWFzIG9mIG5vZGVVdWlkIGZvciB3aXJpbmdcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHBsYXlPbkxvYWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwiYm9vbGVhblwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiV2hlbiB3aXJpbmcgQW5pbWF0aW9uLCBhbHNvIHNldCBwbGF5T25Mb2FkIChkZWZhdWx0IHRydWUpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBvdmVyd3JpdGU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmVwbGFjZSBhbiBleGlzdGluZyBmaWxlIGF0IHBhdGhcIiB9LFxuICAgICAgICAgIHJlbmFtZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQaWNrIGEgbm9uLWNvbmZsaWN0aW5nIG91dHB1dCBuYW1lXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcImNyZWF0ZV9zcHJpdGVfZnJhbWVfYW5pbWF0aW9uXCIsXG4gICAgICAgICAgcGF5bG9hZDoge1xuICAgICAgICAgICAgZnJhbWVzOiBbXCJhc3NldHMvdGV4dHVyZXMvaGVyb18wMS5wbmdcIiwgXCJhc3NldHMvdGV4dHVyZXMvaGVyb18wMi5wbmdcIl0sXG4gICAgICAgICAgICBwYXRoOiBcImFzc2V0cy9hbmltYXRpb25zL2hlcm9fcnVuLmFuaW1cIixcbiAgICAgICAgICAgIGZwczogMTIsXG4gICAgICAgICAgICBub2RlVXVpZDogXCI8bm9kZS13aXRoLXNwcml0ZT5cIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICBdLFxuICB9O1xufSJdfQ==