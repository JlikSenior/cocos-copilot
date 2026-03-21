/** Verbose logging for set_component_property (toggled from extension menu). */
let mcpBridgeDebug = false;

export function getBridgeDebug(): boolean {
  return mcpBridgeDebug;
}

export function setBridgeDebug(value: boolean): void {
  mcpBridgeDebug = value;
}
