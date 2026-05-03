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
                description: "Attach a component to a node. Engine: pass cc.* (e.g. cc.Sprite). Custom TS/JS: pass script asset uuid, project path (assets/.../Foo.ts or db://...), or a unique basename for Foo.ts/.js under assets. After create-component the bridge re-queries the node: if the dump shows no new component (or script uuid not referenced), returns status error—custom scripts must compile and extend Component. Use skip_verify=true only as an escape hatch.",
                payload_schema: {
                    uuid: { type: "string", required: true, description: "Target node UUID" },
                    componentName: {
                        type: "string",
                        required: true,
                        description: "cc.* for built-ins; or script uuid; or assets/.../MyScript.ts; or unique MyScript matching a single MyScript.ts/.js (ambiguous basenames return an error listing paths)",
                    },
                    skip_verify: {
                        type: "boolean",
                        required: false,
                        description: "If true, skip post-create dump verification (legacy behavior; not recommended)",
                    },
                },
                example_request: { action: "add_component", payload: { uuid: "<uuid>", componentName: "cc.Sprite" } },
            },
            {
                name: "remove_component",
                description: "Remove one component from a node using scene.remove-component. Pass componentUuid from query_node dump (component instance id), or node uuid + componentIndex (0-based). Prefer undo in editor for complex cases.",
                payload_schema: {
                    uuid: { type: "string", required: false, description: "Node UUID (required when using componentIndex)" },
                    componentIndex: { type: "number", required: false, description: "0-based index in node __comps__ list" },
                    componentUuid: {
                        type: "string",
                        required: false,
                        description: "Component instance UUID from serialized dump (alternative to uuid + componentIndex)",
                    },
                },
                example_request: { action: "remove_component", payload: { uuid: "<node-uuid>", componentIndex: 2 } },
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
                description: "Return the full node hierarchy of the active scene. Optional scene_asset_uuid: opens that .scene asset first (same as open_scene), then queries the tree—editor active scene changes; response includes scene_opened when used.",
                payload_schema: {
                    scene_asset_uuid: {
                        type: "string",
                        required: false,
                        description: "Scene asset UUID; if set, calls open-scene before query-node-tree",
                    },
                },
                example_request: { action: "query_tree", payload: {} },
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
                description: "List settable properties from the serialized dump: node keys plus each component’s type (via __type__/type like query_tree) and properties under value/__value__ when present; paths are suitable for update_node",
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
                description: "Save the active scene to disk (snapshot then persist). No Save-As dialog. With no path/name: prefers last MCP open_scene / query_tree(scene_asset_uuid) target, then editor scene Selection if available, else assets/scenes/main.scene (response includes implicit_save_source).",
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
                name: "list_project_config_packages",
                description: "Return a static list of common Editor project query-config package ids (engine, project, builder, …); not exhaustive for every Creator version. Use query_project_config with key for each package you need.",
                payload_schema: {},
                example_request: { action: "list_project_config_packages" },
            },
            {
                name: "query_project_config",
                description: "Read one project settings package; key is required (Editor Message API). See list_project_config_packages for common keys.",
                payload_schema: {
                    key: { type: "string", required: true, description: "Settings package id (required); try list_project_config_packages" },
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
                name: "query_prefabs",
                description: "List project .prefab assets via asset-db (same data shape as query_assets with extname .prefab). Optional glob pattern and limit.",
                payload_schema: {
                    pattern: {
                        type: "string",
                        required: false,
                        description: "Optional glob, e.g. db://assets/prefabs/**",
                    },
                    limit: { type: "number", required: false, description: "Max rows; default all returned by engine, capped at 2000 when set" },
                },
                example_request: { action: "query_prefabs", payload: { pattern: "db://assets/prefabs/**", limit: 100 } },
            },
            {
                name: "query_prefab",
                description: "Read one prefab asset: validates type is Prefab, returns query-asset-info payload. Optional dependency / user lists (same as query_asset_dependencies / query_asset_users).",
                payload_schema: {
                    prefabUuid: { type: "string", required: false, description: "Prefab asset uuid (alias: assetUuid)" },
                    assetUuid: { type: "string", required: false, description: "Same as prefabUuid" },
                    path: { type: "string", required: false, description: "Project path or db:// URL to the .prefab" },
                    prefabPath: { type: "string", required: false, description: "Alias of path" },
                    include_dependencies: {
                        type: "boolean",
                        required: false,
                        description: "When true, include dependencies array",
                    },
                    dep_type: {
                        type: "string",
                        required: false,
                        description: "asset | script | all when include_dependencies (default asset)",
                    },
                    include_users: {
                        type: "boolean",
                        required: false,
                        description: "When true, include referencing assets",
                    },
                    users_type: {
                        type: "string",
                        required: false,
                        description: "asset | script | all when include_users (default asset)",
                    },
                },
                example_request: { action: "query_prefab", payload: { prefabPath: "assets/prefabs/Hero.prefab", include_dependencies: true } },
            },
            {
                name: "update_prefab",
                description: "Overwrite an existing .prefab from the current scene subtree rooted at uuid/nodeUuid (scene create-prefab to same asset url). Target prefab must already exist; use create_prefab for new files.",
                payload_schema: {
                    uuid: { type: "string", required: false, description: "Hierarchy root node UUID to serialize (or nodeUuid)" },
                    nodeUuid: { type: "string", required: false, description: "Alias of uuid" },
                    prefabUuid: { type: "string", required: false, description: "Existing prefab asset uuid to overwrite" },
                    prefabPath: { type: "string", required: false, description: "Existing .prefab path or db:// URL" },
                    targetPath: { type: "string", required: false, description: "Alias of prefabPath" },
                },
                example_request: {
                    action: "update_prefab",
                    payload: { uuid: "<node-uuid>", prefabPath: "assets/prefabs/Hero.prefab" },
                },
            },
            {
                name: "delete_prefab",
                description: "Delete a .prefab asset after validating its type (prefer over delete_asset when you want a Prefab-only guard).",
                payload_schema: {
                    prefabUuid: { type: "string", required: false, description: "Prefab asset uuid (alias: assetUuid)" },
                    assetUuid: { type: "string", required: false, description: "Same as prefabUuid" },
                    path: { type: "string", required: false, description: "Path or db:// to .prefab" },
                    prefabPath: { type: "string", required: false, description: "Alias of path" },
                },
                example_request: { action: "delete_prefab", payload: { prefabUuid: "<prefab-asset-uuid>" } },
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYWN0aW9ucy1zY2hlbWEuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi9zb3VyY2UvYWN0aW9ucy1zY2hlbWEudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFDQSx3Q0F3eEJDO0FBenhCRCwyRUFBMkU7QUFDM0UsU0FBZ0IsY0FBYztJQWlCNUIsTUFBTSxJQUFJLEdBQUcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxXQUFXLElBQUksT0FBTyxDQUFDO0lBQ2hELE9BQU87UUFDTCxRQUFRLEVBQUUsb0JBQW9CLElBQUksVUFBVTtRQUM1QyxRQUFRLEVBQ04sb09BQW9PLElBQUksNk9BQTZPO1FBQ3ZkLFdBQVcsRUFBRTtZQUNYLElBQUksRUFDRix3SkFBd0o7WUFDMUosUUFBUSxFQUNOLHlHQUF5RztTQUM1RztRQUNELHlCQUF5QixFQUFFO1lBQ3pCLGlCQUFpQixFQUNmLDBKQUEwSjtZQUM1SixXQUFXLEVBQ1QsNE9BQTRPO1lBQzlPLHNCQUFzQixFQUNwQix3V0FBd1c7U0FDM1c7UUFDRCxPQUFPLEVBQUU7WUFDUDtnQkFDRSxJQUFJLEVBQUUsTUFBTTtnQkFDWixXQUFXLEVBQ1QsbUhBQW1IO2dCQUNySCxjQUFjLEVBQUUsRUFBRTtnQkFDbEIsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLE1BQU0sRUFBRTthQUNwQztZQUNEO2dCQUNFLElBQUksRUFBRSxzQkFBc0I7Z0JBQzVCLFdBQVcsRUFDVCwwTEFBMEw7Z0JBQzVMLGNBQWMsRUFBRSxFQUFFO2dCQUNsQixlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsc0JBQXNCLEVBQUU7YUFDcEQ7WUFDRDtnQkFDRSxJQUFJLEVBQUUsd0JBQXdCO2dCQUM5QixXQUFXLEVBQ1Qsd01BQXdNO2dCQUMxTSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx1Q0FBdUMsRUFBRTtvQkFDL0YsR0FBRyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxtRUFBbUUsRUFBRTtvQkFDMUgsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxxQ0FBcUMsRUFBRTtpQkFDOUY7Z0JBQ0QsZUFBZSxFQUFFO29CQUNmLE1BQU0sRUFBRSx3QkFBd0I7b0JBQ2hDLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxjQUFjLEVBQUU7aUJBQ2xDO2FBQ0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUsMkJBQTJCO2dCQUNqQyxXQUFXLEVBQ1QscUlBQXFJO2dCQUN2SSxjQUFjLEVBQUU7b0JBQ2QsS0FBSyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx5REFBeUQsRUFBRTtvQkFDbEgsS0FBSyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxzREFBc0QsRUFBRTtvQkFDL0csWUFBWSxFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSwwQ0FBMEMsRUFBRTtpQkFDNUc7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLDJCQUEyQixFQUFFLE9BQU8sRUFBRSxFQUFFLEtBQUssRUFBRSxFQUFFLEVBQUUsRUFBRTthQUNqRjtZQUNEO2dCQUNFLElBQUksRUFBRSxhQUFhO2dCQUNuQixXQUFXLEVBQUUsdUNBQXVDO2dCQUNwRCxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSwrQkFBK0IsRUFBRTtvQkFDdkYsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx1REFBdUQsRUFBRTtpQkFDbEg7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGFBQWEsRUFBRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLE1BQU0sRUFBRSxTQUFTLEVBQUUsRUFBRTthQUMzRjtZQUNEO2dCQUNFLElBQUksRUFBRSxhQUFhO2dCQUNuQixXQUFXLEVBQUUsc0NBQXNDO2dCQUNuRCxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSw0QkFBNEIsRUFBRTtpQkFDcEY7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGFBQWEsRUFBRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsYUFBYSxFQUFFLEVBQUU7YUFDN0U7WUFDRDtnQkFDRSxJQUFJLEVBQUUsYUFBYTtnQkFDbkIsV0FBVyxFQUNULGtQQUFrUDtnQkFDcFAsY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsa0JBQWtCLEVBQUU7b0JBQ3pFLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsMkZBQTJGLEVBQUU7b0JBQ2xKLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsNERBQTRELEVBQUU7b0JBQ3BILEtBQUssRUFBRSxFQUFFLElBQUksRUFBRSxLQUFLLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsMkZBQTJGLEVBQUU7aUJBQ2pKO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxhQUFhLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUseUJBQXlCLEVBQUUsS0FBSyxFQUFFLEVBQUUsUUFBUSxFQUFFLGNBQWMsRUFBRSxFQUFFLEVBQUU7YUFDOUk7WUFDRDtnQkFDRSxJQUFJLEVBQUUsYUFBYTtnQkFDbkIsV0FBVyxFQUFFLDBEQUEwRDtnQkFDdkUsY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxtQkFBbUIsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxzQ0FBc0MsRUFBRTtpQkFDekc7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGFBQWEsRUFBRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsYUFBYSxFQUFFLEVBQUU7YUFDN0U7WUFDRDtnQkFDRSxJQUFJLEVBQUUsd0JBQXdCO2dCQUM5QixXQUFXLEVBQ1QsOEhBQThIO2dCQUNoSSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxrQkFBa0IsRUFBRTtvQkFDekUsVUFBVSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSwrSEFBK0gsRUFBRTtvQkFDNUwsS0FBSyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSw4REFBOEQsRUFBRTtpQkFDeEg7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLHdCQUF3QixFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsVUFBVSxFQUFFLEVBQUUsT0FBTyxFQUFFLEVBQUUsRUFBRSx5QkFBeUIsRUFBRSxFQUFFLEtBQUssRUFBRSxHQUFHLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxFQUFFLHlCQUF5QixFQUFFLEVBQUUsUUFBUSxFQUFFLGNBQWMsRUFBRSxFQUFFLG1CQUFtQixFQUFFLEVBQUUsQ0FBQyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUUsR0FBRyxFQUFFLENBQUMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxFQUFFLEdBQUcsRUFBRSxFQUFFLEVBQUUsRUFBRTthQUMxUjtZQUNEO2dCQUNFLElBQUksRUFBRSxlQUFlO2dCQUNyQixXQUFXLEVBQ1QseWJBQXliO2dCQUMzYixjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxrQkFBa0IsRUFBRTtvQkFDekUsYUFBYSxFQUFFO3dCQUNiLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxJQUFJO3dCQUNkLFdBQVcsRUFDVCx5S0FBeUs7cUJBQzVLO29CQUNELFdBQVcsRUFBRTt3QkFDWCxJQUFJLEVBQUUsU0FBUzt3QkFDZixRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUsZ0ZBQWdGO3FCQUM5RjtpQkFDRjtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsZUFBZSxFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsYUFBYSxFQUFFLFdBQVcsRUFBRSxFQUFFO2FBQ3RHO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGtCQUFrQjtnQkFDeEIsV0FBVyxFQUNULG1OQUFtTjtnQkFDck4sY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsZ0RBQWdELEVBQUU7b0JBQ3hHLGNBQWMsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsc0NBQXNDLEVBQUU7b0JBQ3hHLGFBQWEsRUFBRTt3QkFDYixJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUscUZBQXFGO3FCQUNuRztpQkFDRjtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsa0JBQWtCLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLGFBQWEsRUFBRSxjQUFjLEVBQUUsQ0FBQyxFQUFFLEVBQUU7YUFDckc7WUFDRDtnQkFDRSxJQUFJLEVBQUUsWUFBWTtnQkFDbEIsV0FBVyxFQUFFLDhEQUE4RDtnQkFDM0UsY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsc0NBQXNDLEVBQUU7aUJBQzlGO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxZQUFZLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxFQUFFO2FBQ3ZFO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLFlBQVk7Z0JBQ2xCLFdBQVcsRUFDVCxpT0FBaU87Z0JBQ25PLGNBQWMsRUFBRTtvQkFDZCxnQkFBZ0IsRUFBRTt3QkFDaEIsSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLG1FQUFtRTtxQkFDakY7aUJBQ0Y7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLFlBQVksRUFBRSxPQUFPLEVBQUUsRUFBRSxFQUFFO2FBQ3ZEO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGlCQUFpQjtnQkFDdkIsV0FBVyxFQUFFLDZIQUE2SDtnQkFDMUksY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsV0FBVyxFQUFFO29CQUNsRSxTQUFTLEVBQUUsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLHNEQUFzRCxFQUFFO2lCQUNySDtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsaUJBQWlCLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxFQUFFO2FBQzVFO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLHNCQUFzQjtnQkFDNUIsV0FBVyxFQUNULG1OQUFtTjtnQkFDck4sY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsV0FBVyxFQUFFO29CQUNsRSxXQUFXLEVBQUUsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLGdEQUFnRCxFQUFFO2lCQUNqSDtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsc0JBQXNCLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxFQUFFO2FBQ2pGO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLDhCQUE4QjtnQkFDcEMsV0FBVyxFQUFFLDBKQUEwSjtnQkFDdkssY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsV0FBVyxFQUFFO29CQUNsRSxTQUFTLEVBQUUsRUFBRSxJQUFJLEVBQUUsaUJBQWlCLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsMkZBQTJGLEVBQUU7b0JBQ2pLLFFBQVEsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsNENBQTRDLEVBQUU7b0JBQ3ZHLEtBQUssRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUscUNBQXFDLEVBQUU7aUJBQy9GO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSw4QkFBOEIsRUFBRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsYUFBYSxFQUFFLFFBQVEsRUFBRSxhQUFhLEVBQUUsRUFBRTthQUN2SDtZQUNEO2dCQUNFLElBQUksRUFBRSxjQUFjO2dCQUNwQixXQUFXLEVBQ1QsbVJBQW1SO2dCQUNyUixjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFO3dCQUNKLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSwwSEFBMEg7cUJBQ3hJO29CQUNELElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsaUVBQWlFLEVBQUU7aUJBQzFIO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxjQUFjLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxFQUFFO2FBQ3pFO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGtCQUFrQjtnQkFDeEIsV0FBVyxFQUFFLDhDQUE4QztnQkFDM0QsY0FBYyxFQUFFO29CQUNkLEtBQUssRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsOENBQThDLEVBQUU7b0JBQ3ZHLEtBQUssRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsOERBQThELEVBQUU7b0JBQ3ZILElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsNENBQTRDLEVBQUU7aUJBQ3JHO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxrQkFBa0IsRUFBRSxPQUFPLEVBQUUsRUFBRSxLQUFLLEVBQUUsR0FBRyxFQUFFLEVBQUU7YUFDekU7WUFDRDtnQkFDRSxJQUFJLEVBQUUsY0FBYztnQkFDcEIsV0FBVyxFQUFFLDRHQUE0RztnQkFDekgsY0FBYyxFQUFFO29CQUNkLE9BQU8sRUFBRTt3QkFDUCxJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQ1QsK0dBQStHO3FCQUNsSDtvQkFDRCxPQUFPLEVBQUU7d0JBQ1AsSUFBSSxFQUFFLG1CQUFtQjt3QkFDekIsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLDBEQUEwRDtxQkFDeEU7b0JBQ0QsTUFBTSxFQUFFO3dCQUNOLElBQUksRUFBRSxtQkFBbUI7d0JBQ3pCLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSw0REFBNEQ7cUJBQzFFO29CQUNELEtBQUssRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsMkJBQTJCLEVBQUU7aUJBQ3JGO2dCQUNELGVBQWUsRUFBRTtvQkFDZixNQUFNLEVBQUUsY0FBYztvQkFDdEIsT0FBTyxFQUFFLEVBQUUsT0FBTyxFQUFFLG9CQUFvQixFQUFFLE9BQU8sRUFBRSxDQUFDLE1BQU0sRUFBRSxNQUFNLENBQUMsRUFBRSxLQUFLLEVBQUUsRUFBRSxFQUFFO2lCQUNqRjthQUNGO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLFlBQVk7Z0JBQ2xCLFdBQVcsRUFBRSxxREFBcUQ7Z0JBQ2xFLGNBQWMsRUFBRTtvQkFDZCxLQUFLLEVBQUUsRUFBRSxJQUFJLEVBQUUsbUJBQW1CLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsMEJBQTBCLEVBQUU7b0JBQzdGLE1BQU0sRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsc0JBQXNCLEVBQUU7b0JBQy9FLGtCQUFrQixFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSwwREFBMEQsRUFBRTtpQkFDbEk7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLFlBQVksRUFBRSxPQUFPLEVBQUUsRUFBRSxLQUFLLEVBQUUsUUFBUSxFQUFFLE1BQU0sRUFBRSxlQUFlLEVBQUUsRUFBRTthQUNqRztZQUNEO2dCQUNFLElBQUksRUFBRSxnQkFBZ0I7Z0JBQ3RCLFdBQVcsRUFBRSwrREFBK0Q7Z0JBQzVFLGNBQWMsRUFBRTtvQkFDZCxJQUFJLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsV0FBVyxFQUFFLHNCQUFzQixFQUFFO29CQUM3RSxNQUFNLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLGtEQUFrRCxFQUFFO29CQUM1RyxLQUFLLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsV0FBVyxFQUFFLGdDQUFnQyxFQUFFO2lCQUN6RjtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsZ0JBQWdCLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLGFBQWEsRUFBRSxLQUFLLEVBQUUsQ0FBQyxFQUFFLEVBQUU7YUFDMUY7WUFDRDtnQkFDRSxJQUFJLEVBQUUsaUJBQWlCO2dCQUN2QixXQUFXLEVBQUUsa0hBQWtIO2dCQUMvSCxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxtQkFBbUIsRUFBRTtvQkFDMUUsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxrREFBa0QsRUFBRTtvQkFDNUcsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSx5REFBeUQsRUFBRTtpQkFDbkg7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGlCQUFpQixFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxhQUFhLEVBQUUsTUFBTSxFQUFFLENBQUMsQ0FBQyxFQUFFLEVBQUU7YUFDN0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUseUJBQXlCO2dCQUMvQixXQUFXLEVBQ1QsbU1BQW1NO2dCQUNyTSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSwrQkFBK0IsRUFBRTtvQkFDdEYsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxrQ0FBa0MsRUFBRTtvQkFDMUYsS0FBSyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxtQ0FBbUMsRUFBRTtvQkFDNUYsR0FBRyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxpQ0FBaUMsRUFBRTtvQkFDeEYsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxvQ0FBb0MsRUFBRTtpQkFDL0Y7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLHlCQUF5QixFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxhQUFhLEVBQUUsSUFBSSxFQUFFLENBQUMsRUFBRSxLQUFLLEVBQUUsQ0FBQyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUUsTUFBTSxFQUFFLENBQUMsRUFBRSxFQUFFO2FBQy9IO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGdCQUFnQjtnQkFDdEIsV0FBVyxFQUFFLGlFQUFpRTtnQkFDOUUsY0FBYyxFQUFFO29CQUNkLEtBQUssRUFBRSxFQUFFLElBQUksRUFBRSxtQkFBbUIsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxnQ0FBZ0MsRUFBRTtpQkFDcEc7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGdCQUFnQixFQUFFLE9BQU8sRUFBRSxFQUFFLEtBQUssRUFBRSxRQUFRLEVBQUUsRUFBRTthQUM1RTtZQUNEO2dCQUNFLElBQUksRUFBRSxZQUFZO2dCQUNsQixXQUFXLEVBQUUscURBQXFEO2dCQUNsRSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxnRUFBZ0UsRUFBRTtpQkFDeEg7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLFlBQVksRUFBRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsb0JBQW9CLEVBQUUsRUFBRTthQUNuRjtZQUNEO2dCQUNFLElBQUksRUFBRSxjQUFjO2dCQUNwQixXQUFXLEVBQUUsc0RBQXNEO2dCQUNuRSxjQUFjLEVBQUU7b0JBQ2QsS0FBSyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxvQ0FBb0MsRUFBRTtpQkFDOUY7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGNBQWMsRUFBRSxPQUFPLEVBQUUsRUFBRSxFQUFFO2FBQ3pEO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLHFCQUFxQjtnQkFDM0IsV0FBVyxFQUNULDJLQUEySztnQkFDN0ssY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUseUNBQXlDLEVBQUU7b0JBQ2hHLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsdUZBQXVGLEVBQUU7b0JBQzlJLFNBQVMsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsd0JBQXdCLEVBQUU7b0JBQ3JGLFFBQVEsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsNERBQTRELEVBQUU7b0JBQ3hILFlBQVksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsNkRBQTZELEVBQUU7b0JBQzdILFVBQVUsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsa0ZBQWtGLEVBQUU7aUJBQ2pKO2dCQUNELGVBQWUsRUFBRTtvQkFDZixNQUFNLEVBQUUscUJBQXFCO29CQUM3QixPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsYUFBYSxFQUFFLElBQUksRUFBRSxvQ0FBb0MsRUFBRSxTQUFTLEVBQUUsMEJBQTBCLEVBQUU7aUJBQ3BIO2FBQ0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUsd0JBQXdCO2dCQUM5QixXQUFXLEVBQ1QsbVBBQW1QO2dCQUNyUCxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSx5Q0FBeUMsRUFBRTtvQkFDaEcsU0FBUyxFQUFFLEVBQUUsSUFBSSxFQUFFLGlCQUFpQixFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsV0FBVyxFQUFFLG9FQUFvRSxFQUFFO29CQUN6SSxRQUFRLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsV0FBVyxFQUFFLDJEQUEyRCxFQUFFO29CQUN0SCxLQUFLLEVBQUUsRUFBRSxJQUFJLEVBQUUsS0FBSyxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLDRHQUE0RyxFQUFFO29CQUNsSyxTQUFTLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLDJEQUEyRCxFQUFFO29CQUN4SCxVQUFVLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLDJGQUEyRixFQUFFO29CQUN6SixJQUFJLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLGtFQUFrRSxFQUFFO2lCQUMzSDtnQkFDRCxlQUFlLEVBQUU7b0JBQ2YsTUFBTSxFQUFFLHdCQUF3QjtvQkFDaEMsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLGFBQWEsRUFBRSxTQUFTLEVBQUUsV0FBVyxFQUFFLFFBQVEsRUFBRSxhQUFhLEVBQUUsS0FBSyxFQUFFLEVBQUUsUUFBUSxFQUFFLDBCQUEwQixFQUFFLEVBQUU7aUJBQ25JO2FBQ0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUsOEJBQThCO2dCQUNwQyxXQUFXLEVBQ1QsOE1BQThNO2dCQUNoTixjQUFjLEVBQUUsRUFBRTtnQkFDbEIsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLDhCQUE4QixFQUFFO2FBQzVEO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLHNCQUFzQjtnQkFDNUIsV0FBVyxFQUNULDRIQUE0SDtnQkFDOUgsY0FBYyxFQUFFO29CQUNkLEdBQUcsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsa0VBQWtFLEVBQUU7b0JBQ3hILElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsdUVBQXVFLEVBQUU7aUJBQ2hJO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxzQkFBc0IsRUFBRSxPQUFPLEVBQUUsRUFBRSxHQUFHLEVBQUUsUUFBUSxFQUFFLEVBQUU7YUFDaEY7WUFDRDtnQkFDRSxJQUFJLEVBQUUsb0JBQW9CO2dCQUMxQixXQUFXLEVBQUUsdURBQXVEO2dCQUNwRSxjQUFjLEVBQUU7b0JBQ2QsR0FBRyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxxQkFBcUIsRUFBRTtvQkFDM0UsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSw0RUFBNEUsRUFBRTtvQkFDbkksS0FBSyxFQUFFLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxtRUFBbUUsRUFBRTtpQkFDekg7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLG9CQUFvQixFQUFFLE9BQU8sRUFBRSxFQUFFLEdBQUcsRUFBRSxTQUFTLEVBQUUsSUFBSSxFQUFFLDBCQUEwQixFQUFFLEtBQUssRUFBRSxFQUFFLEtBQUssRUFBRSxHQUFHLEVBQUUsTUFBTSxFQUFFLEdBQUcsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFNBQVMsRUFBRSxJQUFJLEVBQUUsRUFBRSxFQUFFO2FBQ3ZMO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGFBQWE7Z0JBQ25CLFdBQVcsRUFBRSxxRUFBcUU7Z0JBQ2xGLGNBQWMsRUFBRSxFQUFFO2dCQUNsQixlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsYUFBYSxFQUFFO2FBQzNDO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGlCQUFpQjtnQkFDdkIsV0FBVyxFQUFFLHdEQUF3RDtnQkFDckUsY0FBYyxFQUFFLEVBQUU7Z0JBQ2xCLGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxpQkFBaUIsRUFBRTthQUMvQztZQUNEO2dCQUNFLElBQUksRUFBRSxlQUFlO2dCQUNyQixXQUFXLEVBQUUsdUNBQXVDO2dCQUNwRCxjQUFjLEVBQUU7b0JBQ2QsS0FBSyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxzREFBc0QsRUFBRTtpQkFDaEg7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGVBQWUsRUFBRTthQUM3QztZQUNEO2dCQUNFLElBQUksRUFBRSxvQkFBb0I7Z0JBQzFCLFdBQVcsRUFBRSx3QkFBd0I7Z0JBQ3JDLGNBQWMsRUFBRSxFQUFFO2dCQUNsQixlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsb0JBQW9CLEVBQUU7YUFDbEQ7WUFDRDtnQkFDRSxJQUFJLEVBQUUsZ0JBQWdCO2dCQUN0QixXQUFXLEVBQUUsK0RBQStEO2dCQUM1RSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxpRUFBaUUsRUFBRTtpQkFDMUg7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGdCQUFnQixFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsRUFBRTthQUMzRTtZQUNEO2dCQUNFLElBQUksRUFBRSxnQkFBZ0I7Z0JBQ3RCLFdBQVcsRUFBRSw4Q0FBOEM7Z0JBQzNELGNBQWMsRUFBRTtvQkFDZCxJQUFJLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsV0FBVyxFQUFFLFlBQVksRUFBRTtpQkFDcEU7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLGdCQUFnQixFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxjQUFjLEVBQUUsRUFBRTthQUNqRjtZQUNEO2dCQUNFLElBQUksRUFBRSxjQUFjO2dCQUNwQixXQUFXLEVBQUUsaURBQWlEO2dCQUM5RCxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFO3dCQUNKLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxJQUFJO3dCQUNkLFdBQVcsRUFBRSw4R0FBOEc7cUJBQzVIO29CQUNELE9BQU8sRUFBRTt3QkFDUCxJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsSUFBSTt3QkFDZCxXQUFXLEVBQUUsaUNBQWlDO3FCQUMvQztvQkFDRCxTQUFTLEVBQUUsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLHlDQUF5QyxFQUFFO29CQUN2RyxNQUFNLEVBQUUsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLDJDQUEyQyxFQUFFO2lCQUN2RztnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsY0FBYyxFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxvQkFBb0IsRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFLEVBQUU7YUFDcEc7WUFDRDtnQkFDRSxJQUFJLEVBQUUsY0FBYztnQkFDcEIsV0FBVyxFQUFFLGtEQUFrRDtnQkFDL0QsY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRTt3QkFDSixJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUsMEVBQTBFO3FCQUN4RjtvQkFDRCxJQUFJLEVBQUU7d0JBQ0osSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLG1EQUFtRDtxQkFDakU7aUJBQ0Y7Z0JBQ0QsZUFBZSxFQUFFO29CQUNmLE1BQU0sRUFBRSxjQUFjO29CQUN0QixPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsd0JBQXdCLEVBQUU7aUJBQzVDO2FBQ0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUsWUFBWTtnQkFDbEIsV0FBVyxFQUFFLHdDQUF3QztnQkFDckQsY0FBYyxFQUFFO29CQUNkLEdBQUcsRUFBRTt3QkFDSCxJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsSUFBSTt3QkFDZCxXQUFXLEVBQUUsc0NBQXNDO3FCQUNwRDtvQkFDRCxJQUFJLEVBQUU7d0JBQ0osSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLElBQUk7d0JBQ2QsV0FBVyxFQUFFLCtDQUErQztxQkFDN0Q7b0JBQ0QsU0FBUyxFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxvQ0FBb0MsRUFBRTtvQkFDbEcsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx5Q0FBeUMsRUFBRTtpQkFDckc7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLFlBQVksRUFBRSxPQUFPLEVBQUUsRUFBRSxHQUFHLEVBQUUsY0FBYyxFQUFFLElBQUksRUFBRSxjQUFjLEVBQUUsRUFBRTthQUNsRztZQUNEO2dCQUNFLElBQUksRUFBRSxZQUFZO2dCQUNsQixXQUFXLEVBQUUsNENBQTRDO2dCQUN6RCxjQUFjLEVBQUU7b0JBQ2QsR0FBRyxFQUFFO3dCQUNILElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxJQUFJO3dCQUNkLFdBQVcsRUFBRSxzQ0FBc0M7cUJBQ3BEO29CQUNELElBQUksRUFBRTt3QkFDSixJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsSUFBSTt3QkFDZCxXQUFXLEVBQUUsMENBQTBDO3FCQUN4RDtvQkFDRCxTQUFTLEVBQUUsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLG9DQUFvQyxFQUFFO29CQUNsRyxNQUFNLEVBQUUsRUFBRSxJQUFJLEVBQUUsU0FBUyxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLHlDQUF5QyxFQUFFO2lCQUNyRztnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsWUFBWSxFQUFFLE9BQU8sRUFBRSxFQUFFLEdBQUcsRUFBRSxpQkFBaUIsRUFBRSxJQUFJLEVBQUUsaUJBQWlCLEVBQUUsRUFBRTthQUN4RztZQUNEO2dCQUNFLElBQUksRUFBRSxrQkFBa0I7Z0JBQ3hCLFdBQVcsRUFBRSwrQkFBK0I7Z0JBQzVDLGNBQWMsRUFBRTtvQkFDZCxJQUFJLEVBQUU7d0JBQ0osSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLHVEQUF1RDtxQkFDckU7b0JBQ0QsSUFBSSxFQUFFO3dCQUNKLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSw0Q0FBNEM7cUJBQzFEO2lCQUNGO2dCQUNELGVBQWUsRUFBRTtvQkFDZixNQUFNLEVBQUUsa0JBQWtCO29CQUMxQixPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUseUJBQXlCLEVBQUU7aUJBQzdDO2FBQ0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUsWUFBWTtnQkFDbEIsV0FBVyxFQUFFLG1EQUFtRDtnQkFDaEUsY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUsWUFBWSxFQUFFO2lCQUNwRTtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsWUFBWSxFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxjQUFjLEVBQUUsRUFBRTthQUM3RTtZQUNEO2dCQUNFLElBQUksRUFBRSxZQUFZO2dCQUNsQixXQUFXLEVBQ1QsMk9BQTJPO2dCQUM3TyxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFO3dCQUNKLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSx1REFBdUQ7cUJBQ3JFO29CQUNELElBQUksRUFBRTt3QkFDSixJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUsNENBQTRDO3FCQUMxRDtvQkFDRCxPQUFPLEVBQUU7d0JBQ1AsSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLElBQUk7d0JBQ2QsV0FBVyxFQUFFLDRCQUE0QjtxQkFDMUM7aUJBQ0Y7Z0JBQ0QsZUFBZSxFQUFFO29CQUNmLE1BQU0sRUFBRSxZQUFZO29CQUNwQixPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUseUJBQXlCLEVBQUUsT0FBTyxFQUFFLHFCQUFxQixFQUFFO2lCQUM3RTthQUNGO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGFBQWE7Z0JBQ25CLFdBQVcsRUFBRSx5RUFBeUU7Z0JBQ3RGLGNBQWMsRUFBRTtvQkFDZCxJQUFJLEVBQUU7d0JBQ0osSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLHVEQUF1RDtxQkFDckU7b0JBQ0QsSUFBSSxFQUFFO3dCQUNKLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSw0Q0FBNEM7cUJBQzFEO29CQUNELE9BQU8sRUFBRTt3QkFDUCxJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUsaUVBQWlFO3FCQUMvRTtpQkFDRjtnQkFDRCxlQUFlLEVBQUU7b0JBQ2YsTUFBTSxFQUFFLGFBQWE7b0JBQ3JCLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSx5QkFBeUIsRUFBRSxPQUFPLEVBQUUsSUFBSSxFQUFFO2lCQUM1RDthQUNGO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLDBCQUEwQjtnQkFDaEMsV0FBVyxFQUFFLG1DQUFtQztnQkFDaEQsY0FBYyxFQUFFO29CQUNkLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxXQUFXLEVBQUUscUNBQXFDLEVBQUU7b0JBQzVGLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsdUNBQXVDLEVBQUU7aUJBQ2hHO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSwwQkFBMEIsRUFBRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsY0FBYyxFQUFFLEVBQUU7YUFDM0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUsbUJBQW1CO2dCQUN6QixXQUFXLEVBQUUsNENBQTRDO2dCQUN6RCxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLFdBQVcsRUFBRSxxQ0FBcUMsRUFBRTtvQkFDNUYsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxzQ0FBc0MsRUFBRTtpQkFDL0Y7Z0JBQ0QsZUFBZSxFQUFFLEVBQUUsTUFBTSxFQUFFLG1CQUFtQixFQUFFLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxjQUFjLEVBQUUsRUFBRTthQUNwRjtZQUNEO2dCQUNFLElBQUksRUFBRSxNQUFNO2dCQUNaLFdBQVcsRUFBRSw2Q0FBNkM7Z0JBQzFELGNBQWMsRUFBRSxFQUFFO2dCQUNsQixlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsTUFBTSxFQUFFO2FBQ3BDO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLE1BQU07Z0JBQ1osV0FBVyxFQUFFLG9DQUFvQztnQkFDakQsY0FBYyxFQUFFLEVBQUU7Z0JBQ2xCLGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxNQUFNLEVBQUU7YUFDcEM7WUFDRDtnQkFDRSxJQUFJLEVBQUUsb0JBQW9CO2dCQUMxQixXQUFXLEVBQ1QsMkpBQTJKO2dCQUM3SixjQUFjLEVBQUU7b0JBQ2QsVUFBVSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSw2Q0FBNkMsRUFBRTtvQkFDM0csVUFBVSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxpREFBaUQsRUFBRTtvQkFDL0csU0FBUyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxvQkFBb0IsRUFBRTtvQkFDakYsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx1REFBdUQsRUFBRTtvQkFDakgsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxrREFBa0QsRUFBRTtvQkFDMUcsUUFBUSxFQUFFO3dCQUNSLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSw4REFBOEQ7cUJBQzVFO2lCQUNGO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxvQkFBb0IsRUFBRSxPQUFPLEVBQUUsRUFBRSxVQUFVLEVBQUUsNEJBQTRCLEVBQUUsTUFBTSxFQUFFLGVBQWUsRUFBRSxFQUFFO2FBQ2xJO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGVBQWU7Z0JBQ3JCLFdBQVcsRUFBRSxrREFBa0Q7Z0JBQy9ELGNBQWMsRUFBRTtvQkFDZCxRQUFRLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLHlDQUF5QyxFQUFFO2lCQUN0RztnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsZUFBZSxFQUFFLE9BQU8sRUFBRSxFQUFFLFFBQVEsRUFBRSxZQUFZLEVBQUUsRUFBRTthQUNsRjtZQUNEO2dCQUNFLElBQUksRUFBRSxlQUFlO2dCQUNyQixXQUFXLEVBQ1QsbUlBQW1JO2dCQUNySSxjQUFjLEVBQUU7b0JBQ2QsT0FBTyxFQUFFO3dCQUNQLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSw0Q0FBNEM7cUJBQzFEO29CQUNELEtBQUssRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsbUVBQW1FLEVBQUU7aUJBQzdIO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxlQUFlLEVBQUUsT0FBTyxFQUFFLEVBQUUsT0FBTyxFQUFFLHdCQUF3QixFQUFFLEtBQUssRUFBRSxHQUFHLEVBQUUsRUFBRTthQUN6RztZQUNEO2dCQUNFLElBQUksRUFBRSxjQUFjO2dCQUNwQixXQUFXLEVBQ1QsNktBQTZLO2dCQUMvSyxjQUFjLEVBQUU7b0JBQ2QsVUFBVSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxzQ0FBc0MsRUFBRTtvQkFDcEcsU0FBUyxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxvQkFBb0IsRUFBRTtvQkFDakYsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSwwQ0FBMEMsRUFBRTtvQkFDbEcsVUFBVSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxlQUFlLEVBQUU7b0JBQzdFLG9CQUFvQixFQUFFO3dCQUNwQixJQUFJLEVBQUUsU0FBUzt3QkFDZixRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUsdUNBQXVDO3FCQUNyRDtvQkFDRCxRQUFRLEVBQUU7d0JBQ1IsSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLGdFQUFnRTtxQkFDOUU7b0JBQ0QsYUFBYSxFQUFFO3dCQUNiLElBQUksRUFBRSxTQUFTO3dCQUNmLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSx1Q0FBdUM7cUJBQ3JEO29CQUNELFVBQVUsRUFBRTt3QkFDVixJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUseURBQXlEO3FCQUN2RTtpQkFDRjtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsY0FBYyxFQUFFLE9BQU8sRUFBRSxFQUFFLFVBQVUsRUFBRSw0QkFBNEIsRUFBRSxvQkFBb0IsRUFBRSxJQUFJLEVBQUUsRUFBRTthQUMvSDtZQUNEO2dCQUNFLElBQUksRUFBRSxlQUFlO2dCQUNyQixXQUFXLEVBQ1Qsa01BQWtNO2dCQUNwTSxjQUFjLEVBQUU7b0JBQ2QsSUFBSSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxxREFBcUQsRUFBRTtvQkFDN0csUUFBUSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxlQUFlLEVBQUU7b0JBQzNFLFVBQVUsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUseUNBQXlDLEVBQUU7b0JBQ3ZHLFVBQVUsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsb0NBQW9DLEVBQUU7b0JBQ2xHLFVBQVUsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUscUJBQXFCLEVBQUU7aUJBQ3BGO2dCQUNELGVBQWUsRUFBRTtvQkFDZixNQUFNLEVBQUUsZUFBZTtvQkFDdkIsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLGFBQWEsRUFBRSxVQUFVLEVBQUUsNEJBQTRCLEVBQUU7aUJBQzNFO2FBQ0Y7WUFDRDtnQkFDRSxJQUFJLEVBQUUsZUFBZTtnQkFDckIsV0FBVyxFQUNULGdIQUFnSDtnQkFDbEgsY0FBYyxFQUFFO29CQUNkLFVBQVUsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsc0NBQXNDLEVBQUU7b0JBQ3BHLFNBQVMsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsb0JBQW9CLEVBQUU7b0JBQ2pGLElBQUksRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsMEJBQTBCLEVBQUU7b0JBQ2xGLFVBQVUsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsZUFBZSxFQUFFO2lCQUM5RTtnQkFDRCxlQUFlLEVBQUUsRUFBRSxNQUFNLEVBQUUsZUFBZSxFQUFFLE9BQU8sRUFBRSxFQUFFLFVBQVUsRUFBRSxxQkFBcUIsRUFBRSxFQUFFO2FBQzdGO1lBQ0Q7Z0JBQ0UsSUFBSSxFQUFFLGVBQWU7Z0JBQ3JCLFdBQVcsRUFDVCw0S0FBNEs7Z0JBQzlLLGNBQWMsRUFBRTtvQkFDZCxJQUFJLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLDRDQUE0QyxFQUFFO29CQUNwRyxRQUFRLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLGVBQWUsRUFBRTtvQkFDM0UsSUFBSSxFQUFFO3dCQUNKLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxJQUFJO3dCQUNkLFdBQVcsRUFBRSxzR0FBc0c7cUJBQ3BIO2lCQUNGO2dCQUNELGVBQWUsRUFBRSxFQUFFLE1BQU0sRUFBRSxlQUFlLEVBQUUsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLGFBQWEsRUFBRSxJQUFJLEVBQUUsOEJBQThCLEVBQUUsRUFBRTthQUNySDtZQUNEO2dCQUNFLElBQUksRUFBRSwrQkFBK0I7Z0JBQ3JDLFdBQVcsRUFDVCxtUkFBbVI7Z0JBQ3JSLGNBQWMsRUFBRTtvQkFDZCxNQUFNLEVBQUU7d0JBQ04sSUFBSSxFQUFFLE9BQU87d0JBQ2IsUUFBUSxFQUFFLElBQUk7d0JBQ2QsV0FBVyxFQUNULGlJQUFpSTtxQkFDcEk7b0JBQ0QsSUFBSSxFQUFFO3dCQUNKLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxJQUFJO3dCQUNkLFdBQVcsRUFBRSxtREFBbUQ7cUJBQ2pFO29CQUNELEdBQUcsRUFBRSxFQUFFLElBQUksRUFBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsZ0RBQWdELEVBQUU7b0JBQ3ZHLFFBQVEsRUFBRTt3QkFDUixJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUsNkNBQTZDO3FCQUMzRDtvQkFDRCxRQUFRLEVBQUUsRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsV0FBVyxFQUFFLG1EQUFtRCxFQUFFO29CQUMvRyxjQUFjLEVBQUU7d0JBQ2QsSUFBSSxFQUFFLFFBQVE7d0JBQ2QsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLHVGQUF1RjtxQkFDckc7b0JBQ0QsZUFBZSxFQUFFLEVBQUUsSUFBSSxFQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSx5QkFBeUIsRUFBRTtvQkFDNUYsUUFBUSxFQUFFO3dCQUNSLElBQUksRUFBRSxRQUFRO3dCQUNkLFFBQVEsRUFBRSxLQUFLO3dCQUNmLFdBQVcsRUFBRSxpR0FBaUc7cUJBQy9HO29CQUNELElBQUksRUFBRTt3QkFDSixJQUFJLEVBQUUsUUFBUTt3QkFDZCxRQUFRLEVBQUUsS0FBSzt3QkFDZixXQUFXLEVBQUUsOEJBQThCO3FCQUM1QztvQkFDRCxVQUFVLEVBQUU7d0JBQ1YsSUFBSSxFQUFFLFNBQVM7d0JBQ2YsUUFBUSxFQUFFLEtBQUs7d0JBQ2YsV0FBVyxFQUFFLDJEQUEyRDtxQkFDekU7b0JBQ0QsU0FBUyxFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxrQ0FBa0MsRUFBRTtvQkFDaEcsTUFBTSxFQUFFLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxvQ0FBb0MsRUFBRTtpQkFDaEc7Z0JBQ0QsZUFBZSxFQUFFO29CQUNmLE1BQU0sRUFBRSwrQkFBK0I7b0JBQ3ZDLE9BQU8sRUFBRTt3QkFDUCxNQUFNLEVBQUUsQ0FBQyw2QkFBNkIsRUFBRSw2QkFBNkIsQ0FBQzt3QkFDdEUsSUFBSSxFQUFFLGlDQUFpQzt3QkFDdkMsR0FBRyxFQUFFLEVBQUU7d0JBQ1AsUUFBUSxFQUFFLG9CQUFvQjtxQkFDL0I7aUJBQ0Y7YUFDRjtTQUNGO0tBQ0YsQ0FBQztBQUNKLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKiogTWV0YWRhdGEgZm9yIGFsbCBhY3Rpb25zIChNQ1AgLyBjbGllbnQgZGlzY292ZXJ5LCB0b29sIGRlZmluaXRpb25zKS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBnZXRBY3Rpb25zSW5mbygpOiB7XG4gIGVuZHBvaW50OiBzdHJpbmc7XG4gIHByb3RvY29sOiBzdHJpbmc7XG4gIHZhbHVlX3R5cGVzPzogUmVjb3JkPHN0cmluZywgc3RyaW5nPjtcbiAgLyoqIE5vdGVzIGZvciBzZXQtcHJvcGVydHksIGVzcGVjaWFsbHkgcmVzb3VyY2UtdHlwZSBmaWVsZHMgKi9cbiAgc2V0X3Byb3BlcnR5X3JlcXVpcmVtZW50cz86IHtcbiAgICByZXNvdXJjZV9wcm9wZXJ0eTogc3RyaW5nO1xuICAgIHBhdGhfZm9ybWF0OiBzdHJpbmc7XG4gICAgcmVzb3VyY2VfdmFsdWVfZm9ybWF0czogc3RyaW5nO1xuICB9O1xuICBhY3Rpb25zOiBBcnJheTx7XG4gICAgbmFtZTogc3RyaW5nO1xuICAgIGRlc2NyaXB0aW9uOiBzdHJpbmc7XG4gICAgcGF5bG9hZF9zY2hlbWE6IFJlY29yZDxzdHJpbmcsIHsgdHlwZTogc3RyaW5nOyByZXF1aXJlZD86IGJvb2xlYW47IGRlc2NyaXB0aW9uOiBzdHJpbmcgfT47XG4gICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogc3RyaW5nOyBwYXlsb2FkPzogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfTtcbiAgfT47XG59IHtcbiAgY29uc3QgcG9ydCA9IHByb2Nlc3MuZW52LkNDX01DUF9QT1JUIHx8IFwiMTg4ODhcIjtcbiAgcmV0dXJuIHtcbiAgICBlbmRwb2ludDogYGh0dHA6Ly8xMjcuMC4wLjE6JHtwb3J0fS9jb21tYW5kYCxcbiAgICBwcm90b2NvbDpcbiAgICAgIGBIVFRQIENvbW1hbmQgQVBJOiBQT1NUIEpTT04geyBhY3Rpb246IHN0cmluZywgcGF5bG9hZD86IG9iamVjdCB9IHRvIHRoaXMgVVJMLiBHRVQgL2hlYWx0aCBmb3IgbGl2ZW5lc3M7IEdFVCAvYWN0aW9ucyByZXR1cm5zIHRoZSBzYW1lIG1ldGFkYXRhIGFzIHRoZSBNQ1AgdG9vbCBjYXRhbG9nLiBNQ1AgU3RyZWFtYWJsZSBIVFRQIHNoYXJlcyB0aGlzIHBvcnQgYXQgaHR0cDovLzEyNy4wLjAuMToke3BvcnR9L21jcCAob3ZlcnJpZGUgd2l0aCBlbnYgQ0NfTUNQX1BPUlQ7IGRlZmF1bHQgMTg4ODgpLiBFYWNoIGFjdGlvbiBtYXBzIHRvIG9uZSBNQ1AgdG9vbCB3aXRoIHRoZSBzYW1lIG5hbWU7IHRvb2wgYXJndW1lbnRzIGFyZSB0aGUgYWN0aW9uIHBheWxvYWQgZmllbGRzLiBleGVjdXRlX2FjdGlvbiBleGlzdHMgZm9yIGxlZ2FjeSBjbGllbnRzIHRoYXQgc2VuZCB7IGFjdGlvbiwgcGF5bG9hZCB9IGluIG9uZSBjYWxsLmAsXG4gICAgdmFsdWVfdHlwZXM6IHtcbiAgICAgIHV1aWQ6XG4gICAgICAgIFwiQ29jb3Mgbm9kZSBvciBhc3NldCBpZGVudGlmaWVyOiBhIHN0YW5kYXJkIG9yIGNvbXBhY3QgVVVJRCBzdHJpbmcsIG9yIGFuIG9iamVjdCB7IF9fdXVpZF9fOiBzdHJpbmcgfSAoYWxzbyBhY2NlcHRzIHsgdXVpZDogc3RyaW5nIH0gaW4gc29tZSBwYXlsb2FkcykuXCIsXG4gICAgICBhc3NldFJlZjpcbiAgICAgICAgXCJTZXJpYWxpemVkIGFzc2V0IHJlZmVyZW5jZSBvYmplY3QgY29udGFpbmluZyBfX3V1aWRfXywgZS5nLiB7IF9fdXVpZF9fOiBcXFwiPHV1aWQgZnJvbSBxdWVyeV9hc3NldHM+XFxcIiB9LlwiLFxuICAgIH0sXG4gICAgc2V0X3Byb3BlcnR5X3JlcXVpcmVtZW50czoge1xuICAgICAgcmVzb3VyY2VfcHJvcGVydHk6XG4gICAgICAgIFwiRm9yIHJlc291cmNlLWJhY2tlZCBwcm9wZXJ0aWVzIChlLmcuIHNwcml0ZUZyYW1lLCBwcmVmYWIsIGFuaW1hdGlvbiBjbGlwKSwgcGFzcyBhbiBhc3NldCByZWZlcmVuY2UsIG5vdCBhbiBhcmJpdHJhcnkgc2NhbGFyLiBTZWUgcmVzb3VyY2VfdmFsdWVfZm9ybWF0cy5cIixcbiAgICAgIHBhdGhfZm9ybWF0OlxuICAgICAgICBcIk5vZGUgcHJvcGVydGllcyB1c2UgZHVtcCBrZXlzIChlLmcuIHBvc2l0aW9uLCBsYXllciwgc2NhbGUpLiBDb21wb25lbnQgcHJvcGVydGllcyB1c2UgX19jb21wc19fLjxpbmRleD4uPG5hbWU+LCBlLmcuIF9fY29tcHNfXy4wLmNvbnRlbnRTaXplLiBLZWVwIGRvdCBub3RhdGlvbjsgZG8gbm90IHJlcGxhY2UgZG90cyB3aXRoIHNsYXNoZXMuIFByZWZlciBwYXRocyBmcm9tIHF1ZXJ5X25vZGVfaW5zcGVjdG9yLlwiLFxuICAgICAgcmVzb3VyY2VfdmFsdWVfZm9ybWF0czpcbiAgICAgICAgXCIxKSBPYmplY3QgeyBfX3V1aWRfXyB9IG9yIHsgdXVpZCB9IGZyb20gcXVlcnlfYXNzZXRzIC8gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9uczsgMikgYmFyZSBVVUlEIHN0cmluZzsgMykgYXNzZXRJbmRleCAod2l0aCBzZXRfY29tcG9uZW50X3Byb3BlcnR5IC8gc2V0X2Fzc2V0X3JlZmVyZW5jZSkgZnJvbSBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zLiBTcHJpdGVGcmFtZSBzdWItYXNzZXRzOiBwYXNzIHRoZSBjb3JyZWN0IHV1aWQgKG9mdGVuIHdpdGggQOKApikgZnJvbSBxdWVyeV9hc3NldHM7IHRoZSBicmlkZ2UgY2FuIHN0aWxsIHJlc29sdmUgdGV4dHVyZSB1dWlkIHRvIFNwcml0ZUZyYW1lIHdoZXJlIG5lZWRlZC5cIixcbiAgICB9LFxuICAgIGFjdGlvbnM6IFtcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJwaW5nXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiVmVyaWZ5IHRoYXQgdGhlIENvY29zIEVkaXRvciBhbmQgdGhpcyBNQ1AgYnJpZGdlIGV4dGVuc2lvbiBhcmUgcmVhY2hhYmxlOyByZXR1cm5zIGVkaXRvclZlcnNpb24gYW5kIGJyaWRnZVZlcnNpb25cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHt9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInBpbmdcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9lZGl0b3JfY29udGV4dFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJlYWQtb25seTogcHJvamVjdCBwYXRoL25hbWUvdXVpZCwgZWRpdG9yIGFuZCBicmlkZ2UgdmVyc2lvbnMsIHNjZW5lIGRpcnR5IGZsYWcsIHNjZW5lIHJvb3Qgbm9kZSB1dWlkL25hbWUgZnJvbSBxdWVyeS1ub2RlLXRyZWUsIGFuZCBjdXJyZW50IEhpZXJhcmNoeSBub2RlIHNlbGVjdGlvbiAoRWRpdG9yLlNlbGVjdGlvbilcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHt9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X2VkaXRvcl9jb250ZXh0XCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicmVzb2x2ZV9hc3NldF9sb2NhdGlvblwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJlYWQtb25seTogZ2l2ZW4gZXhhY3RseSBvbmUgb2YgdXVpZCwgZGIgdXJsLCBvciBwcm9qZWN0IGFzc2V0IHBhdGgsIHJldHVybiB1dWlkLCBkYiB1cmwsIGFuZCBmaWxlc3lzdGVtIHBhdGggdmlhIGFzc2V0LWRiIChmb3IgbG9va3VwczsgZG8gbm90IHVzZSBhcyBhIHN1YnN0aXR1dGUgZm9yIHNldF9jb21wb25lbnRfcHJvcGVydHkgdmFsdWVzKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJBc3NldCB1dWlkIChtYWluIG9yIHN1Yi1hc3NldCB3aXRoIEApXCIgfSxcbiAgICAgICAgICB1cmw6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJkYjovL2Fzc2V0cy8uLi4gb3IgcHJvamVjdC1yZWxhdGl2ZSBwYXRoIHJlc29sdmFibGUgYnkgcXVlcnktdXVpZFwiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlNhbWUgYXMgdXJsOiBhc3NldHMvLi4uIG9yIGRiOi8vLi4uXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInJlc29sdmVfYXNzZXRfbG9jYXRpb25cIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHV1aWQ6IFwiPGFzc2V0LXV1aWQ+XCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiZ2V0X2NvbnNvbGVfZXJyb3Jfc3VtbWFyeVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJldHVybiByZWNlbnQgQ29uc29sZSBlbnRyaWVzIHdpdGggdHlwZSBlcnJvciBvbmx5LCBhcyBzdHJ1Y3R1cmVkIG9iamVjdHMgKG1lc3NhZ2UsIHRpbWUpOyBvcHRpb25hbCBzdGFjayB3aGVuIGluY2x1ZGVTdGFjayBpcyB0cnVlXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgbGltaXQ6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJNYXggZXJyb3JzIHRvIHJldHVybiBmcm9tIHRoZSB0YWlsOyBkZWZhdWx0IDUwLCBtYXggNTAwXCIgfSxcbiAgICAgICAgICBzaW5jZTogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9ubHkgZXJyb3JzIHdpdGggdGltZSBncmVhdGVyIHRoYW4gdGhpcyBtcyB0aW1lc3RhbXBcIiB9LFxuICAgICAgICAgIGluY2x1ZGVTdGFjazogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJJbmNsdWRlIHN0YWNrIHN0cmluZyBwZXIgZW50cnkgd2hlbiB0cnVlXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJnZXRfY29uc29sZV9lcnJvcl9zdW1tYXJ5XCIsIHBheWxvYWQ6IHsgbGltaXQ6IDIwIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY3JlYXRlX25vZGVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQ3JlYXRlIGEgbmV3IG5vZGUgaW4gdGhlIGFjdGl2ZSBzY2VuZVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIG5hbWU6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJEaXNwbGF5IG5hbWU7IGRlZmF1bHQgQUlfTm9kZVwiIH0sXG4gICAgICAgICAgcGFyZW50OiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGFyZW50IG5vZGUgVVVJRDsgb21pdCB0byBwYXJlbnQgdW5kZXIgdGhlIHNjZW5lIHJvb3RcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImNyZWF0ZV9ub2RlXCIsIHBheWxvYWQ6IHsgbmFtZTogXCJNeU5vZGVcIiwgcGFyZW50OiB1bmRlZmluZWQgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJkZWxldGVfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZW1vdmUgYSBub2RlIGZyb20gdGhlIHNjZW5lIGJ5IFVVSURcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJVVUlEIG9mIHRoZSBub2RlIHRvIHJlbW92ZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiZGVsZXRlX25vZGVcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJ1cGRhdGVfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlNldCBhIHNpbmdsZSBwcm9wZXJ0eSBvbiBhIG5vZGUgb3IgY29tcG9uZW50IHVzaW5nIHRoZSBlbmdpbmUtbmF0aXZlIHBhdGggZnJvbSBxdWVyeV9ub2RlX2luc3BlY3RvciAobm9kZSBmaWVsZCBvciBfX2NvbXBzX18uPGluZGV4Pi48cHJvcGVydHk+KS4gRm9yIGFzc2V0cyB1c2UgeyBfX3V1aWRfXzogXFxcIi4uLlxcXCIgfSBvciBhIFVVSUQgc3RyaW5nLiBPbWl0IHR5cGUgd2hlbiB0aGUgYnJpZGdlIGNhbiBpbmZlciBpdC5cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJUYXJnZXQgbm9kZSBVVUlEXCIgfSxcbiAgICAgICAgICBwYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOYXRpdmUgcGF0aDogbm9kZSBrZXlzIG9yIF9fY29tcHNfXy48aT4uPG5hbWU+OyBzZWUgc2V0X3Byb3BlcnR5X3JlcXVpcmVtZW50cy5wYXRoX2Zvcm1hdFwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIENvY29zIGR1bXAgdHlwZTsgaW5mZXJyZWQgZnJvbSB2YWx1ZSB3aGVuIG9taXR0ZWRcIiB9LFxuICAgICAgICAgIHZhbHVlOiB7IHR5cGU6IFwiYW55XCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJTY2FsYXIsIHZlY3RvciwgY29sb3IsIG9yIGFzc2V0IGFzIHsgX191dWlkX18gfSAvIFVVSUQgc3RyaW5nOyBzZWUgcmVzb3VyY2VfdmFsdWVfZm9ybWF0c1wiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwidXBkYXRlX25vZGVcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjx1dWlkPlwiLCBwYXRoOiBcIl9fY29tcHNfXy4xLnNwcml0ZUZyYW1lXCIsIHZhbHVlOiB7IF9fdXVpZF9fOiBcIjxhc3NldC11dWlkPlwiIH0gfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZWxlY3Rfbm9kZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJTZWxlY3Qgb25lIG9yIG1vcmUgbm9kZXMgc28gdGhleSBhcHBlYXIgaW4gdGhlIEluc3BlY3RvclwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmcgfCBzdHJpbmdbXVwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTm9kZSBVVUlEIG9yIGxpc3Qgb2YgVVVJRHMgdG8gc2VsZWN0XCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJzZWxlY3Rfbm9kZVwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInVwZGF0ZV9ub2RlX3Byb3BlcnRpZXNcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJTZXQgbXVsdGlwbGUgcHJvcGVydGllcyBpbiBvbmUgcmVxdWVzdDsgcGF0aHMgYW5kIHZhbHVlIHJ1bGVzIG1hdGNoIHVwZGF0ZV9ub2RlLiBVc2UgYXNzZXQgcmVmZXJlbmNlcyBwZXIgcGF0aCB3aGVyZSBuZWVkZWQuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IG5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgcHJvcGVydGllczogeyB0eXBlOiBcIm9iamVjdFwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTWFwIG9mIHBhdGgg4oaSIHZhbHVlLiBSZXNvdXJjZSBwYXRocyBleHBlY3QgeyBfX3V1aWRfXyB9IG9yIGEgVVVJRCBzdHJpbmc7IHZlY3RvcnMgYW5kIGNvbG9ycyBhcyBvYmplY3RzIG9yIG51bWVyaWMgY29tcG9uZW50c1wiIH0sXG4gICAgICAgICAgdHlwZXM6IHsgdHlwZTogXCJvYmplY3RcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCBtYXAgb2YgcGF0aCDihpIgQ29jb3MgZHVtcCB0eXBlIChlLmcuIGNjLlNwcml0ZUZyYW1lKVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwidXBkYXRlX25vZGVfcHJvcGVydGllc1wiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPHV1aWQ+XCIsIHByb3BlcnRpZXM6IHsgXCJsYXllclwiOiAyNSwgXCJfX2NvbXBzX18uMC5jb250ZW50U2l6ZVwiOiB7IHdpZHRoOiAzNjAsIGhlaWdodDogNjQwIH0sIFwiX19jb21wc19fLjEuc3ByaXRlRnJhbWVcIjogeyBfX3V1aWRfXzogXCI8YXNzZXQtdXVpZD5cIiB9LCBcIl9fY29tcHNfXy4xLmNvbG9yXCI6IHsgcjogMjU1LCBnOiAyNTUsIGI6IDI1NSwgYTogMjU1IH0gfSB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImFkZF9jb21wb25lbnRcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJBdHRhY2ggYSBjb21wb25lbnQgdG8gYSBub2RlLiBFbmdpbmU6IHBhc3MgY2MuKiAoZS5nLiBjYy5TcHJpdGUpLiBDdXN0b20gVFMvSlM6IHBhc3Mgc2NyaXB0IGFzc2V0IHV1aWQsIHByb2plY3QgcGF0aCAoYXNzZXRzLy4uLi9Gb28udHMgb3IgZGI6Ly8uLi4pLCBvciBhIHVuaXF1ZSBiYXNlbmFtZSBmb3IgRm9vLnRzLy5qcyB1bmRlciBhc3NldHMuIEFmdGVyIGNyZWF0ZS1jb21wb25lbnQgdGhlIGJyaWRnZSByZS1xdWVyaWVzIHRoZSBub2RlOiBpZiB0aGUgZHVtcCBzaG93cyBubyBuZXcgY29tcG9uZW50IChvciBzY3JpcHQgdXVpZCBub3QgcmVmZXJlbmNlZCksIHJldHVybnMgc3RhdHVzIGVycm9y4oCUY3VzdG9tIHNjcmlwdHMgbXVzdCBjb21waWxlIGFuZCBleHRlbmQgQ29tcG9uZW50LiBVc2Ugc2tpcF92ZXJpZnk9dHJ1ZSBvbmx5IGFzIGFuIGVzY2FwZSBoYXRjaC5cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJUYXJnZXQgbm9kZSBVVUlEXCIgfSxcbiAgICAgICAgICBjb21wb25lbnROYW1lOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICAgICAgXCJjYy4qIGZvciBidWlsdC1pbnM7IG9yIHNjcmlwdCB1dWlkOyBvciBhc3NldHMvLi4uL015U2NyaXB0LnRzOyBvciB1bmlxdWUgTXlTY3JpcHQgbWF0Y2hpbmcgYSBzaW5nbGUgTXlTY3JpcHQudHMvLmpzIChhbWJpZ3VvdXMgYmFzZW5hbWVzIHJldHVybiBhbiBlcnJvciBsaXN0aW5nIHBhdGhzKVwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgc2tpcF92ZXJpZnk6IHtcbiAgICAgICAgICAgIHR5cGU6IFwiYm9vbGVhblwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiSWYgdHJ1ZSwgc2tpcCBwb3N0LWNyZWF0ZSBkdW1wIHZlcmlmaWNhdGlvbiAobGVnYWN5IGJlaGF2aW9yOyBub3QgcmVjb21tZW5kZWQpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJhZGRfY29tcG9uZW50XCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8dXVpZD5cIiwgY29tcG9uZW50TmFtZTogXCJjYy5TcHJpdGVcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInJlbW92ZV9jb21wb25lbnRcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJSZW1vdmUgb25lIGNvbXBvbmVudCBmcm9tIGEgbm9kZSB1c2luZyBzY2VuZS5yZW1vdmUtY29tcG9uZW50LiBQYXNzIGNvbXBvbmVudFV1aWQgZnJvbSBxdWVyeV9ub2RlIGR1bXAgKGNvbXBvbmVudCBpbnN0YW5jZSBpZCksIG9yIG5vZGUgdXVpZCArIGNvbXBvbmVudEluZGV4ICgwLWJhc2VkKS4gUHJlZmVyIHVuZG8gaW4gZWRpdG9yIGZvciBjb21wbGV4IGNhc2VzLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSUQgKHJlcXVpcmVkIHdoZW4gdXNpbmcgY29tcG9uZW50SW5kZXgpXCIgfSxcbiAgICAgICAgICBjb21wb25lbnRJbmRleDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIjAtYmFzZWQgaW5kZXggaW4gbm9kZSBfX2NvbXBzX18gbGlzdFwiIH0sXG4gICAgICAgICAgY29tcG9uZW50VXVpZDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkNvbXBvbmVudCBpbnN0YW5jZSBVVUlEIGZyb20gc2VyaWFsaXplZCBkdW1wIChhbHRlcm5hdGl2ZSB0byB1dWlkICsgY29tcG9uZW50SW5kZXgpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJyZW1vdmVfY29tcG9uZW50XCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBjb21wb25lbnRJbmRleDogMiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X25vZGVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiUmVzb2x2ZSBhIG5vZGUgVVVJRCBieSBpdHMgZGlzcGxheSBuYW1lIGluIHRoZSBjdXJyZW50IHNjZW5lXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgbmFtZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiSGllcmFyY2h5IGRpc3BsYXkgbmFtZSB0byBzZWFyY2ggZm9yXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9ub2RlXCIsIHBheWxvYWQ6IHsgbmFtZTogXCJDYW52YXNcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X3RyZWVcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJSZXR1cm4gdGhlIGZ1bGwgbm9kZSBoaWVyYXJjaHkgb2YgdGhlIGFjdGl2ZSBzY2VuZS4gT3B0aW9uYWwgc2NlbmVfYXNzZXRfdXVpZDogb3BlbnMgdGhhdCAuc2NlbmUgYXNzZXQgZmlyc3QgKHNhbWUgYXMgb3Blbl9zY2VuZSksIHRoZW4gcXVlcmllcyB0aGUgdHJlZeKAlGVkaXRvciBhY3RpdmUgc2NlbmUgY2hhbmdlczsgcmVzcG9uc2UgaW5jbHVkZXMgc2NlbmVfb3BlbmVkIHdoZW4gdXNlZC5cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBzY2VuZV9hc3NldF91dWlkOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiU2NlbmUgYXNzZXQgVVVJRDsgaWYgc2V0LCBjYWxscyBvcGVuLXNjZW5lIGJlZm9yZSBxdWVyeS1ub2RlLXRyZWVcIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X3RyZWVcIiwgcGF5bG9hZDoge30gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfbm9kZV9pbmZvXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIlJldHVybiB0aGUgZW5naW5lIHNlcmlhbGl6YXRpb24gZHVtcCBmb3Igb25lIG5vZGU7IHVzZSBxdWVyeV9ub2RlX2luc3BlY3RvciBmb3IgSW5zcGVjdG9yLWFsaWduZWQgcGF0aHMgYW5kIHdyaXRhYmxlIGZpZWxkc1wiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRFwiIH0sXG4gICAgICAgICAgaW5zcGVjdG9yOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIldoZW4gdHJ1ZSwgaW5jbHVkZSBhIGNvbXBhY3QgaW5zcGVjdG9yLXN0eWxlIHN1bW1hcnlcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X25vZGVfaW5mb1wiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPHV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9ub2RlX2luc3BlY3RvclwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIkxpc3Qgc2V0dGFibGUgcHJvcGVydGllcyBmcm9tIHRoZSBzZXJpYWxpemVkIGR1bXA6IG5vZGUga2V5cyBwbHVzIGVhY2ggY29tcG9uZW504oCZcyB0eXBlICh2aWEgX190eXBlX18vdHlwZSBsaWtlIHF1ZXJ5X3RyZWUpIGFuZCBwcm9wZXJ0aWVzIHVuZGVyIHZhbHVlL19fdmFsdWVfXyB3aGVuIHByZXNlbnQ7IHBhdGhzIGFyZSBzdWl0YWJsZSBmb3IgdXBkYXRlX25vZGVcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSURcIiB9LFxuICAgICAgICAgIGluY2x1ZGVEdW1wOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIldoZW4gdHJ1ZSwgYXR0YWNoIHRoZSBmdWxsIGVuZ2luZSBkdW1wIGFzIHdlbGxcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X25vZGVfaW5zcGVjdG9yXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8dXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBhc3NpZ25hYmxlIGFzc2V0cyBmb3IgYSByZXNvdXJjZSBwcm9wZXJ0eSAoc2FtZSBjaG9pY2VzIGFzIHRoZSBJbnNwZWN0b3IgcGlja2VyKTsgdXNlIGEgcmV0dXJuZWQgcm93IGluZGV4IGFzIGFzc2V0SW5kZXggb3IgdGhlIHBhdGggd2hlbiBhc3NpZ25pbmdcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSURcIiB9LFxuICAgICAgICAgIGNvbXBvbmVudDogeyB0eXBlOiBcIm51bWJlciB8IHN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkNvbXBvbmVudCBpbmRleCAoMC1iYXNlZCkgb3IgdHlwZSBuYW1lOyBpZiBvbWl0dGVkLCB0aGUgZmlyc3QgbWF0Y2hpbmcgcHJvcGVydHkgbmFtZSB3aW5zXCIgfSxcbiAgICAgICAgICBwcm9wZXJ0eTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiU2VyaWFsaXplZCBwcm9wZXJ0eSBuYW1lLCBlLmcuIHNwcml0ZUZyYW1lXCIgfSxcbiAgICAgICAgICBsaW1pdDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk1heGltdW0gcm93cyB0byByZXR1cm47IGRlZmF1bHQgMjAwXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25zXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBwcm9wZXJ0eTogXCJzcHJpdGVGcmFtZVwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwic2F2ZV9wcm9qZWN0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiU2F2ZSB0aGUgYWN0aXZlIHNjZW5lIHRvIGRpc2sgKHNuYXBzaG90IHRoZW4gcGVyc2lzdCkuIE5vIFNhdmUtQXMgZGlhbG9nLiBXaXRoIG5vIHBhdGgvbmFtZTogcHJlZmVycyBsYXN0IE1DUCBvcGVuX3NjZW5lIC8gcXVlcnlfdHJlZShzY2VuZV9hc3NldF91dWlkKSB0YXJnZXQsIHRoZW4gZWRpdG9yIHNjZW5lIFNlbGVjdGlvbiBpZiBhdmFpbGFibGUsIGVsc2UgYXNzZXRzL3NjZW5lcy9tYWluLnNjZW5lIChyZXNwb25zZSBpbmNsdWRlcyBpbXBsaWNpdF9zYXZlX3NvdXJjZSkuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcImRiOi8vYXNzZXRzLy4uLiBvciBhc3NldHMvLi4uL0Zvby5zY2VuZTsgLnNjZW5lIHN1ZmZpeCBhZGRlZCB3aGVuIG1pc3NpbmcuIEEgYmFyZSBmaWxlbmFtZSBpcyBzYXZlZCB1bmRlciBhc3NldHMvc2NlbmVzL1wiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgbmFtZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkZpbGVuYW1lIHdpdGhvdXQgZXh0ZW5zaW9uOyBzYXZlZCBhcyBhc3NldHMvc2NlbmVzLzxuYW1lPi5zY2VuZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwic2F2ZV9wcm9qZWN0XCIsIHBheWxvYWQ6IHsgbmFtZTogXCJMZXZlbDJcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImdldF9jb25zb2xlX2xvZ3NcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiUmVhZCBsb2cgbGluZXMgZnJvbSB0aGUgZWRpdG9yIENvbnNvbGUgcGFuZWxcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBsaW1pdDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk1heGltdW0gZW50cmllczsgb21pdCBmb3IgYWxsIGJ1ZmZlcmVkIGxpbmVzXCIgfSxcbiAgICAgICAgICBzaW5jZTogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9ubHkgZW50cmllcyB3aXRoIHRpbWVzdGFtcCBncmVhdGVyIHRoYW4gdGhpcyAobWlsbGlzZWNvbmRzKVwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlNldmVyaXR5IGZpbHRlcjogbG9nIHwgaW5mbyB8IHdhcm4gfCBlcnJvclwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiZ2V0X2NvbnNvbGVfbG9nc1wiLCBwYXlsb2FkOiB7IGxpbWl0OiAxMDAgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9hc3NldHNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiU2VhcmNoIHByb2plY3QgYXNzZXRzIGJ5IGdsb2IsIGZpbGUgZXh0ZW5zaW9uLCBhbmQvb3IgQ29jb3MgdHlwZTsgZWFjaCBoaXQgaW5jbHVkZXMgVVVJRCwgZGIgVVJMLCBhbmQgdHlwZVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHBhdHRlcm46IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICAgICAgXCJHbG9iIHN1Y2ggYXMgZGI6Ly9hc3NldHMvKiogb3IgYXNzZXRzLyoqOyB3aGVuIGVtcHR5IHRoZSBicmlkZ2UgbWF5IGJyb2FkZW4gdGhlIHNlYXJjaCB0byBsaXN0IHByb2plY3QgYXNzZXRzXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBleHRuYW1lOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZyB8IHN0cmluZ1tdXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJGaWxlIGV4dGVuc2lvbiBmaWx0ZXIsIGUuZy4gLnBuZyBvciBbXFxcIi5wbmdcXFwiLCBcXFwiLmpwZ1xcXCJdXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBjY1R5cGU6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nIHwgc3RyaW5nW11cIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkNvY29zIGFzc2V0IHR5cGUgZmlsdGVyIChlbmdpbmUgY2xhc3MgbmFtZSBvciBzY3JpcHQgVVVJRClcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGxpbWl0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiTWF4aW11bSBudW1iZXIgb2YgcmVzdWx0c1wiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDoge1xuICAgICAgICAgIGFjdGlvbjogXCJxdWVyeV9hc3NldHNcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHBhdHRlcm46IFwiYXNzZXRzL3RleHR1cmVzLyoqXCIsIGV4dG5hbWU6IFtcIi5wbmdcIiwgXCIuanBnXCJdLCBsaW1pdDogNTAgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwic2V0X3BhcmVudFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZXBhcmVudCBvbmUgb3IgbW9yZSBub2RlcyB1bmRlciBhIGRpZmZlcmVudCBwYXJlbnRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkczogeyB0eXBlOiBcInN0cmluZyB8IHN0cmluZ1tdXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOb2RlIFVVSUQocykgdG8gcmVwYXJlbnRcIiB9LFxuICAgICAgICAgIHBhcmVudDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTmV3IHBhcmVudCBub2RlIFVVSURcIiB9LFxuICAgICAgICAgIGtlZXBXb3JsZFRyYW5zZm9ybTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQcmVzZXJ2ZSB3b3JsZCBwb3NpdGlvbi9yb3RhdGlvbi9zY2FsZSBhZnRlciByZXBhcmVudGluZ1wiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwic2V0X3BhcmVudFwiLCBwYXlsb2FkOiB7IHV1aWRzOiBcIjx1dWlkPlwiLCBwYXJlbnQ6IFwiPHBhcmVudC11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwic2V0X25vZGVfb3JkZXJcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiU2V0IGEgbm9kZSdzIHNpYmxpbmcgaW5kZXggdW5kZXIgaXRzIHBhcmVudCAoMCA9IGZpcnN0IGNoaWxkKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRCB0byByZW9yZGVyXCIgfSxcbiAgICAgICAgICBwYXJlbnQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQYXJlbnQgVVVJRDsgaW5mZXJyZWQgZnJvbSB0aGUgbm9kZSB3aGVuIG9taXR0ZWRcIiB9LFxuICAgICAgICAgIGluZGV4OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJUYXJnZXQgc2libGluZyBpbmRleCAoMC1iYXNlZClcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInNldF9ub2RlX29yZGVyXCIsIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBpbmRleDogMCB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcIm1vdmVfbm9kZV9vcmRlclwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJNb3ZlIGEgbm9kZSBhbW9uZyBzaWJsaW5ncyBieSBhIHNpZ25lZCBzdGVwIGNvdW50IChuZWdhdGl2ZSB0b3dhcmQgZWFybGllciBzaWJsaW5ncywgcG9zaXRpdmUgdG93YXJkIGxhdGVyIG9uZXMpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTm9kZSBVVUlEIHRvIG1vdmVcIiB9LFxuICAgICAgICAgIHBhcmVudDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlBhcmVudCBVVUlEOyBpbmZlcnJlZCBmcm9tIHRoZSBub2RlIHdoZW4gb21pdHRlZFwiIH0sXG4gICAgICAgICAgb2Zmc2V0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJOdW1iZXIgb2Ygc2libGluZyBwb3NpdGlvbnMgdG8gc2hpZnQgKG5vbi16ZXJvIGludGVnZXIpXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJtb3ZlX25vZGVfb3JkZXJcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxub2RlLXV1aWQ+XCIsIG9mZnNldDogLTEgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJ3aWRnZXRfc2V0X2Z1bGxfc3RyZXRjaFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIkNvbmZpZ3VyZSBjYy5XaWRnZXQgZm9yIGZ1bGwtcmVjdCBzdHJldGNoIChhbGwgZWRnZXMgYWxpZ25lZCwgaG9yaXpvbnRhbCBhbmQgdmVydGljYWwgc3RyZXRjaCwgb3B0aW9uYWwgbWFyZ2lucykuIFRoZSBub2RlIG11c3QgYWxyZWFkeSBoYXZlIGNjLldpZGdldOKAlGFkZCBpdCB3aXRoIGFkZF9jb21wb25lbnQgZmlyc3QgaWYgbWlzc2luZ1wiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIk5vZGUgVVVJRCB0aGF0IG93bnMgY2MuV2lkZ2V0XCIgfSxcbiAgICAgICAgICBsZWZ0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiTGVmdCBtYXJnaW4gaW4gcGl4ZWxzOyBkZWZhdWx0IDBcIiB9LFxuICAgICAgICAgIHJpZ2h0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmlnaHQgbWFyZ2luIGluIHBpeGVsczsgZGVmYXVsdCAwXCIgfSxcbiAgICAgICAgICB0b3A6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJUb3AgbWFyZ2luIGluIHBpeGVsczsgZGVmYXVsdCAwXCIgfSxcbiAgICAgICAgICBib3R0b206IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJCb3R0b20gbWFyZ2luIGluIHBpeGVsczsgZGVmYXVsdCAwXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJ3aWRnZXRfc2V0X2Z1bGxfc3RyZXRjaFwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgbGVmdDogMCwgcmlnaHQ6IDAsIHRvcDogMCwgYm90dG9tOiAwIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiZHVwbGljYXRlX25vZGVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQ2xvbmUgbm9kZSBzdWJ0cmVlKHMpOyByZXNwb25zZSBpbmNsdWRlcyBVVUlEcyBvZiB0aGUgbmV3IHJvb3RzXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZHM6IHsgdHlwZTogXCJzdHJpbmcgfCBzdHJpbmdbXVwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiUm9vdCBub2RlIFVVSUQocykgdG8gZHVwbGljYXRlXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJkdXBsaWNhdGVfbm9kZVwiLCBwYXlsb2FkOiB7IHV1aWRzOiBcIjx1dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwib3Blbl9zY2VuZVwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJPcGVuIGEgLnNjZW5lIGFzc2V0IGluIHRoZSBlZGl0b3IgYnkgaXRzIGFzc2V0IFVVSURcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJVVUlEIG9mIHRoZSBzY2VuZSBhc3NldCAoZGlzY292ZXIgdmlhIHF1ZXJ5X2Fzc2V0cyBvbiAqLnNjZW5lKVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwib3Blbl9zY2VuZVwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPHNjZW5lLWFzc2V0LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9zY2VuZXNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBzY2VuZSBhc3NldHMgKC5zY2VuZSkgcmVnaXN0ZXJlZCBpbiB0aGUgcHJvamVjdFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIGxpbWl0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiTWF4aW11bSBudW1iZXIgb2Ygc2NlbmVzIHRvIHJldHVyblwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfc2NlbmVzXCIsIHBheWxvYWQ6IHt9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInNldF9hc3NldF9yZWZlcmVuY2VcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJBc3NpZ24gYSByZXNvdXJjZSB0byBhIGNvbXBvbmVudCBwcm9wZXJ0eSB1c2luZyBhc3NldFJlZiAoeyBfX3V1aWRfXyB9KSwgYXNzZXRVdWlkLCBvciBhc3NldEluZGV4IGZyb20gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9ucyAocHJvamVjdCBmaWxlIHBhdGhzIGFyZSBub3QgYWNjZXB0ZWQpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IG5vZGUgVVVJRCAoc2VlIHZhbHVlX3R5cGVzLnV1aWQpXCIgfSxcbiAgICAgICAgICBwYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJCcmlkZ2UgcGF0aDogY29tcG9uZW50cy88aT4vX192YWx1ZV9fLzxuYW1lPiwgZS5nLiBjb21wb25lbnRzLzAvX192YWx1ZV9fL3Nwcml0ZUZyYW1lXCIgfSxcbiAgICAgICAgICBhc3NldFV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJCYXJlIGFzc2V0IFVVSUQgc3RyaW5nXCIgfSxcbiAgICAgICAgICBhc3NldFJlZjogeyB0eXBlOiBcIm9iamVjdFwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlJlZmVyZW5jZSBvYmplY3Qgd2l0aCBfX3V1aWRfXywgZS5nLiB7IF9fdXVpZF9fOiBcXFwiLi4uXFxcIiB9XCIgfSxcbiAgICAgICAgICBhc3NldFJlZkpzb246IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJKU09OLWVuY29kZWQgcmVmZXJlbmNlOyBwYXJzZWQgb2JqZWN0IG11c3QgY29udGFpbiBfX3V1aWRfX1wiIH0sXG4gICAgICAgICAgYXNzZXRJbmRleDogeyB0eXBlOiBcIm51bWJlclwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIjAtYmFzZWQgcm93IGZyb20gcXVlcnlfcHJvcGVydHlfYXNzZXRfb3B0aW9uczsgcGF0aCBpcyByZXF1aXJlZCB3aXRoIHRoaXMgb3B0aW9uXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInNldF9hc3NldF9yZWZlcmVuY2VcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgcGF0aDogXCJjb21wb25lbnRzLzAvX192YWx1ZV9fL3Nwcml0ZUZyYW1lXCIsIGFzc2V0VXVpZDogXCI8c3ByaXRlZnJhbWUtYXNzZXQtdXVpZD5cIiB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZXRfY29tcG9uZW50X3Byb3BlcnR5XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiU2V0IGEgc2luZ2xlIGNvbXBvbmVudCBwcm9wZXJ0eSBieSBpbmRleCBvciB0eXBlIG5hbWUuIEZvciBhc3NldC1iYWNrZWQgZmllbGRzIHVzZSB2YWx1ZSAoVVVJRCBvciB7IF9fdXVpZF9fIH0pIG9yIGFzc2V0SW5kZXggZnJvbSBxdWVyeV9wcm9wZXJ0eV9hc3NldF9vcHRpb25z4oCUZG8gbm90IHBhc3MgcHJvamVjdCBmaWxlIHBhdGhzLiBBZGQgY2MuU3ByaXRlIGJlZm9yZSBhc3NpZ25pbmcgc3ByaXRlIHByb3BlcnRpZXMuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiVGFyZ2V0IG5vZGUgVVVJRCAoc2VlIHZhbHVlX3R5cGVzLnV1aWQpXCIgfSxcbiAgICAgICAgICBjb21wb25lbnQ6IHsgdHlwZTogXCJudW1iZXIgfCBzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIkNvbXBvbmVudCBpbmRleCAoMC1iYXNlZCkgb3IgcmVnaXN0ZXJlZCB0eXBlIG5hbWUgKGUuZy4gY2MuU3ByaXRlKVwiIH0sXG4gICAgICAgICAgcHJvcGVydHk6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlNlcmlhbGl6ZWQgcHJvcGVydHkgbmFtZSwgZS5nLiBzdHJpbmcsIHNwcml0ZUZyYW1lLCBjb2xvclwiIH0sXG4gICAgICAgICAgdmFsdWU6IHsgdHlwZTogXCJhbnlcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJMaXRlcmFsIHZhbHVlLCBVVUlEIHN0cmluZywgb3IgeyBfX3V1aWRfXyB9OyBvbWl0IG9ubHkgd2hlbiB1c2luZyBhc3NldEluZGV4IGFsb25lIGZvciBhIHJlc291cmNlIHByb3BlcnR5XCIgfSxcbiAgICAgICAgICB2YWx1ZUpzb246IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJKU09OLWVuY29kZWQgdmFsdWU7IGVtYmVkZGVkIGFzc2V0IHJlZnMgbXVzdCB1c2UgX191dWlkX19cIiB9LFxuICAgICAgICAgIGFzc2V0SW5kZXg6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCIwLWJhc2VkIHJvdyBmcm9tIHF1ZXJ5X3Byb3BlcnR5X2Fzc2V0X29wdGlvbnMgKHJlc291cmNlIHByb3BlcnRpZXMgd2hlbiB2YWx1ZSBpcyBvbWl0dGVkKVwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIENvY29zIGR1bXAgdHlwZSB0byBwYWlyIHdpdGggdmFsdWUsIGUuZy4gY2MuU3ByaXRlRnJhbWVcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwic2V0X2NvbXBvbmVudF9wcm9wZXJ0eVwiLFxuICAgICAgICAgIHBheWxvYWQ6IHsgdXVpZDogXCI8bm9kZS11dWlkPlwiLCBjb21wb25lbnQ6IFwiY2MuU3ByaXRlXCIsIHByb3BlcnR5OiBcInNwcml0ZUZyYW1lXCIsIHZhbHVlOiB7IF9fdXVpZF9fOiBcIjxzcHJpdGVmcmFtZS1hc3NldC11dWlkPlwiIH0gfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwibGlzdF9wcm9qZWN0X2NvbmZpZ19wYWNrYWdlc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJldHVybiBhIHN0YXRpYyBsaXN0IG9mIGNvbW1vbiBFZGl0b3IgcHJvamVjdCBxdWVyeS1jb25maWcgcGFja2FnZSBpZHMgKGVuZ2luZSwgcHJvamVjdCwgYnVpbGRlciwg4oCmKTsgbm90IGV4aGF1c3RpdmUgZm9yIGV2ZXJ5IENyZWF0b3IgdmVyc2lvbi4gVXNlIHF1ZXJ5X3Byb2plY3RfY29uZmlnIHdpdGgga2V5IGZvciBlYWNoIHBhY2thZ2UgeW91IG5lZWQuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJsaXN0X3Byb2plY3RfY29uZmlnX3BhY2thZ2VzXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfcHJvamVjdF9jb25maWdcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJSZWFkIG9uZSBwcm9qZWN0IHNldHRpbmdzIHBhY2thZ2U7IGtleSBpcyByZXF1aXJlZCAoRWRpdG9yIE1lc3NhZ2UgQVBJKS4gU2VlIGxpc3RfcHJvamVjdF9jb25maWdfcGFja2FnZXMgZm9yIGNvbW1vbiBrZXlzLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIGtleTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiU2V0dGluZ3MgcGFja2FnZSBpZCAocmVxdWlyZWQpOyB0cnkgbGlzdF9wcm9qZWN0X2NvbmZpZ19wYWNrYWdlc1wiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkRvdCBvciBzbGFzaCBwYXRoIGluc2lkZSB0aGUgcGFja2FnZTsgb21pdCB0byByZXR1cm4gdGhlIHdob2xlIG9iamVjdFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfcHJvamVjdF9jb25maWdcIiwgcGF5bG9hZDogeyBrZXk6IFwiZW5naW5lXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzZXRfcHJvamVjdF9jb25maWdcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiV3JpdGUgYSBwcm9qZWN0IHNldHRpbmcgdmFsdWUgYXQgcGFja2FnZSBrZXkgYW5kIHBhdGhcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBrZXk6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlNldHRpbmdzIHBhY2thZ2UgaWRcIiB9LFxuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IHRydWUsIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBwYXRoOyBuZXN0ZWQgb2JqZWN0cyBpbiB2YWx1ZSBhcmUgZmxhdHRlbmVkIHRvIG11bHRpcGxlIGxlYWYgd3JpdGVzXCIgfSxcbiAgICAgICAgICB2YWx1ZTogeyB0eXBlOiBcImFueVwiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiTmV3IHZhbHVlOiBzY2FsYXIgb3Igb2JqZWN0IChvYmplY3QgdmFsdWVzIGV4cGFuZCB0byBjaGlsZCBwYXRocylcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInNldF9wcm9qZWN0X2NvbmZpZ1wiLCBwYXlsb2FkOiB7IGtleTogXCJwcm9qZWN0XCIsIHBhdGg6IFwiZ2VuZXJhbC5kZXNpZ25SZXNvbHV0aW9uXCIsIHZhbHVlOiB7IHdpZHRoOiAzNjAsIGhlaWdodDogNjQwLCBmaXRXaWR0aDogZmFsc2UsIGZpdEhlaWdodDogdHJ1ZSB9IH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY2xlYXJfc2NlbmVcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiRGVsZXRlIGV2ZXJ5IGNoaWxkIG9mIHRoZSBzY2VuZSByb290IG5vZGUgKHRoZSByb290IGl0c2VsZiByZW1haW5zKVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY2xlYXJfc2NlbmVcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjbGVhcl9zZWxlY3Rpb25cIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQ2xlYXIgdGhlIGVkaXRvciBzZWxlY3Rpb24gKG5vZGVzIGFuZCByZWxhdGVkIG9iamVjdHMpXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJjbGVhcl9zZWxlY3Rpb25cIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjbGVhcl9jb25zb2xlXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkNsZWFyIHRoZSBlZGl0b3IgQ29uc29sZSBwYW5lbCBvdXRwdXRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICByZWdleDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIldoZW4gc2V0LCBvbmx5IGxpbmVzIG1hdGNoaW5nIHRoaXMgcmVnZXggYXJlIGNsZWFyZWRcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImNsZWFyX2NvbnNvbGVcIiB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjbGVhcl9jb25zb2xlX2xvZ3NcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiQWxpYXMgb2YgY2xlYXJfY29uc29sZVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge30sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY2xlYXJfY29uc29sZV9sb2dzXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicmVmcmVzaF9hc3NldHNcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiUmVmcmVzaCB0aGUgYXNzZXQgZGF0YWJhc2UgZm9yIGEgZm9sZGVyIG9yIHRoZSBlbnRpcmUgbGlicmFyeVwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJGb2xkZXIgb3IgYXNzZXQgVVJMIHRvIHJlZnJlc2g7IG9taXQgZm9yIGEgZnVsbC1saWJyYXJ5IHJlZnJlc2hcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInJlZnJlc2hfYXNzZXRzXCIsIHBheWxvYWQ6IHsgcGF0aDogXCJhc3NldHNcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInJlaW1wb3J0X2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkZvcmNlIHRoZSBpbXBvcnRlciB0byBydW4gYWdhaW4gZm9yIGFuIGFzc2V0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicmVpbXBvcnRfYXNzZXRcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxhc3NldC11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY3JlYXRlX2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOiBcIkNyZWF0ZSBhIG5ldyBmaWxlIHVuZGVyIHRoZSBwcm9qZWN0IGFzc2V0cyB0cmVlXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiRGVzdGluYXRpb246IGFzc2V0cy8uLi4sIGRiOi8vYXNzZXRzLy4uLiwgb3IgcmVsYXRpdmUgdW5kZXIgYXNzZXRzLyAobm9ybWFsaXplZCB0byBkYjovLyBmb3IgdGhlIGVkaXRvciBBUEkpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBjb250ZW50OiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJJbml0aWFsIGZpbGUgYm9keSBhcyBVVEYtOCB0ZXh0XCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBvdmVyd3JpdGU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmVwbGFjZSB0aGUgZmlsZSB3aGVuIGl0IGFscmVhZHkgZXhpc3RzXCIgfSxcbiAgICAgICAgICByZW5hbWU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGljayBhIG5vbi1jb25mbGljdGluZyBuYW1lIGF1dG9tYXRpY2FsbHlcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImNyZWF0ZV9hc3NldFwiLCBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL2NvbmZpZy5qc29uXCIsIGNvbnRlbnQ6IFwie31cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImRlbGV0ZV9hc3NldFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZW1vdmUgYW4gYXNzZXQgZnJvbSB0aGUgcHJvamVjdCBieSBVVUlEIG9yIHBhdGhcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRCAocHJvdmlkZSB1dWlkIG9yIHBhdGg7IHV1aWQgdGFrZXMgcHJlY2VkZW5jZSBpZiBib3RoIGFyZSBzZXQpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiUHJvamVjdC1yZWxhdGl2ZSBhc3NldCBwYXRoIHdoZW4gdXVpZCBpcyBub3QgdXNlZFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDoge1xuICAgICAgICAgIGFjdGlvbjogXCJkZWxldGVfYXNzZXRcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL29sZC9jb25maWcuanNvblwiIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNvcHlfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiRHVwbGljYXRlIGFuIGFzc2V0IHRvIGFub3RoZXIgbG9jYXRpb25cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICBzcmM6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlNvdXJjZSBVVUlEIG9yIHByb2plY3QtcmVsYXRpdmUgcGF0aFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgZGVzdDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiRGVzdGluYXRpb24gcGF0aCByZWxhdGl2ZSB0byB0aGUgcHJvamVjdCByb290XCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBvdmVyd3JpdGU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmVwbGFjZSBkZXN0aW5hdGlvbiB3aGVuIGl0IGV4aXN0c1wiIH0sXG4gICAgICAgICAgcmVuYW1lOiB7IHR5cGU6IFwiYm9vbGVhblwiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlBpY2sgYSBub24tY29uZmxpY3RpbmcgZGVzdGluYXRpb24gbmFtZVwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY29weV9hc3NldFwiLCBwYXlsb2FkOiB7IHNyYzogXCJhc3NldHMvYS5wbmdcIiwgZGVzdDogXCJhc3NldHMvYi5wbmdcIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcIm1vdmVfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiTW92ZSBvciByZW5hbWUgYW4gYXNzZXQgd2l0aGluIHRoZSBwcm9qZWN0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgc3JjOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJTb3VyY2UgVVVJRCBvciBwcm9qZWN0LXJlbGF0aXZlIHBhdGhcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGRlc3Q6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogdHJ1ZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlRhcmdldCBwYXRoIHJlbGF0aXZlIHRvIHRoZSBwcm9qZWN0IHJvb3RcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIG92ZXJ3cml0ZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSZXBsYWNlIGRlc3RpbmF0aW9uIHdoZW4gaXQgZXhpc3RzXCIgfSxcbiAgICAgICAgICByZW5hbWU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUGljayBhIG5vbi1jb25mbGljdGluZyBkZXN0aW5hdGlvbiBuYW1lXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJtb3ZlX2Fzc2V0XCIsIHBheWxvYWQ6IHsgc3JjOiBcImFzc2V0cy9vbGQuanNvblwiLCBkZXN0OiBcImFzc2V0cy9uZXcuanNvblwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfYXNzZXRfaW5mb1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZXR1cm4gbWV0YWRhdGEgZm9yIG9uZSBhc3NldFwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEICh1dWlkIG9yIHBhdGggcmVxdWlyZWQ7IHV1aWQgd2lucyBpZiBib3RoKVwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlByb2plY3QtcmVsYXRpdmUgcGF0aCB3aGVuIHV1aWQgaXMgb21pdHRlZFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDoge1xuICAgICAgICAgIGFjdGlvbjogXCJxdWVyeV9hc3NldF9pbmZvXCIsXG4gICAgICAgICAgcGF5bG9hZDogeyBwYXRoOiBcImFzc2V0cy9kYXRhL2NvbmZpZy5qc29uXCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwib3Blbl9hc3NldFwiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJPcGVuIGFuIGFzc2V0IGluIHRoZSBhcHByb3ByaWF0ZSBlZGl0b3IgaW5zcGVjdG9yXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgdXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogdHJ1ZSwgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwib3Blbl9hc3NldFwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPGFzc2V0LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJzYXZlX2Fzc2V0XCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiT3ZlcndyaXRlIGFuIGFzc2V0IGZpbGUgb24gZGlzayB3aXRoIG5ldyB0ZXh0IGNvbnRlbnQuIE9uIHN1Y2Nlc3MsIC5wcmVmYWIvLnNjZW5lIHRhcmdldHMgbWF5IGluY2x1ZGUgc2VyaWFsaXphdGlvbl93YXJuaW5nOiBoYW5kLXdyaXR0ZW4gSlNPTiByaXNrcyBNaXNzaW5nU2NyaXB0IGZvciBjdXN0b20gc2NyaXB0c+KAlHByZWZlciBhZGRfY29tcG9uZW50IGFuZCBwcm9wZXJ0eSB0b29scyBvciBDcmVhdG9yLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEICh1dWlkIG9yIHBhdGggcmVxdWlyZWQ7IHV1aWQgd2lucyBpZiBib3RoKVwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIlByb2plY3QtcmVsYXRpdmUgcGF0aCB3aGVuIHV1aWQgaXMgb21pdHRlZFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgY29udGVudDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiRnVsbCByZXBsYWNlbWVudCBmaWxlIGJvZHlcIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwic2F2ZV9hc3NldFwiLFxuICAgICAgICAgIHBheWxvYWQ6IHsgcGF0aDogXCJhc3NldHMvZGF0YS9jb25maWcuanNvblwiLCBjb250ZW50OiBcInsgXFxcImRlYnVnXFxcIjogdHJ1ZSB9XCIgfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiY2xlYXJfYXNzZXRcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiVHJ1bmNhdGUgb3IgcmVwbGFjZSBhbiBhc3NldCBmaWxlIGJvZHkgd2l0aG91dCBkZWxldGluZyB0aGUgYXNzZXQgZW50cnlcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiQXNzZXQgVVVJRCAodXVpZCBvciBwYXRoIHJlcXVpcmVkOyB1dWlkIHdpbnMgaWYgYm90aClcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJQcm9qZWN0LXJlbGF0aXZlIHBhdGggd2hlbiB1dWlkIGlzIG9taXR0ZWRcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGNvbnRlbnQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCByZXBsYWNlbWVudCB0ZXh0IGFmdGVyIGNsZWFyOyBkZWZhdWx0cyB0byBlbXB0eSBzdHJpbmdcIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHtcbiAgICAgICAgICBhY3Rpb246IFwiY2xlYXJfYXNzZXRcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHBhdGg6IFwiYXNzZXRzL2RhdGEvY29uZmlnLmpzb25cIiwgY29udGVudDogXCJ7fVwiIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X2Fzc2V0X2RlcGVuZGVuY2llc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IGFzc2V0cyB0aGlzIGFzc2V0IGRlcGVuZHMgb25cIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEIG9yIHByb2plY3QtcmVsYXRpdmUgcGF0aFwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkRlcGVuZGVuY3kga2luZDogYXNzZXQgfCBzY3JpcHQgfCBhbGxcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X2Fzc2V0X2RlcGVuZGVuY2llc1wiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPGFzc2V0LXV1aWQ+XCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJxdWVyeV9hc3NldF91c2Vyc1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IGFzc2V0cyB0aGF0IHJlZmVyZW5jZSB0aGUgZ2l2ZW4gYXNzZXRcIixcbiAgICAgICAgcGF5bG9hZF9zY2hlbWE6IHtcbiAgICAgICAgICB1dWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiB0cnVlLCBkZXNjcmlwdGlvbjogXCJBc3NldCBVVUlEIG9yIHByb2plY3QtcmVsYXRpdmUgcGF0aFwiIH0sXG4gICAgICAgICAgdHlwZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlJlZmVyZW5jZSBraW5kOiBhc3NldCB8IHNjcmlwdCB8IGFsbFwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwicXVlcnlfYXNzZXRfdXNlcnNcIiwgcGF5bG9hZDogeyB1dWlkOiBcIjxhc3NldC11dWlkPlwiIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwidW5kb1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJVbmRvIHRoZSBtb3N0IHJlY2VudCBlZGl0b3IgdW5kb2FibGUgYWN0aW9uXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJ1bmRvXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicmVkb1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjogXCJSZWRvIHRoZSBsYXN0IHVuZG9uZSBlZGl0b3IgYWN0aW9uXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7fSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJyZWRvXCIgfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwiaW5zdGFudGlhdGVfcHJlZmFiXCIsXG4gICAgICAgIGRlc2NyaXB0aW9uOlxuICAgICAgICAgIFwiQ3JlYXRlIGEgc2NlbmUgaW5zdGFuY2UgZnJvbSBhIC5wcmVmYWIgYXNzZXQuIFN1cHBseSBwcmVmYWJVdWlkIG9yIHByZWZhYlBhdGggKGFsaWFzIGFzc2V0UGF0aCkuIFRoZSBicmlkZ2UgdHJpZXMgY29tcGF0aWJsZSBlZGl0b3IgY3JlYXRlLW5vZGUgcGF5bG9hZHMuXCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcHJlZmFiVXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlVVSUQgb2YgdGhlIC5wcmVmYWIgYXNzZXQgZnJvbSBxdWVyeV9hc3NldHNcIiB9LFxuICAgICAgICAgIHByZWZhYlBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQcm9qZWN0IHBhdGggc3VjaCBhcyBhc3NldHMvcHJlZmFicy9IZXJvLnByZWZhYlwiIH0sXG4gICAgICAgICAgYXNzZXRQYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiU2FtZSBhcyBwcmVmYWJQYXRoXCIgfSxcbiAgICAgICAgICBwYXJlbnQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQYXJlbnQgbm9kZSBVVUlEOyBvbWl0IHRvIHBhcmVudCB1bmRlciB0aGUgc2NlbmUgcm9vdFwiIH0sXG4gICAgICAgICAgbmFtZTogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIk9wdGlvbmFsIG5ldyBuYW1lIGZvciB0aGUgaW5zdGFudGlhdGVkIHJvb3Qgbm9kZVwiIH0sXG4gICAgICAgICAgcG9zaXRpb246IHtcbiAgICAgICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCB7IHgsIHksIHo/IH0gYXBwbGllZCB0byB0aGUgbmV3IHJvb3QgYWZ0ZXIgY3JlYXRpb25cIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImluc3RhbnRpYXRlX3ByZWZhYlwiLCBwYXlsb2FkOiB7IHByZWZhYlBhdGg6IFwiYXNzZXRzL3ByZWZhYnMvSGVyby5wcmVmYWJcIiwgcGFyZW50OiBcIjxwYXJlbnQtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImJ1aWxkX3Byb2plY3RcIixcbiAgICAgICAgZGVzY3JpcHRpb246IFwiU3RhcnQgYSBDb2NvcyBDcmVhdG9yIGJ1aWxkIGZvciB0aGUgb3BlbiBwcm9qZWN0XCIsXG4gICAgICAgIHBheWxvYWRfc2NoZW1hOiB7XG4gICAgICAgICAgcGxhdGZvcm06IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJCdWlsZCB0ZW1wbGF0ZSBuYW1lOyBkZWZhdWx0IHdlYi1tb2JpbGVcIiB9XG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiYnVpbGRfcHJvamVjdFwiLCBwYXlsb2FkOiB7IHBsYXRmb3JtOiBcIndlYi1tb2JpbGVcIiB9IH1cbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwicXVlcnlfcHJlZmFic1wiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIkxpc3QgcHJvamVjdCAucHJlZmFiIGFzc2V0cyB2aWEgYXNzZXQtZGIgKHNhbWUgZGF0YSBzaGFwZSBhcyBxdWVyeV9hc3NldHMgd2l0aCBleHRuYW1lIC5wcmVmYWIpLiBPcHRpb25hbCBnbG9iIHBhdHRlcm4gYW5kIGxpbWl0LlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHBhdHRlcm46IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCBnbG9iLCBlLmcuIGRiOi8vYXNzZXRzL3ByZWZhYnMvKipcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGxpbWl0OiB7IHR5cGU6IFwibnVtYmVyXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiTWF4IHJvd3M7IGRlZmF1bHQgYWxsIHJldHVybmVkIGJ5IGVuZ2luZSwgY2FwcGVkIGF0IDIwMDAgd2hlbiBzZXRcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcInF1ZXJ5X3ByZWZhYnNcIiwgcGF5bG9hZDogeyBwYXR0ZXJuOiBcImRiOi8vYXNzZXRzL3ByZWZhYnMvKipcIiwgbGltaXQ6IDEwMCB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcInF1ZXJ5X3ByZWZhYlwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIlJlYWQgb25lIHByZWZhYiBhc3NldDogdmFsaWRhdGVzIHR5cGUgaXMgUHJlZmFiLCByZXR1cm5zIHF1ZXJ5LWFzc2V0LWluZm8gcGF5bG9hZC4gT3B0aW9uYWwgZGVwZW5kZW5jeSAvIHVzZXIgbGlzdHMgKHNhbWUgYXMgcXVlcnlfYXNzZXRfZGVwZW5kZW5jaWVzIC8gcXVlcnlfYXNzZXRfdXNlcnMpLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHByZWZhYlV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQcmVmYWIgYXNzZXQgdXVpZCAoYWxpYXM6IGFzc2V0VXVpZClcIiB9LFxuICAgICAgICAgIGFzc2V0VXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlNhbWUgYXMgcHJlZmFiVXVpZFwiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlByb2plY3QgcGF0aCBvciBkYjovLyBVUkwgdG8gdGhlIC5wcmVmYWJcIiB9LFxuICAgICAgICAgIHByZWZhYlBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJBbGlhcyBvZiBwYXRoXCIgfSxcbiAgICAgICAgICBpbmNsdWRlX2RlcGVuZGVuY2llczoge1xuICAgICAgICAgICAgdHlwZTogXCJib29sZWFuXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJXaGVuIHRydWUsIGluY2x1ZGUgZGVwZW5kZW5jaWVzIGFycmF5XCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBkZXBfdHlwZToge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcImFzc2V0IHwgc2NyaXB0IHwgYWxsIHdoZW4gaW5jbHVkZV9kZXBlbmRlbmNpZXMgKGRlZmF1bHQgYXNzZXQpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBpbmNsdWRlX3VzZXJzOiB7XG4gICAgICAgICAgICB0eXBlOiBcImJvb2xlYW5cIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIldoZW4gdHJ1ZSwgaW5jbHVkZSByZWZlcmVuY2luZyBhc3NldHNcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHVzZXJzX3R5cGU6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJhc3NldCB8IHNjcmlwdCB8IGFsbCB3aGVuIGluY2x1ZGVfdXNlcnMgKGRlZmF1bHQgYXNzZXQpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7IGFjdGlvbjogXCJxdWVyeV9wcmVmYWJcIiwgcGF5bG9hZDogeyBwcmVmYWJQYXRoOiBcImFzc2V0cy9wcmVmYWJzL0hlcm8ucHJlZmFiXCIsIGluY2x1ZGVfZGVwZW5kZW5jaWVzOiB0cnVlIH0gfSxcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIG5hbWU6IFwidXBkYXRlX3ByZWZhYlwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIk92ZXJ3cml0ZSBhbiBleGlzdGluZyAucHJlZmFiIGZyb20gdGhlIGN1cnJlbnQgc2NlbmUgc3VidHJlZSByb290ZWQgYXQgdXVpZC9ub2RlVXVpZCAoc2NlbmUgY3JlYXRlLXByZWZhYiB0byBzYW1lIGFzc2V0IHVybCkuIFRhcmdldCBwcmVmYWIgbXVzdCBhbHJlYWR5IGV4aXN0OyB1c2UgY3JlYXRlX3ByZWZhYiBmb3IgbmV3IGZpbGVzLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJIaWVyYXJjaHkgcm9vdCBub2RlIFVVSUQgdG8gc2VyaWFsaXplIChvciBub2RlVXVpZClcIiB9LFxuICAgICAgICAgIG5vZGVVdWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQWxpYXMgb2YgdXVpZFwiIH0sXG4gICAgICAgICAgcHJlZmFiVXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkV4aXN0aW5nIHByZWZhYiBhc3NldCB1dWlkIHRvIG92ZXJ3cml0ZVwiIH0sXG4gICAgICAgICAgcHJlZmFiUGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkV4aXN0aW5nIC5wcmVmYWIgcGF0aCBvciBkYjovLyBVUkxcIiB9LFxuICAgICAgICAgIHRhcmdldFBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJBbGlhcyBvZiBwcmVmYWJQYXRoXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcInVwZGF0ZV9wcmVmYWJcIixcbiAgICAgICAgICBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgcHJlZmFiUGF0aDogXCJhc3NldHMvcHJlZmFicy9IZXJvLnByZWZhYlwiIH0sXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImRlbGV0ZV9wcmVmYWJcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJEZWxldGUgYSAucHJlZmFiIGFzc2V0IGFmdGVyIHZhbGlkYXRpbmcgaXRzIHR5cGUgKHByZWZlciBvdmVyIGRlbGV0ZV9hc3NldCB3aGVuIHlvdSB3YW50IGEgUHJlZmFiLW9ubHkgZ3VhcmQpLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHByZWZhYlV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQcmVmYWIgYXNzZXQgdXVpZCAoYWxpYXM6IGFzc2V0VXVpZClcIiB9LFxuICAgICAgICAgIGFzc2V0VXVpZDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlNhbWUgYXMgcHJlZmFiVXVpZFwiIH0sXG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIlBhdGggb3IgZGI6Ly8gdG8gLnByZWZhYlwiIH0sXG4gICAgICAgICAgcHJlZmFiUGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCByZXF1aXJlZDogZmFsc2UsIGRlc2NyaXB0aW9uOiBcIkFsaWFzIG9mIHBhdGhcIiB9LFxuICAgICAgICB9LFxuICAgICAgICBleGFtcGxlX3JlcXVlc3Q6IHsgYWN0aW9uOiBcImRlbGV0ZV9wcmVmYWJcIiwgcGF5bG9hZDogeyBwcmVmYWJVdWlkOiBcIjxwcmVmYWItYXNzZXQtdXVpZD5cIiB9IH0sXG4gICAgICB9LFxuICAgICAge1xuICAgICAgICBuYW1lOiBcImNyZWF0ZV9wcmVmYWJcIixcbiAgICAgICAgZGVzY3JpcHRpb246XG4gICAgICAgICAgXCJTZXJpYWxpemUgYSBzY2VuZSBub2RlIHN1YnRyZWUgdG8gYSBuZXcgLnByZWZhYiB1bmRlciBhc3NldHMvIChkYjovLyBVUkwpLiBSZWZyZXNoZXMgdGhlIGRlc3RpbmF0aW9uIGZvbGRlciBpbiB0aGUgYXNzZXQgZGF0YWJhc2U7IGNhbGwgc2F2ZV9wcm9qZWN0IHRvIHBlcnNpc3QgdGhlIHNjZW5lLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIHV1aWQ6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJSb290IG5vZGUgVVVJRCB0byBleHBvcnQgKG9yIHVzZSBub2RlVXVpZClcIiB9LFxuICAgICAgICAgIG5vZGVVdWlkOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQWxpYXMgb2YgdXVpZFwiIH0sXG4gICAgICAgICAgcGF0aDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiB0cnVlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiT3V0cHV0IHBhdGggc3VjaCBhcyBhc3NldHMvcHJlZmFicy9OYW1lLnByZWZhYiBvciBkYjovL2Fzc2V0cy8uLi47IC5wcmVmYWIgc3VmZml4IGFkZGVkIHdoZW4gbWlzc2luZ1wiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIGV4YW1wbGVfcmVxdWVzdDogeyBhY3Rpb246IFwiY3JlYXRlX3ByZWZhYlwiLCBwYXlsb2FkOiB7IHV1aWQ6IFwiPG5vZGUtdXVpZD5cIiwgcGF0aDogXCJhc3NldHMvcHJlZmFicy9NeU5vZGUucHJlZmFiXCIgfSB9LFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJjcmVhdGVfc3ByaXRlX2ZyYW1lX2FuaW1hdGlvblwiLFxuICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICBcIkF1dGhvciBhIDJEIGZsaXAtYm9vayBBbmltYXRpb25DbGlwICguYW5pbSkgdGhhdCBhbmltYXRlcyBjYy5TcHJpdGUuc3ByaXRlRnJhbWUuIFdyaXRlcyBzZXJpYWxpemVkIGNsaXAgSlNPTiB1bmRlciBhc3NldHMvIGFuZCBjYW4gYXNzaWduIGNjLkFuaW1hdGlvbi5kZWZhdWx0Q2xpcCBvbiBhIHRhcmdldCBub2RlLiBUaGUgU3ByaXRlIG11c3QgbGl2ZSBvbiB0aGUgc2FtZSBub2RlIGFzIGNjLkFuaW1hdGlvbiBvciBvbiBhIGNoaWxkIG5hbWVkIGJ5IHNwcml0ZU5vZGVQYXRoLlwiLFxuICAgICAgICBwYXlsb2FkX3NjaGVtYToge1xuICAgICAgICAgIGZyYW1lczoge1xuICAgICAgICAgICAgdHlwZTogXCJhcnJheVwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjpcbiAgICAgICAgICAgICAgXCJPcmRlcmVkIGZyYW1lczogcHJvamVjdCBwYXRocyB0byB0ZXh0dXJlcyBvciBTcHJpdGVGcmFtZSBhc3NldHMsIG9yIFNwcml0ZUZyYW1lIFVVSURzOyBpbWFnZXMgcmVzb2x2ZSB0byBTcHJpdGVGcmFtZSBzdWItYXNzZXRzXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBwYXRoOiB7XG4gICAgICAgICAgICB0eXBlOiBcInN0cmluZ1wiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IHRydWUsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPdXRwdXQgY2xpcCBwYXRoLCBlLmcuIGFzc2V0cy9hbmltYXRpb25zL3J1bi5hbmltXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBmcHM6IHsgdHlwZTogXCJudW1iZXJcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQbGF5YmFjayByYXRlIGluIGZyYW1lcyBwZXIgc2Vjb25kOyBkZWZhdWx0IDEyXCIgfSxcbiAgICAgICAgICB3cmFwTW9kZToge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkNsaXAgd3JhcCBtb2RlOiBsb29wIHwgbm9ybWFsOyBkZWZhdWx0IGxvb3BcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIGNsaXBOYW1lOiB7IHR5cGU6IFwic3RyaW5nXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiQ2xpcCBkaXNwbGF5IG5hbWU7IGRlZmF1bHRzIHRvIHRoZSBmaWxlIG5hbWUgc3RlbVwiIH0sXG4gICAgICAgICAgc3ByaXRlTm9kZVBhdGg6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJDaGlsZCBwYXRoIGZyb20gdGhlIEFuaW1hdGlvbiBob3N0IHdoZW4gY2MuU3ByaXRlIGlzIG5vdCBvbiB0aGUgc2FtZSBub2RlIChlLmcuIEljb24pXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBzcHJpdGVDaGlsZFBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJBbGlhcyBvZiBzcHJpdGVOb2RlUGF0aFwiIH0sXG4gICAgICAgICAgbm9kZVV1aWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICByZXF1aXJlZDogZmFsc2UsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJTY2VuZSBub2RlIHRoYXQgb3ducyBvciB3aWxsIHJlY2VpdmUgY2MuQW5pbWF0aW9uOyB3aGVuIHNldCwgZGVmYXVsdENsaXAgcG9pbnRzIHRvIHRoZSBuZXcgY2xpcFwiLFxuICAgICAgICAgIH0sXG4gICAgICAgICAgdXVpZDoge1xuICAgICAgICAgICAgdHlwZTogXCJzdHJpbmdcIixcbiAgICAgICAgICAgIHJlcXVpcmVkOiBmYWxzZSxcbiAgICAgICAgICAgIGRlc2NyaXB0aW9uOiBcIkFsaWFzIG9mIG5vZGVVdWlkIGZvciB3aXJpbmdcIixcbiAgICAgICAgICB9LFxuICAgICAgICAgIHBsYXlPbkxvYWQ6IHtcbiAgICAgICAgICAgIHR5cGU6IFwiYm9vbGVhblwiLFxuICAgICAgICAgICAgcmVxdWlyZWQ6IGZhbHNlLFxuICAgICAgICAgICAgZGVzY3JpcHRpb246IFwiV2hlbiB3aXJpbmcgQW5pbWF0aW9uLCBhbHNvIHNldCBwbGF5T25Mb2FkIChkZWZhdWx0IHRydWUpXCIsXG4gICAgICAgICAgfSxcbiAgICAgICAgICBvdmVyd3JpdGU6IHsgdHlwZTogXCJib29sZWFuXCIsIHJlcXVpcmVkOiBmYWxzZSwgZGVzY3JpcHRpb246IFwiUmVwbGFjZSBhbiBleGlzdGluZyBmaWxlIGF0IHBhdGhcIiB9LFxuICAgICAgICAgIHJlbmFtZTogeyB0eXBlOiBcImJvb2xlYW5cIiwgcmVxdWlyZWQ6IGZhbHNlLCBkZXNjcmlwdGlvbjogXCJQaWNrIGEgbm9uLWNvbmZsaWN0aW5nIG91dHB1dCBuYW1lXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgZXhhbXBsZV9yZXF1ZXN0OiB7XG4gICAgICAgICAgYWN0aW9uOiBcImNyZWF0ZV9zcHJpdGVfZnJhbWVfYW5pbWF0aW9uXCIsXG4gICAgICAgICAgcGF5bG9hZDoge1xuICAgICAgICAgICAgZnJhbWVzOiBbXCJhc3NldHMvdGV4dHVyZXMvaGVyb18wMS5wbmdcIiwgXCJhc3NldHMvdGV4dHVyZXMvaGVyb18wMi5wbmdcIl0sXG4gICAgICAgICAgICBwYXRoOiBcImFzc2V0cy9hbmltYXRpb25zL2hlcm9fcnVuLmFuaW1cIixcbiAgICAgICAgICAgIGZwczogMTIsXG4gICAgICAgICAgICBub2RlVXVpZDogXCI8bm9kZS13aXRoLXNwcml0ZT5cIixcbiAgICAgICAgICB9LFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICBdLFxuICB9O1xufSJdfQ==