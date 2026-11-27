import app from "ags/gtk4/app";
import style from "./scss/style.scss";
import { toggleModal } from "./services/modal";
import Bar from "./widget/bar/Bar";
import Clipboard from "./widget/clipboard/Clipboard";
import ControlCenter, {
	ControlCenterBackdrop,
} from "./widget/controlcenter/ControlCenter";
import Launcher from "./widget/launcher/Launcher";
import NotificationPopups from "./widget/notifications/NotificationPopups";
import ObsidianHub, { ObsidianBackdrop } from "./widget/obsidian/ObsidianHub";
import PowerMenu from "./widget/powermenu/PowerMenu";
import SpotifyPopup, { SpotifyBackdrop } from "./widget/spotify/SpotifyPopup";
import Wallpaper from "./widget/wallpaper/Wallpaper";
import WallpaperBackground, {
	applyWallpaper,
} from "./widget/wallpaper/WallpaperBackground";

app.start({
	instanceName: "ags",
	css: style,
	main() {
		app.get_monitors().map(WallpaperBackground);
		app.get_monitors().map(Bar);
		Launcher();
		Clipboard();
		Wallpaper();
		SpotifyBackdrop();
		SpotifyPopup();
		NotificationPopups();
		PowerMenu();
		ControlCenterBackdrop();
		ControlCenter();
		ObsidianBackdrop();
		ObsidianHub();
	},
	requestHandler(args, res) {
		if (!args || args.length === 0) {
			res("ok");
			return;
		}

		const [cmd] = args;
		if (cmd === "launcher" || cmd === "toggle" || cmd === "toggle-launcher") {
			try {
				toggleModal("launcher");
				res("ok");
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else if (
			cmd === "clipboard" ||
			cmd === "toggle-clipboard" ||
			cmd === "cliphist"
		) {
			try {
				toggleModal("clipboard");
				res("ok");
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else if (cmd === "wallpaper" || cmd === "toggle-wallpaper") {
			try {
				toggleModal("wallpaper");
				res("ok");
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else if (cmd === "set-wallpaper" || cmd === "wallpaper-update") {
			try {
				const wallPath = args[1];
				if (wallPath) {
					applyWallpaper(wallPath);
					res("ok");
				} else {
					res("missing wallpaper path");
				}
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else if (cmd === "spotify" || cmd === "toggle-spotify") {
			try {
				toggleModal("spotify");
				res("ok");
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else if (
			cmd === "powermenu" ||
			cmd === "toggle-powermenu" ||
			cmd === "wlogout"
		) {
			try {
				toggleModal("powermenu");
				res("ok");
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else if (
			cmd === "controlcenter" ||
			cmd === "toggle-controlcenter" ||
			cmd === "cc"
		) {
			try {
				toggleModal("controlcenter");
				res("ok");
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else if (cmd === "obsidian" || cmd === "toggle-obsidian") {
			try {
				toggleModal("obsidian");
				res("ok");
			} catch (err: any) {
				res(err?.message ?? "error");
			}
		} else {
			res(`unknown command: ${cmd}`);
		}
	},
});
