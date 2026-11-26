import { createState } from "gnim";

export type VpnStatus = "connected" | "disconnected" | "error";

const [status, setStatus] = createState<VpnStatus>("disconnected");
export const vpnStatus = status;

export async function checkVpnStatus(): Promise<VpnStatus> {
	return status();
}

export async function toggleVpn(): Promise<void> {
	setStatus(status() === "connected" ? "disconnected" : "connected");
}
