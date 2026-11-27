import { Gdk, Gtk } from "ags/gtk4";
import { execAsync } from "ags/process";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { createEffect } from "gnim";
import { spotifyIsPlaying } from "./spotify";

export const NUM_BARS = 25;

const CAVA_CONFIG_PATH = "/tmp/ags_cava.conf";
const CAVA_CONFIG_CONTENT = `[general]
bars = ${NUM_BARS}
framerate = 30

[input]
method = pulse
source = SpotifySink.monitor

[output]
channels = mono
method = raw
raw_target = /dev/stdout
data_format = ascii
ascii_max_range = 16
bar_delimiter = 32
`;

let cavaProc: Gio.Subprocess | null = null;
let isStarting = false;
let lastHeights: number[] = new Array(NUM_BARS).fill(0);
let decayTimer: any = null;
let sinkWatchTimer: number | null = null;

function ensureSpotifyOnSink(): void {
	execAsync([
		"bash",
		"-c",
		`pactl list sink-inputs | awk '/Sink Input #/{id=$3; gsub("#","",id)} /application\\.name = "Spotify"/{system("pactl move-sink-input " id " SpotifySink")}'`,
	]).catch(() => {});
}

function stopSinkWatch(): void {
	if (sinkWatchTimer !== null) {
		GLib.source_remove(sinkWatchTimer);
		sinkWatchTimer = null;
	}
}

function startSinkWatch(): void {
	stopSinkWatch();
	ensureSpotifyOnSink();
	sinkWatchTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2500, () => {
		if (!cavaProc) {
			sinkWatchTimer = null;
			return GLib.SOURCE_REMOVE;
		}
		ensureSpotifyOnSink();
		return GLib.SOURCE_CONTINUE;
	});
}

const cavaCssProvider = new Gtk.CssProvider();
const display = Gdk.Display.get_default();
if (display) {
	Gtk.StyleContext.add_provider_for_display(
		display,
		cavaCssProvider,
		Gtk.STYLE_PROVIDER_PRIORITY_USER + 20,
	);
}

export function setCavaBars(heights: number[]) {
	let css = "";
	for (let i = 0; i < heights.length; i++) {
		const h = heights[i];
		if (h > 0) {
			css += `#cava-bar-${i} { min-height: ${h}px; opacity: 0.32; }\n`;
		} else {
			css += `#cava-bar-${i} { min-height: 0px; opacity: 0; }\n`;
		}
	}
	cavaCssProvider.load_from_string(css);
}

export function resetCavaBars() {
	let css = "";
	for (let i = 0; i < NUM_BARS; i++) {
		css += `#cava-bar-${i} { min-height: 0px; opacity: 0; }\n`;
	}
	cavaCssProvider.load_from_string(css);
}

function ensureConfigFile(): void {
	try {
		GLib.file_set_contents(CAVA_CONFIG_PATH, CAVA_CONFIG_CONTENT);
	} catch (e) {
		console.error("Failed to write cava config:", e);
	}
}

export function startCava(): void {
	if (decayTimer) {
		GLib.source_remove(decayTimer);
		decayTimer = null;
	}
	if (cavaProc || isStarting) return;
	isStarting = true;

	ensureConfigFile();

	// Clean up any stale cava process before launching
	try {
		GLib.spawn_command_line_async("pkill -9 -f 'cava -p /tmp/ags_cava.conf'");
	} catch {}
	startSinkWatch();

	GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
		try {
			cavaProc = Gio.Subprocess.new(
				["cava", "-p", CAVA_CONFIG_PATH],
				Gio.SubprocessFlags.STDOUT_PIPE,
			);

			const pipe = cavaProc.get_stdout_pipe();
			if (!pipe) {
				cavaProc = null;
				isStarting = false;
				return GLib.SOURCE_REMOVE;
			}

			const dis = Gio.DataInputStream.new(pipe);

			function readNext() {
				if (!cavaProc) return;
				dis.read_line_async(GLib.PRIORITY_DEFAULT, null, (_s, res) => {
					try {
						const [line] = dis.read_line_finish_utf8(res);
						if (line !== null && cavaProc) {
							const parts = line.trim().split(/\s+/).map(Number);
							if (parts.length >= NUM_BARS && !parts.some(isNaN)) {
								const heights = parts
									.slice(0, NUM_BARS)
									.map((v) => (v > 0 ? Math.min(15, 2 + Math.round(v * 0.8)) : 0));
								lastHeights = heights;
								setCavaBars(heights);
							}
							readNext();
						}
					} catch {
						// Stream closed or cancelled
					}
				});
			}

			readNext();
		} catch (err) {
			console.error("Failed to start cava subprocess:", err);
			cavaProc = null;
		} finally {
			isStarting = false;
		}
		return GLib.SOURCE_REMOVE;
	});
}

export function stopCava(): void {
	isStarting = false;
	stopSinkWatch();
	if (decayTimer) {
		GLib.source_remove(decayTimer);
		decayTimer = null;
	}

	// Smooth physics-based decay when pausing instead of abrupt cutoff
	const current = [...lastHeights];
	let step = 0;

	decayTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 25, () => {
		step++;
		let anyPositive = false;
		for (let i = 0; i < current.length; i++) {
			current[i] = Math.max(0, current[i] * 0.72 - 0.4);
			if (current[i] > 0.1) anyPositive = true;
		}

		if (anyPositive && step < 16) {
			setCavaBars(current.map((h) => Math.round(h)));
			return GLib.SOURCE_CONTINUE;
		} else {
			resetCavaBars();
			lastHeights = new Array(NUM_BARS).fill(0);
			if (cavaProc) {
				try {
					cavaProc.force_exit();
				} catch {}
				cavaProc = null;
			}
			decayTimer = null;
			return GLib.SOURCE_REMOVE;
		}
	});
}

let isInitialized = false;

// Automatically sync cava lifecycle with Spotify playing status
export function initCavaService(): void {
	if (isInitialized) return;
	isInitialized = true;
	resetCavaBars();
	createEffect(() => {
		if (spotifyIsPlaying()) {
			startCava();
		} else {
			stopCava();
		}
	});
}
