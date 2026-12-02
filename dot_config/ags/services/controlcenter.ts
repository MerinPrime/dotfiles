import AstalBluetooth from "gi://AstalBluetooth?version=0.1";
import AstalWp from "gi://AstalWp?version=0.1";
import { execAsync } from "ags/process";
import { createState } from "gnim";

export interface AudioOutputItem {
	id: number;
	name: string;
	isDefault: boolean;
	icon: string;
	endpoint: any;
}

// --- Audio (Wireplumber) ---
export const wp = AstalWp.get_default();
export const audio = wp?.get_audio();

const [volume, setVolume] = createState(1.0);
const [muted, setMuted] = createState(false);
const [speakerName, setSpeakerName] = createState("Audio");
const [speakers, setSpeakers] = createState<AudioOutputItem[]>([]);

export { muted, speakerName, speakers, volume };

let boundSpeaker: any = null;
let boundVolHandler: number | null = null;
let boundMuteHandler: number | null = null;

function pickAudioIcon(desc: string): string {
	const d = desc.toLowerCase();
	if (d.includes("head") || d.includes("airpod") || d.includes("buds") || d.includes("ear")) {
		return "audio-headphones-symbolic";
	}
	if (d.includes("hdmi") || d.includes("display") || d.includes("monitor")) {
		return "video-display-symbolic";
	}
	return "audio-speakers-symbolic";
}

function syncSpeakersList() {
	if (!audio) return;
	const def = audio.get_default_speaker();
	const defId = def?.get_id?.() ?? -1;
	const list = (audio.get_speakers?.() || [])
		.filter((s: any) => s && (s.get_description?.() || s.get_name?.()))
		.map((s: any) => {
			const name = s.get_description?.() || s.get_name?.() || "Audio";
			const id = s.get_id?.() ?? 0;
			return {
				id,
				name,
				isDefault: Boolean(s.get_is_default?.() || id === defId),
				icon: pickAudioIcon(name),
				endpoint: s,
			};
		});
	setSpeakers(list);
}

function bindDefaultSpeaker(speaker: any) {
	if (boundSpeaker === speaker) return;
	if (boundSpeaker) {
		try {
			if (boundVolHandler !== null) boundSpeaker.disconnect(boundVolHandler);
			if (boundMuteHandler !== null) boundSpeaker.disconnect(boundMuteHandler);
		} catch {}
	}
	boundSpeaker = speaker;
	boundVolHandler = null;
	boundMuteHandler = null;

	if (speaker) {
		boundVolHandler = speaker.connect("notify::volume", () => {
			setVolume(speaker.get_volume());
		});
		boundMuteHandler = speaker.connect("notify::mute", () => {
			setMuted(Boolean(speaker.get_mute?.()));
		});
	}
}

function syncAudio() {
	const speaker = audio?.get_default_speaker();
	bindDefaultSpeaker(speaker);
	if (speaker) {
		setVolume(speaker.get_volume());
		setMuted(Boolean(speaker.get_mute?.()));
		setSpeakerName(speaker.get_description() || "Audio");
	}
	syncSpeakersList();
}

if (audio) {
	audio.connect("notify::default-speaker", syncAudio);
	audio.connect("speaker-added", syncSpeakersList);
	audio.connect("speaker-removed", syncSpeakersList);
	syncAudio();
}

export function setAudioVolume(val: number) {
	const speaker = audio?.get_default_speaker();
	if (speaker) {
		const clamped = Math.max(0, Math.min(1, val));
		if (clamped > 0 && speaker.get_mute?.()) {
			speaker.set_mute(false);
			setMuted(false);
		}
		speaker.set_volume(clamped);
		setVolume(speaker.get_volume());
	}
}

export function toggleMute() {
	const speaker = audio?.get_default_speaker();
	if (speaker) {
		const next = !speaker.get_mute?.();
		speaker.set_mute(next);
		setMuted(next);
	}
}

export function setDefaultSpeaker(endpoint: any) {
	if (!endpoint) return;
	try {
		endpoint.set_is_default(true);
		setTimeout(syncAudio, 80);
	} catch (e) {
		console.error("Failed to switch default speaker:", e);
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
			address: d.get_address?.() || d.get_name(),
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
	bluetooth.connect("device-added", (_bt, dev) => {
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
