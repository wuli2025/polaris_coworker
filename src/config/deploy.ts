import deploy from "../../config/deploy.json";

export function requirePort(label: string, value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${label} 必须是 1 到 65535 的端口`);
  }
  return value;
}

/** 手工添加远程源时，本地隧道从这里递增。设备网端口起点与它隔开，避免互相占用。 */
export const manualTunnelPortBase = requirePort(
  "manualTunnelPortBase",
  deploy.manualTunnelPortBase,
);

export const meshPortBase = requirePort("meshPortBase", deploy.meshPortBase);
