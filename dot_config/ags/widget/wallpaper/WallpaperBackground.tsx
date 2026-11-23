import app from "ags/gtk4/app";
import { Gdk, Gtk } from "ags/gtk4";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import cairo from "cairo";
import { execAsync } from "ags/process";

const hypr = AstalHyprland.get_default();

interface MonitorBackground {
	connector: string;
	stack: Gtk.Stack;
	edgePics: { a: Gtk.Picture; b: Gtk.Picture };
	fullPics: { a: Gtk.Picture; b: Gtk.Picture };
	fullBoxes: { a: Gtk.Box; b: Gtk.Box };
	updateVisibility: () => void;
}

const monitorBackgrounds: MonitorBackground[] = [];
let currentSlot: "a" | "b" = "a";
let isSwitching = false;

export async function applyWallpaper(fullPath: string) {
	if (isSwitching) return;
	isSwitching = true;

	const targetSlot = currentSlot === "a" ? "b" : "a";
	const home = GLib.get_home_dir();
	const scriptPath = `${home}/.config/ags/scripts/generate_wallpapers.py`;

	try {
		// 1. Update symlink for active-theme immediately
		execAsync([
			"bash",
			"-c",
			`mkdir -p "$HOME/.config/active-theme" && ln -sfn "$1" "$HOME/.config/active-theme/wallpaper"`,
			"--",
			fullPath,
		]).catch(() => {});

		// 2. Generate blur images
		await execAsync(["python3", scriptPath, fullPath]);

		// 3. For each monitor, load fresh textures into targetSlot
		for (const mb of monitorBackgrounds) {
			const is1080 = mb.connector === "HDMI-A-1";
			const prefix = is1080 ? "1080_" : "";
			const edgeFile = `${home}/.config/ags/assets/${prefix}wallpaper_edge_blur_next.png`;
			const fullFile = `${home}/.config/ags/assets/${prefix}wallpaper_full_blur_next.png`;

			try {
				const edgeTex = Gdk.Texture.new_from_filename(edgeFile);
				const fullTex = Gdk.Texture.new_from_filename(fullFile);
				mb.edgePics[targetSlot].set_paintable(edgeTex);
				mb.fullPics[targetSlot].set_paintable(fullTex);
			} catch (texErr) {
				console.error("Failed to load textures for slot:", targetSlot, texErr);
			}

			mb.updateVisibility();
			mb.stack.set_visible_child_name(targetSlot);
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

		const edgePic = new Gtk.Picture({
			contentFit: Gtk.ContentFit.COVER,
			hexpand: true,
			vexpand: true,
		});
		const fullPic = new Gtk.Picture({
			contentFit: Gtk.ContentFit.COVER,
			hexpand: true,
			vexpand: true,
		});

		try {
			if (GLib.file_test(edgeFile, GLib.FileTest.EXISTS)) {
				edgePic.set_paintable(Gdk.Texture.new_from_filename(edgeFile));
			}
			if (GLib.file_test(fullFile, GLib.FileTest.EXISTS)) {
				fullPic.set_paintable(Gdk.Texture.new_from_filename(fullFile));
			}
		} catch (e) {
			console.error("Initial wallpaper texture load error:", e);
		}

		const fullBox = new Gtk.Box({ hexpand: true, vexpand: true });
		fullBox.add_css_class("wallpaper-full-layer");
		fullBox.append(fullPic);

		const overlay = new Gtk.Overlay({ hexpand: true, vexpand: true });
		overlay.set_child(edgePic);
		overlay.add_overlay(fullBox);

		return { overlay, edgePic, fullPic, fullBox };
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
		stack,
		edgePics: { a: pageA.edgePic, b: pageB.edgePic },
		fullPics: { a: pageA.fullPic, b: pageB.fullPic },
		fullBoxes: { a: pageA.fullBox, b: pageB.fullBox },
		updateVisibility: update,
	};
	monitorBackgrounds.push(mbRecord);

	win.present();
	return win;
}
