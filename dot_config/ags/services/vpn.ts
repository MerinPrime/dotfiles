import GLib from "gi://GLib?version=2.0";
import { execAsync } from "ags/process";
import { createState } from "gnim";

export type VpnStatus = "connected" | "disconnected" | "connecting" | "error";

const XRAY_TUN_PATH = "/sys/class/net/vpn0";

function isVpnUp(): boolean {
	return GLib.file_test(XRAY_TUN_PATH, GLib.FileTest.EXISTS);
}

const [status, setStatus] = createState<VpnStatus>(
	isVpnUp() ? "connected" : "disconnected",
);
export const vpnStatus = status;

let toggling = false;
let pollTimerId: number | null = null;

function syncStatus() {
	if (toggling) return;
	setStatus(isVpnUp() ? "connected" : "disconnected");
}

function ensurePoller() {
	if (pollTimerId !== null) return;
	pollTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
		syncStatus();
		return GLib.SOURCE_CONTINUE;
	});
}

ensurePoller();

export async function checkVpnStatus(): Promise<VpnStatus> {
	syncStatus();
	return status();
}

function sleepMs(ms: number): Promise<void> {
	return new Promise((resolve) => {
		GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
			resolve();
			return GLib.SOURCE_REMOVE;
		});
	});
}

async function waitForVpnState(expected: boolean, timeoutMs: number): Promise<boolean> {
	const deadline = GLib.get_monotonic_time() + timeoutMs * 1000;
	while (GLib.get_monotonic_time() < deadline) {
		if (isVpnUp() === expected) return true;
		await sleepMs(150);
	}
	return isVpnUp() === expected;
}

export async function toggleVpn(): Promise<void> {
	if (toggling) return;
	toggling = true;
	const currentlyUp = isVpnUp();

	try {
		setStatus("connecting");
		if (currentlyUp) {
			await execAsync(["sudo", "-n", "/usr/bin/systemctl", "stop", "xray.service"]);
			const down = await waitForVpnState(false, 4000);
			setStatus(down ? "disconnected" : isVpnUp() ? "connected" : "disconnected");
		} else {
			await execAsync(["sudo", "-n", "/usr/bin/systemctl", "start", "xray.service"]);
			const up = await waitForVpnState(true, 6000);
			setStatus(up ? "connected" : "error");
		}
	} catch (err) {
		console.error("Failed to toggle VPN:", err);
		setStatus(isVpnUp() ? "connected" : "error");
	} finally {
		toggling = false;
	}
}
