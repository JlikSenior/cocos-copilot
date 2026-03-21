import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fp = path.join(__dirname, "..", "source", "actions-schema.ts");
let s = fs.readFileSync(fp, "utf8");
const pairs = [
  [`description: "节点名称，默认 AI_Node"`, `description: "Node name; default AI_Node"`],
  [`description: "父节点 uuid，不传则创建在根下"`, `description: "Parent node uuid; omit for scene root"`],
  [`description: "要删除的节点 uuid"`, `description: "Node uuid to remove"`],
  [
    `description: "万能修改器：用 query_node_inspector 返回的绝对原生 path 直接写入（节点 path=key，组件 path=__comps__.index.key）。禁止替换 path 中的点号。资源类属性（如 spriteFrame、prefab）的 value 必须为 { __uuid__: \\"<uuid>\\" } 或 uuid 字符串，uuid 可从 query_assets/query_property_asset_options 获取；未传 type 时自动推断 cc.Vec2/cc.Vec3/cc.Size/cc.Color/cc.SpriteFrame/cc.Asset 等"`,
    `description: "Universal modifier: native path from query_node_inspector. Resource props: { __uuid__ } or uuid string. Types inferred if omitted."`,
  ],
  [
    `description: "原生 path：节点属性用 key（position、layer）；组件属性用 __comps__.组件索引.属性名，如 __comps__.0.contentSize、__comps__.1.spriteFrame。见 set_property_requirements.path_format"`,
    `description: "Native path: node keys or __comps__.<i>.<name>. See set_property_requirements.path_format"`,
  ],
  [
    `description: "可选 Cocos dump 类型（如 cc.SpriteFrame、cc.Asset）；不传则按 value 自动推断"`,
    `description: "Optional Cocos dump type; inferred from value if omitted"`,
  ],
  [
    `description: "属性值。标量直接传；资源引用必须传 { __uuid__: \\"<uuid>\\" } 或 uuid 字符串，不能传文件路径。见 set_property_requirements.resource_value_formats"`,
    `description: "Value: scalar or resource as { __uuid__ } or uuid string. See resource_value_formats."`,
  ],
  [`description: "要选中的节点 uuid，可多个"`, `description: "Node uuid(s) to select"`],
  [
    `description: "全属性批量设置：path 原样传给 set-property（节点 key、组件 __comps__.index.key），类型未传时与 update_node 相同逻辑自动推断。资源类 path 的 value 须为 { __uuid__: \\"<uuid>\\" } 或 uuid 字符串。可与 query_node_inspector 配合「查全量 → 改部分 → 一次性写回」"`,
    `description: "Batch set-property; same as update_node. Resource paths need { __uuid__ } or uuid string."`,
  ],
  [
    `description: "path -> value 映射。资源类属性（如 __comps__.1.spriteFrame）的 value 须为 { __uuid__: \\"<uuid>\\" } 或 uuid 字符串；标量/Vec2/Size/Color 等直接传对象或数值"`,
    `description: "path -> value map. Resource paths need { __uuid__ } or uuid; scalars/Vec/Color as objects or numbers"`,
  ],
  [`description: "可选，某 path 的 Cocos 类型（如 cc.SpriteFrame）"`, `description: "Optional per-path Cocos type (e.g. cc.SpriteFrame)"`],
  [`description: "组件名，如 cc.Sprite、cc.Node 等"`, `description: "Component name, e.g. cc.Sprite"`],
  [`description: "节点名称"`, `description: "Node name"`],
  [
    `description: "为 true 时同时返回 inspector 摘要（可设置属性与推荐 action）"`,
    `description: "If true, also return inspector summary"`,
  ],
  [`description: "为 true 时同时返回完整 dump"`, `description: "If true, include full dump"`],
  [
    `description: "可选。组件索引或类型名；不传则按 property 在所有组件中查找资源属性"`,
    `description: "Optional component index or type; if omitted, match property across components"`,
  ],
  [`description: "属性名，如 spriteFrame"`, `description: "Property name, e.g. spriteFrame"`],
  [`description: "最多返回条数，默认 200"`, `description: "Max rows; default 200"`],
  [
    `description: "保存路径，如 assets/scenes/Level2.scene（相对项目根）"`,
    `description: "Save path relative to project, e.g. assets/scenes/Level2.scene"`,
  ],
  [
    `description: "场景文件名（不含扩展名），保存到 assets/scenes/<name>.scene"`,
    `description: "Scene file name without extension; saved under assets/scenes/<name>.scene"`,
  ],
  [`description: "最多返回条数，默认全部"`, `description: "Max entries; default all"`],
  [`description: "仅返回 time 大于该时间戳的日志（毫秒）"`, `description: "Only logs with time > this ms timestamp"`],
  [`description: "过滤类型: log | info | warn | error"`, `description: "Filter: log | info | warn | error"`],
  [
    `"路径 glob，支持类似 db://assets/** 或 assets/** 的通配查询；若为空结果会尝试 db://assets/** 等回退以包含项目资源"`,
    `"Glob: db://assets/** or assets/**; empty query may fall back to include project assets"`,
  ],
  [
    `description: "按扩展名过滤，如 .png、.prefab、.scene；可传单个字符串或字符串数组"`,
    `description: "Filter by extension; string or string[]"`,
  ],
  [
    `description: "按引擎类型过滤，如 cc.ImageAsset、cc.Prefab；可传单个字符串或字符串数组"`,
    `description: "Filter by engine type; string or string[]"`,
  ],
  [`description: "最多返回条数"`, `description: "Max entries"`],
  [`description: "要移动的节点 uuid，可多个"`, `description: "Node uuid(s) to move"`],
  [`description: "新父节点 uuid"`, `description: "New parent node uuid"`],
  [`description: "是否保持世界坐标"`, `description: "Keep world transform"`],
  [`description: "要调整顺序的节点 uuid"`, `description: "Node uuid to reorder"`],
  [`description: "父节点 uuid；不传则从节点自动解析"`, `description: "Parent uuid; resolved from node if omitted"`],
  [`description: "新的兄弟索引（0 为首）"`, `description: "Sibling index (0-based)"`],
  [`description: "要移动的节点 uuid"`, `description: "Node uuid to move"`],
  [`description: "移动步数，如 -1 上移一位，1 下移一位"`, `description: "Steps: negative up, positive down"`],
  [`description: "左边距，默认 0"`, `description: "Left margin; default 0"`],
  [`description: "右边距，默认 0"`, `description: "Right margin; default 0"`],
  [`description: "上边距，默认 0"`, `description: "Top margin; default 0"`],
  [`description: "下边距，默认 0"`, `description: "Bottom margin; default 0"`],
  [`description: "要复制的节点 uuid"`, `description: "Node uuid(s) to duplicate"`],
  [`description: "场景资源 uuid（可从 query_assets 查 .scene）"`, `description: "Scene asset uuid (query .scene via query_assets)"`],
  [
    `description: "属性路径：components/组件索引/__value__/属性名，如 components/0/__value__/spriteFrame"`,
    `description: "Property path: components/<i>/__value__/<name>, e.g. components/0/__value__/spriteFrame"`,
  ],
  [
    `description: "资源 uuid 字符串（可从 query_assets 等获取），会校验格式"`,
    `description: "Asset uuid string; format validated"`,
  ],
  [
    `description: "资源引用对象，至少含 __uuid__ 字段，如 { __uuid__: \\"<uuid>\\" }"`,
    `description: "Asset ref object with __uuid__, e.g. { __uuid__: \\"...\\" }"`,
  ],
  [
    `description: "资源引用对象的 JSON 字符串，parse 后须含 __uuid__"`,
    `description: "JSON string of asset ref; parsed object must include __uuid__"`,
  ],
  [
    `description: "项目内资源路径，如 textures/game_bg、assets/textures/bg.png；Bridge 会解析为 uuid（图片会解析为 SpriteFrame 子资源）"`,
    `description: "Project asset path; bridge resolves uuid (images to SpriteFrame sub-asset)"`,
  ],
  [
    `description: "query_property_asset_options 返回的 options 列表下标（0 起），须同时传 path 确定属性"`,
    `description: "0-based index in query_property_asset_options; path required"`,
  ],
  [
    `description: "按组件类型/索引设置组件属性。资源类属性（spriteFrame、prefab、clip 等）三种方式任选一：1) value 为 uuid 字符串或 { __uuid__: \\"<uuid>\\" }；2) assetPath 为项目路径如 assets/textures/bg.png；3) assetIndex 为 query_property_asset_options 返回的列表下标。设置 Sprite 前须确保节点已挂 cc.Sprite（否则先 add_component）"`,
    `description: "Set component property. Resources: value, assetPath, or assetIndex. Ensure cc.Sprite exists before sprite props."`,
  ],
  [
    `description: "组件索引（0 起）或类型名如 cc.Sprite、cc.Label"`,
    `description: "Component index (0-based) or type name"`,
  ],
  [
    `description: "属性名，如 string、spriteFrame、color、spacingX"`,
    `description: "Property name, e.g. string, spriteFrame, color"`,
  ],
  [
    `description: "属性值。标量直接传；资源引用传 uuid 字符串或 { __uuid__: \\"<uuid>\\" }（与 assetPath/assetIndex 三选一）"`,
    `description: "Value: scalar or resource uuid / { __uuid__ }; or use assetPath/assetIndex"`,
  ],
  [
    `description: "属性值的 JSON 字符串，parse 后设置；资源引用时内层须含 __uuid__"`,
    `description: "JSON string for value; resource refs need __uuid__ inside"`,
  ],
  [
    `description: "仅资源属性：项目内路径如 textures/game_bg 或 assets/textures/bg.png，Bridge 解析为 uuid（图片自动用 SpriteFrame 子资源）"`,
    `description: "For resource props: project path; bridge resolves SpriteFrame for images"`,
  ],
  [
    `description: "仅资源属性：query_property_asset_options 返回的 options 列表下标（0 起）"`,
    `description: "For resource props: 0-based index from query_property_asset_options"`,
  ],
  [
    `description: "可选 Cocos dump 类型，如 cc.SpriteFrame、cc.Asset（与 value 一起用时有效）"`,
    `description: "Optional dump type with value, e.g. cc.SpriteFrame"`,
  ],
  [`description: "配置包名，如 engine、project、builder、device、program"`, `description: "Config package key"`],
  [`description: "配置路径，如 modules.configs.defaultConfig；不传则返回整包"`, `description: "Config path; omit for whole package"`],
  [`description: "配置包名，如 engine、project、builder、device"`, `description: "Config package key"`],
  [
    `description: "配置路径；可为复合路径如 general.designResolution，此时 value 可为对象，会展平为叶子逐条写入"`,
    `description: "Config path; nested objects are flattened to leaf paths"`,
  ],
  [
    `description: "要设置的值；叶子 path 用单值，复合 path 可用对象如 { width: 360, height: 640 }"`,
    `description: "Value: scalar or object for compound paths"`,
  ],
  [`description: "可选，仅清除匹配该正则的日志"`, `description: "Optional regex to filter lines to clear"`],
  [
    `description: "资源路径，如 assets 或 assets/textures；不传则刷新整个库"`,
    `description: "Asset path; omit to refresh whole library"`,
  ],
  [
    `description: "相对路径（相对项目根），如 assets/data/config.json"`,
    `description: "Path relative to project root"`,
  ],
  [
    `description: "文件内容（字符串）；文本文件建议传 UTF-8 字符串"`,
    `description: "File content string (UTF-8 recommended)"`,
  ],
  [`description: "是否覆盖已存在文件"`, `description: "Overwrite if exists"`],
  [`description: "冲突时是否自动重命名"`, `description: "Auto-rename on conflict"`],
  [
    `description: "资源 uuid（与 path 二选一，至少提供其一；同时提供时优先使用 uuid）"`,
    `description: "Asset uuid (either uuid or path required; uuid wins if both)"`,
  ],
  [
    `description: "资源路径（相对项目根，如 assets/data/config.json；与 uuid 二选一）"`,
    `description: "Asset path relative to project; alternative to uuid"`,
  ],
  [
    `description: "源路径或 uuid；若为路径则相对项目根，如 assets/textures/a.png"`,
    `description: "Source path or uuid (path relative to project)"`,
  ],
  [`description: "目标路径（相对项目根），如 assets/textures/b.png"`, `description: "Destination path relative to project"`],
  [`description: "是否覆盖已存在"`, `description: "Overwrite if exists"`],
  [
    `description: "源路径或 uuid；若为路径则相对项目根，如 assets/old.json"`,
    `description: "Source path or uuid"`,
  ],
  [`description: "目标路径（相对项目根），如 assets/new.json"`, `description: "Destination path"`],
  [`description: "新内容（完整覆盖原文件内容）"`, `description: "New content (replaces file)"`],
  [
    `description: "清空后的占位内容，不传则写入空字符串；例如 .json 文件可传 \\"{}\\""`,
    `description: "Placeholder after clear; default empty string"`,
  ],
  [`description: "预制体资源的 uuid"`, `description: "Prefab asset uuid"`],
  [`description: "父节点 uuid，不传则放到场景根节点"`, `description: "Parent uuid; omit for scene root"`],
  [
    `description: "构建平台，如 web-mobile, android, windows。默认 web-mobile"`,
    `description: "Build platform; default web-mobile"`,
  ],
  [`description: "要生成预制体的节点 uuid"`, `description: "Source node uuid for prefab"`],
];
for (const [a, b] of pairs.sort((x, y) => y[0].length - x[0].length)) {
  if (s.includes(a)) s = s.split(a).join(b);
}
fs.writeFileSync(fp, s);
console.log("done");
