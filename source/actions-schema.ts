/** Metadata for all actions (MCP / client discovery, tool definitions). */
export function getActionsInfo(): {
  endpoint: string;
  protocol: string;
  value_types?: Record<string, string>;
  /** Notes for set-property, especially resource-type fields */
  set_property_requirements?: {
    resource_property: string;
    path_format: string;
    resource_value_formats: string;
  };
  actions: Array<{
    name: string;
    description: string;
    payload_schema: Record<string, { type: string; required?: boolean; description: string }>;
    example_request: { action: string; payload?: Record<string, unknown> };
  }>;
} {
  const port = process.env.CC_MCP_PORT || "18888";
  return {
    endpoint: `http://127.0.0.1:${port}/command`,
    protocol:
      `HTTP Command API: POST JSON { action: string, payload?: object } to this URL. GET /health for liveness; GET /actions returns the same metadata as the MCP tool catalog. MCP Streamable HTTP shares this port at http://127.0.0.1:${port}/mcp (override with env CC_MCP_PORT; default 18888). Each action maps to one MCP tool with the same name; tool arguments are the action payload fields. execute_action exists for legacy clients that send { action, payload } in one call.`,
    value_types: {
      uuid:
        "Cocos node or asset identifier: a standard or compact UUID string, or an object { __uuid__: string } (also accepts { uuid: string } in some payloads).",
      assetRef:
        "Serialized asset reference object containing __uuid__, e.g. { __uuid__: \"<uuid from query_assets>\" }.",
    },
    set_property_requirements: {
      resource_property:
        "For resource-backed properties (e.g. spriteFrame, prefab, animation clip), pass an asset reference, not an arbitrary scalar. See resource_value_formats.",
      path_format:
        "Node properties use dump keys (e.g. position, layer, scale). Component properties use __comps__.<index>.<name>, e.g. __comps__.0.contentSize. Keep dot notation; do not replace dots with slashes. Prefer paths from query_node_inspector.",
      resource_value_formats:
        "1) Object { __uuid__ } or { uuid } from query_assets / query_property_asset_options; 2) bare UUID string; 3) assetIndex (with set_component_property / set_asset_reference) from query_property_asset_options. SpriteFrame sub-assets: pass the correct uuid (often with @…) from query_assets; the bridge can still resolve texture uuid to SpriteFrame where needed.",
    },
    actions: [
      {
        name: "ping",
        description:
          "Verify that the Cocos Editor and this MCP bridge extension are reachable; returns editorVersion and bridgeVersion",
        payload_schema: {},
        example_request: { action: "ping" },
      },
      {
        name: "query_editor_context",
        description:
          "Read-only: project path/name/uuid, editor and bridge versions, scene dirty flag, scene root node uuid/name from query-node-tree, and current Hierarchy node selection (Editor.Selection)",
        payload_schema: {},
        example_request: { action: "query_editor_context" },
      },
      {
        name: "resolve_asset_location",
        description:
          "Read-only: given exactly one of uuid, db url, or project asset path, return uuid, db url, and filesystem path via asset-db (for lookups; do not use as a substitute for set_component_property values)",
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
        description:
          "Return recent Console entries with type error only, as structured objects (message, time); optional stack when includeStack is true",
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
        description:
          "Set a single property on a node or component using the engine-native path from query_node_inspector (node field or __comps__.<index>.<property>). For assets use { __uuid__: \"...\" } or a UUID string. Omit type when the bridge can infer it.",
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
        description:
          "Set multiple properties in one request; paths and value rules match update_node. Use asset references per path where needed.",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Target node UUID" },
          properties: { type: "object", required: true, description: "Map of path → value. Resource paths expect { __uuid__ } or a UUID string; vectors and colors as objects or numeric components" },
          types: { type: "object", required: false, description: "Optional map of path → Cocos dump type (e.g. cc.SpriteFrame)" },
        },
        example_request: { action: "update_node_properties", payload: { uuid: "<uuid>", properties: { "layer": 25, "__comps__.0.contentSize": { width: 360, height: 640 }, "__comps__.1.spriteFrame": { __uuid__: "<asset-uuid>" }, "__comps__.1.color": { r: 255, g: 255, b: 255, a: 255 } } } },
      },
      {
        name: "add_component",
        description:
          "Attach a component to a node. Engine: pass cc.* (e.g. cc.Sprite). Custom TS/JS: pass script asset uuid, project path (assets/.../Foo.ts or db://...), or a unique basename for Foo.ts/.js under assets. After create-component the bridge re-queries the node: if the dump shows no new component (or script uuid not referenced), returns status error—custom scripts must compile and extend Component. Use skip_verify=true only as an escape hatch.",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Target node UUID" },
          componentName: {
            type: "string",
            required: true,
            description:
              "cc.* for built-ins; or script uuid; or assets/.../MyScript.ts; or unique MyScript matching a single MyScript.ts/.js (ambiguous basenames return an error listing paths)",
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
        description:
          "Remove one component from a node using scene.remove-component. Pass componentUuid from query_node dump (component instance id), or node uuid + componentIndex (0-based). Prefer undo in editor for complex cases.",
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
        description:
          "Return the full node hierarchy of the active scene. Optional scene_asset_uuid: opens that .scene asset first (same as open_scene), then queries the tree—editor active scene changes; response includes scene_opened when used.",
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
        description:
          "List settable properties from the serialized dump: node keys plus each component’s type (via __type__/type like query_tree) and properties under value/__value__ when present; paths are suitable for update_node",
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
        description:
          "Save the active scene to disk (snapshot then persist). No Save-As dialog. With no path/name: prefers last MCP open_scene / query_tree(scene_asset_uuid) target, then editor scene Selection if available, else assets/scenes/main.scene (response includes implicit_save_source).",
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
            description:
              "Glob such as db://assets/** or assets/**; when empty the bridge may broaden the search to list project assets",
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
        description:
          "Configure cc.Widget for full-rect stretch (all edges aligned, horizontal and vertical stretch, optional margins). The node must already have cc.Widget—add it with add_component first if missing",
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
        description:
          "Assign a resource to a component property using assetRef ({ __uuid__ }), assetUuid, or assetIndex from query_property_asset_options (project file paths are not accepted)",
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
        description:
          "Set a single component property by index or type name. For asset-backed fields use value (UUID or { __uuid__ }) or assetIndex from query_property_asset_options—do not pass project file paths. Add cc.Sprite before assigning sprite properties.",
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
        description:
          "Return a static list of common Editor project query-config package ids (engine, project, builder, …); not exhaustive for every Creator version. Use query_project_config with key for each package you need.",
        payload_schema: {},
        example_request: { action: "list_project_config_packages" },
      },
      {
        name: "query_project_config",
        description:
          "Read one project settings package; key is required (Editor Message API). See list_project_config_packages for common keys.",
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
        description:
          "Overwrite an asset file on disk with new text content. On success, .prefab/.scene targets may include serialization_warning: hand-written JSON risks MissingScript for custom scripts—prefer add_component and property tools or Creator.",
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
        description:
          "Create a scene instance from a .prefab asset. Supply prefabUuid or prefabPath (alias assetPath). The bridge tries compatible editor create-node payloads.",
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
        description:
          "List project .prefab assets via asset-db (same data shape as query_assets with extname .prefab). Optional glob pattern and limit.",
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
        description:
          "Read one prefab asset: validates type is Prefab, returns query-asset-info payload. Optional dependency / user lists (same as query_asset_dependencies / query_asset_users).",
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
        description:
          "Overwrite an existing .prefab from the current scene subtree rooted at uuid/nodeUuid (scene create-prefab to same asset url). Target prefab must already exist; use create_prefab for new files.",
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
        description:
          "Delete a .prefab asset after validating its type (prefer over delete_asset when you want a Prefab-only guard).",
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
        description:
          "Serialize a scene node subtree to a new .prefab under assets/ (db:// URL). Refreshes the destination folder in the asset database; call save_project to persist the scene.",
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
        description:
          "Author a 2D flip-book AnimationClip (.anim) that animates cc.Sprite.spriteFrame. Writes serialized clip JSON under assets/ and can assign cc.Animation.defaultClip on a target node. The Sprite must live on the same node as cc.Animation or on a child named by spriteNodePath.",
        payload_schema: {
          frames: {
            type: "array",
            required: true,
            description:
              "Ordered frames: project paths to textures or SpriteFrame assets, or SpriteFrame UUIDs; images resolve to SpriteFrame sub-assets",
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