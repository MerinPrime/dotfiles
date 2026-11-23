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
	pics: { a: Gtk.Picture; b: Gtk.Picture };
	centerBox: Gtk.Box;
	updateVisibility: () => void;
}

const monitorBackgrounds: MonitorBackground[] = [];
let currentSlot: "a" | "b" = "a";
let isSwitching = false;

function drawRoundedRect(
	cr: any,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	const degrees = Math.PI / 180.0;
	cr.newSubPath();
	cr.arc(x + w - r, y + r, r, -90 * degrees, 0 * degrees);
	cr.arc(x + w - r, y + h - r, r, 0 * degrees, 90 * degrees);
	cr.arc(x + r, y + h - r, r, 90 * degrees, 180 * degrees);
	cr.arc(x + r, y + r, r, 180 * degrees, 270 * degrees);
	cr.closePath();
}

export async function applyWallpaper(fullPath: string) {
	if (isSwitching) return;
	isSwitching = true;

	const targetSlot = currentSlot === "a" ? "b" : "a";

	try {
		// 1. Update symlink for active-theme immediately
		execAsync([
			"bash",
			"-c",
			`mkdir -p "$HOME/.config/active-theme" && ln -sfn "$1" "$HOME/.config/active-theme/wallpaper"`,
			"--",
			fullPath,
		]).catch(() => {});

		// 2. Load fresh texture from the clean original wallpaper file
		const texture = Gdk.Texture.new_from_filename(fullPath);
		for (const mb of monitorBackgrounds) {
			mb.pics[targetSlot].set_paintable(texture);
			mb.stack.set_visible_child_name(targetSlot);
		}

		currentSlot = targetSlot;

		// 3. Notify user
		execAsync(["notify-send", "Wallpaper changed", "-i", fullPath]).catch(
			() => {},
		);
	} catch (err) {
		console.error("Failed to apply wallpaper:", err);
	} finally {
		isSwitching = false;
	}
}

export default function WallpaperBackground(gdkmonitor: Gdk.Monitor) {
	const connector = gdkmonitor.get_connector() ?? gdkmonitor.connector;
	const home = GLib.get_home_dir();
	const activeWallpaperPath = `${home}/.config/active-theme/wallpaper`;

	// --- 1. Wallpaper Window (Layer.BACKGROUND) ---
	const winBg = new Gtk.Window({ application: app });
	Gtk4LayerShell.init_for_window(winBg);
	Gtk4LayerShell.set_layer(winBg, Gtk4LayerShell.Layer.BACKGROUND);
	Gtk4LayerShell.set_monitor(winBg, gdkmonitor);
	Gtk4LayerShell.set_anchor(winBg, Gtk4LayerShell.Edge.TOP, true);
	Gtk4LayerShell.set_anchor(winBg, Gtk4LayerShell.Edge.BOTTOM, true);
	Gtk4LayerShell.set_anchor(winBg, Gtk4LayerShell.Edge.LEFT, true);
	Gtk4LayerShell.set_anchor(winBg, Gtk4LayerShell.Edge.RIGHT, true);
	Gtk4LayerShell.set_exclusive_zone(winBg, -1);
	Gtk4LayerShell.set_keyboard_mode(winBg, Gtk4LayerShell.KeyboardMode.NONE);
	Gtk4LayerShell.set_namespace(winBg, "ags-wallpaper-bg");

	winBg.add_css_class("WallpaperBackground");

	winBg.connect("realize", () => {
		try {
			const s = winBg.get_surface();
			if (s) s.set_input_region(new cairo.Region());
		} catch (e) {
			console.error("Failed to set empty input region on winBg:", e);
		}
	});

	const stack = new Gtk.Stack({
		transitionType: Gtk.StackTransitionType.CROSSFADE,
		transitionDuration: 800,
		hexpand: true,
		vexpand: true,
	});

	const picA = new Gtk.Picture({
		contentFit: Gtk.ContentFit.COVER,
		hexpand: true,
		vexpand: true,
	});
	const picB = new Gtk.Picture({
		contentFit: Gtk.ContentFit.COVER,
		hexpand: true,
		vexpand: true,
	});

	try {
		if (GLib.file_test(activeWallpaperPath, GLib.FileTest.EXISTS)) {
			const initTexture = Gdk.Texture.new_from_filename(activeWallpaperPath);
			picA.set_paintable(initTexture);
		}
	} catch (e) {
		console.error("Initial wallpaper load error:", e);
	}

	stack.add_named(picA, "a");
	stack.add_named(picB, "b");
	stack.set_visible_child_name("a");
	winBg.set_child(stack);
	winBg.present();

	// --- 2. Blur Frame & Backdrop Window (Layer.BOTTOM) ---
	const winBlur = new Gtk.Window({ application: app });
	Gtk4LayerShell.init_for_window(winBlur);
	Gtk4LayerShell.set_layer(winBlur, Gtk4LayerShell.Layer.BOTTOM);
	Gtk4LayerShell.set_monitor(winBlur, gdkmonitor);
	Gtk4LayerShell.set_anchor(winBlur, Gtk4LayerShell.Edge.TOP, true);
	Gtk4LayerShell.set_anchor(winBlur, Gtk4LayerShell.Edge.BOTTOM, true);
	Gtk4LayerShell.set_anchor(winBlur, Gtk4LayerShell.Edge.LEFT, true);
	Gtk4LayerShell.set_anchor(winBlur, Gtk4LayerShell.Edge.RIGHT, true);
	Gtk4LayerShell.set_exclusive_zone(winBlur, -1);
	Gtk4LayerShell.set_keyboard_mode(winBlur, Gtk4LayerShell.KeyboardMode.NONE);
	Gtk4LayerShell.set_namespace(winBlur, "ags-desktop-blur");

	winBlur.add_css_class("DesktopBlur");

	winBlur.connect("realize", () => {
		try {
			const s = winBlur.get_surface();
			if (s) s.set_input_region(new cairo.Region());
		} catch (e) {
			console.error("Failed to set empty input region on winBlur:", e);
		}
	});

	// Frame DrawingArea: Always draws perimeter frame (top 52px, sides 12px, bottom 12px, radius 24px)
	const daFrame = new Gtk.DrawingArea({ hexpand: true, vexpand: true });
	daFrame.set_draw_func((_area, cr, width, height) => {
		cr.setFillRule(cairo.FillRule.EVEN_ODD);
		cr.rectangle(0, 0, width, height);
		drawRoundedRect(cr, 12, 52, width - 24, height - 64, 24);
		cr.setSourceRGBA(14 / 255, 14 / 255, 17 / 255, 0.32);
		cr.fill();
	});

	// Center box: smoothly fades in blur over central desktop when windows/special-ws are present
	const centerBox = new Gtk.Box({ hexpand: true, vexpand: true });
	centerBox.add_css_class("desktop-blur-center");

	const overlay = new Gtk.Overlay({ hexpand: true, vexpand: true });
	overlay.set_child(daFrame);
	overlay.add_overlay(centerBox);

	winBlur.set_child(overlay);
	winBlur.present();

	// --- 3. Window & Special Workspace Visibility Detection ---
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

			// If special workspace is open on this monitor, blur center
			if (specialWsName && specialWsName !== "") return true;

			const clientsJson = hypr.message("j/clients");
			if (!clientsJson) return false;
			const clients = JSON.parse(clientsJson);

			const visibleClients = clients.filter((c: any) => {
				if (!c.mapped || c.hidden) return false;
				if (c.pinned && c.monitor === mon.id) return true;
				if (activeWsName && c.workspace?.name === activeWsName) return true;
				if (activeWsId !== undefined && c.workspace?.id === activeWsId)
					return true;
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
					centerBox.add_css_class("visible");
				} else {
					centerBox.remove_css_class("visible");
				}
			}
		} catch (e) {
			console.error("Error updating desktop blur state:", e);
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
		pics: { a: picA, b: picB },
		centerBox,
		updateVisibility: update,
	};
	monitorBackgrounds.push(mbRecord);

	return winBg;
}
