import { Gdk, Gtk } from "ags/gtk4";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { createEffect } from "gnim";
import { spotifyIsPlaying } from "./spotify";

const CAVA_CONFIG_PATH = "/tmp/ags_cava.conf";
const CAVA_CONFIG_CONTENT = `[general]
bars = 5
framerate = 30

[input]
method = pulse

[output]
channels = mono
method = raw
raw_target = /dev/stdout
data_format = ascii
ascii_max_range = 12
bar_delimiter = 32
`;

let cavaProc: Gio.Subprocess | null = null;
let isStarting = false;

const cavaCssProvider = new Gtk.CssProvider();
const display = Gdk.Display.get_default();
if (display) {
	Gtk.StyleContext.add_provider_for_display(
		display,
		cavaCssProvider,
		Gtk.STYLE_PROVIDER_PRIORITY_USER + 20,
	);
}

export function setCavaBars(h0: number, h1: number, h2: number, h3: number, h4: number) {
	cavaCssProvider.load_from_string(`
		#cava-bar-0 { min-height: ${h0}px; }
		#cava-bar-1 { min-height: ${h1}px; }
		#cava-bar-2 { min-height: ${h2}px; }
		#cava-bar-3 { min-height: ${h3}px; }
		#cava-bar-4 { min-height: ${h4}px; }
	`);
}

export function resetCavaBars() {
	setCavaBars(3, 3, 3, 3, 3);
}

function ensureConfigFile(): void {
	try {
		GLib.file_set_contents(CAVA_CONFIG_PATH, CAVA_CONFIG_CONTENT);
	} catch (e) {
		console.error("Failed to write cava config:", e);
	}
}

export function startCava(): void {
	if (cavaProc || isStarting) return;
	isStarting = true;

	ensureConfigFile();

	// Clean up any stale cava process before launching
	try {
		GLib.spawn_command_line_async("pkill -9 -f 'cava -p /tmp/ags_cava.conf'");
	} catch {}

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
							if (parts.length >= 5 && !parts.some(isNaN)) {
								const h0 = Math.max(3, Math.min(15, 3 + Math.round(parts[0])));
								const h1 = Math.max(3, Math.min(15, 3 + Math.round(parts[1])));
								const h2 = Math.max(3, Math.min(15, 3 + Math.round(parts[2])));
								const h3 = Math.max(3, Math.min(15, 3 + Math.round(parts[3])));
								const h4 = Math.max(3, Math.min(15, 3 + Math.round(parts[4])));
								setCavaBars(h0, h1, h2, h3, h4);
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
	if (cavaProc) {
		try {
			cavaProc.force_exit();
		} catch {}
		cavaProc = null;
	}
	resetCavaBars();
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
