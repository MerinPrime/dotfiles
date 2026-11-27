import app from "ags/gtk4/app";
import { Gdk, Gtk } from "ags/gtk4";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import cairo from "cairo";
import { execAsync } from "ags/process";

const hypr = AstalHyprland.get_default();
const VIDEO_EXTS = [".mp4", ".webm", ".mkv", ".mov"];

function isVideoPath(path: string): boolean {
	const lower = path.toLowerCase();
	return VIDEO_EXTS.some((ext) => lower.endsWith(ext));
}

function resolveActiveWallpaperPath(): string {
	const home = GLib.get_home_dir();
	const linkPath = `${home}/.config/active-theme/wallpaper`;
	try {
		if (GLib.file_test(linkPath, GLib.FileTest.IS_SYMLINK)) {
			const target = GLib.file_read_link(linkPath);
			if (target) {
				return GLib.path_is_absolute(target)
					? target
					: GLib.build_filenamev([GLib.path_get_dirname(linkPath), target]);
			}
		}
	} catch {}
	return linkPath;
}

interface MonitorBackground {
	connector: string;
	win: Gtk.Window;
	stack: Gtk.Stack;
	edgePics: { a: Gtk.Picture; b: Gtk.Picture };
	edgeFramePics: { a: Gtk.Picture; b: Gtk.Picture };
	fullPics: { a: Gtk.Picture; b: Gtk.Picture };
	fullBoxes: { a: Gtk.Box; b: Gtk.Box };
	updateVisibility: () => void;
}

const monitorBackgrounds: MonitorBackground[] = [];
let currentSlot: "a" | "b" = "a";
let isSwitching = false;
let mpvpaperBootstrapped = false;

async function startMpvpaper(videoPath: string, forceRestart = false): Promise<void> {
	await execAsync([
		"bash",
		"-c",
		`if [ "$2" != "1" ] && pgrep -x mpvpaper >/dev/null && [ "$(cat /tmp/ags_mpvpaper_path 2>/dev/null)" = "$1" ]; then exit 0; fi; printf '%s' "$1" > /tmp/ags_mpvpaper_path; pkill -x mpvpaper 2>/dev/null || true; sleep 0.05; mpvpaper -f -o "config=no profile=fast vf= glsl-shaders= deband=no interpolation=no no-audio loop-file=inf hwdec=nvdec panscan=1.0" "*" "$1"`,
		"--",
		videoPath,
		forceRestart ? "1" : "0",
	]).catch((e) => console.error("Failed to start mpvpaper:", e));
}

async function stopMpvpaper(): Promise<void> {
	await execAsync(["pkill", "-x", "mpvpaper"]).catch(() => {});
}

export async function applyWallpaper(fullPath: string) {
	if (isSwitching) return;
	isSwitching = true;

	const targetSlot = currentSlot === "a" ? "b" : "a";
	const home = GLib.get_home_dir();
	const scriptPath = `${home}/.config/ags/scripts/generate_wallpapers.py`;
	const videoMode = isVideoPath(fullPath);

	try {
		// 1. Update symlink for active-theme immediately
		await execAsync([
			"bash",
			"-c",
			`mkdir -p "$HOME/.config/active-theme" && ln -sfn "$1" "$HOME/.config/active-theme/wallpaper"`,
			"--",
			fullPath,
		]).catch(() => {});

		// 2. Generate blur images (and edge-frame PNG if video)
		await execAsync(["python3", scriptPath, fullPath]);

		// 3. Start or stop mpvpaper
		if (videoMode) {
			await startMpvpaper(fullPath, true);
		} else {
			await stopMpvpaper();
		}

		// 4. For each monitor, load fresh textures into targetSlot
		for (const mb of monitorBackgrounds) {
			const is1080 = mb.connector === "HDMI-A-1";
			const prefix = is1080 ? "1080_" : "";

			Gtk4LayerShell.set_layer(
				mb.win,
				videoMode ? Gtk4LayerShell.Layer.BOTTOM : Gtk4LayerShell.Layer.BACKGROUND,
			);

			try {
				if (videoMode) {
					const frameFile = `${home}/.config/ags/assets/${prefix}wallpaper_edge_frame_next.png`;
					mb.edgePics[targetSlot].set_paintable(null);
					mb.fullPics[targetSlot].set_paintable(null);
					mb.fullPics[targetSlot].set_visible(false);
					mb.fullBoxes[targetSlot].add_css_class("video-blur");
					if (GLib.file_test(frameFile, GLib.FileTest.EXISTS)) {
						mb.edgeFramePics[targetSlot].set_paintable(
							Gdk.Texture.new_from_filename(frameFile),
						);
						mb.edgeFramePics[targetSlot].set_visible(true);
					}
				} else {
					const fullFile = `${home}/.config/ags/assets/${prefix}wallpaper_full_blur_next.png`;
					const edgeFile = `${home}/.config/ags/assets/${prefix}wallpaper_edge_blur_next.png`;
					mb.fullBoxes[targetSlot].remove_css_class("video-blur");
					mb.fullPics[targetSlot].set_visible(true);
					mb.fullPics[targetSlot].set_paintable(
						Gdk.Texture.new_from_filename(fullFile),
					);
					mb.edgePics[targetSlot].set_paintable(
						Gdk.Texture.new_from_filename(edgeFile),
					);
					mb.edgeFramePics[targetSlot].set_paintable(null);
					mb.edgeFramePics[targetSlot].set_visible(false);
				}
			} catch (texErr) {
				console.error("Failed to load textures for slot:", targetSlot, texErr);
			}

			mb.updateVisibility();
			mb.stack.set_visible_child_name(targetSlot);
		}

		currentSlot = targetSlot;

		// 5. Notify user
		execAsync(["notify-send", "Wallpaper changed", "-i", fullPath]).catch(() => {});
	} catch (err) {
		console.error("Failed to apply wallpaper:", err);
	} finally {
		isSwitching = false;
	}
}

export default function WallpaperBackground(gdkmonitor: Gdk.Monitor) {
	const connector = gdkmonitor.get_connector() ?? gdkmonitor.connector;
	const is1080 = connector === "HDMI-A-1";
	const prefix = is1080 ? "1080_" : "";
	const home = GLib.get_home_dir();

	const activePath = resolveActiveWallpaperPath();
	const initialIsVideo =
		isVideoPath(activePath) && GLib.file_test(activePath, GLib.FileTest.EXISTS);

	if (initialIsVideo && !mpvpaperBootstrapped) {
		mpvpaperBootstrapped = true;
		void startMpvpaper(activePath);
	} else if (!initialIsVideo && !mpvpaperBootstrapped) {
		mpvpaperBootstrapped = true;
		void stopMpvpaper();
	}

	const win = new Gtk.Window({ application: app });
	Gtk4LayerShell.init_for_window(win);
	Gtk4LayerShell.set_layer(
		win,
		initialIsVideo ? Gtk4LayerShell.Layer.BOTTOM : Gtk4LayerShell.Layer.BACKGROUND,
	);
	Gtk4LayerShell.set_monitor(win, gdkmonitor);
	Gtk4LayerShell.set_anchor(win, Gtk4LayerShell.Edge.TOP, true);
	Gtk4LayerShell.set_anchor(win, Gtk4LayerShell.Edge.BOTTOM, true);
	Gtk4LayerShell.set_anchor(win, Gtk4LayerShell.Edge.LEFT, true);
	Gtk4LayerShell.set_anchor(win, Gtk4LayerShell.Edge.RIGHT, true);
	Gtk4LayerShell.set_exclusive_zone(win, -1);
	Gtk4LayerShell.set_keyboard_mode(win, Gtk4LayerShell.KeyboardMode.NONE);
	Gtk4LayerShell.set_namespace(win, "ags-wallpaper-bg");

	win.add_css_class("WallpaperBackground");

	win.connect("realize", () => {
		try {
			const s = win.get_surface();
			if (s) {
				s.set_input_region(new cairo.Region());
			}
		} catch (e) {
			console.error("Failed to set empty input region on wallpaper window:", e);
		}
	});

	const stack = new Gtk.Stack({
		transitionType: Gtk.StackTransitionType.CROSSFADE,
		transitionDuration: 800,
		hexpand: true,
		vexpand: true,
	});

	function createPage(slot: "a" | "b") {
		const edgeFile = `${home}/.config/ags/assets/${prefix}wallpaper_edge_blur.png`;
		const fullFile = `${home}/.config/ags/assets/${prefix}wallpaper_full_blur.png`;
		const frameFile = `${home}/.config/ags/assets/${prefix}wallpaper_edge_frame.png`;

		const edgePic = new Gtk.Picture({
			contentFit: Gtk.ContentFit.COVER,
			hexpand: true,
			vexpand: true,
		});
		const edgeFramePic = new Gtk.Picture({
			contentFit: Gtk.ContentFit.COVER,
			hexpand: true,
			vexpand: true,
			canTarget: false,
			visible: false,
		});
		const fullPic = new Gtk.Picture({
			contentFit: Gtk.ContentFit.COVER,
			hexpand: true,
			vexpand: true,
		});

		const fullBox = new Gtk.Box({ hexpand: true, vexpand: true });
		fullBox.add_css_class("wallpaper-full-layer");
		if (slot === "a" && initialIsVideo) {
			fullBox.add_css_class("video-blur");
			fullPic.set_visible(false);
		}
		fullBox.append(fullPic);

		try {
			if (slot === "a" && initialIsVideo) {
				if (GLib.file_test(frameFile, GLib.FileTest.EXISTS)) {
					edgeFramePic.set_paintable(Gdk.Texture.new_from_filename(frameFile));
					edgeFramePic.set_visible(true);
				}
			} else {
				if (GLib.file_test(fullFile, GLib.FileTest.EXISTS)) {
					fullPic.set_paintable(Gdk.Texture.new_from_filename(fullFile));
				}
				if (GLib.file_test(edgeFile, GLib.FileTest.EXISTS)) {
					edgePic.set_paintable(Gdk.Texture.new_from_filename(edgeFile));
				}
			}
		} catch (e) {
			console.error("Initial wallpaper texture load error:", e);
		}

		const edgeOverlay = new Gtk.Overlay({ hexpand: true, vexpand: true });
		edgeOverlay.set_child(edgePic);
		edgeOverlay.add_overlay(edgeFramePic);

		const overlay = new Gtk.Overlay({ hexpand: true, vexpand: true });
		overlay.set_child(edgeOverlay);
		overlay.add_overlay(fullBox);

		return { overlay, edgePic, edgeFramePic, fullPic, fullBox };
	}

	const pageA = createPage("a");
	const pageB = createPage("b");

	stack.add_named(pageA.overlay, "a");
	stack.add_named(pageB.overlay, "b");
	stack.set_visible_child_name("a");

	win.set_child(stack);

	function checkVisibleWindows(): boolean {
		try {
			const monJson = hypr.message("j/monitors");
			if (!monJson) return false;
			const mons = JSON.parse(monJson);
			const mon =
				mons.find((m: any) => m.name === connector) ??
				mons.find((m: any) => m.description === gdkmonitor.get_description()) ??
				mons[0];

			if (!mon) return false;

			const activeWsName = mon.activeWorkspace?.name;
			const activeWsId = mon.activeWorkspace?.id;
			const specialWsName = mon.specialWorkspace?.name;

			if (specialWsName && specialWsName !== "") return true;

			const clientsJson = hypr.message("j/clients");
			if (!clientsJson) return false;
			const clients = JSON.parse(clientsJson);

			const visibleClients = clients.filter((c: any) => {
				if (!c.mapped || c.hidden) return false;
				if (c.floating && !c.fullscreen) return false;
				if (c.pinned && c.monitor === mon.id) return true;
				if (specialWsName && specialWsName !== "" && c.workspace?.name === specialWsName) return true;
				if (activeWsName && c.workspace?.name === activeWsName) return true;
				if (activeWsId !== undefined && c.workspace?.id === activeWsId) return true;
				return false;
			});

			return visibleClients.length > 0;
		} catch (e) {
			console.error("Error checking visible windows:", e);
			return false;
		}
	}

	let isVisible: boolean | null = null;
	function update() {
		try {
			const has = checkVisibleWindows();
			if (has !== isVisible) {
				isVisible = has;
				if (has) {
					pageA.fullBox.add_css_class("visible");
					pageB.fullBox.add_css_class("visible");
				} else {
					pageA.fullBox.remove_css_class("visible");
					pageB.fullBox.remove_css_class("visible");
				}
			}
		} catch (e) {
			console.error("Error updating wallpaper state:", e);
		}
	}

	update();

	let pendingUpdate: number | null = null;
	let followUpUpdate: number | null = null;
	function scheduleUpdate() {
		if (pendingUpdate !== null) {
			GLib.source_remove(pendingUpdate);
		}
		pendingUpdate = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
			pendingUpdate = null;
			update();
			return GLib.SOURCE_REMOVE;
		});

		if (followUpUpdate !== null) {
			GLib.source_remove(followUpUpdate);
		}
		followUpUpdate = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
			followUpUpdate = null;
			update();
			return GLib.SOURCE_REMOVE;
		});
	}

	hypr.connect("event", scheduleUpdate);
	hypr.connect("client-added", scheduleUpdate);
	hypr.connect("client-removed", scheduleUpdate);
	hypr.connect("client-moved", scheduleUpdate);
	hypr.connect("notify::focused-workspace", scheduleUpdate);
	hypr.connect("notify::focused-client", scheduleUpdate);

	const mbRecord: MonitorBackground = {
		connector,
		win,
		stack,
		edgePics: { a: pageA.edgePic, b: pageB.edgePic },
		edgeFramePics: { a: pageA.edgeFramePic, b: pageB.edgeFramePic },
		fullPics: { a: pageA.fullPic, b: pageB.fullPic },
		fullBoxes: { a: pageA.fullBox, b: pageB.fullBox },
		updateVisibility: update,
	};
	monitorBackgrounds.push(mbRecord);

	win.present();
	return win;
}
