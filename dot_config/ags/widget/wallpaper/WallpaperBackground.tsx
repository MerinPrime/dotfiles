import app from "ags/gtk4/app";
import { Gdk, Gtk } from "ags/gtk4";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import Gio from "gi://Gio?version=2.0";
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

interface SlotMedia {
	edge: Gtk.MediaFile | null;
	full: Gtk.MediaFile | null;
}

interface MonitorBackground {
	connector: string;
	stack: Gtk.Stack;
	edgePics: { a: Gtk.Picture; b: Gtk.Picture };
	edgeFramePics: { a: Gtk.Picture; b: Gtk.Picture };
	fullPics: { a: Gtk.Picture; b: Gtk.Picture };
	fullBoxes: { a: Gtk.Box; b: Gtk.Box };
	slotMedia: { a: SlotMedia; b: SlotMedia };
	isWindowVisible: () => boolean;
	updateVisibility: () => void;
}

const monitorBackgrounds: MonitorBackground[] = [];
let currentSlot: "a" | "b" = "a";
let isSwitching = false;

function createLoopingMedia(path: string, playing: boolean): Gtk.MediaFile | null {
	try {
		const mf = Gtk.MediaFile.new_for_filename(path);
		mf.set_loop(true);
		mf.set_muted(true);
		mf.set_playing(playing);
		return mf;
	} catch (e) {
		console.error("Failed to create MediaFile for", path, e);
		return null;
	}
}

function stopSlotMedia(slot: SlotMedia) {
	try {
		slot.edge?.set_playing(false);
		slot.full?.set_playing(false);
	} catch {}
}

function syncSlotPlayback(slot: SlotMedia, showFull: boolean) {
	try {
		if (showFull) {
			slot.full?.set_playing(true);
			slot.edge?.set_playing(false);
		} else {
			slot.edge?.set_playing(true);
			slot.full?.set_playing(false);
		}
	} catch {}
}

export async function applyWallpaper(fullPath: string) {
	if (isSwitching) return;
	isSwitching = true;

	const targetSlot = currentSlot === "a" ? "b" : "a";
	const prevSlot = currentSlot;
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

		// 2. Generate blur images (and blurred loop video if video)
		await execAsync(["python3", scriptPath, fullPath]);

		// 3. For each monitor, load fresh textures or media into targetSlot
		for (const mb of monitorBackgrounds) {
			const is1080 = mb.connector === "HDMI-A-1";
			const prefix = is1080 ? "1080_" : "";
			stopSlotMedia(mb.slotMedia[targetSlot]);
			mb.slotMedia[targetSlot] = { edge: null, full: null };

			try {
				if (videoMode) {
					const fullVideo = `${home}/.config/ags/assets/wallpaper_video_full_blur_next.mp4`;
					const frameFile = `${home}/.config/ags/assets/${prefix}wallpaper_edge_frame_next.png`;
					const hasFull = mb.isWindowVisible();

					const edgeMedia = createLoopingMedia(fullPath, !hasFull);
					const fullMedia = createLoopingMedia(fullVideo, hasFull);
					mb.slotMedia[targetSlot] = { edge: edgeMedia, full: fullMedia };

					if (edgeMedia) mb.edgePics[targetSlot].set_paintable(edgeMedia);
					if (fullMedia) mb.fullPics[targetSlot].set_paintable(fullMedia);
					if (GLib.file_test(frameFile, GLib.FileTest.EXISTS)) {
						mb.edgeFramePics[targetSlot].set_paintable(
							Gdk.Texture.new_from_filename(frameFile),
						);
						mb.edgeFramePics[targetSlot].set_visible(true);
					}
				} else {
					const edgeFile = `${home}/.config/ags/assets/${prefix}wallpaper_edge_blur_next.png`;
					const fullFile = `${home}/.config/ags/assets/${prefix}wallpaper_full_blur_next.png`;
					const edgeTex = Gdk.Texture.new_from_filename(edgeFile);
					const fullTex = Gdk.Texture.new_from_filename(fullFile);
					mb.edgePics[targetSlot].set_paintable(edgeTex);
					mb.fullPics[targetSlot].set_paintable(fullTex);
					mb.edgeFramePics[targetSlot].set_visible(false);
				}
			} catch (texErr) {
				console.error("Failed to load wallpaper for slot:", targetSlot, texErr);
			}

			mb.updateVisibility();
			mb.stack.set_visible_child_name(targetSlot);

			GLib.timeout_add(GLib.PRIORITY_DEFAULT, 850, () => {
				stopSlotMedia(mb.slotMedia[prevSlot]);
				mb.slotMedia[prevSlot] = { edge: null, full: null };
				return GLib.SOURCE_REMOVE;
			});
		}

		currentSlot = targetSlot;

		// 4. Notify user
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
		isVideoPath(activePath) &&
		GLib.file_test(activePath, GLib.FileTest.EXISTS) &&
		GLib.file_test(
			`${home}/.config/ags/assets/wallpaper_video_full_blur.mp4`,
			GLib.FileTest.EXISTS,
		);

	const win = new Gtk.Window({ application: app });
	Gtk4LayerShell.init_for_window(win);
	Gtk4LayerShell.set_layer(win, Gtk4LayerShell.Layer.BACKGROUND);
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
		const fullVideo = `${home}/.config/ags/assets/wallpaper_video_full_blur.mp4`;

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

		const media: SlotMedia = { edge: null, full: null };

		try {
			if (slot === "a" && initialIsVideo) {
				media.edge = createLoopingMedia(activePath, false);
				media.full = createLoopingMedia(fullVideo, false);
				if (media.edge) edgePic.set_paintable(media.edge);
				if (media.full) fullPic.set_paintable(media.full);
				if (GLib.file_test(frameFile, GLib.FileTest.EXISTS)) {
					edgeFramePic.set_paintable(Gdk.Texture.new_from_filename(frameFile));
					edgeFramePic.set_visible(true);
				}
			} else {
				if (GLib.file_test(edgeFile, GLib.FileTest.EXISTS)) {
					edgePic.set_paintable(Gdk.Texture.new_from_filename(edgeFile));
				}
				if (GLib.file_test(fullFile, GLib.FileTest.EXISTS)) {
					fullPic.set_paintable(Gdk.Texture.new_from_filename(fullFile));
				}
			}
		} catch (e) {
			console.error("Initial wallpaper load error:", e);
		}

		const edgeOverlay = new Gtk.Overlay({ hexpand: true, vexpand: true });
		edgeOverlay.set_child(edgePic);
		edgeOverlay.add_overlay(edgeFramePic);

		const fullBox = new Gtk.Box({ hexpand: true, vexpand: true });
		fullBox.add_css_class("wallpaper-full-layer");
		fullBox.append(fullPic);

		const overlay = new Gtk.Overlay({ hexpand: true, vexpand: true });
		overlay.set_child(edgeOverlay);
		overlay.add_overlay(fullBox);

		return { overlay, edgePic, edgeFramePic, fullPic, fullBox, media };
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
	let playbackTimer: number | null = null;

	const slotMedia = { a: pageA.media, b: pageB.media };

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

				const activeMedia = slotMedia[currentSlot];
				if (playbackTimer !== null) {
					GLib.source_remove(playbackTimer);
					playbackTimer = null;
				}
				if (has) {
					activeMedia.full?.set_playing(true);
				} else {
					activeMedia.edge?.set_playing(true);
				}
				playbackTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 260, () => {
					playbackTimer = null;
					syncSlotPlayback(slotMedia[currentSlot], has);
					return GLib.SOURCE_REMOVE;
				});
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
		stack,
		edgePics: { a: pageA.edgePic, b: pageB.edgePic },
		edgeFramePics: { a: pageA.edgeFramePic, b: pageB.edgeFramePic },
		fullPics: { a: pageA.fullPic, b: pageB.fullPic },
		fullBoxes: { a: pageA.fullBox, b: pageB.fullBox },
		slotMedia,
		isWindowVisible: () => isVisible ?? false,
		updateVisibility: update,
	};
	monitorBackgrounds.push(mbRecord);

	win.present();
	return win;
}
