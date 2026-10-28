import AstalBluetooth from "gi://AstalBluetooth?version=0.1";
import AstalWp from "gi://AstalWp?version=0.1";
import { execAsync } from "ags/process";
import { createState } from "gnim";

// --- Audio (Wireplumber) ---
export const wp = AstalWp.get_default();
export const audio = wp?.get_audio();

const [volume, setVolume] = createState(1.0);
const [speakerName, setSpeakerName] = createState("Audio");

export { speakerName, volume };

function syncAudio() {
	const speaker = audio?.get_default_speaker();
	if (speaker) {
		setVolume(speaker.get_volume());
		setSpeakerName(speaker.get_description() || "Audio");
	}
}

if (audio) {
	audio.connect("notify::default-speaker", syncAudio);
	const spk = audio.get_default_speaker();
	if (spk) {
		spk.connect("notify::volume", () => {
			setVolume(spk.get_volume());
		});
	}
	syncAudio();
}

export function setAudioVolume(val: number) {
	const speaker = audio?.get_default_speaker();
	if (speaker) {
		speaker.set_volume(Math.max(0, Math.min(1, val)));
		setVolume(speaker.get_volume());
	}
}

// --- Bluetooth ---
export const bluetooth = AstalBluetooth.get_default();
const [btPowered, setBtPowered] = createState(
	bluetooth?.get_is_powered() || false,
);
const [btDevices, setBtDevices] = createState<any[]>([]);
const [btConnectedName, setBtConnectedName] = createState("");

export { btConnectedName, btDevices, btPowered };

function syncBluetooth() {
	if (!bluetooth) return;
	setBtPowered(bluetooth.get_is_powered());

	const rawDevices = bluetooth.get_devices() || [];
	const validDevices = rawDevices
		.filter(
			(d: any) => d && d.get_name() && (d.get_paired() || d.get_connected()),
		)
		.map((d: any) => ({
			device: d,
			name: d.get_name(),
			connected: d.get_connected(),
			paired: d.get_paired(),
			icon: d.get_icon() || "bluetooth-symbolic",
			battery: d.get_battery_percentage(),
		}));

	setBtDevices(validDevices);

	const active = validDevices.find((d: any) => d.connected);
	setBtConnectedName(active ? active.name : "");
}

if (bluetooth) {
	bluetooth.connect("notify::is-powered", syncBluetooth);
	bluetooth.connect("device-added", (bt, dev) => {
		syncBluetooth();
		if (dev) {
			dev.connect("notify::connected", syncBluetooth);
			dev.connect("notify::paired", syncBluetooth);
		}
	});
	bluetooth.connect("device-removed", syncBluetooth);

	const devs = bluetooth.get_devices() || [];
	for (const d of devs) {
		d.connect("notify::connected", syncBluetooth);
		d.connect("notify::paired", syncBluetooth);
	}
	syncBluetooth();
}

export function toggleBluetooth() {
	if (bluetooth?.adapter) {
		bluetooth.adapter.powered = !bluetooth.adapter.powered;
	} else {
		execAsync([
			"bash",
			"-c",
			"bluetoothctl show | grep -q 'Powered: yes' && bluetoothctl power off || bluetoothctl power on",
		]);
	}
}

export async function toggleDeviceConnection(deviceObj: any) {
	if (!deviceObj) return;
	if (deviceObj.get_connected()) {
		try {
			await execAsync(["bluetoothctl", "disconnect", deviceObj.get_address()]);
		} catch (e) {
			console.error("Disconnect error:", e);
		}
	} else {
		try {
			await execAsync(["bluetoothctl", "connect", deviceObj.get_address()]);
		} catch (e) {
			console.error("Connect error:", e);
		}
	}
	setTimeout(syncBluetooth, 1000);
}
