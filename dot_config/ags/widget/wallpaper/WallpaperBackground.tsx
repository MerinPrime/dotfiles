import app from "ags/gtk4/app";
import { Gdk, Gtk } from "ags/gtk4";
import Gtk4LayerShell from "gi://Gtk4LayerShell?version=1.0";
import AstalHyprland from "gi://AstalHyprland";
import GLib from "gi://GLib?version=2.0";
import cairo from "cairo";

const hypr = AstalHyprland.get_default();
const bgWindows: Gtk.Window[] = [];

export default function WallpaperBackground(gdkmonitor: Gdk.Monitor) {
	const connector = gdkmonitor.get_connector() ?? gdkmonitor.connector;
	const is1080 = connector === "HDMI-A-1";
	const edgeClass = is1080 ? "wallpaper-edge-hdmi" : "wallpaper-edge-dp";
	const fullClass = is1080 ? "wallpaper-full-hdmi" : "wallpaper-full-dp";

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

	const overlay = new Gtk.Overlay({ hexpand: true, vexpand: true });
	const edgeBox = new Gtk.Box({ hexpand: true, vexpand: true });
	edgeBox.add_css_class(edgeClass);

	const fullBox = new Gtk.Box({ hexpand: true, vexpand: true });
	fullBox.add_css_class(fullClass);

	overlay.set_child(edgeBox);
	overlay.add_overlay(fullBox);
	win.set_child(overlay);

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
					fullBox.add_css_class("visible");
				} else {
					fullBox.remove_css_class("visible");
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

	hypr.connect("event", () => {
		scheduleUpdate();
	});
	hypr.connect("client-added", scheduleUpdate);
	hypr.connect("client-removed", scheduleUpdate);
	hypr.connect("client-moved", scheduleUpdate);
	hypr.connect("notify::focused-workspace", scheduleUpdate);
	hypr.connect("notify::focused-client", scheduleUpdate);

	win.present();
	bgWindows.push(win);
	return win;
}
