import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { execAsync } from "ags/process";
import { createState } from "gnim";

export type VpnStatus = "connected" | "disconnected" | "no_config" | "error";

const [status, setStatus] = createState<VpnStatus>("disconnected");
export const vpnStatus = status;

const SERVICE = "amneziawg.service";
const CONFIG = "/etc/amnezia/awg/awg0.conf";
const INTERFACE = "awg0";
const SYSTEMD_UNIT_PATH = "/org/freedesktop/systemd1/unit/amneziawg_2eservice";

async function isActive(): Promise<boolean> {
	try {
		await execAsync(["systemctl", "is-active", "--quiet", SERVICE]);
		await execAsync(["ip", "link", "show", INTERFACE]);
		return true;
	} catch {
		return false;
	}
}

export async function checkVpnStatus(): Promise<VpnStatus> {
	if (!GLib.file_test(CONFIG, GLib.FileTest.EXISTS)) {
		setStatus("no_config");
		return "no_config";
	}

	const nextStatus: VpnStatus = (await isActive())
		? "connected"
		: "disconnected";
	setStatus(nextStatus);
	return nextStatus;
}

export async function toggleVpn(): Promise<void> {
	if (!GLib.file_test(CONFIG, GLib.FileTest.EXISTS)) {
		setStatus("no_config");
		return;
	}

	try {
		const command = (await isActive()) ? "stop" : "start";
		await execAsync(["sudo", "systemctl", command, SERVICE]);
		await checkVpnStatus();
	} catch (error) {
		console.error("VPN toggle failed:", error);
		setStatus("error");
	}
}

const bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, null);

bus.signal_subscribe(
	"org.freedesktop.systemd1",
	"org.freedesktop.DBus.Properties",
	"PropertiesChanged",
	SYSTEMD_UNIT_PATH,
	null,
	Gio.DBusSignalFlags.NONE,
	() => {
		void checkVpnStatus();
	},
);

void checkVpnStatus();
