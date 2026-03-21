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
      `POST JSON body: { action: string, payload?: object }. GET /health liveness, GET /actions lists actions. Same port as MCP (default http://127.0.0.1:${port}); Cursor uses http://127.0.0.1:${port}/mcp (CC_MCP_PORT). Each action is an MCP tool with the same name; arguments are payload fields. execute_action kept for legacy clients.`,
    value_types: {
      uuid: "Cocos asset/node uuid string or { __uuid__: string }; validated as standard or compact uuid",
      assetRef: "Asset ref object with __uuid__; e.g. { __uuid__: \"<uuid from query_assets>\" }",
    },
    set_property_requirements: {
      resource_property:
        "For resource-type properties (e.g. spriteFrame, prefab, clip), pass an asset reference, not a plain value. See resource_value_formats.",
      path_format:
        "Node fields: keys like position, layer, scale. Component fields: __comps__.<index>.<name>, e.g. __comps__.0.contentSize. Do not replace dots with slashes. Use query_node_inspector for paths.",
      resource_value_formats:
        "1) { __uuid__ } or { uuid } from query_assets / query_property_asset_options; 2) uuid string; 3) assetPath or assetIndex in set_component_property / set_asset_reference. SpriteFrame sub-assets resolved by the bridge (e.g. @f9941).",
    },
    actions: [
      {
        name: "ping",
        description: "Ping to verify Cocos Editor and MCP Bridge are running",
        payload_schema: {},
        example_request: { action: "ping" },
      },
      {
        name: "create_node",
        description: "Create a node in the scene",
        payload_schema: {
          name: { type: "string", required: false, description: "Node name; default AI_Node" },
          parent: { type: "string", required: false, description: "Parent node uuid; omit for scene root" },
        },
        example_request: { action: "create_node", payload: { name: "MyNode", parent: undefined } },
      },
      {
        name: "delete_node",
        description: "Remove a node by uuid",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid to remove" },
        },
        example_request: { action: "delete_node", payload: { uuid: "<node-uuid>" } },
      },
      {
        name: "update_node",
        description:
          "Universal modifier: use native paths from query_node_inspector (node key or __comps__.index.key). Resource props: { __uuid__: \"<uuid>\" } or uuid string. Types inferred if omitted.",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid" },
          path: { type: "string", required: true, description: "Native path: node keys or __comps__.<i>.<name>. See set_property_requirements.path_format" },
          type: { type: "string", required: false, description: "Optional Cocos dump type; inferred from value if omitted" },
          value: { type: "any", required: true, description: "Value: scalar or resource as { __uuid__ } or uuid string. See resource_value_formats." },
        },
        example_request: { action: "update_node", payload: { uuid: "<uuid>", path: "__comps__.1.spriteFrame", value: { __uuid__: "<asset-uuid>" } } },
      },
      {
        name: "select_node",
        description: "Select node(s) so Inspector shows and can edit them",
        payload_schema: {
          uuid: { type: "string | string[]", required: true, description: "Node uuid(s) to select" },
        },
        example_request: { action: "select_node", payload: { uuid: "<node-uuid>" } },
      },
      {
        name: "update_node_properties",
        description:
          "Batch set-property (same paths as update_node). For resource paths use { __uuid__ } or uuid string per path.",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid" },
          properties: { type: "object", required: true, description: "path -> value map. Resource paths need { __uuid__ } or uuid; scalars/Vec/Color as objects or numbers" },
          types: { type: "object", required: false, description: "Optional per-path Cocos type (e.g. cc.SpriteFrame)" },
        },
        example_request: { action: "update_node_properties", payload: { uuid: "<uuid>", properties: { "layer": 25, "__comps__.0.contentSize": { width: 360, height: 640 }, "__comps__.1.spriteFrame": { __uuid__: "<asset-uuid>" }, "__comps__.1.color": { r: 255, g: 255, b: 255, a: 255 } } } },
      },
      {
        name: "add_component",
        description: "Add a component to a node",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid" },
          componentName: { type: "string", required: true, description: "Component name, e.g. cc.Sprite" },
        },
        example_request: { action: "add_component", payload: { uuid: "<uuid>", componentName: "cc.Sprite" } },
      },
      {
        name: "query_node",
        description: "Find node uuid by name in scene tree",
        payload_schema: {
          name: { type: "string", required: true, description: "Node name" },
        },
        example_request: { action: "query_node", payload: { name: "Canvas" } },
      },
      {
        name: "query_tree",
        description: "Get full scene node tree",
        payload_schema: {},
        example_request: { action: "query_tree" },
      },
      {
        name: "query_node_info",
        description: "Get single node full dump; use query_node_inspector for settable properties and hints",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid" },
          inspector: { type: "boolean", required: false, description: "If true, also return inspector summary" },
        },
        example_request: { action: "query_node_info", payload: { uuid: "<uuid>" } },
      },
      {
        name: "query_node_inspector",
        description: "Get full WYSIWYG node properties (node + all components); returns path, type, value for every field; use update_node with returned path to modify any property",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid" },
          includeDump: { type: "boolean", required: false, description: "If true, include full dump" },
        },
        example_request: { action: "query_node_inspector", payload: { uuid: "<uuid>" } },
      },
      {
        name: "query_property_asset_options",
        description: "Get the list of valid asset options for a resource reference property (e.g. Sprite Frame list); use returned index or path when setting",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid" },
          component: { type: "number | string", required: false, description: "Optional component index or type; if omitted, match property across components" },
          property: { type: "string", required: true, description: "Property name, e.g. spriteFrame" },
          limit: { type: "number", required: false, description: "Max rows; default 200" },
        },
        example_request: { action: "query_property_asset_options", payload: { uuid: "<node-uuid>", property: "spriteFrame" } },
      },
      {
        name: "save_project",
        description: "Save current scene. Optional path or name to save to that path without dialog",
        payload_schema: {
          path: { type: "string", required: false, description: "Save path relative to project, e.g. assets/scenes/Level2.scene" },
          name: { type: "string", required: false, description: "Scene file name without extension; saved under assets/scenes/<name>.scene" },
        },
        example_request: { action: "save_project", payload: { name: "Level2" } },
      },
      {
        name: "list_actions",
        description: "Get metadata of all actions for MCP tool discovery",
        payload_schema: {},
        example_request: { action: "list_actions" },
      },
      {
        name: "get_console_logs",
        description: "Get console log entries from the editor Console panel",
        payload_schema: {
          limit: { type: "number", required: false, description: "Max entries; default all" },
          since: { type: "number", required: false, description: "Only logs with time > this ms timestamp" },
          type: { type: "string", required: false, description: "Filter: log | info | warn | error" },
        },
        example_request: { action: "get_console_logs", payload: { limit: 100 } },
      },
      {
        name: "query_assets",
        description: "Query project assets by type/pattern, returns uuid, path, type",
        payload_schema: {
          pattern: {
            type: "string",
            required: false,
            description:
              "Glob: db://assets/** or assets/**; empty query may fall back to include project assets",
          },
          extname: {
            type: "string | string[]",
            required: false,
            description: "Filter by extension; string or string[]",
          },
          ccType: {
            type: "string | string[]",
            required: false,
            description: "Filter by engine type; string or string[]",
          },
          limit: { type: "number", required: false, description: "Max entries" },
        },
        example_request: {
          action: "query_assets",
          payload: { pattern: "assets/textures/**", extname: [".png", ".jpg"], limit: 50 },
        },
      },
      {
        name: "set_parent",
        description: "Reparent node(s) to a new parent",
        payload_schema: {
          uuids: { type: "string | string[]", required: true, description: "Node uuid(s) to move" },
          parent: { type: "string", required: true, description: "New parent node uuid" },
          keepWorldTransform: { type: "boolean", required: false, description: "Keep world transform" },
        },
        example_request: { action: "set_parent", payload: { uuids: "<uuid>", parent: "<parent-uuid>" } },
      },
      {
        name: "set_node_order",
        description: "Set node sibling order (0-based index under parent)",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid to reorder" },
          parent: { type: "string", required: false, description: "Parent uuid; resolved from node if omitted" },
          index: { type: "number", required: true, description: "Sibling index (0-based)" },
        },
        example_request: { action: "set_node_order", payload: { uuid: "<node-uuid>", index: 0 } },
      },
      {
        name: "move_node_order",
        description: "Move node up/down among siblings (offset: negative=up, positive=down)",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid to move" },
          parent: { type: "string", required: false, description: "Parent uuid; resolved from node if omitted" },
          offset: { type: "number", required: true, description: "Steps: negative up, positive down" },
        },
        example_request: { action: "move_node_order", payload: { uuid: "<node-uuid>", offset: -1 } },
      },
      {
        name: "widget_set_full_stretch",
        description: "Set node cc.Widget to full stretch (align all edges, stretch width/height, margins). Use this to set all at once",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid" },
          left: { type: "number", required: false, description: "Left margin; default 0" },
          right: { type: "number", required: false, description: "Right margin; default 0" },
          top: { type: "number", required: false, description: "Top margin; default 0" },
          bottom: { type: "number", required: false, description: "Bottom margin; default 0" },
        },
        example_request: { action: "widget_set_full_stretch", payload: { uuid: "<node-uuid>", left: 0, right: 0, top: 0, bottom: 0 } },
      },
      {
        name: "duplicate_node",
        description: "Duplicate node(s) and their children, returns new uuids",
        payload_schema: {
          uuids: { type: "string | string[]", required: true, description: "Node uuid(s) to duplicate" },
        },
        example_request: { action: "duplicate_node", payload: { uuids: "<uuid>" } },
      },
      {
        name: "open_scene",
        description: "Open a scene by its asset uuid",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Scene asset uuid (query .scene via query_assets)" },
        },
        example_request: { action: "open_scene", payload: { uuid: "<scene-asset-uuid>" } },
      },
      {
        name: "query_scenes",
        description: "List all scene assets in the project",
        payload_schema: {
          limit: { type: "number", required: false, description: "Max entries" },
        },
        example_request: { action: "query_scenes", payload: {} },
      },
      {
        name: "set_asset_reference",
        description: "Set component asset reference. Provide one of: assetRef (with __uuid__), assetUuid, assetPath, or assetIndex from query_property_asset_options",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid (see value_types.uuid)" },
          path: { type: "string", required: true, description: "Property path: components/<i>/__value__/<name>, e.g. components/0/__value__/spriteFrame" },
          assetUuid: { type: "string", required: false, description: "Asset uuid string; format validated" },
          assetRef: { type: "object", required: false, description: "Asset ref object with __uuid__, e.g. { __uuid__: \"...\" }" },
          assetRefJson: { type: "string", required: false, description: "JSON string of asset ref; parsed object must include __uuid__" },
          assetPath: { type: "string", required: false, description: "Project asset path; bridge resolves uuid (images to SpriteFrame sub-asset)" },
          assetIndex: { type: "number", required: false, description: "0-based index in query_property_asset_options; path required" },
        },
        example_request: { action: "set_asset_reference", payload: { uuid: "<node-uuid>", path: "components/0/__value__/spriteFrame", assetPath: "textures/game_bg" } },
      },
      {
        name: "set_component_property",
        description:
          "Set component property. For resources use value (uuid or { __uuid__ }), assetPath, or assetIndex from query_property_asset_options. Ensure cc.Sprite exists before sprite props.",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Node uuid (see value_types.uuid)" },
          component: { type: "number | string", required: true, description: "Component index (0-based) or type name" },
          property: { type: "string", required: true, description: "Property name, e.g. string, spriteFrame, color" },
          value: { type: "any", required: false, description: "Value: scalar or resource uuid / { __uuid__ }; or use assetPath/assetIndex" },
          valueJson: { type: "string", required: false, description: "JSON string for value; resource refs need __uuid__ inside" },
          assetPath: { type: "string", required: false, description: "For resource props: project path; bridge resolves SpriteFrame for images" },
          assetIndex: { type: "number", required: false, description: "For resource props: 0-based index from query_property_asset_options" },
          type: { type: "string", required: false, description: "Optional dump type with value, e.g. cc.SpriteFrame" },
        },
        example_request: { action: "set_component_property", payload: { uuid: "<node-uuid>", component: "cc.Sprite", property: "spriteFrame", assetPath: "textures/game_bg" } },
      },
      {
        name: "query_project_config",
        description: "Read project settings (e.g. engine, project, builder, device package config)",
        payload_schema: {
          key: { type: "string", required: true, description: "Config package key" },
          path: { type: "string", required: false, description: "Config path; omit for whole package" },
        },
        example_request: { action: "query_project_config", payload: { key: "engine" } },
      },
      {
        name: "set_project_config",
        description: "Write project setting at key/path",
        payload_schema: {
          key: { type: "string", required: true, description: "Config package key" },
          path: { type: "string", required: true, description: "Config path; nested objects are flattened to leaf paths" },
          value: { type: "any", required: true, description: "Value: scalar or object for compound paths" },
        },
        example_request: { action: "set_project_config", payload: { key: "project", path: "general.designResolution", value: { width: 360, height: 640, fitWidth: false, fitHeight: true } } },
      },
      {
        name: "clear_scene",
        description: "Clear current scene (remove all root children, keep root)",
        payload_schema: {},
        example_request: { action: "clear_scene" },
      },
      {
        name: "clear_selection",
        description: "Clear current selection (e.g. nodes)",
        payload_schema: {},
        example_request: { action: "clear_selection" },
      },
      {
        name: "clear_console",
        description: "Clear editor Console panel logs",
        payload_schema: {
          regex: { type: "string", required: false, description: "Optional regex to filter lines to clear" },
        },
        example_request: { action: "clear_console" },
      },
      {
        name: "clear_console_logs",
        description: "Same as clear_console",
        payload_schema: {},
        example_request: { action: "clear_console_logs" },
      },
      {
        name: "refresh_assets",
        description: "Refresh assets at path or full library",
        payload_schema: {
          path: { type: "string", required: false, description: "Asset path; omit to refresh whole library" },
        },
        example_request: { action: "refresh_assets", payload: { path: "assets" } },
      },
      {
        name: "reimport_asset",
        description: "Reimport asset by uuid",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Asset uuid" },
        },
        example_request: { action: "reimport_asset", payload: { uuid: "<asset-uuid>" } },
      },
      {
        name: "create_asset",
        description: "Create new asset file in project",
        payload_schema: {
          path: {
            type: "string",
            required: true,
            description: "Path relative to project root",
          },
          content: {
            type: "string",
            required: true,
            description: "File content string (UTF-8 recommended)",
          },
          overwrite: { type: "boolean", required: false, description: "Overwrite if exists" },
          rename: { type: "boolean", required: false, description: "Auto-rename on conflict" },
        },
        example_request: { action: "create_asset", payload: { path: "assets/config.json", content: "{}" } },
      },
      {
        name: "delete_asset",
        description: "Delete asset by uuid or path",
        payload_schema: {
          uuid: {
            type: "string",
            required: false,
            description: "Asset uuid (either uuid or path required; uuid wins if both)",
          },
          path: {
            type: "string",
            required: false,
            description: "Asset path relative to project; alternative to uuid",
          },
        },
        example_request: {
          action: "delete_asset",
          payload: { path: "assets/old/config.json" },
        },
      },
      {
        name: "copy_asset",
        description: "Copy asset to new path",
        payload_schema: {
          src: {
            type: "string",
            required: true,
            description: "Source path or uuid (path relative to project)",
          },
          dest: {
            type: "string",
            required: true,
            description: "Destination path relative to project",
          },
          overwrite: { type: "boolean", required: false, description: "Overwrite if exists" },
          rename: { type: "boolean", required: false, description: "Auto-rename on conflict" },
        },
        example_request: { action: "copy_asset", payload: { src: "assets/a.png", dest: "assets/b.png" } },
      },
      {
        name: "move_asset",
        description: "Move or rename asset",
        payload_schema: {
          src: {
            type: "string",
            required: true,
            description: "Source path or uuid",
          },
          dest: {
            type: "string",
            required: true,
            description: "Destination path",
          },
          overwrite: { type: "boolean", required: false, description: "Overwrite if exists" },
          rename: { type: "boolean", required: false, description: "Auto-rename on conflict" },
        },
        example_request: { action: "move_asset", payload: { src: "assets/old.json", dest: "assets/new.json" } },
      },
      {
        name: "query_asset_info",
        description: "Get single asset info by uuid or path",
        payload_schema: {
          uuid: {
            type: "string",
            required: false,
            description: "Asset uuid (either uuid or path required; uuid wins if both)",
          },
          path: {
            type: "string",
            required: false,
            description: "Asset path relative to project; alternative to uuid",
          },
        },
        example_request: {
          action: "query_asset_info",
          payload: { path: "assets/data/config.json" },
        },
      },
      {
        name: "open_asset",
        description: "Open asset in editor",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Asset uuid" },
        },
        example_request: { action: "open_asset", payload: { uuid: "<asset-uuid>" } },
      },
      {
        name: "save_asset",
        description: "Save asset file content",
        payload_schema: {
          uuid: {
            type: "string",
            required: false,
            description: "Asset uuid (either uuid or path required; uuid wins if both)",
          },
          path: {
            type: "string",
            required: false,
            description: "Asset path relative to project; alternative to uuid",
          },
          content: {
            type: "string",
            required: true,
            description: "New content (replaces file)",
          },
        },
        example_request: {
          action: "save_asset",
          payload: { path: "assets/data/config.json", content: "{ \"debug\": true }" },
        },
      },
      {
        name: "clear_asset",
        description: "Clear asset file content (write empty or optional placeholder; does not delete file)",
        payload_schema: {
          uuid: {
            type: "string",
            required: false,
            description: "Asset uuid (either uuid or path required; uuid wins if both)",
          },
          path: {
            type: "string",
            required: false,
            description: "Asset path relative to project; alternative to uuid",
          },
          content: {
            type: "string",
            required: false,
            description: "Placeholder after clear; default empty string",
          },
        },
        example_request: {
          action: "clear_asset",
          payload: { path: "assets/data/config.json", content: "{}" },
        },
      },
      {
        name: "query_asset_dependencies",
        description: "Get asset dependencies",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Asset uuid or path" },
          type: { type: "string", required: false, description: "asset | script | all" },
        },
        example_request: { action: "query_asset_dependencies", payload: { uuid: "<asset-uuid>" } },
      },
      {
        name: "query_asset_users",
        description: "Get assets that reference this asset",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Asset uuid or path" },
          type: { type: "string", required: false, description: "asset | script | all" },
        },
        example_request: { action: "query_asset_users", payload: { uuid: "<asset-uuid>" } },
      },
      {
        name: "undo",
        description: "Undo the last editor operation",
        payload_schema: {},
        example_request: { action: "undo" },
      },
      {
        name: "redo",
        description: "Redo the last editor operation",
        payload_schema: {},
        example_request: { action: "redo" },
      },
      {
        name: "instantiate_prefab",
        description: "Instantiate a Prefab asset into the scene",
        payload_schema: {
          prefabUuid: { type: "string", required: true, description: "Prefab asset uuid" },
          parent: { type: "string", required: false, description: "Parent uuid; omit for scene root" }
        },
        example_request: { action: "instantiate_prefab", payload: { prefabUuid: "<prefab-uuid>" } },
      },
      {
        name: "build_project",
        description: "Trigger project build pipeline",
        payload_schema: {
          platform: { type: "string", required: false, description: "Build platform; default web-mobile" }
        },
        example_request: { action: "build_project", payload: { platform: "web-mobile" } }
      },
      {
        name: "create_prefab",
        description: "Create a prefab asset from a specified node in the scene",
        payload_schema: {
          uuid: { type: "string", required: true, description: "Source node uuid for prefab" },
          path: { type: "string", required: true, description: "Save path, e.g. assets/prefabs/MyNode.prefab" },
        },
        example_request: { action: "create_prefab", payload: { uuid: "<node-uuid>", path: "assets/prefabs/MyNode.prefab" } },
      }
    ],
  };
}