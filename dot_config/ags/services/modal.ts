import app from "ags/gtk4/app";
import AstalHyprland from "gi://AstalHyprland";
import { createState } from "gnim";

const hypr = AstalHyprland.get_default();

export const MODAL_WINDOWS = [
	"launcher",
	"clipboard",
	"spotify",
	"controlcenter",
	"obsidian",
] as const;
export type ModalWindow = (typeof MODAL_WINDOWS)[number];

const [spotifyExpandedMonitor, setSpotifyExpandedMonitor] = createState<
	string | null
>(null);
export { spotifyExpandedMonitor };

export function collapseSpotifyIsland(): void {
	if (spotifyExpandedMonitor() !== null) {
		setSpotifyExpandedMonitor(null);
	}
}

export function expandSpotifyIsland(connector?: string | null): void {
	for (const name of MODAL_WINDOWS) {
		if (name !== "spotify") {
			closeModal(name);
		}
	}
	const targetConn =
		connector ||
		hypr?.get_focused_monitor()?.get_name() ||
		app.get_monitors()[0]?.get_connector() ||
		null;
	if (!targetConn) return;
	setSpotifyExpandedMonitor(targetConn);
}

export function toggleSpotifyIsland(connector?: string | null): void {
	const cur = spotifyExpandedMonitor();
	if (cur !== null && (!connector || cur === connector)) {
		collapseSpotifyIsland();
	} else {
		expandSpotifyIsland(connector);
	}
}

export function closeModal(target: ModalWindow): void {
	if (target === "spotify") {
		collapseSpotifyIsland();
		return;
	}
	try {
		const targetWin = app.get_window(target);
		if (targetWin?.visible) {
			targetWin.set_visible(false);
		}
		const backdrop = app.get_window(`${target}-backdrop`);
		if (backdrop?.visible) {
			backdrop.set_visible(false);
		}
	} catch {}
}

export function closeActiveModals(): void {
	for (const name of MODAL_WINDOWS) {
		closeModal(name);
	}
}

export function toggleModal(target: ModalWindow): void {
	if (target === "spotify") {
		toggleSpotifyIsland();
		return;
	}

	const targetWin = app.get_window(target);
	const willShow = !targetWin?.visible;

	collapseSpotifyIsland();

	for (const name of MODAL_WINDOWS) {
		if (name !== target && name !== "spotify") {
			try {
				const other = app.get_window(name);
				if (other?.visible) other.set_visible(false);
				const otherBackdrop = app.get_window(`${name}-backdrop`);
				if (otherBackdrop?.visible) otherBackdrop.set_visible(false);
			} catch {}
		}
	}

	const backdrop = app.get_window(`${target}-backdrop`);
	if (backdrop) {
		try {
			backdrop.set_visible(willShow);
		} catch {}
	}

	if (targetWin) {
		targetWin.set_visible(willShow);
	} else {
		app.toggle_window(target);
	}
}
